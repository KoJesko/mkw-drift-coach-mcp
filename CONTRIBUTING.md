# Contributing

New strats, better timing, more tracks and more platforms are all welcome. You do not have to be able to do a strat yourself to add it: a recording of someone who can is enough.

## Fair play rules

This repo is for coaching only. A PR has to keep all of these true:

1. **Never online.** The coach stays silent in every online mode. New practice features name the offline modes they work in, and anything unknown counts as "no".
2. **Read only.** It never writes to the game, presses a button or drives for the player.
3. **Nothing hidden.** Only coach from what a player could see or hear. For example, never announce which item a CPU is holding.
4. **Say what it does.** If a cue could matter for a leaderboard or tournament, describe it in the README so people can check their rules.

## Set up

You need Linux, Node 20.3 or newer, and Wheel Wizard's native Retro Rewind build.

    npm install
    npm run build
    npm test
    npx tsx scripts/live.ts      # runs the coach without an MCP client

## Report a strat without writing code

Open an issue with:

- the track, vehicle and speed class (150cc or 200cc)
- what the strat is, where on the track it is, and how you know it worked
- a recording, if you have one

To record, run the coach and drive the strat, or watch a ghost replay that does it. Runs longer than 10 seconds are saved in `~/.local/share/mkw-drift-coach/runs/`. `npm run summary` shows the newest one. A run holds driving data only: stick, speed, position and checkpoints.

**Who may drive a recording:** recordings must be done by a human, or by an AI that was trained with machine learning in a highly restricted, reward-based environment. That environment must be available to the maintainers. This includes the ghosts you record. Say who or what drove it.

**Exception for failures:** using an AI driver in a non-restrictive environment is always allowed if it helps find a failure.

**Another exception:** I am open to AI use to help players use this MCP to coach themselves on how to perform an "impossible" shortcut that can potentially be pulled off. This must be done via a community effort and should not be done just because one person in the community wants to.

Please give all possible examples you can of failures. They show where the limit is between making it and missing it.

## Add a strat

1. **Record it.** Get at least one run where it works, and one where it fails if you can. Copy them to `fixtures/`.
2. **Detect it** in `src/detect.ts`, or in its own file if it is a bigger feature.
3. **Add the skill** to `src/plan.ts`, so players can turn it on per track.
4. **Add the cue** in `src/coach.ts` and its sound in `src/sounds.ts`. Voice clips go in `voice/`.
5. **Test it on the recordings.** The cue should come on the bad run and stay quiet on the good one.
6. **Drive it live.** Recordings do not show whether a cue comes too early, too late or too often.
7. **Update the README** cue table.

Take timing windows from recordings, not from guesses, and say how many tries they are based on. Learn from the reference run where you can, instead of writing in numbers for one track. Keep cues rare: a coach that never stops talking gets turned off.

## Add a platform

Dolphin is not supported yet and has additional latency, so using WiiCompiled is recommended for recording. Please use it if possible. Implement `GameReader` from `src/types.ts`; the rest of the code does not need to know where the data comes from. Only list a platform as supported once someone has driven with it.

## Using AI

AI development and debugging is encouraged here, including for logging strats you cannot do yourself. You are still responsible for what you submit:

- **Check its claims about the game.** Memory addresses, frame counts and rules need a source or a recording.
- **Run the tests and drive it** before opening the PR.
- **Say that you used AI**, and what you checked yourself.
- **Never publish made-up recordings** or results as real ones.

## Before you open a PR

- [ ] `npm run build`, `npm test` and `npm run smoke` all pass
- [ ] It follows the fair play rules above
- [ ] It says which track, vehicle and speed class it was tested on, and what was not tested
- [ ] There are no personal paths, names or accounts in the files

Contributions are released under the [MKW Drift Coach License](LICENSE): MIT with no-cheating and no-CTGP conditions.
