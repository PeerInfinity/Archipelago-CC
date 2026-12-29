# playthrough-js-4x: one whole Seedling game by the bot, JS runtime, game speed 4x

Result: **45 of 48 places, stopped early** in level 101, on the way out to level 102. One run, measure only.

## Setup

- Commit played: `d9416aaf9913d930b41d49487c218082daa37550` (`origin/playthrough-results1`). The harness pinned the
  branch name `claude/playthrough-js-4x-measure-5hkn14`, used in place of `playthrough-js-4x`.
- `scripts/cloud/session_bootstrap.sh --all`: READY. Container: 4 CPUs, 15 GB memory, headless Chromium.
- Command: `walk-seedling-whole-game.mjs --runtime=js --seed=1 --speed=4 --budget-s=10800 --stall-s=300`; no other job ran.
- Files: `20261229T011109Z-js.json`, `js-4x.out`, `js-4x.log`. In the `.out` and the log, the checkout's absolute path
  was made repo-relative before the commit (3 lines); nothing else was changed. The JSON is as written.

## Result

| | |
|---|---|
| mode | `js`, seed 1 (original items), speed 4 asked |
| places reached | 45 of 48 (`finished: false`) |
| where it stopped | entry 46, "Level 109 - Firewand": `level_101__r4c9 -> level_102__r5c9` |
| Play to the end | 1330 s = 22.2 minutes (whole command 1372 s) |
| page errors | 0 uncaught, 0 event-bus handler errors; one console error, a 404 on a resource the log does not name |
| exit code | 0; the row reads PASSED, which is not the result (the script's header says so) |

The bot's words, cut to 300 characters:

> error: level_101__r4c9: the bot cannot walk to exit "level_101__r4c9 -> level_102__r5c9" — the JS runtime's walk
> failed: not reached within 1800 ticks — stalled at (286.5497474683058, 238.54974746830587); the planner said: no
> walkable tile path in level 101 from tile (18,15) to (9,6). The two are in d…

Further on, the message gives the solver's reason: `magicallockfire@112,48` is a FIRE MagicalLock, which only the Fire
Wand's shot opens, and "This run does not hold the Fire Wand". The place it was heading for is the Fire Wand itself.
The solver refused this exit at first and again when asked after 8, 16, 24 and 32 idle ticks; then the bot walked and
failed. Seven earlier goals (levels 20, 38, 40 twice, 40 to 43, 43 and 58) were also refused and asked again, and the
run got past all of them.
This run does not show whether the same stop happens at 1x.

## Game speed reached

`jsSpeedReached=` on the 88 `[MEASURE tick]` lines (one every 15 s; each is the rate over the last second):

| lowest | middle | highest |
|---|---|---|
| 1.32 (t=1155 s) | 4.00 | 4.25 (t=960 s) |

Five of 88 samples were under 3.5: 3.21 (750 s), 3.48 (810 s), 2.68 (825 s), 2.97 (1110 s), 1.32 (1155 s).
In four of the five the bot's status said "solving…"; the 825 s one did not. The container kept up with 4x nearly all the time.

## Time spent solving

- By the bot's status: 27 of 88 samples said "solving…", about 31 %. This is a coarse sample.
- By the log's own times: 263 solves were logged, 189.7 s in all, about 14 % of the 1330 s. Of these, 43 followed a
  "solve ahead: adopted" line (5.8 s) and 220 did not (183.9 s).
- The two do not agree, and the log does not say why. The second leaves out refused solves and anything between a solve's
  end and the status changing, so it is a lower bound.
- Longest solve: 23.4 s (`clear-tag`, level 40). Next: 10.2 s (level 40), 10.0 s (level 103).

## Restarts, repeats, clock limits

- Restarts: none. Repeated runs: none. The first run is the result.
- Solve cut at 300 s: none; the longest logged solve took 23.4 s.
- Stall window (300 s): not what ended the run; the bot reported an error itself.
- Budget (10800 s): not reached; 12 % used.
- Many "solved" lines say "full stopped at its deadline". That deadline
  counts work units, not time (`jsRuntimeSolver.js`: "the solver reads no clock"), and another pass still answered.
