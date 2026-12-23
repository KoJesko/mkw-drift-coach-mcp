// Every mushroom try at the reference's cut on the newest runs: npx tsx scripts/cut-tries.ts [how many runs]
import { aim, headingAt } from "../src/line.js"; import { eventsOf } from "../src/review.js"; import { Store } from "../src/store.js";
const store = new Store(), ids = store.runIds().sort().slice(-Number(process.argv[2] ?? 6)), ref = store.references().find(r => r.approaches?.length && r.speedClass === "200cc" && r.vehicle === 22);
if (!ref?.approaches) throw new Error("no reference with cut lines");
console.log("ids", ids.join(" "));
for (const id of ["20261223-204957", ...ids]) { const s = store.run(id); if (s[0].course !== 3) continue;
  const cuts = eventsOf(s).filter(e => e.type === "cut");
  for (let i = 4; i < s.length; i++) { const on = (k: number) => (s[k].b0 >>> 26) & 1; if (!(on(i) && !on(i - 1) && s[i].checkpoint >= 17 && s[i].checkpoint <= 21)) continue;
    const a = aim(ref.approaches, s[i].pos, headingAt(s, i), s[i].speed); let t = i; while (t < s.length - 1 && !(s[t].air >= 3)) t++;
    const to = s.findIndex((x, k) => k > t && x.air === 0), end = to < 0 ? s.length - 1 : to, fell = s.slice(t, end + 1).some(x => (x.b0 >>> 4) & 1), f = s.slice(t - 3, end).findIndex(x => x.x <= -5);
    console.log(`${id} lap ${s[i].lap} press off ${a?.off ?? "far"} frames-from-ghost-press ${a?.toMushroom ?? "?"} | takeoff speed ${s[t].speed.toFixed(0)} | flip ${f < 0 ? "none" : `${f} frames after takeoff`} | air ${end - t} ${fell ? "FELL" : `landed cp ${s[end].checkpoint}`}`); }
  if (cuts.length) console.log("   cuts", JSON.stringify(cuts)); }
