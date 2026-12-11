# seedling-hammer-l65-wba2: L65→L68 with WALK_BLADE_ARM on the flip base (MEASURE FIRST; no code change)

Opus cloud slice. Planner: `seedling-hammer-phase-planning-26`. ⚖ The user approved the slice on 2026-12-11: *"L65→L68 chaser
wall"*. Measure first; any fix is switch-guarded OFF. Landing needs the user's own SHA-bound OK (the planner asks).
No planner follow-up reached this session, so the scope is the brief's. Evidence: `seedling-hammer-l65-wba2-evidence/`.

## 1. Start SHA, head, branch

| | |
|---|---|
| start | `0567809796602c3e21ed9668f4efe1bbd8852dec` (`hammer-base-l65wba` = `hammer-stack-off8` @46e54c48f3 + `hammer-flip-wba` @723ae33834) |
| branch | `claude/seedling-hammer-l65-chaser-cwpzal` (the session's designated branch) |
| commits | step 1 evidence · step 2a + 5 evidence · OFF-control row diff · captured-request replays · this report (the last) |
| head | the commit that carries this report. Every commit after the start touches only `CC/docs/cloud-reports/` |

## 2. The answer first

- **The one thing to know first:** at this base, **`WALK_BLADE_ARM` ON is clean by every measure the brief names.** No code
  change was made and no switch was built. The planner can propose the flip of `SEEDLING_WALK_BLADE_ARM` (it runs on the solve
  WORKER thread, inside solverBot's `walkTo`; no main-thread mapper reads it).
- **L65 → L68 `(184,64)`**, chained from S1 37:8, at the page budget (640 / 85):

| arm | L65 → L68 | chain 37:8 → L65 → L68 → Health |
|---|---|---|
| WBA OFF, base defaults | **REFUSED** (`d1d95c6dd55d`): the model cannot fly the wand selection's WandShot past `turret@64,112` (a `ModelLimit`; `WAND_SHOT_ENEMY_BODIES` is OFF by default) | stops at L65 |
| WBA OFF + `WAND_SHOT_ENEMY_BODIES=1` (the whole-game ALL+ key) | SOLVED `b66bb6016c58`, 695 t, **1 hit** `chaser:bob@208,80` t1282 (the old wall, unchanged) | 1496 t, 1 hit |
| **WBA ON** (either fidelity) | SOLVED `00ff039aabc7`, **593 t, 0 hits** | **1253 t, 0 hits, 0 deaths** |

- **Step 152** (L40 Totem Part 64,144), the page's way (640, then the held retry at 2,560), WBA ON: **hitless**, dashless
  2388 t, 0 model hits, 1,334 units. It is the same plan OFF (identical inputs; ON adds two equips). The game (p4h) plays the
  ON tape with **0 hits ×2**. The 1-hit plan that held the arm OFF is gone, because `PRESS_KILL_BOMBS` is now ON.
- **Survey `--through=end`, WBA OFF vs ON:** END full 254 steps, **0 movers** (230 solved, the same 3 hit steps 24 / 206 /
  224, 0 timeouts). Route-only 227 steps, **0 movers** (187 solved, the same 3 hit steps 103 / 141 / 158). **0 steps gain a
  hit, 0 hitless solves lost.**
- **Captured requests** (re-measure-10's 60 committed requests, base defaults): 51 identical. 9 move, **every one hitless in
  ON**: 7 get shorter, and 37:3 goes from a refusal to a 222 t hitless plan (2 captures). Nothing is lost.
- **Game witness** of the ON chain: fresh p4g ×2 and p4h ×1, **0 game hits**, row-identical to the model through 1244 of
  1253. The OFF control (+ENEMY_BODIES) takes its hit in the game at tick 1282, the model's tick.
- **md5 OFF:** `391322d681b7aa0229d94b3f6906d024` at the base and at the head (no code moved).

## 3. The reproduction (measured)

Recipe (`tools/chain.mjs`): the l65-l68-hit slice's chain, on the repo's committed fixture
`fixtures/whole-game-wasm-remeasure-10-evidence/S1.stop-requests-32-33-37.jsonl.gz` (37:8, identical to re-measure-11's S1 per
that report). Solve 37:8. Then chain its keys and equips as the prefix, re-take the live digest, and solve `reach-exit (184,64)`
with budgets 640 / 85. Then solve L68 Health `(16,16)`. Finally, replay the whole tape fresh. The flip's five switches are at
their new defaults (ON); no `SEEDLING_*` is set except as named. Files: `chain-*.txt`.

| arm (env) | 37:8 | L65 → L68 (passes) | Health | fresh full replay |
|---|---|---|---|---|
| base (none) | 617 t, 0 h, `6fc9184e21ed` | dashless refused w56, full refused w39 → **REFUSED**, `budgetCut` false (`chain-base-off-fullmsg.txt`) | — | — |
| `WAND_SHOT_ENEMY_BODIES=1` | 617 t, 0 h | dashless 697 t/1 h w58, full 695 t/1 h w144 (window), hit-avoid cut by window after 2 tries → **695 t, 1 hit**, `budgetCut` false | 184 t, 0 h | 1496 t, `chaser:bob@208,80@t1282` |
| `WALK_BLADE_ARM=1` | 497 t, 0 h, `948269aa1764` (the arm equips the sword at t0 in L63) | dashless 667 t/0 h w57, full 593 t/0 h w143 → **593 t, 0 h**, work 200 | 163 t, 0 h | **1253 t, 0 hits, 0 deaths** |
| `WALK_BLADE_ARM=1` + `ENEMY_BODIES=1` | identical to the row above, answer for answer | | | |
| `WALK_BLADE_ARM=1`, prefix 37:8 solved with the arm OFF (the train row's setup) | 617 t | 593 t, 0 h, `00ff039aabc7`; arm rows `{t617, L65, from wand, slot 0}` ×2 | 163 t | 1373 t, 0 hits |

- At base defaults the OFF leg now **refuses rather than ships the hit**. The walk still presses `primary` with the wand
  selected. With `WAND_SHOT_ENEMY_BODIES` OFF the model throws `ModelLimit` (`wandshot-unboxed-bodies`, `turret@64,112`) on
  that WandShot, and the solve reports it. With that key ON the press flies, and the old probe-versus-drive bob hit
  (l65-l68-hit §3.2) reproduces byte for byte.
- Under either fidelity, ON selects the held sword before the walk, so the press is the swing the probe priced. The leg is
  hitless, and every answer equals the l65-l68-hit slice's ON numbers.

**Step 152** (`step152/off.json`, `step152/on.json`; survey `--only=152` with the pkb-wba `exp-page.mjs` hook, which runs
`hammerHitPlanRetryRows.pageLadder`, then an unbudgeted `solveAnytime`):

| arm | survey's single full solve | page 640 | page held retry 2,560 | unbudgeted |
|---|---|---|---|---|
| OFF | REFUSED (collect stance: no corridor) | cut (dashless 641 / full 1) | **dashless 2388 t, 0 h** (1,334); full cut by window (1,227) | dashless 2388 t, 0 h; full refuses |
| ON | REFUSED (the same text) | cut (641 / 1) | **dashless 2388 t, 0 h** (1,334); full cut by window (1,227) | dashless 2388 t, 0 h; full refuses |

Both page tapes (`tapes/step152-*-page.json`) have identical inputs. ON adds two equips, `{t707, slot 0}` and `{t729,
slot 1}`: the arm selects the sword for one walk, and the next verb reselects. These match the pkb-wba slice's arm B, which
already had WBA in its set.

## 4. Design + change, OFF identity

**No change.** The premise of step 3 holds: L65→L68 is hitless, step 152 is hitless, 0 survey steps gain a hit, and 0 hitless
solves are lost. So by the brief's own rule there is nothing to fix, and no new switch was built.

| tree | acceptance md5 (`node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null \| md5sum`) |
|---|---|
| base `0567809796` | `391322d681b7aa0229d94b3f6906d024` (`md5-base.txt`) |
| head (code identical to the base) | `391322d681b7aa0229d94b3f6906d024` (`md5-head.txt`) |

The flip did not move the md5, as expected. No regeneration was owed (no code or docs under `docs/json/` changed).

## 5. Rows + bounded vitest runs

**None added, none run.** No code moved. The existing rows already pin this leg: `walkBladeArm.train.test.js` (train tier)
holds OFF = `b66bb6016c58` (695 t, 1 hit) and ON = `00ff039aabc7` (593 t, 0 hits) under both wand keys. This slice measured the
same two answers at the flip base (§3). A flip slice owes the usual re-pin of `walkBladeArm.test.js`'s "ships OFF" default row
and a train-tier dispatch at its tip. The mutant is moot without a change.

## 6. Page play / game witness

`tools/witness.mjs`: the l65-l68-hit witness with the slot translation (session `[0,1,3,2]` → fresh `[0,1,2,3]`; the
translated model equals the session model at every row), plus `game-hits.mjs`'s per-frame `hits` rises. One fresh page each,
headless, under the box lock. Row diffs: `tools/wcmp.mjs` (row 0 = the boot).

| tape | page | rows | first differing row | game hits (rises) | end |
|---|---|---|---|---|---|
| ON chain, 1253 t | p4g fresh #1 | 1254 | **1245** (L68 Health-pickup tail) | **0**, no rise | L68 (24,26.95), finished, error "" |
| ON chain | p4g fresh #2 | 1254 | 1245 (the same) | **0**, no rise | the same |
| ON chain | p4h fresh | 1254 | 1245 | **0**, no rise | the same |
| OFF + ENEMY_BODIES chain, 1496 t (control) | p4g fresh | 1497 | 1490 (the same tail) | **1 rise at tick 1282**, L65 (183.88,88.37) = the model's `bob@208,80@t1282` | L68 |
| step 152 ON page tape, 2388 t | p4h fresh ×2 | — | (not diffed) | **0**, no rise | L40, finished |

The 9-tick tail at the L68 Health pickup is pre-existing in both arms (l65-l68-hit §9.2: a pickup freeze, fidelity's).

## 7. Census

**No change, so no leg can move.** If the planner flips `WALK_BLADE_ARM`, this is what the flip moves:
- **Route surveys** (this base, ON vs OFF): END full 0 of 254, route-only 0 of 227 (`survey/summary.txt`, `survey/*.json.gz`).
- **Captured page requests:** 9 of 60, all toward shorter or newly hitless plans (`replays/summary.txt`):
  - S1 and P1 37:0, 459 → 428 t;
  - 37:3, refusal `8f63b305b6aa` → 222 t;
  - 37:4, 254 → 222 t;
  - 37:8, 617 → 497 t;
  - P1 38:1, 1830 → 1825 t.
- **Seed-1 divergence sweep:** the arm acts only when a walk starts in a room with strike bodies while the run holds a slotted
  blade with a non-blade selected. A fresh sweep page in inventory mode is granted the sword first, so every leg arrives with
  the sword selected. That is why the l65-l68-hit slice measured its 10 L65 / L68 legs identical OFF vs ON. Those legs, by key:
  - `level_65__r0c2 <- in_L63_32_304 -> exit:out_teleporter_0_128`;
  - `level_65__r4c11 <- in_L68_16_80 -> exit:out_teleporter_184_64`;
  - `level_68__r1c1 <- in_L65_184_64 ~> level_68__r3c1 -> location:Level 068 - Health`;
  - and the seven others listed in that report.
  - A leg moves only where a verb leaves a non-blade item selected before a later walk. Today's L40 Totem leg
    (`level_40__r4c4 <- in_L42_240_336 ~> level_40__r0c53 -> location:Level 040 - Totem Part 64,144`) is an example: the
    step-152 tape gains two equips, and its inputs do not change.
  - **Not re-run here** (the browser sweep was not asked for, and the box was saturated by the four surveys).

## 8. What the brief got wrong (measured)

- *"the plan takes 1 model hit, `chaser:bob@208,80`"*: true only under `WAND_SHOT_ENEMY_BODIES=1`, the whole-game ALL+ key. At
  this base's **defaults** the OFF leg **refuses** (a `ModelLimit` on the wand press against `turret@64,112`). It ships no hit.
  The same mechanism, a press with the wand selected, is behind both outcomes, and ON cures both.
- *"ON it shipped a 1-hit plan at survey step 152"*: that 1-hit plan was the survey's or the unbudgeted ask's
  (step152 §8: on the page it was budget-cut, never shipped). At this base, with `PRESS_KILL_BOMBS` ON, the survey's single
  solve **refuses** with ON and OFF alike, and the page ships hitless 2388 t in both arms. The arm does not move step 152's
  answer.
- *"Nobody has measured WALK_BLADE_ARM ON together with the flip"*: the pkb-wba slice's arm B was effectively the flip set
  with WBA. It moved 0 route steps against D (defaults + PKB). This slice confirms that at the real flip base.

## 9. Residue / hand-overs

1. **For the planner:** a flip slice for `WALK_BLADE_ARM`. Its default row in `walkBladeArm.test.js` must re-pin, and a
   train-tier dispatch (`unittests_frontend.yml -f train_only=true`) is owed at that tip.
2. **The L68 Health-pickup tail** (9 ticks, both arms): unchanged. It belongs to fidelity (l65-l68-hit §9.2).
3. **Survey hit steps unchanged by the arm:**
   - 24 and 141: the L16 → L17 pit arrival, `bob@96,32`. 141 is the same arrival on the route-only route.
   - 206, 224 and 103: L82 lava. Here `solveAnytime` already ships dashless hitless.
   - 158: L22 wallflyer. Here too `solveAnytime` already ships dashless hitless.
   - These rulings stand as before.
4. **Not run:** the divergence sweep, a whole-game walk (not asked for), and vitest (no code moved).
5. **Scratch processes:** none left. The dev server I started (`serve-nocache.py`, port 8000) was stopped by PID.
