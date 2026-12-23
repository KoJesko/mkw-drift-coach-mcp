/** Lines up the approach to a cut with the laps of a reference that made it. */
import { BIT0, bit, type Sample } from "./types.js"; import type { Cut } from "./detect.js";

/** One approach that worked, one point per frame, ending at takeoff: x, z, heading in degrees */
export interface Approach { from: number; points: [number, number, number][]; mushroomAt: number | null; speed: number; /** stick side it reversed to right after takeoff: 1 right, -1 left */ flip?: 1 | -1 }
const FRAMES = 75, AHEAD = 20, NEAR = 2500, OK = 500, MIN_AIR = 25, FLIP_WITHIN = 20;
export const MUSHROOM_BIT = 26;
const rad = Math.PI / 180;

export function headingAt(s: Sample[], i: number): number {
  const a = s[Math.max(0, i - 3)], b = s[i];
  return Math.atan2(b.pos[0] - a.pos[0], b.pos[2] - a.pos[2]) / rad;
}
export function learnApproaches(s: Sample[], cuts: Cut[]): Approach[] {
  const out: Approach[] = [];
  for (const c of cuts) {
    if (c.result !== "counts") continue;
    let i = s.findIndex(x => x.frame === c.frame && x.checkpoint === c.to || x.frame === c.frame);
    let t = i; while (t > 0 && s[t].air > 0) t--;
    if (i < 0 || s[i].air < MIN_AIR && i - t < MIN_AIR || t < FRAMES + 3) continue;
    const part = s.slice(t - FRAMES, t + 1), m = part.findIndex((x, j) => j > 0 && bit(x.b0, MUSHROOM_BIT) && !bit(part[j - 1].b0, MUSHROOM_BIT));
    const side = Math.sign(s[t].x), flipped = side !== 0 && s.slice(t + 1, t + 1 + FLIP_WITHIN).some(x => x.x * side <= -5);
    out.push({ from: c.from, ...(flipped ? { flip: side > 0 ? -1 as const : 1 as const } : {}), points: part.map((x, j) => [x.pos[0], x.pos[2], +headingAt(s, t - FRAMES + j).toFixed(1)]), mushroomAt: m < 0 ? null : m, speed: Math.round(s[t].speed) });
  }
  return out;
}

export interface Aim { from: number; /** units to the right of the line, 20 frames from now; negative = left */ off: number; /** frames of the approach left */ left: number; /** frames until the reference used its mushroom; negative = past it */ toMushroom: number | null; flip?: 1 | -1 }
/** Where the player is compared with the nearest approach that worked. null when not on one */
export function aim(approaches: Approach[], pos: Sample["pos"], heading: number, speed: number): Aim | null {
  let best: Aim | null = null;
  for (const a of approaches) {
    let k = -1, d = NEAR;
    a.points.forEach(([x, z], j) => { const q = Math.hypot(pos[0] - x, pos[2] - z); if (q < d) { d = q; k = j; } });
    if (k <= 0 || k >= a.points.length - 1) continue;
    const [x, z, h] = a.points[k], turn = ((heading - h + 540) % 360) - 180;
    if (Math.abs(turn) > 70) continue;
    // Forward is (sin h, cos h) and right is (-cos h, sin h): turning right makes the heading smaller
    const side = -(pos[0] - x) * Math.cos(h * rad) + (pos[2] - z) * Math.sin(h * rad);
    const off = side - Math.sin(turn * rad) * speed * AHEAD;
    const left = a.points.length - 1 - k, m = a.mushroomAt;
    if (!best || Math.abs(off) < Math.abs(best.off)) best = { from: a.from, flip: a.flip, off: Math.round(off), left, toMushroom: m === null ? null : m - k };
  }
  return best;
}
export const offLine = (a: Aim): "left" | "right" | null => a.off > OK ? "left" : a.off < -OK ? "right" : null;

/** Looks back at every approach in a run: how far off the line was at the start of the final turn */
export function attempts(s: Sample[], approaches: Approach[]): { frame: number; off: number; made_jump: boolean }[] {
  const out: { frame: number; off: number; made_jump: boolean }[] = [];
  for (let i = 3; i < s.length; i++) {
    const a = aim(approaches, s[i].pos, headingAt(s, i), s[i].speed);
    if (!a || a.left > 30) continue;
    const next = s.slice(i, i + 240);
    if (next.some(x => bit(x.b0, MUSHROOM_BIT))) out.push({ frame: s[i].frame, off: a.off, made_jump: next.some(x => x.checkpoint - s[i].checkpoint >= 4) && !next.some(x => bit(x.b0, BIT0.outOfBounds)) });
    i += 240;
  }
  return out;
}
