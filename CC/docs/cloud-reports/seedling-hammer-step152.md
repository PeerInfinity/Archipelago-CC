# seedling-hammer-step152 — step 152 hitless under `WALK_BLADE_ARM`

Opus cloud slice. Planner: `seedling-hammer-phase-planning-23`. ⚖ The user, 2026-12-07: *"Step 152 hitless
(Recommended)"*, measure first, switch-guarded OFF. Landing needs the user's own SHA-bound OK (the planner asks).
Evidence: `seedling-hammer-step152-evidence/`.

## 1. SHAs

- **Start:** `23865d97a0` (`hammer-stack-off7`).
- **Branch:** `claude/step152-hitless-walk-blade-arm-n8suaq`.
- **Commits:** `a832a629` (the switch + its rows), `4f0f2a5b` (evidence + doc numbers). **Head:** the commit that
  carries this report.
- No planner follow-up arrived during the slice.

## 2. The answer first

- **The one thing to know first:** two fixes make step 152 hitless, and **only the existing kill-phase switch reaches
  the page.**
  - **`SEEDLING_PRESS_KILL_BOMBS=1`** (an existing switch, OFF; `pressKillCost.js`): the press kill prices the lobber's
    blasts.
    - Step 152 then ships a **hitless dashless plan, 2388 t, in 1,334 work units**.
    - That fits the page's held retry (2,560 units; not the first 640).
    - The wasm game plays it with **0 hits, ×2 fresh pages**.
    - I did not census it. It is another slice's switch, and its rows are a hand-over (§ 9).
  - **This slice's switch** (below) makes the unbudgeted ask hitless (2041 t), but needs ~30,000 units. It moves
    nothing on the page today.
- **Switch built:** `SEEDLING_HIT_AVOID_PLAN_PASS` (`jsRuntimeSolver.HIT_AVOID_PLAN_PASS`, OFF; `withHitAvoidPlanPass`).
  It runs on the solve **worker** thread (inside `solveAnytime`); no main-thread mapper reads it.
- **What this switch fixes:** the hit-avoid pass was asking the **wrong search**, not too few delays.
  - `HIT_AVOID_PASS` always re-runs `passes[0]`, the **dashless** search.
  - At step 152 the dashless search refuses from every start (16 of 16 tries).
  - The hit plan came from the **full** pass. The full search from **10 ticks later** is hitless.
  - No delay past 16 is needed. `HIT_AVOID_MAX_DELAY` is unchanged.
- **Result, step 152** (L40 "Totem Part 64,144", unbudgeted ask as the survey and hit-ship asked it):

| Arm | Ships | Hits |
|---|---|---|
| `WALK_BLADE_ARM=1` (OFF) | full, 2043 t | **1** (`bomb:bombpusher@112,128#7`, t1576) |
| + `HIT_AVOID_PLAN_PASS=1` | hit-avoid on full, delay 10, **2041 t** | **0** |
| off6 eight + WBA + switch | hit-avoid on full, delay 10, **2041 t** | **0** |

- **Game:** the wasm game (p4h) plays the 2041 t plan with **0 hits, ×2 fresh pages**. The control 2043 t tape takes
  its hit at game tick 1575.
- **Census** (the WBA set, `--through=end`, shipped hits counted through `solveAnytime`):
  - END full: shipped-hit steps go from **2 (24, 152) to 1 (24)**.
  - Route-only: unchanged, **1 (141)**.
  - Solved counts are unchanged: 232/254 full, 188/227 route-only. The survey path never reads the switch.
- ⚠ **On the page, ON moves nothing today.** This ask is budget-cut **before any plan**, OFF and ON alike:
  - The ladder alone needs **3,913 work units**: dashless 1,288 + full 2,625.
  - The page's budget is 640 work units (2,560 on the held retry).
  - The hit-avoid pass's upgrade window is 85 units; one full search is ~2,600.
  - So the fix is real for unbudgeted asks (node, the survey, the in-place service). It reaches the page only if the
    budget grows.
- **Cost per ask** (unbudgeted, node):
  - Step 152: hit-avoid 26,083 units / 563 s ON, against 22,498 units / 524 s OFF (16 failed dashless tries).
    That is +14 % work and +6 % wall over the whole ask.
  - Where nothing hitless exists, ON adds the full search's 16 tries:
    - Step 24: +19.2 s.
    - Step 141: +11.2 s.

## 3. The reproduction (measured)

**Step 152, `SEEDLING_WALK_BLADE_ARM=1`** (`step152-rows.txt`):

- Survey: SOLVED 2043 t, 1 hit at t1576 (`bomb:bombpusher@112,128#7`), under the trace row `t1511 kill` (`arm: press`,
  target `spinner@192,128`).
- `solveAnytime`:
  - dashless refused.
  - full 2043 t / 1 hit.
  - hit-avoid: no hitless plan, 16 tries, 444 s.
- This matches hit-ship's row exactly.

**Which search?** (`experiments.txt`; `tools/exp-*.mjs` run one request inside the survey's step child):

- `solveAnytime` with `passes: [full]` gives **2041 t / 0 hits** (`pass: 'hit-avoid'`).
  - In that request `passes[0]` *is* full, so the hit-avoid pass asked the full search.
- The same process then ran `[dashless]`, `[full]` again and `[dashless, full]`.
  - The two `[full]` answers are identical: 2041 t / 0.
  - The ladder `[dashless, full]` is the 2043 t / 1-hit answer.
- So this is the pass the hit-avoid asks, not state that leaks between solves.

**Delays past 16** (`exp1`: one pass at a time after D idle ticks; that pass's own hit-avoid also ran):

| D | dashless | full |
|---|---|---|
| 24 | refused | refused |
| 28 | 2290 t / 2 hits | refused |
| 32 | 2160 t / 1 hit | 1906 t / 0 hits |
| 36 | 2387 t / 1 hit | 2087 t / 0 hits |
| 40 | refused | 2083 t / 0 hits |
| 44 | refused | 2079 t / 0 hits |
| 48 | refused | refused |

- Dashless never ships hitless at any measured D.
- The hitless retries hit-ship saw at D = 40 were the full pass's.

**Why the kill does not bill the bomb** (partial):

- `OPP_PRESS_FALLBACK` does redo the kill (count asked 1 / solved 1).
- But `SEEDLING_OPP_FALLBACK_HITS=1`, which refuses a redo that took a hit, leaves the plan unchanged: 2043 t / 1 hit
  (`opp-fallback-hits-152.txt`). So the t1576 hit is not the fallback redo's.
- The press kill's executor (`execKillByPressOnce`) never reads the hit ledger. Its no-hit rule is its forecast's.
- `PRESS_KILL_BOMBS` (the forecast pricing a lobber's blasts, `pressKillCost.js`) is **OFF** by default. That is why
  the kill does not see bomb #7. With it ON (`pkb-152.txt`):
  - The survey's single full solve REFUSES (a collect-stance corridor).
  - `solveAnytime` ships **dashless 2388 t / 0 hits**; the full pass refuses.

| `PRESS_KILL_BOMBS=1` ask | Ships | Work units | Wall |
|---|---|---|---|
| Budget 640 | no plan (cut) | 642 | — |
| Budget 2,560 (held retry) | dashless 2388 t / 0 hits | 1,334 for the dashless pass | 40 s |
| Unbudgeted | dashless 2388 t / 0 hits | 5,745 | 65 s |

- My switch is not reached in any of these (the plan in hand is already hitless).
- The game plays the 2388 t tape with 0 hits on 2 fresh p4h pages (`game-witness.jsonl`).

**Under the page's budget** (`exp-budget`):

- `budgetWork` 640 and 2,560 (window 85): **no plan**, OFF and ON (the passes are cut by `budget`).
- `budgetWork` 1e8 with no window: OFF 2043 t / 1 hit (26,411 units); ON 2041 t / 0 hits (29,996 units).

## 4. Design + change, OFF identity

**`HIT_AVOID_PLAN_PASS`** (`jsRuntimeSolver.js`, worker thread):

- **When:** the plan in hand still takes a model hit (`planTakesHit`) and `HIT_AVOID_PASS` is ON.
- **What:** `hitAvoidPassesFor(passes, best.plan)` returns `[the plan's pass, passes[0]]`. It returns `[passes[0]]` when
  the plan came from `passes[0]` or names no pass in the list.
- **Each pass in turn:** the unchanged `hitAvoidPass`, with the same delays (1 … 16), the attempt's work clock and the
  window per try-set.
- **Stop:** once the plan in hand is hitless.
- **Replace:** only through `betterAnswer`, so only a hitless plan ever replaces a hit one.
- **Stamps:** the row carries `of` (the pass asked); the plan carries `hitAvoidOf`.
- **OFF:** the original three lines run verbatim, in an `else` branch.
- **Why this and not a wider delay set:** the measured cause is the pass. Delays ≤ 16 already contain the hitless plan
  (delay 10). It is also the general fix: it asks the one search known to solve from this start. A wider delay set on
  `passes[0]` (dashless) never ships hitless here at any D (§ 3).
- **Why not a kill-phase hit-avoid:**
  - The existing kill-phase switch `OPP_FALLBACK_HITS` does not touch this hit.
  - A new kill rung is `solverBot.js` / fidelity territory that other slices are editing.
  - The plan-level pass needs no `solverBot.js` hunk at all.

**Files:**

- `jsRuntimeSolver.js`: the switch, the wrapper, `hitAvoidPassesFor`, and one guarded block at the hit-avoid call site.
- `solverEnvChannel.js`: the env name, in sorted order.
- `hitAvoidPlanPass.test.js`: new.
- Docs: `seedling-bot.md`, plus the regenerated `README.md` and `docsIndex.js`.

**No single-game constant:** the logic reads pass names and the `modelHits` stamp only.

**OFF identity:** acceptance md5 (`node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum`):

| Tree | md5 |
|---|---|
| Base `23865d97a0` | `391322d681b7aa0229d94b3f6906d024` |
| Head (with the switch) | `391322d681b7aa0229d94b3f6906d024` |

**Regenerations:**

- `census-seedling-solver-surface.mjs --write`: 382 rows, unchanged; `--check` GREEN.
- `generate-procgen-reference.mjs` and `generate-docs-index.mjs`: regenerated.

## 5. Rows + bounded vitest runs

**`hitAvoidPlanPass.test.js`** (new, default tier), 7 tests:

- The switch ships OFF, and its env name is in `SOLVER_ENV_NAMES`.
- The wrapper restores the switch, also on a throw.
- `hitAvoidPassesFor` under OFF, under ON, and the switch default.
- A source pin: one reader, inside the hit-avoid guard; OFF's three lines verbatim; no single-game pattern.

**Bounded runs, all green:**

| Run | Files | Tests |
|---|---|---|
| `hitAvoidPlanPass`, `hammerChaserStand`, `solverEnvChannel`, `hammerFewerHits` | 4 | 37 |
| The six `SOLVER_ENV_NAMES` uniqueness readers (`fidelityDeadFrame2`, `fidelityWandChaserHit`, `fidelityWandEnemyBodies`, `hammerEntry37Wall`, `phasePartialPrefix`, `walkBladeArm`) | 6 | 147 |
| `frontend/modules/procgenDocs/` + `hitAvoidPlanPass` (after the doc edit) | — | 504 |

**The measured rows** (survey `--only=152` with the hit-ship loader; `step152-rows.txt`):

| Row | Ships | Hits | Anytime |
|---|---|---|---|
| WBA alone (OFF) | full 2043 t | 1 | 537 s |
| WBA + switch | 2041 t, `of: full`, delay 10, 10 tries | 0 | 604 s |
| off6 eight + WBA + switch | 2041 t, `of: full`, delay 10, 10 tries | 0 | 586 s |

The witness is a whole-route survey step, about 10 minutes, so it is not a vitest row.

## 6. Page play / game witness

- **Tapes** (`tapes/`): built with `buildStagedTape` from the anytime plan.
  - The equips come from `plan.equipsAt`.
  - The conversion is checked: the full-pass tape's inputs, boot and equips equal the survey's own walk tape byte for
    byte.
- **Player:** `tools/game-hits.mjs`, hit-ship's driver. It plays each tape on `seedling_bot_ap_p4h/game.html` and
  records every rise of `botStatus.hits` (`game-witness.jsonl`).

| Tape | Page | Finished | Ticks | Level | Game hits |
|---|---|---|---|---|---|
| `step152-ladderOn` (2041 t) | fresh page 1 | yes | 2041 | L40 | **0** |
| `step152-ladderOn` (2041 t) | fresh page 2 | yes | 2041 | L40 | **0** |
| `step152-fullOnly` (control, 2043 t) | fresh page | yes | 2043 | L40 | **1**, at tick 1575 (the model's t1576) |
| `step152-pkb-dashless` (`PRESS_KILL_BOMBS=1`, 2388 t) | fresh page 1 | yes | 2388 | L40 | **0** |
| `step152-pkb-dashless` (`PRESS_KILL_BOMBS=1`, 2388 t) | fresh page 2 | yes | 2388 | L40 | **0** |

- **Not checked on the game:** that the placement was collected. The driver reads hits, ticks and level only. The
  model's run reaches the goal (the solve's own success).

## 7. Census

**Survey** `--through=end`, the WBA set (`arm-env.txt`) + the switch (`census.txt`):

| Route | Solved | Survey hit steps | Ships a hit via `solveAnytime` |
|---|---|---|---|
| END full | 232/254 | 4 (24, 152, 206, 224) | **1 (24)** |
| END route-only | 188/227 | 3 (103, 141, 158) | **1 (141)** |

- The WBA-set baseline is hit-ship's at the same base SHA: 232/254, ships 2 (24, 152); 188/227, ships 1 (141).
- I re-measured its step 152 here, identically.
- Steps 24 and 141 (the L16 → L17 pit arrival, `bob@96,32`): ON asks full ×16 and dashless ×16, and finds no hitless
  plan.
- L82 and L22: dashless already ships hitless, so the switch is never asked there.

**Divergence sweep, seed 1, inv mode, p4h, page-legs 1, `--solver-env`** (`sweep-l40.jsonl`): the WBA set was
`SEEDLING_WALK_BLADE_ARM=1`, ON added the switch.

| Leg (key) | OFF | ON |
|---|---|---|
| `level_40__r4c4 <- in_L41_0_160 ~> level_40__r0c53 -> location:Level 040 - Totem Part 64,144` | refused (ladder exhausted, `chaser:puncher@816,128`) | refused, identical |
| `level_40__r4c4 <- in_L42_240_336 ~> level_40__r0c53 -> location:Level 040 - Totem Part 64,144` | done, 1239 t, room hits 0 | done, 1239 t, room hits 0 |

In today's list those legs are ids 828 and 830.

**Which seed-1 legs the change can move, and why:**

- **The rule:** a leg moves only where the ladder's best plan takes a model hit, came from a pass other than
  `passes[0]` (full), and the full search from a start 1 … 16 ticks later fits inside the hit-avoid window.
- **On the page that window is 85 work units**, far below one full L40 search, so no seed-1 leg is expected to move at
  today's page budget.
- The two Totem 64,144 legs do not move: one refuses (no plan in hand), and the other is already hitless.
- I did not run the whole 896-leg sweep.

## 8. What the brief got wrong (measured)

- **"Let hit-avoid try delays out to ~48 ticks":** the delays were not the limit.
  - The hitless plan is at **delay 10**, inside today's 16.
  - The pass tried was the limit: `passes[0]` = dashless refuses at every delay.
  - A wider delay set on dashless never ships hitless at D ∈ {24 … 48}.
  - Hit-ship's D = 40 hitless retry was the **full** pass's answer.
- **"A kill-phase hit-avoid may be the general one":** right, and it already exists.
  - `OPP_FALLBACK_HITS` (the fallback-redo audit) does not move the hit.
  - `PRESS_KILL_BOMBS` (the kill's forecast pricing the lobber) does: hitless, at a tenth of the wall time, and within
    the held retry's budget (§ 3).
  - It is a broader, older switch. Flipping it is its owner's census, not this slice's.
- **"This unblocks flipping the 4th WBA switch":** for this slice's switch, only in unbudgeted asks.
  - On the page this step-152 ask (WBA alone) is budget-cut with no plan, OFF or ON, at 640 and at 2,560 work units.
  - So on the page `WALK_BLADE_ARM` alone turns step 152's REFUSAL into a budget-cut no-plan, never a shipped hit.
  - The hit-ship 1-hit ship is the survey's / in-place service's.
  - With `PRESS_KILL_BOMBS` also ON, the held retry ships it hitless.
- **A mid-slice misreading of my own, corrected:** I first read the `[full]`-only answer as cross-pass state leakage.
  The order experiment (`exp4`) shows there is none.

## 9. Residue / hand-overs

- **The page budget** (for the planner): step 152 needs ~3,900 units before any hit-avoid. To reach the page, either
  the budget/window grows, or the full pass gets cheaper on L40. A budget question, not this switch's.
- **The kill's unpriced bomb — the page-reaching fix (hand-over, for the planner):**
  - The press kill's executor took `bombpusher@112,128#7` at t1576, because `PRESS_KILL_BOMBS` is OFF.
  - WBA + `PRESS_KILL_BOMBS=1` ships step 152 hitless (dashless 2388 t, game-witnessed ×2) within 2,560 units.
  - Owed before it could flip with the WBA set:
    - Its own census: survey END full and route-only, and the L40 sweep legs, with PKB in the WBA set.
    - Why it is OFF today (its history).
  - I did not run that census.
  - This slice's switch stays useful only where a full-pass hit plan has a hitless later start within the window.
- **Steps 24 / 141** (L16 → L17 pit arrival hit): unchanged; hit-ship's ruling question stands.
- **Not run:** the whole divergence sweep; a page play through the JS runtime page (budgeted, it would be the cut);
  a whole-game walk (not asked).
- **Scratch processes:** none left. The dev server I started (`serve-nocache.py`, port 8000) was stopped by PID.
