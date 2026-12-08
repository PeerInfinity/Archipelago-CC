# seedling-hammer-l104-cost — the L104 leg's deadline cost

Slice `seedling-hammer-l104-cost` (planner `seedling-hammer-phase-planning-24`). ⚖ The user approved it on 2026-12-08:
*"L104 deadline cost (Recommended)"*. The option text: "32 of the remaining L104 refusals solve hitless when given a
10240 budget. Measure what costs the most and cut it so they fit the page's budget." The brief: measure first, and land
any change behind a switch that stays OFF. Landing needs the user's own OK, bound to the SHA (the planner asks).

## 1. Start SHA, head, branch

- **Base:** `hammer-stack-off7` @ `2ed5df5475e32ec90f248fb326ee503505df3c25`. Its acceptance md5 is
  `391322d681b7aa0229d94b3f6906d024`, measured here.
- **Branch:** `claude/seedling-l104-deadline-cost-ubqsks`. Not rebased.
- **Commits:**
  - `6a28be18`: the switch `PHASE_DODGE_ASK_PER_PREVIEW` (OFF), its rows and the solver-surface census;
  - this report and its evidence (`seedling-hammer-l104-cost-evidence/`).
- **Head:** this report's commit (the chat message names its SHA).
- **Planner follow-ups:** none arrived during the session.

## 2. The answer first

**The switch is `PHASE_DODGE_ASK_PER_PREVIEW`** (`SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW=1`, OFF by default).

**The one thing to know first:** the L104 refusals are not paying for search. They are paying for accounting.
- The PHASE arm asks its `phase-dodge` deadline site once per **stall length**: 89 lengths per walk-offset.
- Past `rest` (12), the rest screen prices nearly every length with arithmetic and runs **no preview**.
- DETOUR's fallback runs that grid again inside every via candidate's certify, at 89 or 178 units per candidate.
- So 77–85 % of the 32 phases' units are `phase-dodge` asks, and ON shows 85 % of those (d=16: 7,214 asks, 1,059
  previews) bought no preview.
- The AXE arm had the same accounting. Fidelity SOLVECOST D2b moved it to **one ask per preview**
  (`AXE_DODGE_ASK_PER_PREVIEW`, ON by default since the wave-12 harvest). The PHASE arm, added later, was never moved.

**What the switch does:** it gives the PHASE arm the AXE arm's unit. `phase-dodge` is asked before each `certified`
preview and before the rest screen's own preview, and a screened length asks nothing. The search is unchanged: the same
stalls in the same order, the same previews, and the same answer whenever no deadline trips. Only the point where a
budgeted solve's units run out moves.

**Results at the page's budget** (640, then the held retry at 2560), 180 arrival phases. d and d+90 behave identically,
so there are 90 distinct phases:

| leg (key) | env | OFF | ON |
|---|---|---|---|
| `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144` | set A + `AXE_PARTIAL_STALL` + `PHASE_SERIES_PARTIAL` | 90/180 | **116/180**, all hitless; 0 lost; the 90 OFF answers identical |
| `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64` | set A + `AXE_TURN_SIDE` + `PHASE_SERIES_PARTIAL` | 58/180 | **120/180**, all hitless; 0 lost; the 58 OFF answers identical |

- **Of the brief's 32:** 26 now solve at the page's budget, and each ships exactly the plan OFF ships at 10240 (26 of 26
  answers identical). 6 remain: d = 16, 19, 21 and their +90 twins. Unbudgeted they need 2,713 units ON, 153 over the
  2,560. What is left is DETOUR's own via-set work (§3.3, §9).
- **Also:** 14 L104 phases (63–69, 153–159) that refused OFF on the deadline now refuse by the room's name at 1,943 units
  (EXHAUSTED, no deadline). They were not among the 32: OFF at 10240 they do not solve either.
- **Game:** GAME YES ×2 on wasm p4h for two newly solved L104 arrivals, d=55 and d=31 (§6).
- **OFF identity:** acceptance md5 `391322d681b7aa0229d94b3f6906d024` at the base, with the switch in the tree, **and with
  the switch ON**. An unbudgeted solve installs no deadline, so the switch cannot move it.
- **Wall time:** one ON unit costs ~1.5–1.8 ms on this box, against 0.45–0.8 ms OFF. The calibration table in
  `flash.md` ("Pass deadlines") spans 20–800 ms per unit, so 2,560 ON units still bound a solve to a few seconds (§3.4).
- **No fidelity hand-over is needed.** The model and the game agree on both witnesses.

## 3. The reproduction (measured)

Captures: `capture/req-A.jsonl.gz` from the l103-axe evidence. Request 1 is the page's 2560 request and byte-equals the
committed fixture `fixtures/hammer-l103-axe/l103-leg-request.json.gz` (`tools/fxcheck.mjs`). Env: `setA.txt` +
`AXE_PARTIAL_STALL` + `PHASE_SERIES_PARTIAL` (the beam-tower slice's sweep env).

### 3.1 The 32 reproduce at the base

- **The base sweep OFF** (`sweep/l104-off.jsonl`) gives 90/180, the same as the beam-tower evidence's
  `phase/l104-on.jsonl`: the same phases solve, all 90 answers are identical, and the work is identical on all 180.
- **The 32:** that evidence's BIG=10240 column lists them: d = 16, 19, 21, 31–35, 55–62 and the +90 twins.
- **At this base:** each of the 16 distinct phases, solved unbudgeted, spends exactly the BIG column's units (4,977–8,868;
  §3.2).

### 3.2 Where the units go (`tools/stagecount.mjs`, `measure/stages-32.jsonl`)

The work unit is one call of the caller's `shouldStop`, so `stagecount` counts every ask by site and by the innermost
frames of its stack. It covers one dashless pass with fine checkpoints and no budget. The dashless pass is where these
solves spend their units, and the counts equal the sweep's `work` exactly. 16 distinct phases:

| d (+90) | total OFF | `phase-dodge` | `detour` | `axe-dodge` | `walk` | total ON | `phase-dodge` ON |
|---|---|---|---|---|---|---|---|
| 16, 19, 21 | 8,868 | 7,214 (81 %) | 1,370 | 244 | 40 | **2,713** | 1,059 |
| 31, 32 | 6,741 | 5,166 (77 %) | 1,294 | 244 | 37 | **2,346 / 2,345** | 771 / 770 |
| 33, 34, 35 | 7,985–7,986 | 6,708–6,709 (84 %) | 994 | 244 | 39 | **2,281–2,283** | 1,004–1,006 |
| 55, 56, 57 | 4,977 | 3,832 (77 %) | 866 | 244 | 35 | **1,783–1,814** | 638–669 |
| 58 | 5,164 | 4,364 (85 %) | 521 | 244 | 35 | **1,466** | 666 |
| 59–62 | 4,990 | 4,190 (84 %) | 521 | 244 | 35 | **1,438** | 638 |

**d=55 OFF, by stack** (`measure/stack-d55.txt`):

| stage | units |
|---|---|
| PHASE arm stall grids run inside DETOUR's via certifies (`deriveChaserDetour > certify > phaseStall`) | 2,939 |
| the PHASE arm's main grid on the corridor (`climbLadderUnder > phaseStall`) | 890 |
| DETOUR's via set, one fine ask per lattice cell (one planned leg each) | 758 |
| DETOUR's candidate loop | 108 |
| the AXE arm (`axeStall`, already one ask per preview) | 244 |
| the core `walk` | 35 |

**The site sequence:** the main grid is 8 offsets × 89 lengths (713 asks), and it ends with no stall. Then DETOUR
builds its via set (381 asks) and certifies ~30 bent corridors. Each certify runs a 1- or 2-offset stall grid (89 or 178
asks) that screens nearly every length out. A later climb repeats DETOUR after the series partial is driven.

### 3.3 What costs the most, named

It is the `phase-dodge` ask per stall length, mostly the screened ones inside DETOUR's certifies.
- ON, one walk-offset costs **13** asks instead of 89: 12 rest-length previews plus the screen's own.
- The PHASE units fall 83–85 % (d=16: 7,214 → 1,059).
- Nothing else in the solve moves: `detour`, `axe-dodge` and `walk` are identical OFF and ON, phase by phase.

The 3 distinct phases still over budget ON (d = 16, 19, 21) spend 1,370 units in DETOUR. 1,143 of those are three via-set
builds of 381, one per climb, each from the position the last partial drive left. A via set plans one real leg per
lattice cell, so those asks are already one unit per real piece of work. Cutting them is a different change (§9).

### 3.4 What one unit costs (`tools/timeit.mjs`, `measure/timing.txt`)

One `solveAnytime` per budget, after a warm-up, on this 4-core cloud box:

| d | OFF @2560 | OFF @10240 | ON @2560 |
|---|---|---|---|
| 55 | refused, 2,562 u, 2.0 s | solved, 4,977 u, 2.7 s | solved, 1,785 u, 3.0 s |
| 31 | refused, 2,562 u, 1.9 s | solved, 6,741 u, 3.5 s | solved, 2,346 u, 3.9 s |
| 16 | refused, 2,562 u, 2.0 s | solved, 8,868 u, 4.0 s | refused, 2,563 u, 3.9 s |
| 0 | solved, 321 u, 1.0 s | the same | solved, **289 u**, 1.1 s (the same answer) |

- ON, a unit costs 1.5–1.8 ms; OFF, 0.45–0.8 ms. The OFF unit is cheap *because* most of its asks bought no preview.
- The budget's calibration table (`flash.md`, "Pass deadlines") ranges 20–800 ms per unit.
- So the ON unit is still cheaper than any row of that table. 2,560 ON units bound a solve to ~4–5 s here.

## 4. Design and change, OFF identity

**The cuts the brief named, weighed (measured above, before any code):**
- **A cheaper pre-check.** The rest screen IS the pre-check, and it already runs no preview on 85 % of the lengths (d=16:
  7,214 asks, 1,059 previews). The cost is the ask in front of it, not the work behind it.
- **Ordering or an early prune of DETOUR's candidates.** Each of the ~30 certifies is one preview plus a screen. Even
  free, they would leave the 713-unit main grid and the via sets. Not needed once the screen stops costing units.
- **Cache reuse across the series.** The three DETOUR via sets start from three different positions, because a partial
  drive moved the run between them. There is no shared work to reuse.
- **The ask per preview.** It removes the asks that bought nothing (83–85 % of `phase-dodge`), it has the AXE arm's
  precedent, and it changes no search. **Built.**

**The switch:**
- **Name:** `PHASE_DODGE_ASK_PER_PREVIEW` (`SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW=1`). It is new in `SOLVER_ENV_NAMES`,
  after `SEEDLING_PHASE_DODGE_ARRIVAL_STALL`.
- **Wrapper:** `withPhaseDodgeAskPerPreview(enabled, fn)`. The default is `false`.
- **Thread:** it is read inside `solveSegment`'s PHASE arm (`phaseStall`) in solverBot. That is the page's **solve
  worker**, and node; no main-thread mapper reads it. A page turns it on with
  `?seedlingSolverEnv=SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW=1`, the sweep with `--solver-env=`.

**The code:**
- **New module `frontend/modules/seedlingDemo/phaseDodgeAskPerPreview.js`:** the switch, its default and its wrapper.
- **`solverBot.js`** (+15/−1, all inside `phaseStall`, plus one import):
  - `askPhase()`: the existing `deadlineReached('phase-dodge')` and `tripped = true`, as one function;
  - the loop's ask: `if (!perPreview && askPhase()) return null` (OFF, exactly the old line);
  - ON: `askPhase()` first thing in `certified` and before the rest screen's preview;
  - `if (tripped) return null` after each `certified` call.
- **The tripped check:** OFF, `tripped` is set only by the loop's own ask, which returns at once. So the check never
  fires OFF, and with it the arm returns as the AXE arm's per-preview path does (null, the partial dropped: the old trip
  behaviour).
- **OFF:** `perPreview` is false, every ask sits where it was, and no extra line runs except the never-true `tripped`
  checks. The arm is byte-identical.
- **Untouched:** BEAMLANE's lane preview (already one ask per preview), DETOUR's own sites, the AXE arm, fidelity's model
  files, `botDriverV*.js`, `flashPanel/*`, rules, AS3, wasm and gitlinks.
- **No single-game constants:** nothing reads a level, a coordinate or a class name.

**OFF identity** (`node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum`):

| tree | md5 |
|---|---|
| base `2ed5df5475` | `391322d681b7aa0229d94b3f6906d024` |
| with the switch (`6a28be18`), OFF | `391322d681b7aa0229d94b3f6906d024` |
| with the switch, `SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW=1` | `391322d681b7aa0229d94b3f6906d024` |

**Regenerated:**
- `census-seedling-solver-surface.mjs --write`, then `--check`: **GREEN**, 382 rows (one line added: the new import).
- `generate-procgen-reference.mjs`, then `--check`: all match.
- `generate-docs-index.mjs`, then `--check`: current.
- No docs under `docs/json/developer/procgen/` were edited.

## 5. Rows and bounded vitest runs

**`frontend/modules/seedlingDemo/phaseDodgeAskPerPreview.test.js`** (default tier, 2 tests):
- OFF by default, and named once in `SOLVER_ENV_NAMES`;
- the wrapper sets and restores, also on a throw and after a promise, and it takes only `true` as ON.

**`frontend/modules/seedlingDemo/hammerPhaseDodgeAskPerPreview.test.js`** (default tier, 5 tests):
- **Fixture:** the committed l103 fixture (`fixtures/hammer-l103-axe/l103-leg-request.json.gz`) at arrival +55.
- **Env:** `partialDodgeReprobe` + `AXE_PARTIAL_STALL` + `PHASE_SERIES_PARTIAL` (set A gives the same answers).
- **Rows:**
  - the fixture is the captured request;
  - **OFF @2560:** refused at `beamtower@208,248`, on the DEADLINE, work > 2560;
  - **OFF @10240:** solved `13071f6b5adc`, 4,977 units, `{ticks: 741, hits: 0, deaths: 0, level: 102}` on a fresh replay;
  - **ON @2560:** the same `13071f6b5adc`, 1,785 units ≤ 2560, the same replay;
  - **unbudgeted:** byte-identical ON and OFF.

**Runs (bounded by path):**

| command | result |
|---|---|
| `npx vitest run …/phaseDodgeAskPerPreview.test.js …/hammerPhaseDodgeAskPerPreview.test.js` | 2 files, **7 passed** |
| `npx vitest run …/solverEnvChannel.test.js scripts/procgen/seedlingDivergenceSolverEnv.test.js scripts/procgen/seedlingSolverSurface.test.js …/phaseSeriesPartial.test.js` | 4 files, **66 passed** |
| `npx vitest run …/hammerPhaseSeriesPartial.test.js …/hammerAxePartialStall.test.js …/axePartialStall.test.js …/phasePartialPrefix.test.js` | 4 files, **24 passed** |
| `npx vitest run …/fidelityBeamLane.test.js …/solverDeadline.test.js …/fidelityMiscRes.test.js …/fidelityLadder2.test.js` (every row naming `phase-dodge`) | 4 files, **53 passed** |

- No unfiltered vitest and no pytest were run.
- The suite number is CI's: `node scripts/procgen/ci-vitest-summary.mjs 6a28be18…`. When this report was written, run
  `actions/runs/48181816309` at `6a28be18` was in progress, waiting on its slow-tier job; no suite number is quoted here.
- ⚠ **The train-tier dispatch is the planner's.** From this session the REST dispatch answered **HTTP 403** ("Resource not
  accessible by integration"). The slice touches solverBot, so its packet owes a dispatched train-tier run at the tip:
  `gh workflow run unittests_frontend.yml -R PeerInfinity/Archipelago-CC --ref claude/seedling-l104-deadline-cost-ubqsks
  -f train_only=true`.

## 6. Page play / game witness

Everything below ran on the wasm page `seedling_bot_ap_p4h`, in the headless logic-only channel, with the delivered
level set (`tools/play.mjs`, the beam-tower slice's player, unchanged but for the lock's name). Each tape is the
solver's plan **at the page's 2560**, switch ON (`tools/mktapeD.mjs`, REQ 1), plus 20 idle ticks. Both arrivals refuse
OFF at 2560. Rows are in `game/*.game{1,2}.json`.

| tape | leg | env | game | ticks | contact ticks | end |
|---|---|---|---|---|---|---|
| `l104-askpp-d55` | L104 | A + AXE_PARTIAL_STALL + PHASE_SERIES_PARTIAL + ON | **GAME YES ×2** | 761 | 0 | L102 (24,104) |
| `l104-askpp-d31` | the same | the same | **GAME YES ×2** | 824 | 0 | L102 (24,104) |

The dev server this session started (`serve-nocache.py 8000`, PID 10190) was killed by its PID after the witness.

## 7. Census (by key)

**Leg list:** `node scripts/procgen/seedling-divergence-legs.mjs --out=…`, 896 legs (seed 1).

**Whole-route survey** (`survey-seedling-route.mjs --through=end`, the full route and `--route=route-only`, defaults, OFF
vs `SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW=1`, all four run locally at `6a28be18`; `survey/`):

| survey | OFF | ON | per step |
|---|---|---|---|
| END full | 254 steps, 229 solved, 5 hits (steps 24, 206, 224) | the same | **254 of 254 rows identical** (the ms fields stripped) |
| END route-only | 227 steps, 187 solved, 4 hits (steps 103, 141, 158) | the same | **227 of 227 rows identical** |

This is identical by construction: the survey's solves (`twoPassSolve`) install no deadline, and the switch moves only
where a deadline trips. The page's solves are budgeted, so the survey can never show what the switch moves. The phase
sweeps are that measurement.

**What the switch can move:** a budgeted solve's climb that enters the PHASE arm. The arm is reached only when every
reason the probe gives is a phase hazard of the room, a beam tower or a lava chain. A level with neither cannot move: that
excludes **862 of 896 legs**. Among the rest it moves only where a phase-arm grid's units decided the deadline.

**Static census** (`tools/leg-census-phase.mjs` → `leg-census-phase.txt`): the beam-tower census widened to every level
with a beam tower OR a lava chain. The corridor is `planWaypoints`, sampled every px, against every phase hazard's
any-phase reach. **34 legs:**

| class | legs | meaning |
|---|---|---|
| series | 2 | phase reach → a gap → another hazard's reach: the two L103 legs, both measured (§2) |
| single | 9 | the static corridor crosses phase reach: L104 ×3, L105 ×2, L107 ×2, L76 ×2 (their keys are in the file) |
| clear | 21 | no phase reach on the static corridor (a solve can still bend into one) |
| loc | 2 | a location goal; not classified statically |

**Measured beyond the two L103 legs:** the l103-axe capture's other 7 legs, d 0–29, set A, OFF vs ON
(`sweep/cap-{off,on}.jsonl`):

| leg (key) | OFF | ON | answers | work |
|---|---|---|---|---|
| `level_61__r0c7 <- in_L60_160_80 -> exit:out_teleporter_112_0` | 30/30 | 30/30 | identical | identical |
| `level_61__r0c7 <- in_L62_48_304 -> exit:out_teleporter_0_160` | 30/30 | 30/30 | identical | identical |
| `level_71__r0c6 <- in_L75_64_224 -> exit:out_teleporter_224_304` | 30/30 | 30/30 | identical | identical |
| `level_71__r0c6 <- in_L80_32_0 -> exit:out_teleporter_96_0` | 30/30 | 30/30 | identical | identical |
| `level_75__r0c4 <- in_L74_16_144 -> exit:out_teleporter_64_0` (lava chains) | 30/30 | 30/30 | identical | identical |
| `level_75__r13c3 <- in_L71_96_0 -> exit:out_teleporter_64_224` (lava chains) | 30/30 | 30/30 | identical | identical |
| `level_101__r4c2 <- in_L100_288_96 -> exit:out_stairsup_48_96` | 0/30 | 0/30 | — | identical |
| `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64` (set A alone) | 0/30 | 0/30 | — | moved on all 30, still refused |
| `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144` (set A alone, refused at its axe) | 0/30 | 0/30 | — | identical |

**Not measured:** the 9 single legs in L104, L105, L107 and L76 on the page's own requests. Their arrival requests are
not in any capture here. The divergence sweep with `--solver-env=SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW=1` over those keys
is the measurement (§9).

## 8. What the brief got wrong (measured)

- **"Measure what costs the most and cut it":** what costs the most is not search work. 77–85 % of the units are asks the
  PHASE arm makes in front of stall lengths its rest screen prices without a preview. The cut moves the ask, not the
  search, and the same answers ship (26 of 26 identical to OFF at 10240).
- **"32 solve hitless at 10240":** true at this base too, and the 32 are 16 distinct phases (d and d+90 are the same).
  Six of them (3 distinct) still need 153 units more than 2,560 ON, spent in DETOUR's via sets. A single cut does not
  bring all 32 inside the page's budget.
- **"The L102 leg (with AXE_TURN_SIDE)" as a cost to watch:** it is the other leg the cut **wins**, 58 → 120 of 180.
  It is the same accounting in the same arm.
- **The capture named for the L102 leg:** `req-on9.jsonl.gz`'s FIRST line is an L61 leg. The L102 leg is its line 7. A
  sweep of line 0 reads 180/180 and means nothing for L103.

## 9. Residue / hand-overs

- **Landing** needs the user's SHA-bound OK. The switch stays OFF.
- **The default is the user's.** As with `AXE_DODGE_ASK_PER_PREVIEW`, an ON default moves where every budgeted solve
  that reaches the PHASE arm stops. Here that is only levels with a beam tower or a lava chain (§7).
- **The 6 phases left** (d = 16, 19, 21, +90) need 2,713 units ON. 1,143 of them are three DETOUR via-set builds of 381,
  one per climb. Each plans a leg to every lattice cell from the position the last partial drive left. Candidates for a
  later slice:
  - a via set bounded to the corridor's neighbourhood;
  - one ask per K planned legs.

  Both change what a unit buys in DETOUR for every room, so they are a calibration question, not this slice's.
- **The 54 other L104 refusals ON:**
  - 40 at the beam on the deadline;
  - 10 on `flyer@192,144` on the deadline;
  - 14 EXHAUSTED by the room (no deadline) at 1,943 units.

  None solves at 10240 OFF. They are the room, and the sibling `seedling-hammer-lane-walk` owns the no-lane class.
- **The 9 single-class legs** (§7) are not measured on their own page requests. The divergence sweep with the switch, over
  those keys, would measure them.
- **Train-tier dispatch:** owed at the tip (§5). It is the planner's to dispatch.
- **No whole-game walk** was run; the brief asks for none.
- **Cleanup:** the dev server was killed by its PID. Every other file is in the scratchpad or in this evidence directory.
