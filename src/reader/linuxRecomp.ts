/**
 * Reads WiiCompiled (Wheel Wizard's native Retro Rewind build) on Linux. Read-only, no root.
 * Guest RAM lives in a memfd that the same user can open through /proc/<pid>/fd.
 */
import fs from "node:fs";
import { guardOf } from "../dodge.js"; import { bit, type Field, type GameReader, type Racer, type ReaderStatus, type Sample, type Traffic } from "../types.js";

const BASE = 0x100000000000;
const MEMFD = "/memfd:wiicompiled-guest-ram";
const PROCESS = "RetroRewind";
// PAL (RMCP) singletons
const RACE_CONFIG = 0x809bd728, RACE_INFO = 0x809bd730, KART_MANAGER = 0x809c18f8;
const STAGE_RACING = 2, TIME_TRIAL = 2, GHOST = 3, MAX_GHOSTS = 4;
const OBJECTS = 0x809c4330, ITEMS = 0x809c3618, ITEM_BOX = 0x65, BLUE_SHELL = 5, TRUCK = 0xd0, CAR = 0xd1, MAX_RACERS = 12;
const GRAND_PRIX = 0, VS = 1, LOCAL = 0, CPU = 1, NOBODY = 5;
/** Dodge practice is allowed by name, never by default: offline Grand Prix or VS, with nobody but local players and CPUs */
export const canPractice = (mode: number, types: number[]): boolean => (mode === GRAND_PRIX || mode === VS) && types.includes(CPU) && types.every(t => t === LOCAL || t === CPU || t === NOBODY);
/** RaceConfig game modes 7-10 are the online ones */
const isOnline = (mode: number) => mode >= 7 && mode <= 10;
const valid = (p: number) => p >= 0x80000000 && p < 0x98000000;

interface Region { start: number; end: number; offset: number; inode: number }

const isGame = (pid: number | string): boolean => { try { return fs.readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0")[0].split("/").pop() === PROCESS; } catch { return false; } };

export function findPid(): number {
  for (const entry of fs.readdirSync("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    if (isGame(entry)) return Number(entry);
  }
  return 0;
}

export class GuestMemory {
  private regions: Region[] = [];
  private fds = new Map<number, number>();
  constructor(readonly pid: number) { this.load(); }

  private load(): void {
    this.regions = [];
    for (const line of fs.readFileSync(`/proc/${this.pid}/maps`, "utf8").split("\n")) {
      const m = line.match(/^([0-9a-f]+)-([0-9a-f]+) \S+ ([0-9a-f]+) \S+ (\d+)\s+(.*)$/);
      if (!m || !m[5].startsWith(MEMFD)) continue;
      const start = parseInt(m[1], 16);
      if (start < BASE || start >= BASE + 0x100000000) continue;
      this.regions.push({ start, end: parseInt(m[2], 16), offset: parseInt(m[3], 16), inode: Number(m[4]) });
    }
    for (const n of fs.readdirSync(`/proc/${this.pid}/fd`)) {
      const link = `/proc/${this.pid}/fd/${n}`;
      try {
        if (!fs.readlinkSync(link).startsWith(MEMFD)) continue;
        const inode = fs.statSync(link).ino;
        if (!this.fds.has(inode)) this.fds.set(inode, fs.openSync(link, "r"));
      } catch { /* fd closed meanwhile */ }
    }
  }

  private readOnce(guest: number, length: number): Buffer | null {
    const buf = Buffer.alloc(length);
    for (let done = 0; done < length;) {
      const va = BASE + guest + done;
      const region = this.regions.find(r => va >= r.start && va < r.end);
      const fd = region && this.fds.get(region.inode);
      if (!region || fd === undefined) return null;
      const n = Math.min(length - done, region.end - va);
      if (fs.readSync(fd, buf, done, n, region.offset + (va - region.start)) !== n) return null;
      done += n;
    }
    return buf;
  }

  read(guest: number, length: number): Buffer | null {
    const first = this.readOnce(guest, length);
    if (first) return first;
    this.load(); // mappings can change while the game boots
    return this.readOnce(guest, length);
  }
  u32(guest: number): number { return this.read(guest, 4)?.readUInt32BE(0) ?? 0; }
  close(): void { for (const fd of this.fds.values()) { try { fs.closeSync(fd); } catch { /* gone */ } } this.fds.clear(); }
}

export class LinuxRecompReader implements GameReader {
  private mem: GuestMemory | null = null;
  private lastFrame = -1;
  private nextSearch = 0;
  private aliveAt = 0;
  private state: ReaderStatus = "no-game";
  constructor(private readonly allowOnline = false) {}

  private ghostSample: Sample | null = null;
  ghost(): Sample | null { return this.ghostSample; }

  private boxes: [number, number, number][] = []; private boxesAt = 0;
  field(): Field | null {
    const mem = this.mem; if (!mem || this.state !== "race") return null;
    const config = mem.u32(RACE_CONFIG), info = mem.u32(RACE_INFO), settings = mem.read(config + 0xb68, 0x2c), karts = mem.u32(mem.u32(KART_MANAGER) + 0x20), players = mem.u32(info + 0xc);
    if (!settings) return null;
    const types = Array.from({ length: MAX_RACERS }, (_, i) => mem.u32(config + 0x28 + 0xf0 * i + 0x10));
    if (!canPractice(settings.readUInt32BE(8), types)) return null;
    const me = settings[0x1c] > 11 ? 0 : settings[0x1c], racers: Racer[] = [];
    for (let slot = 0; slot < MAX_RACERS; slot++) {
      if (types[slot] === NOBODY) continue;
      const parts = mem.u32(mem.u32(karts + 4 * slot)); if (!valid(parts)) continue;
      const b = mem.read(mem.u32(parts + 4), 0x10), p = mem.read(mem.u32(players + 4 * slot), 0x24), pos = this.position(mem, parts); if (!b || !p || !pos) continue;
      const b0 = b.readUInt32BE(4), b1 = b.readUInt32BE(8), b2 = b.readUInt32BE(12), mushroom = bit(b0, 26), star = bit(b1, 31), mega = bit(b2, 15), bullet = bit(b2, 27);
      racers.push({ slot, position: p[0x20], pos, mushroom, power: mushroom || star || mega || bullet, shocked: bit(b2, 7), hit: bit(b1, 0), guard: guardOf({ star, mega, bullet, cannon: bit(b1, 4), respawn: bit(b0, 4) || bit(b1, 1) || bit(b2, 13) || bit(b2, 14) }) });
    }
    if (this.lastFrame < this.boxesAt || !this.boxes.length && this.lastFrame > this.boxesAt + 60) { this.boxesAt = this.lastFrame; this.boxes = this.itemBoxes(mem); }
    return { me, racers, boxes: this.boxes, blue: this.blueShell(mem, me) };
  }
  private trial = false; private vehicles: { ptr: number; id: number }[] | null = null; private vehiclesAt = 0;
  traffic(): Traffic | null {
    const mem = this.mem; if (!mem || this.state !== "race" || !this.trial) return null;
    if (!this.vehicles || this.lastFrame < this.vehiclesAt) {
      const head = mem.read(mem.u32(OBJECTS) + 0x20, 8), n = head?.readUInt16BE(0) ?? 0, list = head && n && n < 1000 ? mem.read(head.readUInt32BE(4), 4 * n) : null;
      this.vehicles = list ? Array.from({ length: n }, (_, i) => list.readUInt32BE(4 * i)).map(ptr => ({ ptr, id: mem.read(ptr + 0x88, 2)?.readUInt16BE(0) ?? 0 })).filter(o => o.id === TRUCK || o.id === CAR) : [];
    }
    this.vehiclesAt = this.lastFrame; if (!this.vehicles.length) return null;
    const cars: number[] = []; for (const { ptr } of this.vehicles) { const b = mem.read(ptr + 0x30, 12); if (!b) return null; cars.push(b.readFloatBE(0), b.readFloatBE(4), b.readFloatBE(8)); }
    return { kinds: this.vehicles.map(v => v.id === TRUCK ? "truck" : "car"), cars };
  }
  private itemBoxes(mem: GuestMemory): [number, number, number][] {
    const head = mem.read(mem.u32(OBJECTS) + 0x18, 8), n = head?.readUInt16BE(0) ?? 0, list = head && n && n < 2000 ? mem.read(head.readUInt32BE(4), 4 * n) : null, out: [number, number, number][] = [];
    for (let i = 0; list && i < n; i++) { const o = mem.read(list.readUInt32BE(4 * i), 0x8a); if (o?.readUInt16BE(0x88) === ITEM_BOX) out.push([o.readFloatBE(0x30), o.readFloatBE(0x34), o.readFloatBE(0x38)]); }
    return out;
  }
  /** Stage of the shell chasing this player. The game shows it above them, so this is nothing hidden */
  private blueShell(mem: GuestMemory, me: number): number | null {
    const holder = mem.read(mem.u32(ITEMS) + 0x48 + 0x24 * BLUE_SHELL, 0x20); if (!holder) return null;
    const list = holder.readUInt32BE(4), n = Math.min(holder.readUInt32BE(0x10), 4);
    for (let i = 0; i < n; i++) { const o = valid(list) ? mem.u32(list + 4 * i) : 0; if (!valid(o)) continue; const d = mem.read(o + 0x2c0, 0x30); if (d && d[0x2c] === me && d.readUInt16BE(0) <= 5) return d.readUInt16BE(0); }
    return null;
  }
  status(): ReaderStatus { return this.state; }
  close(): void { this.mem?.close(); this.mem = null; }

  read(): Sample | null {
    try {
      if (!this.mem) {
        if (Date.now() < this.nextSearch) return null;
        this.nextSearch = Date.now() + 2000;
        const pid = findPid();
        if (!pid) { this.state = "no-game"; return null; }
        this.mem = new GuestMemory(pid);
      }
      // Our own open file keeps a dead game's memory readable, so ask whether the game is still there
      if (Date.now() - this.aliveAt > 500) { this.aliveAt = Date.now(); if (!isGame(this.mem.pid)) throw new Error("the game closed"); }
      return this.sample(this.mem);
    } catch { // the game closed mid-read
      this.close(); this.state = "no-game"; this.lastFrame = -1; this.vehicles = null; this.boxes = []; this.ghostSample = null;
      return null;
    }
  }

  private sample(mem: GuestMemory): Sample | null {
    const config = mem.u32(RACE_CONFIG), info = mem.u32(RACE_INFO), karts = mem.u32(KART_MANAGER);
    this.state = "menu";
    if (!valid(config) || !valid(info) || !valid(karts)) return null;
    const settings = mem.read(config + 0xb68, 0x2c), race = mem.read(info, 0x2c);
    if (!settings || !race || race[0x2b] !== STAGE_RACING) return null;
    if (!this.allowOnline && isOnline(settings[11])) { this.state = "online"; return null; }
    this.state = "race";
    const frame = race.readUInt32BE(0x20);
    if (frame === this.lastFrame) return null;

    const slot = settings[0x1c] > 11 ? 0 : settings[0x1c], type = (i: number) => mem.u32(config + 0x28 + 0xf0 * i + 0x10), trial = settings.readUInt32BE(8) === TIME_TRIAL;
    const own = this.kart(mem, config, karts, race, settings[3], frame, slot);
    if (!own) return null;
    this.lastFrame = frame; this.ghostSample = null; this.trial = trial;
    if (trial && type(slot) === GHOST) own.replay = true;
    else if (trial) for (let i = 0; i < MAX_GHOSTS && !this.ghostSample; i++) if (i !== slot && type(i) === GHOST) this.ghostSample = this.kart(mem, config, karts, race, settings[3], frame, i);
    return own;
  }

  private kart(mem: GuestMemory, config: number, karts: number, race: Buffer, course: number, frame: number, slot: number): Sample | null {
    const kart = mem.u32(mem.u32(karts + 0x20) + 4 * slot);
    if (!valid(kart)) return null;
    const parts = mem.u32(kart);
    if (!valid(parts)) return null;
    const statePtr = mem.u32(parts + 0x04), movePtr = mem.u32(parts + 0x28);
    const players = race.readUInt32BE(0x0c);
    if (!valid(statePtr) || !valid(movePtr) || !valid(players)) return null;
    const s = mem.read(statePtr, 0xc0), m = mem.read(movePtr, 0x110), player = mem.read(mem.u32(players + 4 * slot), 0x2c);
    const position = this.position(mem, parts);
    if (!s || !m || !player || !position) return null;
    return {
      frame, x: Math.round(s.readFloatBE(0x88) * 7), y: Math.round(s.readFloatBE(0x8c) * 7),
      b0: s.readUInt32BE(4), b1: s.readUInt32BE(8), air: s.readUInt32BE(0x1c),
      dir: m.readInt32BE(0xcc), state: m.readInt16BE(0xfc), charge: m.readInt16BE(0xfe), boost: m.readInt16BE(0x102),
      speed: m.readFloatBE(0x20), pos: position,
      checkpoint: player.readUInt16BE(0x0a), lapCompletion: player.readFloatBE(0x0c), lap: player.readUInt16BE(0x24), maxKeyCheckpoint: player[0x28],
      course, vehicle: mem.u32(config + 0x28 + 0xf0 * slot + 8)
    };
  }

  private position(mem: GuestMemory, parts: number): [number, number, number] | null {
    let p = parts;
    for (const offset of [0x8, 0x90, 0x4]) { p = mem.u32(p + offset); if (!valid(p)) return null; }
    const b = mem.read(p + 0x68, 12);
    return b && [b.readFloatBE(0), b.readFloatBE(4), b.readFloatBE(8)];
  }
}
