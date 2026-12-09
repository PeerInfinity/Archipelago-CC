# seedling-hammer-detour-cost — the DETOUR via-set cost

Slice `seedling-hammer-detour-cost` (planner `seedling-hammer-phase-planning-25`). ⚖ The user approved it on 2026-12-09:
*"(d) DETOUR via-set cost"*. The brief: measure first, then land any change behind a switch that stays OFF. Landing needs
the user's own OK, bound to the SHA (the planner asks).

## 1. Start SHA, head, branch

- **Base:** `hammer-stack-off7` @ `1fb6afad47fdd81173a14b07fc2b52833bf4fa8d`. Its acceptance md5 is
  `391322d681b7aa0229d94b3f6906d024`, measured here.
- **Branch:** `claude/seedling-hammer-detour-cost-cbclxq`. Not rebased.
- **Commits:**
  - `07ea560a`: the switch `DETOUR_LAZY_VIAS` (OFF), the rung rows and the solver-surface census;
  - `a9c61ccd`: the L103 solve row;
  - `e97ba772`: the evidence (`seedling-hammer-detour-cost-evidence/`);
  - this report (the head; the chat message names its SHA).
- **Planner follow-ups:** none arrived during the session.

## 2. The answer first

**The switch is `DETOUR_LAZY_VIAS`** (`SEEDLING_DETOUR_LAZY_VIAS=1`, OFF by default).

**The one thing to know first:** the via set is mostly cells the search never reaches, so the fix is not a bound. It is
**laziness**, and it changes no answer.
- Each build plans one leg to every lattice cell of the room: 379 cells in L103, only **56** of them reachable.
- The best-first search then answers after popping nodes whose straight-line bound covers about **106** of the 379.
- ON, each cell enters the heap as a lazy root at its straight-line bound (player → cell → aim) and is planned only
  when it reaches the top. The rung's 2-via extensions already work this way.
- A bound never overtakes the cost it bounds, so the search pops the same nodes in the same order. `planned` is
  charged for the whole set up front, so `maxPlanned` binds at the same node. A refusal plans the cells it never
  reached before counting, so its `why` and `bound` are the eager ones.
- **One unit still buys one planned leg (or one loop step), as OFF.** What a unit buys is unchanged, so this is not a
  recalibration (§4).

**Results at the page's budget** (640, then the held retry at 2560), 180 arrival phases, the brief's env +
`PHASE_DODGE_ASK_PER_PREVIEW`:

| leg (key) | env | OFF | ON |
|---|---|---|---|
| `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144` | set A + `AXE_PARTIAL_STALL` + `PHASE_SERIES_PARTIAL` | 116/180 | **130/180**, all hitless; 0 lost; the 116 OFF answers identical |
| `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64` | set A + `AXE_TURN_SIDE` + `PHASE_SERIES_PARTIAL` | 120/180 | **122/180**, all hitless; 0 lost; the 120 OFF answers identical |

- **The brief's 6** (d = 16, 19, 21 and their +90 twins) all solve at the page's budget: **2,713 → 1,894 units** each.
  8 more L104 phases solve too (d = 27–30 and twins, **3,529 → 2,437**). Each ships exactly the plan OFF ships at 10240
  (checked d = 16, 27, 29).
- **Game:** GAME YES ×2 on wasm p4h for two newly solved L104 arrivals, d = 16 and d = 27 (§6).
- **OFF identity:** acceptance md5 `391322d681b7aa0229d94b3f6906d024` at the base, at the head OFF, **and at the head
  with the switch ON**. An unbudgeted solve installs no deadline, and ON returns the eager search's object.
- **Wall time:** a solve takes the same wall time ON (d = 16: 7.0 s → 6.9 s; d = 27: 9.0 s → 8.8 s), so one unit costs
  more: ~2.6 ms OFF, ~3.5–3.8 ms ON on this loaded box. That is far inside `flash.md`'s "Pass deadlines" table (20–800
  ms per unit) (§3.3).

## 3. The reproduction (measured)

**Fixture:** `fixtures/hammer-l103-axe/l103-leg-request.json.gz`. It byte-equals request 1 of the l103-axe capture
`req-A.jsonl.gz` (l104-cost's `fxcheck.mjs`).

**Env** (`tools/env.sh`): `setA.txt` (which includes `PARTIAL_DODGE_REPROBE`), `AXE_PARTIAL_STALL`,
`PHASE_SERIES_PARTIAL` and `PHASE_DODGE_ASK_PER_PREVIEW`.

### 3.1 The 6 reproduce at the base

**Stage count** (l104-cost's `tools/stagecount.mjs`: one dashless pass with fine checkpoints and a counting
`shouldStop`). d = 16, 19, 21 each spend exactly what l104-cost measured:

| d | total | `phase-dodge` | `detour` | `axe-dodge` | `walk` |
|---|---|---|---|---|---|
| 16, 19, 21 OFF | **2,713** | 1,059 | 1,370 | 244 | 40 |
| 16, 19, 21 ON | **1,894** | 1,059 | **551** | 244 | 40 |

**Where `detour` goes OFF** (`measure/stage-off-d16.txt`):
- 1,137 are `deriveChaserDetour > fineDeadlineReached`, the one ask per cell of the three via-set builds;
- 233 are `deriveChaserDetour > deadlineReached`, its first ask and its loop.

The site sequence (`detour×381 … `) shows the builds. ON moves only that line; every other site is identical.

**The page sweep OFF** (`sweep/l104-off.jsonl`) is 116/180, as l104-cost measured with `PHASE_DODGE_ASK_PER_PREVIEW` on.

### 3.2 The census, before any code (`tools/detourcensus.mjs`, `tools/census-hook.patch`)

The patch was a measure-only, uncommitted hook in `deriveChaserDetour`. For each call it records the room cells, the
reachable vias and the popped nodes (est and sequence). It also records the answer's vias and their distance from the
straight corridor, and the wall time of the via-set build and of the loop. From those, `lazyRoots` counts the cells
whose straight-line bound is at most the last popped est: the roots a lazy via set has to plan.

**The L104 leg, d = 16** (three builds, unbudgeted):

| build | cells | reachable | pops | previews | answer's vias (px from the straight corridor) | lazyRoots | via set ms | loop ms |
|---|---|---|---|---|---|---|---|---|
| 1 | 379 | 56 | 104 | 27 | (104,216) 17, (104,184) 47 | 106 | 350 | 1,989 |
| 2 | 379 | 56 | 49 | 12 | (104,184) 47 | 106 | 364 | 744 |
| 3 | 379 | 56 | 77 | 19 | (104,184) 46 | 106 | 320 | 1,113 |

**The whole-route survey** (seed 1, `--through=end`, defaults; the hook loaded into every step child,
`survey/census-full.log`):

| step | level | goal | cells | reachable | DETOUR | lazyRoots | via set ms |
|---|---|---|---|---|---|---|---|
| 56 | L48 | pit@176,48 → L49 | 399 | 100 | answer, vias 4 / 7 px off the corridor | 33 | 2,109 |
| 87 | L88 | teleporter@32,0 → L87 | 299 | 133 | refused, `maxPlanned` | 60 | 883 |
| 90 | L91 | teleporter@16,144 → L89 | 199 | 56 | refused, `maxPlanned` | 67 | 290 |
| 124, 183, 214 | L61 | teleporter@224,96 → L63 | 224 | 39 | answer, vias 5 / 28 px | 41 | 251–480 |
| 193 | L72 | teleporter@176,0 → L73 | 359 | 78 | answer, 1 via 5 px | 20 | 2,919 |
| 196 | L75 | teleporter@64,224 → L71 | 149 | 29 | answer, 1 via 0 px | 13 | 317 |
| 234 | L101 | stairsup@48,96 → L102 | 459 | 66 | refused `maxPlanned`, then answer (30 px) | 71 / 50 | 390 / 249 |
| 236 | L103 | teleporter@0,64 → L104 | 379 | 56 | refused, `maxPlanned` | 61 | 686 |
| 240 | L101 | stairsup@144,96 → L102 | 459 | 66 | refused, `maxPlanned` | 103 | 504 |

The route-only survey has the same builds at its own step numbers (`survey/census-ro.log`).

**What the census says:**
- **Reachable cells are a minority:** 14–44 % of the room.
- **The kept detour hugs the corridor:** its vias are 0–47 px off the straight line.
- **An answering build reaches 6–28 % of the cells** (lazyRoots over cells). The rest of its via set is spent on cells no node ever reaches.
- **A refusing build** (5 of the 12, all on `maxPlanned`, the loop running to 500 legs) has to finish the set either
  way, because its `why` counts it.
- **The units are cheap:** a via-set ask is ~0.5–8 ms of planning (the via set took 250–2,900 ms in total).

**The cuts weighed:**
- **A via set bounded to the corridor's neighbourhood.** It would change answers: L101's kept via is 30 px out, and the
  L104 one 47 px. The bound would be a new calibrated distance in every room.
- **One ask per K planned legs.** The answers are the same, but a unit then buys K legs in DETOUR and one elsewhere: a
  recalibration of every room's DETOUR.
- **Lazy roots.** The same answers, the same unit, and work skipped only where nothing needed it. **Built.**

### 3.3 What one unit costs (`tools/timeit.mjs`, one `solveAnytime` after a warm-up)

Two surveys ran on the 4-core box at the same time, so the ms are loaded, but OFF and ON were measured back to back:

| d | OFF @2560 | OFF @10240 | ON @2560 | ON @10240 |
|---|---|---|---|---|
| 16 | refused, 2,563 u, 6.7 s (2.61 ms/u) | solved, 2,713 u, 7.0 s (2.59) | **solved, 1,894 u, 7.2 s (3.80)** | the same, 6.9 s |
| 27 | refused, 2,563 u, 6.5 s (2.55) | solved, 3,529 u, 9.0 s (2.55) | **solved, 2,437 u, 8.5 s (3.48)** | the same, 8.8 s |
| 0 | solved, 289 u, 1.9 s | the same | solved, 289 u, 1.8 s (the same answer) | the same |

- The solve does the same planning work minus the skipped cells, so its wall time does not grow.
- The units it drops were the cheapest ones (one cheap or failing `planWaypoints` each), so ms per unit rises by ~40 %.
- Even so, a unit stays 5× under the calibration table's cheapest row (20 ms).

## 4. Design and change, OFF identity

**The switch:**
- **Name:** `DETOUR_LAZY_VIAS` (`SEEDLING_DETOUR_LAZY_VIAS=1`). It is new in `SOLVER_ENV_NAMES`, before
  `SEEDLING_DETOUR_VIA_BOUND`.
- **Wrapper:** `withDetourLazyVias(enabled, fn)`. The default is `false`, and only `true` turns it on.
- **Counts:** `counts` = `{calls, cells, planned, settled}`, an instrument read by nothing that decides.
- **Thread:** it is read inside `deriveChaserDetour` in solverBot, i.e. the page's **solve worker** and node. No
  main-thread mapper reads it. A page turns it on with `?seedlingSolverEnv=SEEDLING_DETOUR_LAZY_VIAS=1`.

**The code:**
- **New module `frontend/modules/seedlingDemo/detourLazyVias.js`:** the switch, its default, its counts, the wrapper and
  `LAZY_ROOT_SLACK` (1e-6 px). The slack is a float tolerance that keeps a straight-line root strictly below its exact
  cost; it is not a game value.
- **`solverBot.js`** (+1 import, +5 lines at the one call site, + one new function after `deriveChaserDetour`; no line of
  the eager search changed):
  - The call site comes after the rung's first `detour` ask and its `DETOUR_VIA_BOUND` check:
    `if (DETOUR_LAZY_VIAS.enabled) return deriveChaserDetourLazyVias(…)`.
  - The new function `deriveChaserDetourLazyVias` keeps the rung's own order, heap, costs and loop body, with three
    differences:
    - **Lazy roots:** each cell is pushed as a root at `hypot(from, c) + hypot(c, aim) − slack`. Popped, it is planned
      (one `fineDeadlineReached('detour')`, the unit OFF asks per cell) and re-pushed at its planned cost when the walk
      can plan to it.
    - **Extensions:** they are pushed for every cell. When one reaches the top, its last cell is asked about first;
      a cell the walk cannot plan to drops it without the loop's own ask. The eager search pushes extensions only to
      plannable cells, so the nodes left are exactly the eager search's, and each gets the loop's `deadlineReached`
      and work as there.
    - **The counts:** `planned` starts at the whole via set. On a refusal the unreached cells are planned before
      `vias`, `unasked` and `bound` are counted.
- **Why the order is the same:** the planner's corridor ends exactly on its goal (`planWaypoints`' last point is
  `to`), so the triangle inequality makes the straight line a lower bound. With the slack, a root pops before any node
  its planned cost would follow. Ties keep the rung's own comparator, a total order.
- **Untouched:** the PHASE arm's asks (`PHASE_DODGE_ASK_PER_PREVIEW` is in the base), the lane walk, the flyer, fidelity's
  model files, `botDriverV*.js`, `flashPanel/*`, rules, AS3, wasm and gitlinks.
- **No single-game constants:** nothing reads a level, a coordinate or a class name.

**OFF identity** (`node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum`):

| tree | md5 |
|---|---|
| base `1fb6afad47` | `391322d681b7aa0229d94b3f6906d024` |
| head (`07ea560a` code), OFF | `391322d681b7aa0229d94b3f6906d024` |
| head, `SEEDLING_DETOUR_LAZY_VIAS=1` | `391322d681b7aa0229d94b3f6906d024` |

**Regenerated:**
- `census-seedling-solver-surface.mjs --write`, then `--check`: **GREEN**, 382 rows (the new import).
- `generate-procgen-reference.mjs`, then `--check`: all match.
- `generate-docs-index.mjs`, then `--check`: current.
- No docs under `docs/json/developer/procgen/` were edited.

## 5. Rows and bounded vitest runs

**`frontend/modules/seedlingDemo/detourLazyVias.test.js`** (default tier, 7 tests):
- the switch is OFF by default and named once in `SOLVER_ENV_NAMES`; the wrapper sets and restores, also on a throw and
  after a promise;
- the run is the l103 fixture's arrival (L103 at 24,72);
- `deriveChaserDetour` OFF vs ON with synthetic `certify` answers (an answer, a dry open set, the `maxPlanned` bound,
  and the `maxPreviews` bound with and without a plannable tail). Each case asserts the same returned object, the same
  corridors asked of `certify` in the same order, and the ON counts: an answer plans **21 of 379** cells.
- Measure-only (`tools/rungeq.mjs`): 24 of 24 such cases identical across 3 aims.

**`frontend/modules/seedlingDemo/hammerDetourLazyVias.test.js`** (default tier, 4 tests). The fixture is at arrival +16,
with env `partialDodgeReprobe` + `AXE_PARTIAL_STALL` + `PHASE_SERIES_PARTIAL` + `PHASE_DODGE_ASK_PER_PREVIEW`:
- the fixture is the captured request;
- **OFF @2560:** refused on the DEADLINE, work > 2560;
- **ON @2560:** solved `24a44ce29437`, **1,894** units, `{ticks: 887, hits: 0, deaths: 0, level: 102}` on a fresh replay;
- **unbudgeted:** byte-identical ON and OFF, both `24a44ce29437`.

**Runs (bounded by path):**

| command | result |
|---|---|
| `npx vitest run …/detourLazyVias.test.js` | 1 file, **7 passed** |
| `npx vitest run …/hammerDetourLazyVias.test.js` | 1 file, **4 passed** |
| `npx vitest run …/solverEnvChannel.test.js scripts/procgen/seedlingDivergenceSolverEnv.test.js scripts/procgen/seedlingSolverSurface.test.js` | 3 files, **55 passed** |
| `npx vitest run …/hammerPhaseDodgeAskPerPreview.test.js …/hammerPitWest.test.js …/fidelityL14.test.js` (DETOUR and its neighbours) | 3 files, **14 passed** |

- No unfiltered vitest and no pytest were run.
- **The suite number is CI's:** `node scripts/procgen/ci-vitest-summary.mjs <head>`.
- **The slice touches solverBot**, so its packet owes a dispatched train-tier run at the tip:
  `gh workflow run unittests_frontend.yml -R PeerInfinity/Archipelago-CC --ref claude/seedling-hammer-detour-cost-cbclxq
  -f train_only=true`. It was not dispatched from here; the dispatch is the planner's, as in l104-cost (whose REST
  dispatch answered 403).

## 6. Page play / game witness

Everything below ran on the wasm page `seedling_bot_ap_p4h`, in the headless logic-only channel, under the box lock
(`tools/play.mjs`, l104-cost's player, unchanged but for the lock's name, `GOAL_LEVEL=102`). Each tape is the solver's
plan **at the page's 2560**, switch ON (`tools/mktapeD.mjs`, REQ 1), plus 20 idle ticks. Both arrivals refuse OFF at
2560. Rows are in `game/*.game{1,2}.json`.

| tape | leg | env | game | ticks | contact ticks | end |
|---|---|---|---|---|---|---|
| `l104-lazy-d16` | L104 | the brief's env + ON | **GAME YES ×2** | 907 | 0 | L102 (24,104) |
| `l104-lazy-d27` | the same | the same | **GAME YES ×2** | 1,012 | 0 | L102 (24,104) |

The dev server this session started (`serve-nocache.py 8000`, PID 13701) was killed by its PID after the witness.

## 7. Census (by key)

**What the switch can move:** a budgeted solve that enters DETOUR. That means `deriveChaserDetour` past its first ask
and past `DETOUR_VIA_BOUND`; the rung is asked on chaser-only EXHAUSTED climbs and as the PHASE and AXE arms' fallback.
- An answering build costs fewer units, so a deadline that tripped there can stop tripping. A deadline elsewhere is
  reached later.
- A build that refuses on `maxPlanned` costs the same units: it settles the set.
- Unbudgeted solves (the survey, `--check`, the tapes) cannot move.

**Whole-route survey** (`survey-seedling-route.mjs --through=end`, the full route and `--route=route-only`, defaults; OFF
is the base, run with the observe-only census hook, and ON is the head; `tools/cmp-survey.cjs` plus `tools/deepcmp.cjs`,
every field but the ms):

| survey | OFF | ON | per step |
|---|---|---|---|
| END full | 254 steps, 229 solved, 5 hits (steps 24, 206, 224) | the same | **254 of 254 rows identical** |
| END route-only | 227 steps, 187 solved, 4 hits (steps 103, 141, 158) | the same | **227 of 227 rows identical** |

⚠ In the first OFF full run, steps 152 (L40) and 163 (L69) hit the survey's per-step **TIMEOUT**: four sweep processes
shared the 4 cores. Re-run with `--only=152,163` on a quieter box, OFF and ON both give 152 REFUSED and 163 SOLVED 826
ticks with 0 hits, and both rows are identical to the ON full run's (`survey/{off,on}-152-163.json`). So nothing moved.

**Sweep legs that enter DETOUR** (from the census in §3.2). The survey steps are matched to the divergence leg list
(`seedling-divergence-legs.mjs`, 896 legs) by level and goal; where the list has several arrivals for that goal, all are
named:
- **L48:** `level_48__r2c10 <- in_L47_216_112 ~> level_48__r18c7 -> exit:out_pit_2_2` (an answering build);
- **L61:** `level_61__r6c12 <- in_L63_0_96 -> exit:out_teleporter_224_96` (answering);
- **L72:** `level_72__r0c11 <- in_L73_32_144 -> exit:out_teleporter_176_0` (answering);
- **L75:** `level_75__r13c3 <- in_L71_96_0 -> exit:out_teleporter_64_224` (answering);
- **L101:**
  - `level_101__r4c2 <- in_L100_288_96 -> exit:out_stairsup_48_96` / `… <- in_L102_64_96 -> …` (one refusing build, then
    an answering one);
  - `level_101__r4c9 <- in_L102_160_96 -> exit:out_stairsup_144_96` (refusing, `maxPlanned`);
- **L88:** `level_88 <- in_L12_304_0 | in_L87_272_304 | in_L87_432_304 -> exit:out_teleporter_32_0` (refusing, `maxPlanned`);
- **L91:** `level_91 <- in_L89_208_0 | in_L92_32_144 -> exit:out_teleporter_16_144` (refusing, `maxPlanned`);
- **L103:** `level_103 <- in_L104_144_128 -> exit:out_teleporter_0_64` (refusing, `maxPlanned`). The brief's two L103 legs
  (§2) are answering builds.

**Measured beyond the two L103 legs:** the l103-axe capture's 9 legs, d 0–29, set A, OFF vs ON
(`sweep/cap-{off,on}.jsonl`):

| leg (key) | OFF | ON | answers | work |
|---|---|---|---|---|
| `level_61__r0c7 <- in_L60_160_80 -> exit:out_teleporter_112_0` | 30/30 | 30/30 | identical | **moved on all 30**: 1,569 → 1,461 |
| `level_61__r0c7 <- in_L62_48_304 -> exit:out_teleporter_0_160` | 30/30 | 30/30 | identical | identical |
| `level_71__r0c6 <- in_L75_64_224 -> exit:out_teleporter_224_304` | 30/30 | 30/30 | identical | identical |
| `level_71__r0c6 <- in_L80_32_0 -> exit:out_teleporter_96_0` | 30/30 | 30/30 | identical | identical |
| `level_75__r0c4 <- in_L74_16_144 -> exit:out_teleporter_64_0` | 30/30 | 30/30 | identical | identical |
| `level_75__r13c3 <- in_L71_96_0 -> exit:out_teleporter_64_224` | 30/30 | 30/30 | identical | identical |
| `level_101__r4c2 <- in_L100_288_96 -> exit:out_stairsup_48_96` | 0/30 | 0/30 | — | identical |
| `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64` (set A alone) | 0/30 | 0/30 | — | identical |
| `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144` (set A alone) | 0/30 | 0/30 | — | identical |

**Not measured:** the DETOUR legs above on their own page requests (no capture holds their arrival requests). The
divergence sweep with `--solver-env=SEEDLING_DETOUR_LAZY_VIAS=1` over those keys is that measurement (§9).

## 8. What the brief got wrong (measured)

- **"Both [candidates] change what a unit buys in DETOUR in EVERY room (a calibration question)":** a third cut needs no
  calibration. Most of the via set is cells no search node reaches; most are unreachable at all (L103: 56 of 379).
  Planning a cell only when the search reaches its bound keeps one unit = one planned leg, and every answer the same.
- **"A via set bounded to the corridor's neighbourhood":** it would change answers. The kept detours' vias sit up to 47
  px off the straight corridor (L104), 30 px in L101 and 28 px in L61, so any bound is a new tuned distance.
- **"1,143 of their 1,370 DETOUR units are three via-set builds of 381":** 1,137 are the per-cell fine asks (3 × 379
  cells) and 233 are the rung's first ask and loop asks. The total (1,370) and the conclusion stand.
- **"Each from where the last partial drive left the run":** in this case all three builds have the same reachable set
  (56) and the same lazy need (~106 roots). Each still plans the full 379 cells OFF; ON each plans its own reached cells.

## 9. Residue / hand-overs

- **Landing** needs the user's SHA-bound OK. The switch stays OFF.
- **The default is the user's.** An ON default moves where every budgeted solve that reaches DETOUR stops. It moves no
  answer of an unbudgeted solve (the md5 ON is the base's).
- **A refusal on `maxPlanned` still pays the whole via set**, because its `why` counts the vias and its `bound` counts
  `unasked`, and both are kept byte-identical. Skipping that settle would save those units (5 of 12 survey builds) but
  change the refusal text. That is a separate, wording-only switch if wanted.
- **The 50 L104 refusals left ON** (64 OFF, 50 of them on the deadline):
  - 8 refuse on the deadline inside `wasm-exit-103`, a later point than the beam where OFF stopped;
  - 18 at the beam on the deadline (40 OFF);
  - 10 on `flyer@192,144`, now by the room with no deadline (OFF: on the deadline);
  - 14 at the beam by the room, unchanged.
  The flyer and the lane walk are sibling slices'.
- **The divergence sweep with the switch** over the DETOUR legs named in §7 would measure them on their own page
  requests.
- **Train-tier dispatch:** owed at the tip (§5); it is the planner's.
- **No whole-game walk** was run; the brief asks for none.
- **Cleanup:**
  - the dev server was killed by its PID;
  - the census worktree (scratchpad) was removed with `git worktree remove`;
  - every other file is in the scratchpad or in this evidence directory.
