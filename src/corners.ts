/** Learns from a run how much stick each part of a track needs, and how long each trick jump should last. */
import { BIT0, bit, type Sample } from "./types.js";
import type { Cut, Jump } from "./detect.js"; import type { Skill } from "./plan.js"; import { learnApproaches, type Approach } from "./line.js"; import { learnRamps, type Ramp } from "./ramp.js";

/** Share of the full drift turn at a stick step, from the game's drift turning formula: 7 -> 1, 3 -> 0.77, -7 -> 0.2 */
export const turnShare = (step: number): number => 0.8 * ((step + 7) / 14) + 0.2;
export const stepForShare = (share: number): number => Math.max(-7, Math.min(7, ((share - 0.2) / 0.8) * 14 - 7));

export const SECTIONS = 50;
const AGREE = 1.5;   // stick steps
export const sectionOf = (lapCompletion: number): number => Math.floor((((lapCompletion % 1) + 1) % 1) * SECTIONS);

export interface Reference {
  name: string; course: number; vehicle: number; speedClass: string; start: [number, number, number];
  /** stick step each section needs; missing = not enough drifting there to tell */
  need: Record<number, number>;
  jumps: { checkpoint: number; air: number }[];
  /** lines into cuts; missing in references saved by older versions */
  approaches?: Approach[];
  /** trick ramps; missing in references saved by older versions */
  ramps?: Ramp[];
  /** percent of drifts it ended before the mini-turbo was ready: on some tracks that is just steering */
  early?: number;
  /** set when it was learned from a ghost by itself: how to recognize that ghost, and what it does well */
  ghost?: { id: string; frames: number; points: [number, number, number][] };
  skills?: Skill[];
}
/**
 * Inside-drift bikes that turn alike, so they can borrow each other's corners. Ids are the game's own vehicle numbers.
 * Kept apart on purpose: for the same corner a Spear needs about 1.6x the drift turn of a Mach Bike (drift tightness 0.0108 vs 0.0164, and it is faster).
 * Within a group the biggest gap is about 1.16x.
 */
const ALIKE = [
  [21, 22, 23],   // Bullet Bike, Mach Bike, Flame Runner
  [31, 32]        // Sneakster, Spear
];
const BORROWED_SLACK = 1;   // stick steps

/** Best target for a vehicle: its own, or a similar bike's corners with extra slack. Jump times never carry over */
export function pickReference(refs: Reference[], vehicle: number): Reference | null {
  const own = refs.find(r => r.vehicle === vehicle);
  if (own) return own;
  const alike = ALIKE.find(g => g.includes(vehicle)), near = alike && refs.find(r => alike.includes(r.vehicle));
  if (!near) return null;
  const need = Object.fromEntries(Object.entries(near.need).map(([k, v]) => [k, Math.min(7, v + BORROWED_SLACK)]));
  return { ...near, name: `${near.name} (different bike)`, need, jumps: [] };
}
/** The ghost being raced comes first, then a target the player chose, then any other studied ghost */
export function bestReference(refs: Reference[], vehicle: number, raced: Reference | null = null): Reference | null {
  return (raced && pickReference([raced], vehicle)) ?? pickReference(refs.filter(r => !r.ghost), vehicle) ?? pickReference(refs, vehicle);
}
const median = (v: number[]): number => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];

/** Degrees per frame the path turns into the drift, per frame index */
function turnRates(s: Sample[]): Map<number, number> {
  const out = new Map<number, number>();
  const heading = (a: Sample, b: Sample) => Math.atan2(b.pos[0] - a.pos[0], b.pos[2] - a.pos[2]);
  for (let i = 3; i < s.length - 1; i++) {
    const w = s.slice(i - 3, i + 2);
    if (!w.every((v, j) => v.state > 0 && v.air === 0 && v.dir === s[i].dir && !bit(v.b0, BIT0.outOfBounds) && (j === 0 || v.frame === w[j - 1].frame + 1))) continue;
    let d = ((heading(s[i - 1], s[i + 1]) - heading(s[i - 3], s[i - 1])) * 90) / Math.PI;
    if (d > 90) d -= 180; else if (d < -90) d += 180;
    out.set(i, d * s[i].dir);
  }
  return out;
}

export function learn(name: string, samples: Sample[], jumps: Jump[], speedClass: string, cuts: Cut[] = []): Reference {
  const rates = turnRates(samples);
  // What full stick does for this vehicle: frames after 8+ frames held at 6-7
  const full: number[] = [];
  for (const [i, rate] of rates) {
    const held = samples.slice(Math.max(0, i - 8), i + 1).map(v => -v.x * v.dir);
    if (held.length === 9 && Math.min(...held) >= 6) full.push(rate / turnShare(held[8]));
  }
  const need: Record<number, number> = {};
  if (full.length >= 60) {
    const fullRate = median(full), bySection = new Map<number, Map<number, number[]>>();
    for (const [i, rate] of rates) {
      const key = sectionOf(samples[i].lapCompletion);
      const laps = bySection.get(key) ?? new Map<number, number[]>();
      laps.set(samples[i].lap, [...(laps.get(samples[i].lap) ?? []), rate]);
      bySection.set(key, laps);
    }
    for (const [key, laps] of bySection) {
      const steps = [...laps.values()].filter(v => v.length >= 15).map(v => stepForShare(v.reduce((x, y) => x + y, 0) / v.length / fullRate));
      // Two laps have to agree, or this corner stays unknown. Keep the harder one so the coach errs on staying quiet
      if (steps.length >= 2 && Math.max(...steps) - Math.min(...steps) <= AGREE) need[key] = +Math.max(...steps).toFixed(1);
    }
  }
  const first = samples[0];
  return { name, course: first.course, vehicle: first.vehicle, speedClass, start: first.pos, need, jumps: jumps.filter(j => j.trick).map(j => ({ checkpoint: j.checkpoint, air: j.air })), approaches: learnApproaches(samples, cuts), ramps: learnRamps(samples) };
}

/** Air time to aim for: the usual one at this jump, so one bad jump in the reference doesn't count */
export function targetAir(ref: Reference, checkpoint: number): number | null {
  const v = ref.jumps.filter(j => Math.abs(j.checkpoint - checkpoint) <= 1).map(j => j.air);
  return v.length ? median(v) : null;
}
