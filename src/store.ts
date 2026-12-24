/** Saved runs, references and track plans, under $XDG_DATA_HOME/mkw-drift-coach, or %LOCALAPPDATA%\mkw-drift-coach on Windows */
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import zlib from "node:zlib";
import * as z from "zod/v4";
import type { Reference } from "./corners.js"; import { DEFAULT_PLAN, PlanSchema, type Plan } from "./plan.js"; import type { TrafficBook } from "./traffic.js"; import type { MushroomSpot } from "./mushroom.js"; import type { Sample } from "./types.js";

const HOME_DATA = process.env.XDG_DATA_HOME ?? (process.platform === "win32" ? process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData/Local") : path.join(os.homedir(), ".local/share"));
export const DATA_DIR = process.env.MKW_COACH_DATA ?? path.join(HOME_DATA, "mkw-drift-coach");
type Point = [number, number, number];
export interface TrackPlan { track: string; course: number; start: Point; plan: Plan }
export interface Place { course: number; start: Point }
const PlansSchema = z.object({ default: PlanSchema, tracks: z.array(z.object({ track: z.string(), course: z.number(), start: z.tuple([z.number(), z.number(), z.number()]), plan: PlanSchema })) });
const RUN_ID = /^\d{8}-\d{6}$/;
/** Custom tracks reuse course numbers, so the start position has to match too. 3000 units covers the whole starting grid */
export const samePlace = (a: Place, b: Place): boolean => a.course === b.course && Math.hypot(...a.start.map((v, i) => v - b.start[i])) < 3000;

export class Store {
  constructor(readonly dir = DATA_DIR) { for (const d of ["runs", "references"]) fs.mkdirSync(path.join(dir, d), { recursive: true }); }
  private get plansFile() { return path.join(this.dir, "plans.json"); }
  private write(file: string, data: string | Buffer) { fs.writeFileSync(`${file}.tmp`, data); fs.renameSync(`${file}.tmp`, file); }

  plans(): { default: Plan; tracks: TrackPlan[] } {
    if (!fs.existsSync(this.plansFile)) return { default: DEFAULT_PLAN, tracks: [] };
    const raw = JSON.parse(fs.readFileSync(this.plansFile, "utf8"));
    for (const p of [raw.default, ...(raw.tracks ?? []).map((t: { plan: object }) => t.plan)]) if (p) { p.dodge ??= true; p.traffic ??= true; p.ramps ??= true; }   // saved before these existed
    return PlansSchema.parse(raw);
  }
  savePlans(p: { default: Plan; tracks: TrackPlan[] }): void { this.write(this.plansFile, JSON.stringify(p, null, 2)); }
  planFor(place: Place): { plan: Plan; track: string | null } {
    const p = this.plans(), t = p.tracks.find(t => samePlace(t, place));
    return { plan: t?.plan ?? p.default, track: t?.track ?? null };
  }

  saveRun(samples: Sample[]): string {
    const id = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
    this.write(path.join(this.dir, "runs", `${id}.json.gz`), zlib.gzipSync(JSON.stringify(samples)));
    return id;
  }
  /** What happened with each shock and blue shell, kept to work out dodge timing */
  saveDodges(id: string, results: object[]): void { fs.mkdirSync(path.join(this.dir, "dodges"), { recursive: true }); this.write(path.join(this.dir, "dodges", `${id}.json`), JSON.stringify(results, null, 1)); }
  private get trafficDir() { return path.join(this.dir, "traffic"); }
  /** Traffic learned on this track, or null */
  traffic(place: Place): TrafficBook | null {
    if (!fs.existsSync(this.trafficDir)) return null;
    for (const f of fs.readdirSync(this.trafficDir)) if (f.startsWith(`${place.course}_`) && f.endsWith(".json.gz")) { const b = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(this.trafficDir, f))).toString()) as TrafficBook; if (samePlace(b, place)) return b; }
    return null;
  }
  saveTraffic(b: TrafficBook): void { fs.mkdirSync(this.trafficDir, { recursive: true }); this.write(path.join(this.trafficDir, `${[b.course, ...b.start.map(v => Math.round(v / 1000))].join("_")}.json.gz`), zlib.gzipSync(JSON.stringify(b))); }
  private get spotsFile() { return path.join(this.dir, "mushrooms.json"); }
  private spots(): MushroomSpot[] { return fs.existsSync(this.spotsFile) ? JSON.parse(fs.readFileSync(this.spotsFile, "utf8")) as MushroomSpot[] : []; }
  /** The mushroom spot the player chose on this track, or null */
  mushroom(place: Place): MushroomSpot | null { return this.spots().find(m => samePlace(m, place)) ?? null; }
  saveMushroom(m: MushroomSpot): void { this.write(this.spotsFile, JSON.stringify([...this.spots().filter(x => !samePlace(x, m)), m])); }
  runIds(): string[] { return fs.readdirSync(path.join(this.dir, "runs")).filter(f => f.endsWith(".json.gz")).map(f => f.slice(0, -8)).sort().reverse(); }
  run(id: string): Sample[] {
    const file = path.join(this.dir, "runs", `${id}.json.gz`);
    if (!RUN_ID.test(id) || !fs.existsSync(file)) throw new Error(`No run called "${id}". mkw_list_runs shows the ones you have.`);
    return JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString()) as Sample[];
  }
  references(): Reference[] { return fs.readdirSync(path.join(this.dir, "references")).filter(f => f.endsWith(".json")).map(f => JSON.parse(fs.readFileSync(path.join(this.dir, "references", f), "utf8")) as Reference); }
  /** One chosen reference per track, vehicle and speed class: a new one replaces the old. Studied ghosts each keep their own */
  saveReference(r: Reference): void {
    const file = [r.course, ...r.start.map(v => Math.round(v / 1000)), r.vehicle, r.speedClass, ...(r.ghost ? [`ghost-${r.ghost.id}`] : [])].join("_");
    this.write(path.join(this.dir, "references", `${file}.json`), JSON.stringify(r, null, 2));
  }
}
