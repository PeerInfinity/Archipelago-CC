# playthrough-js-items-4x: the bot plays one whole Seedling game (JS, js-items) at 4x

**Result: 2 of 48 places reached. The bot stopped by itself after 30 s, on a refusal in level 6.**

## Setup
- Base: `origin/playthrough-results1` at `d9416aaf9913d930b41d49487c218082daa37550`.
- Branch: `claude/playthrough-js-items-4x-itgv4o` (the harness pins this name).
- `session_bootstrap.sh --all`: READY (30 s). Container: 4 cores, 15 GB. No code changed.
- Command: `walk-seedling-whole-game.mjs --runtime=js --seed=2 --speed=4 --budget-s=10800 --stall-s=300`.
- The tool generated seed 2 (`AP_01043188731678011336`) and put the tree back.

## The run
| | |
|---|---|
| Mode | js-items (items shuffled, original entrances), speed 4 |
| Reached | 2 of 48 (result JSON, `botChecked=2`; the page's own `checked` count says 3) |
| Next target | "Level 086 - Chest" (entry 3) |
| Stopped | level 6, on the way out to level 5 (`level_6 -> level_5__r1c5`) |
| Play to the end | 0.5 min (30 s in the JSON, t=31s in the last MEASURE line) |
| Page errors | 0 uncaught exceptions, 0 handler errors; 1 console error (a resource answered 404) |
| Game speed reached | lowest 4.00, middle 4.00, highest 4.00: only 3 samples (t=15, 30, 31 s) |

The in-app row reads PASSED; that only means that the measure ended, not that the game was finished.

## Time spent solving
- The 3 MEASURE status samples never said solving (two "routing via", one the error).
- The log has 18 live solve lines, each still at "solving… 0:00".
- The 17 finished solves name their own time: 782 ms in all, longest 217 ms. Refused solves log no time.
- So the finished solves took a small part of the 30 s; the share including refusals is not measured.

## The bot's words (first 300 characters)
> error: level_6: the bot cannot walk to exit "level_6 -> level_5__r1c5" — the JS runtime's walk failed: the solver declined — solverBot(js-runtime-L6-exit) reach-exit (32,0)->L5 -> bait (bob@112,48) stance: the combat ladder is EXHAUSTED. The corridor passes through danger at (161.9,33.1) — enemy:sa

- The log lists a refusal for every rung; among them: the player holds no shield and no sword.
- The live solve in level 6 was refused 5 times: once, then after 8, 16, 24 and 32 idle ticks.
- The solve-ahead had already refused the same level 6 exit from levels 9, 8 and 7.
- The bot had crossed level 6 earlier in the run (one finished solve, 294 ticks); the way back was refused.
- Whether 4x speed played a part is not known: this is one run, with no 1x run beside it.

## Restarts, repeats, clocks
- No container restart, no repeated run.
- Clock limits did not matter: no solve cut at 300 s, no stall, budget (3 h) barely touched.

## Files
- `20261229T004853Z-js-items.json`: as the tool wrote it.
- `js-items-4x.log`, `js-items-4x.out`: the container's absolute repo path was cut to repo-relative
  paths before the commit (no home paths in tracked files); nothing else in them was changed.
