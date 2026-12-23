// Grumble Volcano rock cut: the approach to the big jump near checkpoint 19, ghost vs player
import { Store } from "../src/store.js"; import type { Sample } from "../src/types.js";
const store = new Store(), f0 = (v: number[]) => v.map(x => x.toFixed(0)).join(",");
const heading = (s: Sample[], i: number) => { const a = s[Math.max(0, i - 3)], b = s[Math.min(s.length - 1, i)]; return Math.atan2(b.pos[0] - a.pos[0], b.pos[2] - a.pos[2]) * 180 / Math.PI; };
for (const id of store.runIds().filter(x => x >= "20261223-204957")) {
  const s = store.run(id); if (s[0].course !== 3) continue; console.log(`\n### ${id} vehicle ${s[0].vehicle}`);
  for (let i = 1; i < s.length; i++) {
    if (!(s[i].air > 0 && s[i - 1].air === 0 && s[i].checkpoint >= 17 && s[i].checkpoint <= 21)) continue;
    let e = i; while (e < s.length - 1 && s[e].air > 0 && !((s[e].b0 >>> 4) & 1)) e++; if (e - i < 30) continue;
    console.log(`${((s[i].frame - 240) / 59.94).toFixed(1)}s lap ${s[i].lap} cp ${s[i].checkpoint} TAKEOFF ${f0(s[i].pos)} heading ${heading(s, i).toFixed(1)} speed ${s[i].speed.toFixed(0)} mushroom ${(s[i].b0 >>> 26) & 1} boost ${(s[i].b0 >>> 20) & 1} trick ${s.slice(i, e).some(x => (x.b1 >>> 6) & 1)} air ${e - i} -> ${(s[e].b0 >>> 4) & 1 ? "FELL" : "landed"} ${f0(s[e].pos)} cp ${s[e].checkpoint}`);
    for (const back of [90, 60, 45, 30, 20, 10]) { const j = i - back; if (j > 3) console.log(`   -${back}f pos ${f0(s[j].pos)} heading ${heading(s, j).toFixed(1)} speed ${s[j].speed.toFixed(0)} stick ${s[j].x} drift ${s[j].state} mushroom ${(s[j].b0 >>> 26) & 1} air ${s[j].air}`); }
  }
}
