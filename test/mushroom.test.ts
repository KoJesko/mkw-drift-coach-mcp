import assert from "node:assert/strict"; import { test } from "node:test";
import { MushroomCoach, type MushroomSpot } from "../src/mushroom.js"; import type { Sample } from "../src/types.js";
const spot: MushroomSpot = { course: 10, start: [0, 0, 0], window: [2.5, 3], points: Array.from({ length: 100 }, (_, i) => [0, 100 * i, 0]) };   // the spot is at z 9900
/** Drives straight along z. use: mushroom from this z, panel: seconds after it runs out */
function lap(speed: number, use: number | null, panel = 2.7, x = 0): Sample[] {
  let start = -1; return Array.from({ length: 500 }, (_, f) => { const z = f * speed; if (use !== null && start < 0 && z >= use) start = f; const m = start >= 0 && f >= start && f < start + 90, p = start >= 0 && f >= start + 90 + panel * 60 && f < start + 150 + panel * 60;
    return { frame: 1000 + f, x: 0, y: 0, b0: (m ? 1 << 26 | 1 << 20 : 0) | (p ? 1 << 20 : 0), b1: 0, air: 0, dir: 0, state: 0, charge: 0, boost: 0, speed, pos: [x, 0, z], checkpoint: 14, lapCompletion: 1.5, lap: 1, maxKeyCheckpoint: 0, course: 10, vehicle: 23 } as Sample; });
}
const go = (s: Sample[]) => { const c = new MushroomCoach(spot), said = s.map(q => [q.pos[2], c.frame(q)] as const).filter(q => q[1]); return { c, said }; };
test("counts 3, 2, 1, now and lands on the spot at any speed", () => { for (const v of [70, 85, 97]) { const { said } = go(lap(v, null)); assert.deepEqual(said.map(q => q[1]), ["3", "2", "1", "now"]); assert.ok(Math.abs(said[3][0] - (9900 - 3 * v)) <= 1.5 * v + 60, `${v}: ${said[3][0]}`); } });
test("quiet on another road, and stops when the mushroom is used early", () => { assert.equal(go(lap(85, null, 2.7, 4000)).said.length, 0); assert.deepEqual(go(lap(85, 7000)).said.map(q => q[1]), ["3", "2"].slice(0, go(lap(85, 7000)).said.length)); });
test("the summary says how long before the panels it ran out", () => { assert.match(go(lap(85, 9900)).c.report().good[0], /2\.[67]s before/); assert.match(go(lap(85, 9900, 1.6)).c.report().work[0], /1\.6s before the panels \(too late\)/); });
