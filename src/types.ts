/** One game frame for the local player. Stick values are steps from -7 to 7. */
export interface Sample {
  frame: number; x: number; y: number;
  /** KartState bitfields 0 and 1 */
  b0: number; b1: number;
  /** frames since the wheels left the ground */
  air: number;
  /** drift direction: 1 left, -1 right, 0 none */
  dir: number;
  /** 0 not drifting, 1 charging, 2 mini-turbo ready, 3 super mini-turbo ready */
  state: number;
  charge: number; boost: number; speed: number;
  pos: [number, number, number];
  checkpoint: number; lapCompletion: number; lap: number; maxKeyCheckpoint: number;
  course: number; vehicle: number;
  /** a ghost replay is playing, so nobody is driving */
  replay?: true;
}

/** One racer as anyone could see it on the map or on the track. Held items are left out on purpose */
export interface Racer {
  slot: number; position: number; pos: [number, number, number];
  mushroom: boolean; /** visibly using a mushroom, Star, Mega or Bullet Bill */ power: boolean;
  shocked: boolean; /** just hit by an item */ hit: boolean;
  guard: "star" | "Bullet Bill" | "mega" | "respawning" | "cannon" | null;
}
/** Everyone in an offline race against CPUs */
export interface Field { me: number; racers: Racer[]; boxes: [number, number, number][]; /** stage of a blue shell chasing the player: 2 homing, 3 diving, 4 hovering, 5 exploding */ blue: number | null }

export interface Traffic { kinds: ("car" | "truck")[]; cars: number[] }

/** What a game reader provides. Add a platform by implementing this. */
export interface GameReader {
  /** null when there is no running race, or no new frame yet */
  read(): Sample | null;
  /** The ghost being raced, at the frame read() last returned. null when there is none */
  ghost?(): Sample | null;
  /** All racers at the last frame. Only in offline Grand Prix and VS against CPUs, otherwise null */
  field?(): Field | null;
  /** Cars and trucks that drive on the track: what each one is, and x, y, z of all of them at the last frame. Only in time trials */
  traffic?(): Traffic | null;
  status(): ReaderStatus;
  close(): void;
}
export type ReaderStatus = "no-game" | "menu" | "online" | "race";

export const BIT0 = { driftButton: 2, outOfBounds: 4, ground: 18, hop: 19 } as const;
export const BIT1 = { respawn: 1, inCannon: 4, trick: 6 } as const;
export const bit = (value: number, n: number): boolean => ((value >>> n) & 1) === 1;
