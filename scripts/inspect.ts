// Prints what the detector finds in a saved recording: npx tsx scripts/inspect.ts <fixture name> [raw]
import { compact, events, only, raw } from "../test/fixtures.js";
const [name, kind] = process.argv.slice(2);
const s = kind === "raw" ? raw(name) : compact(name), e = events(s);
if (kind === "raw") {
  for (const d of only(e, "drift")) console.log(d.frame, "delay", d.delay, "hop", d.hopFrames);
  console.log("around 542:"); for (const r of s.filter(r => r.frame >= 517 && r.frame <= 544)) console.log(r.frame, "x", r.x, "hopbit", (r.b0 >>> 19) & 1, "ground", (r.b0 >>> 18) & 1, "air", r.air, "dir", r.dir, "state", r.state, "R", (r.b0 >>> 2) & 1);
} else {
  for (const x of e) if (["new-run", "lap", "cut", "respawn"].includes(x.type)) console.log(JSON.stringify(x));
  const d = only(e, "drift"); console.log("drifts", d.length, "boosted", d.filter(x => x.boosted).length, "readyAfter min", Math.min(...d.map(x => x.readyAfter ?? 999)), "missed hops", only(e, "missed-hop").length, "top speed", Math.max(...s.map(r => r.speed)).toFixed(1));
  console.log("PROGRESS: lap / max key checkpoint changes, checkpoint jumps");
  for (let i = 1; i < s.length; i++) { const a = s[i-1], b = s[i]; if (b.frame < a.frame) { console.log("--- restart"); continue; }
    if (b.lap !== a.lap || b.maxKeyCheckpoint !== a.maxKeyCheckpoint || Math.abs(b.checkpoint - a.checkpoint) > 1 || Math.abs(b.lapCompletion - a.lapCompletion) > .05) console.log(((b.frame - 240) / 59.94).toFixed(2), `lap ${a.lap}>${b.lap} key ${a.maxKeyCheckpoint}>${b.maxKeyCheckpoint} cp ${a.checkpoint}>${b.checkpoint} done ${a.lapCompletion}>${b.lapCompletion} spd ${b.speed.toFixed(0)} air ${b.air} y ${b.pos[1].toFixed(0)}`); }
}
