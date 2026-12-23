import fs from "node:fs"; import zlib from "node:zlib";
import { Detector, type GameEvent } from "../src/detect.js"; import type { Sample } from "../src/types.js";
const load = (name: string) => JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL(`../fixtures/${name}.json.gz`, import.meta.url))).toString());
export function compact(name: string): Sample[] {
  return load(name).rows.map((r: number[]) => ({ frame: r[0], x: r[1], y: r[2], b0: r[3], b1: r[4], air: r[5], dir: r[6], state: r[7], charge: r[8], boost: r[9], speed: r[10], pos: [r[11], r[12], r[13]], checkpoint: r[14], lapCompletion: r[15], lap: r[16], maxKeyCheckpoint: r[17], course: r[18], vehicle: r[19] }));
}
export function raw(name: string): Sample[] {
  return load(name).map((r: { frame: number; veh: number; s: string; m: string }) => { const s = Buffer.from(r.s, "hex"), m = Buffer.from(r.m, "hex");
    return { frame: r.frame, x: Math.round(s.readFloatBE(0x88) * 7), y: Math.round(s.readFloatBE(0x8c) * 7), b0: s.readUInt32BE(4), b1: s.readUInt32BE(8), air: s.readUInt32BE(0x1c), dir: m.readInt32BE(0xcc), state: m.readInt16BE(0xfc), charge: m.readInt16BE(0xfe), boost: m.readInt16BE(0x102), speed: m.readFloatBE(0x20), pos: [0, 0, 0], checkpoint: -1, lapCompletion: -1, lap: -1, maxKeyCheckpoint: -1, course: -1, vehicle: r.veh }; });
}
export function events(samples: Sample[]): GameEvent[] { const d = new Detector(); return [...samples.flatMap(s => d.push(s)), ...d.flush()]; }
export const only = <T extends GameEvent["type"]>(e: GameEvent[], type: T) => e.filter((x): x is Extract<GameEvent, { type: T }> => x.type === type);
import { Coach, type Cue } from "../src/coach.js"; import type { Plan } from "../src/plan.js"; import type { Reference } from "../src/corners.js";
export function coached(samples: Sample[], plan: Plan, ref: Reference | null): { frame: number; cue: Cue }[] {
  const d = new Detector(), c = new Coach(plan, ref), out: { frame: number; cue: Cue }[] = [];
  for (const s of samples) { const cue = c.frame(s, d.push(s), d.current); if (cue) out.push({ frame: s.frame, cue }); }
  return out;
}
