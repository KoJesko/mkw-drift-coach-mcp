// Mushroom presses at the cut in real frames, plus how many frames the recording missed
import { aim, headingAt } from "../src/line.js"; import { Store } from "../src/store.js";
const store = new Store(), ref = store.references().find(r => r.approaches?.length && r.speedClass === "200cc" && r.vehicle === 22);
for (const id of store.runIds().sort()) { const s = store.run(id); if (s[0].course !== 3 || s[0].vehicle !== 22) continue;
  const span = s[s.length - 1].frame - s[0].frame + 1, out: string[] = [];
  for (let i = 4; i < s.length; i++) { const a = aim(ref?.approaches ?? [], s[i].pos, headingAt(s, i), s[i].speed); if (!a || a.toMushroom === null || a.toMushroom > 57 || a.toMushroom < 40) continue;
    const j = s.findIndex((x, k) => k > i && x.frame - s[i].frame < 120 && (x.b0 >>> 26) & 1 && !((s[k - 1].b0 >>> 26) & 1));
    if (j > 0) { const b = aim(ref?.approaches ?? [], s[j].pos, headingAt(s, j), s[j].speed); out.push(`lap ${s[i].lap}: +${s[j].frame - s[i].frame} frames (${j - i} samples), started ${a.toMushroom} before; ${b?.toMushroom == null ? "?" : -b.toMushroom} past ghost's spot`); }
    while (i < s.length - 1 && s[i].frame < s[Math.min(j > 0 ? j : i, s.length - 1)].frame + 60 && s[i + 1].frame > s[i].frame) i++; }
  console.log(`${id} recorded ${(100 * s.length / span).toFixed(0)}% | ${out.join(" | ")}`); }
