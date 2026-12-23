import assert from "node:assert/strict"; import { test } from "node:test";
import { compact, raw } from "./fixtures.js"; import { advise } from "../src/advice.js"; import { DEFAULT_PLAN } from "../src/plan.js"; import { review } from "../src/review.js";
const sum = (s: Parameters<typeof review>[1], skills = DEFAULT_PLAN.skills) => { const a = advise(review("x", s), { ...DEFAULT_PLAN, skills }, null, null); console.log(JSON.stringify(a, null, 1)); return a; };
test("first run: told to hold drifts until charged", () => assert.match(sum(raw("first-run-raw"), ["miniturbo"]).work_on[0], /before the mini-turbo was ready/));
test("failed ultra: the lost lap comes first", () => assert.match(sum(compact("grumble-volcano-fails"), ["cut"]).work_on[0], /last checkpoint \(37\)/));
test("BC3 ghost: praised for mini-turbos, told about soft drifts", () => { const a = sum(compact("gba-bc3-ghost"), ["soft"]); assert.ok(a.went_well.some(t => /mini-turbo/.test(t))); assert.match(a.work_on[0], /ease off/); });
test("laps: the final lap is counted, and ultras are kept apart", () => {
  const ghost = compact("grumble-volcano-ghost"), clean = review("g", ghost.slice(ghost.findIndex(s => s.frame === 240)));
  const mine = compact("grumble-volcano-200cc"), starts = mine.map((s, i) => i && s.frame < mine[i - 1].frame ? i : 0), ultra = review("u", mine.slice(Math.max(...starts)));
  console.log("ghost laps", clean.laps, clean.ultra_laps, "| your ultra laps", ultra.laps, ultra.ultra_laps);
  assert.equal(clean.laps.length, 3); assert.equal(clean.ultra_laps.length, 0); assert.equal(ultra.laps.length, 0); assert.equal(ultra.ultra_laps.length, 3);
});
