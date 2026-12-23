import assert from "node:assert/strict"; import { test } from "node:test";
import { learnRamps, RampCoach } from "../src/ramp.js"; import type { Sample } from "../src/types.js";
/** Drives straight along z, lets go of the stick or steers at the end, then flies off at `out` degrees */
function jump(out: number, stick = 0, air = 45, trick = true): Sample[] {
  const s: Sample[] = []; let x = 0, z = 0;
  for (let f = 0; f < 200; f++) { const up = f >= 100 && f < 100 + air ? f - 99 : 0, h = f >= 100 ? (out * Math.PI) / 180 : 0; x += 84 * Math.sin(h); z += 84 * Math.cos(h);
    s.push({ frame: 1000 + f, x: f >= 88 && f < 100 ? stick : 0, y: 0, b0: 0, b1: up && trick ? 1 << 6 : 0, air: up, dir: 0, state: 0, charge: 0, boost: 0, speed: 84, pos: [x, 0, z], checkpoint: 7, lapCompletion: 1.2, lap: 1, maxKeyCheckpoint: 0, course: 10, vehicle: 23 }); }
  return s;
}
const drive = (s: Sample[], ramps = learnRamps(jump(0))) => { const c = new RampCoach(ramps), said = s.map(x => [x.frame, c.frame(x)] as const).filter(([, q]) => q); return { c, said }; };
test("learns long trick jumps only", () => { assert.equal(learnRamps(jump(0)).length, 1); assert.equal(learnRamps(jump(0, 0, 15)).length, 0); assert.equal(learnRamps(jump(0, 0, 45, false)).length, 0); });
test("says straight about half a second before the ramp, once, then dings", () => { const { said, c } = drive(jump(0)); assert.deepEqual(said.map(x => x[1]), ["straight", "good"]); const lead = 1100 - said[0][0]; assert.ok(lead >= 30 && lead <= 45, `${lead}`); assert.equal(c.report().good.length, 1); assert.equal(c.busy, false); });
test("steering left on the ramp: no ding, and the summary says why", () => { const { said, c } = drive(jump(8, -7)); assert.deepEqual(said.map(x => x[1]), ["straight"]); assert.equal(c.jumps[0].steered, "left"); assert.match(c.report().work[0], /too far left.*let go of the stick/); });
test("aims right when straight on is blocked, says so earlier, and only dings when clear", () => {
  const ramps = learnRamps(jump(0)), blocked = (_x: number, _z: number, _f: number, d: number) => d < -3;   // only the right is clear
  const go = (s: Sample[]) => { const c = new RampCoach(ramps, blocked), said = s.map(x => [x.frame, c.frame(x)] as const).filter(([, q]) => q); return { c, said }; };
  const right = go(jump(-6)), straight = go(jump(0));
  assert.deepEqual(right.said.map(x => x[1]), ["aim-right", "good"]); assert.ok(1100 - right.said[0][0] >= 50); assert.deepEqual(straight.said.map(x => x[1]), ["aim-right"]); assert.match(straight.c.report().work[0], /too far left.*aim a bit right because of traffic/);
});
test("says nothing where the reference steers on the ramp itself", () => { assert.ok(!drive(jump(0), learnRamps(jump(0, 7))).said.some(x => x[1] === "straight")); });
