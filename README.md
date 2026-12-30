# mkw-drift-coach-mcp

An MCP server that coaches your Mario Kart Wii driving **while you drive**: soft drifts, delayed drifts, mini-turbo timing, low tricks and cuts. It reads the running game's memory, never changes it, and stays silent in online races.

**Works with:** Wheel Wizard's native Retro Rewind build (PAL), on Linux or Windows. Tested on Linux with inside drifting bikes in time trials and battle mode. Outside drifting karts and bikes, inside drifting modded karts, and Dolphin are not tested yet. On Windows it was tested in a Moonview Highway time trial against a ghost, with live cues.

## Fair use

**This project does not condone cheating. It is for coaching only.** Use it in one of two ways:

- **Practice**, to learn a track, a line or a technique.
- **As an alternative to an alignment ghost**, in runs where the rules allow one.

**Using it on CTGP Revolution (CTGP-R) is prohibited.** That covers every mode, online and offline, including practice. CTGP is where world records are set, and those times need to be trusted. A coach giving live cues has no place there.

It does not run on CTGP today, so you would have to port it first. That means reading this section, doing weeks of memory reverse engineering, and breaking the license, all to get told when to let go of a drift. At that point you have put in more work than learning the drift would have taken, and you are still an asshole.

It gives live audio cues while you drive, so do not assume it is allowed. Before using it for a leaderboard time, a speedrun or a tournament, check the rules or ask a moderator. If it is not allowed, turn it off. It never drives for you or changes the game, and it stays silent in online races. Contributions have to follow the same rules: see the [fair play rules](CONTRIBUTING.md#fair-play-rules).

You are welcome to add and open PRs for other strats you find out about for coaching. AI development and debugging is encouraged in this repo, and should be used to help log strats you may not necessarily be able to do. See [CONTRIBUTING.md](CONTRIBUTING.md) for how.

The license requires this too: using this project to cheat, or using it on CTGP, breaks its terms.

If people abuse this MCP, **I will remove it from GitHub.** Please do not ruin that for me trying to help others play better. Using this is for teaching, not abusing the system.

## Setup

    npm install && npm run build

Then add it to any MCP client as a stdio server: `node /path/to/mkw-drift-coach-mcp/dist/index.js`

- **Linux** plays cues with `pw-play` (PipeWire) or `paplay` (PulseAudio) and shows run summaries with `notify-send`.
- **Windows** needs nothing else: it reads the game and plays cues through [koffi](https://koffi.dev) (installed with `npm install`; don't use `--omit=optional`), and shows run summaries as Windows notifications. Run the game normally, not as administrator, or the coach can't read it.

Runs, plans and your own sounds are kept in `~/.local/share/mkw-drift-coach` on Linux and `%LOCALAPPDATA%\mkw-drift-coach` on Windows. Set `MKW_COACH_DATA` to use another folder.

Ask for things like "start the coach", "on this track only coach soft drifts", "ease up", or "how did that run go?".

## Cues

| Sound | Cue | Meaning |
|---|---|---|
| high double ding | good | you did what you are practicing |
| one mid tone | softer | this corner needs less stick |
| falling pair | early | direction picked too soon after the hop |
| two equal tones | late | landed with no direction picked |
| long low tone | hold-it | let go just before the mini-turbo was ready |
| three falling tones | lower | that trick jump floated |
| three low tones | missed-it | the cut or ultra did not count |
| quiet tick | spot | the stick is on step 3-4 (find_the_spot) |
| tone in one ear | left / right | steer that way to line up with the cut |
| "3, 2, 1, now" | 3 2 1 now | countdown to the mushroom, for a cut or for your own mushroom spot |
| "abort" | abort | you are off the line: take the normal road |
| "flip" | flip | reverse the stick in the air, where the reference does |
| "go left" / "go right" | go-left / go-right | you are about to hit a car: that side is clear |
| "ease off" | ease | you are about to hit a car: slow down a little to let it pass |
| "car" | car | you are about to hit a car, and no clear way was found |
| "straight" | straight | trick ramp ahead: center the stick before you take off |
| "aim right" / "aim left" | aim-right / aim-left | trick ramp ahead, and straight on lands in traffic: leave the ramp a little to that side |
| "map" | map | the last two racers just passed item boxes: look at the map |
| sharp double beep | tell | one of them used nothing since, so it may be a shock |
| "blue" | blue | a blue shell is homing in on you |

To use a voice instead, put `<cue>.wav` files in the `sounds` folder of the data folder: `~/.local/share/mkw-drift-coach/sounds/` on Linux, `%LOCALAPPDATA%\mkw-drift-coach\sounds\` on Windows. On Windows the volume setting works on 8 or 16-bit PCM and float wavs; other wavs play at their own volume.

## Traffic (Moonview Highway)

Only in time trials. The cars and trucks there run on the race clock and are the same every time, in 150cc and 200cc. So your pace decides which ones you meet, and being too early can be as bad as being too late.

The first time trial with the coach running learns the traffic for as long as you stay in the race. Race a ghost there too, because its line shows the coach where the road goes. After that it works out where you will be on **your** pace, and warns you about the next car only. It predicts from what it learned earlier, not from the cars in the current race, and it goes quiet if the traffic does not match. Hit sizes were measured with Funky Kong on a Flame Runner. Turn it off with the `traffic` setting.

## Trick ramps

Where you land is decided by the direction you leave the ramp in, because steering in the air does almost nothing. The coach learns the big ramps from the ghost and tells you just before takeoff to go straight, or to aim to one side when straight on would land in traffic at your timing. So far this is only tested on the Moonview Highway ramp. Turn it off with the `ramps` setting.

## Mushroom timing

The coach can count "3, 2, 1, now" to a mushroom spot you choose, and the summary says how long before the next boost panels each mushroom ran out. There is no tool to set a spot yet: it is read from `mushrooms.json` in the data folder (see `MushroomSpot` in `src/mushroom.ts`). The countdown is tested on recorded runs, not yet in a live one.

## Shock and blue shell practice

Only in offline Grand Prix and VS races against CPUs. Never online, not even in online rooms with CPUs.

It teaches you to read the map. No shock can come from an item box in the first 30 seconds, so it ignores boxes until then. It works from what you could see yourself and never looks at what a CPU is holding, so a warning is a good guess, not a fact. The summary counts the shocks and blue shells you dodged. Turn it off with the `dodge` setting.

## After each run

Print the newest one yourself with `npm run summary`. A desktop notification sums up the run and gives one or two things to work on. Your MCP client gets the same summary from `mkw_wait_for_run` and `mkw_review_run`.

## Targets

Race a ghost, or watch its replay, with the coach running. After one full lap the coach has studied it: corners, trick jumps, cuts and mushroom timing. It recognizes that ghost about 6 seconds into the next race and coaches you toward it. On tracks without a plan of their own, it practices what the ghost does. You can also ask to use one of your own runs as the target. "softer" only speaks in corners where two laps of the target agree.

## Development

`npm test` replays recorded runs from `fixtures/`. `npm run smoke` checks the built server. `npx tsx scripts/live.ts` runs the coach without an MCP client. `npx tsx scripts/attach.ts [seconds]` shows what the reader sees in the running game.

## License

[MKW Drift Coach License](LICENSE): the MIT License plus two conditions: it may not be used to cheat, and it may not be used on CTGP Revolution. That makes it a custom license, not MIT.
