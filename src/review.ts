import { Detector, type GameEvent } from "./detect.js"; import { gradeDelay } from "./grade.js"; import { advise, type Summary } from "./advice.js"; import { bestReference, type Reference } from "./corners.js"; import { attempts } from "./line.js"; import { samePlace, type Store } from "./store.js"; import type { Sample } from "./types.js";
const FPS = 59.94;
export function eventsOf(s: Sample[]): GameEvent[] {
  const d = new Detector(), e = [...s.flatMap(x => d.push(x)), ...d.flush()], last = s[s.length - 1];
  // The race ends on the finish line, so the final lap never shows up as a lap change
  if (last.lap > 0 && last.lapCompletion >= last.lap + 0.98) {
    let i = s.length - 1;
    while (i > 0 && s[i - 1].lap === last.lap && s[i - 1].frame < s[i].frame) i--;
    e.push(...d.finishRace(), { type: "lap", frame: last.frame, lap: last.lap, frames: last.frame - s[i].frame });
  }
  return e;
}
const only = <T extends GameEvent["type"]>(e: GameEvent[], type: T) => e.filter((x): x is Extract<GameEvent, { type: T }> => x.type === type);

export function review(id: string, s: Sample[]) {
  const e = eventsOf(s), drifts = only(e, "drift"), at = (frame: number) => +((frame - s[0].frame) / FPS).toFixed(1);
  const inward = drifts.flatMap(d => d.steps).filter(x => x >= 3), hops = drifts.filter(d => d.delay !== null);
  const laps = only(e, "lap"), ultras = only(e, "cut").filter(c => c.kind === "ultra"), seconds = (l: { frames: number }) => +(l.frames / FPS).toFixed(2);
  const byUltra = (l: { frame: number; frames: number }) => ultras.some(u => u.frame <= l.frame && u.frame >= l.frame - l.frames);
  return {
    run: id, course: s[0].course, vehicle: s[0].vehicle, speed_class: speedClass(s), seconds: +(s.length / FPS).toFixed(1),
    laps: laps.filter(l => !byUltra(l)).map(seconds), ultra_laps: laps.filter(byUltra).map(seconds), falls: only(e, "respawn").length,
    drifts: drifts.length, mini_turbos: drifts.filter(d => d.boosted).length, released_before_charged: drifts.filter(d => d.readyAfter === null).length,
    soft_share: inward.length ? +(inward.filter(x => x <= 4).length / inward.length).toFixed(3) : 0,
    soft_drifts: drifts.filter(d => d.longestSoft >= 10).map(d => ({ at_seconds: at(d.frame), checkpoint: d.checkpoint, frames_on_step_3_4: d.longestSoft })),
    delayed_good: hops.filter(d => gradeDelay(d) === "good").length, hops_judged: hops.length, waited_too_long: only(e, "missed-hop").length,
    trick_jumps: only(e, "jump").filter(j => j.trick).map(j => ({ at_seconds: at(j.frame), checkpoint: j.checkpoint, air_frames: j.air, hop_before: j.hopBefore })),
    cuts: only(e, "cut").map(c => ({ at_seconds: at(c.frame), kind: c.kind, from_checkpoint: c.from, to_checkpoint: c.to, result: c.result, ...(c.rule ? { rule: c.rule } : {}) }))
  };
}

const OVER_150 = 125;          // a 150cc bike tops out at 120
export const speedClass = (s: Sample[]): string => s.some(x => x.speed > OVER_150) ? "200cc" : "150cc or lower";
export const isOver150 = (s: Sample): boolean => s.speed > OVER_150;

export function earlyShare(s: Sample[]): number { const r = review("", s); return r.drifts ? Math.round((100 * r.released_before_charged) / r.drifts) : 0; }

/** Summary and advice for a saved run, compared with the run before it on the same track, vehicle and speed class */
export function summarize(store: Store, id: string, used: Reference | null = null): Summary {
  const s = store.run(id), place = { course: s[0].course, start: s[0].pos }, cc = speedClass(s);
  const ref = used ?? bestReference(store.references().filter(r => samePlace(r, place) && r.speedClass === cc), s[0].vehicle);
  let before: ReturnType<typeof review> | null = null;
  for (const other of store.runIds().filter(x => x < id).slice(0, 15)) {
    const o = store.run(other);
    if (!o[0].replay && o[0].vehicle === s[0].vehicle && samePlace({ course: o[0].course, start: o[0].pos }, place) && speedClass(o) === cc) { before = review(other, o); break; }
  }
  return advise(review(id, s), store.planFor(place).plan, ref, before, ref?.approaches?.length ? attempts(s, ref.approaches) : []);
}
