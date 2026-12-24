/** The reader for this platform. Each one is loaded only where it runs */
import type { GameReader } from "../types.js";
export const gameReader = async (allowOnline = false): Promise<GameReader> => process.platform === "win32" ? new (await import("./windowsRecomp.js")).WindowsRecompReader(allowOnline) : new (await import("./linuxRecomp.js")).LinuxRecompReader(allowOnline);
