import assert from "node:assert/strict"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { test } from "node:test"; import zlib from "node:zlib";
import { compact } from "./fixtures.js"; import { Session } from "../src/session.js"; import type { Sounds } from "../src/sounds.js"; import { Store } from "../src/store.js"; import type { GameReader, Sample } from "../src/types.js";
const all = compact("grumble-volcano-ghost"), ghost = all.slice(all.findIndex(s => s.frame === 240)), bc3 = compact("gba-bc3-ghost");
const load = (f: string): Sample[] => JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL(`../fixtures/grumble-volcano-${f}.samples.json.gz`, import.meta.url))).toString());
const mine = load("cut-miss"), made = load("cut-made"), byFrame = new Map(ghost.map(s => [s.frame, s]));
const reader: GameReader = { read: () => null, status: () => "menu", close: () => {} };
const setup = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mkw-study-")), store = new Store(dir), played: string[] = [], session = new Session(reader, store, { play: (c: string) => played.push(c) } as unknown as Sounds); return { dir, store, session, played }; };
const drive = async (session: Session, run: Sample[], against: Map<number, Sample> | null) => { for (const s of run) session.feed(s, against?.get(s.frame) ?? null); };
const done = async (session: Session) => { session.stop(); await new Promise(r => setImmediate(() => setImmediate(r))); assert.equal(session.error, null); };

test("race a ghost once: it is studied, recognized next time, and coached toward", async () => {
  const { dir, store, session, played } = setup();
  await drive(session, mine, byFrame); assert.equal(session.ghost?.known, false); await done(session);
  const refs = store.references(); assert.equal(refs.length, 1); console.log(session.summary?.studied);
  assert.equal(refs[0].approaches?.length, 3); assert.ok(Object.keys(refs[0].need).length > 3); assert.ok(refs[0].skills?.includes("line") && refs[0].skills.includes("soft"));
  played.length = 0; await drive(session, made, byFrame); assert.equal(session.ghost?.known, true); assert.deepEqual(session.plan?.skills, refs[0].skills);
  assert.ok(["3", "2", "1", "now", "flip", "abort"].every(c => played.includes(c)), played.join(" "));
  const frames = refs[0].ghost?.frames; await done(session); assert.equal(store.references().length, 1); assert.equal(store.references()[0].ghost?.frames, frames);   // a shorter look never replaces a fuller one
  fs.rmSync(dir, { recursive: true });
});
test("a different ghost on the same track is not mistaken for it, and less than a lap teaches nothing", async () => {
  const { dir, store, session } = setup();
  await drive(session, mine, byFrame); await done(session);
  await drive(session, made, new Map(mine.map(s => [s.frame, s]))); assert.equal(session.ghost?.known, false); await done(session); console.log("after a slower ghost:", store.references().map(r => `${r.ghost?.id} ${r.skills?.join("+")}`));
  const b = setup(); await drive(b.session, load("cut-made-wide"), byFrame); await done(b.session); assert.equal(b.store.references().length, 0);
  fs.rmSync(dir, { recursive: true }); fs.rmSync(b.dir, { recursive: true });
});
test("a replay is studied but never coached", async () => {
  const { dir, store, session, played } = setup();
  await drive(session, bc3.map(s => ({ ...s, replay: true as const })), null); await done(session); console.log(session.summary?.studied);
  assert.equal(played.length, 0); assert.equal(store.references().length, 1); assert.equal(session.summary?.went_well.length, 0);
  fs.rmSync(dir, { recursive: true });
});
test("a replay at double speed is still studied, and is the same ghost at normal speed", async () => {
  const { dir, store, session } = setup();
  await drive(session, ghost.filter(s => s.frame % 2 === 1).map(s => ({ ...s, replay: true as const })), null); await done(session); assert.equal(store.references().length, 1);
  await drive(session, mine, byFrame); assert.equal(session.ghost?.known, true); await done(session); assert.equal(store.references().length, 1); assert.equal(store.references()[0].approaches?.length, 3);
  fs.rmSync(dir, { recursive: true });
});
