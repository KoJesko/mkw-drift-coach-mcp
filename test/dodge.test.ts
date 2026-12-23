import assert from "node:assert/strict"; import { test } from "node:test";
import { DodgeCoach, SHOCK_FROM } from "../src/dodge.js"; import { canPractice } from "../src/reader/linuxRecomp.js"; import type { Field, Racer, Sample } from "../src/types.js";
const BOX: [number, number, number] = [0, 0, 0], FAR: [number, number, number] = [50000, 0, 0];
const racer = (slot: number, over: Partial<Racer> = {}): Racer => ({ slot, position: slot + 1, pos: FAR, mushroom: false, power: false, shocked: false, hit: false, guard: null, ...over });
const run = (from: number, to: number, change: (frame: number, r: Racer[]) => void, blue: (frame: number) => number | null = () => null) => {
  const c = new DodgeCoach(), cues: [number, string][] = [];
  for (let frame = from; frame < to; frame++) { const racers = Array.from({ length: 12 }, (_, i) => racer(i)); change(frame, racers); const f: Field = { me: 0, racers, boxes: [BOX], blue: blue(frame) }, cue = c.frame({ frame } as Sample, f); if (cue) cues.push([frame, cue]); }
  return { c, cues };
};
const pass = (r: Racer, frame: number, at: number) => { if (frame >= at && frame < at + 20) r.pos = BOX; };
const T = SHOCK_FROM + 100;

test("12th passes a box after 30 s and uses nothing: map, then a beep 7 s later", () => assert.deepEqual(run(240, T + 900, (f, r) => pass(r[11], f, T)).cues, [[T, "map"], [T + 420, "tell"]]));
test("a box before 30 s means nothing, even when they hold on past 30 s", () => { assert.deepEqual(run(240, T + 900, (f, r) => pass(r[11], f, SHOCK_FROM - 60)).cues, []); assert.deepEqual(run(240, T + 900, (f, r) => pass(r[11], f, SHOCK_FROM - 10)).cues, []); });
test("12th boosts: map, but no beep", () => assert.deepEqual(run(T - 10, T + 900, (f, r) => { pass(r[11], f, T); if (f > T + 250 && f < T + 300) r[11].power = true; }).cues, [[T, "map"]]));
test("racers in front are ignored, and 11th and 12th together give one map cue", () => {
  assert.deepEqual(run(T - 10, T + 900, (f, r) => pass(r[5], f, T)).cues, []);
  assert.deepEqual(run(T - 10, T + 300, (f, r) => { pass(r[10], f, T); pass(r[11], f, T + 40); }).cues, [[T, "map"]]);
});
test("shocks: dodged, hit, and your own", () => {
  const shock = (hit: boolean, spared: number[], guard: Racer["guard"] = null) => run(T, T + 60, (f, r) => { r[0].guard = guard; if (f >= T + 20) r.forEach(x => { x.shocked = x.slot === 0 ? hit : !spared.includes(x.slot); }); });
  const dodged = shock(false, [11], "respawning"); assert.equal(dodged.c.results[0].dodged, true); assert.equal(dodged.c.results[0].how, "respawning"); assert.equal(dodged.cues[0][1], "good"); console.log(dodged.c.report());
  assert.equal(shock(true, [11]).c.results[0].dodged, false); assert.equal(shock(false, []).c.results.length, 0);
  assert.equal(run(T, T + 60, (f, r) => { if (f >= T + 20) r[4].shocked = true; }).c.results.length, 0);   // a thunder cloud
});
test("blue shell: one warning, then dodged or hit", () => {
  const stage = (f: number) => f < T + 60 ? 1 : f < T + 200 ? 2 : f < T + 230 ? 3 : f < T + 260 ? 4 : f < T + 300 ? 5 : null;
  const ok = run(T, T + 500, (f, r) => { if (f >= T + 250 && f < T + 340) r[0].mushroom = r[0].power = true; }, stage); assert.deepEqual(ok.cues.map(c => c[1]), ["blue", "good"]); assert.equal(ok.c.results.length, 1); assert.equal(ok.c.results[0].mushroom, T + 250); assert.equal(ok.c.results[0].stages?.[4], T + 230);
  const bad = run(T, T + 500, (f, r) => { if (f >= T + 262 && f < T + 300) r[0].hit = true; }, stage); assert.deepEqual(bad.cues.map(c => c[1]), ["blue"]); assert.equal(bad.c.results[0].dodged, false);
});
test("only offline Grand Prix and VS against CPUs", () => {
  const cpus = [0, ...Array(11).fill(1)]; assert.ok(canPractice(0, cpus) && canPractice(1, cpus));
  for (let mode = 2; mode < 14; mode++) assert.equal(canPractice(mode, cpus), false, `mode ${mode}`);
  assert.equal(canPractice(1, [0, 4, ...Array(10).fill(1)]), false); assert.equal(canPractice(1, [0, 5, 5]), false); assert.equal(canPractice(1, [0, 2, 1]), false);
});
