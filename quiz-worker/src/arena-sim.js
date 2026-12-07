// Spelregels van de robot-arena, los van Cloudflare (zo kan je ze ook gewoon met node testen).

export const COMMANDS = {
  step1: { steps: 1 },
  step2: { steps: 2 },
  step3: { steps: 3 },
  left: { turn: -1 },
  right: { turn: 1 },
  shoot: { shoot: true },
  // Level 2: methodes met een returnwaarde. De waarde wordt pas berekend op het moment van de oproep.
  stepFree: { sensor: "free" },
  stepStar: { sensor: "star" },
  shootIf: { shoot: true, sensor: "robot" },
  // Level 3 (doolhof): draai alleen als er een bug recht voor je zit.
  bugIf: { turn: -1, sensor: "bug" },
};
export const LEVELS = {
  basis: ["step1", "step2", "step3", "left", "right", "shoot"],
  return: ["step1", "step2", "step3", "left", "right", "shoot", "stepFree", "stepStar", "shootIf"],
  // Het doolhof is een eigen spel: niet schieten, wel sterren rapen en bugs ontwijken.
  maze: ["step1", "step2", "step3", "left", "right", "stepFree", "stepStar", "bugIf"],
};
export const PROGRAM_LENGTH = 5;
export const MAX_PLAYERS = 60;
export const LIVES = 3;
export const POINTS = { hit: 10, knockout: 20, star: 15, bug: 25 };
// Hoeveel oproepen de debugger 🔍 blijft werken, die waarin je hem oppakt inbegrepen.
export const DEBUG_CALLS = 3;
// 0 = boven, 1 = rechts, 2 = onder, 3 = links
const DIRS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

export function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

export function randomInt(max) {
  return crypto.getRandomValues(new Uint32Array(1))[0] % max;
}

export function colorOf(number) {
  return `hsl(${Math.round(number * 137.508) % 360} 70% 42%)`;
}

export function key(x, y) {
  return x + "," + y;
}

// Alle programma's van één ronde tegelijk uitvoeren.
// robots: lijst van { id, n, x, y, dir, lives, alive }; programs: { id: [oproep, ...] }
// options.missCost: punten die een gemiste laser kost (level 2), standaard 0.
// Level 3: board.bugs = [{ x, y, hx, hy }] (hx, hy = het nest) en board.powers = [[x, y]] (debuggers).
export function simulate(board, robots, programs, options = {}) {
  const missCost = options.missCost || 0;
  const crates = new Set(board.crates.map(([x, y]) => key(x, y)));
  const stars = board.stars.map((star) => star.slice());
  const bugs = (board.bugs || []).map((bug) => ({ ...bug }));
  const powers = (board.powers || []).map((power) => power.slice());
  const stats = {};
  for (const robot of robots) {
    stats[robot.id] = { points: 0, hits: 0, knockouts: 0, stars: 0, hitBy: 0, misses: 0, bugs: 0, bitten: 0 };
    robot.debug = 0;
  }
  const inside = (x, y) => x >= 0 && y >= 0 && x < board.w && y < board.h;
  const snapshot = () => {
    const result = {};
    for (const robot of robots) {
      result[robot.n] = [robot.x, robot.y, robot.dir, robot.lives, robot.alive ? 1 : 0, robot.debug > 0 ? 1 : 0];
    }
    return result;
  };
  const frame = (kind, extra) => ({
    kind,
    robots: snapshot(),
    stars: stars.map((star) => star.slice()),
    bugs: bugs.map((bug) => [bug.x, bug.y]),
    powers: powers.map((power) => power.slice()),
    ...extra,
  });
  const free = (x, y) => inside(x, y) && !crates.has(key(x, y));
  // IsBugAhead(): zit er een bug recht voor je, voor de eerste muur?
  const isBugAhead = (robot) => {
    const [dx, dy] = DIRS[robot.dir];
    let x = robot.x + dx;
    let y = robot.y + dy;
    while (free(x, y)) {
      if (bugs.some((bug) => bug.x === x && bug.y === y)) {
        return true;
      }
      x += dx;
      y += dy;
    }
    return false;
  };
  // Staat een robot op dezelfde plaats als een bug? Met de debugger vang je hem, anders bijt hij.
  const meetBugs = () => {
    let changed = false;
    for (const bug of bugs) {
      const robot = robots.find((other) => other.alive && other.x === bug.x && other.y === bug.y);
      if (!robot) {
        continue;
      }
      changed = true;
      if (robot.debug > 0) {
        stats[robot.id].bugs++;
        stats[robot.id].points += POINTS.bug;
      } else {
        stats[robot.id].bitten++;
        robot.lives = Math.max(0, robot.lives - 1);
        if (robot.lives === 0) {
          robot.alive = false;
        }
      }
      bug.x = bug.hx;
      bug.y = bug.hy;
    }
    return changed;
  };
  // Elke bug zet één stap naar de dichtstbijzijnde robot (kortste weg door het doolhof).
  const moveBugs = () => {
    if (bugs.length === 0) {
      return;
    }
    const distance = new Map();
    const queue = [];
    for (const robot of robots) {
      if (robot.alive) {
        distance.set(key(robot.x, robot.y), 0);
        queue.push([robot.x, robot.y]);
      }
    }
    for (let head = 0; head < queue.length; head++) {
      const [x, y] = queue[head];
      const next = distance.get(key(x, y)) + 1;
      for (const [dx, dy] of DIRS) {
        const nx = x + dx;
        const ny = y + dy;
        if (free(nx, ny) && !distance.has(key(nx, ny))) {
          distance.set(key(nx, ny), next);
          queue.push([nx, ny]);
        }
      }
    }
    for (const bug of bugs) {
      const here = distance.has(key(bug.x, bug.y)) ? distance.get(key(bug.x, bug.y)) : Infinity;
      let best = null;
      let bestDistance = here;
      for (const [dx, dy] of DIRS) {
        const nx = bug.x + dx;
        const ny = bug.y + dy;
        const d = distance.has(key(nx, ny)) ? distance.get(key(nx, ny)) : Infinity;
        const taken = bugs.some((other) => other !== bug && other.x === nx && other.y === ny);
        if (free(nx, ny) && !taken && d < bestDistance) {
          best = [nx, ny];
          bestDistance = d;
        }
      }
      if (best) {
        bug.x = best[0];
        bug.y = best[1];
      }
    }
  };
  const occupants = () => {
    const map = new Map();
    for (const robot of robots) {
      if (robot.alive) {
        map.set(key(robot.x, robot.y), robot);
      }
    }
    return map;
  };
  // Waar komt een laser van deze robot terecht? { x, y, hit } met hit de geraakte robot of null.
  const laser = (robot, occupant) => {
    const [dx, dy] = DIRS[robot.dir];
    let x = robot.x;
    let y = robot.y;
    for (;;) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inside(nx, ny) || crates.has(key(nx, ny))) {
        return { x, y, hit: null };
      }
      x = nx;
      y = ny;
      const other = occupant.get(key(x, y));
      if (other) {
        return { x, y, hit: other };
      }
    }
  };
  // CountFreeSteps(): vrije vakjes recht vooruit, tot een muur, krat of robot.
  const countFreeSteps = (robot, occupant) => {
    const [dx, dy] = DIRS[robot.dir];
    let count = 0;
    let x = robot.x + dx;
    let y = robot.y + dy;
    while (inside(x, y) && !crates.has(key(x, y)) && !occupant.has(key(x, y))) {
      count++;
      x += dx;
      y += dy;
    }
    return count;
  };
  // GetStarDistance(): afstand tot de eerste ster recht vooruit, 0 als er geen is (een krat houdt je zicht tegen).
  const getStarDistance = (robot) => {
    const [dx, dy] = DIRS[robot.dir];
    let distance = 0;
    let x = robot.x + dx;
    let y = robot.y + dy;
    while (inside(x, y) && !crates.has(key(x, y))) {
      distance++;
      if (stars.some(([sx, sy]) => sx === x && sy === y)) {
        return distance;
      }
      x += dx;
      y += dy;
    }
    return 0;
  };

  const ticks = [];
  for (let tick = 0; tick < PROGRAM_LENGTH; tick++) {
    const active = robots.filter((robot) => robot.alive);
    const calls = {};
    const values = {};
    const command = new Map();
    for (const robot of active) {
      const name = (programs[robot.id] || [])[tick] || null;
      calls[robot.n] = name;
      command.set(robot, name ? COMMANDS[name] : null);
    }
    const frames = [];

    // 1. Draaien (if (IsBugAhead()) TurnLeft(); draait alleen als de methode true teruggeeft)
    for (const robot of active) {
      const current = command.get(robot);
      if (current && current.sensor === "bug") {
        const ahead = isBugAhead(robot);
        values[robot.n] = ahead;
        if (!ahead) {
          continue;
        }
      }
      if (current && current.turn) {
        robot.dir = (robot.dir + current.turn + 4) % 4;
      }
    }
    frames.push(frame("turn"));

    // 2. Stappen: elke stap apart, zodat robots tegen elkaar botsen
    const remaining = new Map();
    const before = occupants();
    for (const robot of active) {
      const current = command.get(robot);
      if (current && current.steps) {
        remaining.set(robot, current.steps);
      } else if (current && (current.sensor === "free" || current.sensor === "star")) {
        const value = current.sensor === "free" ? countFreeSteps(robot, before) : getStarDistance(robot);
        values[robot.n] = value;
        if (value > 0) {
          remaining.set(robot, value);
        }
      }
    }
    const moved = new Set();
    for (let step = 0; step < board.w + board.h; step++) {
      const movers = [...remaining].filter(([, left]) => left > 0).map(([robot]) => robot);
      if (movers.length === 0) {
        break;
      }
      const occupant = occupants();
      const target = new Map();
      for (const robot of movers) {
        const [dx, dy] = DIRS[robot.dir];
        const nx = robot.x + dx;
        const ny = robot.y + dy;
        if (!inside(nx, ny) || crates.has(key(nx, ny))) {
          remaining.set(robot, 0);
          continue;
        }
        target.set(robot, [nx, ny]);
      }
      const count = new Map();
      for (const [x, y] of target.values()) {
        count.set(key(x, y), (count.get(key(x, y)) || 0) + 1);
      }
      const ok = new Map();
      for (const [robot, [x, y]] of target) {
        ok.set(robot, count.get(key(x, y)) === 1);
      }
      // Staat er een robot op het doel die zelf niet weg kan, dan bots je.
      let changed = true;
      while (changed) {
        changed = false;
        for (const [robot, [x, y]] of target) {
          if (!ok.get(robot)) {
            continue;
          }
          const other = occupant.get(key(x, y));
          if (!other) {
            continue;
          }
          const otherTarget = target.get(other);
          const swap = otherTarget && otherTarget[0] === robot.x && otherTarget[1] === robot.y;
          if (!otherTarget || !ok.get(other) || swap) {
            ok.set(robot, false);
            changed = true;
          }
        }
      }
      for (const [robot, [x, y]] of target) {
        if (ok.get(robot)) {
          robot.x = x;
          robot.y = y;
          remaining.set(robot, remaining.get(robot) - 1);
          moved.add(robot);
        } else {
          remaining.set(robot, 0);
        }
      }
      frames.push(frame("move"));
    }
    // Een ster pak je pas als je erop blijft staan, niet als je erover rijdt.
    let picked = false;
    for (const robot of moved) {
      const star = stars.findIndex(([sx, sy]) => sx === robot.x && sy === robot.y);
      if (star >= 0) {
        stars.splice(star, 1);
        stats[robot.id].stars++;
        stats[robot.id].points += POINTS.star;
        picked = true;
      }
    }
    // Een debugger 🔍 pak je ook pas als je erop blijft staan.
    for (const robot of moved) {
      const power = powers.findIndex(([px, py]) => px === robot.x && py === robot.y);
      if (power >= 0) {
        powers.splice(power, 1);
        robot.debug = DEBUG_CALLS;
        picked = true;
      }
    }
    if (meetBugs()) {
      picked = true;
    }
    if (picked) {
      frames[frames.length - 1] = frame(frames[frames.length - 1].kind);
    }

    // 2b. De bugs kruipen
    if (bugs.length > 0) {
      moveBugs();
      meetBugs();
      frames.push(frame("bugs"));
    }

    // 3. Schieten: alle lasers tegelijk
    // if (IsRobotAhead()) Shoot(); kijkt eerst, en schiet alleen als er een robot in de lijn staat.
    const occupant = occupants();
    const shooters = [];
    for (const robot of active) {
      const current = command.get(robot);
      if (!robot.alive || !current || !current.shoot) {
        continue;
      }
      if (current.sensor === "robot") {
        const ahead = laser(robot, occupant).hit !== null;
        values[robot.n] = ahead;
        if (!ahead) {
          continue;
        }
      }
      shooters.push(robot);
    }
    if (shooters.length > 0) {
      const shots = [];
      const damage = new Map();
      for (const robot of shooters) {
        const { x, y, hit } = laser(robot, occupant);
        shots.push({ n: robot.n, x, y, hit: hit ? hit.n : null });
        if (hit) {
          stats[robot.id].hits++;
          stats[robot.id].points += POINTS.hit;
          damage.set(hit, (damage.get(hit) || []).concat([robot]));
        } else if (missCost) {
          stats[robot.id].misses++;
          stats[robot.id].points -= missCost;
        }
      }
      for (const [victim, by] of damage) {
        victim.lives = Math.max(0, victim.lives - by.length);
        stats[victim.id].hitBy += by.length;
        if (victim.lives === 0) {
          victim.alive = false;
          for (const shooter of by) {
            stats[shooter.id].knockouts++;
            stats[shooter.id].points += POINTS.knockout;
          }
        }
      }
      frames.push(frame("shoot", { shots }));
    }
    for (const robot of robots) {
      robot.debug = Math.max(0, robot.debug - 1);
    }
    ticks.push({ calls, values, frames });
  }
  board.stars = stars;
  if (board.bugs) {
    board.bugs = bugs;
  }
  if (board.powers) {
    board.powers = powers;
  }
  for (const robot of robots) {
    delete robot.debug;
  }
  return { ticks, stats };
}

