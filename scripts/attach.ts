// Watches the game for a while and prints every change of state, with a sample each second in a race. Read-only.
// npx tsx scripts/attach.ts [seconds]
import { gameReader } from "../src/reader/index.js";
const r = await gameReader(), end = Date.now() + Number(process.argv[2] ?? 30) * 1000; let last = "", shown = 0, reads = 0, samples = 0;
console.log(`watching ${process.platform} for ${process.argv[2] ?? 30}s`);
while (Date.now() < end) {
  const s = r.read(); reads++; if (s) samples++;
  if (r.status() !== last) { last = r.status(); console.log(new Date().toISOString().slice(11, 23), "game:", last); }
  if (s && Date.now() - shown > 1000) { shown = Date.now(); const f = r.field?.(), g = r.ghost?.(); console.log(`  course ${s.course} vehicle ${s.vehicle} frame ${s.frame} lap ${s.lap} cp ${s.checkpoint} speed ${s.speed.toFixed(1)} drift ${s.state} pos ${s.pos.map(v => v.toFixed(0)).join(",")}${s.replay ? " (replay)" : ""}${g ? ` ghost speed ${g.speed.toFixed(1)}` : ""}${f ? ` racers ${f.racers.length}` : ""}`); }
  await new Promise(res => setTimeout(res, 4));
}
console.log(`${reads} reads, ${samples} new frames`); r.close();
