# playthrough-first-runs: the bot plays three whole Seedling games (JS)

Measure only: no code was changed. No game was finished; all three stopped because the bot refused a walk.

## Setup

- Base: `origin/playthrough-results1` at `09afaa422a3505e5db3c8bf0e9c5aaf499a02120`.
- Branch: `claude/playthrough-first-runs-gy7ihc` (the name the harness pins), on that commit. The `commit` in the second
  and third JSON is a later commit of this branch; it differs from the base only by files in `playthrough-runs/`.
- `session_bootstrap.sh --all`: READY. Container: 4 cores (Xeon 2.10 GHz), 15 GB. One game at a time.

## Runs

| mode | seed | reached | where it stopped | minutes | page errors |
|---|---|---|---|---|---|
| js | 1 | 45 of 48 | level 101, way out to level 102 (after the Firewand in level 109) | 66.3 | 0 |
| js-items | 2 | 2 of 48 | level 6, way out to level 5 (after the Chest in level 86) | 1.9 | 0 |
| js-er | 1 | 4 of 48 | level 40, way out to level 43 (after a place in level 19) | 10.1 | 0 |

Page errors are uncaught exceptions. js and js-items also logged one console error each: a 404 for one resource.
Of js-er's 10.1 minutes, 7 are the wait for the stall limit: the bot had refused after 3.1 minutes.

## The bot's words (cut at 300 characters)

- **js**: `error: level_101__r4c9: the bot cannot walk to exit "level_101__r4c9 -> level_102__r5c9" — the JS runtime's walk
  failed: not reached within 1800 ticks — stalled at (286.5497474683058, 238.54974746830587); the planner said: no walkable
  tile path in level 101 from tile (18,15) to (9,6). The two are i…`
  Later in the same message: `magicallockfire@112,48 cannot be opened by this run […] This run does not hold the Fire Wand.`
  The place it was after is the Firewand itself.
- **js-items**: `error: level_6: the bot cannot walk to exit "level_6 -> level_5__r1c5" — the JS runtime's walk failed: the
  solver declined — solverBot(js-runtime-L6-exit) reach-exit (32,0)->L5 -> bait (bob@112,48) stance: the combat ladder is
  EXHAUSTED. The corridor passes through danger at (161.9,33.1) — enemy:sa…`
- **js-er**: `error: level_40__r26c13: the bot cannot walk to exit "level_40__r26c13 -> level_43__r13c7" — the JS runtime's
  walk failed: the solver declined — solverBot(js-runtime-L40-exit) reach-pit (14,27)->L43 -> bait (bob@192,480) stance: the
  combat ladder is EXHAUSTED. The corridor passes through danger at …`

## Restarts and repeated runs

- The container did not restart. No game was repeated because it stopped early.
- js-items was started twice. The first start died in `Generate.py` before any game was played
  (`js-items.attempt1.out`): the container's Python environment had `bsdiff4` 1.4.4 and `requirements.txt` pins 1.2.6, so
  `ModuleUpdate.py` asked a question nobody could answer. The likely cause: the bootstrap upgrades one requirements file at
  a time, and `worlds/tloz/requirements.txt` asks only for `>=1.2.2`. The bootstrap still said READY.
- Fix, in the container only: `pip install bsdiff4==1.2.6`. The second start generated the seed, played, and put the
  tree back. The js game ran before this fix; it generates no seed.

## Did the clock limits matter?

- Solve cut at 300 s: none seen. The longest completed solve in the logs is 20.4 s (js); 0.2 s in js-items. js-er logs no solve
  times, but only 57 s passed between entering its last room and the refusal.
- Stall: only js-er ended by it (420 s), after the refusal was already final. It cost time, not places.
- Budget (10800 s): never reached; the longest game used 3979 s.

## Reading the files

- `EXIT 0` and the row `PASSED` in js and js-items don't mean the game was finished; the JSON's `finished` is the answer.
  js-er's `EXIT 1` is the expected one for a goal not reached.
- In the `.log` and `.out` files the container's absolute paths were replaced by relative ones before the commit. The
  result JSONs are as the players wrote them.
