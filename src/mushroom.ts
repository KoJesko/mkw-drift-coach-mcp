/** Counts down to a chosen mushroom spot, and measures how long before the next boost panel each mushroom ran out. */
import type { Cue } from "./coach.js"; import { headingAt, MUSHROOM_BIT } from "./line.js"; import { bit, type Sample } from "./types.js";
import type { Place } from "./store.js";

/** The way to the spot, ending at it: x, z, heading. window: seconds the mushroom should run out before the next panel */
export interface MushroomSpot extends Place { points: [number, number, number][]; window: [number, number]; /** x, z of that panel. Without it, the next boost pad counts */ panel?: [number, number] }
export interface MushroomUse { lap: number; frame: number; /** seconds from running out to the next panel, 0 = still going at the panel. null = no panel soon */ before: number | null }

const BEATS: [Cue, number][] = [["3", 57], ["2", 38], ["1", 19], ["now", 3]];   // frames before the spot; "now" leaves 3 for the sound to start
const NEAR = 1500, MAX_TURN = 60, MIN_SPEED = 50, MUSHROOMS = 3, BOOST_BIT = 20, SOON = 360, LATE = 8, FPS = 59.94;

export class MushroomCoach {
  readonly uses: MushroomUse[] = [];
  private recent: Sample[] = []; private beat = -1; private lap = -99; private ended = -1; private before: Sample | null = null; private left: number[] = []; private toPanel = Infinity;
  constructor(private readonly spot: MushroomSpot | null) {
    if (!spot) return;
    let d = 0; this.left = spot.points.map(() => 0);
    for (let i = spot.points.length - 2; i >= 0; i--) { d += Math.hypot(spot.points[i + 1][0] - spot.points[i][0], spot.points[i + 1][1] - spot.points[i][1]); this.left[i] = d; }
  }
  /** Counting right now: nothing else should talk */
  get busy(): boolean { return this.beat >= 0 && this.beat < BEATS.length - 1; }

  frame(s: Sample): Cue | null {
    this.watch(s); this.recent = [...this.recent.slice(-6), s];
    if (!this.spot || this.recent.length < 7) return null;
    if (s.lap !== this.lap) { this.lap = s.lap; this.beat = -1; }
    if (this.beat >= BEATS.length - 1) return null;
    const stop = () => { if (this.beat >= 0) this.beat = BEATS.length - 1; return null; };   // a count that is lost stays quiet for this lap
    if (this.uses.length >= MUSHROOMS || this.uses.some(u => u.lap === s.lap) || bit(s.b1, 0)) return stop();
    const old = this.recent[0], speed = Math.hypot(s.pos[0] - old.pos[0], s.pos[2] - old.pos[2]) / (s.frame - old.frame), p = this.spot.points;
    let k = -1, near = NEAR; p.forEach(([x, z], i) => { const d = Math.hypot(s.pos[0] - x, s.pos[2] - z); if (d < near) { near = d; k = i; } });
    if (k <= 0) return stop();
    if (speed < MIN_SPEED || Math.abs(((headingAt(this.recent, 6) - p[k][2] + 540) % 360) - 180) > MAX_TURN) return null;
    const t = this.left[k] / speed, beat = BEATS.filter(([, lead]) => t <= lead).length - 1;
    if (beat <= this.beat) return null;
    if (this.beat < 0 && beat > 0) { this.beat = BEATS.length - 1; return null; }   // joined too late for a full count
    this.beat = beat; return t > BEATS[beat][1] - LATE ? BEATS[beat][0] : null;
  }

  private watch(s: Sample): void {
    const a = this.before; this.before = s; if (!a) return;
    const on = bit(s.b0, MUSHROOM_BIT), was = bit(a.b0, MUSHROOM_BIT);
    const p = this.spot?.panel, d = p ? Math.hypot(s.pos[0] - p[0], s.pos[2] - p[1]) : Infinity, passed = this.toPanel < 2000 && d > this.toPanel && Math.hypot(a.pos[0] - s.pos[0], a.pos[2] - s.pos[2]) > 20; this.toPanel = d;
    if (passed) { const u = this.uses.at(-1); if (u && u.before === null && u.lap === s.lap && (was || this.ended > 0)) { u.before = was ? 0 : +((s.frame - this.ended) / FPS).toFixed(2); this.ended = -1; } }
    if (on && !was) { this.uses.push({ lap: s.lap, frame: s.frame, before: null }); this.ended = -1; }
    if (!on && was) this.ended = s.frame;
    // A panel: boost that starts without a mushroom or a drift. The boost flag stays on a moment after a mushroom
    if (!p && this.ended > 0 && s.frame > this.ended + 6 && bit(s.b0, BOOST_BIT) && !bit(a.b0, BOOST_BIT) && !s.dir && !a.dir) { this.uses.at(-1)!.before = +((s.frame - this.ended) / FPS).toFixed(2); this.ended = -1; }
    else if (this.ended > 0 && s.frame > this.ended + SOON) this.ended = -1;
  }

  /** Lines for the end-of-race summary */
  report(): { good: string[]; work: string[] } {
    if (!this.spot || !this.uses.length) return { good: [], work: [] };
    const [lo, hi] = this.spot.window, ok = (u: MushroomUse) => u.before !== null && u.before >= lo - 0.05 && u.before <= hi + 0.05;
    const text = this.uses.map(u => `lap ${u.lap}: ${u.before === null ? "no panel after it" : u.before === 0 ? "still going at the panels (too late)" : `${u.before.toFixed(1)}s before the panels${ok(u) ? "" : u.before > hi ? " (too early)" : " (too late)"}`}`).join(", ");
    return this.uses.every(ok) ? { good: [`Mushrooms ran out on time, ${text}.`], work: [] } : { good: [], work: [`Mushrooms ran out: ${text}. Aim for ${lo} to ${hi}s.`] };
  }
}
