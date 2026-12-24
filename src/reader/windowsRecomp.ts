/**
 * Reads WiiCompiled (Wheel Wizard's native Retro Rewind build) on Windows. Read-only, no admin:
 * the process handle only has PROCESS_QUERY_INFORMATION | PROCESS_VM_READ, so it cannot write the game's memory.
 */
import { win32 } from "../win32.js";
import { BASE, PROCESS, RecompReader, type Memory } from "./recomp.js";

const EXE = `${PROCESS}.exe`.toLowerCase(), READ_ONLY = 0x0400 | 0x0010, SNAPPROCESS = 2, STILL_ACTIVE = 259, INVALID = -1, GUEST_SIZE = 0x100000000;

export function findPid(exe = EXE): number {
  const w = win32(), snap = w.CreateToolhelp32Snapshot(SNAPPROCESS, 0);
  if (!snap || snap === INVALID) return 0;
  try {
    const e: { dwSize: number; szExeFile?: string; th32ProcessID?: number } = { dwSize: w.koffi.sizeof(w.Entry) };
    for (let ok = w.Process32FirstW(snap, e); ok; ok = w.Process32NextW(snap, e)) if (String(e.szExeFile).toLowerCase() === exe) return Number(e.th32ProcessID);
    return 0;
  } finally { w.CloseHandle(snap); }
}

export class WinMemory implements Memory {
  private readonly handle: number;
  constructor(readonly pid: number) {
    this.handle = win32().OpenProcess(READ_ONLY, 0, pid);
    if (!this.handle) throw new Error(`Can't open ${PROCESS}.exe for reading. Is it running as administrator?`);
    win32().timeBeginPeriod(1);   // the coach polls every 4 ms in a race; Windows rounds timers to 15.6 ms otherwise, slower than the game's frames
  }
  read(guest: number, length: number): Buffer | null {
    if (guest < 0 || guest + length > GUEST_SIZE) return null;
    const buf = Buffer.alloc(length);
    return win32().ReadProcessMemory(this.handle, BASE + guest, buf, length, null) ? buf : null;
  }
  u32(guest: number): number { return this.read(guest, 4)?.readUInt32BE(0) ?? 0; }
  alive(): boolean { const code = [0]; return !!win32().GetExitCodeProcess(this.handle, code) && code[0] === STILL_ACTIVE; }
  close(): void { win32().CloseHandle(this.handle); win32().timeEndPeriod(1); }
}

export class WindowsRecompReader extends RecompReader {
  constructor(allowOnline = false) { super({ find: findPid, open: pid => new WinMemory(pid) }, allowOnline); }
}
