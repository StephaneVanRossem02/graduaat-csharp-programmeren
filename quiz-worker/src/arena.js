import { DurableObject } from "cloudflare:workers";
import { MAX_MESSAGE, ROOM_HOURS, cleanName, randomKey, sameText, uniqueName } from "./common.js";

// Robot-arena: elke student programmeert een robot met methodeoproepen.
// Per ronde: iedereen kiest 5 oproepen op de gsm (plannen), daarna voert de server
// alle programma's tegelijk uit (simulatie) en toont het scherm hoe dat afloopt.

import { LEVELS, LIVES, MAX_PLAYERS, PROGRAM_LENGTH, clamp, colorOf, key, randomInt, simulate } from "./arena-sim.js";

// Level 2 (return): een gemiste gewone Shoot() kost punten, dus IsRobotAhead() loont.
const MISS_COST = 5;

const END_REASON = "De arena is gesloten";

export class ArenaRoom extends DurableObject {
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
        nextNumber: 1,
        phase: "lobby",
        round: 0,
        board: null,
        robots: {},
        programs: {},
        deadline: 0,
        seconds: 45,
        level: "basis",
        results: null,
        values: null,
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

  // Elke speler zijn eigen bericht: fn(id, ws) geeft het bericht of null.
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
    return { type: "lobby", code: this.room.code, count: names.length, names: names.slice(-60), round: this.room.round, phase: this.room.phase };
  }

  ranking() {
    return Object.entries(this.room.players)
      .map(([id, player]) => ({ id, name: player.name, score: player.score }))
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  }

  // Het bord zoals iedereen het mag zien: robots met een nummer, nooit met de geheime speler-id.
  publicBoard() {
    const room = this.room;
    const robots = [];
    for (const [id, robot] of Object.entries(room.robots)) {
      const player = room.players[id];
      if (!player) {
        continue;
      }
      robots.push({ n: player.n, name: player.name, color: colorOf(player.n), x: robot.x, y: robot.y, dir: robot.dir, lives: robot.lives, alive: robot.alive });
    }
    const board = room.board;
    return {
      w: board.w,
      h: board.h,
      level: board.level || "basis",
      crates: board.crates,
      stars: board.stars,
      bugs: (board.bugs || []).map((bug) => [bug.x, bug.y]),
      powers: board.powers || [],
      robots,
    };
  }

  makeBoard(count) {
    if (this.room.level === "maze") {
      this.makeMaze(count);
      return;
    }
    const cells = Math.max(90, count * 7 + 40);
    const w = clamp(Math.round(Math.sqrt(cells * 1.75)), 11, 26);
    const h = clamp(Math.ceil(cells / w), 7, 15);
    this.room.board = { w, h, level: this.room.level, crates: [], stars: [] };
    const crates = Math.round(w * h * 0.06);
    for (let i = 0; i < crates; i++) {
      const cell = this.freeCell();
      if (cell) {
        this.room.board.crates.push(cell);
      }
    }
  }

  // Level 3: een doolhof met gangen van één vakje breed, en extra openingen zodat er lussen zijn.
  makeMaze(count) {
    const cells = Math.max(180, count * 12 + 100);
    const odd = (value) => (value % 2 === 0 ? value + 1 : value);
    const w = clamp(odd(Math.round(Math.sqrt(cells * 1.75))), 15, 27);
    const h = clamp(odd(Math.ceil(cells / w)), 9, 15);
    const wall = new Set();
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        if (x % 2 === 1 || y % 2 === 1) {
          wall.add(key(x, y));
        }
      }
    }
    // Gangen uitgraven vanaf (0, 0): telkens naar een willekeurige buurkamer die nog niet bezocht is.
    const seen = new Set([key(0, 0)]);
    const stack = [[0, 0]];
    while (stack.length > 0) {
      const [x, y] = stack[stack.length - 1];
      const options = [[2, 0], [-2, 0], [0, 2], [0, -2]].filter(([dx, dy]) => {
        const nx = x + dx;
        const ny = y + dy;
        return nx >= 0 && ny >= 0 && nx < w && ny < h && !seen.has(key(nx, ny));
      });
      if (options.length === 0) {
        stack.pop();
        continue;
      }
      const [dx, dy] = options[randomInt(options.length)];
      wall.delete(key(x + dx / 2, y + dy / 2));
      seen.add(key(x + dx, y + dy));
      stack.push([x + dx, y + dy]);
    }
    // De kruispunten van muren blijven staan, maar een op drie gewone muren gaat weg: zo kan je ontsnappen.
    for (const cell of [...wall]) {
      const [x, y] = cell.split(",").map(Number);
      if (x % 2 === 1 && y % 2 === 1) {
        continue;
      }
      if (randomInt(3) === 0) {
        wall.delete(cell);
      }
    }
    const crates = [...wall].map((cell) => cell.split(",").map(Number));
    this.room.board = { w, h, level: "maze", crates, stars: [], bugs: [], powers: [] };
    // Nesten van de bugs: verspreid over het doolhof.
    const bugCount = clamp(Math.round(count / 4), 3, 10);
    for (let i = 0; i < bugCount; i++) {
      const cell = this.freeCell();
      if (cell) {
        this.room.board.bugs.push({ x: cell[0], y: cell[1], hx: cell[0], hy: cell[1] });
      }
    }
  }

  freeCell(awayFromBugs = 0) {
    const room = this.room;
    const { w, h } = room.board;
    const taken = new Set(room.board.crates.map(([x, y]) => key(x, y)));
    for (const [x, y] of room.board.stars) {
      taken.add(key(x, y));
    }
    for (const [x, y] of room.board.powers || []) {
      taken.add(key(x, y));
    }
    for (const robot of Object.values(room.robots)) {
      if (robot.alive) {
        taken.add(key(robot.x, robot.y));
      }
    }
    const bugs = room.board.bugs || [];
    for (const bug of bugs) {
      taken.add(key(bug.x, bug.y));
      taken.add(key(bug.hx, bug.hy));
    }
    const nearBug = (x, y) => bugs.some((bug) => Math.abs(bug.x - x) + Math.abs(bug.y - y) <= awayFromBugs);
    for (let attempt = 0; attempt < 600; attempt++) {
      const x = randomInt(w);
      const y = randomInt(h);
      if (!taken.has(key(x, y)) && !(attempt < 400 && nearBug(x, y))) {
        return [x, y];
      }
    }
    return null;
  }

  spawn(id) {
    // In het doolhof start je niet naast een bug.
    const cell = this.freeCell(this.room.board.level === "maze" ? 3 : 0);
    if (!cell) {
      return false;
    }
    this.room.robots[id] = { x: cell[0], y: cell[1], dir: randomInt(4), lives: LIVES, alive: true };
    return true;
  }

  planMessage(id) {
    const room = this.room;
    const robot = room.robots[id];
    if (!robot || !robot.alive) {
      return { type: "watch", message: "Er was geen plaats meer. Je doet mee vanaf de volgende ronde." };
    }
    const program = room.programs[id] || { cmds: [], ready: false };
    return {
      type: "plan",
      round: room.round,
      remaining: Math.max(0, Math.ceil((room.deadline - Date.now()) / 1000)),
      board: this.publicBoard(),
      me: room.players[id].n,
      level: room.level || "basis",
      commands: LEVELS[room.level || "basis"],
      cmds: program.cmds,
      ready: program.ready,
    };
  }

  progress() {
    const room = this.room;
    const online = this.onlineIds();
    let players = 0;
    let ready = 0;
    for (const id of online) {
      const robot = room.robots[id];
      if (robot && robot.alive) {
        players++;
        if (room.programs[id] && room.programs[id].ready) {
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
    }
  }

  async onPlayer(ws, attachment, message) {
    const room = this.room;

    if (message.type === "join") {
      let id = typeof message.playerId === "string" && room.players[message.playerId] ? message.playerId : null;
      if (!id) {
        if (Object.keys(room.players).length >= MAX_PLAYERS) {
          this.send(ws, { type: "error", message: "De arena zit vol." });
          return;
        }
        const name = uniqueName(room.players, cleanName(message.name));
        if (!name) {
          this.send(ws, { type: "error", message: "Kies eerst een bijnaam." });
          return;
        }
        id = randomKey(8);
        room.players[id] = { name, score: 0, n: room.nextNumber++ };
        await this.save();
      }
      ws.serializeAttachment({ role: "player", playerId: id });
      const player = room.players[id];
      this.send(ws, { type: "welcome", playerId: id, name: player.name, score: player.score, color: colorOf(player.n), n: player.n, level: room.level || "basis" });
      if (room.phase === "plan") {
        // Binnen tijdens het plannen: meteen een robot, als er plaats is.
        if (!room.robots[id] || !room.robots[id].alive) {
          if (this.spawn(id)) {
            await this.save();
            this.toHosts({ type: "board", board: this.publicBoard() });
          }
        }
        this.send(ws, this.planMessage(id));
        this.toHosts(this.progress());
      } else if (room.phase === "run") {
        this.send(ws, { type: "watch", message: "De robots rijden. Je doet mee vanaf de volgende ronde." });
      }
      this.toHosts(this.lobbyInfo());
      return;
    }

    if (message.type === "program") {
      const id = attachment.playerId;
      const robot = id && room.robots[id];
      if (room.phase !== "plan" || !robot || !robot.alive || Date.now() > room.deadline + 1500) {
        return;
      }
      if (!Array.isArray(message.cmds) || message.cmds.length > PROGRAM_LENGTH) {
        return;
      }
      const allowed = LEVELS[room.level || "basis"];
      const cmds = message.cmds.filter((name) => typeof name === "string" && allowed.includes(name));
      room.programs[id] = { cmds, ready: message.ready === true };
      await this.save();
      const progress = this.progress();
      this.toHosts(progress);
    }
  }

  async onHost(ws, message) {
    const room = this.room;

    if (message.type === "hello") {
      // Het deck zegt welk spel het is (arena of doolhof), zodat de gsm de juiste titel toont.
      if (typeof message.level === "string" && Object.hasOwn(LEVELS, message.level) && room.phase !== "plan" && room.phase !== "run") {
        room.level = message.level;
        await this.save();
      }
      this.send(ws, this.lobbyInfo());
      return;
    }

    if (message.type === "start") {
      if (room.phase === "plan" || room.phase === "run") {
        return;
      }
      const online = this.onlineIds();
      room.level = typeof message.level === "string" && Object.hasOwn(LEVELS, message.level) ? message.level : "basis";
      if (!room.board || (room.board.level || "basis") !== room.level) {
        // Nieuw level: nieuw bord, iedereen start opnieuw. De punten blijven.
        room.robots = {};
        this.makeBoard(online.size);
      }
      // Wie weg is, verdwijnt van het bord. Wie uitgeschakeld was of nieuw is, komt terug.
      for (const id of Object.keys(room.robots)) {
        if (!online.has(id)) {
          delete room.robots[id];
        }
      }
      for (const id of Object.keys(room.robots)) {
        if (!room.robots[id].alive) {
          delete room.robots[id];
        }
      }
      for (const id of online) {
        if (!room.robots[id]) {
          this.spawn(id);
        }
      }
      // Level 2: meer sterren, zodat GetStarDistance() vaak iets oplevert. Level 3: het doolhof ligt er vol mee.
      const starCount =
        room.level === "maze"
          ? Math.max(12, online.size + 6)
          : room.level === "return"
            ? Math.max(5, Math.round(online.size / 2))
            : Math.max(3, Math.round(online.size / 3));
      while (room.board.stars.length < starCount) {
        const cell = this.freeCell();
        if (!cell) {
          break;
        }
        room.board.stars.push(cell);
      }
      if (room.board.powers) {
        const powerCount = clamp(Math.round(online.size / 6), 2, 6);
        while (room.board.powers.length < powerCount) {
          const cell = this.freeCell(2);
          if (!cell) {
            break;
          }
          room.board.powers.push(cell);
        }
      }
      room.seconds = clamp(Number(message.seconds) || 45, 10, 120);
      room.round++;
      room.phase = "plan";
      room.programs = {};
      room.results = null;
      room.deadline = Date.now() + room.seconds * 1000;
      await this.save();
      this.toHosts({ type: "planning", round: room.round, seconds: room.seconds, board: this.publicBoard() });
      this.toPlayers((id) => this.planMessage(id));
      this.toHosts(this.progress());
      return;
    }

    if (message.type === "execute") {
      if (room.phase !== "plan") {
        return;
      }
      room.phase = "run";
      const start = this.publicBoard();
      const robots = [];
      for (const [id, robot] of Object.entries(room.robots)) {
        const player = room.players[id];
        if (player && robot.alive) {
          robot.id = id;
          robot.n = player.n;
          robots.push(robot);
        }
      }
      const programs = {};
      for (const [id, program] of Object.entries(room.programs)) {
        programs[id] = program.cmds;
      }
      const { ticks, stats } = simulate(room.board, robots, programs, { missCost: room.level === "basis" ? 0 : MISS_COST });
      // Per speler de returnwaarden van zijn oproepen, zodat de gsm ze kan tonen.
      room.values = {};
      for (const robot of robots) {
        room.values[robot.id] = ticks.map((tick) => (Object.hasOwn(tick.values, robot.n) ? tick.values[robot.n] : null));
      }
      for (const robot of robots) {
        delete robot.id;
        delete robot.n;
      }
      const roundTop = [];
      for (const [id, stat] of Object.entries(stats)) {
        const player = room.players[id];
        if (player) {
          player.score = Math.max(0, player.score + stat.points);
          if (stat.points > 0) {
            roundTop.push({ name: player.name, points: stat.points, color: colorOf(player.n) });
          }
        }
      }
      roundTop.sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
      let knockouts = 0;
      let bugs = 0;
      let bitten = 0;
      for (const stat of Object.values(stats)) {
        knockouts += stat.knockouts;
        bugs += stat.bugs;
        bitten += stat.bitten;
      }
      room.results = stats;
      await this.save();
      this.toHosts({ type: "timeline", round: room.round, start, ticks, roundTop: roundTop.slice(0, 3), knockouts, bugs, bitten });
      this.toPlayers((id) => {
        const program = room.programs[id];
        return room.robots[id] ? { type: "run", cmds: program ? program.cmds : [] } : null;
      });
      return;
    }

    if (message.type === "tick") {
      const index = Number(message.index);
      if (room.phase === "run" && Number.isInteger(index) && index >= 0 && index < PROGRAM_LENGTH) {
        this.toPlayers((id) => {
          const values = room.values && room.values[id];
          return { type: "tick", index, value: values ? values[index] : null };
        });
      }
      return;
    }

    if (message.type === "finish") {
      if (room.phase !== "run") {
        return;
      }
      room.phase = "done";
      await this.save();
      const ranking = this.ranking();
      const rankOf = new Map(ranking.map((entry, index) => [entry.id, index + 1]));
      this.toPlayers((id) => {
        const stat = (room.results && room.results[id]) || null;
        const robot = room.robots[id];
        return {
          type: "roundResult",
          round: room.round,
          played: !!stat,
          stat,
          missCost: room.level === "basis" ? 0 : MISS_COST,
          lives: robot ? robot.lives : 0,
          alive: robot ? robot.alive : false,
          score: room.players[id].score,
          rank: rankOf.get(id),
          total: ranking.length,
        };
      });
      return;
    }

    if (message.type === "leaderboard") {
      const ranking = this.ranking();
      const top = ranking.slice(0, 5).map((entry) => ({ name: entry.name, score: entry.score }));
      const rankOf = new Map(ranking.map((entry, index) => [entry.id, index + 1]));
      this.toPlayers((id) => ({ type: "leaderboard", top, rank: rankOf.get(id), score: room.players[id].score, total: ranking.length }));
      this.toHosts({ type: "leaderboard", top, total: ranking.length });
      return;
    }

    if (message.type === "end") {
      await this.alarm();
      await this.ctx.storage.deleteAlarm();
      return;
    }

    if (message.type === "idle") {
      if (room.phase === "plan" || room.phase === "run") {
        return;
      }
      this.toPlayers(() => ({ type: "idle" }));
    }
  }
}
