import { spawn } from "node:child_process"; import type { Summary } from "./advice.js";
export const asLines = (s: Summary): string[] => [s.headline, ...s.went_well.map(t => `✓ ${t}`), ...s.work_on.map(t => `→ ${t}`), ...(s.studied ? [`• ${s.studied}`] : [])];
/** Shows the run summary as a desktop notification. Does nothing where notify-send is missing */
export function notify(s: Summary, track: string | null): void {
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const body = asLines(s).map(esc).join("\n");
  const p = spawn("notify-send", ["--app-name=Drift coach", "--expire-time=20000", "--", track ?? "Run finished", body], { stdio: "ignore" });
  p.on("error", () => {}); p.unref();
}
