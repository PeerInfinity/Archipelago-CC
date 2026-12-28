# playthrough-trial: Seedling in the browser, in a cloud session (2026-12-28)

**Yes, this environment plays Seedling in the browser** (JS runtime): runs A and C played for their full 180 s.
**Run B did not start**, because of a bug in the walk tool and not because of the environment.
Shuffled items are therefore unmeasured. Measure only: no code was changed or repaired.

## Setup
- Base: `origin/main` at `f4be6c94038c53c8d8efc7102fd567e22903cc10`. Branch: the session's pinned `claude/…` branch.
- `session_bootstrap.sh --all`: worked, READY in **15 s**, all 11 submodules and 6 wasm build dirs OK, tree clean.
  The environment's setup script had already cached the venv, npm and Chromium (its status file says 73 s).
- 4 cores (Xeon 2.30 GHz), 15 GiB memory, no swap, 58 GB disk free. Python 3.13.18, node 22.24.0.
- Playwright 1.63.0, Chromium build 1243 (Chrome for Testing 159.0.8154.112).

## Results
| Run | Started | Checks | Walk | Whole command | Exit | Page errors |
|---|---|---|---|---|---|---|
| A original | yes | **5 of 48** | 180 s | 221 s | 0 | 0 uncaught; 1 console error (a 404) |
| B items shuffled | **no** | none | none | 3 s | 2 | no page opened |
| C entrances shuffled | yes | **4 of 48** | 180 s | 189 s | 1, as expected | 0 |

### A
    5/48, stop: entry 6 "Level 019 - Boss Key 0" in level_15__r1c9, cause: budget: the step's wait ran out (status "Sphere 2.2 → routing via \"level_15__r1c9 -> level_16__r1c1\" → level_19__r5c5 (6/48)") (transport js; walk 180 s, run 221 s)

- Collected, in order: the items of levels 10 (Sword), 11, 86, 17 and 36. The log has no refusals; it was still moving at the end.
- Against 2026-12-11 (5 of 48 in 180 s, older bot): **the same count**. One run each and a coarse count, so this shows
  neither a gain nor a loss in speed. The old log was not available here to compare times per check.
- The 404 is `seedling playthrough_textadventure.json`, a custom-data file the server does not have.

### B: did not start
    walk-seedling-whole-game: Generate.py failed for seed 2 (exit 0; frontend/presets/seedling_playthrough/AP_AP_01043188731678011336 missing)

- Generation itself succeeded. `walk-seedling-whole-game.mjs:172` puts `AP_` before the id, but `get_seed_id()` in
  `scripts/lib/seed_utils.py` already returns it with `AP_`. The tool looks for `AP_AP_…` and gives up.
- By reading the code, every seed except 1 takes this path, on any machine.
- **Its clean-up missed too**, for the same reason: `preset_files.json` was put back, but the untracked preset directory
  `AP_01043188731678011336` and its files in `output/` stayed. I deleted those by hand; the tree is clean.
- `B.log` is the command's console output, because the tool stopped before it opened its own log.

### C
`ROW J result`, without the long log:

    {"ms":180136,"reached":false,"status":"Sphere 1.7 → walking to \"Level 040 - Chest\" (5/48)","region":"level_40__r51c46","stats":{"restarts":0,"transitions":13,"legs":5},"timings":{"choices":5,"totalMs":5,"maxMs":2,"hypotheticals":0}}

- Checks, with the time each was first seen: Level 086 Chest (9 s), Level 010 Sword (60 s), Level 040 Totem Part 160,640
  (64 s), Level 039 Totem Part 72,40 (87 s).
- **It made no progress in the last 90 s.** From 89 s it stood at `Level 040 - Chest`, where the solver refused and was asked
  again after 8, 16 and 24 idle ticks. The refusals name the solver's own deadline and say they "may be the deadline's,
  not the room's". Whether a longer run gets past it, or a faster machine would, was not measured.

## Would a 90-minute run survive?
- The container did **not** restart: same boot id from before run A to after run C, about 10 minutes of uptime.
- Nothing seen here would stop 90 minutes, but **nothing longer than 4 minutes was tried**. Memory in use after C was
  519 MiB, and A's reported JS heap stayed at 190 MB.
- Limits to plan for: a foreground command is cut at 10 minutes, and a background one at 30 minutes unless its limit is
  raised (maximum 2 hours). The container is reclaimed when the session is idle, so push logs as they finish.
- This session's stop hook asks for a commit whenever a log is untracked, also during a run.
- The game can stop it first: C's `--stall-s` counts only an `error:` status, and C's status while stuck was "walking to".

## Changes to the logs
In A.log and B.log the absolute checkout path was cut to repo-relative paths. Nothing else was edited.
The server log had one `ConnectionResetError` (the browser dropped a request) while C's page loaded; C still booted and played.
