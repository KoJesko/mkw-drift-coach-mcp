/**
 * Traffic that runs on the race clock (Moonview Highway): learns it from earlier time trials, then warns about the next
 * car on the player's own pace. It predicts from recordings only, the way a player memorizes a pattern.
 */
import type { Cue } from "./coach.js"; import type { Sample } from "./types.js";

export type Kind = "car" | "truck";
export interface Line { id: string; speedClass: string; /** frame, x, y, z, lap */ points: [number, number, number, number, number][] }
/** cars[step] = x, y, z of every vehicle at race frame from + step * STEP */
export interface TrafficBook { course: number; start: [number, number, number]; kinds: Kind[]; from: number; cars: number[][]; lines: Line[] }

export const STEP = 4, LINE_STEP = 3;
const FPS = 59.94, GO = 240, HIT_BIT = 0;
/** Measured from 12 hits and 8 clean passes on a Flame Runner: middle of the shape ahead of the vehicle's position, half length, half width */
const SHAPE: Record<Kind, { ahead: number; long: number; wide: number }> = { car: { ahead: 0, long: 470, wide: 265 }, truck: { ahead: 176, long: 1000, wide: 410 } };
const HEIGHT = 400, WARP = 150;                    // a vehicle that moves further than this in a frame went back to its start
const LOOK = 150, LEAD = 100, TOO_LATE = 14;        // frames ahead: searched, warned, and no longer useful to say
const CHECK = 3, SURE = 2, QUIET = 45, SETTLE = 45; // frames between checks, checks in a row, between cues, and to change lane
const NEXT_LAP = 4;   // points of the lap before or after to look at, right at the finish line: other laps take other lines
const MIN_SPEED = 25, OFF_LINE = 3000, AFTER_HIT = 200, FLIPPED = 60;
const MOVES = [200, 350, 500, 650], EDGE = 100, EASE = 0.9;

/** Does a bike at this offset from the vehicle touch it? vx, vz: which way the vehicle drives */
export function touches(kind: Kind, dx: number, dy: number, dz: number, vx: number, vz: number): boolean {
  const n = Math.hypot(vx, vz); if (n < 1 || n > WARP || Math.abs(dy) > HEIGHT) return false;
  const { ahead, long, wide } = SHAPE[kind], along = (dx * vx + dz * vz) / n - ahead, side = (dx * vz - dz * vx) / n;
  return (along / long) ** 4 + (side / wide) ** 4 < 1;   // a box with rounded corners
}

/** Flies straight on from here and says whether it stays clear of all traffic. y: height every 2 frames; pace: units per frame */
export function clearFlight(book: TrafficBook, x: number, z: number, frame: number, degrees: number, pace: number, y: number[]): boolean {
  const sin = Math.sin((degrees * Math.PI) / 180), cos = Math.cos((degrees * Math.PI) / 180);
  for (let i = 2; i < y.length; i++) {
    const t = 2 * i, step = (frame + t - book.from) / STEP, b = Math.floor(step), w = step - b, A = book.cars[b], B = book.cars[b + 1]; if (!A || !B) continue;
    for (let c = 0; c < book.kinds.length; c++) { const j = 3 * c, vx = (B[j] - A[j]) / STEP, vz = (B[j + 2] - A[j + 2]) / STEP;
      if (touches(book.kinds[c], x + sin * pace * t - A[j] - w * STEP * vx, y[i] - A[j + 1] - w * (B[j + 1] - A[j + 1]), z + cos * pace * t - A[j + 2] - w * STEP * vz, vx, vz)) return false; }
  }
  return true;
}

export interface Hit { frame: number; lap: number; kind: Kind; flipped: boolean; /** frames behind the line's pace, negative = ahead. null = no line to compare with */ pace: number | null; warned: boolean }
interface Path { frame: Float64Array; x: Float64Array; y: Float64Array; z: Float64Array; lap: Float64Array; dist: Float64Array; rx: Float64Array; rz: Float64Array; min: Float64Array; max: Float64Array; n: number }

export class TrafficCoach {
  readonly hits: Hit[] = []; warnings = 0;
  private path: Path | null; private recent: Sample[] = []; private lastCue = -999; private last = { car: -1, n: 0 }; private warned = new Map<number, number>();
  private hitAt = -999; private open: { hit: Hit; frames: number } | null = null;
  constructor(private readonly book: TrafficBook, line: Line | null) { this.path = line && line.points.length > 100 ? this.build(line) : null; }
  get ready(): boolean { return this.path !== null; }

  private build(line: Line): Path {
    const p = line.points, n = p.length, a = () => new Float64Array(n), o: Path = { frame: a(), x: a(), y: a(), z: a(), lap: a(), dist: a(), rx: a(), rz: a(), min: a(), max: a(), n };
    p.forEach(([f, x, y, z, lap], i) => { o.frame[i] = f; o.x[i] = x; o.y[i] = y; o.z[i] = z; o.lap[i] = lap; o.dist[i] = i ? o.dist[i - 1] + Math.hypot(x - p[i - 1][1], z - p[i - 1][3]) : 0; });
    for (let i = 0; i < n; i++) { const b = Math.max(0, i - 2), e = Math.min(n - 1, i + 2), dx = o.x[e] - o.x[b], dz = o.z[e] - o.z[b], m = Math.hypot(dx, dz) || 1; o.rx[i] = -dz / m; o.rz[i] = dx / m; }   // right of the driving direction
    // How wide the road is: everywhere traffic has driven
    const seen: [number, number, number][] = []; for (let k = 0; k < this.book.cars.length; k += 5) { const c = this.book.cars[k]; for (let i = 0; i < c.length; i += 3) seen.push([c[i], c[i + 1], c[i + 2]]); }
    const cell = 800, grid = new Map<string, [number, number, number][]>(); for (const s of seen) { const k = `${Math.floor(s[0] / cell)},${Math.floor(s[2] / cell)}`; const g = grid.get(k); if (g) g.push(s); else grid.set(k, [s]); }
    for (let i = 0; i < n; i++) {
      let lo = 0, hi = 0; const cx = Math.floor(o.x[i] / cell), cz = Math.floor(o.z[i] / cell);
      for (let gx = cx - 2; gx <= cx + 2; gx++) for (let gz = cz - 2; gz <= cz + 2; gz++) for (const [x, y, z] of grid.get(`${gx},${gz}`) ?? []) {
        const dx = x - o.x[i], dz = z - o.z[i]; if (Math.abs(y - o.y[i]) > HEIGHT || Math.abs(dx * o.rz[i] - dz * o.rx[i]) > 250) continue;
        const side = dx * o.rx[i] + dz * o.rz[i]; if (side < lo) lo = side; if (side > hi) hi = side;
      }
      o.min[i] = lo - EDGE; o.max[i] = hi + EDGE;
    }
    return o;
  }

  /** Nearest point of the line on this lap */
  private locate(s: Sample): number {
    const p = this.path!; let best = -1, d = OFF_LINE;
    for (let i = 0; i < p.n; i++) { if (Math.abs(p.lap[i] - s.lap) > 1 || (p.lap[i] !== s.lap && p.lap[Math.min(p.n - 1, i + NEXT_LAP)] !== s.lap && p.lap[Math.max(0, i - NEXT_LAP)] !== s.lap)) continue; const e = Math.hypot(p.x[i] - s.pos[0], p.z[i] - s.pos[2]) + Math.abs(p.y[i] - s.pos[1]) / 2; if (e < d) { d = e; best = i; } }
    return best;
  }

  /** First vehicle touched when moving to this side offset at this share of the usual speed: which one, and in how many frames */
  private next(s: Sample, at: number, speed: number, from: number, to: number, share = 1): { car: number; t: number } | null {
    const p = this.path!, kinds = this.book.kinds, lineSpeed = (i: number) => { const a = Math.max(0, i - 2), b = Math.min(p.n - 1, i + 2); return (p.dist[b] - p.dist[a]) / (p.frame[b] - p.frame[a]); };
    const back = Math.max(0, at - 2), extra = at > back ? speed - (p.dist[at] - p.dist[back]) / (p.frame[at] - p.frame[back]) : 0;   // both measured over the last 6 frames
     let i = at, dist = p.dist[at];
    for (let t = 2; t <= LOOK; t += 2) {
      dist += 2 * share * Math.max(5, lineSpeed(i) + extra * Math.exp(-t / 60));
      while (i < p.n - 2 && p.dist[i + 1] < dist) i++;
      if (i >= p.n - 2) return null;
      const span = p.dist[i + 1] - p.dist[i] || 1, k = Math.min(1, Math.max(0, (dist - p.dist[i]) / span)), off = from + (to - from) * Math.min(1, t / SETTLE);
      const x = p.x[i] + k * (p.x[i + 1] - p.x[i]) + off * p.rx[i], y = p.y[i], z = p.z[i] + k * (p.z[i + 1] - p.z[i]) + off * p.rz[i];
      const step = (s.frame + t - this.book.from) / STEP, b = Math.floor(step), A = this.book.cars[b], B = this.book.cars[b + 1]; if (!A || !B) continue;
      const w = step - b;
      for (let c = 0; c < kinds.length; c++) {
        const j = 3 * c, vx = (B[j] - A[j]) / STEP, vz = (B[j + 2] - A[j + 2]) / STEP;
        if (touches(kinds[c], x - A[j] - w * STEP * vx, y - A[j + 1] - w * (B[j + 1] - A[j + 1]), z - A[j + 2] - w * STEP * vz, vx, vz)) return { car: c, t };
      }
    }
    return null;
  }

  /** One frame. At most one cue, about the next car only */
  frame(s: Sample, quiet = false): Cue | null {
    this.recent = [...this.recent.slice(-6), s];
    this.watchHits(s);
    if (quiet) return null;
    const p = this.path, old = this.recent[0]; if (!p || s.frame % CHECK || s.frame - old.frame < 3 || s.frame - this.hitAt < AFTER_HIT) return null;
    const speed = Math.hypot(s.pos[0] - old.pos[0], s.pos[2] - old.pos[2]) / (s.frame - old.frame); if (speed < MIN_SPEED || speed > 400) return null;
    const at = this.locate(s); if (at < 0) return null;
    const side = (s.pos[0] - p.x[at]) * p.rx[at] + (s.pos[2] - p.z[at]) * p.rz[at], ahead = this.next(s, at, speed, side, side);
    if (!ahead || ahead.t > LEAD) { this.last = { car: -1, n: 0 }; return null; }
    this.last = { car: ahead.car, n: this.last.car === ahead.car ? this.last.n + 1 : 1 };
    if (this.last.n < SURE || ahead.t < TOO_LATE || s.frame - this.lastCue < QUIET || s.frame - (this.warned.get(ahead.car) ?? -999) < 240) return null;
    this.lastCue = s.frame; this.warned.set(ahead.car, s.frame); this.warnings++;
    let there = at; while (there < p.n - 1 && p.dist[there] < p.dist[at] + speed * ahead.t) there++;
    for (const move of MOVES) {
      const free = ([1, -1] as const).filter(d => { const to = side + d * move; return to >= p.min[there] && to <= p.max[there] && !this.next(s, at, speed, side, to); });
      if (free.length) return (free.length === 2 ? (side > 0 ? -1 : 1) : free[0]) > 0 ? "go-right" : "go-left";   // both free: back toward the line
    }
    return this.next(s, at, speed, side, side, EASE) ? "car" : "ease";
  }

  private watchHits(s: Sample): void {
    const on = ((s.b1 >>> HIT_BIT) & 1) === 1;
    if (this.open) { if (on) { this.open.frames++; this.hitAt = s.frame; } else { this.open.hit.flipped = this.open.frames >= FLIPPED; this.open = null; } return; }
    if (!on) return;
    const c = this.book.cars[Math.round((s.frame - this.book.from) / STEP)]; let best = -1, d = 1600;
    if (c) this.book.kinds.forEach((_, i) => { const e = Math.hypot(c[3 * i] - s.pos[0], c[3 * i + 2] - s.pos[2]); if (e < d) { d = e; best = i; } });
    if (best < 0) return;
    const at = this.path ? this.locate(s) : -1, hit: Hit = { frame: s.frame, lap: s.lap, kind: this.book.kinds[best], flipped: false, pace: at < 0 ? null : s.frame - this.path!.frame[at], warned: s.frame - (this.warned.get(best) ?? -999) < 240 };
    this.hits.push(hit); this.open = { hit, frames: 1 }; this.hitAt = s.frame;
  }

  /** Lines for the end-of-race summary */
  report(): { good: string[]; work: string[] } {
    if (!this.hits.length) return { good: this.warnings ? ["No traffic hit you."] : [], work: [] };
    const h = this.hits.find(x => x.flipped) ?? this.hits[0], t = (h.frame - GO) / FPS, clock = `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`, off = h.pace === null ? null : h.pace / FPS;
    const pace = off === null || Math.abs(off) > 5 ? "" : Math.abs(off) < 0.1 ? " You were on the ghost's pace, so it was the line." : ` You were ${Math.abs(off).toFixed(1)}s ${off < 0 ? "ahead of" : "behind"} the ghost there.`;
    return { good: [], work: [`Traffic hit you ${this.hits.length === 1 ? "once" : `${this.hits.length} times`}. ${h.flipped ? "Worst" : "First"}: a ${h.kind} ${h.flipped ? "flipped" : "flattened"} you at ${clock} on lap ${h.lap}.${pace}`] };
  }
}

/** Every STEP frames of traffic, from one race's frames. Gaps are filled in between the frames around them */
export function thin(rows: { frame: number; cars: number[] }[]): { from: number; cars: number[][] } {
  const from = Math.ceil(rows[0].frame / STEP) * STEP, cars: number[][] = []; let i = 0;
  for (let f = from; f <= rows[rows.length - 1].frame; f += STEP) {
    while (i < rows.length - 1 && rows[i + 1].frame <= f) i++;
    const a = rows[i], b = rows[Math.min(i + 1, rows.length - 1)], w = a.frame === f || a === b ? 0 : (f - a.frame) / (b.frame - a.frame);
    cars.push(a.cars.map((v, k) => Math.round(v + w * (b.cars[k] - v))));
  }
  return { from, cars };
}
export const lineOf = (id: string, speedClass: string, s: Sample[]): Line => ({ id, speedClass, points: s.filter((x, i) => x.lap >= 1 && x.lap <= 3 && i % LINE_STEP === 0).map(x => [x.frame, ...x.pos.map(Math.round), x.lap] as [number, number, number, number, number]) });
