import { DurableObject } from "cloudflare:workers";
import { MAX_MESSAGE, ROOM_HOURS, cleanName, randomKey, sameText, uniqueName } from "./common.js";
import {
  MAX_PLAYERS,
  MAX_ROUNDS,
  POINTS,
  SHIPS,
  SHOTS,
  afloat,
  boatCells,
  fleetProblem,
  makeShots,
  placedFleet,
  randomFleet,
  resolveRound,
  seaFull,
  seaSize,
} from "./zeeslag-sim.js";

// Zeeslag (Basis Programmeren, H9 2D-arrays): iedereen tegen iedereen op één grote zee.
// Eerst legt elke student geheim twee schepen (3 en 2 vakjes). Daarna vuurt iedereen per ronde
// tegelijk twee schoten zee[rij, kolom]. Zijn beide schepen gezonken, dan kan je niet meer winnen,
// maar je schiet verder voor punten. Wie op het einde nog een schip heeft dat drijft, wint.

const END_REASON = "De zeeslag is gesloten";

export class BattleRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.room = null;
    ctx.blockConcurrencyWhile(async () => {
      this.room = (await ctx.storage.get("room")) || null;
    });
  }

  async save() {
    await this.ctx.storage.put("room", this.room);
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === "/init") {
      if (this.room) {
        return new Response("Bestaat al", { status: 409 });
      }
      const { code, hostKey } = await request.json();
      this.room = {
        code,
        hostKey,
        players: {},
        phase: "lobby",
        round: 0,
        rows: 0,
        cols: 0,
        shots: null,
        ships: {},
        placements: {},
        choices: {},
        deadline: 0,
        results: null,
        finished: false,
        winners: [],
      };
      await this.save();
      await this.ctx.storage.setAlarm(Date.now() + ROOM_HOURS * 3600 * 1000);
      return new Response("ok");
    }

    if (!this.room) {
      return new Response("Onbekende code", { status: 404 });
    }

    if (url.pathname === "/exists") {
      return new Response("ok");
    }

    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("WebSocket verwacht", { status: 426 });
    }
    const role = url.searchParams.get("role") === "host" ? "host" : "player";
    if (role === "host" && !sameText(url.searchParams.get("key") || "", this.room.hostKey)) {
      return new Response("Geen toegang", { status: 403 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server, [role]);
    server.serializeAttachment({ role, playerId: null });
    return new Response(null, { status: 101, webSocket: client });
  }

  async alarm() {
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.close(1000, END_REASON);
      } catch {
        // al dicht
      }
    }
    this.room = null;
    await this.ctx.storage.deleteAll();
  }

  send(ws, data) {
    try {
      ws.send(JSON.stringify(data));
    } catch {
      // verbinding is net weg
    }
  }

  players() {
    return this.ctx.getWebSockets("player");
  }

  toHosts(data) {
    for (const ws of this.ctx.getWebSockets("host")) {
      this.send(ws, data);
    }
  }

  toPlayers(fn) {
    for (const ws of this.players()) {
      const attachment = ws.deserializeAttachment();
      const id = attachment && attachment.playerId;
      if (id && this.room.players[id]) {
        const message = fn(id, ws);
        if (message) {
          this.send(ws, message);
        }
      }
    }
  }

  onlineIds(leaving = null) {
    const ids = new Set();
    for (const ws of this.players()) {
      if (ws === leaving) {
        continue;
      }
      const attachment = ws.deserializeAttachment();
      if (attachment && attachment.playerId && this.room.players[attachment.playerId]) {
        ids.add(attachment.playerId);
      }
    }
    return ids;
  }

  lobbyInfo(leaving = null) {
    const names = [...this.onlineIds(leaving)].map((id) => this.room.players[id].name);
    return { type: "lobby", code: this.room.code, count: names.length, names: names.slice(-60), round: this.room.round, phase: this.room.phase, finished: this.room.finished };
  }

  ranking() {
    const room = this.room;
    const winners = new Set(room.winners);
    return Object.entries(room.players)
      .map(([id, player]) => ({ id, name: player.name, score: player.score, afloat: !!(room.ships[id] && !room.ships[id].sunk), sunk: !!(room.ships[id] && room.ships[id].sunk), ships: room.ships[id] ? room.ships[id].boats.filter((boat) => !boat.sunk).length : 0 }))
      // Wie op het einde nog drijft, wint: die staan bovenaan, daarna telt de score.
      .sort((a, b) => Number(winners.has(b.id)) - Number(winners.has(a.id)) || b.score - a.score || a.name.localeCompare(b.name));
  }

  // Gezonken schepen liggen open, met de naam van de eigenaar. Op het einde ook de overlevers.
  publicSea() {
    const room = this.room;
    const shown = [];
    for (const [id, fleet] of Object.entries(room.ships)) {
      for (const boat of fleet.boats) {
        if (boat.sunk || room.finished) {
          shown.push({ name: room.players[id] ? room.players[id].name : "?", cells: boatCells(boat), sunk: boat.sunk });
        }
      }
    }
    return {
      rows: room.rows,
      cols: room.cols,
      shots: room.shots,
      ships: shown,
      afloat: afloat(room.ships).length,
      total: Object.keys(room.ships).length,
    };
  }

  myShip(id) {
    const fleet = this.room.ships[id];
    if (!fleet) {
      return null;
    }
    return { boats: fleet.boats.map((boat) => ({ cells: boatCells(boat), hits: boat.hits, sunk: boat.sunk, len: boat.len })), sunk: fleet.sunk };
  }

  placeMessage(id) {
    const room = this.room;
    return {
      type: "place",
      rows: room.rows,
      cols: room.cols,
      lengths: SHIPS,
      remaining: Math.max(0, Math.ceil((room.deadline - Date.now()) / 1000)),
      placement: room.placements[id] || null,
    };
  }

  planMessage(id) {
    const room = this.room;
    const ship = room.ships[id];
    if (!ship) {
      return { type: "watch", message: "Je kwam binnen na het leggen van de schepen. Je doet mee in het volgende spel." };
    }
    return {
      type: "plan",
      round: room.round,
      maxRounds: MAX_ROUNDS,
      remaining: Math.max(0, Math.ceil((room.deadline - Date.now()) / 1000)),
      sea: this.publicSea(),
      me: this.myShip(id),
      choice: room.choices[id] || null,
      shotsPerRound: SHOTS,
      points: POINTS,
    };
  }

  progress() {
    const room = this.room;
    const online = this.onlineIds();
    let players = 0;
    let ready = 0;
    for (const id of online) {
      if (room.phase === "place") {
        players++;
        if (room.placements[id] && room.placements[id].ready) {
          ready++;
        }
      } else if (room.ships[id]) {
        players++;
        if (room.choices[id] && room.choices[id].ready) {
          ready++;
        }
      }
    }
    return { type: "progress", ready, players, online: online.size };
  }

  async webSocketMessage(ws, raw) {
    if (!this.room || typeof raw !== "string" || raw.length > MAX_MESSAGE) {
      return;
    }
    let message;
    try {
      message = JSON.parse(raw);
    } catch {
      return;
    }
    if (!message || typeof message !== "object") {
      return;
    }
    const attachment = ws.deserializeAttachment() || {};
    if (attachment.role === "host") {
      await this.onHost(ws, message);
    } else {
      await this.onPlayer(ws, attachment, message);
    }
  }

  async webSocketClose(ws) {
    this.leave(ws);
    try {
      ws.close(1000, "Tot ziens");
    } catch {
      // al dicht
    }
  }

  async webSocketError(ws) {
    this.leave(ws);
  }

  leave(ws) {
    const attachment = ws.deserializeAttachment();
    if (this.room && attachment && attachment.role === "player") {
      this.toHosts(this.lobbyInfo(ws));
      if (this.room.phase === "place" || this.room.phase === "plan") {
        this.toHosts(this.progress());
      }
    }
  }

  async onPlayer(ws, attachment, message) {
    const room = this.room;

    if (message.type === "join") {
      let id = typeof message.playerId === "string" && room.players[message.playerId] ? message.playerId : null;
      if (!id) {
        if (Object.keys(room.players).length >= MAX_PLAYERS) {
          this.send(ws, { type: "error", message: "De zee zit vol." });
          return;
        }
        const name = uniqueName(room.players, cleanName(message.name));
        if (!name) {
          this.send(ws, { type: "error", message: "Kies eerst een bijnaam." });
          return;
        }
        id = randomKey(8);
        room.players[id] = { name, score: 0 };
        await this.save();
      }
      ws.serializeAttachment({ role: "player", playerId: id });
      const player = room.players[id];
      this.send(ws, { type: "welcome", playerId: id, name: player.name, score: player.score });
      if (room.phase === "place") {
        this.send(ws, this.placeMessage(id));
        this.toHosts(this.progress());
      } else if (room.phase === "plan") {
        this.send(ws, this.planMessage(id));
        this.toHosts(this.progress());
      } else if (room.phase === "reveal") {
        this.send(ws, { type: "look" });
      } else if (room.ships[id] && room.ships[id].sunk && !room.finished) {
        this.send(ws, { type: "watch", message: "Je twee schepen zijn gezonken. Je kan niet meer winnen, maar je schiet volgende ronde verder voor punten." });
      }
      this.toHosts(this.lobbyInfo());
      return;
    }

    if (message.type === "placeShip") {
      const id = attachment.playerId;
      if (!id || room.phase !== "place" || Date.now() > room.deadline + 1500) {
        return;
      }
      // Per schip { r, c, dir } of null zolang het nog niet gekozen is.
      const list = Array.isArray(message.ships) ? message.ships : [];
      const ships = SHIPS.map((len, i) => {
        const p = list[i];
        if (!p || p.r === null || p.c === null) {
          return null;
        }
        const r = Number(p.r);
        const c = Number(p.c);
        return Number.isInteger(r) && Number.isInteger(c) ? { r, c, dir: p.dir === "v" ? "v" : "h" } : null;
      });
      const valid = fleetProblem(room.rows, room.cols, ships) === "";
      room.placements[id] = { ships, ready: valid && message.ready === true };
      await this.save();
      this.toHosts(this.progress());
      return;
    }

    if (message.type === "shoot") {
      const id = attachment.playerId;
      const ship = id && room.ships[id];
      if (!ship || room.phase !== "plan" || Date.now() > room.deadline + 1500) {
        return;
      }
      // Per schot { r, c } of null zolang het nog niet gekozen is. Twee keer hetzelfde vakje telt één keer.
      const list = Array.isArray(message.shots) ? message.shots : [];
      const seen = new Set();
      const shots = [];
      for (let i = 0; i < SHOTS; i++) {
        const p = list[i];
        const r = p && p.r !== null ? Number(p.r) : NaN;
        const c = p && p.c !== null ? Number(p.c) : NaN;
        const ok = Number.isInteger(r) && Number.isInteger(c) && r >= 0 && c >= 0 && r < room.rows && c < room.cols && !seen.has(r + "," + c);
        if (ok) {
          seen.add(r + "," + c);
        }
        shots.push(ok ? { r, c } : null);
      }
      const any = shots.some(Boolean);
      room.choices[id] = { shots, ready: any && message.ready === true };
      await this.save();
      this.toHosts(this.progress());
    }
  }

  // Na het leggen: wie niets (geldigs) koos, krijgt twee schepen op een willekeurige plaats.
  layShips() {
    const room = this.room;
    room.ships = {};
    for (const id of this.onlineIds()) {
      const placement = room.placements[id];
      if (placement && fleetProblem(room.rows, room.cols, placement.ships) === "") {
        room.ships[id] = placedFleet(placement.ships);
      } else {
        room.ships[id] = randomFleet(room.rows, room.cols);
      }
    }
  }

  startRound() {
    const room = this.room;
    room.round++;
    room.phase = "plan";
    room.choices = {};
    room.results = null;
    room.deadline = Date.now() + room.seconds * 1000;
  }

  // De ronde afronden: fase "done" en elke speler krijgt zijn resultaat.
  async finishRound() {
    const room = this.room;
    if (room.phase !== "reveal") {
      return;
    }
    room.phase = "done";
    await this.save();
    const ranking = this.ranking();
    const rankOf = new Map(ranking.map((entry, index) => [entry.id, index + 1]));
    const nameOf = (id) => (room.players[id] ? room.players[id].name : "?");
    // Wie deze ronde zonk, hoort ook van wie.
    const sunkBy = {};
    for (const [shooter, result] of Object.entries(room.results || {})) {
      for (const victim of result.sank || []) {
        (sunkBy[victim.id] = sunkBy[victim.id] || []).push(nameOf(shooter));
      }
    }
    this.toPlayers((id) => {
      const fleet = room.ships[id];
      if (!fleet) {
        return null;
      }
      return {
        type: "roundResult",
        round: room.round,
        result: (room.results && room.results[id]) || null,
        sank: ((room.results && room.results[id] && room.results[id].sank) || []).map((victim) => ({ name: nameOf(victim.id), len: victim.len })),
        sunk: fleet.sunk,
        sunkNow: fleet.sunk && fleet.sunkRound === room.round,
        lostNow: fleet.boats.filter((boat) => boat.sunk && boat.sunkRound === room.round).map((boat) => boat.len),
        sunkBy: sunkBy[id] || [],
        me: this.myShip(id),
        score: room.players[id].score,
        rank: rankOf.get(id),
        total: ranking.length,
        finished: room.finished,
        won: room.winners.includes(id),
      };
    });
  }

  async onHost(ws, message) {
    const room = this.room;

    if (message.type === "hello") {
      this.send(ws, this.lobbyInfo());
      return;
    }

    if (message.type === "start") {
      if (room.phase === "reveal") {
        // De host verloor tijdens de onthulling de verbinding en staat terug in de lobby:
        // eerst de ronde afronden (resultaten naar de gsm's), dan gewoon verder.
        await this.finishRound();
      }
      if (room.phase === "place" || room.phase === "plan") {
        return;
      }
      room.seconds = Math.min(120, Math.max(10, Number(message.seconds) || 20));
      if (room.phase === "done" && !room.finished) {
        // Volgende ronde van hetzelfde spel.
        this.startRound();
        await this.save();
        this.toHosts({ type: "planning", round: room.round, maxRounds: MAX_ROUNDS, seconds: room.seconds, sea: this.publicSea() });
        this.toPlayers((id) => this.planMessage(id));
        this.toHosts(this.progress());
        return;
      }
      // Een nieuw spel: nieuwe zee, iedereen terug op 0 en eerst de schepen leggen.
      const size = seaSize(Math.max(1, this.onlineIds().size));
      room.rows = size.rows;
      room.cols = size.cols;
      room.shots = makeShots(size.rows, size.cols);
      room.ships = {};
      room.placements = {};
      room.round = 0;
      room.finished = false;
      room.winners = [];
      for (const player of Object.values(room.players)) {
        player.score = 0;
      }
      const placeSeconds = Math.min(120, Math.max(15, Number(message.placeSeconds) || 40));
      room.phase = "place";
      room.deadline = Date.now() + placeSeconds * 1000;
      await this.save();
      this.toHosts({ type: "placing", seconds: placeSeconds, rows: room.rows, cols: room.cols, lengths: SHIPS });
      this.toPlayers((id) => this.placeMessage(id));
      this.toHosts(this.progress());
      return;
    }

    if (message.type === "execute") {
      if (room.phase === "place") {
        // Alle schepen liggen: meteen ronde 1.
        this.layShips();
        this.startRound();
        await this.save();
        this.toHosts({ type: "planning", round: room.round, maxRounds: MAX_ROUNDS, seconds: room.seconds, sea: this.publicSea() });
        this.toPlayers((id) => this.planMessage(id));
        this.toHosts(this.progress());
        return;
      }
      if (room.phase !== "plan") {
        return;
      }
      room.phase = "reveal";
      const before = room.shots.map((row) => row.slice());
      const complete = {};
      for (const [id, choice] of Object.entries(room.choices)) {
        const list = choice && Array.isArray(choice.shots) ? choice.shots.filter(Boolean) : [];
        if (list.length) {
          complete[id] = list;
        }
      }
      // Ook wie niet koos, krijgt een (leeg) resultaat, gezonken of niet.
      for (const id of Object.keys(room.ships)) {
        if (!complete[id]) {
          complete[id] = null;
        }
      }
      const { results, cells, sunk, out } = resolveRound(room.shots, room.ships, complete, room.round);
      let left = afloat(room.ships);
      if (left.length <= 1 || room.round >= MAX_ROUNDS || seaFull(room.shots)) {
        if (left.length === 0) {
          // De laatste vloten zonken tegelijk: zij winnen samen.
          left = out;
        }
        room.finished = true;
        room.winners = left;
        for (const id of left) {
          if (results[id]) {
            results[id].points += POINTS.survive;
            results[id].survived = true;
          }
        }
      }
      const roundTop = [];
      for (const [id, result] of Object.entries(results)) {
        const player = room.players[id];
        if (player) {
          player.score += result.points;
          if (result.points > 0) {
            roundTop.push({ name: player.name, points: result.points });
          }
        }
      }
      roundTop.sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
      room.results = results;
      await this.save();
      const nameOf = (id) => (room.players[id] ? room.players[id].name : "?");
      this.toHosts({
        type: "reveal",
        round: room.round,
        maxRounds: MAX_ROUNDS,
        before,
        sea: this.publicSea(),
        cells: cells.map((cell) => ({ r: cell.r, c: cell.c, hit: cell.hit, shooters: cell.shooters.map(nameOf) })),
        sunk: sunk.map((entry) => ({ name: nameOf(entry.id), by: entry.by.map(nameOf), len: entry.len, cells: entry.cells })),
        out: out.map(nameOf),
        roundTop: roundTop.slice(0, 3),
        shots: cells.reduce((sum, cell) => sum + cell.shooters.length, 0),
        finished: room.finished,
        winners: room.winners.map(nameOf),
      });
      this.toPlayers((id) => (room.ships[id] ? { type: "look" } : null));
      return;
    }

    if (message.type === "finish") {
      await this.finishRound();
      return;
    }

    if (message.type === "leaderboard") {
      const ranking = this.ranking();
      const top = ranking.slice(0, 5).map((entry) => ({ name: entry.name, score: entry.score, afloat: entry.afloat, sunk: entry.sunk, ships: entry.ships }));
      const rankOf = new Map(ranking.map((entry, index) => [entry.id, index + 1]));
      const nameOf = (id) => (room.players[id] ? room.players[id].name : "?");
      const winners = room.winners.map(nameOf);
      this.toPlayers((id) => ({ type: "leaderboard", top, rank: rankOf.get(id), score: room.players[id].score, total: ranking.length, finished: room.finished, winners }));
      this.toHosts({ type: "leaderboard", top, total: ranking.length, finished: room.finished, round: room.round, winners, afloat: afloat(room.ships).length });
      return;
    }

    if (message.type === "end") {
      await this.alarm();
      await this.ctx.storage.deleteAlarm();
      return;
    }

    if (message.type === "idle") {
      if (room.phase === "place" || room.phase === "plan" || room.phase === "reveal") {
        return;
      }
      this.toPlayers(() => ({ type: "idle" }));
    }
  }
}
