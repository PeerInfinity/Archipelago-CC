# seedling-hammer-pit-budget: each sibling pit attempt runs on a share of the pass's budget

Slice `seedling-hammer-pit-budget` (Opus, cloud). Planner: `seedling-hammer-phase-planning-25`. ⚖ The user approved the
slice on 2026-12-10: *"(d) Pit rung budget"*. The approach was to measure first and keep the change behind the switch,
OFF. Landing still needs the user's own SHA-bound OK.

## 1. SHAs

- Start: `hammer-stack-off8` @ `baf927e3f3`.
- Branch: `claude/pit-rung-sibling-budget-b5rg43`.
- Head: this report's commit. The code head is `3ccfb994`, three commits on the base:
  - `e0d30b6d`: the per-sibling budget (`solverBot.js`, `pitLandingPick.js`, `jsRuntimeSolver.js`) and its default-tier rows;
  - `327ab372`: the witness leg at the page budget (helper option and row);
  - `3ccfb994`: the doc paragraph and the regenerated indexes.
- No planner follow-up arrived during the session.

## 2. The answer first

- **Switch:** no new one. The budget lives inside `PIT_LANDING_PICK` (`SEEDLING_PIT_LANDING_PICK`, OFF), in the rung
  `execReachPitLandingPick`, which runs only with the switch ON. The sub-knob `PIT_LANDING_PICK.siblingBudget`
  (default `true`) exists for the mutant.
  - OFF is byte-identical: acceptance md5 `391322d681b7aa0229d94b3f6906d024` at the base and at `327ab372` (the code head).
- **The design:** each sibling attempt gets `floor(left / (siblings still to try + 1))` units. `left` is what the
  pass's deadline has left, read through the new `shouldStop.unitsLeft()`; the extra share is kept back for the redrive.
  - A sibling that goes over its share is a failed try (`overShare`), and the goal's own plan stands.
  - The share's trip never latches the segment's deadline. The caller's own trip still latches it.
  - With no deadline (node, the survey, the bare pass, every committed solve), nothing is capped.
- **The witness** `level_16__r1c9 <- in_L17_32_48 ~> level_16__r3c7 -> exit:out_pit_7_3` at the page budget (640):

  | Run | Plan | The dashless pass | Wall (solo) |
  |---|---|---|---|
  | OFF | SOLVED 232 t, landing hit | 537 units, not cut; hit-avoid pass 86 | 2.8 s |
  | ON, base | SOLVED 232 t, same plan | **budget-CUT** (642 units, `deadline: time`); hit-avoid pass starved to 1 unit | 9.2 s |
  | ON, head | SOLVED 232 t, same plan (hash = OFF) | 625 units, **not cut**; hit-avoid pass 16 | 4.9 s |

- **The one thing to know first:** at the page budget the rung can never buy the hitless landing on this leg. The
  budget only makes the rung harmless there.
  - The own attempt alone spends 526 of the 640 units.
  - The hitless sibling (13,5) costs about 348 units, and its redrive costs the same again.
  - So a hitless solve needs at least ≈1,222 units.
  - The held retry at 2560 never happens on this leg: the first attempt already has a plan in hand, so the page plays it
    (`provisional`).
  - Even at a forced 2560 (§ 3), the base rung's redrive of (13,5) ran out of budget, so the hit plan stood.
  - The hitless 217 t pick happens only without a budget (node and the bare pass), as before.

## 3. The reproduction (measured)

**The setup:**
- The legs come from `seedling-divergence-legs.mjs --presets=seedling_playthrough`: 920 legs, **82** of them with an
  `out_pit_*` exit goal (§ 8).
- The dump is empty (`{entries:[],events:[],refused:[]}`), the bare pass's staging.
- A scratch probe sends the bare pass's exit-leg request through `solveAnytime` at `SOLVER_BUDGET_WORK` (640, window
  85). A refusal the budget cut would take one held retry at 2560 (`SOLVE_RETRY_BUDGET_FACTOR`), with the passes from
  the cut on.
- The units per sibling are counted with the solve-progress hook (emit-only). Each ask point is bucketed by
  `PIT_LANDING_PICK_COUNTS.tried`. A picked sibling's redrive falls in the last bucket.

**Base, switch ON, the witness, per sibling attempt (asks, wall):**

| Bucket | 640 | forced 2560 | no budget (in place) |
|---|---|---|---|
| the goal's own attempt | 526, 2.25 s | 526, 2.2 s | 526, 2.5 s |
| (12,3) | 91, 6.9 s; **the budget latches here** | 477, 13.6 s | 318, 14.0 s |
| (13,4) | 0, 0 s (latched) | 0, 0.19 s | 0, 0.2 s |
| (13,3) | 0 (latched) | 317, 0.53 s | 317, 0.6 s |
| (13,5) | 0 (latched) | 355, 0.55 s (acceptable) | 355, 0.5 s (acceptable) |
| (14,4) | 0 (latched) | 457, 14.1 s | 298, 12.6 s |
| (14,3) + redrive | 0 (latched) | 313, 0.5 s; **the redrive is cut** | 672, 1.2 s (redrive included) |
| Result | 232 t, hit, pass budget-cut | 232 t, hit, pass budget-cut, `redrive` refused at `walk` | **217 t, 0 hits**, (13,5) picked |

- The in-place counts are smaller on the expensive siblings, because the preview meter asks only under a fine deadline.
  The budgeted counts are the real units.
- At 640 the five siblings after (12,3) cost ~1 ms each. Their refusals are the latched `walk` trip, not their own.

**Which legs no longer fit the page budget with the switch ON (base):** none refuses. The witness is the only leg the
rung is asked on (asked 1 on the witness, 0 on the other 81). Its first attempt still returns a plan, but its dashless
pass is budget-cut (the only `limit: budget` row in the whole ON census). Every one of the 82 legs answers in the first
640 attempt, ON and OFF: 0 held retries.

## 4. Design and change; OFF identity

**`solverBot.js`** (two new functions next to `pitSiblingTryFailure`, and the rung's call site):
- `pitDeadlineUnitsLeft()`: `activeDeadline.shouldStop.unitsLeft()`, or `null` when there is no deadline or its
  `shouldStop` does not say.
- `withPitSiblingShare(share, fn)` runs one sibling attempt with these rules:
  - every ask goes to the caller's `shouldStop` first, so one unit still buys what it buys now;
  - past `share` asks, every site answers stop, for this attempt only;
  - afterwards the deadline's latch (`first`, `tripped`, `sites`) is put back, unless the caller's own `shouldStop`
    answered stop: its bound belongs to the segment;
  - `share === null` runs `fn()` exactly as before.
- The rung:
  - `attempt(s, share)` records `share`, `units` and `overShare` on the note row, only when the attempt was capped;
  - `row.ok = joined && !overShare`;
  - the loop passes `pitSiblingShare(pitDeadlineUnitsLeft(), siblings.length - i)`;
  - the redrive is uncapped (it runs on the pass's own budget).
- **`pitLandingPick.js`:**
  - `pitSiblingShare(left, remaining)` returns `floor(max(0, left) / (remaining + 1))`. It returns `null` when `left` is
    null, undefined or not finite, or when `siblingBudget` is false.
  - A try that fits its share never shrinks the next share. A try cut at its share overruns it by at most one ask per
    deadline site (measured: +1 to +2).
- **`jsRuntimeSolver.js`:** `withUnitsLeft` puts a non-enumerable `unitsLeft()` on the deadlines of `passShouldStop`
  (the budget, or the window when the window counts every ask), `hitAvoidPass` and `standBombsPass`. Reading it spends
  nothing; only the rung reads it.
- **Thread:** the worker and node (the rung runs inside `solveSegment`). No main-thread read was added.

**OFF identity:**
- Acceptance md5 is `391322d681b7aa0229d94b3f6906d024` at the base and at `327ab372`.
- The page-budget census OFF at head: the witness is 232 t, 537 units, the same as the base's OFF probe; all 82 rows
  are the plans of the ON-head run except the witness's pass accounting (§ 7).

**ON identity where there is no budget:**
- The bare pass (`seedling-divergence-bare.mjs`, in place) ON vs OFF at head: 81 of 82 rows are identical (`ms` and
  `pitSiblings` stripped).
- The one mover is the witness, 232 t with a hit → 217 t with 0 hits: the pit-rung slice's own result, unchanged.

## 5. Rows and bounded vitest runs

| File | Tier | Rows | Time |
|---|---|---|---|
| `frontend/modules/seedlingDemo/pitRungBudget.test.js` | default | 7 | ~21 s |
| `scripts/procgen/seedlingPitRungBudgetWitness.test.js` (helper option in `seedlingPitRungWitnessRows.js`) | default | 2 | ~9 s |

**`pitRungBudget.test.js`** uses r9-solve-15 in L16 with the guard narrowed to (13,3) and a counting `shouldStop`. On
this staging the own attempt costs 59 units and the sibling 264.
- `pitSiblingShare`: the arithmetic, null when uncapped, shares that never shrink along the list, and a last share that
  leaves room for the redrive.
- The mutant knob: `siblingBudget: false` gives null.
- `unitsLeft`: the budget, the window, not enumerable, and reading it spends nothing.
- OFF: 171 t and 59 units; the rung never runs.
- **ON with 100 units:**
  - the share is 20 and the sibling goes over it (21–29 units), so it is a failed try;
  - the own plan stands, key for key OFF's;
  - `out.deadline` is undefined, so the pass is not tripped;
  - the counts are asked/tried/picked = 1/1/0.
- ON with a deadline that has no `unitsLeft`: the rung is uncapped, so the note row carries no `share`, `units` or
  `overShare`.
- ON when the caller's own bound trips inside a capped sibling: the caller's latch stays, and the own plan stands.

**`seedlingPitRungBudgetWitness.test.js`**, the witness at 640:
- OFF: 232 t with the hit, not cut.
- ON:
  - SOLVED with the own plan's hash equal to OFF's, and `work` ≤ 641;
  - the dashless row carries no `deadline`, and `budgetCut` is false;
  - all six siblings are tried with integer `share` and `units`, and all six fail.

**Mutants** (each in a scratch worktree, never committed):
- `siblingBudget: false`: 3 red in `pitRungBudget.test.js`, and the witness ON row red.
- The latch never restored: 1 red (the 100-unit row; `out.deadline` is tripped).
- The latch restored even after the caller's own trip: 1 red (the caller-trip row).

**Bounded runs, by path only:**
- `pitLandingPick`, `pitLandingPickProducers`, `pitLandingTargetPin`, `pitLandingPickCatch`, `pitRungBudget`,
  `solverEnvChannel`, `jsRuntimeSolverShouldStop` and `frontend/modules/procgenDocs/`: **15 files, 565 passed**.
- `seedlingPitRungWitness`, `seedlingPitRungBudgetWitness`, `jsRuntimeSolverAnytime` and `jsRuntimeHeldRetry`:
  **4 files, 22 passed**.

**Regenerated:**
- `census-seedling-solver-surface.mjs --write`: 382 rows, no change; `--check` GREEN.
- `generate-procgen-reference.mjs`: word counts only.
- `generate-docs-index.mjs`: written.
- `check-procgen-help.mjs`: ALL PASS.
- Doc: one paragraph in `seedling-bot.md` § *The pit transport*.

## 6. Page play / game witness

None. No wasm build is staged here, so there is no page or wasm walk. The page budget was measured in node through the
worker's own `solveAnytime` path, with the page's constants (640, window 85, ×4 held retry). The survey with the switch
ON (model, no budget) is unchanged:
- step 24 is SOLVED 311 t, 0 hits;
- step 141 (route-only) is SOLVED 291 t, 0 hits.

Both equal the pit-pin and pit-rung slices' numbers. The survey has no deadline, so the rung there is uncapped by
construction.

## 7. Census: which seed-1 divergence-sweep legs the change can move

**At the page budget (640, held retry 2560), the 82 pit legs, by key:**

| Pair | Rows identical (outcome, ticks, solution md5, hits) | Moved |
|---|---|---|
| head ON vs head OFF | 82 / 82 plans | the witness's pass accounting only: dashless 625 vs 537 units, hit-avoid 16 vs 86 |
| head ON vs base ON | 82 / 82 plans | the witness: base's pass is budget-cut (`time`, `budget`), the hit-avoid pass gets 1 unit; head's is not cut, 16 units |

- Tallies: 11 solved / 71 refused in all three runs. 0 held retries.
- **No plan moves.** The rung is asked only where the goal's own landing is hit. On this list that happens only on the
  witness, and there no sibling can fit what the page budget leaves (§ 2).

**Without a budget** (bare pass, in place, head ON vs OFF): only the witness moves, 232 t → 217 t hitless. This is the
pit-rung slice's mover. The cap does not touch that path.

**What can move on the page sweep** (with inventory, not run here): any ON pit leg whose landing is hit, under the
page's budget.
- Before: an expensive sibling could spend the rest of the pass and latch it. The pass then came back budget-cut, and
  a later pass (hit-avoid, full) was starved.
- After: each sibling stops at its share, and the pass keeps about 1/(N+1) of what it had left at the rung.
- A sibling that used to fit only by taking the whole remainder may now be cut. This is the trade.

## 8. What the brief got wrong (measured)

- **"58 pit legs".** At this base `seedling-divergence-legs.mjs` lists 920 legs, and **82** of them have an `out_pit_*`
  exit goal. Every census here ran over all 82.
- **"(the rung) costs ~56 s against 8 s OFF … sibling (14,4) alone ~2.5 min"** is the node figure with no budget. At
  the page budget the rung never runs that long:
  - at 640 the budget latched after (12,3), at 9.2 s in all;
  - at a forced 2560 it took 31.8 s.
  - The cost at the page was not time. It was the **latch**: one sibling exhausted the pass, the dashless pass came
    back budget-cut, and the hit-avoid pass was starved.
- **"does the leg still finish inside 640 / 2560 units?"** Every leg finishes inside the first 640 attempt, ON and OFF,
  at base and at head. No leg refuses or needs a retry. The one leg whose ON solve no longer fitted is the witness, and
  only in the sense that its pass came back budget-cut at the base.
- **"the witness ON still SOLVES within the page budget"**: it does, with the goal's own 232 t plan (landing hit). The
  hitless pick is out of reach at 640 by arithmetic (§ 2).

## 9. Residue / hand-overs

**The look-ahead policy (the user's call; not changed).**
- **Picks across the pit legs:**
  - No budget (bare pass, 82 legs): **1** pick, the witness's (13,5). It has `settleHits: 1`.
  - At the page budget: **0** picks.
  - Survey steps 24 and 141 (no budget): earlier slices recorded those picks with a clear look-ahead, (14,3).
- **What the goal's own plan would have scored on the witness.** The probe replayed each plan and then 60 idle ticks
  (`settleTicks`):

  | Plan | Hits inside the plan | Hits in the 60-tick look-ahead | Hits in plan + 60 |
  |---|---|---|---|
  | own, 232 t | 1 (t220, `bob@96,32`, on the landing) | **0** | 1 |
  | (13,5), 217 t | 0 | **1** (t225, `bob@112,80`, 8 ticks after the plan ends) | 1 |

  The pick does not avoid a hit over the same horizon; it moves the hit out of this leg into the next one. The own
  plan's clear look-ahead may come from the invulnerability after its landing hit; this was not separated.
- **Proposals, for the user to choose:**
  - (a) **Keep the policy.** A clear landing beats a hit landing; the next leg's solver sees the chaser and may dodge
    it.
  - (b) **A sibling whose look-ahead bills a hit is acceptable only when the goal's own look-ahead bills one too.** This
    needs the own plan's look-ahead, one more fork of `settleTicks` idle ticks.
    - On the witness the own plan would then stand.
    - On survey steps 24 and 141 nothing changes: their picks are clear.
  - (c) **Compare hits over plan + look-ahead, and swap only on strictly fewer.** On the witness: 1 vs 1, so the own
    plan stands.
  - Recommended: (b), or (c), which is equivalent on every measured case.

**Other residue:**
- **The equal share is tight on the witness at a forced 2560.** (13,5) needs ~348 units and is given 347, so it is
  cut by one unit. A share that counts the redrive reserve only once an acceptable try is in hand was worked on paper,
  and the last sibling then misses by 2. Every such rule sits on an edge. The page never makes that 2560 attempt for
  this leg, so this is noted, not tuned.
- **The redrive replays a try that already fit.** Keeping the picked try's state instead of undoing and redriving it
  would halve the cost of a pick. That is a larger change to the rung, so it was not done here.
- **The cost to later passes.** The rung spends up to N/(N+1) of what is left at the rung. On the witness the
  hit-avoid pass falls from 86 units (OFF) to 16 (ON head). It found nothing at 86 either.
- **Not run:**
  - the page sweep, wasm walks, the slow and train tiers;
  - CI's vitest suite at the head (not quoted);
  - unfiltered vitest (⚖ 52).
- **Created and removed:**
  - two scratch worktrees (the base, for the base-ON census; the mutants), with symlinked submodules and node_modules.
    The links were removed, then the worktrees removed and pruned.
  - The probe scripts and every jsonl live in the session scratchpad only.
- `botDriverV2.js`, fidelity's model files, rules, AS3, wasm and the gitlinks are untouched.
