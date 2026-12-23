import assert from "node:assert/strict"; import fs from "node:fs"; import { test } from "node:test"; import zlib from "node:zlib";
import { coached, compact, events, only } from "./fixtures.js"; import { learn } from "../src/corners.js"; import { attempts } from "../src/line.js"; import { DEFAULT_PLAN } from "../src/plan.js"; import type { Sample } from "../src/types.js";
const all = compact("grumble-volcano-ghost"), ghost = all.slice(all.findIndex(s => s.frame === 240)), mine: Sample[] = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL("../fixtures/grumble-volcano-cut-miss.samples.json.gz", import.meta.url))).toString());
const ref = learn("ghost", ghost, [], "200cc", only(events(ghost), "cut")), plan = { ...DEFAULT_PLAN, skills: ["line" as const] };
const show = (c: { frame: number; cue: string }[]) => c.map(x => `${((x.frame - 240) / 59.94).toFixed(1)}s ${x.cue}`).join("  ");
test("learns 3 lines with a mushroom each", () => { console.log(ref.approaches?.map(a => [a.from, a.mushroomAt, a.speed])); assert.equal(ref.approaches?.length, 3); assert.ok(ref.approaches?.every(a => a.mushroomAt !== null)); });
test("a ghost lap judged only by the other two gets few steering tones and a mushroom cue", () => {
  for (const n of [0, 1, 2]) { const c = coached(ghost.filter(s => s.lap === n + 1), plan, { ...ref, approaches: ref.approaches?.filter((_, i) => i !== n) }); console.log("ghost lap", n + 1, show(c));
    assert.ok(c.filter(x => x.cue === "left" || x.cue === "right").length <= 3); assert.equal(c.filter(x => x.cue === "now").length, 1); }
});
test("the missed cut: told to go left before the wall", () => { const c = coached(mine, plan, ref); console.log("missed run", show(c)); console.log(attempts(mine, ref.approaches ?? [])); assert.equal(c.filter(x => x.frame > 1619 && x.frame < 1900).length, 0, "steers during a rescue");
  let run = 0, last = -999; for (const x of c.filter(x => x.cue === "left" || x.cue === "right")) { run = x.frame - last > 180 ? 1 : run + 1; last = x.frame; assert.ok(run <= 5, "more than 5 tones in one approach"); } assert.ok(c.some(x => x.cue === "left" && x.frame > 1400 && x.frame < 1540)); });
test("flip: said once just after takeoff, on the ghost's laps and on a try that held right", () => {
  assert.deepEqual(ref.approaches?.map(a => a.flip), [-1, -1, -1]);
  const held: Sample[] = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL("../fixtures/grumble-volcano-cut-no-flip.samples.json.gz", import.meta.url))).toString());
  for (const [name, s] of [["ghost 1", ghost.filter(s => s.lap === 1)], ["ghost 2", ghost.filter(s => s.lap === 2)], ["ghost 3", ghost.filter(s => s.lap === 3)], ["held right", held]] as const) {
    const c = coached([...s], plan, ref), f = c.filter(x => x.cue === "flip"); console.log("FLIP", name, show(c));
    assert.ok(f.length <= 1); if (name === "held right") assert.equal(f.length, 1);
    for (const x of f) { const at = s.find(y => y.frame === x.frame); assert.ok(at && at.air >= 3 && at.air <= 12); }
  }
});
test("countdown: 3, 2, 1, now in order, ending where the ghost used its mushroom", () => {
  for (const n of [1, 2, 3]) {
    const lap = ghost.filter(s => s.lap === n), c = coached(lap, plan, { ...ref, approaches: ref.approaches?.filter((_, i) => i !== n - 1) }), beats = c.filter(x => ["3", "2", "1", "now"].includes(x.cue));
    const press = lap.find((s, i) => i > 0 && s.checkpoint >= 17 && s.checkpoint <= 21 && (s.b0 >>> 26) & 1 && !((lap[i - 1].b0 >>> 26) & 1));
    console.log("COUNT ghost", n, beats.map(b => `${b.cue}@${b.frame - (press?.frame ?? 0)}`).join(" "));
    assert.deepEqual(beats.map(b => b.cue), ["3", "2", "1", "now"]); assert.ok(Math.abs(beats[3].frame - (press?.frame ?? 0)) <= 10);
  }
  for (const f of ["cut-no-flip", "cut-miss"]) { const s: Sample[] = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL(`../fixtures/grumble-volcano-${f}.samples.json.gz`, import.meta.url))).toString()); console.log("COUNT you", f, show(coached(s, plan, ref))); }
});
test("the cut that worked: it counts, with one full countdown and one flip", () => {
  const s: Sample[] = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL("../fixtures/grumble-volcano-cut-made.samples.json.gz", import.meta.url))).toString()), c = coached(s, plan, ref); console.log("MADE IT", show(c));
  assert.equal(only(events(s), "cut").filter(x => x.result === "counts").length, 1);
  assert.equal(c.filter(x => x.cue === "now").length, 1); assert.ok(c.filter(x => x.cue === "flip" && x.frame < 1700).length === 1);
});
const load = (f: string): Sample[] => JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL(`../fixtures/grumble-volcano-${f}.samples.json.gz`, import.meta.url))).toString());
test("abort: never on a ghost lap or the cut that worked, always on the tries that missed, and never followed by now", () => {
  for (const n of [1, 2, 3]) assert.ok(!coached(ghost.filter(s => s.lap === n), plan, { ...ref, approaches: ref.approaches?.filter((_, i) => i !== n - 1) }).some(x => x.cue === "abort"), `ghost lap ${n}`);
  for (const f of ["cut-made", "cut-no-flip", "cut-miss"]) {
    const s = load(f), c = coached(s, plan, ref), aborts = c.filter(x => x.cue === "abort"); console.log("ABORT", f, show(c));
    if (f === "cut-made") { assert.ok(!aborts.some(x => x.frame < 1700)); assert.ok(aborts.some(x => x.frame > 2800)); } else assert.ok(aborts.length >= 1);
    for (const x of aborts) assert.ok(!c.some(y => ["1", "now"].includes(y.cue) && y.frame > x.frame && y.frame < x.frame + 120));
  }
});
test("a cut made from a bit wide gets now, not abort", () => { const c = coached(load("cut-made-wide"), plan, ref); console.log("WIDE", show(c)); assert.ok(!c.some(x => x.cue === "abort")); assert.equal(c.filter(x => x.cue === "now").length, 1); });
