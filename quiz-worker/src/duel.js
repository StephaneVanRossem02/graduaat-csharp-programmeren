import { DurableObject } from "cloudflare:workers";
import { MAX_MESSAGE, ROOM_HOURS, cleanName, cleanText, randomKey, sameText, uniqueName } from "./common.js";

// Red team tegen Blue team (Testing & Security, les 9).
// Wie binnenkomt, komt in het kleinste team en blijft daar. Red team valt aan, Blue team verdedigt.
// Het scherm (de docent) stuurt per ronde een doelwit: een stuk code met zwakke plekken,
// en de lijst van aanvallen met de verdediging die elk ervan tegenhoudt.
//   Elke aanvaller kiest 1 aanval. Elke verdediger kiest BUDGET verdedigingen.
// Elk juist antwoord is 1 punt voor je team: zie resolve().

const END_REASON = "Het spel is gesloten";
const MAX_PLAYERS = 200;
const MAX_PAIRS = 8;
const BUDGET = 2;
const POINTS = 1;
const OTHER = { red: "blue", blue: "red" };
const ROLE = { red: "attack", blue: "defense" };

function cleanId(value) {
  return typeof value === "string" && /^[a-z0-9]{1,16}$/.test(value) ? value : "";
}

function shuffle(list) {
  const result = list.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export class DuelRoom extends DurableObject {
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
        teamScore: { red: 0, blue: 0 },
        phase: "lobby",
        round: 0,
        target: null,
        picks: {},
        deadline: 0,
        startedAt: 0,
        results: null,
        roundPoints: null,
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

  teamCount(ids, team) {
    let count = 0;
    for (const id of ids) {
      if (this.room.players[id].team === team) {
        count++;
      }
    }
    return count;
  }

  lobbyInfo(leaving = null) {
    const room = this.room;
    const teams = { red: [], blue: [] };
    for (const id of this.onlineIds(leaving)) {
      const player = room.players[id];
      teams[player.team].push(player.name);
    }
    return {
      type: "lobby",
      code: room.code,
      count: teams.red.length + teams.blue.length,
      red: teams.red.slice(-40),
      blue: teams.blue.slice(-40),
      teamScore: room.teamScore,
      round: room.round,
      phase: room.phase,
    };
  }

  ranking() {
    return Object.entries(this.room.players)
      .map(([id, player]) => ({ id, name: player.name, score: player.score, team: player.team }))
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  }

  // Het doelwit zoals de host het stuurt, gecontroleerd en ingekort.
  readTarget(message) {
    const target = message && message.target;
    if (!target || typeof target !== "object" || !Array.isArray(target.pairs)) {
      return null;
    }
    const pairs = [];
    const seen = new Set();
    for (const pair of target.pairs.slice(0, MAX_PAIRS)) {
      const id = cleanId(pair && pair.id);
      if (!id || seen.has(id)) {
        return null;
      }
      seen.add(id);
      pairs.push({
        id,
        attack: cleanText(pair.attack, 60),
        attackHint: cleanText(pair.attackHint, 60),
        defense: cleanText(pair.defense, 60),
        defenseHint: cleanText(pair.defenseHint, 60),
      });
    }
    if (pairs.length < 2) {
      return null;
    }
    const weak = Array.isArray(target.weak) ? [...new Set(target.weak.map(cleanId))].filter((id) => seen.has(id)) : [];
    const why = {};
    for (const pair of pairs) {
      why[pair.id] = cleanText(target.why && target.why[pair.id], 300);
    }
    return { title: cleanText(target.title, 120), code: cleanText(target.code, 3000), pairs, weak, why };
  }

  // Nieuw: in het kleinste team (van wie er nu is). Daarna blijf je in je team.
  chooseTeam() {
    const online = this.onlineIds();
    const red = this.teamCount(online, "red");
    const blue = this.teamCount(online, "blue");
    if (red !== blue) {
      return red < blue ? "red" : "blue";
    }
    return crypto.getRandomValues(new Uint8Array(1))[0] % 2 ? "red" : "blue";
  }

  // Vertrokken er veel uit één team, dan schuiven er een paar door, zodat het eerlijk blijft.
  balance(online) {
    for (;;) {
      const red = this.teamCount(online, "red");
      const blue = this.teamCount(online, "blue");
      if (Math.abs(red - blue) <= 1) {
        return;
      }
      const from = red > blue ? "red" : "blue";
      const movable = shuffle([...online].filter((id) => this.room.players[id].team === from));
      this.room.players[movable[0]].team = OTHER[from];
    }
  }

  planMessage(id) {
    const room = this.room;
    const entry = room.picks[id];
    if (!entry) {
      return { type: "watch", message: "Deze ronde is al bezig. Je speelt mee vanaf de volgende ronde." };
    }
    const team = room.players[id].team;
    return {
      type: "plan",
      round: room.round,
      team,
      role: ROLE[team],
      budget: team === "red" ? 1 : BUDGET,
      remaining: Math.max(0, Math.ceil((room.deadline - Date.now()) / 1000)),
      title: room.target.title,
      code: room.target.code,
      pairs: room.target.pairs,
      picks: entry.picks,
      ready: entry.ready,
      teamScore: room.teamScore,
    };
  }

  progress() {
    const room = this.room;
    const online = this.onlineIds();
    const result = { type: "progress", online: online.size, red: 0, blue: 0, readyRed: 0, readyBlue: 0 };
    for (const id of online) {
      const entry = room.picks[id];
      if (!entry) {
        continue;
      }
      const team = room.players[id].team;
      result[team]++;
      if (entry.ready) {
        result[team === "red" ? "readyRed" : "readyBlue"]++;
      }
    }
    return result;
  }

  welcome(id) {
    const player = this.room.players[id];
    return { type: "welcome", playerId: id, name: player.name, score: player.score, team: player.team, teamScore: this.room.teamScore };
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
      if (this.room.phase === "plan") {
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
          this.send(ws, { type: "error", message: "Het spel zit vol." });
          return;
        }
        const name = uniqueName(room.players, cleanName(message.name));
        if (!name) {
          this.send(ws, { type: "error", message: "Kies eerst een bijnaam." });
          return;
        }
        id = randomKey(8);
        room.players[id] = { name, score: 0, team: this.chooseTeam() };
        await this.save();
      }
      ws.serializeAttachment({ role: "player", playerId: id });
      this.send(ws, this.welcome(id));
      if (room.phase === "plan") {
        if (!room.picks[id]) {
          room.picks[id] = { picks: [], ready: false };
          await this.save();
        }
        this.send(ws, this.planMessage(id));
        this.toHosts(this.progress());
      } else if (room.phase === "reveal") {
        this.send(ws, { type: "watch", message: "Kijk naar het scherm: de aanvallen worden uitgevoerd." });
      }
      this.toHosts(this.lobbyInfo());
      return;
    }

    if (message.type === "pick") {
      const id = attachment.playerId;
      const entry = id && room.picks[id];
      if (room.phase !== "plan" || !entry || Date.now() > room.deadline + 1500) {
        return;
      }
      const budget = room.players[id].team === "red" ? 1 : BUDGET;
      if (!Array.isArray(message.picks) || message.picks.length > budget) {
        return;
      }
      const allowed = new Set(room.target.pairs.map((pair) => pair.id));
      entry.picks = [...new Set(message.picks.map(cleanId))].filter((pick) => allowed.has(pick));
      entry.ready = message.ready === true && entry.picks.length > 0;
      await this.save();
      this.toHosts(this.progress());
    }
  }

  // De ronde uitrekenen: we kijken naar het antwoord van iedereen.
  //   Red: juist als je aanval op deze code werkt (een echte zwakke plek).
  //   Blue: juist als je verdedigingen allebei nodig zijn op deze code.
  // Elk juist antwoord is 1 punt voor je team. Het team met de meeste punten wint de ronde.
  resolve() {
    const room = this.room;
    const target = room.target;
    const weak = new Set(target.weak);
    const need = Math.min(BUDGET, weak.size);
    const count = {};
    for (const pair of target.pairs) {
      count[pair.id] = { attackers: 0, defenders: 0 };
    }
    const stats = {};
    const roundPoints = { red: 0, blue: 0 };
    const players = { red: 0, blue: 0 };
    for (const [id, entry] of Object.entries(room.picks)) {
      const player = room.players[id];
      if (!player) {
        continue;
      }
      players[player.team]++;
      let correct;
      if (player.team === "red") {
        const pick = entry.picks[0] || null;
        if (pick) {
          count[pick].attackers++;
        }
        correct = !!pick && weak.has(pick);
        stats[id] = { team: "red", pick, correct };
      } else {
        for (const pick of entry.picks) {
          count[pick].defenders++;
        }
        correct = need > 0 && entry.picks.length === need && entry.picks.every((pick) => weak.has(pick));
        stats[id] = { team: "blue", picks: entry.picks, correct, missing: target.weak.filter((pick) => !entry.picks.includes(pick)) };
      }
      stats[id].points = correct ? POINTS : 0;
      if (correct) {
        roundPoints[player.team]++;
      }
      player.score += stats[id].points;
    }
    room.teamScore.red += roundPoints.red;
    room.teamScore.blue += roundPoints.blue;
    const winner = roundPoints.red > roundPoints.blue ? "red" : roundPoints.blue > roundPoints.red ? "blue" : "tie";

    return {
      pairs: target.pairs.map((pair) => ({
        id: pair.id,
        attack: pair.attack,
        defense: pair.defense,
        attackers: count[pair.id].attackers,
        defenders: count[pair.id].defenders,
        weak: weak.has(pair.id),
        state: weak.has(pair.id) ? "weak" : "useless",
        why: target.why[pair.id] || "",
      })),
      roundPoints,
      players,
      winner,
      stats,
    };
  }

  async onHost(ws, message) {
    const room = this.room;

    if (message.type === "hello") {
      this.send(ws, this.lobbyInfo());
      return;
    }

    if (message.type === "start") {
      // Een ronde die nog loopt, mag opnieuw starten (bv. na het herladen van de deck),
      // maar niet binnen enkele seconden: dan is het een dubbele druk op Q.
      if ((room.phase === "plan" || room.phase === "reveal") && Date.now() - (room.startedAt || 0) < 5000) {
        return;
      }
      const target = this.readTarget(message);
      if (!target) {
        this.send(ws, { type: "error", message: "Ongeldig doelwit" });
        return;
      }
      const online = this.onlineIds();
      const before = new Map([...online].map((id) => [id, room.players[id].team]));
      this.balance(online);
      room.target = target;
      room.round++;
      room.phase = "plan";
      room.results = null;
      room.roundPoints = null;
      room.picks = {};
      for (const id of online) {
        room.picks[id] = { picks: [], ready: false };
      }
      const seconds = Math.min(120, Math.max(10, Number(message.seconds) || 45));
      room.startedAt = Date.now();
      room.deadline = room.startedAt + seconds * 1000;
      await this.save();
      this.toHosts({ type: "planning", round: room.round, seconds, budget: BUDGET });
      this.toPlayers((id, ws) => {
        if (before.has(id) && before.get(id) !== room.players[id].team) {
          this.send(ws, this.welcome(id));
        }
        return this.planMessage(id);
      });
      this.toHosts(this.progress());
      this.toHosts(this.lobbyInfo());
      return;
    }

    if (message.type === "reveal") {
      if (room.phase !== "plan") {
        return;
      }
      room.phase = "reveal";
      const result = this.resolve();
      room.results = result.stats;
      room.roundPoints = result.roundPoints;
      await this.save();
      this.toHosts({
        type: "reveal",
        round: room.round,
        pairs: result.pairs,
        roundPoints: result.roundPoints,
        teamScore: room.teamScore,
        players: result.players,
        winner: result.winner,
      });
      this.toPlayers(() => ({ type: "watch", message: "Kijk naar het scherm: de aanvallen worden uitgevoerd." }));
      return;
    }

    if (message.type === "finish") {
      if (room.phase !== "reveal") {
        return;
      }
      room.phase = "done";
      await this.save();
      const ranking = this.ranking();
      const rankOf = new Map(ranking.map((entry, index) => [entry.id, index + 1]));
      const target = room.target;
      const labels = {};
      for (const pair of target.pairs) {
        labels[pair.id] = pair;
      }
      this.toPlayers((id) => {
        const stat = room.results && room.results[id];
        const base = {
          type: "roundResult",
          round: room.round,
          team: room.players[id].team,
          score: room.players[id].score,
          rank: rankOf.get(id),
          total: ranking.length,
          teamScore: room.teamScore,
          roundPoints: room.roundPoints,
        };
        if (!stat) {
          return { ...base, played: false };
        }
        const describe = (pick) => ({
          id: pick,
          attack: labels[pick].attack,
          defense: labels[pick].defense,
          weak: target.weak.includes(pick),
          why: target.why[pick] || "",
        });
        if (stat.team === "red") {
          return { ...base, played: true, correct: stat.correct, points: stat.points, pick: stat.pick ? describe(stat.pick) : null };
        }
        return {
          ...base,
          played: true,
          correct: stat.correct,
          points: stat.points,
          picks: stat.picks.map(describe),
          missing: stat.missing.map(describe),
        };
      });
      return;
    }

    if (message.type === "swap") {
      // Kant wisselen: iedereen naar het andere team, en de teamscore gaat mee met de spelers.
      if (room.phase === "plan" || room.phase === "reveal") {
        return;
      }
      for (const player of Object.values(room.players)) {
        player.team = OTHER[player.team];
      }
      room.teamScore = { red: room.teamScore.blue, blue: room.teamScore.red };
      await this.save();
      this.toPlayers((id) => this.welcome(id));
      this.toHosts(this.lobbyInfo());
      return;
    }

    if (message.type === "leaderboard") {
      const ranking = this.ranking();
      const top = ranking.slice(0, 5).map((entry) => ({ name: entry.name, score: entry.score, team: entry.team }));
      const rankOf = new Map(ranking.map((entry, index) => [entry.id, index + 1]));
      this.toPlayers((id) => ({
        type: "leaderboard",
        top,
        rank: rankOf.get(id),
        score: room.players[id].score,
        total: ranking.length,
        team: room.players[id].team,
        teamScore: room.teamScore,
      }));
      this.toHosts({ type: "leaderboard", top, total: ranking.length, teamScore: room.teamScore });
      return;
    }

    if (message.type === "end") {
      await this.alarm();
      await this.ctx.storage.deleteAlarm();
      return;
    }

    if (message.type === "idle") {
      if (room.phase === "plan" || room.phase === "reveal") {
        return;
      }
      this.toPlayers(() => ({ type: "idle" }));
    }
  }
}
