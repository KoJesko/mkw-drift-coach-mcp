/** kernel32 and winmm through koffi, loaded on first use so Linux never needs it. Handles are plain numbers. */
import { createRequire } from "node:module";

type Fn = (...args: any[]) => any;
export interface Win32 {
  koffi: any; WAVEHDR: any;
  CreateToolhelp32Snapshot: Fn; Process32FirstW: Fn; Process32NextW: Fn; Entry: any;
  OpenProcess: Fn; ReadProcessMemory: Fn; GetExitCodeProcess: Fn; CloseHandle: Fn;
  waveOutOpen: Fn; waveOutPrepareHeader: Fn; waveOutWrite: Fn; waveOutUnprepareHeader: Fn; waveOutReset: Fn; waveOutClose: Fn; timeBeginPeriod: Fn; timeEndPeriod: Fn;
}
let api: Win32 | null = null;

/** Throws when koffi is missing, e.g. after an install without optional dependencies */
export function win32(): Win32 {
  if (api) return api;
  const koffi = createRequire(import.meta.url)("koffi"), k = koffi.load("kernel32.dll"), w = koffi.load("winmm.dll");
  const Entry = koffi.struct("PROCESSENTRY32W", { dwSize: "uint32", cntUsage: "uint32", th32ProcessID: "uint32", th32DefaultHeapID: "uintptr", th32ModuleID: "uint32", cntThreads: "uint32", th32ParentProcessID: "uint32", pcPriClassBase: "int32", dwFlags: "uint32", szExeFile: koffi.array("char16", 260, "String") });
  const WAVEHDR = koffi.struct("WAVEHDR", { lpData: "void *", dwBufferLength: "uint32", dwBytesRecorded: "uint32", dwUser: "uintptr", dwFlags: "uint32", dwLoops: "uint32", lpNext: "void *", reserved: "uintptr" });
  return api = {
    koffi, Entry, WAVEHDR,
    CreateToolhelp32Snapshot: k.func("intptr __stdcall CreateToolhelp32Snapshot(uint32 flags, uint32 pid)"),
    Process32FirstW: k.func("int __stdcall Process32FirstW(intptr snap, _Inout_ PROCESSENTRY32W *entry)"),
    Process32NextW: k.func("int __stdcall Process32NextW(intptr snap, _Inout_ PROCESSENTRY32W *entry)"),
    OpenProcess: k.func("intptr __stdcall OpenProcess(uint32 access, int inherit, uint32 pid)"),
    ReadProcessMemory: k.func("int __stdcall ReadProcessMemory(intptr process, uintptr address, void *buffer, uintptr size, void *read)"),
    GetExitCodeProcess: k.func("int __stdcall GetExitCodeProcess(intptr process, _Out_ uint32 *code)"),
    CloseHandle: k.func("int __stdcall CloseHandle(intptr handle)"),
    waveOutOpen: w.func("uint32 __stdcall waveOutOpen(_Out_ intptr *out, uint32 device, void *format, uintptr callback, uintptr instance, uint32 flags)"),
    waveOutPrepareHeader: w.func("uint32 __stdcall waveOutPrepareHeader(intptr out, void *header, uint32 size)"),
    waveOutWrite: w.func("uint32 __stdcall waveOutWrite(intptr out, void *header, uint32 size)"),
    waveOutUnprepareHeader: w.func("uint32 __stdcall waveOutUnprepareHeader(intptr out, void *header, uint32 size)"),
    waveOutReset: w.func("uint32 __stdcall waveOutReset(intptr out)"),
    waveOutClose: w.func("uint32 __stdcall waveOutClose(intptr out)"),
    timeBeginPeriod: w.func("uint32 __stdcall timeBeginPeriod(uint32 ms)"), timeEndPeriod: w.func("uint32 __stdcall timeEndPeriod(uint32 ms)")
  };
}
