# playthrough-js-er-4x: whole-game run, JS runtime, stairs shuffled (js-er), game speed 4x

**Result: the bot reached 4 of 48 places and stopped in level 40, on the way out to level 43.**
The goal ("Level 115 - The Seed") was not reached. The solver refused the leg; no clock limit cut it off.

## Setup
- Base: `origin/playthrough-results1` at `d9416aaf9913d930b41d49487c218082daa37550`. The harness pins its own
  branch, so the work is on `claude/seedling-playthrough-measure-06hdc6`, started from that commit.
- `bash scripts/cloud/session_bootstrap.sh --all` ended READY. `--speed` is in the walker's `--help`.
- Container: 4 cores (Xeon, 2.10 GHz), 15 GB memory, node v22.24.0. Nothing else was running.
- Command: as given in the task, unchanged. No code was changed.

## Measurements
| What | Value |
|---|---|
| Mode | js-er (`seedling_er`), walk order `sphere-in-order`, seed 1 |
| Places reached | 4 of 48 |
| Places, in order | L10 Sword (11.4 s), L39 Totem Part 72,40 (20.2 s), L40 Totem Part 160,640 (25.4 s), L86 Chest (33.4 s) |
| Where it stopped | `level_40__r26c13`, exit to `level_43__r13c7` (heading for `level_19__r5c5`) |
| Play to the end of the session | 8.5 min (511 s) |
| Play to the refusal | 1.5 min (90.8 s); the other 420 s are the `--stall-s=420` wait |
| Restarts in the game (bot) | 0 (28 transitions, 5 legs) |
| Page errors | 0 |
| Boot retries | 0 |

## Game speed reached (asked: 4)
From `speedReached` in the `ROW` lines (6 samples; the log has no `[MEASURE …]` lines):
lowest 3.93, middle 4.00, highest 4.00.
Five samples fall in the first 34 s and the sixth is at the end, in the stall. None was taken during the
51 s solve, so the speed during a long solve is not known from this run.

## Time spent solving
The log tells this only in part. The status itself never says "solving"; the bot's log says when a solve starts,
not when it ends.
- The last leg (39.8 s to 90.8 s, 51.0 s) began with "solving…" and ended in the refusal, with no change of room or
  place between. That is about 56 % of the 90.8 s before the refusal, if all of it was solving.
- Before it, 39.8 s covered all solving and walking together; the split is not in the log.

## The bot's words at the stop (first 300 characters)
> error: level_40__r26c13: the bot cannot walk to exit "level_40__r26c13 -> level_43__r13c7" — the JS runtime's walk
> failed: the solver declined — solverBot(js-runtime-L40-exit) reach-pit (14,27)->L43 -> bait (bob@192,480) stance:
> the combat ladder is EXHAUSTED. The corridor passes through danger at (

The full text, with the reason each rung was refused, is in the `ROW J result` line of `js-er-4x.out`.

## Clock limits
- Solve limit (300 s): not reached; the refusal came after 51 s and names no time limit.
- Stall limit (420 s): it ended the session, but only after the bot was already sitting in its `error:` status.
- Budget (10800 s): not reached.

## Restarts and repeats
- The game was played once. No container restart during the run, no crash, no repeated run.
- A single run: it does not show whether the same refusal comes at another speed or on another try.

## Files
- `20261229T005704Z-js-er.json`: the result file as the probe wrote it, not edited.
- `js-er-4x.out`: the full log. One edit after the run: the container's checkout path was cut from the
  `INFO: result file:` line, to keep home paths out. The first commit of the log still has that line as printed.
