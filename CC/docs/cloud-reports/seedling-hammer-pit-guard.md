# seedling-hammer-pit-guard: PIT_LANDING_PICK same-AP-target guard (BLOCKED at step 1, measured)

Slice `seedling-hammer-pit-guard` (Opus, cloud). Planner: `seedling-hammer-phase-planning-24`.

## 1. SHAs

- Start: `hammer-stack-off7` @ `b5d6861e74e464a3a9e49f85b17391e443429dc8`
- Branch: `claude/seedling-pit-same-target-guard-e8sf5a`
- Head: this report's commit, which is the only commit on the branch. There is **no code change**.
- No planner follow-up arrived during the session.

## 2. The answer first

**Status: BLOCKED, as the brief's step 1 says to be.** The solver (`solveSegment`, on the page's solve worker and in
node) has **no access** to the AP exit → target-region mapping. Its `reach-pit` goal is `{kind, pit: {tx, ty, x, y}}`
and nothing else. Both producers (the page's main-thread mapper and the survey) hold the AP exit and drop it before
the solve. A guard inside `PIT_LANDING_PICK` therefore needs a new channel from the producers to the solver. The brief
says to stop before inventing one, so this report stops there and gives the channel design for the planner (§ 4).

- **No switch added.** Code is unchanged, so OFF is byte-identical by construction. Acceptance md5
  `391322d681b7aa0229d94b3f6906d024` was measured at the base, and head has the same code.
- **The thing to know first:** the guard would move **nothing** on any committed world. In both the seed-1
  playthrough preset and the `seedling_er` preset, every level's pit exits share a single AP target: 38 pit exits over
  12 levels, 4 of those levels with more than one pit exit. Today's ER shuffles **stairs only** (⚖ user 2026-11-01,
  Q1), so pits are out of its scope, and 0 of its placements name a pit. The case the guard protects against does not
  occur in any committed world (§ 8).

## 3. The reproduction (measured)

**The rung, ON, at the base.** Bounded run:
`npx vitest run --config vitest.slow.config.js frontend/modules/seedlingDemo/pitLandingPick.slow.test.js`
gave **3/3 passed** in 65 s.
- OFF: the goal pit (12,3) is hit by `bob@96,32` on the landing tick in L17.
- ON: asked/tried/picked = 1/6/1, and the sibling (14,4) is driven hitless.

The L16 survey numbers in the l16-pit report (step 24: 273t/1h → 311t/0h; step 141: 231t/1h → 291t/0h) were not
re-run here. Without a guard to test there was nothing new for them to show.

**Where the AP data is, and where it gets dropped** (read at the base):

| Thread / tool | Holds the AP exit | Hands the solver |
|---|---|---|
| Page, main thread: `flashPanel/seedlingPlaybackController.js:214-223` resolves the Playback Bot's `walkTo({kind:'exit', name})` against the atlas sidecar payload `exits[]` (`exitName`, `exit_id`, `exit_tiles`) | `{kind:'exit', level, tiles, name}` (the AP exit **name** is still present) | `jsRuntimeWalker.js:365` / `wasmArrival.js:447` resolve the tiles to `resolved.pit = {tx, ty}`. Then `jsRuntimeSolver.solverGoalFor` (`:985-989`) builds `{kind:'reach-pit', pit:{tx,ty,x,y}}`, and **`name` is dropped here**. The target region (`regions[src].exits[].connected_region`) is never read on this path. |
| Node: `scripts/procgen/survey-seedling-route.mjs` `hopEdge` (`:589-623`) reads `apRules.preset_sidecars['1'][hop.region].playable_payload.exits` by `hop.name`, and `pitEdgeFor` gives the tile | `hop = {region, name}` plus the whole `apRules` | `:1147` `{kind:'reach-pit', pit:{...edge.pit}, why}`, again with **no exit and no target** |
| Solver: `solverBot.js` `execReachPitLandingPick` (`:38483`) | none | It reads only `run.world.pitTiles` and `fallDestination` (the GAME's control block). `rg -a "connected_region\|exitName\|preset_sidecars"` over `solverBot.js`, `jsRuntimeSolver.js` and `levelWorld.js` gives 0 hits. |

**The mapping in the data.** Each AP pit exit is one landing (`seedlingAtlasDerivation.js:569-593`). The id is
`out_pit_<arrival tx>_<arrival ty>`, and its `exit_tiles` are the pit tiles of that level that land there. The target
is `rules.regions['1'][<src region>].exits[name = exitName].connected_region`. Here is the L16 table, identical in both
presets:

| AP exit | exit_tiles | target |
|---|---|---|
| `out_pit_7_2` (`level_16__r1c9 -> level_17`) | (12,3) | `level_17` |
| `out_pit_8_2` (`#2`) | (13,3) | `level_17` |
| `out_pit_9_2` (`#3`) | (14,3) | `level_17` |
| `out_pit_7_3` (`#4`) | (12,4) | `level_17` |
| `out_pit_8_3` (`#5`) | (13,4) | `level_17` |
| `out_pit_9_3` (`#6`) | (14,4) | `level_17` |
| `out_pit_8_4` (`#7`) | (13,5) | `level_17` |

**All pit exits, by source level.** Measured with a stdlib-python read of the two rules files: sidecar `out_pit_*` →
same-name region exit → `connected_region`.

| Level | Pit exits | Distinct targets | Source sub-regions |
|---|---|---|---|
| 16 | 7 | `level_17` | `level_16__r1c9` |
| 32 | 2 | `level_30__r2c10` | `level_32` |
| 40 | 12 | `level_43__r13c7` | `level_40__r26c13` |
| 84 | 9 | `level_85` | **3**: `r0c0`, `r2c4`, `r3c0` |
| 110, 12, 30, 48, 56, 70, 71, 83 | 1 each | one each | one each |

`seedling_playthrough/AP_14089154938208861744` and `seedling_er/AP_1` give the same table. `seedling_er`'s
`entrance_randomization['1'].placements` contain 0 rows that mention a pit.

## 4. Design and change

**Change: none** (BLOCKED). OFF identity: the code is the base's, md5 `391322d681b7aa0229d94b3f6906d024` at the base,
and the same code at head.

**The channel the guard needs.** This is for the planner to rule on, because it is a new solve-request field.
1. **A goal field, written only when the switch is ON:**
   `goal.pitExits = [{tiles: [[tx, ty], …], exit: <exitName>, target: <connected_region>}, …]`, one row for each pit
   exit of the goal's source level, plus `goal.apExit` (the exit the route chose). Writing it only when ON keeps every
   OFF goal, hash and tape byte-identical.
2. **Producers:**
   - Node: the survey, next to `hopEdge` (it already has `apRules`, `hop.region` and the sidecar rows).
   - Page: `seedlingPlaybackController`'s exit resolution, which already has `payload.exits`; `connected_region` comes
     from the rules regions that the main thread holds. It would be carried through `solverGoalFor` (main thread) into
     the worker's structured-clone request.
   - Because the decision is made on the main thread, it reads the switch through
     `solverEnvChannel.pageSolverEnvSwitchOn` (YETI-TALK's pattern). The guard itself runs in `solveSegment` (the
     worker or node).
3. **The guard** (`pitLandingPick.js`, a pure helper plus one filter on `siblings` at the existing call site): find the
   row whose `tiles` contain the sibling tile. Keep the sibling only if that row exists, its `target` equals the goal
   row's `target`, and the goal row exists too. Any missing piece **refuses** the sibling (stricter). One consequence:
   a goal from a producer that does not write the field (every tape, row and probe today) gets **no sibling at all**
   with the switch ON. So the producers in item 2 must land with the guard, or the ON census for steps 24/141 drops
   from 311t/0h to the OFF 273t/1h.
4. **Rows it would owe:**
   - seed-1 steps 24/141: the table above, so `out_pit_9_2` is still picked.
   - A crafted goal whose `pitExits` gives (14,3) a different `target`: that sibling is refused and the next acceptable
     one is taken.
   - A goal with no `pitExits`: `tried = 0`, and the goal's own attempt stands.

## 5. Rows and bounded vitest runs

- `frontend/modules/seedlingDemo/pitLandingPick.slow.test.js` (slow config): 3 tests, 3 passed, 65 s. This is the base
  reproduction in § 3.
- No new rows. Nothing was changed for them to pin.

## 6. Page play / game witness

None. The slice changes no behaviour.

## 7. Census: which seed-1 divergence-sweep legs the guard could move

**None.** The guard only removes candidates, and only a sibling whose AP target differs from the goal's. Every
multi-pit level in seed 1 (L16, L32, L40, L84) has a single target, so a correctly fed guard keeps exactly today's
sibling set on every leg. The legs PIT_LANDING_PICK moves ON (the L16 `reach-pit` legs at survey steps 24 and 141) stay
as the l16-pit report gives them.

A guard fed by **no** producer would refuse every sibling (§ 4.3), and those two L16 legs would go back to OFF. The ER
census (step 4) was not run. `seedling_er` has the same pit table, so a run would only measure the stairs shuffle,
which this guard does not read.

## 8. What the brief got wrong (measured)

- *"under entrance randomization the AP data may send them to different regions"*: this is not true of any committed
  ER world. Pits are out of ER scope (stairs only, coupled; `seedlingErDoorCensus.IN_SCOPE_CLASSES`), and
  `seedling_er/AP_1` has the same pit targets as the playthrough preset (§ 3).
- The game could not realise per-pit targets either. The ER load rewrites level data
  (`entranceRetarget.js`, E5), and a level has **one** `control` block, so a future pit shuffle would move every pit
  of a level together. The one exception is chained falls (`pitOutcome`), which already end in a different LEVEL. The
  rung's existing `run.level === dest` check refuses those.
- What remains is a sub-region target that differs within the same level. No committed world has one.
- Step 1's premise that the solve request might carry the mapping does not hold. Neither thread does (§ 3).

## 9. Residue / hand-overs

- **Planner ruling needed:** whether to build the channel in § 4. It is a new solve-request field from two producers,
  page and survey. Given § 7, it is a guard with no measured effect today. It is insurance for a future pit shuffle.
- **A stricter check the approved option does not cover:** L84's 9 pit exits leave from **3 different source
  sub-regions** (`level_84__r0c0`, `r2c4`, `r3c0`). A sibling in another source sub-region is an AP exit that the
  route's region may not reach in logic, even when its target is the same. If the channel is built, the guard should
  check the source region as well as the target. This is the go-stricter ruling applied, and it is not measured as a
  problem today (PIT_LANDING_PICK's static path check is about landings, not sources).
- Nothing was created outside this report.
