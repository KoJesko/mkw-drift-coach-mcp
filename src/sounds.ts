/** Plays cues: your own <cue>.wav from the sounds folder if there is one, else the bundled voice clip, else a generated tone. */
import { spawn, spawnSync } from "node:child_process"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
import { CUES, type Cue } from "./coach.js";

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

export class Sounds {
  private readonly player: ((file: string, volume: number) => [string, string[]]) | null;
  error: string | null = null;
  constructor(private readonly dir: string) {
    fs.mkdirSync(path.join(dir, "tones"), { recursive: true });
    for (const cue of CUES) fs.writeFileSync(path.join(dir, "tones", `${cue}.wav`), wav(TONES[cue], cue === "right" ? 0 : 1, cue === "left" ? 0 : 1));
    const has = (cmd: string) => spawnSync("which", [cmd]).status === 0;
    this.player = has("pw-play") ? (f, v) => ["pw-play", ["--volume", String(v), f]] : has("paplay") ? (f, v) => ["paplay", [`--volume=${Math.round(v * 65536)}`, f]] : null;
    if (!this.player) this.error = "No audio player found. Install pw-play (PipeWire) or paplay (PulseAudio).";
  }
  play(cue: Cue, volume: number): void {
    if (!this.player) return;
    const tone = path.join(this.dir, "tones", `${cue}.wav`), file = [path.join(this.dir, `${cue}.wav`), path.join(VOICE, `${cue}.wav`)].find(f => fs.existsSync(f)) ?? tone;
    const [cmd, args] = this.player(file, cue === "spot" ? volume * 0.6 : cue === "left" || cue === "right" ? Math.min(1, volume * 1.2) : volume);
    const p = spawn(cmd, args, { stdio: "ignore" });
    p.on("error", e => { this.error = e.message; }); p.unref();
  }
}
