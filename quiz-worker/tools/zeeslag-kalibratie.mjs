// Kalibratie van Zeeslag: speelt per klasgrootte 200 spelen met de echte spelregels (src/zeeslag-sim.js)
// en toont hoeveel spelers er op het einde nog een schip hebben.
// Gebruik: node tools/zeeslag-kalibratie.mjs [rondes] [vakjes-per-speler,...]
//   bv.    node tools/zeeslag-kalibratie.mjs 12 10,12,14
// Doel: meestal 0 of 1 overlever, bij grote klassen soms 2 of 3. Te veel overlevers: kleinere zee of meer rondes.
//
// De bots spelen een beetje slim: in 70% van de gevallen schieten ze naast een treffer, anders willekeurig.
// Voor een nieuw spel: kopieer dit bestand en vervang game() door een ronde van dat spel.

import * as s from "../src/zeeslag-sim.js";

const maxRounds = Number(process.argv[2] || s.MAX_ROUNDS);
const perList = (process.argv[3] || String(s.CELLS_PER_PLAYER)).split(",").map(Number);
const GAMES = 200;

function game(players, per) {
  const { rows, cols } = s.seaSize(players, per);
  const shots = s.makeShots(rows, cols);
  const ships = {};
  for (let i = 0; i < players; i++) {
    ships["p" + i] = s.randomFleet(rows, cols);
  }
  let round = 0;
  while (round < maxRounds && s.afloat(ships).length > 1 && !s.seaFull(shots)) {
    round++;
    const wreck = new Set(Object.values(ships).flatMap((f) => f.boats.filter((b) => b.sunk).flatMap((b) => s.boatCells(b).map(([r, c]) => r + "," + c))));
    const targets = [];
    shots.forEach((row, r) => row.forEach((v, c) => {
      if (v === s.HIT && !wreck.has(r + "," + c)) {
        for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const y = r + dr;
          const x = c + dc;
          if (y >= 0 && x >= 0 && y < rows && x < cols && shots[y][x] === s.SEA) {
            targets.push([y, x]);
          }
        }
      }
    }));
    const choices = {};
    for (const id of Object.keys(ships)) {
      const own = new Set(s.fleetCells(ships[id]).map(([r, c]) => r + "," + c));
      let pool = targets.filter(([r, c]) => !own.has(r + "," + c));
      if (!pool.length || Math.random() < 0.3) {
        pool = [];
        shots.forEach((row, r) => row.forEach((v, c) => {
          if (v === s.SEA && !own.has(r + "," + c)) {
            pool.push([r, c]);
          }
        }));
      }
      // SHOTS verschillende vakjes uit de pool.
      choices[id] = [];
      for (let k = 0; k < s.SHOTS && pool.length; k++) {
        const [r, c] = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
        choices[id].push({ r, c });
      }
    }
    s.resolveRound(shots, ships, choices, round);
  }
  return { size: rows + "x" + cols, rounds: round, left: s.afloat(ships).length };
}

for (const players of [10, 20, 30, 40]) {
  for (const per of perList) {
    let left = 0;
    let rounds = 0;
    let size = "";
    const spread = [0, 0, 0, 0];
    for (let i = 0; i < GAMES; i++) {
      const g = game(players, per);
      left += g.left;
      rounds += g.rounds;
      size = g.size;
      spread[Math.min(3, g.left)]++;
    }
    console.log(`${players} spelers, ${per} vakjes/speler, zee ${size}: gemiddeld ${(left / GAMES).toFixed(1)} overlevers na ${(rounds / GAMES).toFixed(1)} rondes | 0:${spread[0]} 1:${spread[1]} 2:${spread[2]} 3+:${spread[3]}`);
  }
}
