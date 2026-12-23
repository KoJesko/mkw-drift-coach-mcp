// Soft drifts per run on one course: npx tsx scripts/soft-trend.ts [course number]
import { review } from "../src/review.js"; import { Store } from "../src/store.js";
const store = new Store(), course = Number(process.argv[2] ?? 3), spots = new Map<number, number[]>();
for (const id of store.runIds().sort()) {
  const s = store.run(id); if (s[0].course !== course) continue;
  const r = review(id, s), ghost = id === "20261223-204957", f = r.soft_drifts.map(d => d.frames_on_step_3_4);
  console.log(`${id}${ghost ? " GHOST" : ""} v${s[0].vehicle} ${r.seconds.toFixed(0)}s | drifts ${r.drifts} soft ${f.length} (${r.drifts ? Math.round(100 * f.length / r.drifts) : 0}%) longest ${Math.max(0, ...f)}f | soft_share ${r.soft_share} | boosts ${r.mini_turbos} early release ${r.released_before_charged} | ${r.soft_drifts.map(d => `cp${d.checkpoint}:${d.frames_on_step_3_4}`).join(" ")}`);
  if (!ghost) for (const d of r.soft_drifts) spots.set(d.checkpoint, [...(spots.get(d.checkpoint) ?? []), d.frames_on_step_3_4]);
}
console.log("YOUR SPOTS", [...spots].sort((a, b) => a[0] - b[0]).map(([c, f]) => `cp${c} ${f.join("/")}`).join(" | "));
