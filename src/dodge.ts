/**
 * Shock and blue shell practice in offline races against CPUs. Works only from what a player can see:
 * who passed item boxes, who then used something, and who shrank. It never knows what a CPU is holding.
 */
import type { Cue } from "./coach.js"; import type { Field, Racer, Sample } from "./types.js";

const FPS = 59.94, GO = 240;                       // race frame of "GO!"
export const SHOCK_FROM = GO + Math.ceil(30 * FPS); // no shock can be pulled from a box before this
const BACK = 2;                                     // only the last two places usually pull a shock
const BOX_NEAR = 700, BOX_HEIGHT = 1000, NEW_PASS = 120;
const HOLDING = 420;                                // 7 s: the item roulette, plus time to use it
const MAP_EVERY = 180, SHOCK_SPREAD = 5, SHOCK_MIN = 3, HOMING = 2, EXPLODING = 5, BLUE_SETTLE = 20;

export interface Dodge { type: "shock" | "blue"; frame: number; dodged: boolean; /** what protected the player, if anything visible did */ how: string | null; warned: boolean;
  /** blue only: frame each stage began, and when the player used a mushroom, for working out the timing */ stages?: Record<number, number>; mushroom?: number | null }

export class DodgeCoach {
  readonly results: Dodge[] = [];
  private nearBox = new Map<number, number>(); private watching = new Map<number, number>(); private suspects = new Set<number>();
  private lastMap = -999; private wasShocked = new Set<number>(); private shocked: { frame: number; slots: Set<number> } | null = null;
  private blue: { stages: Record<number, number>; mushroom: number | null; hit: boolean; endAt: number | null; how: string | null } | null = null; private boosting = false;

  frame(s: Sample, f: Field): Cue | null {
    return this.shock(s, f) ?? this.blueShell(s, f) ?? this.map(s, f);
  }

  private map(s: Sample, f: Field): Cue | null {
    let cue: Cue | null = null;
    for (const r of f.racers) {
      if (r.slot === f.me) continue;
      if (r.power) { this.watching.delete(r.slot); this.suspects.delete(r.slot); }   // used it, so it was not a shock
      if (f.boxes.some(b => Math.hypot(b[0] - r.pos[0], b[2] - r.pos[2]) < BOX_NEAR && Math.abs(b[1] - r.pos[1]) < BOX_HEIGHT)) {
        const fresh = s.frame - (this.nearBox.get(r.slot) ?? -999) > NEW_PASS; this.nearBox.set(r.slot, s.frame);
        if (fresh && s.frame >= SHOCK_FROM && f.racers.length > 2 * BACK && r.position > f.racers.length - BACK) {
          if (!this.suspects.has(r.slot)) this.watching.set(r.slot, s.frame);
          if (s.frame - this.lastMap > MAP_EVERY) { this.lastMap = s.frame; cue = "map"; }
        }
      }
      const since = this.watching.get(r.slot);
      if (since !== undefined && s.frame - since >= HOLDING) { this.watching.delete(r.slot); this.suspects.add(r.slot); cue = "tell"; }
    }
    return cue;
  }

  private shock(s: Sample, f: Field): Cue | null {
    const now = f.racers.filter(r => r.shocked).map(r => r.slot), fresh = now.filter(x => !this.wasShocked.has(x));
    this.wasShocked = new Set(now);
    if (fresh.length && !this.shocked) this.shocked = { frame: s.frame, slots: new Set() };
    if (!this.shocked) return null;
    for (const x of fresh) this.shocked.slots.add(x);
    if (s.frame - this.shocked.frame < SHOCK_SPREAD) return null;
    const { frame, slots } = this.shocked; this.shocked = null;
    if (slots.size < SHOCK_MIN) return null;                                          // a thunder cloud or a hazard, not a shock
    const me = f.racers.find(r => r.slot === f.me), hit = slots.has(f.me);
    const user = f.racers.some(r => r.slot !== f.me && !slots.has(r.slot) && !r.guard);   // someone unprotected stayed big: they used it
    const warned = this.suspects.size > 0; this.watching.clear(); this.suspects.clear();
    if (!hit && !user) return null;                                                   // it was the player's own
    this.results.push({ type: "shock", frame, dodged: !hit, how: hit ? null : me?.guard ?? null, warned });
    return hit ? null : "good";
  }

  private blueShell(s: Sample, f: Field): Cue | null {
    const me = f.racers.find(r => r.slot === f.me), boost = me?.mushroom ?? false, pressed = boost && !this.boosting; this.boosting = boost;
    const stage = f.blue; let cue: Cue | null = null;
    if (stage !== null && stage >= HOMING && !this.blue) { this.blue = { stages: {}, mushroom: null, hit: false, endAt: null, how: null }; cue = "blue"; }
    const b = this.blue; if (!b) return null;
    if (stage !== null) b.stages[stage] ??= s.frame;
    if (pressed) b.mushroom = s.frame;
    if (me?.hit) b.hit = true;
    if (b.endAt === null && (stage === null || stage >= EXPLODING)) { b.endAt = s.frame + BLUE_SETTLE; b.how = me?.guard ?? null; }
    if (b.endAt !== null && s.frame >= b.endAt && (stage === null || stage >= EXPLODING || s.frame > b.endAt + 60)) {
      const exploded = b.stages[EXPLODING] !== undefined; if (stage !== null && exploded) { if (s.frame < b.endAt + 60) return cue; }
      this.blue = null;
      if (exploded || b.hit) { this.results.push({ type: "blue", frame: s.frame, dodged: !b.hit, how: b.hit ? null : b.how ?? (b.mushroom ? "mushroom" : null), warned: true, stages: b.stages, mushroom: b.mushroom }); return b.hit ? cue : "good"; }
    }
    return cue;
  }

  /** Lines for the end-of-race summary */
  report(): { good: string[]; work: string[] } {
    const good: string[] = [], work: string[] = [];
    for (const type of ["shock", "blue"] as const) {
      const all = this.results.filter(r => r.type === type), ok = all.filter(r => r.dodged), name = type === "shock" ? "shock" : "blue shell"; if (!all.length) continue;
      const how = [...new Set(ok.map(r => r.how).filter(Boolean))].join(", ");
      (ok.length ? good : work).push(`Dodged ${ok.length} of ${all.length} ${name}${all.length === 1 ? "" : "s"}${how ? ` (${how})` : ""}.`);
      if (type === "shock" && all.some(r => !r.dodged && r.warned)) work.push("A shock hit you after the warning beep. When you hear it, get your dodge ready.");
    }
    return { good, work };
  }
}
export const guardOf = (r: { star: boolean; mega: boolean; bullet: boolean; respawn: boolean; cannon: boolean }): Racer["guard"] => r.star ? "star" : r.bullet ? "Bullet Bill" : r.mega ? "mega" : r.respawn ? "respawning" : r.cannon ? "cannon" : null;
