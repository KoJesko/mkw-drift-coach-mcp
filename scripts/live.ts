// Runs the coach by itself, without an MCP client. Prints each cue. Stops after the given minutes (default 20).
import { LinuxRecompReader } from "../src/reader/linuxRecomp.js"; import { Session } from "../src/session.js"; import { Sounds } from "../src/sounds.js"; import { Store } from "../src/store.js"; import { notify } from "../src/notify.js";
const store = new Store(), sounds = new Sounds(`${store.dir}/sounds`), play = sounds.play.bind(sounds);
const session = new Session(new LinuxRecompReader(), store, sounds);
sounds.play = (cue, volume) => { if (!["spot", "left", "right"].includes(cue)) console.log(new Date().toLocaleTimeString(), session.track ?? "no plan", "->", cue); play(cue, volume); };
session.onSummary = (s, track) => { notify(s, track); console.log("SUMMARY", session.lastRun, track, JSON.stringify(s, null, 1)); };
const end = () => { console.log("cues", JSON.stringify(session.cues), "reference", session.reference?.name ?? null); session.stop(); console.log("saved run", session.lastRun, "problem", session.error ?? sounds.error); process.exit(0); };
process.on("SIGINT", end); process.on("SIGTERM", end); setTimeout(end, Number(process.argv[2] ?? 20) * 60000);
session.start(); console.log("coach is live");
