# seedling-hammer-pit-cost: the pit rung's pick replays its try, and a starved rung asks the held retry

Slice `seedling-hammer-pit-cost` (Opus, cloud). Planner: `seedling-hammer-phase-planning-26`. ⚖ The user approved the
slice on 2026-12-11: *"Pit hitless landing cost"*. The approach was to measure first and keep the change behind the
switch, OFF. Landing still needs the user's own SHA-bound OK.

## 1. SHAs

- Start: `hammer-stack-off8` @ `46e54c48f3`.
- Branch: `claude/pit-hitless-landing-cost-4vmyqj`.
- Head: this report's commit. The code head is `d08bae27`, two commits on the base:
  - `d678c744`: the change (`solverBot.js`, `pitLandingPick.js`, `jsRuntimeSolver.js`, `jsRuntimeSolveService.js`,
    `wasmPlayback.js`, `hammerHitPlanRetryRows.js`);
  - `d08bae27`: the rows (default and train tier), the witness helper's page-ladder option, the doc paragraph and the
    regenerated indexes.
- No planner follow-up arrived during the session.

## 2. The answer first

- **Switch:** no new one. Both changes live inside `PIT_LANDING_PICK` (`SEEDLING_PIT_LANDING_PICK`, OFF), as two
  sub-knobs that are on with the switch. They exist for the mutants:
  - `reuseTry`: the picked sibling is driven by **replaying its kept try** (the same keys from the same rewind tick, no
    search) instead of searching it again. The share then keeps nothing back for a redrive.
  - `starvedRetry`: a rung that picks nothing while a sibling ran over its share marks its pass **starved**
    (`pitStarved`, pass row `limit: 'budget'`). The page then **takes the held retry** instead of playing the hit plan
    provisionally.
  - OFF is byte-identical: acceptance md5 `391322d681b7aa0229d94b3f6906d024` at the base, at `d678c744` and at
    `d08bae27`.
- **The witness** `level_16__r1c9 <- in_L17_32_48 ~> level_16__r3c7 -> exit:out_pit_7_3`, through the page's expiry
  branch (640, then the held retry at 2560):

  | Run | Outcome | Plan |
  |---|---|---|
  | OFF | answered at 640 | 232 t, landing hit (`bob@96,32`, t220) |
  | ON, base | answered at 640 | 232 t, the same hit plan |
  | ON, head | 640 starved → **retried at 2560** | **217 t, 0 hits**, sibling (13,5), replayed |

- **Census, the 82 seed-1 `out_pit_*` legs, page ladder:** head ON against base ON and against OFF moves **one** leg, the
  witness (232 t with a hit → 217 t with none). Solved stays 11 in every run; hitless goes 10 → 11; **0 hitless solves
  lost**; **no plan ships a hit it did not before**. Head ON takes 1 held retry in all (the witness).
- **The one thing to know first:** no in-pass design can buy the hitless landing at 640 on this leg.
  - The own attempt alone spends **537** units.
  - The hitless sibling's try costs **365** uncapped.
  - Even with no redrive and perfect ordering, that is ≥ 902 units, more than 640.
  - So design (b), the held retry, is what makes it hitless. Design (a), the replay, is what makes the retry's 2560
    enough: the base rung cut (13,5) at 2560 by **one unit** (share 347, needed 348), and with no redrive reserve its
    share is 447.

## 3. The reproduction (measured)

**Setup:**
- The witness is solved exactly as `seedlingPitRungWitnessRows.solveWitnessLeg` solves it: the bare pass's goal,
  staged events and `ANYTIME_PASSES`, through `solveAnytime` at the given budget with the page's upgrade window.
- A scratch probe buckets every progress ask by `PIT_LANDING_PICK_COUNTS` (`asked`, `tried`, notes). Each sibling's
  real units are its note row's `units` (the capped attempt's own count).

**Per bucket, switch ON** (share / units; ✗ = over its share):

| Bucket | base 640 | base forced 2560 | head 640 | head forced 2560 |
|---|---|---|---|---|
| own attempt | 537 | 537 | 537 | 537 |
| (12,3) | 14 / 16 ✗ | 289 / 291 ✗ | 17 / 19 ✗ | 337 / 339 ✗ |
| (13,4) | 14 / 4 | 288 / 4 | 16 / 4 | 336 / 4 |
| (13,3) | 16 / 17 ✗ | 345 / 339 | 19 / 20 ✗ | 420 / 339 |
| (13,5) | 16 / 17 ✗ | **347 / 348 ✗** | 19 / 20 ✗ | **447 / 365, acceptable** (217 t, 0 hits, `settleHits` 1) |
| (14,4) | 16 / 18 ✗ | 347 / 349 ✗ | 19 / 21 ✗ | 488 / 481 (`BotDriverV2Error`) |
| (14,3) | 15 / 16 ✗ | 346 / 339 | 18 / 19 ✗ | 495 / 339 |
| redrive / replay | — | — (nothing picked) | — (nothing picked) | **replay: 6 units** |
| dashless pass | 232 t, 625 units, not cut | 232 t, 2207 units | 232 t, 640 units, `limit: budget` (starved), no deadline | **217 t, 2410 units** |
| hit-avoid pass | 16 units | 86 | 1 | not run (the plan is hitless) |

- The own attempt's 537 units are the whole OFF dashless pass (OFF: 537 units, 232 t).
- **Where the redrive's cost came from.** The redrive was `execReachPit(goal, sibling)` again, from the same rewind
  state. That is the same search the try already made: walk planning, the bait stance and the combat ladder's previews.
  Being deterministic, it repeats the try's whole cost, about 350–365 units (the pit-budget report's in-place count was
  355).
- **Can the try's plan be reused?** Yes. The try starts at the same rewind tick (`rewind.to(t0)`) and the same view, so
  its keys replayed through `run.advance` give the same run. On the witness, the uncapped bare pass gives hash
  `a00eda82…` with the replay and with the search redrive (`reuseTry` off): the same 217 t plan. The replay's only asks
  are the view's own `walk` checkpoint, one per `WALK_CHECK_TICKS` (32) ticks: 6 units for 217 ticks.
- **At base, forced 2560:** the failure was the try's share (348 > 347), not a redrive: nothing was picked, so nothing
  was redriven.

## 4. Design and change; OFF identity

**(a) `reuseTry`, `solverBot.js` (`execReachPitLandingPick`):**
- `attempt` keeps an acceptable try's keys and records (`kept`). It does not keep a try that selected a slot
  (`solverEquips` grew), so equips never need replaying.
- New inner `replayKept(kept)`:
  - `rewind.to(t0)`, then each kept key is pushed and `run.advance`d through the segment's view, so dashes, takes and
    the clock map are recorded as the live drive records them; then the kept records are pushed.
  - It must end as the try did: the same tick count, no new hit, the destination level. Otherwise it is undone and
    returns `null`.
  - A solver/driver/model error is the same failed-try class as `pitSiblingTryFailure`; anything else is undone and
    propagates.
- At the pick: replay the kept try; if that gives `null`, fall back to the existing search redrive, unchanged. The
  note says `replayed: true`.
- `pitLandingPick.pitSiblingShare`: with `reuseTry`, `floor((left − 1) / remaining)`. There is no redrive reserve, and
  the pass's last unit is never shared out, so a share's cut (one ask past it) is never the caller's own trip. With
  `reuseTry` off it is the base's `floor(left / (remaining + 1))`.

**(b) `starvedRetry`:**
- **Worker / node** (`solverBot.js`, `jsRuntimeSolver.solveAnytime`):
  - A rung with no pick (or a pick whose replay and redrive both failed) while a try has `overShare` counts
    `PIT_LANDING_PICK_COUNTS.starved` and notes `starved: true` (`pitRungStarved`).
  - `solveAnytime` reads that count around each budgeted pass. A plan whose pass starved a rung gets
    `answer.pitStarved = true`, and the pass row gets `pitStarved: true, limit: 'budget'`, so `budgetCut` is true.
- **The page's MAIN thread** (the switch through `pitLandingPickMapperOn` → `solverEnvChannel.pageSolverEnvSwitchOn`,
  YETI-TALK's pattern; node reads the env):
  - `jsRuntimeSolveService`: a pass answer that `pitStarvedHeldOpen` holds open is not counted as answered (beside
    `hitPlanHeldOpen`), so the held retry runs that pass again.
  - `wasmPlayback.expiryAction`: `pitStarvedRetryAsks(provisional)`, with a pass unanswered and a retry left, returns
    `'retry'`. Otherwise `'provisional'`, as before.
  - `hammerHitPlanRetryRows.answeredOf` (the rows' model of the service) follows the same rule.
- **Why not a separate switch:** (b) only fires on a marker that the rung writes with `PIT_LANDING_PICK` ON, and one URL
  entry (`?seedlingSolverEnv=SEEDLING_PIT_LANDING_PICK=1`) already turns the worker and main-thread sides on together.
  The sub-knob is the mutant.

**(c) ordering, not shipped (measured):**
- The siblings' costs are 4 (13,4) and 339–481 for the other five.
- Before the tries, the planner holds no cost that predicts them: the existing order is nearest-first.
- At 640 no order helps (537 + 365 > 640).
- At 2560, with (a), (13,5) already fits at its current position (447 ≥ 365).

**OFF identity:**
- Acceptance md5 is `391322d681b7aa0229d94b3f6906d024` at the base and at both head commits.
- The page-ladder census OFF (82 legs) has the same plans as base ON. Only the rung reads the new code, and it never
  runs OFF.

## 5. Rows and bounded vitest runs

| File | Tier | Rows | Time (contended box) |
|---|---|---|---|
| `frontend/modules/seedlingDemo/pitHitlessCost.test.js` | default | 7 | ~20 s |
| `frontend/modules/seedlingDemo/pitHitlessCostReplay.train.test.js` | train | 1 | ~90 s |
| `scripts/procgen/seedlingPitHitlessCostWitness.train.test.js` | train | 3 | ~150 s |

- **`pitHitlessCost.test.js`:**
  - the share without the reserve, and the `reuseTry: false` mutant arithmetic;
  - `pitRungStarved`;
  - `pitStarvedHeldOpen` / `pitStarvedRetryAsks`: OFF never; ON a starved plan only; the page URL turns them on;
  - `expiryAction`: retry / provisional;
  - `answeredOf`;
  - r9-solve-15 in L16 with 100 units: the sibling over its share, nothing picked, `starved`, the own plan key for key
    OFF's. With the `starvedRetry` mutant: no starve.
- **`pitHitlessCostReplay.train.test.js`:** r9-solve-15, uncapped. The replay picks (13,3) with the same keys and the
  same records as the search redrive (`reuseTry` off), in fewer units.
- **`seedlingPitHitlessCostWitness.train.test.js`:** the witness through `pageLadder`:
  - OFF: 232 t with the hit, answered;
  - ON: the first attempt is starved (no deadline, `limit: budget`); the retry at 2560 gives 217 t, 0 hits, (13,5)
    replayed;
  - both knob mutants keep the 232 t hit plan.
- **Edited:**
  - `seedlingPitRungBudgetWitness.test.js`: its ON row now expects the pass marked starved (`budgetCut` true) instead
    of not cut. That is this slice's behaviour change.
  - `pitRungBudget.test.js` pins its share arithmetic with `reuseTry` off (beforeAll/afterAll), since it tests the
    search-redrive variant.
- **Mutants:**
  - `reuseTry` off: the witness ON row is red. The 2560 retry cuts (13,5) at 347 / 348, and the hit plan stands.
  - `starvedRetry` off: the witness ON row is red (no retry); `pitHitlessCost.test.js` rows red.
  - Code mutant: the replay drops the kept records (scratch worktree at `d678c744`) → the replay row is red (`expected
    [] to deeply equal [ { goal: 'reach-pit', … } ]`).
- **Bounded runs, by path only:**
  - `pitRungBudget`, `pitLandingPick`, `pitLandingPickCatch`, `pitLandingPickProducers`, `pitLandingTargetPin`,
    `hitPlanRetry`, `jsRuntimeSolverAnytime`, `jsRuntimeHeldRetry`, `jsRuntimeSolverShouldStop`, `solverEnvChannel`,
    `seedlingPitRungBudgetWitness`, `seedlingPitRungWitness`: **12 files, 98 passed**.
  - `frontend/modules/procgenDocs/` + `pitHitlessCost.test.js`: **9 files, 505 passed**.
  - Train, by path: `seedlingPitHitlessCostWitness.train.test.js` **3 passed**; the replay row **1 passed** (inside
    the combined file before the split; the split is mechanical).
- **Regenerated:**
  - `census-seedling-solver-surface.mjs --write`: 382 rows; `--check` GREEN.
  - `generate-procgen-reference.mjs` and `generate-docs-index.mjs`: written.
  - `check-procgen-help.mjs`: ALL PASS (568 instruments).
- **Doc:** one paragraph in `seedling-bot.md` § *The pit transport*, after the pit-budget paragraph.
- `scripts/test/train-shard-costs.json` has no row for the two new train files: each takes the lightest shard and the
  job warns. Measured locally: ~90 s and ~150 s.

## 6. Page play / game witness

`probe-seedling-divergence-sweep.mjs --mode=bare --keys='<witness>' --page=seedling_bot_ap_p4h --page-legs=1`, with the
production wasm playback engine (headless, local dev server). ON adds `--solver-env=SEEDLING_PIT_LANDING_PICK=1`, so the
switch reaches both the worker and the main thread through the page URL. ON was played twice, OFF once:

| Play | End | Shipped tape | Retry | Model hits (plan) | Game, in L16 | Game stands at, in L17 | Model `expectedEnd` |
|---|---|---|---|---|---|---|---|
| ON #1 | done | 217 t | 1 (640 → 2560) | 0 | 0 hits | (136, 72) | (136, 72) |
| ON #2 | done | 217 t | 1 (640 → 2560) | 0 | 0 hits | (136, 72) | (136, 72) |
| OFF | done | 232 t | 0 | 1 (t220, after the swap) | 0 hits | (120, 56) | (120, 56) |

The sweep was run three times (ON ×2 + OFF each time). Every run gave the same rows; two of those runs also carried the
scratch landing sampler below.

- **ON ×2:** the page logs *"the solver ran out of 640 work units in level 16 — asking again with 2560, the room held
  (retry 1)"*. It ships the 217 t tape (`wasm-exit-16`). The game crosses into L17 with no divergence and stands at the
  model's `expectedEnd` (136, 72). It takes 0 hits in L16.
- **OFF:** 232 t, no retry; the game stands at (120, 56).
- **What the sweep row cannot see:** the page HOLDS the new room at the swap: the engine is done when the run leaves
  L16, after 137 / 152 drained ticks. The lab's `roomHits` samples only the leg's own room, so the landing ticks (and
  OFF's model hit at t220) are not inside the leg's view.

- **The landing ticks themselves are NOT game-witnessed here.** Two scratch attempts (a lab edit, never committed)
  tried to play the exit tape's post-swap ticks on the held L17 room and sample the game's `hits`:
  - the first loaded a header-less tape (`game must be seedling`), so the room ran unheld and its samples are noise;
  - the second copied the exit tape's header, whose `boot` re-booted the game into L16 at (120, 56), so it measured
    nothing.
  - Both are left out of every claim here.
- The model's landing verdicts for these L16 pit tiles were game-witnessed by the l16-pit slice (14/14 tapes agree,
  route steps 24 and 141, the p4h game).
- On this leg the game agrees with the model wherever the sweep can look: the L16 walk, the crossing, and the landing
  tile.

## 7. Census: which seed-1 divergence-sweep legs the change can move

**At the page (640 + the held retry), the 82 `out_pit_*` legs, by key** (`seedling-divergence-legs.mjs
--presets=seedling_playthrough`, 920 legs):

| Pair | Plans identical (outcome, ticks, solution md5, hits) | Moved |
|---|---|---|
| head ON vs base ON | 81 / 82 | `level_16__r1c9 <- in_L17_32_48 ~> level_16__r3c7 -> exit:out_pit_7_3`: 232 t, 1 hit → 217 t, 0 hits |
| head ON vs OFF | 81 / 82 | the same leg, the same move |
| base ON vs OFF | 82 / 82 | — |

- Tallies: OFF and base ON are 11 solved and 10 hitless; head ON is 11 solved and 11 hitless. 0 errors.
- Held retries: 0, 0 and 1 (the witness).
- The rung is asked on that one leg only: it is the only leg whose own landing is hit.
- **Bare pass (no budget), head ON vs OFF:** only the witness moves, the same 217 t plan as the base's search redrive
  (hash `a00eda82…`, measured both ways at head).
- **What can move on another seed or with inventory:**
  - any ON pit leg whose own landing is hit and whose rung is starved at its page budget now takes the held retry. The
    cost is one more ladder at 4×: on the witness, ~50 s of wall in node against ~4 s OFF;
  - and any ON pick is cheaper by one search (the replay costs ~1 unit per 32 ticks).
  - A sibling that was cut by the old reserve's share may now fit its larger share.

## 8. What the brief got wrong (measured)

- **"needs ≥ ~1,222 units now, vs 640 available".**
  - The own attempt is **537** units here (the pit-budget report's 526 was its own ask count).
  - The hitless sibling's try is **365** uncapped: 348 was only where the 347 share cut it.
  - With the redrive replaced by a 6-unit replay, the floor is ≈ **908**, not 1,222. It is still above 640, so no
    in-pass design ((a), (c) or both) can make the witness hitless at 640. Only the held retry can, and the brief's
    target allowed it ("640, or the held retry").
- **"(b) … take the held retry (as HIT_PLAN_RETRY does for a budget-cut hit plan)".**
  - At this base the witness's answer at 640 is **not** budget-cut (the pit-budget slice made the rung harmless), so
    `HIT_PLAN_RETRY` alone never asks for the retry here.
  - (b) had to make the starved rung itself a budget cut (`pitStarved`), and keep that pass unanswered so the retry
    runs it again.
- **"Even at a forced 2560 the base rung's redrive of (13,5) ran out."** At this base no redrive happens at 2560: the
  (13,5) try itself is over its share (348 > 347), so nothing is picked. The cost that loses the landing at 2560 is the
  share's redrive *reserve*, not the redrive.
- **"(c) order siblings so the cheapest-to-reach is tried first (by a cost the planner already has)".** The planner
  holds no cost that predicts a try's units before the try. The costs (4, 339–481) do not follow distance, and no order
  changes the 640 arithmetic. Not shipped (§ 4).

## 9. Residue / hand-overs

- **The look-ahead policy (the user's call; unchanged).** (13,5) is picked with `settleHits: 1`: the pit-budget
  report's chaser hit at t225, 8 ticks after the plan ends. The pick moves that hit into the next leg rather than
  removing it. Proposals (b) and (c) of `seedling-hammer-pit-budget.md` § 9 still stand; under either, the own plan
  would stand on the witness, and this slice's retry would then buy nothing there.
- **The first attempt's later passes.** A starved first attempt spends its pass to the last shared unit, so the
  hit-avoid pass gets 1 unit at 640, against 16 at base ON and 86 OFF. The retry runs the ladder again at 2560, so
  nothing is lost on the witness. A leg whose hit-avoid pass would have answered at 640 has its retry for that.
- **Wall time.** The page's solve on the witness goes from ~4 s (OFF) to ~50 s (the retry's ladder at 2560). This is a
  user-visible wait at the page, but the room is held during it.
- **Hand-over (sweep instrument, not this slice's):** the divergence lab's `roomHits` cannot see a hit that lands after
  an exit swap (§ 6). A pit leg's landing hit is invisible to the sweep's game rows. A sampler on the destination room
  for the remaining post-swap ticks would need the engine to play them. The scratch edit used here was never committed.
- **Not run:** CI's vitest suite and a dispatched train run at the head (not quoted), the page sweep beyond the witness,
  unfiltered vitest (⚖ 52).
- **Created and removed:**
  - two scratch worktrees (the base, for the base-ON census; the code mutant), with symlinked submodules and
    node_modules. The links were removed, then the worktrees removed;
  - the probe scripts (`scripts/procgen/_pitcost_*.tmp.mjs`) were removed and the scratch lab edit was reverted, both
    before this commit; every jsonl lives in the session scratchpad only;
  - a dev server on :8000 was started for the game witness and stopped by its PID.
- `botDriverV*.js`, `flashPanel/*`, fidelity's model files, rules, AS3, wasm and the gitlinks are untouched.
