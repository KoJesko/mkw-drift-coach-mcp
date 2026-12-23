// Relearns the Grumble Volcano ghost with its cut lines, and turns the alignment guide on for that track
import { learn } from "../src/corners.js"; import type { Cut, Jump } from "../src/detect.js"; import { earlyShare, eventsOf, speedClass } from "../src/review.js"; import { samePlace, Store } from "../src/store.js";
const store = new Store(), s = store.run("20261223-204957"), e = eventsOf(s), plans = store.plans();
const ref = learn("Grumble Volcano ghost", s, e.filter((x): x is Jump => x.type === "jump"), speedClass(s), e.filter((x): x is Cut => x.type === "cut")); ref.early = earlyShare(s); store.saveReference(ref);
const t = plans.tracks.find(t => samePlace(t, { course: s[0].course, start: s[0].pos })); if (!t) throw new Error("no Grumble Volcano plan");
t.plan.skills = [...new Set(["line" as const, ...t.plan.skills])]; plans.default.volume = 0.9; for (const p of plans.tracks) p.plan.volume = 0.9; store.savePlans(plans);
console.log("cut lines", ref.approaches?.length, "flips", ref.approaches?.map(a => a.flip), "bike", ref.vehicle, ref.speedClass, "plan", JSON.stringify(t.plan));
