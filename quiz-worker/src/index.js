import { DurableObject } from "cloudflare:workers";
import qrcode from "qrcode-generator";
import PLAYER_HTML from "./player.html";
import ARENA_HTML from "./arena.html";
import DUEL_HTML from "./duel.html";
import MOCK_HTML from "./mock.html";
import MOCK_HOST_HTML from "./mock-host.html";
import ZEESLAG_HTML from "./zeeslag.html";
import {
  CODE_RE,
  CORS,
  MAX_MESSAGE,
  ROOM_HOURS,
  cleanName,
  cleanText,
  createRoom,
  json,
  randomKey,
  sameText,
  uniqueName,
} from "./common.js";

export { ArenaRoom } from "./arena.js";
export { DuelRoom } from "./duel.js";
export { MockRoom } from "./mock.js";
export { BattleRoom } from "./zeeslag.js";

const PAGE_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-cache",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

const MAX_PLAYERS = 200;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: CORS });
    }

    if (url.pathname === "/" && request.method === "GET") {
      return new Response(PLAYER_HTML, { headers: PAGE_HEADERS });
    }

    if (url.pathname === "/arena" && request.method === "GET") {
      return new Response(ARENA_HTML, { headers: PAGE_HEADERS });
    }

    if (url.pathname === "/duel" && request.method === "GET") {
      return new Response(DUEL_HTML, { headers: PAGE_HEADERS });
    }

    if (url.pathname === "/zeeslag" && request.method === "GET") {
      return new Response(ZEESLAG_HTML, { headers: PAGE_HEADERS });
    }

    if (url.pathname === "/mock" && request.method === "GET") {
      return new Response(MOCK_HTML, { headers: PAGE_HEADERS });
    }

    if (url.pathname === "/mock/host" && request.method === "GET") {
      return new Response(MOCK_HOST_HTML, { headers: PAGE_HEADERS });
    }

    if (url.pathname === "/qr.svg" && request.method === "GET") {
      const code = (url.searchParams.get("c") || "").toUpperCase();
      if (!CODE_RE.test(code)) {
        return new Response("Ongeldige code", { status: 400, headers: CORS });
      }
      const qr = qrcode(0, "M");
      const game = url.searchParams.get("g");
      const pages = { arena: "/arena", duel: "/duel", mock: "/mock", zeeslag: "/zeeslag" };
      const page = pages[game] || "/";
      qr.addData(`${url.origin}${page}?c=${code}`);
      qr.make();
      return new Response(qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true }), {
        headers: {
          "Content-Type": "image/svg+xml",
          "Cache-Control": "public, max-age=86400",
          ...CORS,
        },
      });
    }

    if (url.pathname === "/api/room" && request.method === "POST") {
      return createRoom(request, env, env.ROOMS, "/");
    }

    if (url.pathname === "/api/arena" && request.method === "POST") {
      return createRoom(request, env, env.ARENAS, "/arena");
    }

    if (url.pathname === "/api/duel" && request.method === "POST") {
      return createRoom(request, env, env.DUELS, "/duel");
    }

    if (url.pathname === "/api/zeeslag" && request.method === "POST") {
      return createRoom(request, env, env.BATTLES, "/zeeslag");
    }

    if (url.pathname === "/api/mock" && request.method === "POST") {
      return createRoom(request, env, env.MOCKS, "/mock");
    }

    const room = url.pathname.match(/^\/api\/(room|arena|duel|mock|zeeslag)\/([A-Za-z0-9]{5})(\/ws)?$/);
    if (room) {
      const code = room[2].toUpperCase();
      if (!CODE_RE.test(code)) {
        return json({ error: "Onbekende code" }, 404);
      }
      const namespace = { arena: env.ARENAS, duel: env.DUELS, mock: env.MOCKS, zeeslag: env.BATTLES }[room[1]] || env.ROOMS;
      const stub = namespace.get(namespace.idFromName(code));
      if (room[3]) {
        if (request.headers.get("Upgrade") !== "websocket") {
          return new Response("WebSocket verwacht", { status: 426 });
        }
        return stub.fetch(request);
      }
      const response = await stub.fetch("https://room/exists");
      return json({ exists: response.ok }, response.ok ? 200 : 404);
    }

    return new Response("Niet gevonden", { status: 404 });
  },
};

export class QuizRoom extends DurableObject {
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
      this.room = { code, hostKey, players: {}, question: null, answers: {} };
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
        ws.close(1000, "De quiz is afgelopen");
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
    return { type: "lobby", code: this.room.code, count: names.length, names: names.slice(-40) };
  }

  ranking() {
    return Object.entries(this.room.players)
      .map(([id, player]) => ({ id, name: player.name, score: player.score }))
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  }

  publicQuestion() {
    const question = this.room.question;
    return {
      type: "question",
      qid: question.qid,
      title: question.title,
      prompt: question.prompt,
      code: question.code,
      options: question.options,
      remaining: Math.max(0, Math.ceil((question.deadline - Date.now()) / 1000)),
    };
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
          this.send(ws, { type: "error", message: "De quiz zit vol." });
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
      const question = room.question;
      if (question && question.open) {
        if (room.answers[id]) {
          this.send(ws, { type: "answered" });
        } else if (Date.now() < question.deadline) {
          this.send(ws, this.publicQuestion());
        }
      }
      this.toHosts(this.lobbyInfo());
      return;
    }

    if (message.type === "answer") {
      const id = attachment.playerId;
      const question = room.question;
      if (!id || !question || !question.open || message.qid !== question.qid || room.answers[id]) {
        return;
      }
      if (Date.now() > question.deadline + 1500) {
        this.send(ws, { type: "late" });
        return;
      }
      const choice = Number(message.choice);
      if (!Number.isInteger(choice) || choice < 0 || choice >= question.options.length) {
        return;
      }
      room.answers[id] = { choice, ms: Date.now() - question.startedAt };
      await this.save();
      this.send(ws, { type: "answered" });
      this.toHosts({
        type: "progress",
        answered: Object.keys(room.answers).length,
        online: this.onlineIds().size,
      });
    }
  }

  async onHost(ws, message) {
    const room = this.room;

    if (message.type === "hello") {
      this.send(ws, this.lobbyInfo());
      return;
    }

    if (message.type === "ask") {
      const options = Array.isArray(message.options)
        ? message.options.slice(0, 6).map((option) => cleanText(String(option), 300))
        : [];
      const correct = Number(message.correct);
      const seconds = Math.min(120, Math.max(5, Number(message.seconds) || 30));
      if (options.length < 2 || !Number.isInteger(correct) || correct < 0 || correct >= options.length) {
        this.send(ws, { type: "error", message: "Ongeldige vraag" });
        return;
      }
      const now = Date.now();
      room.question = {
        qid: cleanText(String(message.qid || ""), 100) || randomKey(4),
        title: cleanText(message.title, 300),
        prompt: cleanText(message.prompt, 600),
        code: cleanText(message.code, 4000),
        options,
        correct,
        seconds,
        startedAt: now,
        deadline: now + seconds * 1000,
        open: true,
      };
      room.answers = {};
      await this.save();
      const question = this.publicQuestion();
      for (const player of this.players()) {
        this.send(player, question);
      }
      this.toHosts({ type: "asked", qid: room.question.qid, seconds, online: this.onlineIds().size });
      return;
    }

    if (message.type === "reveal") {
      const question = room.question;
      if (!question) {
        return;
      }
      if (question.open) {
        question.open = false;
        for (const [id, answer] of Object.entries(room.answers)) {
          const player = room.players[id];
          if (!player) {
            continue;
          }
          if (answer.choice === question.correct) {
            // Vooral punten voor juist, een kleine bonus voor snelheid.
            const left = Math.max(0, 1 - answer.ms / (question.seconds * 1000));
            answer.points = 100 + Math.round(20 * left);
            player.score += answer.points;
          } else {
            answer.points = 0;
          }
        }
        await this.save();
      }
      const counts = question.options.map(() => 0);
      for (const answer of Object.values(room.answers)) {
        counts[answer.choice]++;
      }
      // De top 3 van deze vraag: wie het snelst juist antwoordde.
      const fastestIds = Object.entries(room.answers)
        .filter(([id, answer]) => answer.choice === question.correct && room.players[id])
        .sort((a, b) => a[1].ms - b[1].ms)
        .slice(0, 3)
        .map(([id]) => id);
      const fastest = fastestIds.map((id) => ({
        name: room.players[id].name,
        points: room.answers[id].points || 0,
        ms: room.answers[id].ms,
      }));
      const ranking = this.ranking();
      const rankOf = new Map(ranking.map((entry, index) => [entry.id, index + 1]));
      for (const player of this.players()) {
        const attachment = player.deserializeAttachment();
        const id = attachment && attachment.playerId;
        if (!id || !room.players[id]) {
          continue;
        }
        const answer = room.answers[id];
        this.send(player, {
          type: "result",
          correct: question.correct,
          correctText: question.options[question.correct],
          yourChoice: answer ? answer.choice : null,
          points: answer ? answer.points || 0 : 0,
          score: room.players[id].score,
          rank: rankOf.get(id),
          total: ranking.length,
          fast: fastestIds.indexOf(id) + 1,
        });
      }
      this.toHosts({
        type: "results",
        qid: question.qid,
        counts,
        correct: question.correct,
        answered: Object.keys(room.answers).length,
        fastest,
      });
      return;
    }

    if (message.type === "leaderboard") {
      const ranking = this.ranking();
      const top = ranking.slice(0, 5).map((entry) => ({ name: entry.name, score: entry.score }));
      ranking.forEach((entry, index) => {
        entry.rank = index + 1;
      });
      const byId = new Map(ranking.map((entry) => [entry.id, entry]));
      for (const player of this.players()) {
        const attachment = player.deserializeAttachment();
        const entry = attachment && byId.get(attachment.playerId);
        if (entry) {
          this.send(player, { type: "leaderboard", top, rank: entry.rank, score: entry.score, total: ranking.length });
        }
      }
      this.toHosts({ type: "leaderboard", top, total: ranking.length });
      return;
    }

    if (message.type === "end") {
      await this.alarm();
      await this.ctx.storage.deleteAlarm();
      return;
    }

    if (message.type === "idle") {
      if (room.question) {
        room.question.open = false;
        await this.save();
      }
      for (const player of this.players()) {
        this.send(player, { type: "idle" });
      }
    }
  }
}
