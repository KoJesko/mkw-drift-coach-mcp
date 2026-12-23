// Records every moving track object (cars, trucks...) next to the player's kart, one file per time trial. Read-only.
// npx tsx scripts/record-cars.ts [minutes]
import fs from "node:fs"; import zlib from "node:zlib";
import { findPid, GuestMemory, LinuxRecompReader } from "../src/reader/linuxRecomp.js"; import { Store } from "../src/store.js"; import type { Sample } from "../src/types.js";
const OBJECTS = 0x809c4330, dir = `${new Store().dir}/cars`; fs.mkdirSync(dir, { recursive: true });
const reader = new LinuxRecompReader(), end = Date.now() + Number(process.argv[2] ?? 60) * 60_000;
let mem: GuestMemory | null = null, objs: { ptr: number; id: number }[] = [], rows: { s: Sample; cars: number[][] }[] = [], left = 0;
function begin(): void {
  mem?.close(); mem = new GuestMemory(findPid()); const m = mem, head = m.read(m.u32(OBJECTS) + 0x20, 8), n = head?.readUInt16BE(0) ?? 0;   // 0x20: objects that update every frame
  const list = head && n && n < 1000 ? m.read(head.readUInt32BE(4), 4 * n) : null;
  objs = list ? Array.from({ length: n }, (_, i) => list.readUInt32BE(4 * i)).map(ptr => ({ ptr, id: m.read(ptr + 0x88, 2)?.readUInt16BE(0) ?? 0 })) : [];
  const count = new Map<number, number>(); for (const o of objs) count.set(o.id, (count.get(o.id) ?? 0) + 1);
  console.log(new Date().toLocaleTimeString(), `race: ${objs.length} updating objects:`, [...count].map(([id, k]) => `0x${id.toString(16)} x${k}`).join(", "));
}
function save(): void {
  if (rows.length > 300) {
    const f = `${dir}/${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}.json.gz`, a = rows[0].cars, b = rows[rows.length - 1].cars;
    fs.writeFileSync(f, zlib.gzipSync(JSON.stringify({ course: rows[0].s.course, ids: objs.map(o => o.id), rows })));
    console.log(new Date().toLocaleTimeString(), "saved", f, "course", rows[0].s.course, "frames", rows.length, "objects that moved", a.filter((c, i) => Math.hypot(c[0] - b[i][0], c[2] - b[i][2]) > 500).length);
  }
  rows = [];
}
const tick = (): void => {
  try {
    const s = reader.read();
    if (s) {
      if (rows.length && s.frame < rows[rows.length - 1].s.frame) save();
      if (!rows.length) begin();
      rows.push({ s, cars: objs.map(o => { const b = mem?.read(o.ptr + 0x30, 12); return b ? [0, 4, 8].map(k => Math.round(b.readFloatBE(k))) : [0, 0, 0]; }) });
    }
    if (reader.status() === "race") left = 0; else if (rows.length) { left ||= Date.now(); if (Date.now() - left > 1500) save(); }
  } catch (e) { console.log("problem", String(e)); rows = []; }
  if (Date.now() > end) { save(); process.exit(0); }
  setTimeout(tick, reader.status() === "race" ? 4 : 250);
};
console.log("car recorder ready"); tick();
