import type { Drift } from "./detect.js";

export type Grade = "good" | "close" | "early";
export interface DelayTolerance { goodFrames: number; closeFrames: number }
export const DEFAULT_DELAY: DelayTolerance = { goodFrames: 6, closeFrames: 4 };

/**
 * Was this a good delayed drift? Returns null when there is nothing to judge.
 * TODO(you): this is the working default. Change it to match how a good delay feels.
 */
export function gradeDelay(d: Pick<Drift, "delay" | "hopFrames" | "commitStep">, tol: DelayTolerance = DEFAULT_DELAY): Grade | null {
  if (d.delay === null) return null;
  if (d.delay >= tol.goodFrames) return "good";
  if (d.delay >= tol.closeFrames || (d.commitStep ?? 7) <= 1) return "close"; // step 1 may be a thumb nudge
  return "early";
}
