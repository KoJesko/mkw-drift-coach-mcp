/** Studies a ghost: the one being raced, or a replay being watched. Remembers it, so the coach knows it next time. */
import { learn, type Reference } from "./corners.js"; import type { Cut, Jump } from "./detect.js"; import type { Skill } from "./plan.js";
import { earlyShare, eventsOf, review, speedClass } from "./review.js"; import { samePlace, type Store } from "./store.js"; import type { Sample } from "./types.js";

const LAPS = 3, FROM = 300, TO = 900, EVERY = 10;   // race frames used to recognize a ghost
const SAME = 60, SHARED = 5, MATCH = 0.85;            // units apart, fewest frames to compare, and share that has to match (filled-in frames can be a bit off)
export const RECOGNIZE_AT = 600;

const GAP = 6;   // a sped-up replay skips frames, so fill in small gaps
/** Where the ghost was at fixed race frames: frame, x, z */
function points(s: Sample[]): [number, number, number][] {
  const out: [number, number, number][] = [];
  let i = 0;
  for (let f = FROM; f <= TO; f += EVERY) {
    while (i < s.length - 1 && s[i + 1].frame <= f) i++;
    const a = s[i], b = s[i + 1]; if (!a || a.frame > f) continue;
    if (a.frame === f) { out.push([f, Math.round(a.pos[0]), Math.round(a.pos[2])]); continue; }
    if (!b || b.frame - a.frame > GAP) continue;
    const t = (f - a.frame) / (b.frame - a.frame); out.push([f, Math.round(a.pos[0] + t * (b.pos[0] - a.pos[0])), Math.round(a.pos[2] + t * (b.pos[2] - a.pos[2]))]);
  }
  return out;
}
/** A ghost drives the same way every time, so its first seconds identify it */
export function recognize(refs: Reference[], ghost: Sample[]): Reference | null {
  if (!ghost.length) return null;
  const now = new Map(points(ghost).map(([f, x, z]) => [f, [x, z]])), place = { course: ghost[0].course, start: ghost[0].pos };
  return refs.find(r => {
    if (!r.ghost || r.vehicle !== ghost[0].vehicle || !samePlace(r, place)) return false;
    const shared = r.ghost.points.filter(([f]) => now.has(f));
    return shared.length >= SHARED && shared.filter(([f, x, z]) => { const p = now.get(f)!; return Math.hypot(p[0] - x, p[1] - z) < SAME; }).length >= MATCH * shared.length;
  }) ?? null;
}

/** What this ghost is worth copying for, most useful first */
function skillsOf(ref: Reference, s: Sample[]): Skill[] {
  const r = review("", s), out: Skill[] = [];
  if (ref.approaches?.length) out.push("line");
  if (r.soft_drifts.length >= 3 && Object.keys(ref.need).length) out.push("soft");
  if (r.hops_judged >= 5 && r.delayed_good / r.hops_judged >= 0.4) out.push("delay");
  if (ref.jumps.length >= 2) out.push("lowtrick");
  return out.length ? out.slice(0, 3) : ["miniturbo"];
}

export interface Studied { reference: Reference; text: string }
/** Learns from a ghost and saves it. null when there was less than one lap of it, or a fuller study is saved already */
export function study(store: Store, all: Sample[]): Studied | null {
  const end = all.findIndex(x => x.lap > LAPS), s = end < 0 ? all : all.slice(0, end);
  if (s.length < 600) return null;
  const events = eventsOf(s), laps = events.filter(e => e.type === "lap").length;
  if (!laps) return null;
  const known = recognize(store.references(), s);
  if (known?.ghost && known.ramps?.every(r => r.y) && known.ghost.frames >= s.length) return null;
  const pts = points(s), id = known?.ghost?.id ?? pts.reduce((h, [f, x, z]) => (Math.imul(h, 31) + f + x * 7 + z * 13) >>> 0, 7).toString(36);
  if (pts.length < SHARED) return null;
  const ref = learn(`Ghost ${id}`, s, events.filter((e): e is Jump => e.type === "jump"), speedClass(s), events.filter((e): e is Cut => e.type === "cut"));
  ref.early = earlyShare(s); ref.ghost = { id, frames: s.length, points: pts }; ref.skills = skillsOf(ref, s);
  store.saveReference(ref);
  const n = (k: number, word: string) => `${k} ${word}${k === 1 ? "" : "s"}`;
  return { reference: ref, text: `Studied the ghost: ${n(laps, "lap")}, ${n(Object.keys(ref.need).length, "corner")}, ${n(ref.approaches?.length ?? 0, "cut")}, ${n(ref.jumps.length, "trick jump")}. It is good for: ${ref.skills.join(", ")}.` };
}
