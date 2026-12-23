// Lists every fall in a saved run and what led to it: npx tsx scripts/falls.ts [run id]
import { eventsOf } from "../src/review.js"; import { Store } from "../src/store.js";
const store = new Store(), s = store.run(process.argv[2] ?? store.runIds()[0]), t = (f: number) => ((f - s[0].frame) / 59.94).toFixed(1);
for (const e of eventsOf(s)) if (e.type === "respawn") { const i = s.findIndex(x => x.frame === e.frame); let g = i; while (g > 0 && s[g].air > 0) g--; const a = s[g];
  console.log(`${t(e.frame)}s lap ${s[i].lap} cp ${e.checkpoint} | left the ground at ${t(a.frame)}s cp ${a.checkpoint} speed ${a.speed.toFixed(0)} drifting ${a.state > 0} stick ${a.x} air ${s[i].air} bits oob ${(s[i].b0 >>> 4) & 1} respawn ${(s[i].b1 >>> 1) & 1}`); }
