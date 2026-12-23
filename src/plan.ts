import * as z from "zod/v4";

export const SKILLS = ["soft", "delay", "miniturbo", "lowtrick", "cut", "line"] as const;
export type Skill = (typeof SKILLS)[number];

export const PlanSchema = z.object({
  skills: z.array(z.enum(SKILLS)).min(1).max(6).describe("Skills to coach. One at a time works best"),
  level: z.number().int().min(1).max(3).describe("Soft drift level: 1 accepts steps 3-5, 2 accepts 3-4, 3 wants step 3. Start at 1 on an Xbox or PlayStation stick"),
  strictness: z.enum(["easy", "normal", "strict"]).describe("easy: 3 misses in a row before a cue, normal: 2, strict: every miss"),
  find_the_spot: z.boolean().describe("Tick softly the whole time the stick is on step 3-4 in a drift"),
  praise: z.boolean().describe("Ding when a practiced skill goes well"),
  from_lap_percent: z.number().min(0).max(100).describe("Only coach from this point in the lap"),
  to_lap_percent: z.number().min(0).max(100).describe("Only coach up to this point in the lap"),
  dodge: z.boolean().describe("Practice dodging shocks and blue shells in offline Grand Prix and VS races against CPUs"),
  traffic: z.boolean().describe("In time trials on tracks with traffic (Moonview Highway), warn about the next car on your own pace"),
  ramps: z.boolean().describe("Before trick ramps, say \"straight\" or which way to aim when traffic is in the way, and ding when the jump leaves in the right direction"),
  volume: z.number().min(0).max(1)
});
export type Plan = z.infer<typeof PlanSchema>;
export const DEFAULT_PLAN: Plan = { skills: ["delay"], level: 1, strictness: "normal", find_the_spot: false, praise: true, from_lap_percent: 0, to_lap_percent: 100, dodge: true, traffic: true, ramps: true, volume: 0.9 };
