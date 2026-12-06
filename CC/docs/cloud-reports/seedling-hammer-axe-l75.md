# seedling-hammer-axe-l75 — the L75 → L71 spinning-axe wall

Slice `seedling-hammer-axe-l75` (planner `seedling-hammer-phase-planning-22`). ⚖ Approved by the user on 2026-12-06: *"L75→L71 spinning-axe wall (Recommended)"*. Measure first, and land any change behind a switch that stays OFF. Landing needs the user's own OK, bound to the SHA.

## 1. Start SHA, head, branch

- **Start (base):** `hammer-stack-off6` @ `d98002615e3698a84916c321b356d0b0a35de65f`
- **Branch:** `claude/seedling-axe-wall-l75-dzlqbi`
- **Commits:**
  - `efeb3e68a1`: step 1 evidence (game witness)
  - `53ba0a4df3`: the switch, OFF
  - `8a69564ae5`: rows
  - then the census and this report
- **Head:** this report's commit. The chat message names its SHA.

## 2. The answer first

**A hitless crossing exists, and the solver now finds it behind `AXE_HUB_HUG` (OFF by default).**

- **On the game:** request A1 40:2 (boot L75 (64,16), goal `wasm-exit-75`, budget 2560) is refused under env set A (`c2ef30e8a5e6`). With `SEEDLING_AXE_HUB_HUG=1` added, it is **SOLVED: 330 ticks, 0 hits, 0 deaths** (`b4b4601eb777`). That plan plays on the wasm game (`seedling_bot_ap_p4h`, logic-only) as **GAME YES ×2 with 0 contact ticks**, ending in L71 (104,24).
- **Needed from set A:** of set A's 21 switches, only `SEEDLING_PARTIAL_DODGE_REPROBE` is needed (leave-one-out).
- **At base:** with no `SEEDLING_*` set, the arm is never reached. The base planner refuses earlier, at the lava (`9165c0424721`), with or without the switch.

**The rung that should have found it is the AXE arm's `dodge` (`axeStall`), backed by AXETIMING.** It missed for one structural reason:

- **The cause is the walker, not the search.** The walker must make a full stop at every waypoint (`waypointReached` → `hasArrived`: vx = vy = 0).
- **On L75 the corridor is a U round the hub,** and the axe turns the same way as the player, so the blade laps from behind:
  - with the stops, the walk spends **139 ticks** inside the blade's reach;
  - walking pass-through on the same corridor, it spends 108;
  - pass-through on a hub-hugging corridor, it spends 91.
- **The stalls can't help.** With the runners removed, the tile-centre corridor has 5/60 clean stalls (35–39) and the hub-hugging corridor 22/60. With the lava runners present, every stall over ~25 ticks is caught by a runner.
- **What the fix changes:** no stall of the planner's own corridor clears both the blade and the runners. The fix changes the corridor and the gait, not the stall search.

**Census:** the static census (87 axe-level legs) and a 9-leg ON/OFF page sweep (§7) find **no seed-1 divergence-sweep leg whose outcome the switch moves**. It is asked on one leg, `level_101__r4c2 <- in_L100_288_96 -> exit:out_stairsup_48_96`, which stays refused. The witness is a route request (A1 entry 40, *Level 079 - Darksuit*), not a sweep leg.

**OFF identity:** acceptance md5 is `391322d681b7aa0229d94b3f6906d024` at both base and head.

## 3. Reproduction

The captured requests are A1 entry 40 (`Level 079 - Darksuit`), requests 0/1/2, replayed in node with `replay-counts.mjs` (evidence `tools/`, outputs `replay/`). The `live` column is the page's own answer, and every replay reproduced it:

| request | env | budget | result | answer |
|---|---|---|---|---|
| 40:0 (`wasm-continue-exit-74`) | A | 640 | solved, 153 t, 0 hits | `9622d3f04f26` (= live) |
| 40:0 | base | 640 | refused: no corridor in L74 | `4ebe05e5bfa7` |
| 40:1 (`wasm-exit-75`) | A / base | 640 | refused: deadline at `walk` | `c2ef30e8a5e6` (= live) |
| 40:2 (`wasm-exit-75`) | A | 2560 | refused: deadline at `walk`, work 2564 | `c2ef30e8a5e6` (= live) |
| 40:2 | A | 40960 | **combat ladder EXHAUSTED**, work 5572 | `0f0ff46504cc` |
| 40:2 | base | 2560 / 40960 | refused: no corridor (A* start tile (2,3) in lava) | `9165c0424721` |

**The rungs at 40960** (40:2, set A, `replay/40-2-A-b40960.txt`). The danger is `spinningaxe@80,144` at (81.2,135.8):

- **avoid:** no admissible corridor with the 9 danger volumes forbidden (start tile (4,2) is under a lava chain).
- **dodge / `axeStall`:** no stall of 0..period−1 at the doorstep or the 7 earlier offsets (step 4) clears the blade (**1441 previews**).
- **dodge / chaser detour (bent via cells):** 60 candidate corridors through at most 2 via cells, out of 29 reachable; the 60-preview bound was spent, 320 of the 500 legs were planned, and 305 candidates were left unasked.
- **dodge / AXETIMING:** no stall of 0..59 at the doorstep (sample 75) × 10 phases of the dash chain [0,2,8,14] every 20 t crosses clean (**140 previews**).
- **time:** the aim is 184 px away, but the mover's measured upper bound is 48 px.
- **bait:** the room's live bodies are `lavarunner@8,112` and `lavarunner@104,64`; no removal admits a corridor.
- **kill:** there is no observable target.
- **narrow:** the pre-lapse strike walk is hit at (66.8,136.4).
- **forced-hit:** no forced hit is proven (37 fork steps).

**Why the dodge rungs miss** (scratch measurement tools, kept in evidence `tools/`: `walk.mjs`, `stalls.mjs`, `cross.mjs`):

- **The ladder asks at t62** from (66.46,47.64). The planner's corridor is `(56,136),(104,136),(104,168),(72,168),(72,184),(56,184),(56,216),(72,216),(72,232)`: a U round the hub at (88,152).
- **Ticks in reach** (blade 32 px from the hub), as walked by the solver's walker with a full stop at each waypoint:
  - planner corridor: 139;
  - hub-hugging corridor: 124.
- **Walked pass-through** (an intermediate waypoint counts as reached within tolerance, moving or not):
  - planner corridor: 108;
  - hub-hugging corridor: 91.
  - The full stops cost 31–33 ticks in reach.
- **Clean stalls with the runners removed** (`noaxe.mjs`): tile-centre corridor 5/60 (35–39); hub-hugging 22/60 (42–59, 0–3). The axe's own window opens only on the hugged, pass-through crossing.
- **With the runners present** (hug + pass-through, no entry shift): **0/1141** previews were clean, and ≈95% of the misses are a lava runner meeting the stall or walk in the one-tile column under the entry.
- **The runners are dodged by shifting the entry** 2–6 px across the approach leg. The tile centre is one stance of several the box fits.

## 4. Design and change, OFF identity

**The switch:**

- **Name:** `AXE_HUB_HUG` (`SEEDLING_AXE_HUB_HUG=1`), new in `SOLVER_ENV_NAMES`.
- **Wrapper:** `withAxeHubHug(enabled, fn)`. Default `false` (`AXE_HUB_HUG_DEFAULT`).
- **Thread:** the solve worker reads it, inside `solveSegmentUnder`'s AXE arm (solverBot), i.e. the page's solve worker and node. No main-thread mapper reads it. A page turns it on with `?seedlingSolverEnv=SEEDLING_AXE_HUB_HUG=1` (or the sweep's `--solver-env=`).

**The code:**

- **New module `frontend/modules/seedlingDemo/axeHubHug.js`.** Its pieces are pure apart from the caller's closures:
  - **`hubHugCorridor(wps, from, axes, clearLeg)`:** pulls each interior bend toward the hub, up to `maxPull` 16 px. A bend qualifies only when the point, the point before it and the point after it are all within blade + `hubMargin` of the same hub. The pull keeps `hubMargin` clear of the hub rect, and both legs must pass the planner's own leg test (`planLegClear` → `controllerPathClear`). It never moves the last point.
  - **`entryShifts`:** the first in-reach waypoint, shifted 0, ±2, ±4, ±6 px across its approach leg (each one leg-checked).
  - **`passThroughSteer`:** `previewWalk`'s existing opt-in `steer`. Intermediate waypoints are reached within tolerance; the last one keeps the full stop.
  - **`hubHugCrossing`:** for each candidate, a stall at the doorstep or one of `AXE_DODGE_RUNG.offsets` earlier offsets, of 0..period−1 ticks, previewed until the walk has left the reach. A crossing is certified only by the probe's own predicate over every danger (`probeSamples(samples, dangerExcept) === null`).
    - Stalls longer than the rest stall are first priced by the axe's own arithmetic (`axeHitsPlayer` on the visit clock), with no preview. This brings the witness from 1690 previews to 770.
    - Bound: `maxPreviews` 3600 plus the caller's `axe-dodge` deadline.
- **`solverBot.js`:** one import line and one block inserted ahead of the existing `axeStall` call in the AXE arm. It runs only when `!timing?.crossing && !tripped && AXE_HUB_HUG.enabled`. On a certified crossing:
  - it drives the samples up to the exit and records a `dodge` row (`hubHug: {stall, ticks, moved, entry}`);
  - a run hit refuses by name;
  - it returns `{ escalations }` so the walk re-plans from the far side, as AXETIMING does.
  - Otherwise the existing ladder runs unchanged.
- **Not changed:** no reformatting or renames. The constants are geometry: px of slack within a tile, and the model's own `SPINNING_AXE` reach and hub. No level, coordinate or class name is read.
- **Untouched files:** `contactFidelity.js`, `levelRun.js`, `dangerMap.js`, `botDriverV*.js`, `flashPanel/*`, rules, AS3, wasm and gitlinks.

**OFF identity:** `node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum`

- **base** `d98002615e` (a worktree): `391322d681b7aa0229d94b3f6906d024`
- **head** (the switch code, after the import fix in `53ba0a4df3`): `391322d681b7aa0229d94b3f6906d024`

**Regenerated:**

- `census-seedling-solver-surface.mjs --write`, then `--check` GREEN (376 rows). `axeHubHug.js` joins the family; its `SPINNING_AXE` import goes through the door `solverView.js`, after the first `--check` was RED on a direct `spinningAxe.js` import.
- `generate-procgen-reference.mjs` (`--check`: all match).
- `generate-docs-index.mjs` (`--check`: current).
- No docs under `docs/json/developer/procgen/` were edited.

## 5. Rows and bounded vitest runs

**Default tier, `frontend/modules/seedlingDemo/axeHubHug.test.js` (9 tests):**

- the switch is OFF by default and named once in `SOLVER_ENV_NAMES`;
- `withAxeHubHug` sets and restores, including on a throw;
- `hubHugCorridor` pulls only the interior bends, keeps the hub clearance, never moves the last point, and returns null when every leg is refused or nothing is an interior bend;
- `entryShifts` orders its shifts and drops a refused one;
- `passThroughSteer` treats intermediate and last waypoints differently.

**Train tier, `frontend/modules/seedlingDemo/hammerAxeHubHug.train.test.js` (3 tests).** The fixture is `fixtures/hammer-axe-l75/a1-40-2-request.json.gz`: request A1 40:2 unchanged, with only `partialDodgeReprobe` set (`withContactFidelity`):

- the fixture is the captured request (boot L75 (64,16), budget 2560);
- **OFF:** refused `c2ef30e8a5e6`, and the arm is never asked;
- **ON:** solved `b4b4601eb777`, work 2562 (the anytime meter's last step past 2560), 330 ticks, 0 hits, 0 deaths on a fresh replay, ≥ 1 crossing, stall `{at: 46, ticks: 22}`.

`scripts/test/train-shard-costs.json` gains the row (local, 10 s).

**Runs (bounded by path):**

| command | result |
|---|---|
| `npx vitest run frontend/modules/seedlingDemo/axeHubHug.test.js` | 1 file, 9 passed |
| `npx vitest run --config vitest.train.config.js frontend/modules/seedlingDemo/hammerAxeHubHug.train.test.js` | 1 file, 3 passed (10.4 s) |
| `npx vitest run frontend/modules/seedlingDemo/solverEnvChannel.test.js scripts/procgen/seedlingDivergenceSolverEnv.test.js frontend/modules/seedlingDemo/axeHubHug.test.js` | 3 files, 28 passed |
| `npx vitest run scripts/procgen/seedlingSolverSurface.test.js` | 1 file, 36 passed |
| `npx vitest run scripts/test/trainShardPlan.test.js` | 1 file, 21 passed |

No unfiltered vitest and no pytest were run. The suite number is CI's at the pushed SHA.

## 6. Page play / game witness

All of this ran on the wasm page `seedling_bot_ap_p4h` in the headless logic-only channel, using the delivered level set (the request's L75/L71 records equal it), via the evidence `play.mjs` (bulb-shove's player, with the verdict on reaching L71). Each tape was played twice.

| tape | what | game | ticks | contact ticks | end |
|---|---|---|---|---|---|
| `l75-axe-walk-s0` | model search (hug + doorstep stall 0) | GAME YES ×2 | 244 | 0 | L71 (104,24) |
| `l75-axe-walk-s2` | stall 2 | GAME YES ×2 | 251 | 0 | L71 (104,24) |
| `l75-axe-walk-s4-control` | stall 4 (the control) | hit | — | 212, first contact t200 at (65,179) | stayed in L75 |
| `solver-40-2-on-2560` | **the solver's ON plan, budget 2560** | **GAME YES ×2** | 330 | 0 | L71 (104,24) |
| `solver-40-2-on-10240` | the solver's ON plan, budget 10240 (`baec8795bd95`) | GAME YES ×2 | 308 | 0 | L71 (104,24) |

The model tracks the game to within 0.007 px (`tools/pxcmp.mjs`). The control's first contact is t200 in both the model and the game.

## 7. Census (by key)

**Leg list:** `node scripts/procgen/seedling-divergence-legs.mjs --out=…`, 896 legs (seed 1).

**Static census:** `leg-census.mjs`, output `leg-census.txt`. It covers every leg whose level holds a spinning axe: **87 legs**, in L48, L54, L61, L63, L71, L75, L98, L101 and L103. Each was checked with the planner's own corridor (`planWaypoints`, the goal's teleporter allowed) and `hubHugCorridor`:

| class | legs | meaning |
|---|---|---|
| PULL | 1 | the corridor enters a reach and an interior bend moves (the rung's geometric precondition) |
| reach | 6 | the corridor enters a reach, but there is no interior bend to pull |
| clear | 42 | the corridor never enters a reach |
| loc | 22 | location goal (no point to plan to here) |
| noplan | 16 | the static plan fails (start in lava/shield, pit goal, different component) |

- **PULL:** `level_101__r4c2 <- in_L100_288_96 -> exit:out_stairsup_48_96` (axe@80,224, 1 of 6 points moved).
- **reach:**
  - `level_61__r0c7 <- in_L60_160_80 -> exit:out_teleporter_112_0`
  - `level_61__r0c7 <- in_L62_48_304 -> exit:out_teleporter_0_160`
  - `level_71__r0c6 <- in_L75_64_224 -> exit:out_teleporter_224_304`
  - `level_71__r0c6 <- in_L80_32_0 -> exit:out_teleporter_96_0`
  - `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64`
  - `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144`
- **L75's two legs read `clear`** on the static world: `level_75__r0c4 <- in_L74_16_144 -> exit:out_teleporter_64_0` and `level_75__r13c3 <- in_L71_96_0 -> exit:out_teleporter_64_224`.
  - The witness corridor enters the reach only because of **live** state: lava chains grown by the arrival clock and the runners' positions. A static plan does not see them, so the static census is an upper bound for PULL and a lower bound for "enters reach on the run".

**Page sweep, measured.** The 7 PULL/reach legs plus L75's 2 legs (9 keys, `sweep/axe-keys.txt`) were run on the page with `probe-seedling-divergence-sweep.mjs`:

- page `seedling_bot_ap_p4h`, mode bare, one page;
- `--solver-env=` set A for OFF, and set A + `SEEDLING_AXE_HUB_HUG=1` for ON;
- every ON row is stamped with the switch.

Rows are in `sweep/sweep-{off,on}.jsonl.gz` and the comparison in `sweep/sweepcmp.mjs`.

| leg (key) | OFF | ON |
|---|---|---|
| `level_61__r0c7 <- in_L60_160_80 -> exit:out_teleporter_112_0` | done, 448 t, 0 hits (first ask refused at axe@64,144; retry at 2560 solved) | same |
| `level_61__r0c7 <- in_L62_48_304 -> exit:out_teleporter_0_160` | done, 330 t, 0 hits | same |
| `level_71__r0c6 <- in_L75_64_224 -> exit:out_teleporter_224_304` | done, 415 t, 0 hits | same |
| `level_71__r0c6 <- in_L80_32_0 -> exit:out_teleporter_96_0` | done, 414 t, 0 hits | same |
| `level_75__r0c4 <- in_L74_16_144 -> exit:out_teleporter_64_0` | done, 7 t | same |
| `level_75__r13c3 <- in_L71_96_0 -> exit:out_teleporter_64_224` | done, 6 t | same |
| **`level_101__r4c2 <- in_L100_288_96 -> exit:out_stairsup_48_96`** | refused: ladder EXHAUSTED on `spinningaxe@80,224`, dodge 286 previews | **refused, same verdict; dodge 916 previews** (the switch was asked and spent 630 previews finding no clean crossing) |
| `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64` | refused (deadline, beam tower) | refused, same; the lane-walk meet point differs (167.2 vs 172.6), see the caveat below |
| `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144` | refused (beam tower), dodge 1027 previews | identical |

**The switch moves no sweep leg's outcome.** It is asked on exactly one, L101's PULL leg, where the corridor's only qualifying bend gives no window.

⚠ **Caveat:** the two sweeps' seam times differ by 6–16 ticks on every leg (page timing, not the switch). Each row is therefore a separate arrival, and the L103 text difference is that arrival's (a beam-tower lane, not the axe arm, which never runs there).

## 8. What the brief got wrong

- **"Replay A1 40:2 under A and base."** At base the axe is never the obstacle: base refuses earlier (`9165c0424721`, the A* start tile is in lava at the ask). Only set A reaches the axe arm, and of A's 21 switches only `PARTIAL_DODGE_REPROBE` is needed (leave-one-out: PDR alone + switch solves `b4b4601eb777`; PDR alone OFF refuses `c2ef30e8a5e6`). The train row therefore sets PDR alone.
- **"Name the rung that should have found it."** No rung's search was too small, so a bigger budget does not help: at 40960, `axeStall` spent 1441 previews and AXETIMING 140. Every rung walks the planner's tile-centre corridor with a full stop at each waypoint, so the walk stays in the blade's reach longer than the window the runners leave. The fix had to change the corridor (hub-hug + entry shift) and the gait (pass-through).
- **"A census of seed-1 sweep legs the switch moves."** The witness is a route request (A1 entry 40, *Level 079 - Darksuit*: boot L75 (64,16) → exit 75), not a sweep leg. Its corridor depends on the arrival clock (the lava chains grow every 90 Game.time ticks), which a sweep leg does not reproduce. See §7.
- **Budget.** The ON answer at the page's 2560 reports work 2562. The anytime meter is checked between steps; the page's live 40:2 also reported 2564. This is not an overrun of the rung.

## 9. Residue / hand-overs

- **Landing** needs the user's SHA-bound OK. The switch stays OFF.
- **A whole-route witness ON** (A1 entry 40 played through, beyond L71) was not run; the brief says no whole-game walk. The leg's own plan is GAME YES ×2.
- **The static census's `noplan`, `loc` and `clear` rows** (78 legs; only L75's 2 `clear` legs were swept) are unmeasured on the page. A sweep with `--solver-env=<A>;SEEDLING_AXE_HUB_HUG=1` over all 87 axe-level keys (the B1 window: a dispatch, 20:00–21:30 Pacific) would close the census. `sweep/sweep-axe.sh` is the recipe.
- **L101's refusal** (`level_101__r4c2 <- in_L100_288_96 -> exit:out_stairsup_48_96`, `spinningaxe@80,224`, flyer@120,240, no sword, dashless) is the next axe wall. The hub-hug spends 630 previews there without a crossing. It was not diagnosed here (no node replay of its request).
- **`hubHugCorridor` pulls only interior bends.** The first design (pull every in-reach point) moved the approach into a runner's column. A corridor whose only in-reach point is its entry, as in the 6 `reach` legs, is not helped.
- **Cleanup:** the scratchpad base worktree was removed with `git worktree remove`, and the dev server this session started (PID 1220) was killed by PID.
