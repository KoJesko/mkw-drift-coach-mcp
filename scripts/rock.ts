// Grumble Volcano: compares every approach that reached checkpoint 36+ from the start area with what happened next
import { compact } from "../test/fixtures.js";
const s = compact("grumble-volcano-200cc"); const runs: (typeof s)[] = []; let prev = Infinity;
for (const r of s) { if (r.frame < prev) runs.push([]); runs.at(-1)!.push(r); prev = r.frame; }
runs.forEach((run, n) => { console.log(`\nATTEMPT ${n + 1}`); let st = -1;
  for (let i = 1; i < run.length; i++) { const a = run[i-1], b = run[i];
    if (b.air > 0 && a.air === 0) st = i;
    if (b.air === 0 && a.air >= 12 && st >= 0) { const t = run[st]; console.log(`${((t.frame-240)/59.94).toFixed(2)}s air ${a.air} takeoff ${t.pos.map(v => v.toFixed(0))} spd ${t.speed.toFixed(0)} cp ${t.checkpoint} -> land ${b.pos.map(v => v.toFixed(0))} spd ${b.speed.toFixed(0)} cp ${b.checkpoint}`); }
    if (((b.b0 >>> 4) & 1) && !((a.b0 >>> 4) & 1)) { const t = run[st] ?? b; console.log(`${((b.frame-240)/59.94).toFixed(2)}s FELL at ${b.pos.map(v => v.toFixed(0))} cp ${b.checkpoint}; last takeoff ${t.pos.map(v => v.toFixed(0))} spd ${t.speed.toFixed(0)} air ${a.air}`); } } });
