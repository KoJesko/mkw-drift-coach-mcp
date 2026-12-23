// How far off the line each countdown beat was, for every approach in every saved run on course 3, and whether the cut was made
import { aim, headingAt } from "../src/line.js"; import { Store } from "../src/store.js";
const store = new Store(), ref = store.references().find(r => r.approaches?.length && r.speedClass === "200cc" && r.vehicle === 22);
for (const id of store.runIds().sort()) { const s = store.run(id); if (s[0].course !== 3) continue;
  for (let i = 4; i < s.length; i++) { const a = aim(ref?.approaches ?? [], s[i].pos, headingAt(s, i), s[i].speed); if (!a || a.toMushroom === null || a.toMushroom > 57 || a.toMushroom < 40) continue;
    const off: Record<string, string> = {}; let j = i, gap = 0;
    for (; j < s.length && gap < 20; j++) { const b = aim(ref?.approaches ?? [], s[j].pos, headingAt(s, j), s[j].speed); if (!b || b.toMushroom === null) { gap++; continue; } gap = 0;
      for (const l of [57, 38, 19, 3]) if (b.toMushroom <= l && b.toMushroom > l - 8 && !off[l]) off[l] = `${b.off}`; }
    const next = s.slice(i, i + 400), made = next.some(x => x.checkpoint >= 24 && x.checkpoint <= 31 && x.frame - s[i].frame < 330) && !next.slice(0, 330).some(x => (x.b0 >>> 4) & 1), press = next.findIndex((x, k) => k > 0 && (x.b0 >>> 26) & 1 && !((next[k - 1].b0 >>> 26) & 1)), cps = [...new Set(next.map(x => x.checkpoint))].join(",");
    console.log(`${id} lap ${s[i].lap} ${((s[i].frame - 240) / 59.94).toFixed(1)}s off@3 ${off[57] ?? "-"} @2 ${off[38] ?? "-"} @1 ${off[19] ?? "-"} @now ${off[3] ?? "-"} | mushroom ${press < 0 ? "no" : `+${press}f`} | ${made ? "MADE" : "missed"} cps ${cps}`);
    i = j + 60; } }
