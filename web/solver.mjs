// Finds the best possible route for a cave (development tool: balance checks and test vectors).
//   node web/solver.mjs [day ...]
import { cave, simulate, today, W, H, ROCK, GEODE, GEM, FLASK, EXIT, START } from "./engine.js";

const DIRS = [["U", 0, -1], ["D", 0, 1], ["L", -1, 0], ["R", 1, 0]];

export function solve(c) {
  // items: gems, geode and flasks get bit indices; rock cells that were broken get tracked too
  const items = [];
  for (let i = 0; i < c.length; i++) if (c[i] === GEM || c[i] === GEODE || c[i] === FLASK) items.push(i);
  const bit = new Map(items.map((i, k) => [i, k]));
  let best = { score: -1, route: "" };
  const seen = new Map();
  const start = c.indexOf(START);
  // DFS with memo on (pos, picks, taken, broken-set as string) -> max oil seen
  const stack = [{ pos: start, oil: 20, picks: 2, taken: 0, broken: "", route: "", treasure: 0 }];
  while (stack.length) {
    const s = stack.pop();
    const key = `${s.pos}|${s.picks}|${s.taken}|${s.broken}`;
    if ((seen.get(key) ?? -1) >= s.oil) continue;
    seen.set(key, s.oil);
    for (const [ch, dx, dy] of DIRS) {
      const x = (s.pos % W) + dx, y = Math.floor(s.pos / W) + dy;
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const n = y * W + x;
      const k = bit.get(n);
      const taken = k !== undefined && (s.taken >> k) & 1;
      const brokenHere = s.broken.includes(`,${n},`);
      let t = c[n];
      if (taken || brokenHere) t = ".";
      if (t === START) t = ".";
      let cost = 1, picks = s.picks, broken = s.broken;
      if (t === ROCK || t === GEODE) {
        if (!picks) continue;
        picks--; cost = 3;
        if (t === ROCK) broken += `,${n},`;
      }
      if (s.oil < cost) continue;
      let oil = s.oil - cost, treasure = s.treasure, tk = s.taken;
      if (t === GEM) { treasure += 10; tk |= 1 << k; }
      else if (t === GEODE) { treasure += 30; tk |= 1 << k; }
      else if (t === FLASK) { oil += 6; tk |= 1 << k; }
      const route = s.route + ch;
      if (t === EXIT) {
        const score = treasure + 2 * oil;
        if (score > best.score) best = { score, route };
        continue;
      }
      if (route.length < 60) stack.push({ pos: n, oil, picks, taken: tk, broken, route, treasure });
    }
  }
  return best;
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, "/").replace(/^([A-Z]):/, "/$1:")}` || process.argv[1]?.endsWith("solver.mjs")) {
  const days = process.argv.slice(2).map(Number);
  for (const d of days.length ? days : [today(), today() + 1]) {
    const c = cave(d);
    const b = solve(c);
    const check = simulate(c, b.route).result;
    console.log(`day ${d}: best ${b.score} via ${b.route} (sim ${check?.score})`);
  }
}
