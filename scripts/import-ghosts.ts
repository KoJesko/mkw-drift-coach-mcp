// Loads the bundled ghost recordings as saved runs and coaching targets
import { compact, events, only } from "../test/fixtures.js"; import { learn } from "../src/corners.js"; import { speedClass } from "../src/review.js"; import { samePlace, Store } from "../src/store.js"; import type { Sample } from "../src/types.js";
const store = new Store();
const lastRun = (s: Sample[]) => { let from = 0; s.forEach((x, i) => { if (i && x.frame < s[i - 1].frame) from = i; }); return s.slice(from); };
for (const [file, name, track] of [["gba-bc3-ghost", "GBA BC3 ghost", "GBA Bowser Castle 3"], ["grumble-volcano-ghost", "Grumble Volcano ghost", "Grumble Volcano"]] as const) {
  const s = lastRun(compact(file)), place = { course: s[0].course, start: s[0].pos };
  const id = store.saveRun(s); await new Promise(r => setTimeout(r, 1100)); // ids are per second
  const ref = learn(name, s, only(events(s), "jump"), speedClass(s)); store.saveReference(ref);
  const plans = store.plans();
  if (!plans.tracks.some(t => samePlace(t, place))) { plans.tracks.push({ track, ...place, plan: { ...plans.default, ...(track === "Grumble Volcano" ? { skills: ["soft"], find_the_spot: true } : { skills: ["lowtrick", "cut"] }) } }); store.savePlans(plans); }
  console.log(name, "run", id, ref.speedClass, "start", s[0].frame, s[0].pos.map(Math.round), "corners", JSON.stringify(ref.need), "trick jumps", ref.jumps.length);
}
