# playthrough-first-maze-runs: the bot plays three whole Seedling Maze games

Measure only: no code was changed, nothing was repaired.

## Setup

- Base: `origin/playthrough-results1` at `09afaa422a3505e5db3c8bf0e9c5aaf499a02120`.
- Branch: `claude/seedling-maze-playthrough-023ywa` (the harness pins this name; used in place of `playthrough-first-maze-runs`).
- `session_bootstrap.sh --all`: READY. Container: 4 CPUs, 15 GB of memory. Dev server on port 8000.
- Items world: Seedling Playthrough, seed 2 (`AP_01043188731678011336`). The preset and output files it made were removed again.
- Entrances world: `make-seedling-er-preset.mjs --check` said OK (matches a fresh build, seed 1, 50 exits moved), then `make-seedling-playthrough-maze.mjs`.
- The runs went one at a time, in the order below. The player ran with its defaults: budget 900 s, stall 120 s.

## Results

| mode | places | where it stopped | minutes | page errors |
|---|---|---|---|---|
| maze-items (seed 2) | 20 of 48 | level 89, on the way to the Chest in level 90 | 0.4 (26 s) | 0 |
| maze-er (seed 1) | 48 of 48 | finished | 1.1 (65 s) | 0 |
| maze | 48 of 48 | finished | 0.9 (51 s) | 0 |

Minutes are the player's own clock, loading included. Page errors are the `page error:` lines in the `.out`.

## The run that stopped

**maze-items**, the bot's words:

> error: level_89__r1c10 has no tile for exit "level_89__r1c10 -> level_89__r1c15" — the router picked a target the substrate cannot reach

It stopped right after the place `Level 089 - Feather`. The bot gave this error itself; no time limit ended the run.
The cause was not looked into. In `maze`, which has the same layout, the bot went from the Feather to the Chest in level 90
without this error.

## Restarts and repeated runs

None. Each mode was played once; the container did not restart.

## Clock limits

They did not matter: no stall and no budget end, and the longest run took 65 s of the 900 s. The `.out` files show no solve
cut at 300 s, and no whole run lasted that long.

## Notes on the files

- `commit` in the three JSON files differs (`09afaa422a`, `a5fbd6b0f5`, `b039e04e6d`) because each run was committed before the
  next began. Those commits add only files in `playthrough-runs/`; the code is that of the base SHA in all three.
- In the `.out` files the absolute repo path in the `result file:` line was cut to a repo-relative one. Nothing else was
  edited, and the JSON files are as the player wrote them.
