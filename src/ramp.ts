/**
 * Coaches trick ramps. A bike hardly turns in the air, so the direction on the ramp decides where it lands. Straight on is
 * the default; when that ends in traffic at the player's own timing, it says which way to aim instead.
 */
import type { Cue } from "./coach.js"; import { headingAt } from "./line.js"; import { BIT1, bit, type Sample } from "./types.js";

/** One trick jump of a reference: x, z and heading for each frame up to takeoff, its direction once in the air, and how many frames before takeoff it let go of the stick */
export interface Ramp { checkpoint: number; points: [number, number, number][]; out: number; calm: number; /** units per frame in the air */ pace: number; /** height every 2 frames after takeoff */ y: number[] }
/** Is this flight clear of traffic? x, z, race frame, direction, pace, heights */
export type Clear = (x: number, z: number, frame: number, degrees: number, pace: number, y: number[]) => boolean;
export interface RampJump { frame: number; lap: number; checkpoint: number; /** degrees too far left of where to aim, negative = right */ off: number; /** where to aim: degrees left of straight on, negative = right */ aim: number; clear: boolean; /** steered or drifted on the ramp */ steered: "left" | "right" | null }

const FRAMES = 60, MIN_AIR = 30, NEAR = 1200, MAX_TURN = 45, HIT_BIT = 0, rad = Math.PI / 180;
const CENTERED = 1, CALM = 10, ON_RAMP = 15;      // stick steps, fewest calm frames of the reference, and how far back "on the ramp" goes
const AIM = 6, SPARE = 2, AIM_OK = 2.5, AIM_SAY = 58, AFTER = 90;   // degrees to aim off, extra that has to be clear too, and how exact; frames before takeoff to say it; frames flown ahead
const SAY = 38, TOO_LATE = 18, JUDGE = 12;        // frames before takeoff to say it, and frames into the jump to judge it
const OK = 4, STEERED = 4;                        // degrees (about 60 units each when landing), stick steps
const turn = (a: number, b: number) => ((a - b + 540) % 360) - 180;

/** Long jumps with a trick, not the small bounces from boosts and hops */
export function learnRamps(s: Sample[]): Ramp[] {
  const out: Ramp[] = [];
  for (let i = FRAMES + 3; i < s.length; i++) {
    if (s[i].air === 0 || s[i - 1].air > 0) continue;
    let j = i; while (j + 1 < s.length && s[j + 1].air > 0) j++;
    const fly = s.slice(i, j + 1); let calm = 0; while (calm < FRAMES && Math.abs(s[i - 1 - calm].x) <= CENTERED && s[i - 1 - calm].dir === 0) calm++;
    if (j + 1 < s.length && j - i >= MIN_AIR && fly.some(x => bit(x.b1, BIT1.trick)) && !fly.some(x => bit(x.b1, HIT_BIT) || bit(x.b1, BIT1.inCannon) || bit(x.b1, BIT1.respawn)))
      out.push({ checkpoint: s[i].checkpoint, points: s.slice(i - FRAMES, i + 1).map((x, k) => [Math.round(x.pos[0]), Math.round(x.pos[2]), +headingAt(s, i - FRAMES + k).toFixed(1)]), out: +headingAt(s, i + JUDGE).toFixed(1), calm, pace: +(Math.hypot(s[i + 20].pos[0] - s[i].pos[0], s[i + 20].pos[2] - s[i].pos[2]) / 20).toFixed(1), y: s.slice(i, i + AFTER).filter((_, k) => k % 2 === 0).map(x => Math.round(x.pos[1])) });
    i = j;
  }
  return out;
}

/** The ramp ahead, and the frames to it at the reference's speed. null when not on the way to one */
export function rampAhead(ramps: Ramp[], pos: Sample["pos"], heading: number): { ramp: Ramp; left: number } | null {
  let best: { ramp: Ramp; left: number } | null = null, near = NEAR;
  for (const ramp of ramps) ramp.points.forEach(([x, z, h], j) => {
    const d = Math.hypot(pos[0] - x, pos[2] - z);
    if (d < near && Math.abs(turn(heading, h)) <= MAX_TURN) { near = d; best = { ramp, left: ramp.points.length - 1 - j }; }
  });
  return best;
}

export class RampCoach {
  readonly jumps: RampJump[] = [];
  private recent: Sample[] = []; private said = -999; private near: { ramp: Ramp; frame: number } | null = null; private aim = 0; private judged = false;
  constructor(private readonly ramps: Ramp[], private readonly clear: Clear = () => true) {}
  /** From the cue until landing: other steering advice can't be used */
  busy = false;

  frame(s: Sample): Cue | null {
    if (!this.ramps.length) return null;
    this.recent = [...this.recent.slice(-(ON_RAMP + JUDGE + 3)), s];
    const n = this.recent.length; if (n < 4) return null;
    if (s.air >= JUDGE && this.near) return this.judge(s);
    if (s.air > JUDGE) return null;
    if (this.judged && s.air === 0) { this.judged = false; this.busy = false; }
    const a = rampAhead(this.ramps, s.pos, headingAt(this.recent, n - 1));
    if (a && a.left <= AIM_SAY && a.left > 0) this.near = { ramp: a.ramp, frame: s.frame };
    else if (this.near && s.frame - this.near.frame > 45) { this.near = null; this.busy = false; }
    if (!a || a.left > AIM_SAY || a.left < TOO_LATE || s.frame - this.said < 180 || a.ramp.calm < CALM) return null;
    this.busy = true; this.aim = this.pick(a.ramp, s.frame + a.left);
    if (this.aim === 0 && a.left > SAY) return null;
    this.said = s.frame; return this.aim === 0 ? "straight" : this.aim > 0 ? "aim-left" : "aim-right";
  }
  /** Straight on if that is clear, else a bit to the side that is */
  private pick(r: Ramp, takeoff: number): number {
    const [x, z] = r.points[r.points.length - 1], free = (d: number) => this.clear(x, z, takeoff, r.out + d, r.pace, r.y);
    if (free(0) && free(SPARE) && free(-SPARE)) return 0;
    return [-AIM, AIM].find(d => free(d) && free(d + Math.sign(d) * SPARE)) ?? 0;
  }

  private judge(s: Sample): Cue | null {
    if (!bit(s.b1, BIT1.trick) || bit(s.b1, HIT_BIT)) return null;   // a small bounce on the way, or thrown by a car
    const { ramp } = this.near!, { checkpoint } = ramp, aim = this.aim; this.near = null; this.judged = this.busy = true;
    // Laps differ a little (traffic), so compare with whichever is closest
    const h = headingAt(this.recent, this.recent.length - 1), off = this.ramps.filter(r => Math.abs(r.checkpoint - checkpoint) <= 1).map(r => turn(h, r.out + aim)).sort((x, y) => Math.abs(x) - Math.abs(y))[0];
    const on = this.recent.filter(x => x.frame <= s.frame - s.air && x.frame > s.frame - s.air - ON_RAMP), sum = on.reduce((t, x) => t + (Math.abs(x.x) >= STEERED ? Math.sign(x.x) : 0), 0);
    const clear = this.clear(s.pos[0], s.pos[2], s.frame, h, ramp.pace, ramp.y.slice(JUDGE / 2)), ok = aim === 0 ? OK : AIM_OK;
    this.jumps.push({ frame: s.frame, lap: s.lap, checkpoint, off: +off.toFixed(1), aim, clear, steered: Math.abs(sum) < 3 ? null : sum < 0 ? "left" : "right" });
    return Math.abs(off) <= ok && clear ? "good" : null;
  }

  /** Lines for the end-of-race summary */
  report(): { good: string[]; work: string[] } {
    const bad = this.jumps.filter(j => Math.abs(j.off) > (j.aim ? AIM_OK : OK)), all = this.jumps.length; if (!all) return { good: [], work: [] };
    if (!bad.length) return { good: [`Left the trick ramp in the right direction ${all === 1 ? "the one time" : `all ${all} times`}.`], work: [] };
    const worst = [...bad].sort((x, y) => Math.abs(y.off) - Math.abs(x.off))[0], steered = bad.filter(j => j.steered === (j.off > 0 ? "left" : "right")).length;
    return { good: [], work: [`${bad.length} of ${all} trick jumps went off to the side, the worst ${Math.abs(worst.off).toFixed(0)} degrees too far ${worst.off > 0 ? "left" : "right"} on lap ${worst.lap}${worst.aim ? `, where you have to aim a bit ${worst.aim > 0 ? "left" : "right"} because of traffic` : ""}. ${steered ? `You steered that way on the ramp in ${steered} of them: let go of the stick just before it.` : "Line up earlier, then let go of the stick."}`] };
  }
}
