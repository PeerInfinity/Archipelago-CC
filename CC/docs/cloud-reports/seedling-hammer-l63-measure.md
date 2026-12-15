# Cloud report: `seedling-hammer-l63-measure`

**The whole-game JS bot's stop at the L63 exit, measured: inventory vs axe phase vs work cap.**
Planner: `seedling-hammer-phase-planning-28`. Ruling: ⚖ the maintainer 2026-12-14, *"Measure the cause (Recommended)"*.
READ-ONLY slice: no solver, model, rules or test change. The probes and their raw rows are evidence under
`CC/docs/cloud-reports/seedling-hammer-l63-measure/`.

## 1. SHAs

| | |
|---|---|
| Start (base) | `origin/main` `594a3e4a0db897f00fd48ff083d0894be4a2cf6b` (train 415, `hammer-flip-wbarm2`: WBA + WBA_VERB_HOLD ON) |
| Branch | `claude/seedling-l63-exit-measure-78h4vp` (pinned by the harness; the brief's `seedling-hammer-l63-measure` is the slice name) |
| Head | this report's commit (the last on the branch). Earlier evidence commits: `0b2b1217`, `b324952e`, `efa76cfb` |
| Acceptance md5 at the base | `node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null \| md5sum` → `391322d681b7aa0229d94b3f6906d024` (the branch adds only `CC/docs` files) |

The leg is `level_63__r6c9 -> level_65__r0c8`, goal `reach-exit (128,304)->L65`: the page's `wasm-exit-63`, the
END survey's step 184 (`L63 visit 3`).

## 2. The answer

**Train 415 clears the stop that was observed, but not every axe phase the same arrival can meet.**

- **The observed stop is cleared.** Both captured L63 arrivals solve at the base's defaults under the page caps:
  `497 t, 0 hits`, answer `948269aa1764`, on the held retry (640 cut → 2560, 2337 units). They are S1 37:8
  (re-measure-10) and re-measure-14 A5 37:6/37:7. I reconstructed the browser run's own arrival by an idle
  prefix (§4.3). With WBA OFF, an arrival 3–4 ticks later reproduces the browser's refusal text exactly:
  `(120.2,104.3)`, `update 261`. At the defaults that arrival solves `497 t, 0 hits`.
- **The axis is the AXE PHASE**: `rate × updates since the visit began`, so the phase moves only with ticks
  already spent in L63 before the solve. Inventory does not move the verdict: the 13 item flags are identical
  in S1, A5 and survey step 184. Neither do `seam.time`, rng or persistence. The selected slot matters only with
  WBA OFF. The work cap matters only at some phases.
- **The defaults still refuse at 5 of 12 phases on a 6-tick grid over the axe's 72-update period:**
  - k = 54, 60, 66 are a **WORK CAP**. Uncapped they solve `497 t, 0 hits`. The dashless pass needs 2652–3171 units
    to refuse before the full pass's 288 can run, and the 2560 retry gives the full pass 1 unit.
  - k = 42, 48 are a **SEARCH gap at that phase**. They refuse uncapped too ("combat ladder EXHAUSTED" on
    `spinningaxe@128,80`). None of the five OFF axe switches clears them.
- **Two proposals, neither built** (§5). Each is a new switch, default OFF:
  - `HELD_RETRY_FULL_FIRST` (js runtime) clears the work-cap phases (k = 54, 60, 66 → 497 t, 0 hits, measured);
  - `ARRIVAL_PHASE_WAIT` (solver) would clear k = 42/48 by waiting at the arrival for a solvable phase. This is
    inferred from k+6/k+12 solving; the wait itself was not run as one plan.

## 3. Step 1: the cheap check (S1 37:7 = the page's 640 ask, S1 37:8 = its held retry at 2560)

Probe: `step1-replay.mjs` (`replayOnce`, the worker's own dispatch). Rows: `step1-results.jsonl` and
`step1-at-a48a9b2698.jsonl`. Each pass is shown as units, then ✓ or ✗, then the site it stopped at.

| code | switches | 37:7 @640 | 37:8 @2560 | verdict | ticks | hits | answer |
|---|---|---|---|---|---|---|---|
| 594a3e4a0d | defaults | cut (dashless 643 ✗ axe-dodge, full 1) | dashless 2049 ✗, full 288 ✓ (2337) | SOLVED | 497 | 0 | `948269aa1764` |
| 594a3e4a0d | `WALK_BLADE_ARM=0` | cut (same) | dashless 2049 ✗, full 260 ✓ (2309) | SOLVED | 617 | 0 | `6fc9184e21ed` |
| 594a3e4a0d | `WBA=0 AXE_TIMING_SWORD_SWAP=0` | — | dashless 2049 ✗, full 514 ✗ axe-dodge/budget | REFUSED | – | – | `8c781b9832a7` |
| 594a3e4a0d | WBA=0 + the WBA flip set =0 (± `WAND_SHOT_ENEMY_BODIES=1`, the slow tests' arm) | — | same as above | REFUSED | – | – | `8c781b9832a7` |
| 594a3e4a0d | defaults + `WAND_SHOT_ENEMY_BODIES=1` | — | as defaults | SOLVED | 497 | 0 | `948269aa1764` |
| **a48a9b2698** (the browser run's code, WBA OFF, ATSS ON) | its defaults | cut (same) | dashless 2049 ✗, full 260 ✓ (2309) | SOLVED | 617 | 0 | `6fc9184e21ed` |

Refusal text (`8c781b9832a7`): *"the combat ladder is EXHAUSTED. The corridor passes through danger at
(120.2,108.4) — hazard:spinningaxe@128,80 … update 262 of this visit (rate 5, 230°)"*. That is the browser's text
form, but at y = 108.4, not 104.3.

**Step 1 verdict:** S1 37:8 solves hitless inside the caps at the defaults. It also solves at a48a9b2698, so **S1 37:8
was never the browser's failing request**, and I did not stop at "cleared by 415" (§6).

## 4. Step 2: the discriminator

Probe: `step2-matrix.mjs`, one row per process (`one-row.sh`). It re-derives the request's `live` digest from the
changed staging exactly as the page does (`liveOf(replayTape(…))`). On an unchanged request it asserts the digest
equals the captured one. Caps:

- `page`: 640; if that attempt is cut, the held retry at 640×4 over `passesAfter`. This is `retryHeld`.
- `none`: no work limit.
- `100000`: one big attempt.

The END survey's own run of step 184 (`survey-seedling-route.mjs --through=end --only=184`, `twoPassSolve`, no work
cap): **SOLVED 497 ticks, 5 decisions, 0 re-plans, 0 hits, 1 pass**.

### 4.1 Arrival fields swapped from the survey's staged boot (`step2-matrix-swaps.jsonl`, 72 rows)

The S1 37:8 and survey step-184 stagings share the boot (16,96), the save and all 13 item flags. They differ in:

- `seam.time` (94440 vs 8586);
- `rng`;
- `seam.primary`: S1 is slot 3 = the **wand** (`inventory_slots [sword, fire, spear, wand]`), the survey is 0 = sword;
- `persistence`: S1 holds 122 flags against the survey's 24. 99 are S1's only, among them 63:0 and 63:6; 1 (26:0) is
  the survey's only.

| base | swap → | none | time | rng | primary | persistence | all (= the survey's staging) |
|---|---|---|---|---|---|---|---|
| S1, defaults, page / none | | 497 ✓ / 497 ✓ | 497 / 497 | 497 / 497 | 497 / 497 | 497 / 497 | 497 / 497 |
| S1, WBA=0, page / none | | 617 / 617 | 617 / 617 | 617 / 617 | **497** / 497 | 617 / 617 | 497 / 497 |
| S1, WBA=0 ATSS=0, page / none | | ✗ `8c781b`/ ✗ `0a2f7d` | ✗ / ✗ | ✗ / ✗ | **497** / 497 | ✗ / ✗ | 497 / 497 |
| A5 37:6, any arm, page / none | | 497 / 497 | 497 | 497 | 497 | 497 | 497 |

Every SOLVED row has 0 hits. A5 arrives with the sword selected, so no arm moves it.

### 4.2 The selected slot (`step2-matrix-primary.jsonl`, 24 rows; S1, page and uncapped agree)

| arm | slot 0 sword | 1 fire | 2 spear | 3 wand (S1) |
|---|---|---|---|---|
| defaults | 497 | 497 | 497 | 497 |
| WBA=0 | 497 | 497 | 639 (`8e616f28ddac`) | 617 |
| WBA=0 ATSS=0 | 497 | 497 | ✗ (uncapped too) | ✗ (uncapped too) |

### 4.3 The axe phase: a held-room prefix of k no-input ticks (`step2-axe-phase.jsonl`, 68 rows)

`dangerMap.hazardDanger`: `updates = tick − axeVisitClock(run).v + AXE_UPDATE_OFFSET`, and the angle is
`rate × updates` (`spinningAxe.js:88`; 262 × 5 = 1310 ≡ 230°). The arrival clock (`seam.time`) does not enter, which
is why the time swap never moved a row. The only arrival variable that shifts the phase at the crossing is time
already spent in the room: a continuation, or a resumed checkpoint.

S1 37:8 with k idle ticks prefixed, **page caps**:

| k | defaults | WBA=0 (the a48 page's config) |
|---|---|---|
| 0 | 497 ✓ (retry, 2337) | 617 ✓ |
| 1–2 | 497 ✓ | ✗ (danger (120.2,107.6) / (120.2,105.1)) |
| **3–4** | **497 ✓** | **✗ (120.2,104.3), update 261 = the browser's text**; ✗ uncapped too |
| 5–12 | 497 ✓ | ✗ (axe-dodge / detour at the 2560 cut) |
| 18–36 | 690 ✓ (`f915f76b89dd`, the dashless pass on the 640 ask) | ✗ bridge@2,9 spear-stance refusal |
| **42, 48** | **✗** `2e192645c34b` (dashless cut at 2563; full 1) | ✗ |
| **54, 60, 66** | **✗** `2e192645c34b` (dashless cut 2561–2563; full 1) | ✗ |

**The defaults at k = 42–66**, by cap:

| k | uncapped / 100000 | `fullfirst` (the §5 P1 probe) |
|---|---|---|
| 42 | ✗ `ddccaee87eef` (ladder EXHAUSTED at (120.0,103.2)) | ✗ (full 2316 ✗, dashless 246) |
| 48 | ✗ `d590a98e95c6` (ladder EXHAUSTED at (111.0,103.2)) | ✗ (full 1800 ✗) |
| 54 | 497 ✓, 0 hits (dashless 3171 ✗, full 288 ✓) | **497 ✓, 0 hits** (full 288 first) |
| 60 | 497 ✓ (dashless 2760, full 288) | **497 ✓** |
| 66 | 497 ✓ (dashless 2652, full 288) | **497 ✓** |
| 0, 3, 4, 6, 12 | — | 497 ✓ (same plan as `page`) |
| 18–36 | — | 690 ✓ (unchanged: no retry) |

The five OFF axe switches, each alone, uncapped at k = 42/48 (`step2-axe-switches.jsonl`): `AXE_DOORSTEP_KEEP`,
`AXE_HUB_HUG`, `AXE_PARTIAL_STALL`, `AXE_TURN_SIDE` and `AXE_PRICED_CROSSING`. **All refuse.** The first four give the
same answers as no switch; `AXE_PRICED_CROSSING` gives a different refusal.

### 4.4 Which axis moves the verdict

| axis | moves it? |
|---|---|
| Inventory (items) | **No.** Identical item flags in S1, A5 and the survey. |
| Selected slot (S1's wand) | Only with WBA OFF. With ATSS also OFF it refuses at any cap. WBA (train 415) removes this axis: every slot solves 497 at k = 0. |
| Arrival clock / rng / persistence | **No** (every arm, both caps). |
| **Axe phase (k)** | **Yes.** At the defaults, k = 0–36 solve and k = 42–66 refuse. |
| Work cap 640/2560 vs none | **At k = 54–66 only.** The dashless pass burns the retry. It never moves k = 0–36, where the retry suffices, and never k = 42/48, which refuse uncapped. |

## 5. Proposals (NOT built; each a new switch, default OFF, for a ruling)

### P1: `HELD_RETRY_FULL_FIRST` (js runtime: `jsRuntimeSolver.createRuntimeSolver` `retryHeld`)

- **Rule.** When the cut attempt's FIRST pass is the one the budget cut (`passes[0].limit === 'budget'`), the held
  retry asks the passes in reverse order: the fullest pass first, then the rest. The budget is unchanged
  (640 × `SOLVE_RETRY_BUDGET_FACTOR`).
- **Why.** On this leg the dashless pass always spends the whole 640 ask (cut at axe-dodge or detour). The retry then
  re-runs it first, and the dashless refusal costs 1695–3171 units. That leaves the full pass between 1 and 865
  units, while it needs 288.
- **Measured.** k = 54/60/66 move from ✗ to 497 t, 0 hits. k = 0–12 keep the same plan `948269aa1764`. k = 18–36
  are unaffected (no retry).
- **Legs it could move (unmeasured beyond L63).** Any leg whose 640 ask is cut in its dashless pass. In S1's captures:
  - Level 040 Totem Part 64,144 (32:6 walk, 32:8 crusher-fork);
  - `wasm-exit-60`;
  - `wasm-exit-61` (37:3, 37:5);
  - `wasm-exit-63` (37:7).

  Each solves today via the retry. With P1 the dashless plan still runs after the full plan and still wins under
  `betterAnswer` if it finishes inside the budget. The run should be checked over those legs' captured requests
  before any flip.
- **Stricter, not looser.** No maze rule moves. The full pass is the same search the solver always runs, its plan is
  validated by the same model and the same hit count, and only the ORDER in which a fixed budget is spent changes.
  It adds no constant.

### P2: `ARRIVAL_PHASE_WAIT` (solver: the fresh-solve refusal path)

- **Rule.** A full pass that refuses "combat ladder EXHAUSTED" on a hazard with a period re-asks from the arrival
  with k no-input ticks prefixed. The period is derived from the hazard's own rate: a SpinningAxe's is
  `axePeriod(rate)`, 72 updates at rate 5. k steps through one period at the rung's own step, and the plan is the
  k waits plus the solved plan. Each try is costed in work units on the same clock.
- **Evidence (inferred).** k = 42 + 12 → the k = 54 phase, and k = 48 + 6 → 54, both solve 497 t, 0 hits uncapped and
  under P1. The prefixed rows replay with the live digest and deaths 0, so standing at (16,96) is safe in the model.
  The composed plan (wait, then solve) was **not run as one ask**: that is the first measurement of a build.
- **Legs it could move.** `level_63__r6c9 -> level_65__r0c8` at k ≡ 42–48 (mod 72). Possibly any leg whose corridor
  crosses a SpinningAxe and whose refusal names one, for example the axe legs in the fidelity axe-arc census.
- **Stricter, not looser.** The brief's "stricter" rule is for a LOGIC cause, where the kit cannot pass the axe. That
  is not this cause: at k = 0–36 and 54–66 the same kit passes the same axe hitless. P2 adds only standing still on
  the arrival floor, which the game allows and the model prices tick by tick, and loosens no rule. If the ruling is
  that waiting at a door must also be priced against a timeout, the stricter form keeps a hard cap of one period per
  ask.

## 6. What the brief got wrong (measured)

1. **"With WBA OFF it refuses with the browser's text"** (the two slow tests). With WBA OFF alone, S1 37:8
   **solves** (617 t, 0 hits). The refusal also needs `AXE_TIMING_SWORD_SWAP` OFF: both rows wrap
   `withWbaFlip(false)`, and ATSS is in that set. The a48a9b2698 page had ATSS ON (default ON since
   ⚖ 2026-12-07), and at a48a9b2698 itself S1 37:8 solves 617 t. So those BEFORE pins witness a switch set no page
   ran. They are fidelity's rows and were not edited.
2. **"S1 37:8 is the browser's request."** It is not: it never fails on the browser's code. The browser's text
   `(120.2,104.3)`, update 261 is reproduced by S1's arrival **3–4 ticks later** with WBA OFF. That is an inference
   from an exact text match. The browser's request itself was captured nowhere I could read (this repo, or the
   history repo at `2bb94344`).
3. **"The axe was on update 261/262" as an arrival axe phase.** The axe's phase is set by the ticks spent in the visit
   (`axeVisitClock`), not by the arrival clock: swapping `seam.time` 94440 → 8586 moves nothing.
4. **"Ran out of 640, then 2560"** (the browser's wording) reads as a work cap. At the browser's phase with WBA OFF it
   refuses **uncapped too**: the a48 stop was a search/kit refusal, which 415's blade arm removes, not a budget.
5. **Inventory.** S1, A5 and the survey hold the same 13 items. The difference that mattered was the selected slot
   (the wand), and only with WBA OFF.

## 7. Residue / hand-overs

- **js (page/runtime).**
  - Capture the L63 request (its `perTick` prefix included) on the next whole-game run. The k = 3–4 inference should
    be confirmed, and an arrival at k ≥ 42 (mod 72) would be the remaining stop.
  - P1 is a runtime change.
  - On this leg every arrival pays a held retry: the 640 ask is always cut in the dashless pass, about 20 s of node
    wall per L63 solve here.
- **hammer (solver).** P2. The k = 42/48 refusal texts are `ddccaee87eef` and `d590a98e95c6`.
- **fidelity (model rows).**
  - `fidelityWandEnemyBodies.slow.test.js` and `fidelityWandTrapBodies.slow.test.js`: their 37:8 BEFORE rows pin
    WBA OFF + the flip set OFF, a configuration no shipped page has run since 2026-12-07.
  - An AFTER row at the defaults would read `948269aa1764` (497 t, 0 hits). With an idle prefix in 42–66 it would
    read `2e192645c34b` under the page caps.
  - Not edited.
- **Not done, by the boundaries.** No whole-game walk, no browser, no CI dispatch, no `standing-values --write`, no
  `pytest`, no unfiltered vitest (no vitest at all). No planner follow-up message arrived during the slice.
- Cleanup: the throwaway a48a9b2698 worktree this slice created was removed. The survey's `.cache/seedling-survey/`
  output is the gitignored cache.
