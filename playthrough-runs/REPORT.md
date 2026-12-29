# playthrough-js-16x: one whole Seedling game by the bot (JS runtime, 16x)

**45 of 48 places, not finished.** It stopped after 10.7 minutes because the bot could not leave level 101
towards level 102. No clock limit ended it.

## Setup
- Base: `origin/playthrough-results1` at `d9416aaf9913d930b41d49487c218082daa37550`.
- Branch: `claude/playthrough-js-16x-t4mb1g` (the session pins this name; the brief's was `playthrough-js-16x`).
- `session_bootstrap.sh --all`: READY. Container: 4 cores, 15 GB. Nothing else was run on purpose beside the game.
- Command: exactly the one in the brief (seed 1, `--speed=16 --budget-s=10800 --stall-s=300`).

## Result
| | |
|---|---|
| Mode | `js`, seed 1 (original items) |
| Places reached | 45 of 48 |
| Next place | entry 46, "Level 109 - Firewand" |
| Stopped in | `level_101__r4c9`, at the exit to `level_102__r5c9` |
| Play to the end | 644 s = 10.7 min (whole command: 686 s) |
| Page errors | 0 uncaught exceptions, 0 event-bus handler errors, 1 console error (a 404 for a resource; the log does not name it) |
| Restarts, repeated runs | none; one run, played once |

The harness row reads PASSED. That is by design and says nothing about the game.

## The bot's words (first 300 characters)
> error: level_101__r4c9: the bot cannot walk to exit "level_101__r4c9 -> level_102__r5c9" — the JS runtime's walk
> failed: not reached within 1800 ticks — stalled at (286.5497474683058, 238.54974746830587); the planner said: no
> walkable tile path in level 101 from tile (18,15) to (9,6). The two are in different

Further on, the same message gives the solver's reason: `magicallockfire@112,48` is a lock that only the Fire Wand
opens, and "This run does not hold the Fire Wand". The Fire Wand is what the bot was on its way to fetch (entry 46).
It gave up "after 3 retries". Why this route was chosen was not looked into.

## Game speed reached
`jsSpeedReached=` on the 44 `[MEASURE …]` lines (43 ticks, 15 s apart, and the end line):

| lowest | middle | highest |
|---|---|---|
| 8.30 (at 405 s) | 16.00 | 17.47 (at 15 s) |

9 of the 44 samples are below 15; apart from the 8.30 they lie between 12.13 and 14.68. Each sample covers only
the last second before it, so this is not an average over the run.

## Time spent solving
The log allows two views, and they differ:
- **Status samples:** 26 of the 43 ticks (60 %) had "solving…" in the bot's status. Many show `0:00`, so a solve had
  only just begun. With 43 samples this is rough.
- **Solve times:** the 263 `solved …` lines add up to 165 s, which is 26 % of the 644 s. Solves that were declined or
  ran out of work have no such line, so they are missing from this sum. It was not checked whether some of these
  solves ran ahead of time while the game was moving.

The longest successful solve took 14.5 s. The longest "solving…" time seen in the status was 0:18.

## Did the clock limits matter?
- 300 s per solve: no, nothing came near it.
- 300 s stall: no. The run ended on the bot's own error.
- 3 hour budget: no, about 6 % of it was used.
- Not a clock, but a limit: the solver ran out of its *work* budget (640 units) in levels 22, 39, 40 (twice), 63 and
  74 and asked again with 2560. For "Level 040 - Boss Key 2" 2560 was not enough either; the bot re-entered the room
  and got the place later.

One run at 16x does not show how a run at 1x would go: the host's answers land on other game ticks.

## Files
- `20261229T005940Z-js.json`: the result, as the script wrote it.
- `js-16x.out`, `js-16x.log`: output and full log. One change was made after the run: the checkout's absolute path
  was cut out of both (3 lines), so paths in them are relative to the repo.
