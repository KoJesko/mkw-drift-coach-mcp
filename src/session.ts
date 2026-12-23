/** The live loop: read a frame, detect, coach, play. Runs inside the server so cues never wait for the model. */
import { Coach, type Cue } from "./coach.js"; import { bestReference, type Reference } from "./corners.js"; import { Detector } from "./detect.js"; import { isOver150, speedClass, summarize } from "./review.js"; import type { Summary } from "./advice.js"; import { RECOGNIZE_AT, recognize, study } from "./study.js"; import type { Plan } from "./plan.js"; import { DodgeCoach } from "./dodge.js"; import { clearFlight, lineOf, STEP, thin, TrafficCoach, type TrafficBook } from "./traffic.js";
import { RampCoach } from "./ramp.js"; import { MushroomCoach } from "./mushroom.js"; import type { Sounds } from "./sounds.js"; import { samePlace, type Place, type Store } from "./store.js"; import type { Field, GameReader, Sample, Traffic } from "./types.js";

const MIN_RUN = 600;           // 10 seconds; shorter ones aren't worth keeping
const TRAFFIC_END = 21840;     // 6 minutes: no longer run can save a ghost
const SAME_TRAFFIC = 200, OUT_OF_STEP = 3, MAX_LINES = 8, TALK_GAP = 45;

export class Session {
  running = false; lastRun: string | null = null; place: Place | null = null; track: string | null = null; reference: Reference | null = null;
  cues: Partial<Record<Cue, number>> = {}; error: string | null = null; summary: Summary | null = null; plan: Plan | null = null;
  /** The ghost in this race: null = none, and whether it was studied before */
  ghost: { known: boolean } | null = null;
  /** Called with the summary when a run ends */
  onSummary: (s: Summary, track: string | null) => void = () => {};
  /** "learning", "ready", "no line" (no ghost studied in this speed class) or "out of step" (does not match what was learned). null = no traffic here */
  traffic: "learning" | "ready" | "no line" | "out of step" | null = null;
  private book: TrafficBook | null = null; private driver: TrafficCoach | null = null; private driverLine = ""; private trafficRows: { frame: number; cars: number[] }[] = []; private kinds: Traffic["kinds"] = []; private strikes = 0; private trafficCue = -999;
  private dodge = new DodgeCoach(); private ramp: RampCoach | null = null; private mushroom: MushroomCoach | null = null; private raced: Reference | null = null; private looked = false; private ghostSamples: Sample[] = [];
  private samples: Sample[] = []; private detector = new Detector(); private coach: Coach | null = null; private timer: NodeJS.Timeout | null = null; private leftAt = 0; private fast = false;
  constructor(private readonly reader: GameReader, private readonly store: Store, private readonly sounds: Sounds) {}

  start(): void { if (!this.running) { this.running = true; this.error = null; this.tick(); } }
  stop(): void { this.running = false; if (this.timer) clearTimeout(this.timer); this.finish(); this.reader.close(); }
  status() { return this.reader.status(); }
  /** Pick up plan or reference changes mid-race */
  reload(): void { if (this.place && this.samples.length) this.prepare(this.samples[0]); }

  private tick = (): void => {
    if (!this.running) return;
    try {
      const s = this.reader.read();
      if (s) this.feed(s, this.reader.ghost?.() ?? null, this.plan?.dodge === false ? null : this.reader.field?.() ?? null, this.plan?.traffic === false ? null : this.reader.traffic?.() ?? null);
      if (this.reader.status() === "race") this.leftAt = 0;
      else if (this.samples.length) { this.leftAt ||= Date.now(); if (Date.now() - this.leftAt > 1500) this.finish(); }
    } catch (e) { this.error = e instanceof Error ? e.message : String(e); }
    this.timer = setTimeout(this.tick, this.reader.status() === "race" ? 4 : 250);
  };

  private prepare(s: Sample): void {
    this.place = { course: s.course, start: s.pos };
    const found = this.store.planFor(this.place), track = found.track; let { plan } = found; this.track = track;
    const matches = this.store.references().filter(r => samePlace(r, this.place as Place) && (r.speedClass === "200cc") === this.fast);
    this.reference = bestReference(matches, s.vehicle, this.raced);
    if (!track && this.reference?.skills) plan = { ...plan, skills: this.reference.skills };   // no plan of its own: practice what the ghost does
    this.plan = plan;
    this.coach = new Coach(plan, this.reference);
    const jumps = this.ramp?.jumps ?? []; this.ramp = new RampCoach(plan.ramps ? this.reference?.ramps ?? [] : [], (...a) => !this.book || this.traffic === "out of step" || clearFlight(this.book, ...a)); this.ramp.jumps.push(...jumps);
    this.prepareTraffic();
  }
  /** Follow the raced ghost's line if it is known, else the longest one in this speed class */
  private prepareTraffic(): void {
    if (!this.book) { this.driver = null; this.driverLine = ""; return; }
    const cls = this.fast ? "200cc" : "150cc or lower", all = this.book.lines, line = all.find(l => l.id === this.raced?.ghost?.id) ?? all.filter(l => l.speedClass === cls).sort((a, b) => b.points.length - a.points.length)[0] ?? null, id = line?.id ?? "";
    if (this.driver && id === this.driverLine) return;
    const old = this.driver; this.driver = new TrafficCoach(this.book, line); this.driverLine = id;
    if (old) { this.driver.hits.push(...old.hits); this.driver.warnings = old.warnings; }
  }
  private watchTraffic(s: Sample, t: Traffic, quiet: boolean): Cue | null {
    if (this.traffic === null) { this.kinds = t.kinds; this.book = this.store.traffic(this.place as Place); this.prepareTraffic(); }   // the first frame with cars, not always the first of the race
    if (s.frame <= TRAFFIC_END) this.trafficRows.push({ frame: s.frame, cars: t.cars });
    const b = this.book; if (!b || !this.driver) { this.traffic = "learning"; return null; }
    if (this.traffic === "out of step") return null;
    if (s.frame % 30 === 0) {
      const c = b.cars[Math.round((s.frame - b.from) / STEP)];
      if (c) { const off = b.kinds.map((_, i) => Math.hypot(c[3 * i] - t.cars[3 * i], c[3 * i + 2] - t.cars[3 * i + 2])).sort((x, y) => x - y)[b.kinds.length >> 1]; this.strikes = b.kinds.join() === t.kinds.join() && off < SAME_TRAFFIC ? 0 : this.strikes + 1; }
      if (this.strikes >= OUT_OF_STEP) { this.traffic = "out of step"; return null; }
    }
    this.traffic = this.driver.ready ? "ready" : "no line";
    const cue = this.driver.frame(s, quiet); if (cue) this.trafficCue = s.frame;
    return cue;
  }
  /** Keep the longest look at the traffic, and the line of every ghost raced here */
  private learnTraffic(first: Sample, rows: { frame: number; cars: number[] }[], kinds: Traffic["kinds"], ghost: Sample[], id: string | null, outOfStep: boolean): string | null {
    if (rows.length < MIN_RUN || outOfStep) return null;
    const old = this.store.traffic({ course: first.course, start: first.pos }), end = old ? old.from + (old.cars.length - 1) * STEP : 0, longer = rows[rows.length - 1].frame > end + STEP;
    const book: TrafficBook = old ? { ...old, ...(longer && rows[0].frame <= old.from + 60 ? thin(rows) : {}) } : { course: first.course, start: first.pos, kinds, lines: [], ...thin(rows) };
    let line = false;
    if (id && ghost.some(x => x.lap >= 2)) { const l = lineOf(id, speedClass(ghost), ghost), had = book.lines.find(x => x.id === id); if (!had || l.points.length > had.points.length + 10) { book.lines = [...book.lines.filter(x => x.id !== id), l].slice(-MAX_LINES); line = true; } }
    if (!longer && !line) return null;
    this.store.saveTraffic(book); return `Learned the traffic here: ${kinds.length} vehicles${line ? ", and this ghost's gaps" : ""}.`;
  }
  /** One new frame of the player, and of the ghost if there is one */
  feed(s: Sample, ghost: Sample | null = null, field: Field | null = null, traffic: Traffic | null = null): void {
    const last = this.samples.at(-1);
    if (last && s.frame < last.frame) this.finish();
    if (!this.samples.length) { this.detector = new Detector(); this.cues = {}; this.dodge = new DodgeCoach(); this.ramp = null; this.mushroom = new MushroomCoach(this.store.mushroom({ course: s.course, start: s.pos })); this.raced = null; this.looked = false; this.ghost = null; this.ghostSamples = []; this.trafficRows = []; this.traffic = null; this.strikes = 0; this.trafficCue = -999; this.driver = null; this.driverLine = ""; this.book = null; this.prepare(s); }
    this.samples.push(s);
    if (s.replay) { this.ghostSamples.push(s); return; }   // nobody to coach, but worth studying
    if (ghost) {
      this.ghostSamples.push(ghost); this.ghost ??= { known: false };
      if (!this.looked && ghost.frame >= RECOGNIZE_AT) {
        this.looked = true; this.raced = recognize(this.store.references(), this.ghostSamples);
        if (this.raced) { this.ghost.known = true; this.prepare(this.samples[0]); }
      }
    }
    if (!this.fast && isOver150(s)) { this.fast = true; this.prepare(this.samples[0]); }
    const events = this.detector.push(s), ramp = this.ramp?.frame(s) ?? null, busy = this.ramp?.busy ?? false, count = this.mushroom?.frame(s) ?? null, usual = this.coach?.frame(s, events, this.detector.current), car = traffic && this.plan?.traffic ? this.watchTraffic(s, traffic, busy) : null;
    const cue = ramp ?? car ?? (field ? null : count) ?? (field && this.plan?.dodge ? this.dodge.frame(s, field) : null) ?? (busy || this.mushroom?.busy || s.frame - this.trafficCue < TALK_GAP ? null : usual);   // nothing talks over a car
    if (cue && this.coach) { this.cues[cue] = (this.cues[cue] ?? 0) + 1; this.sounds.play(cue, this.coach.plan.volume); }
  }
  private finish(): void {
    if (this.samples.length >= MIN_RUN) {
      const id = this.lastRun = this.store.saveRun(this.samples), track = this.track, replay = this.samples[0].replay, used = this.reference, ghost = this.ghostSamples, dodge = this.dodge, driver = this.driver, ramp = this.ramp, mushroom = this.mushroom, rows = this.trafficRows, kinds = this.kinds, first = this.samples[0], known = this.raced, outOfStep = this.traffic === "out of step";
      setImmediate(() => { try {
        const studied = study(this.store, ghost), ref = used ?? (studied && !replay ? bestReference([studied.reference], this.store.run(id)[0].vehicle) : null);
        if (replay && !studied) return;
        const sum: Summary = replay ? { headline: "Ghost replay watched.", went_well: [], work_on: [] } : summarize(this.store, id, ref);
        const learned = this.learnTraffic(first, rows, kinds, ghost, studied?.reference.ghost?.id ?? known?.ghost?.id ?? null, outOfStep), cars = driver?.report() ?? { good: [], work: [] };
        const d = dodge.report(); const jumps = ramp?.report() ?? { good: [], work: [] }; d.good.push(...cars.good, ...jumps.good); const shrooms = mushroom?.report() ?? { good: [], work: [] }; d.good.push(...shrooms.good); d.work.unshift(...cars.work, ...shrooms.work, ...jumps.work); sum.went_well = [...d.good, ...sum.went_well].slice(0, 4); sum.work_on = [...d.work, ...sum.work_on].slice(0, 3);
        if (dodge.results.length) this.store.saveDodges(id, dodge.results);
        if (studied || learned) sum.studied = [studied?.text, learned].filter(Boolean).join(" ");
        this.summary = sum; this.onSummary(sum, track);
      } catch (e) { this.error = String(e); } });
    }
    if (this.samples.length) this.fast = speedClass(this.samples) === "200cc"; // the best guess for the next run
    this.samples = []; this.leftAt = 0;
  }
}
