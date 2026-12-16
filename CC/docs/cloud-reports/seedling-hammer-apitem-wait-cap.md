# seedling-hammer-apitem-wait-cap — a bound on `APITEM_START_WAIT`'s waits (cloud report)

Slice `seedling-hammer-apitem-wait-cap` (Opus, cloud). Planner `seedling-hammer-phase-planning-32`.
Approved by the maintainer on 2026-12-16 (answer record 80a813a9-…).
Branch: **`claude/seedling-apitem-wait-cap-u7zwrw`**: the harness's branch, reset to the brief's base `ec04a4ab8e` (`hammer-speed-pit`).
Code commit: `2e5b9856`. This report is the last commit. The switch stays **OFF** in everything pushed.
Evidence: `CC/docs/cloud-reports/seedling-hammer-apitem-wait-cap-evidence/`.

## 1. The answer

**With the bound, ON keeps every route OFF keeps. I measured no loss and no new hit. Safe to turn on.**

- **Gain:** one route. L41 → L40 Totem Part 64,144 goes from refused to solved: 1616 t, 0 hits, 531 work units.
  The train witness (L1 32:12) keeps its solve: 2153 t, 0 hits.
- **Loss:** none. The L72 → L71 Chest requests (#0 and #1) that ON lost before are back to OFF's own plan
  (`3f9bff2c38a5`, 181 t, 0 hits).
- **Cost:** +493 work units over the 210 requests (110,760 OFF → 111,253 ON). All 493 are the L40 Totem row's.
  Before the bound, ON cost +11,161.
- **Surveys:** the 4.2 route (42 steps) and the end route (244 steps) are step-for-step identical OFF and ON.
- **OFF is unchanged:** the acceptance md5 is `391322d681b7aa0229d94b3f6906d024` at the base (OFF), at the head
  (OFF) and at the head with `SEEDLING_APITEM_START_WAIT=1`.

| Request (page ladder: 640, then 2560 held retry) | OFF | ON before | ON with the bound |
|---|---|---|---|
| L41 → L40 Totem Part 64,144 #0 | refused (19 + 19 units) | 1616 t / 0 hits, 531 units | **1616 t / 0 hits, 531 units** (same plan) |
| L72 → L71 Chest #0 | retried, 181 t / 0, 645 + 2351 | give-up (645 + 2563) | **retried, 181 t / 0, 645 + 2351** (OFF's plan) |
| L72 → L71 Chest #1 | 181 t / 0, 2351 | give-up (2563, then 10244) | **181 t / 0, 2351** (OFF's plan) |
| train witness L1 32:12 (one solve at 2560) | deadline refusal (2561 + 1) | 2153 t / 0, dashless 2023 | **2153 t / 0, dashless 2023** (same plan, `c24241860cb7`) |

Fresh replays of every solved plan above take 0 hits and 0 deaths.

## 2. The rule, and why

**The rule.** On a pass that a later anytime pass follows, a wait's ask (and the closing OFF ask) starts only
while the pass has at least the first ask's price left. The price is the units the first (deferred) ask spent.
If less is left, the first refusal is the walk's answer, and the later pass keeps the rest.
- The last pass runs the schedule unbounded, as before. Its cut is a budget cut, and the page's held retry answers it.
- With no deadline, or a deadline that does not say what it has left, there is no bound either.
- The units are read from `shouldStop.unitsLeft()` (`PIT RUNG BUDGET`'s read, which spends nothing).
- The later-pass mark is FLIPBLOCK's (`GOAL_START_WAIT_PASS.later`). `solveAnytime` now sets it while either
  `GOAL_START_WAIT` or `APITEM_START_WAIT` is ON (it was only `GOAL_START_WAIT`).
- No level, coordinate or class is read, and no number is tuned. The price is the walk's own measure of one ask at
  this tick; a wait's ask is the same search from a later clock.

**The measured costs** (units per ask; `evidence/designs-tried.txt`, `ladder-compare.txt`):

| row | units at the walk's start | first ask | the wait asks | needed by the later pass |
|---|---|---|---|---|
| L71 Chest (2560) | 2560 | 2253 (the deferral fired) | 25: 307 at 2560, then cut. At 10240: 2172, 2253, 2253, 1299… | full pass: 98 |
| L40 Totem page (640) | 640 | 16 | 16, 16, 12, 12, then 400 solves with 171 | — (solved in the dashless pass) |
| train witness (2560) | 2560 | 1094 | 25 solves with 929 | — |

**Margins the bound leaves:**
- **L71 Chest:** 307 units are left, against a price of 2253. The bound stops the waits with 1946 units to spare.
  The full pass then has 307 for the 98 it needs.
- **L40 Totem page:** the price is 16. Before the last wait, 568 units are left, so the margin is 552 at the
  tightest ask. In the full pass (the last pass) the bound does not apply.
- **Train witness:** 1466 units are left, against a price of 1094. The margin is 372 units, so the 25-tick wait
  runs and solves.
- **Every other request** that reached the schedule (86 of 210) solved or refused on its first ask. The bound was
  never asked there.

**Why not a share.** A bound like "the waits may spend f of what is left after the first ask" needs f ≥ 0.63 for
the train witness (929 of 1466). It needs f ≤ 0.68 for the L71 Chest (209 of 307, so the full pass keeps 98). Any f
in that range is a number tuned to these two requests, with a margin of about 5 units. Measured costs rule it out.

**Why not "waits only on the last pass".** I tried two versions (`designs-tried.txt`):
- **The deferred refusal stands on a non-last pass.** The train witness then fails. The dashless pass refuses at
  1094, and the full pass's first ask spends its 1466 in `crusher-fork` without reaching rung 6.
- **OFF's ask is run on a non-last pass.** The L71 Chest fails again: OFF's ask spends a second 2253 on the dashless pass.

The witness needs its wait in the dashless pass, and the price rule allows it there.

## 3. Every mover (page ladder, all 210 item and location requests)

I replayed every captured request of sweep 46139991641 whose goal is an item or a location (210 of 932) through
the page's ladder (`pageLadder`: 640, then ×4). There were three arms: OFF (the head, switch off), ON before (the
base `ec04a4ab8e`, switch on) and ON with the bound (the head, switch on). The four switches that land with this
base were at their defaults (ON) in all three arms. ON injects `pitSiblings` for `out_pit_` legs, as the earlier
replay did. Per request: `evidence/ladder-goal-requests.tsv`.

| | OFF | ON before | ON with the bound |
|---|---|---|---|
| solved / give-up / retried / provisional | 200 / 4 / 11 / 3 | 199 / **6** / 10 / 3 | **201** / 4 / 11 / 3 |
| hits on solved plans (model; fresh replay) | 0; 0 | 0; 0 | 0; 0 |
| ticks over the 200 requests both solve | 89,379 | | 89,379 |
| work units, all 210 | 110,760 | 121,921 | 111,253 |
| walks that reached the schedule / walks the bound ended | — | 86 / — | 86 / 2 |

**Movers** (anything that differs from OFF):
1. L41 → L40 Totem Part 64,144 #0: refused → 1616 t / 0 hits in both ON arms (the gain).
2. L72 → L71 Chest #0: ON before, give-up. ON with the bound, OFF's plan and OFF's work.
3. L72 → L71 Chest #1: the same.

No other request moves in either ON arm: same outcome, plan hash, ticks and hits. No request that OFF solves fails
ON with the bound, and none gains a hit. The 722 requests whose goal is not an item or a location were not run
(`apitem` walks come only from item and location goals).

## 4. Arrival clocks (`evidence/arrival-clocks.txt`)

**How the clock was shifted:** I moved the request's `staging.seam.time` by d ∈ {−30, −20, −10, −5, −2, −1, +1,
+2, +5, +10, +20, +30} ticks. That is the field the L40 Totem report found decides the bodies' phase. Each request
ran through the page ladder, OFF and ON with the bound.

- **L71 Chest #1:** all 12 clocks give 181 t / 0 hits in both arms. The bound ends the waits at every clock.
- **L40 Totem page #0:** all 12 clocks refuse OFF and solve ON (1616 t / 0 hits, the 400-tick wait).
- **L1 32:12 (the train witness):** OFF solves at every shifted clock, with no wait needed (1889, 2136 or
  1747 t, all 0 hits). ON gives the same answer at each one. So only the captured clock is the hard arrival; ON
  takes no hit and loses no solve around it.
- **A caveat:** on the two page requests the shift moves nothing at all. The same plan comes back at every clock.
  The shift does reach the solver (L1 32:12 moves with it), so their result does not seem to hang on the arrival
  tick, but this check says little about them. A truer shift idles K ticks before the arrival and recomputes the
  live digest, as the L40 report did. I did not build that.

## 5. Route surveys (`evidence/survey-*`)

`survey-seedling-route.mjs`, full route, `--timeout=1500`. OFF ran in the primary tree. ON
(`SEEDLING_APITEM_START_WAIT=1`) ran in a worktree at the head, so the two caches never mixed.
- **`--through=4.2`:** 42/42 steps solve in both arms. Every step line is identical apart from the times, with 0
  hits in both.
- **`--through=end`:** 244/244 steps are identical in both arms: 221 solve and 23 refuse. The hits are the same 4
  in both: steps 196 and 214, L82, 2 hits each. They do not come from this change.
  - Steps 1–159 ran in one process per arm. Steps 160–244 ran as a second shard per arm (`--only=160,…,244`), as CI
    shards the survey; the first process was stopped at step 160.
  - Step lines: `survey-end-{off,on}-steps.txt`; comparison: `survey-end-compare.txt`.
- The route-only survey was not run (the brief asked for the full 4.2 and end routes).

## 6. Tests

- `hammerApitemStartWait.test.js` (default tier) has 5 new rows for the bound:
  - the L71 shape: the first refusal, with no idle;
  - the bound read before every ask;
  - the closing ask bounded the same way;
  - the train shape: the waits run as before;
  - the last pass, or no deadline: unbounded.

  14/14 green.
- **New: `hammerApitemStartWaitBound.train.test.js`.** It replays the L71 Chest request i=1, committed as
  `fixtures/apitem-start-wait/L72-L71-chest.request.json.gz` (2.7 KB; source cut to the L71 record, the rest is the
  committed atlas). OFF solves `3f9bff2c38a5`, 181 t; ON solves the same plan, and the fresh replay takes 0 hits and
  0 deaths. It runs in 24 s locally. Its row in `train-shard-costs.json` is 30 s, marked local
  (`measuredFrom.local`) until a CI job measures it.
- **The mutant (the bound removed: `unaffordable` always false):**
  - The new train ON row goes **red**: `expected false to be true`, the give-up.
  - 3 of the 5 new unit rows go red.
  - The source was restored afterwards; `git diff` showed no mutant line.
- **Bounded runs, all green:**
  - `hammerApitemStartWait`, `goalStartWait`, `seedlingSolverSurface`, `solverEnvChannel`,
    `procgenDocs/generated` and `trainShardPlan`: 144 tests;
  - `noNewDocsReferences`;
  - train files one at a time: `hammerApitemStartWait.train` 2/2 and `hammerApitemStartWaitBound.train` 2/2.
- The census (`--write`, 383 rows) and the procgen reference (bare) changed nothing.
- `APITEM_START_WAIT_COUNTS` gains two arrays. `units` holds per-walk rows of what each ask spent. `capped` holds the walks the bound ended.

## 7. What I could not check

- **CI at this branch.** Dispatching workflows is refused from a cloud session. The planner owes a `train_only` run
  at the tip. That run also gives the CI price for the new train file.
- **The 722 non-item requests.** They cannot reach the `apitem` walk.
- **A truer arrival-clock shift for the two page requests** (§4).
- **The OFF arm of the sweep ran at the head, not at the base.** OFF identity rests on the acceptance md5 and on
  the code: with the switch off, nothing new is read. One exception: `solveAnytime` now enters
  `withGoalStartWaitLaterPass` when either switch is ON. With both OFF, that path is untouched.

## 8. What the brief got wrong

- "The loss is the schedule spending what the next pass needed": right. But on the L71 Chest the waits are not the
  only cost. The first deferred ask already spends 2253 of 2560 (the deferral fired, yet saved nothing there). So
  "move the waits after the ladder, keep the rung-6 deferral where it saves units" cannot hold the L71 Chest by
  itself. Running OFF's ask afterwards pays a second 2253.
- "Wait only after every pass has refused" fails the train witness, as the brief expected (measured: the full pass
  spends its 1466 and refuses).
- The ON-before L71 Chest #1 give-up at 10240 is not only the 25-tick wait. Four waits run there, at
  2172–2253 units each.
- The OFF L40 Totem row is "refused in both passes, 19 units each": right, and that holds at every shifted clock too.
