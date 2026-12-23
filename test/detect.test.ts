import assert from "node:assert/strict"; import { test } from "node:test";
import { compact, events, only, raw } from "./fixtures.js"; import { gradeDelay } from "../src/grade.js";

test("first run: 29 drifts, 9 boosts, 10 delayed", () => {
  const d = only(events(raw("first-run-raw")), "drift");
  assert.equal(d.length, 29); assert.equal(d.filter(x => x.boosted).length, 9);
  assert.equal(d.filter(x => gradeDelay(x) === "good").length, 10);
});
test("GBA BC3 ghost: the cut counts on all 3 laps", () => {
  const cuts = only(events(compact("gba-bc3-ghost")), "cut");
  assert.deepEqual(cuts.map(c => [c.from, c.to, c.result]), [[23, 36, "counts"], [24, 36, "counts"], [23, 37, "counts"]]);
});
test("GBA BC3 ghost: lap 1 is 41.88 s", () => {
  const lap = only(events(compact("gba-bc3-ghost")), "lap")[0];
  assert.ok(Math.abs(lap.frames / 59.94 - 41.88) < 0.3, `got ${lap.frames / 59.94}`);
});
test("GBA BC3 ghost: 9 tricks on the triple jump, 8 of them low", () => {
  const j = only(events(compact("gba-bc3-ghost")), "jump").filter(x => x.trick && x.checkpoint >= 19 && x.checkpoint <= 21);
  assert.equal(j.length, 9); assert.equal(j.filter(x => x.air <= 26).length, 8); assert.ok(j.every(x => x.hopBefore));
});
test("GBA BC3 ghost: never holds a soft drift", () => {
  assert.ok(Math.max(...only(events(compact("gba-bc3-ghost")), "drift").map(d => d.longestSoft)) <= 3);
});
test("Delfino Pier: 8 long soft drifts, best is 44 frames", () => {
  const d = only(events(compact("delfino-pier-practice")), "drift");
  assert.equal(d.filter(x => x.longestSoft >= 10).length, 8); assert.equal(Math.max(...d.map(x => x.longestSoft)), 44);
});
