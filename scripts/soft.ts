// Lists drifts that hold the stick on step 3-4: npx tsx scripts/soft.ts <recording>
import { compact, events, only } from "../test/fixtures.js";
const d = only(events(compact(process.argv[2])), "drift");
for (const n of [5, 10, 20]) console.log(`drifts holding step 3-4 for ${n}+ frames: ${d.filter(x => x.longestSoft >= n).length} of ${d.length}`);
for (const x of d.filter(x => x.longestSoft >= 5)) console.log(`${((x.frame - 240) / 59.94).toFixed(1)}s ${x.side} cp ${x.checkpoint} longest ${x.longestSoft} delay ${x.delay}/${x.hopFrames} ready ${x.readyAfter} boosted ${x.boosted} steps ${x.steps.join("")}`);
