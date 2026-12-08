# seedling-hammer-lane-walk — the L104-leg beam lane walk (`BEAM_WALL_LANE`)

Slice `seedling-hammer-lane-walk` (planner `seedling-hammer-phase-planning-24`). ⚖ The user approved it on 2026-12-08:
*"L104 band lane walk (Recommended)"*. The brief: measure first; land any change behind a switch that stays OFF.
Landing needs the user's own OK, bound to the SHA (the planner asks).

## 1. Start SHA, head, branch

- **Base:** `hammer-stack-off7` @ `2ed5df5475` (acceptance md5 `391322d681b7aa0229d94b3f6906d024`, measured here).
- **Branch:** `claude/seedling-l104-lane-walk-ccxzgq`. Not rebased.
- **Commits:**
  - `af7db10e`: steps 1–2, the reproduction, the classification and the scripted lane walk (evidence only);
  - `f773625e`: the switch `BEAM_WALL_LANE` (OFF), its rows, the solver-surface census;
  - `a43b7781`: the ON/OFF phase sweeps of both legs, the game witness and the census (evidence);
  - then this report.
- **Head:** this report's commit (the chat message names its SHA).
- **Planner follow-ups:** none arrived during the session.

## 2. The answer first

**The switch is `BEAM_WALL_LANE`** (`SEEDLING_BEAM_WALL_LANE=1`, OFF by default). ⚠ Not the brief's
`SEEDLING_BEAM_LANE_WALK`: that name is already fidelity BEAMLANE's own switch, and it is ON by default (§8).

**The one thing to know first:** the "~2 px lane" is the **whole firing's** union. Per update the band leaves much
more room, and at most arrivals it stays on **one side** of the row's middle for the whole firing. So the far edge of
the row's floor is free for that whole firing.
- A walk that goes to that edge just before the firing, stays there while it fires, and otherwise walks its corridor,
  crosses the row.
- The row's edges are not walls. They are **lethal pit edges**: the planner's floor is centre-y 241..252, and the
  physics falls into a pit past 238.45 and 255 (`tools/phys.mjs`).

**Results at the page budget** (640, then 2560), over 180 arrival phases. The base is the state of the art:
set A + `PHASE_SERIES_PARTIAL` + the leg's axe switch.

| leg (key) | env | OFF | ON |
|---|---|---|---|
| `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144` | set A + `AXE_PARTIAL_STALL` + `PHASE_SERIES_PARTIAL` | 90/180 | **176/180**, all hitless, all ending in L102; 0 lost; 88 of the 90 OFF answers identical, the other 2 still solved hitless |
| `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64` | set A + `AXE_TURN_SIDE` + `PHASE_SERIES_PARTIAL` | 58/180 | **58/180, identical**: all 58 answers byte-identical, 0 lost, 0 gained. The wall lane is asked (up to 72 walks a solve) and never kept: `flyer@192,144` hits the walk at the row's doorstep (§8) |

- **Game:** GAME YES ×2 on wasm p4h (§6):
  - two solved L104-leg arrivals that OFF refuses (d=17, d=50);
  - one L102-leg arrival (d=60, whose plan is the same ON and OFF).
- **OFF identity:** the acceptance md5 is `391322d681b7aa0229d94b3f6906d024` at the base and with the switch in the
  tree (both measured).
- **No fidelity hand-over:** the model and the game agree at all three arrivals played.

## 3. The reproduction (measured)

Captures from the l103-axe evidence: `capture/req-A.jsonl.gz` (the L104 leg) and `capture/req-on9.jsonl.gz`, row 7
(the L102 leg). Env: `setA.txt`, plus per leg as in the table. Tools and outputs are in
`seedling-hammer-lane-walk-evidence/` (`README.md` there lists them).

### 3.1 The L104 leg's refusals (`sweep/l104-base.jsonl`)

At the page budget, **90/180** solve, all hitless (= beam-tower's 90). All **90** refusals are at
`beamtower@208,248`, on the page's deadline. Solved once more at budget 10240:

| class | arrivals |
|---|---|
| **cost**: solves hitless at 10240 | 32 |
| refused at 10240 too | 58 |

### 3.2 Lane exists / no lane (`tools/classify.mjs`, `sweep/l104-classify.txt`)

The beam fires 15 of every 62 visit ticks. Per update `u` of a firing, the band at `by` blocks centre-y
`[by-3, by+h+2]` (the 5 px box against the 4 px band). A firing has a **per-update lane** when every one of its updates
leaves free centre-y on the **same** side of the band, inside the row's floor (strict: the planner's 241..252).

The walk reaches the row's doorstep at visit tick ~297. A doorstep stall of 0..61 starts the ~100-tick crossing in
[297, 358]. An arrival is **lane exists** when some start in that range meets only firings that have a lane.

| class of the 90 refusals | arrivals |
|---|---|
| **lane exists** | **78** (50 refused at 10240 + 28 cost) |
| **no lane** | **12** (8 refused at 10240 + 4 cost): d = 17–19, 62–64, 107–109, 152–154 |

For the 12, every firing the crossing can meet has the band crossing the row's middle (`X` in the classify file).

### 3.3 The scripted lane walk (step 2, no solver code; `tools/lanewalk.mjs`, `tools/wallsteer.mjs`)

The walk is scripted as follows:
- the kept axe partial;
- the walk to the doorstep (104,232);
- a doorstep stall 0..61;
- the row `[[104,248],[200,248],[200,232]]`, walked by the solver's own `previewWalk` with the wall-side steer as its
  `steer`;
- the rest after a stall 0..40.

Every candidate is driven on a **fresh run**, and the run's own hits are the verdict.

| | clean arrival phases |
|---|---|
| the scripted lane walk | **168/180** (`sweep/lw-steer2.jsonl`): all 90 OFF-solved, and **78/90 refusals** |
| it fails on | exactly the 12 "no lane" arrivals, every one of the 62 doorstep stalls beamed |

98 of the 168 need no stall at all (`[0, 0]`). The geometric class and the scripted walk agree on all 180 arrivals.

Two first cuts failed, and both are kept as findings:
- **A fixed 30-tick look-ahead counted `beamtower@144,200`'s band**, 60 px above the row. That band is "firing" at
  x=200 too, so the walk never climbed out: 0/10.
- **The floor read at the waypoint's y** missed the row on a climb whose next waypoint is far above it (the solver's
  corridor goes on to (200,152)). Fixed by reading the player's own column when the waypoint's floor does not hold
  the player.

### 3.4 The L102 leg (`sweep/l102-base.jsonl`, `sweep/l102-classify.txt`)

The env is set A + `AXE_TURN_SIDE` + `PHASE_SERIES_PARTIAL`, and the capture is `req-on9`'s row 7
(`level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64`). At the page budget, **58/180** solve (= beam-tower's 58).

| refusal (page budget) | at 10240 | lane exists | no lane |
|---|---|---|---|
| beam (114) | **cost**: solves (64) | 54 | 10 |
| | refused at the beam (28) | 26 | 2 |
| | refused at the axe (22) | 22 | 0 |
| axe (8) | refused at the axe | 8 | 0 |

- **Geometric class:** the same test as §3.2, with the crossing's start in [259, 320]. 259 is the tick at which the
  PHASE arm meets the beam on this leg (the switch's rows).
- **No scripted sweep:** the scripted walk was run at d=0, 30 and 60 only, and §8 says why.

## 4. Design and change, OFF identity

**The switch:**
- **Name:** `BEAM_WALL_LANE` (`SEEDLING_BEAM_WALL_LANE=1`), new in `SOLVER_ENV_NAMES` after `SEEDLING_BEAM_LANE_WALK`.
- **Wrapper:** `withBeamWallLane(enabled, fn)`. The default is `false`.
- **Thread:** it is read inside `solveSegment`'s PHASE arm in solverBot. That is the page's **solve worker**, and node;
  no main-thread mapper reads it. A page turns it on with `?seedlingSolverEnv=SEEDLING_BEAM_WALL_LANE=1`.

**New module `frontend/modules/seedlingDemo/beamWallLane.js`:**
- the switch, its counts (`asked`, `kept`, `driven`, the last 32 rows) and the rung `BEAM_WALL_LANE_RUNG`;
  - `speed` 0.6 and `slack` 2 are BEAMLANE's crossing price;
  - `step` 0.25 is the floor's sampling;
  - `reach` 24 bounds the floor read;
  - `lookAhead` = ⌈2·reach/speed⌉ + slack, derived;
- `floorIntervalAt(floorFree, x, y)`: the walkable centre-y interval of a column;
- `wallSideOf(floor, zone, y)`: the floor edge a firing's zone never reaches;
- `beamWallLaneSteer(run, towers, clock, tolerance, wps, floorFree)`, `previewWalk`'s `steer`. Per tick:
  - **lane floor:** the waypoint's floor over the walk's x span (the player's own column when that floor does not
    hold the player);
  - **relevant firing:** the ongoing or next firing of a horizontal band that covers the player's x and meets the
    floor, read at the update that tests this tick's keys (`dangerMap.phaseBeamTowerAt`, the timeline the PHASE arm
    prices). Its zone is the union over its remaining updates;
  - **outside the zone, the waypoint across it:** walk plainly if the crossing clears the zone before the firing
    (the lead at `speed`), else hold;
  - **outside the zone, the waypoint inside it:** ride the floor's edge on the player's side when that edge is free,
    else cross to the far edge if there is time, else hold;
  - **inside the zone:** walk plainly while there is still time to reach the free edge, else go to it (the player's
    side when both are free);
  - **otherwise:** the waypoint.

**`solverBot.js`** (+55 lines, one call site in the PHASE arm, local hunks):
- one import;
- `wallWhy`, named in the refusal;
- the call site, after BEAMLANE's lane walk and before `phaseStall`. It runs when `BEAM_WALL_LANE.enabled`, no dodge
  is kept, the arm has not tripped, the walk is not axis-aligned, and every reason is a beam tower's beam. It previews
  the corridor with the steer after a stall where the walk stands: 0, then 1..89 by the PHASE rung's own `step`, with
  one deadline ask each;
- the first walk that is **clean** is kept. Clean means two things:
  - no danger on the segment's own probe;
  - no beam at its update-exact price: BEAMLANE's crossing rule.
- it is driven as a lane: its crossing is the walk's arrival;
- `driven` is counted.

**No progress partial.** A first cut kept BEAMLANE's progress rule, which keeps a walk whose first danger is not a
phase source. It fired at the axe, *before* the beam: the axe partial's own flow changed, d=100 was lost, and d=40's
plan replayed with a hit. A walk that meets an axe or a body stays the stall grid's question.

**The doorstep grid.** Without it, ON solved 154/180 (`sweep/l104-on-nogrid.jsonl`). With it, ON solves 176.

**OFF:** `BEAM_WALL_LANE.enabled` is false, so nothing is read, previewed or counted, and `wallWhy` stays null.

**No single-game constants:** nothing reads a level, a coordinate or a class name. The decision uses:
- the room's beam towers and the arm's visit clock;
- the planner's obstacle test as the floor;
- the corridor's waypoints;
- the PHASE rung's own `period` and `step`.

**Untouched:** `contactFidelity.js`, `levelRun.js`, `dangerMap.js`, `beamTower.js`, `botDriverV*.js`,
`flashPanel/*`, rules, AS3, wasm and gitlinks.

**OFF identity** (`node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum`):
- **base** `2ed5df5475`: `391322d681b7aa0229d94b3f6906d024`;
- **with the switch** (`f773625e`, the code commit): `391322d681b7aa0229d94b3f6906d024`. It was measured once more
  on the first cut. No solver code changed after `f773625e`.

**Regenerated:**
- `census-seedling-solver-surface.mjs --write`, then `--check`: **GREEN**, 382 rows.
- `generate-procgen-reference.mjs --check`: all match.
- `generate-docs-index.mjs --check`: current.
- No docs under `docs/json/developer/procgen/` were edited.

## 5. Rows and bounded vitest runs

**`frontend/modules/seedlingDemo/beamWallLane.test.js`** (default tier, 13 tests):
- the switch is OFF by default and named once in `SOLVER_ENV_NAMES`, beside BEAMLANE's;
- the wrapper sets and restores, also on a throw;
- the counts reset and keep 32 rows;
- the rung reuses BEAMLANE's price, and its look-ahead is derived;
- `floorIntervalAt`: the row, the `reach` bound, and an unwalkable y;
- `wallSideOf`: either edge, both free, none;
- the steer is null with no visit clock.

**`frontend/modules/seedlingDemo/hammerBeamWallLane.test.js`** (default tier, 3 tests):
- **Fixture:** the committed l103 fixture, arrival +17, which is a "no lane" arrival for the scripted doorstep walk
  and refused even at 10240 OFF. The env is `partialDodgeReprobe` + `AXE_PARTIAL_STALL` + `PHASE_SERIES_PARTIAL`.
- **OFF:** refused at `beamtower@208,248`; the switch is not asked.
- **ON:** solved `8a848a594637`, work ≤ 2560, `{ticks: 581, hits: 0, deaths: 0, level: 102}` on a fresh replay;
  kept 1, driven 1.

**Runs (bounded by path):**

| command | result |
|---|---|
| `npx vitest run …/beamWallLane.test.js …/hammerBeamWallLane.test.js …/solverEnvChannel.test.js scripts/procgen/seedlingDivergenceSolverEnv.test.js scripts/procgen/seedlingSolverSurface.test.js` | 5 files, **69 passed** (the surface row once more after `--write`: 36 passed) |
| `npx vitest run …/phaseSeriesPartial.test.js …/hammerPhaseSeriesPartial.test.js scripts/procgen/seedlingSolverSurface.test.js …/fidelityBeamLane.test.js` | 4 files, **60 passed** |
| `npx vitest run scripts/procgen/lintGateLabels.test.js` | **14 passed** |

- No unfiltered vitest and no pytest were run.
- The suite number is CI's: `node scripts/procgen/ci-vitest-summary.mjs f773625e…`. See §9.
- ⚠ **The train-tier dispatch is the planner's.** The slice touches solverBot, so its packet owes a dispatched
  train-tier run at the tip: `gh workflow run unittests_frontend.yml -R PeerInfinity/Archipelago-CC --ref
  claude/seedling-l104-lane-walk-ccxzgq -f train_only=true`.

## 6. Page play / game witness

Everything below ran on the wasm page `seedling_bot_ap_p4h`, in the headless logic-only channel, with the delivered
level set (`tools/play.mjs`, beam-tower's player, `GOAL_LEVEL=102`). Each tape is the solver's plan plus 20 idle
ticks (`tools/mktapeD.mjs`). Each tape was played twice; rows are in `game/`.

| tape | leg | env | game | ticks | contact ticks | end |
|---|---|---|---|---|---|---|
| `l104-wall-d17` | L104 | A + AXE_PARTIAL_STALL + PHASE_SERIES_PARTIAL + ON | **GAME YES ×2** | 601 | 0 | L102 (24,104) |
| `l104-wall-d50` | L104 | the same | **GAME YES ×2** | 650 | 0 | L102 (24,104) |

Both arrivals refuse OFF:
- d=17 is refused even at 10240;
- d=50 is refused at the page budget.

| tape | leg | env | game | ticks | contact ticks | end |
|---|---|---|---|---|---|---|
| `l102-wall-d60` | L102 | A + AXE_TURN_SIDE + PHASE_SERIES_PARTIAL + ON | **GAME YES ×2** | 681 | 0 | L104 (136,136) |

The L102-leg ON plan at d=60 is byte-identical to OFF's, and to beam-tower's `l102-series-ts-d60` tape (only the
tape's name differs). It was played again here on this branch. All 58 L102-leg ON answers equal beam-tower's.

No page sweep was run. The phase sweeps solve the captured request as the page solves it, at the page's budgets.

## 7. Census (by key)

**Leg list:** `node scripts/procgen/seedling-divergence-legs.mjs --out=…`, 896 legs (seed 1).

**Static census:** `tools/lane-census.mjs` → `lane-census.txt`. It uses beam-tower's corridor (`planWaypoints`, opts
`{}`), sampled every px. Each sample is checked against every horizontal band's any-phase reach (the band ± the bob's
span), and the planner's floor is read there.

| class | legs | meaning |
|---|---|---|
| one-band | **8** | a stretch inside exactly ONE band's reach whose floor is taller than the band's blocked span: a wall lane exists at some phase (the switch's shape; an upper bound) |
| clear | 10 | no band reach on the corridor |

There are no `one-band-tight` legs, and no legs whose only reach is band-to-band.

- **one-band:**
  - `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64` (measured, §2)
  - `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144` (measured, §2)
  - `level_104 <- in_L103_0_64 -> exit:out_teleporter_0_16`, `level_104 <- in_L105_224_64 ->
    exit:out_teleporter_144_128` (`beamtower@16,56`)
  - `level_105 <- in_L104_0_16 -> exit:out_teleporter_80_144`, `level_105 <- in_L106_256_0 ->
    exit:out_teleporter_224_64` (`beamtower@48,40`)
  - `level_107 <- in_L102_224_96 -> exit:out_teleporter_304_176`, `level_107 <- in_L108_0_32 ->
    exit:out_teleporter_0_48`. Both also have band-to-band stretches (BEAMLANE's lane, ON by default, 61/61 there per
    its own record).

**What the switch can move:**
- It is asked only where the PHASE arm meets a beam and BEAMLANE's lane walk is not kept.
- On a leg that solves OFF without that, ON is byte-identical: no preview is asked.
- On the 6 unmeasured one-band legs it can change an answer only where the arm already meets a beam. No sweep state
  for them was in hand here, so their gain is unmeasured. They are the candidates for the planner's next sweep.
- The two L103 legs are the only legs in this census where a refusal on the beam was reproduced:
  - the L104 leg moves 90 → 176;
  - the L102 leg is asked and never kept: 58 → 58, identical (the flyer, §8).

## 8. What the brief got wrong (measured)

- **The switch name.** `SEEDLING_BEAM_LANE_WALK` is already in `SOLVER_ENV_NAMES`: it is fidelity BEAMLANE's switch
  (`CONTACT_FIDELITY.beamLaneWalk`), **ON by default** since planning-12's flip. Adding it again would have turned
  BEAMLANE off with `=0` and on with `=1`. This slice's switch is `SEEDLING_BEAM_WALL_LANE`.
- **"~2 px gap between the band and the wall"** is the whole-firing union (beam-tower's `lanefree`), not the room per
  update.
  - Per update, at 168 of the 180 arrivals some firing the crossing can meet keeps the band on one side of the row's
    middle for the whole firing.
  - The free edge then has up to ~8 px (`l104-classify.txt`: e.g. `389:B8.1`).
  - The "wall" is a **lethal pit edge** (the physics falls past 238.45 and 255). A walk aimed past it falls: the
    first scripted cut died in the pit at tile (120,232) when it cut a corner.
- **"The current lane steer only works between two bands":** true in effect, and measured: BEAMLANE is ON in the base,
  runs on this leg, and its lane walk is beamed at every refusal (the refusal names it). A one-band lane has an
  open-ended interval, which BEAMLANE keeps at the waypoint's own y (`beamLaneSteer`'s `holdIn`/`nearest`). This slice
  adds the floor's edge as the other bound.
- **"The L102 leg needs AXE_TURN_SIDE + PHASE_SERIES_PARTIAL; 114 of its refusals are at the beam's deadline"**:
  measured, and true (§3.4). But those refusals are **not a lane question** for this walk.
  - At the row's doorstep (200,232), `flyer@192,144` hits the walk while it holds for a firing. It hits at the same
    tick whatever the stall: at d=0 the rows meet the flyer at (200.4, 233.8–235.5) on ticks 307–309 for every
    stall 0..89.
  - The band has a lane at most of those firings (102 of the 114 are "lane exists", `l102-classify.txt`), but the walk
    cannot wait at that doorstep for it.
  - The scripted walk agrees: from the doorstep, 50–62 of 62 stalls are hit by the flyer at d=0 and d=60.

## 9. Residue / hand-overs

- **Landing** needs the user's SHA-bound OK. The switch stays OFF.
- **The 4 L104-leg refusals left ON** (d = 11, 16, 101, 106) are refused at the beam on the page's deadline:
  - 2 of them (16, 106) are cost OFF;
  - all 4 are "lane exists" arrivals;
  - their wall-lane walks are met by `flyer@192,144` at the climb-out (x=200), or by the beam there.
- **The cost path is untouched.** ON spends up to 24 deadline asks (`phase-dodge`) per PHASE-arm visit, inside
  `solveSegment`'s PHASE arm: the function where `phaseStall` and the sibling `seedling-hammer-l104-cost` slice's
  budget work meet. No line is shared. ON solves 30 of the 32 L104-leg "cost" arrivals inside the page budget, so the
  two slices overlap on those arrivals, not in code.
- **The L102 leg** (122 refusals left, unchanged ON):
  - 114 are at the beam: 64 cost, 28 refused at 10240, 22 that move to the axe at 10240;
  - 8 are at the axe.
  - Its wall is `flyer@192,144` at the doorstep (200,232), which chases through walls and drops on a standing player.
    The candidates are a walk that does not stand there (enter the row early and ride the near edge), or a wait away
    from the flyer's column.
  - ON spends up to 72 deadline asks per solve there and loses nothing: 0 lost, 58/58 identical.
- **Train-tier dispatch:** owed at the tip (§5). It is the planner's to dispatch.
- **CI at `f773625e`** (run `48183284310`, `ci-vitest-summary.mjs`): suite 33351 passed, 1 failed; slow battery 494/494. The one red is `scripts/test/noHistoryInMain.test.js` naming this slice's own evidence files (`…-lane-walk-evidence/*`). That guard is by design for a `claude/*` slice branch: the planner copies the report and evidence to Archipelago-CC-history at harvest and `git rm`s them before landing. Every code row, `beamWallLane.test.js` and `hammerBeamWallLane.test.js` included, is green there. After harvest the same red will also name this report.
- **No whole-route walk** was run; the brief asks for none.
- **Cleanup:** the dev server this session started (`serve-nocache.py 8000`, PID 6318) was killed by its PID. The box
  lock was released by the player's exit. Every other file is in the scratchpad.
