#!/usr/bin/env node
/** MCP server that coaches Mario Kart Wii driving live. stdio only: it has to run on the machine the game runs on. */
import { McpServer } from "@modelcontextprotocol/server"; import { serveStdio } from "@modelcontextprotocol/server/stdio"; import * as z from "zod/v4";
import { CUES } from "./coach.js"; import { learn } from "./corners.js"; import { PlanSchema, DEFAULT_PLAN } from "./plan.js"; import { gameReader } from "./reader/index.js";
import { notify } from "./notify.js"; import { earlyShare, eventsOf, review, speedClass, summarize } from "./review.js"; import { Session } from "./session.js"; import { Sounds } from "./sounds.js"; import { samePlace, Store } from "./store.js"; import type { Cut, Jump } from "./detect.js";

if (process.platform !== "linux" && process.platform !== "win32") { console.error("Only Linux and Windows with Wheel Wizard's native Retro Rewind build are supported so far."); process.exit(1); }
const store = new Store(), sounds = new Sounds(`${store.dir}/sounds`), session = new Session(await gameReader(), store, sounds);
session.onSummary = notify;
const json = (v: object) => ({ content: [{ type: "text" as const, text: JSON.stringify(v, null, 2) }], structuredContent: v as Record<string, unknown> });
const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const RunId = z.string().describe("Run id from mkw_list_runs, or 'last' for the newest").default("last");
const resolve = (id: string): string => { const r = id === "last" ? store.runIds()[0] : id; if (!r) throw new Error("No runs saved yet. Start the coach with mkw_start_coach and drive for at least 10 seconds."); return r; };
const status = () => {
  const p = session.place ? store.planFor(session.place) : null;
  return { coaching: session.running, game: session.running ? session.status() : "not watching", track: session.track, reference: session.reference?.name ?? null, ghost: session.ghost ? (session.ghost.known ? "racing a ghost it has studied" : "racing a new ghost, studying it now") : null, traffic: session.traffic, corners_known: Object.keys(session.reference?.need ?? {}).length,
    plan: session.plan ?? p?.plan ?? store.plans().default, cues_this_run: session.cues, last_saved_run: session.lastRun, problem: session.error ?? sounds.error };
};

function createServer(): McpServer {
  const server = new McpServer({ name: "mkw-drift-coach-mcp-server", version: "0.1.0" });
  server.registerTool("mkw_start_coach", { title: "Start live coach", description: "Start watching the game and playing live audio cues while the player drives. It also saves every run longer than 10 seconds, and studies the ghost being raced (or a replay being watched): after one full lap it knows that ghost, recognizes it next time and coaches toward it. Reads the game's memory only, never changes it, and stays silent in online races. Works before the game is open.", inputSchema: z.strictObject({}), annotations: WRITE },
    async () => { session.start(); return json(status()); });
  server.registerTool("mkw_stop_coach", { title: "Stop live coach", description: "Stop watching the game and stop all cues. Saves the run in progress.", inputSchema: z.strictObject({}), annotations: WRITE },
    async () => { session.stop(); return json(status()); });
  server.registerTool("mkw_status", { title: "Coach status", description: "Is the coach running, what the game is doing (no-game, menu, online, race), which plan and reference are active, and how often each cue has played this run. problem says what is wrong, if anything.", inputSchema: z.strictObject({}), annotations: READ },
    async () => json(status()));
  server.registerTool("mkw_test_cues", { title: "Play the cues", description: "Play cues out loud so the player can learn them. Without a cue, plays them all in the order returned.", inputSchema: z.strictObject({ cue: z.enum(CUES).optional().describe("One cue to play") }), annotations: WRITE },
    async ({ cue }) => { const list = cue ? [cue] : [...CUES], volume = store.plans().default.volume; list.forEach((c, i) => setTimeout(() => sounds.play(c, volume), i * 900)); return json({ playing: list, problem: sounds.error }); });
  server.registerTool("mkw_get_plans", { title: "Get plans", description: "Show the default plan and every track's own plan.", inputSchema: z.strictObject({}), annotations: READ }, async () => json(store.plans()));
  server.registerTool("mkw_set_plan", { title: "Set a practice plan", description: `Choose what to practice and how strict to be. Only the fields given change. Takes effect right away, even mid-race.

With track_name it applies to the track being driven, or the last one driven, and loads by itself there from now on. Without it, it changes the default for every track that has no plan.

Skills: soft (hold stick step 3-4; needs a reference with that corner), delay (pick the drift direction late in the hop), miniturbo (don't let go before it is charged), lowtrick (short air time on trick jumps; needs a reference), cut (did the shortcut count), line (steer tones in the left or right ear on the way into a cut, plus a mushroom cue; needs a reference that makes the cut on the same bike type).
dodge: in offline Grand Prix and VS races against CPUs, practice reading the map for shocks and dodging blue shells. After 30 seconds it says "map" when the last two racers pass item boxes, and beeps when one of them then uses nothing, because they may be holding a shock. It never knows or says what a CPU is holding, and never runs online.
traffic: in time trials on a track with traffic (Moonview Highway), warns about the next car on the player's own pace, early or late: "go left", "go right", "ease off", or "car" when no clear way was found. It learns the traffic from the first time trial there and needs a studied ghost in the same speed class for the line.
Examples: "ease up" -> strictness="easy". "On this track only soft drifts" -> track_name="Grumble Volcano", skills=["soft"].`,
    inputSchema: z.strictObject({ track_name: z.string().min(1).max(80).optional().describe("Name for the current track, e.g. 'GBA Bowser Castle 3'"), ...PlanSchema.partial().shape }), annotations: WRITE },
    async ({ track_name, ...change }) => {
      const all = store.plans(), edit = Object.fromEntries(Object.entries(change).filter(([, v]) => v !== undefined));
      if (!track_name) all.default = PlanSchema.parse({ ...all.default, ...edit });
      else {
        const last = store.runIds()[0], first = session.place ? null : last ? store.run(last)[0] : null, place = session.place ?? (first && { course: first.course, start: first.pos });
        if (!place) throw new Error("I don't know which track this is yet. Start the coach, drive the track for 10 seconds, then set its plan.");
        const old = all.tracks.find(t => samePlace(t, place));
        const plan = PlanSchema.parse({ ...(old?.plan ?? all.default ?? DEFAULT_PLAN), ...edit });
        if (old) { old.plan = plan; old.track = track_name; } else all.tracks.push({ track: track_name, ...place, plan });
      }
      store.savePlans(all); session.reload(); return json(all);
    });
  server.registerTool("mkw_list_runs", { title: "List runs", description: "List saved runs, newest first. Use mkw_review_run for the details of one.", inputSchema: z.strictObject({ limit: z.number().int().min(1).max(25).default(10), offset: z.number().int().min(0).default(0) }), annotations: READ },
    async ({ limit, offset }) => { const ids = store.runIds(), page = ids.slice(offset, offset + limit), next = offset + page.length;
      const runs = page.map(id => { const r = review(id, store.run(id)); return { run: id, course: r.course, speed_class: r.speed_class, seconds: r.seconds, ...(store.run(id)[0].replay ? { ghost_replay: true } : {}), laps: r.laps, drifts: r.drifts, mini_turbos: r.mini_turbos }; });
      return json({ total: ids.length, count: runs.length, offset, runs, has_more: next < ids.length, ...(next < ids.length ? { next_offset: next } : {}) }); });
  server.registerTool("mkw_review_run", { title: "Review a run", description: "Summary, advice and everything measured in one run: laps, soft drifts, delays, mini-turbos, trick air time, cuts and ultras. Give compare_to to get a second run (such as a ghost replay) next to it. Checkpoint numbers say where on the track. A counted ultra can still be slower than a normal lap, so compare lap times before praising it.",
    inputSchema: z.strictObject({ run_id: RunId, compare_to: z.string().optional().describe("Another run id, e.g. a recorded ghost") }), annotations: READ },
    async ({ run_id, compare_to }) => { const id = resolve(run_id); return json({ summary: summarize(store, id), run: review(id, store.run(id)), ...(compare_to ? { compared_with: review(compare_to, store.run(compare_to)) } : {}) }); });
  server.registerTool("mkw_wait_for_run", { title: "Wait for the run to end", description: "Wait until the player finishes or quits the current run, then return its summary: headline, what went well, and what to work on next. Pass that on to the player in plain words. If finished is false the player is still driving: call it again. Needs the coach running.",
    inputSchema: z.strictObject({ max_seconds: z.number().int().min(1).max(50).default(45).describe("How long to wait before returning") }), annotations: READ },
    async ({ max_seconds }, ctx) => {
      if (!session.running) throw new Error("The coach isn't running. Start it with mkw_start_coach first.");
      const old = session.summary, until = Date.now() + max_seconds * 1000;
      while (session.summary === old && Date.now() < until && !ctx.mcpReq.signal.aborted) await new Promise(r => setTimeout(r, 250));
      return json(session.summary === old ? { finished: false } : { finished: true, run: session.lastRun, track: session.track, summary: session.summary });
    });
  server.registerTool("mkw_use_as_reference", { title: "Use a run as the target", description: "Learn from a saved run how much stick each corner needs and how short each trick jump should be, then coach toward it. Ghosts are studied without this; use it to choose a target by hand, such as the player's own best run of 2+ laps. Corners where the laps disagree are left out. Replaces the earlier reference for the same track, vehicle and speed class.",
    inputSchema: z.strictObject({ run_id: RunId, name: z.string().min(1).max(80).describe("Name to show, e.g. 'expert ghost'") }), annotations: { ...WRITE, destructiveHint: true } },
    async ({ run_id, name }) => { const id = resolve(run_id), s = store.run(id), found = eventsOf(s), jumps = found.filter((e): e is Jump => e.type === "jump"), ref = learn(name, s, jumps, speedClass(s), found.filter((e): e is Cut => e.type === "cut")); ref.early = earlyShare(s);
      store.saveReference(ref); session.reload();
      return json({ reference: name, run: id, speed_class: ref.speedClass, corners_learned: Object.keys(ref.need).length, trick_jumps_learned: ref.jumps.length, cut_lines_learned: ref.approaches?.length ?? 0 }); });
  return server;
}
const quit = () => { session.stop(); process.exit(0); };
process.on("SIGINT", quit); process.on("SIGTERM", quit); process.stdin.on("end", quit);
serveStdio(createServer);
console.error("mkw-drift-coach-mcp-server running on stdio");
