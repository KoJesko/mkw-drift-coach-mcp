import { spawn } from "node:child_process"; import type { Summary } from "./advice.js";
export const asLines = (s: Summary): string[] => [s.headline, ...s.went_well.map(t => `✓ ${t}`), ...s.work_on.map(t => `→ ${t}`), ...(s.studied ? [`• ${s.studied}`] : [])];
/** Windows toast. It borrows Windows PowerShell's app id, because a toast needs a registered one. The text goes in through the environment, never the script */
const TOAST = `$x = [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]::new()
$e = [Security.SecurityElement]
$x.LoadXml('<toast duration="long"><visual><binding template="ToastGeneric"><text>' + $e::Escape($env:MKW_TITLE) + '</text><text>' + $e::Escape($env:MKW_BODY) + '</text></binding></visual><audio silent="true"/></toast>')
$t = [Windows.UI.Notifications.ToastNotification, Windows.UI.Notifications, ContentType = WindowsRuntime]::new($x)
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]::CreateToastNotifier('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe').Show($t)`;
/** Shows the run summary as a desktop notification. Does nothing where notify-send (or on Windows, PowerShell) is missing */
export function notify(s: Summary, track: string | null): void {
  const title = track ?? "Run finished";
  const p = process.platform === "win32"
    ? spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-EncodedCommand", Buffer.from(TOAST, "utf16le").toString("base64")], { stdio: "ignore", windowsHide: true, detached: true, env: { ...process.env, MKW_TITLE: title, MKW_BODY: asLines(s).join("\n") } })
    : spawn("notify-send", ["--app-name=Drift coach", "--expire-time=20000", "--", title, asLines(s).map(t => t.replace(/&/g, "&amp;").replace(/</g, "&lt;")).join("\n")], { stdio: "ignore" });
  p.on("error", () => {}); p.unref();
}
