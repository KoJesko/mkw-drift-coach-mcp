/** Turns a run's numbers into a short summary: what happened, what went well, what to do next. */
import type { Reference } from "./corners.js"; import { targetAir } from "./corners.js"; import type { Plan, Skill } from "./plan.js"; import type { review } from "./review.js";
type Review = ReturnType<typeof review>;
export interface Summary { headline: string; went_well: string[]; work_on: string[]; studied?: string }
const pct = (a: number, b: number) => Math.round((100 * a) / b), s = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

export function advise(r: Review, plan: Plan, ref: Reference | null, before: Review | null, tries: { off: number; made_jump: boolean }[] = []): Summary {
  const good: string[] = [], tips: { skill: Skill | null; urgent: number; text: string }[] = [];
  const tip = (skill: Skill | null, urgent: number, text: string) => tips.push({ skill, urgent, text });
  const best = r.laps.length ? Math.min(...r.laps) : null, bestBefore = before?.laps.length ? Math.min(...before.laps) : null;

  if (best !== null && bestBefore !== null && best < bestBefore) good.push(`Best lap ${best.toFixed(2)}s, ${(bestBefore - best).toFixed(2)}s faster than your last run here.`);
  if (r.falls) tip(null, 3 + r.falls, `You fell ${s(r.falls, "time")}. A clean lap is worth more than any drift trick, so take that spot slower first.`);

  if (r.drifts >= 5) {
    const early = pct(r.released_before_charged, r.drifts), soft = r.soft_drifts.length;
    if (early >= Math.max(35, (ref?.early ?? 0) + 15)) tip("miniturbo", early / 15, `${r.released_before_charged} of ${r.drifts} drifts ended before the mini-turbo was ready. Hold on until the sparks turn blue.`);
    else if (early < 35) good.push(`${r.mini_turbos} of ${r.drifts} drifts gave a mini-turbo.`);
    if (soft) { const top = r.soft_drifts.reduce((a, b) => b.frames_on_step_3_4 > a.frames_on_step_3_4 ? b : a); good.push(`${s(soft, "soft drift")}, the longest ${(top.frames_on_step_3_4 / 60).toFixed(1)}s at checkpoint ${top.checkpoint}.`); }
    if (soft / r.drifts < 0.25) tip("soft", 3, "Start the drift with full stick, then ease off just before the sparks turn blue. It charges just as fast and you exit wider.");
  }
  if (r.hops_judged >= 5) {
    const share = pct(r.delayed_good, r.hops_judged);
    if (share >= 50) good.push(`${r.delayed_good} of ${r.hops_judged} hops were properly delayed.`);
    else tip("delay", 2.5, `Only ${r.delayed_good} of ${r.hops_judged} hops were delayed. Hop with the stick centered, then pick a direction in the second half of the hop.`);
    if (r.waited_too_long >= 3) tip("delay", 2, `${s(r.waited_too_long, "hop")} landed with no direction picked, so no drift started. Pick it a touch sooner.`);
  }
  const floaty = ref ? r.trick_jumps.filter(j => { const t = targetAir(ref, j.checkpoint); return t !== null && j.air_frames > t + 12; }) : [];
  if (floaty.length) tip("lowtrick", 3, `${s(floaty.length, "trick jump")} floated (checkpoint ${[...new Set(floaty.map(j => j.checkpoint))].join(", ")}). Hop just before the edge to stay low.`);
  for (const c of r.cuts) if (c.result !== "counts") tip("cut", 5, c.rule === "last-checkpoint" ? `An ultra lost you a lap: you went straight into the last checkpoint (${c.to_checkpoint}). Touch the one before it first.`
    : c.rule ? "An ultra lost you a lap: it skipped more than 95% of the lap at once." : `The cut from checkpoint ${c.from_checkpoint} to ${c.to_checkpoint} missed a key checkpoint, so it didn't count.`);
  const missed = tries.filter(t => !t.made_jump);
  if (missed.length) { const off = missed.reduce((a, t) => a + t.off, 0) / missed.length;
    tip("line", 4, Math.abs(off) < 500 ? `${s(missed.length, "try", "tries")} at the cut missed even though the line was good. Check your mushroom timing.` : off > 0 ? "You went into the cut too far right, so you turned in too early. Stay wide and straight for longer, then turn hard." : "You went into the cut too far left, so you turned in too late. Start the turn a little sooner."); }
  if (tries.length > missed.length) good.push(`You made the cut ${tries.length - missed.length} of ${s(tries.length, "try", "tries")}.`);
  const counted = r.cuts.filter(c => c.result === "counts").length;
  if (counted) good.push(`${s(counted, "shortcut")} counted.`);

  const all = [...r.laps, ...r.ultra_laps], sum = all.reduce((a, b) => a + b, 0), total = all.length === 3 ? `${Math.floor(sum / 60)}:${(sum % 60).toFixed(2).padStart(5, "0")} total, ` : "";
  const wanted = (k: Skill | null) => k !== null && plan.skills.includes(k) ? 3 : 0;   // what you chose to practice comes first
  const work = [...new Set(tips.sort((a, b) => b.urgent + wanted(b.skill) - a.urgent - wanted(a.skill)).map(t => t.text))].slice(0, 2);
  return {
    headline: `${total}${r.ultra_laps.length ? `${s(r.ultra_laps.length, "ultra lap")}, ` : ""}${r.laps.length ? `${s(r.laps.length, "lap")}, best ${best?.toFixed(2)}s` : `${r.seconds.toFixed(0)}s of driving`}, ${s(r.drifts, "drift")}, ${s(r.mini_turbos, "mini-turbo")}, ${s(r.falls, "fall")}`,
    went_well: good.slice(0, 3), work_on: work.length ? work : ["Nothing stood out. Try a stricter level, or pick another skill."]
  };
}
