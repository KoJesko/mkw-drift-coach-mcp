/** Turns a stream of frames into drifts, jumps, cuts, laps and respawns. Knows nothing about the game process. */
import { BIT0, BIT1, bit, type Sample } from "./types.js";

/** Stick step that charges a mini-turbo at full speed: the game's threshold is 0.4, and 3/7 is the first step above it */
export const FULL_CHARGE_STEP = 3;
const MIN_JUMP_AIR = 18;       // a plain hop lasts about 16 frames
const CUT_CHECKPOINTS = 3;     // a forward jump this big may be a cut
const CUT_LAP_SHARE = 0.03;    // split paths also skip numbers, but almost no lap progress

export interface Drift {
  type: "drift"; frame: number; side: "left" | "right";
  /** frames from the hop to picking a direction; null when the drift started without a hop */
  delay: number | null; hopFrames: number | null;
  /** stick step that locked in the direction: 1-2 can be an accidental nudge */
  commitStep: number | null;
  frames: number; readyAfter: number | null; charge: number; boosted: boolean;
  /** steps toward the drift, one per frame (negative = steering out) */
  steps: number[]; longestSoft: number;
  checkpoint: number; lapCompletion: number;
}
export interface MissedHop { type: "missed-hop"; frame: number; checkpoint: number }
export interface Jump { type: "jump"; frame: number; air: number; trick: boolean; hopBefore: boolean; rise: number; speed: number; checkpoint: number }
export interface Cut { type: "cut"; frame: number; from: number; to: number; lapSkipped: number;
  /** a cut reaches the next key checkpoint; an ultra jumps past some */
  kind: "cut" | "ultra"; result: "counts" | "missed-key-checkpoint" | "lap-lost";
  /** which rule took the lap away */
  rule?: "95%" | "last-checkpoint" }
export interface Lap { type: "lap"; frame: number; lap: number; frames: number }
export interface Respawn { type: "respawn"; frame: number; checkpoint: number }
export interface NewRun { type: "new-run"; frame: number; course: number; vehicle: number }
export type GameEvent = Drift | MissedHop | Jump | Cut | Lap | Respawn | NewRun;

export class Detector {
  private held: Sample | null = null;   // newest frame, not processed yet
  private prev: Sample | null = null;   // last processed frame
  private hop: { frame: number; delay: number | null; step: number | null } | null = null;
  private lastHop = -1000;
  private drift: { start: Sample; hop: Detector["hop"]; steps: number[]; readyAfter: number | null; charge: number } | null = null;
  private jump: { start: Sample; top: number; trick: boolean; hopBefore: boolean } | null = null;
  private cut: { frame: number; from: number; to: number; startLap: number; key: number; skipped: number; ultra: boolean } | null = null;
  private lapStart = 0;

  /** The drift in progress, for cues that can't wait until it ends */
  get current(): { frames: number; steps: number[]; state: number } | null {
    return this.drift && this.prev ? { frames: this.drift.steps.length, steps: this.drift.steps, state: this.prev.state } : null;
  }

  push(sample: Sample): GameEvent[] {
    const cur = this.held;
    this.held = sample;
    if (!cur) return [];
    // Rare torn reads show up as a single centered frame between two equal ones
    if (cur.x === 0 && this.prev && this.prev.x !== 0 && this.prev.x === sample.x && sample.frame > cur.frame) cur.x = sample.x;
    return this.step(cur);
  }
  flush(): GameEvent[] { const s = this.held; this.held = null; return s ? this.step(s) : []; }

  /** Crossing the final finish line ends the race before a pending cut can settle: it counted */
  finishRace(): GameEvent[] {
    const c = this.cut;
    this.cut = null;
    return c && (c.ultra || c.skipped >= CUT_LAP_SHARE) ? [{ type: "cut", frame: c.frame, from: c.from, to: c.to, lapSkipped: c.skipped, kind: c.ultra ? "ultra" : "cut", result: "counts" }] : [];
  }

  private step(b: Sample): GameEvent[] {
    const a = this.prev, out: GameEvent[] = [];
    this.prev = b;
    if (!a || b.frame < a.frame) {
      this.hop = this.drift = this.jump = this.cut = null; this.lastHop = -1000; this.lapStart = b.frame;
      out.push({ type: "new-run", frame: b.frame, course: b.course, vehicle: b.vehicle });
      return out;
    }
    const lost = (s: Sample) => bit(s.b0, BIT0.outOfBounds) || bit(s.b1, BIT1.respawn);
    if (lost(b)) {
      if (!lost(a)) out.push({ type: "respawn", frame: b.frame, checkpoint: b.checkpoint });
      this.hop = this.drift = this.jump = null;   // a pending cut survives a fall
      return out;
    }
    this.trackDrift(a, b, out);
    this.trackJump(a, b, out);
    this.trackProgress(a, b, out);
    return out;
  }

  private trackDrift(a: Sample, b: Sample, out: GameEvent[]): void {
    const hopping = bit(b.b0, BIT0.hop), wasHopping = bit(a.b0, BIT0.hop);
    if (hopping && !wasHopping) { this.hop = { frame: b.frame, delay: null, step: null }; this.lastHop = b.frame; }
    if (this.hop && this.hop.delay === null && b.dir !== 0) { this.hop.delay = b.frame - this.hop.frame; this.hop.step = Math.abs(b.x); }

    if (b.state > 0 && a.state === 0) this.drift = { start: b, hop: wasHopping ? this.hop : null, steps: [], readyAfter: null, charge: 0 };
    else if (!hopping && wasHopping && b.state === 0 && b.dir === 0 && bit(b.b0, BIT0.driftButton)) out.push({ type: "missed-hop", frame: b.frame, checkpoint: b.checkpoint });
    if (!hopping) this.hop = null;

    const d = this.drift;
    if (!d) return;
    if (b.state > 0) {
      d.steps.push(-b.x * b.dir || 0);
      d.charge = Math.max(d.charge, b.charge);
      if (b.state >= 2 && d.readyAfter === null) d.readyAfter = d.steps.length;
      return;
    }
    let longest = 0, run = 0;
    for (const s of d.steps) { run = s === 3 || s === 4 ? run + 1 : 0; longest = Math.max(longest, run); }
    out.push({
      type: "drift", frame: d.start.frame, side: d.start.dir > 0 ? "left" : "right",
      delay: d.hop?.delay ?? null, hopFrames: d.hop ? d.start.frame - d.hop.frame : null, commitStep: d.hop?.step ?? null,
      frames: d.steps.length, readyAfter: d.readyAfter, charge: d.charge, boosted: b.boost > a.boost,
      steps: d.steps, longestSoft: longest, checkpoint: d.start.checkpoint, lapCompletion: d.start.lapCompletion
    });
    this.drift = null;
  }

  private trackJump(a: Sample, b: Sample, out: GameEvent[]): void {
    if (b.air > 0 && a.air === 0) this.jump = { start: b, top: b.pos[1], trick: false, hopBefore: b.frame - this.lastHop <= 20 };
    const j = this.jump;
    if (!j) return;
    if (b.air > 0) { j.top = Math.max(j.top, b.pos[1]); j.trick ||= bit(b.b1, BIT1.trick); return; }
    if (a.air >= MIN_JUMP_AIR) out.push({ type: "jump", frame: j.start.frame, air: a.air, trick: j.trick, hopBefore: j.hopBefore, rise: Math.round(j.top - j.start.pos[1]), speed: j.start.speed, checkpoint: j.start.checkpoint });
    this.jump = null;
  }

  private trackProgress(a: Sample, b: Sample, out: GameEvent[]): void {
    const c = this.cut;
    const settle = (kind: Cut["kind"], result: Cut["result"]) => {
      if (c && (kind === "ultra" || c.skipped >= CUT_LAP_SHARE)) out.push({ type: "cut", frame: c.frame, from: c.from, to: c.to, lapSkipped: c.skipped, kind, result });
      this.cut = null;
    };
    if (b.lap < a.lap) {   // the game took a lap away: one of its two anti-ultra rules
      const skipped = +(b.lapCompletion - a.lapCompletion + (a.lap - b.lap)).toFixed(3);
      out.push({ type: "cut", frame: b.frame, from: a.checkpoint, to: b.checkpoint, lapSkipped: skipped, kind: "ultra", result: "lap-lost", rule: skipped > 0.95 ? "95%" : "last-checkpoint" });
      this.cut = null;
      return;
    }
    if (b.lap > a.lap) {
      settle(c?.ultra ? "ultra" : "cut", "counts");
      if (a.lap > 0) out.push({ type: "lap", frame: b.frame, lap: a.lap, frames: b.frame - this.lapStart });
      this.lapStart = b.frame;
      return;
    }
    if (c && !c.ultra) {
      if (b.maxKeyCheckpoint > c.key + 1) c.ultra = true;   // only the finish line can settle an ultra
      else if (b.maxKeyCheckpoint !== c.key) settle("cut", "counts");
      else if (b.checkpoint < c.from) settle("cut", "missed-key-checkpoint");
    }
    if (b.checkpoint - a.checkpoint >= CUT_CHECKPOINTS && a.checkpoint >= 0) {
      const first = this.cut;   // one cut can jump more than once
      this.cut = {
        frame: first?.frame ?? b.frame, from: first?.from ?? a.checkpoint, to: b.checkpoint, startLap: first?.startLap ?? a.lapCompletion,
        key: first?.key ?? a.maxKeyCheckpoint, skipped: +(b.lapCompletion - (first?.startLap ?? a.lapCompletion)).toFixed(3),
        ultra: first?.ultra || b.maxKeyCheckpoint > (first?.key ?? a.maxKeyCheckpoint) + 1
      };
    }
  }
}
