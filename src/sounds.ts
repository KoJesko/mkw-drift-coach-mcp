/** Plays cues: your own <cue>.wav from the sounds folder if there is one, else the bundled voice clip, else a generated tone. */
import { spawn, spawnSync } from "node:child_process"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
import { CUES, type Cue } from "./coach.js"; import { win32 } from "./win32.js";

/** [frequency in Hz, milliseconds] */
const TONES: Record<Cue, [number, number][]> = {
  good: [[1319, 60], [1760, 90]], softer: [[440, 120]], early: [[660, 70], [440, 110]], late: [[440, 70], [440, 110]],
  "hold-it": [[330, 220]], lower: [[880, 70], [440, 70], [220, 120]], "missed-it": [[220, 130], [220, 130], [165, 220]], spot: [[1047, 25]],
  "3": [[1047, 60]], "2": [[1175, 60]], "1": [[1319, 60]], now: [[1568, 50], [2093, 50], [2637, 110]], flip: [[2093, 60], [1047, 90]], map: [[988, 60], [1319, 60]], tell: [[1760, 80], [1175, 30], [1760, 80]], blue: [[523, 90], [659, 90]],
  straight: [[1568, 60], [1568, 120]], "aim-left": [[1568, 60], [1047, 120]], "aim-right": [[1047, 60], [1568, 120]], "go-left": [[1175, 60], [784, 110]], "go-right": [[784, 60], [1175, 110]], ease: [[587, 90], [440, 160]], car: [[880, 60], [880, 60], [880, 60]],
  abort: [[330, 120], [220, 200]], left: [[1500, 155]], right: [[1500, 155]]
};
const RATE = 48000;
const VOICE = fileURLToPath(new URL("../voice", import.meta.url));

function wav(notes: [number, number][], left = 1, right = 1): Buffer {
  const full = left !== right;   // one-ear tones get a fuller, near-square wave: much louder at the same peak
  const pcm: number[] = [];
  for (const [hz, ms] of notes) { const n = Math.round((RATE * ms) / 1000), fade = Math.min(240, n / 4);
    for (let i = 0; i < n; i++) { const sine = Math.sin((2 * Math.PI * hz * i) / RATE), v = (full ? Math.tanh(4 * sine) : sine) * 0.95 * 32767 * Math.min(1, i / fade, (n - i) / fade); pcm.push(Math.round(v * left), Math.round(v * right)); } }
  const b = Buffer.alloc(44 + pcm.length * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + pcm.length * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(pcm.length * 2, 40);
  pcm.forEach((v, i) => b.writeInt16LE(v, 44 + i * 2));
  return b;
}

/** fmt chunk (padded to a WAVEFORMATEX) and samples with the volume applied. Volume works on 8 and 16-bit PCM and float; other formats play as they are */
export function readWav(b: Buffer, volume: number): { format: Buffer; pcm: Buffer } {
  let format: Buffer | null = null, pcm: Buffer | null = null;
  for (let at = 12; at + 8 <= b.length; at += 8 + b.readUInt32LE(at + 4) + (b.readUInt32LE(at + 4) & 1)) {
    const id = b.toString("ascii", at, at + 4), body = b.subarray(at + 8, Math.min(b.length, at + 8 + b.readUInt32LE(at + 4)));
    if (id === "fmt ") { format = Buffer.alloc(Math.max(18, body.length)); body.copy(format); } else if (id === "data") pcm = Buffer.from(body);
  }
  if (b.toString("ascii", 0, 4) !== "RIFF" || b.toString("ascii", 8, 12) !== "WAVE" || !format || !pcm) throw new Error("not a wav file");
  const tag = format.readUInt16LE(0) === 0xfffe && format.length >= 26 ? format.readUInt16LE(24) : format.readUInt16LE(0), bits = format.readUInt16LE(14), v = Math.max(0, Math.min(1, volume));
  if (tag === 1 && bits === 16) for (let i = 0; i + 1 < pcm.length; i += 2) pcm.writeInt16LE(Math.round(pcm.readInt16LE(i) * v), i);
  else if (tag === 1 && bits === 8) for (let i = 0; i < pcm.length; i++) pcm[i] = Math.round((pcm[i] - 128) * v + 128);
  else if (tag === 3 && bits === 32) for (let i = 0; i + 3 < pcm.length; i += 4) pcm.writeFloatLE(pcm.readFloatLE(i) * v, i);
  return { format, pcm };
}

/** Plays in-process through winmm: no process start per cue, its own stream per cue so they can overlap, stereo kept.
 * Opening a stream takes ~4 ms, so finished streams stay open for the next cue in the same format, and the formats of warm are opened up front */
function windowsPlayer(warm: string[]): (file: string, volume: number) => void {
  const w = win32(), k = w.koffi, size = k.sizeof(w.WAVEHDR), MAPPER = 0xffffffff, DONE = 1, idle = new Map<string, number[]>();
  const open = (format: Buffer): number => { const out = [0], err = w.waveOutOpen(out, MAPPER, format, 0, 0, 0); if (err) throw new Error(`Windows can't open an audio stream (waveOutOpen error ${err})`); return out[0]; };
  const release = (key: string, h: number) => { const list = idle.get(key) ?? []; if (list.length < 4) { list.push(h); idle.set(key, list); } else { w.waveOutReset(h); w.waveOutClose(h); } };
  for (const f of warm) { const format = readWav(fs.readFileSync(f), 1).format, key = format.toString("hex"); if (!idle.has(key)) release(key, open(format)); }
  return (file, volume) => {
    const { format, pcm } = readWav(fs.readFileSync(file), volume), key = format.toString("hex"), h = idle.get(key)?.pop() ?? open(format);
    const data = k.alloc("uint8", pcm.length), hdr = k.alloc(w.WAVEHDR, 1);
    new Uint8Array(k.view(data, pcm.length)).set(pcm);
    k.encode(hdr, w.WAVEHDR, { lpData: data, dwBufferLength: pcm.length, dwBytesRecorded: 0, dwUser: 0, dwFlags: 0, dwLoops: 0, lpNext: null, reserved: 0 });
    const done = (ok: boolean) => { if (!ok) w.waveOutReset(h); w.waveOutUnprepareHeader(h, hdr, size); k.free(hdr); k.free(data); if (ok) release(key, h); else w.waveOutClose(h); };
    if (w.waveOutPrepareHeader(h, hdr, size) || w.waveOutWrite(h, hdr, size)) { done(false); throw new Error(`Windows can't play ${path.basename(file)}`); }
    const t = setInterval(() => { if (k.decode(hdr, w.WAVEHDR).dwFlags & DONE) { clearInterval(t); done(true); } }, 50);
  };
}

export class Sounds {
  private readonly player: ((file: string, volume: number) => void) | null;
  error: string | null = null;
  constructor(private readonly dir: string) {
    fs.mkdirSync(path.join(dir, "tones"), { recursive: true });
    for (const cue of CUES) fs.writeFileSync(path.join(dir, "tones", `${cue}.wav`), wav(TONES[cue], cue === "right" ? 0 : 1, cue === "left" ? 0 : 1));
    if (process.platform === "win32") { try { this.player = windowsPlayer([path.join(dir, "tones", "good.wav"), ...(fs.existsSync(VOICE) ? fs.readdirSync(VOICE) : []).filter(f => f.endsWith(".wav")).slice(0, 1).map(f => path.join(VOICE, f))]); } catch (e) { this.player = null; this.error = `Can't load the Windows audio player: ${(e as Error).message}. Run npm install again.`; } return; }
    const has = (cmd: string) => spawnSync("which", [cmd]).status === 0;
    const run = (cmd: string, args: string[]) => { const p = spawn(cmd, args, { stdio: "ignore" }); p.on("error", e => { this.error = e.message; }); p.unref(); };
    this.player = has("pw-play") ? (f, v) => run("pw-play", ["--volume", String(v), f]) : has("paplay") ? (f, v) => run("paplay", [`--volume=${Math.round(v * 65536)}`, f]) : null;
    if (!this.player) this.error = "No audio player found. Install pw-play (PipeWire) or paplay (PulseAudio).";
  }
  play(cue: Cue, volume: number): void {
    if (!this.player) return;
    const tone = path.join(this.dir, "tones", `${cue}.wav`), file = [path.join(this.dir, `${cue}.wav`), path.join(VOICE, `${cue}.wav`)].find(f => fs.existsSync(f)) ?? tone;
    try { this.player(file, cue === "spot" ? volume * 0.6 : cue === "left" || cue === "right" ? Math.min(1, volume * 1.2) : volume); } catch (e) { this.error = (e as Error).message; }
  }
}
