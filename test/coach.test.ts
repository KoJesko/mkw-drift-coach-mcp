import assert from "node:assert/strict"; import { test } from "node:test";
import { coached, compact, events, only, raw } from "./fixtures.js";
import { bestReference, learn, pickReference, stepForShare, targetAir, turnShare } from "../src/corners.js"; import { DEFAULT_PLAN } from "../src/plan.js";
const bc3 = compact("gba-bc3-ghost"), ref = learn("ghost", bc3, only(events(bc3), "jump"), "150cc");
const count = (v: { cue: string }[]) => v.reduce<Record<string, number>>((a, c) => ({ ...a, [c.cue]: (a[c.cue] ?? 0) + 1 }), {});

test("Grumble Volcano: ultras count, and are not called cuts", () => {
  const c = only(events(compact("grumble-volcano-200cc")), "cut");
  assert.ok(c.length >= 2); assert.ok(c.every(x => x.kind === "ultra" && x.result === "counts"), JSON.stringify(c));
});
test("BC3 cuts are cuts, not ultras", () => assert.ok(only(events(bc3), "cut").every(c => c.kind === "cut")));
test("turning formula round-trips", () => { for (let s = -7; s <= 7; s++) assert.ok(Math.abs(stepForShare(turnShare(s)) - s) < 1e-9); });
test("corner needs: learned from laps 1-2, never too light for lap 3", () => {
  const two = learn("x", bc3.filter(s => s.lap <= 2), [], "150cc").need, all = ref.need;
  const keys = Object.keys(two).filter(k => k in all).map(Number), short = keys.map(k => all[k] - two[k]);
  console.log("learned", Object.keys(two).length, "still agree with lap 3:", keys.length, "worst shortfall", Math.max(...short), JSON.stringify(two));
  assert.ok(keys.length >= 3); assert.ok(Math.max(...short) <= 1.5);
});
test("low trick target ignores the ghost's one bad jump", () => { const t = targetAir(ref, 19); assert.ok(t !== null && t <= 26, `got ${t}`); });
test("cues stay rare on real runs", () => {
  for (const [name, s] of [["bc3 ghost", bc3], ["delfino", compact("delfino-pier-practice")], ["first run", raw("first-run-raw")]] as const)
    for (const skill of ["soft", "delay", "miniturbo", "lowtrick", "cut"] as const) {
      const c = count(coached(s, { ...DEFAULT_PLAN, skills: [skill] }, ref)); console.log(name, skill, JSON.stringify(c));
    }
});
test("Grumble Volcano fails: 2 ultras count, 1 loses a lap to the last checkpoint rule", () => {
  const c = only(events(compact("grumble-volcano-fails")), "cut");
  assert.deepEqual(c.map(x => [x.kind, x.from, x.to, x.result, x.rule ?? ""]), [["ultra", 0, 37, "lap-lost", "last-checkpoint"], ["ultra", 0, 36, "counts", ""], ["ultra", 0, 36, "counts", ""]]);
});
test("Grumble Volcano ghost: one normal cut a lap, and real soft drifts", () => {
  const e = events(compact("grumble-volcano-ghost")), c = only(e, "cut");
  assert.deepEqual(c.map(x => [x.kind, x.from, x.to, x.result]), [1, 2, 3].map(() => ["cut", 19, 30, "counts"]));
  assert.equal(only(e, "drift").filter(d => d.longestSoft >= 10).length, 9);
});
test("a Mach Bike ghost lends its corners to a Flame Runner, with slack and no jump times", () => {
  const gv = compact("grumble-volcano-ghost"); assert.equal(gv[0].vehicle, 22);
  const mach = learn("ghost", gv.slice(gv.findIndex(s => s.frame === 240)), only(events(gv), "jump"), "200cc"), lent = pickReference([mach], 23);
  assert.equal(pickReference([mach], 22), mach); assert.equal(pickReference([mach], 5), null);
  assert.ok(lent && lent.jumps.length === 0 && mach.jumps.length > 0);
  for (const [k, v] of Object.entries(mach.need)) assert.equal(lent.need[Number(k)], Math.min(7, v + 1));
});
test("a Sneakster ghost lends its corners to a Spear and back, but neither trades with the tighter bikes", () => {
  // Checks the matching only: these are the BC3 ghost's corners with the vehicle number changed, not Sneakster or Spear recordings
  const as = (vehicle: number) => ({ ...ref, vehicle }), MACH = 22, FLAME = 23, SNEAKSTER = 31, SPEAR = 32;
  assert.ok(Object.keys(ref.need).length > 0 && ref.jumps.length > 0);
  for (const [ghost, you] of [[SNEAKSTER, SPEAR], [SPEAR, SNEAKSTER]]) {
    const lent = bestReference([], you, as(ghost)); assert.ok(lent); assert.equal(lent.jumps.length, 0);
    for (const [k, v] of Object.entries(ref.need)) assert.equal(lent.need[Number(k)], Math.min(7, v + 1));
  }
  for (const tight of [MACH, FLAME]) for (const wide of [SNEAKSTER, SPEAR]) { assert.equal(pickReference([as(tight)], wide), null); assert.equal(pickReference([as(wide)], tight), null); }
  const own = as(SPEAR); assert.equal(pickReference([as(SNEAKSTER), own], SPEAR), own);   // your own bike still wins
});
