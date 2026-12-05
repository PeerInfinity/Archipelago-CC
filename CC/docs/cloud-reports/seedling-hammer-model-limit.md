# seedling-hammer-model-limit — MODEL-LIMIT REFUSAL (joint hammer + fidelity-31)

## 1. SHAs

- Start: `edcc82d8f5` (branch `hammer-land-wba`: main dfcee4a2eb, train 298, W68, plus the WBA group, all OFF)
- Branch: `claude/seedling-model-limit-refusal-xxbfcb`
- Code commits: `21078ca2` (the class and the levelRun hunk), `902ec9d7` (the solver switch), `a03f56f4` (rows, the watcher's sentence, docs, the surface census). The head is the commit that adds this report.

## 2. The answer

- **Switch:** `SEEDLING_MODEL_LIMIT_REFUSAL` (`solverBot.MODEL_LIMIT_REFUSAL`, `withModelLimitRefusal(enabled, fn)`). It ships **OFF** and runs on the **worker thread** (the solve). No page-thread mapper reads it.
- **Result.** I rebuilt the #149 shape in node on the L63 leg `level_63__r0c1 <- in_L62_240_304 -> exit:out_teleporter_0_48`:
  - **OFF:** outcome `threw`, kind totals `bound 1, exhausted 2, error 1`. This is today's behaviour.
  - **ON:** outcome `refused`, kind totals `bound 1, exhausted 2, model-limit 1`. `lastWhy.kind` is `model-limit`. The answer is `{ok: false, kind: 'refusal', message: <the limit's words, verbatim>, obstacle: {kind: 'model-limit', limit: 'wandshot-unboxed-bodies', level: 63, bodies: [5 ids]}}`.
  - This is a classification change only. It solves nothing new: solved and hitless counts cannot move.
- **Acceptance md5:** `391322d681b7aa0229d94b3f6906d024` at base, with the change OFF, and with it ON. All three are identical.
- **The one thing to know first.** With the class change alone (switch OFF), a converted throw now names itself `ModelLimit` instead of `Error`. This shows in three places:
  - the progress snapshot's `lastWhy.name`;
  - `seedlingCanCross.classifyError`'s `cause.name`;
  - `String(err)`.
  
  The message and the solver's behaviour are unchanged. Nothing in the repo branches on `name === 'Error'` for these throws (§4).

## 3. The reproduction (measured)

- The page run is not reachable from the cloud, so I staged the arrival in node.
- **Staging.** `seedlingCanCross.buildArrivalStaging` built it from:
  - the seed-1 divergence-sweep leg's arrival (`scripts/procgen/seedling-divergence-legs.mjs`);
  - the leg's AP sphere inventory (5.7) mapped to seam items (`torch fire sword shield conch`, plus `spear`);
  - the Wand, in slot 2, as primary. #149's walk held it at seamTime 116818, but the sphere route has not reached it at these legs;
  - `time` = 116818.
- **Search.**
  - The sphere inventory alone, on all 29 L63 legs: no throw. The legs solve or refuse on darktrap danger.
  - Adding the Wand as primary on legs 530 and 542: the exact #149 message, as a plain `Error`. The words are: "levelRun: a WandShot in level 63 would collide with 5 Enemy-typed bod(ies) this run cannot place: grenade@128,128, darktrap@64,96, darktrap@80,64, darktrap@32,272, darktrap@128,272. …".
  - Every other primary slot solves or refuses.
- **Where the press comes from.** The kill rung's `light` arm fires the wand (`segment/goal#0/walk/verb:hold/walk/climb/rung:kill/arm:light/walk`). #149's press was under `verb:bridge/walk`: the same throw, reached by another verb.
- **Under the progress hook,** OFF: outcome `threw` and refusals `error 1`, the #149 readout.

## 4. Design and change

1. **NEW `modelLimit.js`.** Class `ModelLimit extends Error`: `name 'ModelLimit'` and fields `{limit, level, bodies}`. It imports nothing.
2. **`levelRun.js`, the one in-scope hunk.** One import, plus eight throws whose class changes from `Error` to `ModelLimit`. Each message is unchanged, character for character (row C pins the main one verbatim). The converted throws are the whole WandShot "cannot place / cannot model" family:

   | line | limit id | what |
   |---|---|---|
   | 2932 | `wandshot-lavaboss-solid` | a LavaBoss-typed solid with no fight stepped: the shot's solids list is not the player's |
   | 2962 | `wandshot-unboxed-bodies` | **#149**: Enemy-typed bodies the run holds no box for |
   | 2972 | `wandshot-iceturret-order` | an IceTurret beside a WandShot: their update order is the ADD order, which the run does not hold |
   | 3051 | `wandshot-enemy-order` | two or more "Enemy" bodies under one shot (WANDENEMYBODIES) |
   | 3072 | `wandshot-trap-order` | a trap body AND another body under one shot (WANDTRAPBODIES) |
   | 3280 | `wandshot-no-damage-row` | a shot meets a body with no damage row |
   | 3290 | `wandshot-wallflyer-unchecked` | a shot meets a wallflyer before its `check()` |
   | 3314 | `wandshot-kill-unplaced` | a shot KILLS a body whose death explosion or tongue the run does not place |

   I did not convert these `levelRun: …` throws:
   - **Invariants and bugs, not limits:** `:3305` (`applyWandShotToEnemyBody: no arm for …`, an internal dispatch miss) and `:3153` (a shot in flight before `stepPlacedGrenadesNow` built its list: an ordering invariant).
   - **Same flavour, but outside the WandShot family.** The brief named that family; these are hand-overs for a later pass (§9): `:2180` (LavaBoss solid + N placements), `:2252` (several tentaclebeasts), `:2393` (finalboss with no pod), `:4786` (wallflyers AND …), `:5260`/`:5298` (bridged chaser AND …), `:7142` (spinners AND a dialogued …), `:7204`/`:7223` (crushers/spinners AND …), `:9501` (Turret and BombPusher), `:10469` (Pulls AND pushables), `:15680` (Turret and IceTurret), `:18171` (several moonrocks), `:19060` (several lightbosscontrollers).
   - **Coded throws:** `FROZEN_TICK_PRESS` and `GHOST_SWING_NO_SWORD` already take the by-name path.
3. **Solver (`solverBot.js`, local hunks).**
   - `nameRefusalByCode` now falls through to a new `nameModelLimit(e)`. With the switch ON and `e instanceof ModelLimit`, that calls the housekeep D1 `nameRefusal(e, {kind: 'model-limit', limit, level, bodies})`.
   - Nothing else changed:
     - `advanceNamingRefusals`, the solve's own advance, names the throw where the solver first sees it, so every progress frame it unwinds through reads kind `model-limit`. Totals count one rejection, not `error 1` plus `model-limit 1`.
     - `refusingByName` turns the named error into a `SolverRefusal` only at the outermost `solveSegment`, with `cause` = the ModelLimit and `byName` = `{name: 'ModelLimit', code: null}`. It does not happen inside the ladder, for D1's reason: the throw lands mid-tick.
   - `ModelLimit` reaches solverBot through the import door `solverView.js`, which gains one re-export line. The switch name is in `SOLVER_ENV_NAMES`.
4. **`solveProgress.js`.**
   - `REFUSAL_KINDS` gains `model-limit`, placed after `error` and before `soft-lock`. This is an addition: `other` stays last and `soft-lock` stays second to last. The RK pin in `solveProgress.test.js` is extended by that one entry.
   - `progressKind` gains one rule: obstacle kind `model-limit` → `model-limit`. OFF, no error carries that obstacle.
   - `progressSegment`'s `'threw'`/`'refused'` line needed no edit: the outermost conversion means it already sees a `SolverRefusal`.
5. **`seedlingCanCross.classifyError`** (a consumer, not a model file). A by-name refusal whose cause is a `ModelLimit` keeps the verdict the plain throw had, `model-refused`, and adds `limit`. Without this, ON would have flipped it to `cannot`, a claim about the game the model cannot make.
6. **`flashPanel/seedlingSolveWatch.js`.** One `WHY_TEMPLATES` row for the new kind, because its gate requires a template for every listed kind. OFF, it is never drawn.
- **OFF identity:**
  - Acceptance md5 `391322d6…` at base equals the md5 OFF.
  - The ON md5 is identical too: the acceptance batch never fires a wand into a limit.
  - The OFF solve's plan, answer and message are byte-identical.
  - The only OFF-visible difference is the class name listed in §2.

## 5. Rows and bounded vitest

`hammerModelLimit.test.js` has 7 rows, all green in 0.47 s. The witnesses are in `frontend/modules/seedlingDemo/fixtures/model-limit-evidence/witness-legs.json`, named by leg key.

- **The switch:** default OFF; the env name is in the table.
- **Row A** (`level_63__r0c1 <- in_L62_240_304 -> exit:out_teleporter_0_48`, `wandShotTrapBodies` pinned false, primary = wand):
  - OFF: a `ModelLimit`, not a refusal; outcome `threw`; totals `{bound 1, exhausted 2, error 1}`; `lastWhy.name` `ModelLimit`; answer `{ok: false, kind: 'refusal', message}`.
  - ON: a `SolverRefusal` with the verbatim words, `cause` a ModelLimit, and the obstacle carrying the five bodies; outcome `refused`; totals `{bound 1, exhausted 2, model-limit 1}`; `classifyError` gives `model-refused`.
- **Row B** (fidelity's ask), on `level_40__r0c53 <- in_L41_0_160 -> exit:out_teleporter_944_96`, with `wandShotTrapBodies` AND `wandShotEnemyBodies` ON:
  - **Census.** The press census's Enemy-typed classes outside the boxed rosters and bridged chasers are DarkTrap, Grenade, Drill, IceTrap, LavaTrap, SandTrap, Turret and WallFlyer. With the two new keys ON (and `wandShotChaserBodies` at its shipped ON), every one is placed.
  - **The witness.** What no key models is the IceTurret beside a WandShot. On the extract only L40 (`iceturret@472,400`) and L98 (`iceturret@104,24`) hold one. So row B's limit is `wandshot-iceturret-order`.
  - OFF: threw, kind `error`. ON: refused, kind `model-limit`, obstacle `{limit: 'wandshot-iceturret-order', level: 40, bodies: ['iceturret@472,400']}`.
  - An aside from the census: the comma form `SEEDLING_CONTACT_FIDELITY=wandShotTrapBodies,wandShotEnemyBodies` turns the shipped-ON `wandShotChaserBodies` OFF. My first probe of L40 then refused on 15 unplaced chasers (bob, bobsoldier, puncher). That was the probe's env, not a gap: the row uses `withContactFidelity`, which keeps the defaults.
- **Row C:** the fidelity WANDTRAPBODIES L63 press tape with the key OFF throws a `ModelLimit` (also an `Error`) with `{limit: 'wandshot-unboxed-bodies', level: 63, bodies}` and the shipped words verbatim. The model throws the same object with the switch ON (no `refusalByName`), and the source holds exactly the eight limit ids, in order.
- **Bounded vitest.** Every `*.test.js` naming `solveProgress`, `REFUSAL_KINDS`, `progressKind`, `REFUSAL_BY_NAME`, `classifyError`, `SOLVER_ENV_NAMES` or any converted throw's words (`grep -arlE`): 110 files, of which `fidelityWandTrapBodies.slow.test.js` is in the slow tier and was not run.
  - First run: 109 files, **1461 passed, 1 failed**. The failure was `seedlingSolveWatch.test.js`'s "every listed kind has a WHY template", fixed by item 6 of §4.
  - Re-run of `seedlingSolveWatch.test.js`, `seedlingSolveProgressView.test.js` and `frontend/modules/procgenDocs/` (the link-census pins for the docs edit): 10 files, 574 passed.
- **Regenerations:**
  - `census-seedling-solver-surface.mjs --write`: it added `import:ModelLimit` and the levelRun line shifts. I classified the row (`seedling`/`constant`, with its why), and `--check` is GREEN (376 rows).
  - `generate-procgen-reference.mjs` (README word counts).
  - `generate-docs-index.mjs` (the procgenDocs index; quickLaunch unchanged).

## 6. Page play / game witness

None. This is a classification change. No game behaviour moves and no game witness applies. The #149 page run was not replayed: the cloud has no page session, and §3 rebuilds its shape in node.

## 7. Census: which seed-1 divergence-sweep legs it can move

- **No leg's plan, ticks, hits or pass can change**, ON or OFF. The switch only renames how a solve that already stopped is reported.
- **ON** moves exactly the legs whose solve today ends `threw` with one of the eight limits: their outcome becomes `refused` and their kind `model-limit`.
- **In node, with the sweep's own staging** (the AP sphere inventory, no Wand for the L63 legs): none of the 29 L63 legs throws. The L63 legs move only when the walk holds the Wand as primary, as #149's did, and the solve's press fires it:
  - legs 530 (`… <- in_L61_224_48 -> exit:out_teleporter_64_0`) and 542 (`… <- in_L62_240_304 -> exit:out_teleporter_0_48`) do;
  - leg 552 (`level_63__r10c2 <- in_L65_32_0 -> exit:out_teleporter_0_208`) refuses earlier, on the spear bridge.
- **L40** `level_40__r0c53 <- in_L41_0_160 -> exit:out_teleporter_848_0` and `… -> exit:out_teleporter_944_96` move under the same condition: Wand primary and a press.
- **Not measured:** the browser sweep (wasm runtime). Its inventories come from the route, so whether a leg holds the Wand there is the sweep's own fact.

## 8. What the brief got wrong (measured)

- "`solveProgress.js:657` marks any non-`SolverRefusal` as `'threw'`" is right. But that line needed no edit: the solver's existing outermost by-name conversion (housekeep D1's `refusingByName`) runs inside `progressSegment`. The `solveProgress` change is the new kind and its rule.
- #149's path (`verb:bridge/walk`) was not the one reproduced. The node rebuild reaches the same throw through `verb:hold/…/rung:kill/arm:light/walk`. The conversion is at the throw, so any verb's path behaves the same way.
- "This changes only the thrown class" is true of the message. The class is still visible (§2 lists where): `lastWhy.name` and `classifyError`'s `cause.name` read `ModelLimit` OFF.
- The brief did not mention two more consumers that needed a hunk: `seedlingCanCross.classifyError` (to keep `model-refused`) and `seedlingSolveWatch`'s WHY template (its gate).

## 9. Residue and hand-overs

- **Fidelity.** The `levelRun` throws of the same flavour outside the WandShot family (listed in §4) are left as plain `Error`s. Each is a one-line class swap plus a limit id, if fidelity wants them on the same path. A `ModelLimit` raised outside the solve's own advance (a preview or fork run) would still be named at the outermost segment. In that case its inner frames read `error` and its root reads `model-limit`, so totals would show both. Forks that swallow `levelRun:` throws by message (`solverBot` `:13574` and its siblings) are unchanged, because the words are unchanged.
- **Progress.** ON, `lastWhy.key` reads the root (`segment/goal#0`), not the deepest frame. `noteLast` keeps the key only for the same object, and the outermost `SolverRefusal` is a new object. Existing by-name refusals behave the same way. A fix (`same` also when `x.cause === lastSource`) would change those refusals' OFF snapshots, so it was not made.
- **Landing.** The user's SHA-bound OK is needed (the planner asks). Train-tier: this slice does not touch solverBot's hammer, fidelity, a generator or `tileStep`; it only adds a catch-side name.
