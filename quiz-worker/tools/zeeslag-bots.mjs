// Bots voor een lokaal Zeeslag-spel: ze leggen hun schepen en schieten elke ronde willekeurig.
// Gebruik: node tools/zeeslag-bots.mjs <kamercode> <aantal> [basis-url]
//   bv.    node tools/zeeslag-bots.mjs KSP5S 10 http://localhost:8792
// De docent start het spel gewoon via de overlay in het deck (?quiz=http://localhost:8792).
// Voor een nieuw spel: kopieer dit bestand en pas de berichten (place, plan, ...) aan.

const [code, count = "10", base = "http://localhost:8792"] = process.argv.slice(2);
if (!code) {
  console.error("Gebruik: node tools/zeeslag-bots.mjs <kamercode> <aantal> [basis-url]");
  process.exit(1);
}
const names = ["Kapitein", "Piraat", "Matroos", "Stuurman", "Kok", "Bootsman", "Kajuit", "Loods", "Visser", "Zeemeeuw"];
const wsBase = base.replace(/^http/, "ws");
const cellsOf = (p, len) => Array.from({ length: len }, (_, i) => (p.dir === "h" ? [p.r, p.c + i] : [p.r + i, p.c]));
const pick = (list) => list[Math.floor(Math.random() * list.length)];
let open = 0;

function bot(name) {
  const ws = new WebSocket(`${wsBase}/api/zeeslag/${code}/ws?role=player`);
  open++;
  ws.onopen = () => ws.send(JSON.stringify({ type: "join", name }));
  ws.onmessage = (event) => {
    const m = JSON.parse(event.data);
    if (m.type === "roundResult") {
      console.log(name, "ronde", m.round, m.result ? m.result.shots.map((x) => x.outcome).join("+") || "-" : "-", "score", m.score, m.won ? "WINT" : "");
    }
    if (m.type === "place") {
      // Willekeurige vloot zonder overlap tussen de eigen schepen.
      for (;;) {
        const ships = m.lengths.map((len) => {
          const dir = Math.random() < 0.5 ? "h" : "v";
          return { dir, r: Math.floor(Math.random() * (dir === "v" ? m.rows - len + 1 : m.rows)), c: Math.floor(Math.random() * (dir === "h" ? m.cols - len + 1 : m.cols)) };
        });
        const taken = new Set();
        const overlap = ships.some((ship, i) => cellsOf(ship, m.lengths[i]).some((cell) => taken.has(String(cell)) || !taken.add(String(cell))));
        if (!overlap) {
          setTimeout(() => ws.send(JSON.stringify({ type: "placeShip", ships, ready: true })), 300);
          break;
        }
      }
    }
    if (m.type === "plan" && m.me) {
      const own = new Set(m.me.boats.flatMap((boat) => boat.cells).map(([r, c]) => r + "," + c));
      const free = [];
      m.sea.shots.forEach((row, r) => row.forEach((v, c) => {
        if (v === 0 && !own.has(r + "," + c)) {
          free.push([r, c]);
        }
      }));
      // Zoveel schoten als de ronde toelaat, op verschillende vakjes.
      const shots = [];
      for (let k = 0; k < (m.shotsPerRound || 1) && free.length; k++) {
        const [r, c] = free.splice(Math.floor(Math.random() * free.length), 1)[0];
        shots.push({ r, c });
      }
      if (shots.length) {
        setTimeout(() => ws.send(JSON.stringify({ type: "shoot", shots, ready: true })), 300);
      }
    }
  };
  ws.onclose = (event) => {
    console.log(name, "verbinding dicht", event.reason);
    if (--open === 0) {
      process.exit(0);
    }
  };
}

for (let i = 0; i < Number(count); i++) {
  bot(names[i % names.length] + (i >= names.length ? i : ""));
}
