import { DurableObject } from "cloudflare:workers";
import { MAX_MESSAGE, ROOM_HOURS, cleanName, randomKey, sameText, uniqueName } from "./common.js";
import {
  FIELDS,
  FIELD_ORDER,
  OUTCOMES,
  ROUNDS,
  TESTS,
  answerOf,
  cleanChoice,
  choiceKey,
  describeChoice,
  describeConfig,
  judgeChoice,
  runTest,
  testCode,
} from "./mock-sim.js";

// "Jij bent de mock server" (Testing & Security, les 10).
// Iedereen speelt voor zichzelf. De rondes staan op de server (mock-sim.js): de docent kiest
// alleen welke ronde start. Zo kan niemand een antwoord of een ronde vervalsen.
//   voorspel:    kies wat de test doet tegen deze Mockoon-configuratie.
//   configureer: kies één response (of route) die je toevoegt; de server draait de tests.
// Juist = 100 punten + tot 50 punten snelheidsbonus.

const END_REASON = "Het spel is gesloten";
const MAX_PLAYERS = 200;
const POINTS = 100;
const BONUS = 50;

function secondsOf(round) {
  return round.seconds || (round.kind === "configureer" ? 90 : 45);
}

export class MockRoom extends DurableObject {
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
        round: -1,
        played: [],
        answers: {},
        startedAt: 0,
        deadline: 0,
        results: null,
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

  toHosts(data) {
    for (const ws of this.ctx.getWebSockets("host")) {
      this.send(ws, data);
    }
  }

  toPlayers(fn) {
    for (const ws of this.ctx.getWebSockets("player")) {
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
    for (const ws of this.ctx.getWebSockets("player")) {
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
    return {
      type: "lobby",
      code: this.room.code,
      count: names.length,
      names: names.slice(-60),
      phase: this.room.phase,
      round: this.room.round,
      played: this.room.played,
      rounds: ROUNDS.map((round, index) => ({ index, kind: round.kind, title: round.title, seconds: secondsOf(round) })),
    };
  }

  ranking() {
    return Object.entries(this.room.players)
      .map(([id, player]) => ({ id, name: player.name, score: player.score }))
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  }

  // Wat iedereen te zien krijgt van een ronde: geen antwoord, geen uitleg.
  roundView(index) {
    const round = ROUNDS[index];
    const view = {
      index,
      number: index + 1,
      total: ROUNDS.length,
      kind: round.kind,
      title: round.title,
      task: round.task,
      config: describeConfig(round.config),
    };
    if (round.kind === "voorspel") {
      const test = TESTS[round.test];
      view.test = { name: test.name, code: testCode(test) };
      view.options = round.options.map((id) => ({ id, label: OUTCOMES[id] }));
    } else {
      const test = TESTS[round.target];
      view.test = { name: test.name, code: testCode(test) };
      view.suite = round.suite.map((key) => TESTS[key].short || TESTS[key].name);
      view.fields = FIELD_ORDER.map((field) => ({ id: field, label: FIELDS[field].label, options: FIELDS[field].options }));
    }
    return view;
  }

  planMessage(id) {
    const room = this.room;
    const entry = room.answers[id];
    if (!entry) {
      return { type: "watch", message: "Deze ronde is al bezig. Je speelt mee vanaf de volgende ronde." };
    }
    return {
      type: "plan",
      round: this.roundView(room.round),
      remaining: Math.max(0, Math.ceil((room.deadline - Date.now()) / 1000)),
      answer: entry.answer,
      ready: entry.ready,
    };
  }

  progress() {
    const online = this.onlineIds();
    let playing = 0;
    let ready = 0;
    for (const id of online) {
      const entry = this.room.answers[id];
      if (entry) {
        playing++;
        if (entry.ready) {
          ready++;
        }
      }
    }
    return { type: "progress", online: online.size, playing, ready };
  }

  welcome(id) {
    const player = this.room.players[id];
    return { type: "welcome", playerId: id, name: player.name, score: player.score };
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

  // Een antwoord nakijken en netjes maken. Null als het niet past bij de ronde.
  readAnswer(round, answer) {
    if (round.kind === "voorspel") {
      return typeof answer === "string" && round.options.includes(answer) ? answer : null;
    }
    return cleanChoice(answer);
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
        room.players[id] = { name, score: 0 };
        await this.save();
      }
      ws.serializeAttachment({ role: "player", playerId: id });
      this.send(ws, this.welcome(id));
      if (room.phase === "plan") {
        if (!room.answers[id]) {
          room.answers[id] = { answer: null, ready: false, at: 0 };
          await this.save();
        }
        this.send(ws, this.planMessage(id));
        this.toHosts(this.progress());
      } else if (room.phase === "reveal" && room.results && room.results[id]) {
        this.send(ws, room.results[id]);
      }
      this.toHosts(this.lobbyInfo());
      return;
    }

    if (message.type === "answer") {
      const id = attachment.playerId;
      const entry = id && room.answers[id];
      if (room.phase !== "plan" || !entry || entry.ready || Date.now() > room.deadline + 1500) {
        return;
      }
      const answer = this.readAnswer(ROUNDS[room.round], message.answer);
      if (!answer) {
        return;
      }
      entry.answer = answer;
      entry.ready = true;
      entry.at = Date.now();
      await this.save();
      this.toHosts(this.progress());
    }
  }

  bonus(at) {
    const room = this.room;
    const total = room.deadline - room.startedAt;
    if (!at || total <= 0) {
      return 0;
    }
    const left = Math.max(0, Math.min(1, (room.deadline - at) / total));
    return Math.round(BONUS * left);
  }

  // De ronde uitrekenen: punten, en wat het scherm en elke gsm te zien krijgen.
  resolve() {
    const room = this.room;
    const round = ROUNDS[room.round];
    const stats = {};
    const perPlayer = {};
    let correctCount = 0;
    let answered = 0;
    const players = Object.keys(room.answers).filter((id) => room.players[id]);

    if (round.kind === "voorspel") {
      const run = runTest(round.config, TESTS[round.test]);
      const counts = {};
      for (const option of round.options) {
        counts[option] = 0;
      }
      for (const id of players) {
        const entry = room.answers[id];
        const correct = entry.answer === run.outcome;
        if (entry.answer) {
          answered++;
          counts[entry.answer]++;
        }
        const points = correct ? POINTS + this.bonus(entry.at) : 0;
        if (correct) {
          correctCount++;
        }
        room.players[id].score += points;
        perPlayer[id] = {
          correct,
          points,
          answer: entry.answer ? OUTCOMES[entry.answer] : null,
        };
      }
      stats.host = {
        type: "reveal",
        kind: round.kind,
        round: this.roundView(room.round),
        answer: run.outcome,
        answerLabel: OUTCOMES[run.outcome],
        counts: round.options.map((id) => ({ id, label: OUTCOMES[id], count: counts[id], correct: id === run.outcome })),
        run: { name: run.name, green: run.green, detail: run.detail, ms: run.ms },
        why: round.why,
        players: players.length,
        answered,
        correctCount,
      };
      for (const id of players) {
        stats[id] = {
          type: "result",
          kind: round.kind,
          title: round.title,
          ...perPlayer[id],
          right: OUTCOMES[run.outcome],
          detail: run.detail,
          why: round.why,
        };
      }
    } else {
      const groups = new Map();
      for (const id of players) {
        const entry = room.answers[id];
        let judged = null;
        if (entry.answer) {
          answered++;
          judged = judgeChoice(round, entry.answer);
          const key = choiceKey(entry.answer);
          const group = groups.get(key) || { choice: entry.answer, count: 0, judged };
          group.count++;
          groups.set(key, group);
        }
        const correct = !!judged && judged.correct;
        const points = correct ? POINTS + this.bonus(entry.at) : 0;
        if (correct) {
          correctCount++;
        }
        room.players[id].score += points;
        perPlayer[id] = {
          correct,
          points,
          answer: entry.answer ? describeChoice(entry.answer) : null,
          target: judged ? { name: judged.target.name, green: judged.target.green, detail: judged.target.detail } : null,
          broken: judged ? judged.broken : [],
        };
      }
      const solution = judgeChoice(round, round.solution);
      stats.host = {
        type: "reveal",
        kind: round.kind,
        round: this.roundView(room.round),
        groups: [...groups.values()]
          .sort((a, b) => b.count - a.count)
          .slice(0, 5)
          .map((group) => ({
            label: describeChoice(group.choice),
            count: group.count,
            correct: group.judged.correct,
            results: [group.judged.target, ...group.judged.suite].map((r) => ({ name: r.name, green: r.green, detail: r.detail })),
          })),
        solution: {
          label: describeChoice(round.solution),
          results: [solution.target, ...solution.suite].map((r) => ({ name: r.name, green: r.green, detail: r.detail })),
        },
        why: round.why,
        players: players.length,
        answered,
        correctCount,
      };
      for (const id of players) {
        stats[id] = {
          type: "result",
          kind: round.kind,
          title: round.title,
          ...perPlayer[id],
          right: describeChoice(round.solution),
          why: round.why,
        };
      }
    }

    const ranking = this.ranking();
    const rankOf = new Map(ranking.map((entry, index) => [entry.id, index + 1]));
    for (const id of players) {
      stats[id].score = room.players[id].score;
      stats[id].rank = rankOf.get(id);
      stats[id].total = ranking.length;
    }
    return stats;
  }

  async onHost(ws, message) {
    const room = this.room;

    if (message.type === "hello") {
      this.send(ws, this.lobbyInfo());
      if (room.phase === "plan") {
        this.send(ws, {
          type: "planning",
          round: this.roundView(room.round),
          remaining: Math.max(0, Math.ceil((room.deadline - Date.now()) / 1000)),
        });
        this.send(ws, this.progress());
      } else if (room.phase === "reveal" && room.results) {
        this.send(ws, room.results.host);
      }
      return;
    }

    if (message.type === "start") {
      if (room.phase === "plan" && Date.now() - (room.startedAt || 0) < 5000) {
        return;
      }
      const index = Number(message.round);
      if (!Number.isInteger(index) || index < 0 || index >= ROUNDS.length) {
        this.send(ws, { type: "error", message: "Onbekende ronde" });
        return;
      }
      room.round = index;
      room.phase = "plan";
      room.results = null;
      room.answers = {};
      for (const id of this.onlineIds()) {
        room.answers[id] = { answer: null, ready: false, at: 0 };
      }
      if (!room.played.includes(index)) {
        room.played.push(index);
      }
      const seconds = Math.min(180, Math.max(15, Number(message.seconds) || secondsOf(ROUNDS[index])));
      room.startedAt = Date.now();
      room.deadline = room.startedAt + seconds * 1000;
      await this.save();
      this.toHosts({ type: "planning", round: this.roundView(index), remaining: seconds });
      this.toPlayers((id) => this.planMessage(id));
      this.toHosts(this.progress());
      this.toHosts(this.lobbyInfo());
      return;
    }

    if (message.type === "reveal") {
      if (room.phase !== "plan") {
        return;
      }
      room.phase = "reveal";
      room.results = this.resolve();
      await this.save();
      this.toHosts(room.results.host);
      this.toPlayers((id) => room.results[id] || { type: "watch", message: "Je speelde deze ronde niet mee. Kijk naar het scherm." });
      this.toHosts(this.lobbyInfo());
      return;
    }

    if (message.type === "leaderboard") {
      if (room.phase === "plan") {
        return;
      }
      const ranking = this.ranking();
      const top = ranking.slice(0, 8).map((entry) => ({ name: entry.name, score: entry.score }));
      const rankOf = new Map(ranking.map((entry, index) => [entry.id, index + 1]));
      this.toPlayers((id) => ({
        type: "leaderboard",
        top: top.slice(0, 5),
        rank: rankOf.get(id),
        score: room.players[id].score,
        total: ranking.length,
      }));
      this.toHosts({ type: "leaderboard", top, total: ranking.length });
      return;
    }

    if (message.type === "end") {
      await this.alarm();
      await this.ctx.storage.deleteAlarm();
    }
  }
}
