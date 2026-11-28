// node web/engine.test.mjs — the same vectors as realm/engine_test.gno.
import assert from "node:assert/strict";
import { cave, simulate, shortest, ESCAPED, LANTERN_OUT } from "./engine.js";

const vectors = [
  [20000, "#.##.Gg#g.#####o#.#..###g...#..####...####.#E###...........#o.#S.g########.g.#..#", "RRDRLUURRURRDUUUUUULRDDRRDD", 72],
  [20785, "..####..E.###G#....###.#o#.###.#....#g....g.g#.g.####.S..#..###.....#..g.##o#.###", "RRDRDULUULURRRRRUUULLRRRRU", 64],
  [20786, "########..#######E#.#.#.##g####.g#..#####....#.#.#G...###.o.g.gS...##..##.##g##o#", "RRRRDUURUUUDRDDRDDUURUUUUU", 84],
];

for (const [day, c, route, score] of vectors) {
  assert.equal(cave(day), c, `cave ${day}`);
  const { result, error } = simulate(c, route);
  assert.equal(error, undefined);
  assert.equal(result.status, ESCAPED);
  assert.equal(result.score, score, `score ${day}`);
}
for (let d = 20000; d < 22000; d++) {
  const s = shortest(cave(d));
  assert.ok(s >= 9 && s <= 14, `day ${d} shortest ${s}`);
}
const c = vectors[0][1];
const errs = {
  "": "empty route", L: "the route walks out of the cave", RX: "use only the letters U, D, L and R",
  R: "the route stops before the ladder", DDDD: "the route walks out of the cave",
  RRRRRR: "no pick swings left to break the rock",
  [vectors[0][2] + "L"]: "the route keeps going after the ladder",
};
for (const [r, want] of Object.entries(errs)) assert.equal(simulate(c, r).error, want, `route ${r}`);
const out = simulate(c, "RL".repeat(15)).result;
assert.equal(out.status, LANTERN_OUT);
assert.equal(out.score, 0);
console.log("engine.js: all checks passed");
