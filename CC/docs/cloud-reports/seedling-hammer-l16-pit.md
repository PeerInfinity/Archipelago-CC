# seedling-hammer-l16-pit — L16 pit tiles vs bob (measure, then a rung OFF)

Opus cloud slice. Planner: `seedling-hammer-phase-planning-23`. ⚖ The user, 2026-12-07: *"Measure other pit tiles
(Recommended)"*. Measure first; a rung only if a clear tile exists, switch OFF. No-hit logic.

## 1. SHAs

- **Start:** `23865d97a0` (`hammer-stack-off7`).
- **Branch:** `claude/seedling-l16-pit-measure-ovmvg4`.
- **Head:** the commit that carries this report. Before it: `47763251` (measurement evidence), `983601f1` (the rung),
  then two evidence commits.
- No planner follow-up arrived during the slice.

## 2. The answer first

- **The one thing to know first:** a clear landing exists. **4 of the 7 L16 pit tiles land clear of every bob**, in the
  model and in the wasm game (14/14 tapes agree):

  | Pit tile | exit id | L17 landing | verdict |
  |---|---|---|---|
  | (12,3) | `out_pit_7_2` | (120,40) | **hit** on the landing tick, `bob@96,32` (the route's tile) |
  | (12,4) | `out_pit_7_3` | (120,56) | **hit** during the bounce, 12 ticks before landing, `bob@96,32` |
  | (13,5) | `out_pit_8_4` | (136,72) | clear landing, **hit 8 idle ticks later**, `bob@112,80` |
  | (13,3) | `out_pit_8_2` | (136,40) | **clear**, and 60 idle ticks after |
  | (14,3) | `out_pit_9_2` | (152,40) | **clear**, and 60 idle ticks after |
  | (13,4) | `out_pit_8_3` | (136,56) | **clear**, and 60 idle ticks after |
  | (14,4) | `out_pit_9_3` | (152,56) | **clear**, and 60 idle ticks after |

- **The arrival phase never matters.** A pit fall builds a fresh L17 (`new Game`), so the bobs start from their spawns
  whatever tick the drop began, and the descent + bounce is a fixed 80 ticks with no input. Every phase I could keep
  valid (D = 1–96 idle ticks prepended) gives each tile the same verdict.
- **The first L17 keys cannot help** the hit tiles: input is dead from the fall edge to the landing, and the hit is on
  (12,3) the landing tick, on (12,4) during the bounce. Every one of the 9 key choices gives the same hit tick.
- **Switch:** `SEEDLING_PIT_LANDING_PICK` (`PIT_LANDING_PICK`, `pitLandingPick.js`), **OFF**. Worker thread (inside
  `solveSegment`); no main-thread mapper reads it.
- **ON:** survey step 24 (full route) **273 t / 1 hit → 311 t / 0 hits** (tile (14,3)); step 141 (route-only)
  **231 t / 1 hit → 291 t / 0 hits** (tile (14,3)). The page path (`solveAnytime`) ships 311 t / 0 hits for step 24.
  The wasm game plays both ON walks hitless, twice each.
- **OFF identity:** acceptance md5 `391322d681b7aa0229d94b3f6906d024` at the base and at the head.
- **A ruling the user may want:** ON, the solver reaches L17 through a **different pit exit** than the goal named (a
  goal for `out_pit_7_2` crosses by `out_pit_9_2`). The rung accepts a sibling only when its landing reaches the goal's
  own landing tile by a static tile path in L17; in the seed-1 playthrough preset all seven exits target region
  `level_17`. Whether a substitute exit is acceptable on the page (and under ER) is the user's call before any flip.

- **Whole route, ON** (`whole-route-on.txt`; OFF is CI's merged survey at off6, whose counts the hit-ship slice reproduced
  locally at this base):

  | Survey | OFF: solved / hits / hit steps | ON: solved / hits / hit steps | steps that changed |
  |---|---|---|---|
  | END full | 230/254 · 5 · 24, 206, 224 | 230/254 · **4** · 206, 224 | **only step 24**: 273 t/1 hit → 311 t/0 |
  | END route-only | 187/227 · 4 · 103, 141, 158 | 187/227 · **3** · 103, 158 | **only step 141**: 231 t/1 hit → 291 t/0 |

  No other step's verdict, tick count or hit count moves. Steps 206/224/103 (L82) and 158 (L22) are not pit landings;
  the page already ships those hitless (hit-ship § 2).

## 3. The reproduction (measured)

**Instrument.** A scratch loader (`seedling-hammer-l16-pit-evidence/tools/pitm-*.mjs`) rewrites the survey script in
memory, as the hit-ship slice's did; no repository file changes. Inside the survey's own step child (its staging, goals,
`makeRun`, `twoPassSolve`), for each of the seven tiles it:

1. solves the step with its `reach-pit` goal swapped to that tile (`twoPassSolve`, as the survey does);
2. replays the plan plus 60 idle ticks and records the fall edge, the L17 arrival, the landing, every bob at the landing
   and every model hit (`run.playerHits`);
3. **(work item 2)** cuts the plan at the L17 arrival and holds each of 9 key sets (idle, 4 directions, 4 diagonals) from
   there through 60 ticks after the landing;
4. **(phase)** prepends D idle ticks (D = 1–16, 20, 24, 32, 40, 48, 64, 96, 128) and replays the same plan open-loop;
5. writes the plan + 60 idle ticks as a tape for the game.

**The baseline (step 24, tile (12,3)), per tick** (`step24-baseline-trace.jsonl`): the fall edge is t175, the L17 swap
t194 at (120, −43), the descent and bounce run to t273, and through all of it `bob@96,32` walks from (104,40) toward the
player at ~0.2 px/tick: at the landing tick it stands at (114.2,30.4), and the landing at (120,40.23) bills the hit.
**The hit is on the landing tick, not the swap tick**: the player is not hit while falling.

**Table: tile × phase → hit/clear** (model; `step24-tiles.jsonl`, `step141-tiles.jsonl`, `tiles-summary.txt`):

| Tile | step 24: plan t / hit t | step 141: plan t / hit t | phases kept valid | 9 L17 key sets |
|---|---|---|---|---|
| (12,3) | 273 / **273** (landing) | 231 / **231** (landing) | all hit (24: D1–3, 24–96; 141: D1–96) | all hit at the landing |
| (12,4) | 291 / **279** (bounce) | 278 / **266** (bounce) | all hit | all hit at the same tick |
| (13,5) | 348 / clear; idle hit **356** | 331 / clear; idle hit **339** | all: clear landing, the same idle hit | 24: R/U/UR/DR clear; 141: L/R/U/UR/DL/DR clear |
| (13,3) | 385 / clear | 365 / clear | all clear | idle clear |
| (14,3) | 311 / clear | 291 / clear | all clear | idle clear |
| (13,4) | 335 / clear | 438 / clear | all clear | idle clear |
| (14,4) | 341 / clear | 320 / clear | all clear | idle clear |

- **Phase rows that are not a phase.** On step 24, D = 4–20 and 128 break the open-loop replay in L16 (an L16 enemy
  hits the delayed walk at t41+, and it leaves by another door or never arrives); on step 141, D = 128 throws in the
  model (`sandtrap@48,32`). Those rows measure the L16 walk, not the L17 arrival, and are left out of "kept valid".
- **The landing spots** are the rule: `fallDestination` = the pit tile's centre less the level's offset, snapped, so x
  steps 120/136/152 with the tile column and y 40/56/72 with the row. The bobs' spawns are `bob@96,32`, `bob@112,80`,
  `bob@80,64`; the clear tiles are the ones the bobs cannot reach in the 80 fixed ticks.

**Game witness.** `tools/game-hits.mjs` (the hit-ship slice's driver, its paths fixed) plays each tape on
`seedling_bot_ap_p4h/game.html` and records every rise of the game's own `hits` (`game-step24.jsonl`,
`game-step141.jsonl`). **14/14 tapes agree with the model on every hit tick, and on every clear tile**: 24 → (12,3)
273 + 317, (12,4) 279, (13,5) 356, the other four 0 hits; 141 → (12,3) 231 + 276, (12,4) 266, (13,5) 339, the other
four 0 hits.

## 4. Design + change, OFF identity

**`SEEDLING_PIT_LANDING_PICK`** (`PIT_LANDING_PICK`, OFF), `frontend/modules/seedlingDemo/pitLandingPick.js`; its
`withPitLandingPick(enabled, fn)`; the name in `solverEnvChannel`'s `SOLVER_ENV_NAMES`. **Thread:** the solve worker
(and node) — it is read inside `solveSegment`; no main-thread mapper decides, so `?seedlingSolverEnv=…` is the whole
page wiring.

**Where:** `solveSegment`'s `reach-pit` goal, one call site (`solverBot.js`: `if (PIT_LANDING_PICK.enabled && rewind)
execReachPitLandingPick(goal); else execReachPit(goal, goal);`) plus one new inner function beside `execReachPit`.

**What ON does:**
1. The goal's own pit, exactly as today (`execReachPit`).
2. If that attempt billed a hit **in the destination level** (`landingHits`) and the segment has a rewind (`forkRun`;
   both the survey's `twoPassSolve` and the worker's `solveFromTape` pass one), each **sibling** is tried from the same
   tick on the rewind (`rewind.to(t0)`): another pit tile of the level that `fallDestination` sends to the same level,
   nearest the goal tile first, at most `maxSiblings` = 8. The attempt is the goal's own executor with the sibling's
   tile; its records are cut and restored with the rewind.
3. **Acceptable** = the attempt solved, billed **no hit at all** from the rewind tick, ended in the destination level,
   and its landing reaches the goal's own landing tile by `planTilePath` in that level. Its **look-ahead** is then
   measured on a fork (`rewind.replay`): `settleTicks` = 60 idle ticks after the landing.
4. **Driven:** the acceptable sibling with a clear look-ahead first, then the fewest ticks, then the sibling order
   (`pickPitLanding`). It is re-driven on the live run and must reproduce its own tick count, or the goal's attempt
   stands. None acceptable: the goal's own attempt stands, as OFF.
5. The reach-pit record of a picked sibling carries `landingPick: {goal, hits, ownTicks, tried[], tile, ticks}`;
   `PIT_LANDING_PICK_COUNTS` counts `asked`, `tried`, `picked`.

No level id, coordinate or class name is read: the level's own pit tiles, its control block, the run's hit ledger, the
planner's tile path.

**OFF identity:** `node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum` = 
`391322d681b7aa0229d94b3f6906d024` at the base `23865d97a0` and at the head (measured after the rung, and again after
the look-ahead change).

## 5. Rows + bounded vitest runs

| Row | Result |
|---|---|
| OFF byte-identity (acceptance md5) | base = head = `391322d681b7aa0229d94b3f6906d024` |
| Survey step 24 (full, `--only=24`) ON | SOLVED **311 t, 0 hits** (OFF: 273 t, 1 hit) |
| Survey step 141 (route-only, `--only=141`) ON | SOLVED **291 t, 0 hits** (OFF: 231 t, 1 hit) |
| Step 24 through `solveAnytime` (the page's ladder) | OFF full 273 t / 1 hit; **ON full 311 t / 0 hits**, dashless 445 t / 0 (`anytime-step24.jsonl`) |
| GAME ×2 (p4h): the ON walks of steps 24 and 141 | **0 hits, finished in L17, both plays of both tapes** (`game-on-x2.jsonl`) |

**Bounded vitest** (by path only):
- `npx vitest run frontend/modules/seedlingDemo/pitLandingPick.test.js frontend/modules/seedlingDemo/solverEnvChannel.test.js`
  → 2 files, **17 passed** (the new file: 5 rows — defaults/env/channel name, the wrapper's restore, `pitLandingSiblings`,
  `landingHits`, `pickPitLanding`).
- `npx vitest run --config vitest.slow.config.js frontend/modules/seedlingDemo/pitLandingPick.slow.test.js` → 1 file,
  **3 passed**, 44 s. Witness: `r9-solve-15`'s staging booted in L16 at (232,88), goal `reach-pit (12,3)`:
  OFF lands hit by `bob@96,32` on the last tick; ON drives (14,4), 110 t, replay hitless, every sibling's verdict pinned
  ((12,4) refused for its hit, (13,5) ranked last for its look-ahead hit); a goal pit whose landing is clear ((14,4))
  asks nothing and its keys equal OFF's.
- `npx vitest run scripts/procgen/seedlingSolverSurface.test.js` → **36 passed**; `npx vitest run
  frontend/modules/procgenDocs/` → 8 files, **498 passed**.
- Regenerated + `--check` green: `census-seedling-solver-surface.mjs` (382 rows; `pitLandingPick.js` joins its file
  list), `generate-procgen-reference.mjs` (all 7 modules, 5 regions match), `generate-docs-index.mjs` (current).
- The suite number is CI's at the pushed SHA (ruling 52); not measured here.

## 6. Page play / game witness

- **The 14 measurement tapes** (7 tiles × steps 24, 141; plan + 60 idle ticks) on the p4h game: § 3, 14/14 agree.
- **The 2 ON walks** (survey steps 24 and 141 with the switch ON) on the p4h game, twice each: 0 hits, 311 / 291 ticks,
  ending in L17 — the model's own numbers.
- **Not played:** the page itself (`?seedlingSolverEnv=SEEDLING_PIT_LANDING_PICK=1`). The worker path was asked in
  node through `solveAnytime` (§ 5); no browser page solve was run.

## 7. Census (divergence-sweep legs, seed 1, by key)

The rung is asked only when the goal pit's own landing bills a hit in the destination level, so a leg moves only if its
goal is a pit whose landing is hit.

- **The trigger:** the rung is asked only when the goal pit's own segment bills a hit in the destination level. Per
  § 3 the verdict is per tile, whatever the approach, so per leg it is the goal tile's verdict.
- **Moved ON (4 legs):** the goal tiles whose segment bills a landing hit, `out_pit_7_2` (12,3, hit on the landing tick)
  and `out_pit_7_3` (12,4, hit in the bounce), from both arrivals:
  `level_16__r1c9 <- in_L15_144_16 ~> level_16__r1c1 -> exit:out_pit_7_2`, `… -> exit:out_pit_7_3`,
  `level_16__r1c9 <- in_L17_32_48 ~> level_16__r3c7 -> exit:out_pit_7_2`, `… -> exit:out_pit_7_3`.
- **Not moved (10 legs):** the same two arrivals to `out_pit_8_2`, `9_2`, `8_3` and `9_3` (clear landings, so the rung
  is not asked; the slow row's third case pins key-for-key identity there), and to `out_pit_8_4`. That last one's
  segment ends hitless and the hit comes 8 ticks after the landing, which is the next leg's question.
- **Elsewhere:** measured on the survey only. Over both whole-route surveys ON, the only steps that move are 24 and 141
  (§ 2). I did not measure the other pit legs of the sweep (L12, L30, L32, L40, L48, L56, L70, L71, L83, L84, L110 have
  pits). A synthetic per-tile census by booting on each pit was tried and dropped: the boot snaps the fall to other
  tiles, so it does not measure a tile. A sweep leg elsewhere moves only if its goal pit's landing bills a hit.
- The sweep's `roomHits` cannot show any of this (it samples the leg's own room only), so a sweep run ON shows the
  same 0 room hits; the change is visible in the plans' model hits and in the game's `hits` after the swap.

## 8. What the brief got wrong (measured)

- **"The player lands next to `bob@96,32`, which hits on the arrival tick."** The hit is on the **landing** tick, 79
  ticks after the L17 arrival (swap t194, landing t273 on step 24). The player falls from above the screen for 41
  ticks and bounces for 39; bob walks to the landing spot during them. This is also why no drop tick and no L17 key
  helps: L17 is rebuilt at the swap and the fall takes no input.
- **"Only `out_pit_7_2` (tile 12,3) was measured" / the hit-ship report's assumption "every pit tile lands at the same
  spot"**: each tile lands at its own spot (`fallDestination` snaps the tile's centre), 7 distinct spots; 4 are clear.
- **"Vary the arrival phase per tile":** measured, and it is not a variable for the landing (§ 3).
- **"Rows: survey step 24 hitless ON"**: met, and step 141 too.

## 9. Residue / hand-overs

- **For the user (before any flip):** ON delivers through a sibling pit exit, not the named one (§ 2). The rung's
  static-path check keeps it to the same place in L17; whether the page's region binding / ER logic accepts a substitute
  exit for a named one is a ruling, not measured here.
- **`out_pit_8_4` (13,5):** a clear landing, then `bob@112,80` 8 idle ticks later. That is the L17 leg's question
  (moving R/U/UR/DR on step 24 avoids it), and this rung does not ask it.
- **The open-loop phase replays** (D = 4–20, 128 on step 24) are L16 walk failures of a prepended idle, not landings;
  nothing to hand over.
- **Not run:** a page (browser) solve with the switch; the divergence sweep ON; a whole-game walk (not asked).
- **Scratch processes:** none left. The dev server I started (`serve-nocache.py`, port 8000, PID 1355) was stopped by PID.
  The ON route-only survey's output landed at `/on-end-ro.{json,log}` (an unset variable in my launch line); its step
  lines are in the evidence directory and both files were removed.
