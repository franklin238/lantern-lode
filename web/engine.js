// Lantern & Lode rules engine, a line-for-line port of realm/engine.gno.
// The realm is the referee; this copy lets the app preview a route instantly.
// realm/engine_test.gno and web/engine.test.mjs check both against the same caves.

export const W = 9, H = 9;
export const START_OIL = 20, START_PICKS = 2, STEP_COST = 1, DIG_COST = 3;
export const GEM_VALUE = 10, GEODE_VALUE = 30, FLASK_OIL = 6, MAX_ROUTE = 120;
export const ROCK = "#", FLOOR = ".", GEM = "g", GEODE = "G", FLASK = "o", START = "S", EXIT = "E";
export const ESCAPED = "escaped", LANTERN_OUT = "lantern-out";

const M64 = (1n << 64n) - 1n;
const SALT = 0x4C414E5445524E21n;

class Rng {
  constructor(seed) { this.s = BigInt.asUintN(64, seed); }
  next() {
    this.s = (this.s + 0x9E3779B97F4A7C15n) & M64;
    let z = this.s;
    z = ((z ^ (z >> 30n)) * 0xBF58476D1CE4E5B9n) & M64;
    z = ((z ^ (z >> 27n)) * 0x94D049BB133111EBn) & M64;
    return z ^ (z >> 31n);
  }
  intn(n) { return Number(this.next() % BigInt(n)); }
}

/** Day `day`'s cave (UTC days since 1970-01-01) as an 81-character string. */
export function cave(day) {
  for (let k = 0; k < 64; k++) {
    const seed = (((BigInt(day) * 0x100000001B3n) & M64) ^ SALT) + ((BigInt(k) * 0x9E3779B97F4A7C15n) & M64);
    const c = build(seed & M64);
    const d = shortest(c);
    if (d >= 9 && d <= 14) return c;
  }
  return build(BigInt(day) ^ SALT);
}

export const today = (now = Date.now()) => Math.floor(now / 86400000);

function build(seed) {
  const r = new Rng(seed);
  const g = new Array(W * H).fill(ROCK);
  const sy = r.intn(H), ey = r.intn(H);
  let x = 0, y = sy;
  g[y * W + x] = FLOOR;
  for (let steps = 0; (x !== W - 1 || y !== ey) && steps < 400; steps++) {
    const d = r.intn(4);
    if (d < 2 && x < W - 1) x++;
    else if (d === 2 && y > 0) y--;
    else if (d === 3 && y < H - 1) y++;
    else if (y < ey) y++;
    else if (y > ey) y--;
    else if (x < W - 1) x++;
    g[y * W + x] = FLOOR;
  }
  for (let i = 0; i < g.length; i++) if (g[i] === ROCK && r.intn(100) < 42) g[i] = FLOOR;
  g[sy * W] = START;
  g[ey * W + W - 1] = EXIT;
  place(r, g, GEM, 5);
  place(r, g, FLASK, 2);
  for (let tries = 0; tries < 400; tries++) {
    const i = r.intn(W * H);
    if (i % W === 0 || g[i] !== ROCK) continue;
    if (neighbours(i % W, Math.floor(i / W)).some((n) => g[n] === FLOOR)) { g[i] = GEODE; break; }
  }
  return g.join("");
}

function place(r, g, t, n) {
  for (let tries = 0; n > 0 && tries < 400; tries++) {
    const i = r.intn(W * H);
    if (g[i] === FLOOR && i % W !== 0) { g[i] = t; n--; }
  }
}

export function neighbours(x, y) {
  const out = [];
  if (y > 0) out.push((y - 1) * W + x);
  if (y < H - 1) out.push((y + 1) * W + x);
  if (x > 0) out.push(y * W + x - 1);
  if (x < W - 1) out.push(y * W + x + 1);
  return out;
}

export function shortest(c) {
  const s = c.indexOf(START), e = c.indexOf(EXIT);
  const dist = new Array(c.length).fill(-1);
  dist[s] = 0;
  const q = [s];
  while (q.length) {
    const i = q.shift();
    if (i === e) return dist[i];
    for (const n of neighbours(i % W, Math.floor(i / W))) {
      if (dist[n] < 0 && c[n] !== ROCK && c[n] !== GEODE) { dist[n] = dist[i] + 1; q.push(n); }
    }
  }
  return -1;
}

const DIR = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };

/**
 * Play `route` through cave `c`. Returns { result, error }.
 * `partial: true` allows a route that hasn't reached the ladder yet (for live preview).
 */
export function simulate(c, route, { partial = false } = {}) {
  route = route.toUpperCase();
  if (!route.length && !partial) return { error: "empty route" };
  if (route.length > MAX_ROUTE) return { error: "route too long" };
  const g = c.split("");
  let pos = g.indexOf(START);
  const res = { status: "", score: 0, treasure: 0, oil: START_OIL, picks: START_PICKS, steps: 0, path: [pos], grid: g };
  for (let k = 0; k < route.length; k++) {
    const d = DIR[route[k]];
    if (!d) return { error: "use only the letters U, D, L and R" };
    const x = (pos % W) + d[0], y = Math.floor(pos / W) + d[1];
    if (x < 0 || x >= W || y < 0 || y >= H) return { error: "the route walks out of the cave" };
    const n = y * W + x;
    let cost = STEP_COST;
    if (g[n] === ROCK || g[n] === GEODE) {
      if (res.picks === 0) return { error: "no pick swings left to break the rock" };
      res.picks--;
      cost = DIG_COST;
    }
    if (res.oil < cost) { res.status = LANTERN_OUT; res.oil = 0; res.score = 0; return { result: res }; }
    res.oil -= cost;
    res.steps++;
    pos = n;
    res.path.push(pos);
    if (g[n] === GEM) res.treasure += GEM_VALUE;
    else if (g[n] === GEODE) res.treasure += GEODE_VALUE;
    else if (g[n] === FLASK) res.oil += FLASK_OIL;
    else if (g[n] === EXIT) {
      if (k !== route.length - 1) return { error: "the route keeps going after the ladder" };
      res.status = ESCAPED;
      res.score = res.treasure + 2 * res.oil;
      return { result: res };
    }
    if (g[n] !== EXIT) g[n] = FLOOR;
  }
  if (partial) return { result: res };
  return { error: "the route stops before the ladder" };
}
