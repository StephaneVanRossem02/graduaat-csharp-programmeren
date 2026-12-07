// Zeeslag: de spelregels, los van de verbinding (zo kan je ze apart testen).
//
// Eén grote zee voor iedereen, als 2D-array zoals in de les: zee[rij][kolom].
// Elke speler heeft een vloot van twee schepen (SHIPS: 3 en 2 vakjes), horizontaal of verticaal.
// Elke ronde vuurt iedereen SHOTS schoten, op verschillende vakjes.
// Je eigen schepen mogen elkaar niet overlappen. Die van verschillende spelers wel:
// anders zou "daar ligt al een schip" verraden waar iemand ligt.
// Zijn beide schepen gezonken, dan kan je niet meer winnen, maar je blijft schieten voor punten.
// Zo blijven er elke ronde evenveel schoten vallen en dunt de zee echt uit.
//
//   shots[r][c]  wat iedereen ziet: SEA (nog niet beschoten), MISS (water), HIT (raak)
//   ships[id]    een vloot: { boats: [boot, boot], sunk: false, sunkRound }
//   boot         { r, c, dir: "h" | "v", len, hits: [false, ...], sunk: false, sunkRound }

export const SHIPS = [3, 2];
export const SHOTS = 2;
export const MAX_ROUNDS = 12;
export const MAX_PLAYERS = 200;
export const CELLS_PER_PLAYER = 12;
export const MIN_CELLS = 140;

export const SEA = 0;
export const MISS = 1;
export const HIT = 2;

export const POINTS = { hit: 10, hitShared: 5, sink: 25, survive: 50 };

export function randomInt(max) {
  return crypto.getRandomValues(new Uint32Array(1))[0] % max;
}

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// Hoe groter de klas, hoe groter de zee: CELLS_PER_PLAYER vakjes per speler, minstens MIN_CELLS.
// Uit simulaties (twee schepen, twee schoten per ronde, 12 rondes, 200 spelen per klasgrootte):
//   8 spelers 10x14: gemiddeld 1,2 overlevers · 12 spelers 10x15: 0,6 · 16 spelers 12x16: 0,6
//   20 spelers 13x19: 0,6 · 25 spelers 15x20: 0,7 · 30 spelers 15x20: 0,4 (meestal 0 of 1 winnaar).
export function seaSize(players, perPlayer = CELLS_PER_PLAYER) {
  const cells = clamp(players * perPlayer, MIN_CELLS, 300);
  const rows = clamp(Math.round(Math.sqrt(cells * 0.75)), 6, 15);
  const cols = clamp(Math.ceil(cells / rows), 8, 20);
  return { rows, cols };
}

export function makeShots(rows, cols) {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => SEA));
}

// De vakjes van een schip: horizontaal gaat de kolom omhoog, verticaal de rij.
export function boatCells(boat) {
  const cells = [];
  for (let i = 0; i < boat.len; i++) {
    cells.push(boat.dir === "h" ? [boat.r, boat.c + i] : [boat.r + i, boat.c]);
  }
  return cells;
}

export function fleetCells(fleet) {
  return fleet.boats.flatMap(boatCells);
}

export function fits(rows, cols, r, c, dir, len) {
  if (!Number.isInteger(r) || !Number.isInteger(c) || (dir !== "h" && dir !== "v")) {
    return false;
  }
  const lastR = dir === "v" ? r + len - 1 : r;
  const lastC = dir === "h" ? c + len - 1 : c;
  return r >= 0 && c >= 0 && lastR < rows && lastC < cols;
}

export function newBoat(r, c, dir, len) {
  return { r, c, dir, len, hits: Array.from({ length: len }, () => false), sunk: false, sunkRound: 0 };
}

export function newFleet(boats) {
  return { boats, sunk: false, sunkRound: 0 };
}

// placements: [{ r, c, dir }] in de volgorde van SHIPS. "" als alles klopt, anders wat er mis is.
export function fleetProblem(rows, cols, placements) {
  if (!Array.isArray(placements) || placements.length !== SHIPS.length) {
    return "onvolledig";
  }
  const taken = new Set();
  for (let i = 0; i < SHIPS.length; i++) {
    const p = placements[i];
    if (!p || !fits(rows, cols, p.r, p.c, p.dir, SHIPS[i])) {
      return "buiten";
    }
    for (const [y, x] of boatCells({ r: p.r, c: p.c, dir: p.dir, len: SHIPS[i] })) {
      if (taken.has(y + "," + x)) {
        return "overlap";
      }
      taken.add(y + "," + x);
    }
  }
  return "";
}

export function placedFleet(placements) {
  return newFleet(placements.map((p, i) => newBoat(p.r, p.c, p.dir, SHIPS[i])));
}

export function randomFleet(rows, cols, random = randomInt) {
  for (;;) {
    const placements = SHIPS.map((len) => {
      const dir = random(2) === 0 ? "h" : "v";
      return { r: random(dir === "v" ? rows - len + 1 : rows), c: random(dir === "h" ? cols - len + 1 : cols), dir };
    });
    if (fleetProblem(rows, cols, placements) === "") {
      return placedFleet(placements);
    }
  }
}

export function ownsCell(fleet, r, c) {
  return fleetCells(fleet).some(([y, x]) => y === r && x === c);
}

// Eén ronde: alle schoten tellen tegelijk.
// shots: de publieke zee. ships: { id: vloot }. choices: { id: [{ r, c }, ...] } (hoogstens SHOTS) van alle spelers met een vloot, ook gezonken.
// Een schot op je eigen schip, op een vakje dat al beschoten is, of twee keer op hetzelfde vakje, telt niet.
// Geeft { results, cells, sunk, out } terug. results[id] = { shots: [{ r, c, outcome, points }], points, sank }.
// sunk per gezonken schip, out de spelers die nu helemaal gezonken zijn.
export function resolveRound(shots, ships, choices, round) {
  const rows = shots.length;
  const cols = shots[0].length;
  const byCell = new Map();
  for (const [id, list] of Object.entries(choices)) {
    const fleet = ships[id];
    if (!fleet || !Array.isArray(list)) {
      continue;
    }
    const mine = new Set();
    for (const choice of list.slice(0, SHOTS)) {
      if (!choice) {
        continue;
      }
      const { r, c } = choice;
      if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0 || r >= rows || c >= cols) {
        continue;
      }
      const key = r * cols + c;
      if (shots[r][c] !== SEA || ownsCell(fleet, r, c) || mine.has(key)) {
        continue;
      }
      mine.add(key);
      if (!byCell.has(key)) {
        byCell.set(key, { r, c, shooters: [] });
      }
      byCell.get(key).shooters.push(id);
    }
  }

  const results = {};
  for (const id of Object.keys(choices)) {
    if (ships[id]) {
      results[id] = { shots: [], points: 0, sank: [] };
    }
  }

  // Eerst alle treffers noteren, pas daarna kijken welke schepen gezonken zijn.
  const cells = [];
  const hitBy = new Map();
  for (const cell of byCell.values()) {
    const owners = new Set();
    for (const [id, fleet] of Object.entries(ships)) {
      for (const boat of fleet.boats) {
        if (boat.sunk) {
          continue;
        }
        const index = boatCells(boat).findIndex(([y, x]) => y === cell.r && x === cell.c);
        if (index >= 0) {
          boat.hits[index] = true;
          owners.add(id);
          hitBy.set(boat, (hitBy.get(boat) || []).concat(cell.shooters));
        }
      }
    }
    const hit = owners.size > 0;
    shots[cell.r][cell.c] = hit ? HIT : MISS;
    for (const id of cell.shooters) {
      const points = hit ? (cell.shooters.length > 1 ? POINTS.hitShared : POINTS.hit) : 0;
      results[id].shots.push({ r: cell.r, c: cell.c, outcome: hit ? (cell.shooters.length > 1 ? "hitShared" : "hit") : "miss", points });
      results[id].points += points;
    }
    cells.push({ r: cell.r, c: cell.c, hit, shooters: cell.shooters, owners: [...owners] });
  }

  const sunk = [];
  const out = [];
  for (const [id, fleet] of Object.entries(ships)) {
    for (const boat of fleet.boats) {
      if (!boat.sunk && boat.hits.every(Boolean)) {
        boat.sunk = true;
        boat.sunkRound = round;
        // Wie deze ronde een vakje van dit schip raakte, deelt de eer van het zinken.
        const by = [...new Set(hitBy.get(boat) || [])];
        for (const shooter of by) {
          if (results[shooter]) {
            results[shooter].points += POINTS.sink;
            results[shooter].sank.push({ id, len: boat.len });
          }
        }
        sunk.push({ id, by, len: boat.len, cells: boatCells(boat) });
      }
    }
    if (!fleet.sunk && fleet.boats.every((boat) => boat.sunk)) {
      fleet.sunk = true;
      fleet.sunkRound = round;
      out.push(id);
    }
  }
  return { results, cells, sunk, out };
}

export function afloat(ships) {
  return Object.keys(ships).filter((id) => !ships[id].sunk);
}

export function seaFull(shots) {
  return shots.every((row) => row.every((cell) => cell !== SEA));
}
