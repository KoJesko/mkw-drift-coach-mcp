// Prints the summary of a saved run: npm run summary [-- <run id>] [-- --json for every number]. Default: the newest run
import { asLines } from "../src/notify.js"; import { review, summarize } from "../src/review.js"; import { Store } from "../src/store.js";
const args = process.argv.slice(2), store = new Store(), id = args.find(a => !a.startsWith("--")) ?? store.runIds()[0], s = store.run(id), r = review(id, s);
if (args.includes("--json")) console.log(JSON.stringify({ summary: summarize(store, id), ...r }, null, 1));
else { console.log(`${store.planFor({ course: s[0].course, start: s[0].pos }).track ?? `Course ${s[0].course}`} (${r.speed_class}), run ${id}`); if (r.laps.length) console.log(`laps ${r.laps.join(" / ")}`); console.log(asLines(summarize(store, id)).join("\n")); }
