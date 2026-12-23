import assert from "node:assert/strict"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { test } from "node:test"; import zlib from "node:zlib";
import { Session } from "../src/session.js"; import type { Sounds } from "../src/sounds.js"; import { Store } from "../src/store.js"; import { STEP, touches, TrafficCoach, type TrafficBook } from "../src/traffic.js"; import type { GameReader, Sample, Traffic } from "../src/types.js";
const book = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL("../fixtures/moonview-traffic.json.gz", import.meta.url))).toString()) as TrafficBook, [l150, l200] = book.lines;
const TRAFFIC = ["go-left", "go-right", "ease", "car"];
/** Someone driving exactly this line, this many frames late (negative = early) */
const driver = (line: typeof l150, late = 0): Sample[] => { const p = line.points, out: Sample[] = []; for (let i = 0; i < p.length - 1; i++) for (let f = p[i][0]; f < p[i + 1][0]; f++) { const w = (f - p[i][0]) / (p[i + 1][0] - p[i][0]), at = (k: 1 | 2 | 3) => p[i][k] + w * (p[i + 1][k] - p[i][k]); out.push({ frame: f + late, x: 0, y: 0, b0: 1 << 18, b1: 0, air: 0, dir: 0, state: 0, charge: 0, boost: 0, speed: 84, pos: [at(1), at(2), at(3)], checkpoint: 0, lapCompletion: p[i][4], lap: p[i][4], maxKeyCheckpoint: 0, course: book.course, vehicle: 23 }); } return out; };
const cues = (line: typeof l150, late = 0) => { const c = new TrafficCoach(book, line); return driver(line, late).map(s => c.frame(s)).filter(Boolean); };
const at = (f: number): Traffic | null => { const c = book.cars[Math.floor((f - book.from) / STEP)], d = book.cars[Math.floor((f - book.from) / STEP) + 1], w = ((f - book.from) % STEP) / STEP; return c && d ? { kinds: book.kinds, cars: c.map((v, i) => v + w * (d[i] - v)) } : null; };
const reader: GameReader = { read: () => null, status: () => "menu", close: () => {} };
const setup = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mkw-traffic-")), store = new Store(dir), played: string[] = [], session = new Session(reader, store, { play: (c: string) => played.push(c) } as unknown as Sounds); return { dir, store, session, played }; };
const done = async (session: Session) => { session.stop(); await new Promise(r => setImmediate(() => setImmediate(r))); assert.equal(session.error, null); };

test("quiet on the ghost's own pace, warns when early or late", () => {
  const n = [l150, l200].map(l => [-30, 0, 30].map(d => cues(l, d).length)); console.log("cues at 0.5s early, on pace, 0.5s late:", JSON.stringify(n));
  // The ghost's closest pass, at 35.4 s, is right on the limit: rounded positions may tip it over. Nothing else may
  const c = new TrafficCoach(book, l150), when = driver(l150).filter(s => c.frame(s)).map(s => (s.frame - 240) / 59.94); console.log("on pace, 150cc:", when.map(t => t.toFixed(1)).join(" "));
  assert.ok(when.every(t => t > 33.4 && t < 35.5)); assert.ok(n[1][1] <= 1); for (const [early, , late] of n) { assert.ok(early >= 4); assert.ok(late >= 3); }
});
test("hit sizes match the measured hits and clean passes", () => {
  const car = (along: number, side: number) => touches("car", side, 0, along, 0, 30), truck = (along: number, side: number) => touches("truck", side, 0, along, 0, 30);
  for (const [a, s] of [[342, -95], [358, -192], [455, -78], [-461, -106], [-176, -250], [-415, -45]]) assert.ok(car(a, s), `car hit ${a} ${s}`);
  for (const [a, s] of [[-445, -227], [-328, -254], [-211, -281], [417, 302]]) assert.ok(!car(a, s), `car clean ${a} ${s}`);
  for (const [a, s] of [[-754, -286], [533, 315], [-78, 337], [1107, 29]]) assert.ok(truck(a, s), `truck hit ${a} ${s}`);
  for (const [a, s] of [[-746, 420], [-592, -432], [-111, 469], [1055, 449]]) assert.ok(!truck(a, s), `truck clean ${a} ${s}`);
});
test("learns the traffic and the ghost's line in one race, then warns in the next", async () => {
  const { dir, store, session, played } = setup(), ghost = driver(l150), parked = { ...ghost[0], speed: 0 }, by = new Map(ghost.map(s => [s.frame, s]));
  for (const s of ghost) session.feed({ ...parked, frame: s.frame }, s, null, at(s.frame));
  assert.equal(session.traffic, "learning"); await done(session); console.log(session.summary?.studied);
  const b = store.traffic({ course: book.course, start: parked.pos }); assert.ok(b); assert.equal(b.kinds.length, 24); assert.equal(b.lines.length, 1); assert.equal(played.filter(c => TRAFFIC.includes(c)).length, 0);
  for (const s of driver(l150, -30)) session.feed(s, by.get(s.frame) ?? null, null, at(s.frame));
  assert.equal(session.traffic, "ready"); assert.ok(played.filter(c => TRAFFIC.includes(c)).length >= 4, played.join(" ")); await done(session);
  fs.rmSync(dir, { recursive: true });
});
test("quiet when the traffic does not match, when turned off, and when there is none", async () => {
  const { dir, store, session, played } = setup(); store.saveTraffic(book); const run = driver(l150, -30), heard = () => played.filter(c => TRAFFIC.includes(c)).length;
  for (const s of run) session.feed(s, null, null, at(s.frame + 300)); assert.equal(session.traffic, "out of step"); assert.equal(heard(), 0); await done(session); assert.equal(store.traffic(book)?.cars.length, book.cars.length);
  for (const s of run) session.feed(s); assert.equal(session.traffic, null); assert.equal(heard(), 0); await done(session);
  const p = store.plans(); p.default.traffic = false; store.savePlans(p); for (const s of run) session.feed(s, null, null, at(s.frame)); assert.equal(heard(), 0); await done(session);
  fs.rmSync(dir, { recursive: true });
});
test("a hit is counted, with how far off the ghost's pace it was", () => {
  const c = new TrafficCoach(book, l150), run = driver(l150, -30); let hit = 0;
  for (const s of run) { const t = at(s.frame); if (!hit && s.frame > 600 && t?.kinds.some((_, i) => Math.hypot(t.cars[3 * i] - s.pos[0], t.cars[3 * i + 2] - s.pos[2]) < 260)) hit = s.frame; c.frame(hit && s.frame < hit + 100 ? { ...s, b1: 1 } : s); }
  assert.ok(hit); assert.equal(c.hits.length, 1); assert.equal(c.hits[0].flipped, true); console.log(c.report().work[0]); assert.match(c.report().work[0], /0\.5s ahead of the ghost/);
});
