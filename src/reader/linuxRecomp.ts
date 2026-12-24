/**
 * Reads WiiCompiled (Wheel Wizard's native Retro Rewind build) on Linux. Read-only, no root.
 * Guest RAM lives in a memfd that the same user can open through /proc/<pid>/fd.
 */
import fs from "node:fs";
import { BASE, PROCESS, RecompReader, type Memory } from "./recomp.js";
export { canPractice } from "./recomp.js";

const MEMFD = "/memfd:wiicompiled-guest-ram";

interface Region { start: number; end: number; offset: number; inode: number }

const isGame = (pid: number | string): boolean => { try { return fs.readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0")[0].split("/").pop() === PROCESS; } catch { return false; } };

export function findPid(): number {
  for (const entry of fs.readdirSync("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    if (isGame(entry)) return Number(entry);
  }
  return 0;
}

export class GuestMemory implements Memory {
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
  alive(): boolean { return isGame(this.pid); }
  close(): void { for (const fd of this.fds.values()) { try { fs.closeSync(fd); } catch { /* gone */ } } this.fds.clear(); }
}

export class LinuxRecompReader extends RecompReader {
  constructor(allowOnline = false) { super({ find: findPid, open: pid => new GuestMemory(pid) }, allowOnline); }
}
