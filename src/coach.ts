/** Decides what to say. Input: detector events and the drift in progress. Output: at most one cue per frame. */
import type { Detector, GameEvent } from "./detect.js";
import { sectionOf, targetAir, type Reference } from "./corners.js";
import { gradeDelay } from "./grade.js"; import { aim, MUSHROOM_BIT, offLine } from "./line.js";
import type { Plan } from "./plan.js";
import type { Sample } from "./types.js";

export const CUES = ["straight", "aim-left", "aim-right", "go-left", "go-right", "ease", "car", "missed-it", "late", "early", "hold-it", "lower", "softer", "good", "3", "2", "1", "now", "abort", "flip", "left", "right", "map", "tell", "blue", "spot"] as const;
export type Cue = (typeof CUES)[number];

const HELD_HARD = 20;          // about a third of a second
const QUIET = 90;              // frames between spoken cues
const SPOT_EVERY = 10;
/** Countdown to the mushroom: cue, frames before it, and how far off the line is still fine. "now" leaves 3 frames for the sound to start */
const COUNTDOWN: [Cue, number, number][] = [["3", 57, 1500], ["2", 38, 1500], ["1", 19, 500], ["now", 3, 900]];   // a real cut was made from 843 off
const STEER_EVERY = 12;
const STEER_MAX = 5;           // tones per approach
const STEER_SPEED = 80;        // slower than this, the cut is off anyway
const NEARLY_CHARGED = 190;    // of 270
const AIR_SLACK = 6;
const MISSES = { easy: 3, normal: 2, strict: 1 } as const;

export class Coach {
  private misses = new Map<Cue, number>();
  private lastCue = -QUIET;
  private lastSpot = 0;
  private softSaid = false;
  private lastSteer = 0;
  private steers = 0;
  private lastAim = 0;
  /** Set close to a takeoff where the reference flips the stick in the air */
  private flip: { frame: number; to: 1 | -1 } | null = null;
  private flipDone = -999;
  private beat = -1;
  private beatAt = 0;
  private recent: Sample[] = [];
  constructor(readonly plan: Plan, private readonly ref: Reference | null) {}

  /** Lightest step to accept here, or null when a hard stick may be needed or we don't know */
  softTarget(s: Sample): number | null {
    const need = this.ref?.need[sectionOf(s.lapCompletion)];
    if (need === undefined) return null;
    const target = Math.max(6 - this.plan.level, Math.ceil(need));
    return target <= 5 ? target : null;
  }

  frame(s: Sample, events: GameEvent[], drift: Detector["current"]): Cue | null {
    if (events.some(e => e.type === "new-run")) { this.misses.clear(); this.lastCue = s.frame - QUIET; this.lastSpot = this.lastSteer = this.beatAt = s.frame; this.beat = -1; this.recent = []; this.steers = 0; this.lastAim = 0; this.flip = null; this.flipDone = -999; }
    this.recent = [...this.recent.slice(-3), s];
    const lap = (((s.lapCompletion % 1) + 1) % 1) * 100;
    if (lap < this.plan.from_lap_percent || lap > this.plan.to_lap_percent) return null;
    if (this.plan.skills.includes("line") && this.ref?.approaches?.length && this.recent.length === 4) {
      // 3 frames of air: the mushroom itself causes a bounce of 1 or 2
      if (this.flip && s.frame - this.flip.frame > 45) this.flip = null;
      if (this.flip && s.air >= 3 && s.air <= 12 && (s.b0 >>> MUSHROOM_BIT) & 1) { const to = this.flip.to; this.flip = null; this.flipDone = s.frame; if (s.x * to < 5) return "flip"; }
      const old = this.recent[0], a = aim(this.ref.approaches, s.pos, (Math.atan2(s.pos[0] - old.pos[0], s.pos[2] - old.pos[2]) * 180) / Math.PI, s.speed);
      // The count had started, then the line was lost completely
      if (!a && this.beat >= 1 && this.beat < COUNTDOWN.length - 1 && s.frame - this.beatAt < 40) { this.beat = COUNTDOWN.length - 1; this.steers = STEER_MAX; return "abort"; }
      if (a && s.speed >= STEER_SPEED) {   // nothing else talks over the approach
        if (s.frame - this.lastAim > 180) this.steers = 0;
        this.lastAim = s.frame;
        if (a.flip && a.left <= 15 && s.air === 0 && s.frame - this.flipDone > 180) this.flip = { frame: s.frame, to: a.flip };
        const way = offLine(a);
        if (s.frame - this.beatAt > 120) this.beat = -1;
        const to = a.toMushroom, beat = to === null || to < -4 ? -1 : COUNTDOWN.filter(([, lead]) => to <= lead).length - 1;
        if (to !== null && beat > this.beat) {
          this.beat = beat; this.beatAt = s.frame;
          const [cue, lead, slack] = COUNTDOWN[beat];
          if (Math.abs(a.off) <= slack) { if (to > lead - 8) return cue; }
          else if (beat >= 1) { this.beat = COUNTDOWN.length - 1; this.steers = STEER_MAX; return "abort"; }   // at "3" there is still time to fix it
        }
        if (way && this.steers < STEER_MAX && s.frame - this.lastSteer >= STEER_EVERY) { this.steers++; this.lastSteer = s.frame; return way; }
        return null;
      }
    }
    const said: Cue[] = [], has = (k: Plan["skills"][number]) => this.plan.skills.includes(k);
    const judge = (cue: Cue, ok: boolean) => {
      if (ok) { this.misses.set(cue, 0); if (this.plan.praise) said.push("good"); return; }
      const n = (this.misses.get(cue) ?? 0) + 1;
      if (n >= MISSES[this.plan.strictness]) { said.push(cue); this.misses.set(cue, 0); } else this.misses.set(cue, n);
    };

    for (const e of events) {
      if (e.type === "cut" && has("cut")) e.result === "counts" ? judge("missed-it", true) : said.push("missed-it"); // never wait on this one
      if (e.type === "missed-hop" && has("delay")) judge("late", false);
      if (e.type === "jump" && e.trick && has("lowtrick") && this.ref) {
        const target = targetAir(this.ref, e.checkpoint);
        if (target !== null) { if (e.air <= target + AIR_SLACK) judge("lower", true); else if (e.air > target + 2 * AIR_SLACK) judge("lower", false); }
      }
      if (e.type === "drift") {
        if (has("delay")) { const g = gradeDelay(e); if (g === "good") judge("early", true); else if (g === "early") judge("early", false); }
        if (has("miniturbo")) { if (e.boosted) judge("hold-it", true); else if (e.readyAfter === null && e.charge >= NEARLY_CHARGED) judge("hold-it", false); }
        if (has("soft") && !this.softSaid && e.longestSoft >= 10) judge("softer", true);
      }
    }
    if (!drift) this.softSaid = false;
    else if (has("soft") && !this.softSaid && drift.state === 1 && drift.steps.length >= HELD_HARD) {
      const target = this.softTarget(s);
      if (target !== null && Math.min(...drift.steps.slice(-HELD_HARD)) > target) { this.softSaid = true; judge("softer", false); }
    }

    const best = CUES.find(c => said.includes(c));
    if (best && s.frame - this.lastCue >= QUIET) { this.lastCue = s.frame; return best; }
    const step = drift?.steps.at(-1);
    if (this.plan.find_the_spot && (step === 3 || step === 4) && s.frame - this.lastSpot >= SPOT_EVERY) { this.lastSpot = s.frame; return "spot"; }
    return null;
  }
}
