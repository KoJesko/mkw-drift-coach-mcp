// Where on the track the cut guide switches on, by checkpoint: npx tsx scripts/aim-where.ts <run id>...
import { aim, headingAt } from "../src/line.js"; import { Store } from "../src/store.js";
const store = new Store(), ref = store.references().find(r => r.approaches?.length && r.speedClass === "200cc" && r.vehicle === 22);
console.log("line starts", ref?.approaches?.map(a => a.points[0].slice(0, 2).map(Math.round).join(",")).join(" "), "ends", ref?.approaches?.map(a => a.points.at(-1)?.slice(0, 2).map(Math.round).join(",")).join(" "));
for (const id of process.argv.slice(2)) { const s = store.run(id); let last = -99, line = "";
  console.log(`\n${id} starts at frame ${s[0].frame} pos ${s[0].pos.map(Math.round)} cp ${s[0].checkpoint}`);
  for (let i = 4; i < s.length; i++) { const a = aim(ref?.approaches ?? [], s[i].pos, headingAt(s, i), s[i].speed); if (!a) continue;
    if (i - last > 1) { if (line) console.log(line); line = `  from ${((s[i].frame - 240) / 59.94).toFixed(1)}s cp ${s[i].checkpoint} speed ${s[i].speed.toFixed(0)} off ${a.off} toMushroom ${a.toMushroom}`; }
    last = i; if (i === s.length - 1 || !aim(ref?.approaches ?? [], s[i + 1].pos, headingAt(s, i + 1), s[i + 1].speed)) line += ` -> to ${((s[i].frame - 240) / 59.94).toFixed(1)}s cp ${s[i].checkpoint} toMushroom ${a.toMushroom}`; }
  if (line) console.log(line); }
