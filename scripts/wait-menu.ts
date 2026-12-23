// Exits once the game has been out of a race for 2 seconds (long enough for the live coach to save the run)
import { LinuxRecompReader } from "../src/reader/linuxRecomp.js";
const r = new LinuxRecompReader(), end = Date.now() + 9 * 60_000; let since = 0;
const t = setInterval(() => {
  r.read(); const st = r.status();
  since = st === "race" ? 0 : since || Date.now();
  if ((since && Date.now() - since > 2000) || Date.now() > end) { console.log(st === "race" ? "still racing after 9 minutes" : `race over: ${st}`); clearInterval(t); r.close(); }
}, 250);
