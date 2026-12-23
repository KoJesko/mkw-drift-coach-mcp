// Says what the game is doing right now, and whether a ghost is in the race
import { LinuxRecompReader } from "../src/reader/linuxRecomp.js"; const r = new LinuxRecompReader(), s = r.read(), g = r.ghost(); console.log("game:", r.status());
if (s) console.log(`course ${s.course} vehicle ${s.vehicle} frame ${s.frame} lap ${s.lap} speed ${s.speed.toFixed(0)}${s.replay ? " (replay)" : ""}`); if (g) console.log(`ghost: vehicle ${g.vehicle} lap ${g.lap} checkpoint ${g.checkpoint} speed ${g.speed.toFixed(0)}`); r.close();
