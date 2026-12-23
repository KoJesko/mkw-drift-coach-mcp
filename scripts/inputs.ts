// Stick and button inputs into the Grumble Volcano cut, as "stick x,y [buttons] xframes": npx tsx scripts/inputs.ts <run id>...
import { Store } from "../src/store.js"; import type { Sample } from "../src/types.js";
const store = new Store(), on = (v: number, b: number) => (v >>> b) & 1;
console.log("sample fields", Object.keys(store.run(process.argv[2])[0]).join(" "));
for (const id of process.argv.slice(2)) {
  const s = store.run(id);
  for (let i = 1; i < s.length; i++) {
    if (!(on(s[i].b0, 26) && !on(s[i - 1].b0, 26) && s[i].checkpoint >= 17 && s[i].checkpoint <= 21)) continue;
    const from = Math.max(0, i - 75), part = s.slice(from, i + 50), out: string[] = []; let last = "", n = 0;
    const key = (x: Sample) => `${x.x},${(x as unknown as { y?: number }).y ?? "?"}${on(x.b0, 2) ? " DRIFT" : ""}${on(x.b0, 19) ? " hop" : ""}${x.state ? ` st${x.state}` : ""}${on(x.b0, 26) ? " MUSH" : ""}${x.air ? " air" : ""}`;
    for (const x of part) { const k = key(x); if (k === last) n++; else { if (last) out.push(`${last} x${n}`); last = k; n = 1; } } out.push(`${last} x${n}`);
    let flips = 0; for (let j = 1; j < part.length; j++) if (Math.abs(part[j].x - part[j - 1].x) >= 5) flips++;
    console.log(`\n### ${id} vehicle ${s[0].vehicle} mushroom at ${((s[i].frame - 240) / 59.94).toFixed(2)}s speed ${s[i].speed.toFixed(0)} pos ${s[i].pos.map(v => v.toFixed(0))} | big stick jumps ${flips} in ${part.length} frames`);
    console.log(out.join(" | "));
  }
}
