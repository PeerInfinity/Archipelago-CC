# seedling-hammer-flip-speed-pit — four of five switches turned ON (cloud report)

Slice `seedling-hammer-flip-speed-pit` (planner `seedling-hammer-phase-planning-31`).
Branch: **`claude/seedling-hammer-flip-switches-rncm36`** (the harness's branch, reset to the brief's base
`006188e50eb397fe1a5f60b72faa7cbb83c22fe6`).
The ruling under test: ⚖ the maintainer 2026-12-16 (answer record 8e2e0275-…): it lands ON only if no route in the
sweeps and surveys is lost and no new hits appear.
Evidence: `CC/docs/cloud-reports/seedling-hammer-flip-speed-pit-evidence/`.

## 1. The answer, per switch

| switch | verdict | why |
|---|---|---|
| `DASH_WINDOW_REFILL` | **safe to turn on** | Shorter or equal plans. No hit gained, no solve lost, no new refusal, in the surveys, the acceptance tapes, the producer checks or the page-request replay (§4). It moves many test rows (8 CI rows; wrapped OFF, §3). |
| `DASH_DOOR_CHECK` | **safe to turn on** | It fixes 2 refused survey steps (L12 reach-exit (0,80): REFUSED → 397 t, 0 hits). Nothing lost. |
| `HAMMER_RUNG_STALL_SHARE` | **safe to turn on**, but no gain measured here | Answers identical everywhere. The 497 s → 115 s gain did **not** reproduce on the requests I could run (§5). |
| `APITEM_START_WAIT` | **NOT safe: left OFF** (reverted in `74ca7b544e`) | In the page-request replay it turns one solve into a give-up: L72 → L71 Chest, 181 t / 0 hits OFF → give-up at 2560 and 10240 ON. It also gains one: L40 Totem Part 64,144, refused → 1616 t / 0. A trade, so it goes back to the maintainer (§4). |
| `PIT_LANDING_PICK` | **safe to turn on** | It removes 2 survey hits and 4 replay hits; no route lost. The same-place pin is live and goes red on a broken world (§6). The cost is longer plans on the moved legs. |

**Every mover** (OFF = the base, ON = all five ON):

| where | what | OFF | ON | switch |
|---|---|---|---|---|
| survey 4.2 full, step 24 (L16 rope clear-tag) | hit removed | 273 t / 1 hit | 311 t / 0 | PIT |
| survey end full, step 24 | the same leg | 273 / 1 | 311 / 0 | PIT |
| survey end route-only, step 141 (L16 reach-pit out_pit_7_2) | hit removed | 231 / 1 | 291 / 0 | PIT |
| survey end route-only, steps 136 and 218 (L12 reach-exit (0,80)) | refusal fixed | REFUSED (wrong-door stall) | 397 / 0 | DOOR |
| page-request replay | 72 requests shorter, same hits (0) | | | REFILL |
| page-request replay | 4 L16 pit legs: hit removed | 149–381 t / 1 hit | 212–422 t / 0 | PIT |
| page-request replay | L40 Totem Part 64,144 | refused | 1616 t / 0 | APITEM (now reverted) |
| page-request replay | **L71 Chest: solve lost** | 181 t / 0 | give-up | APITEM (now reverted) |
| unit rows | 8 CI rows + local rows | see §3 | | REFILL |

The acceptance md5 does not move: `391322d681b7aa0229d94b3f6906d024` at the base, with all five ON by env at the base,
at `8a4d9eed7e`'s defaults (all five ON) and at `74ca7b544e`'s (APITEM OFF). No acceptance tape moves.

The surveys, the producer checks and the replay ran with all five ON. APITEM moved no survey step and no acceptance
tape, so their results stand for the four switches left ON.

## 2. The commits (one per switch, so one can be left out)

| commit | what | leave out with |
|---|---|---|
| `8c06ad499c` | the guard: `solveAnytime` skips the refill when no pass matches (`dashRefillPassOf`) | keep in any case |
| `f1a083bd64` | `DASH_WINDOW_REFILL` ON | `8a4d9eed7e` |
| `975f9d7260` | `DASH_DOOR_CHECK` ON | — |
| `d201303ac1` | `HAMMER_RUNG_STALL_SHARE` ON | — |
| `5b8072652c` | `APITEM_START_WAIT` ON | **reverted by `74ca7b544e`** |
| `53adafc359` | `PIT_LANDING_PICK` ON (worker and page) | — |
| `8a4d9eed7e` | REFILL follow-up: wraps 7 more files' BEFORE rows OFF | `f1a083bd64` |
| `74ca7b544e` | revert of `5b8072652c`: APITEM back to OFF (a plain `git revert`, docs index regenerated) | — |
| this report | report and evidence only | — |

- After any revert, regenerate the docs index (`generate-procgen-reference.mjs`, bare): each commit moves
  `seedling-bot.md`'s word count in `docs/json/developer/procgen/README.md` and `procgenDocs/generated/docsIndex.js`.
- Each flip is `!== '0'` with `*_DEFAULT = true`, as `phasePartialPrefix.js` does. `SEEDLING_<NAME>=0` still turns it off.
- No other switch, limit, budget or fidelity key changed. No level-specific code. `phaseSeriesPartial.js` and the PHASE
  arm of `solverBot.js` were not touched. No gitlink moved.

**The guard (`8c06ad499c`).** `solveAnytime` handed `passes.find(...)` to `dashRefillPass` unchecked.
- The new row (`hammerDashWindowRefill.test.js`, "the pass guard") empties the pass list after the full pass, with the
  refill ON. Without the check it fails: `TypeError: Cannot read properties of undefined (reading 'stop')`. With it, the
  answer is the full pass's 475 t.
- It changes no answer: the guard returns the same pass whenever one matches. Evidence: the acceptance md5 is unchanged,
  and every refill row passed unchanged at that commit (the refill was still OFF there, and the ON rows wrap it ON).

## 3. Readers, test rows and wraps

**Readers.** Each switch has one owner object; every reader goes through it.
- `DASH_WINDOW_REFILL`: `solverBot.js` (owner), `jsRuntimeSolver.js` (`solveAnytime`), `solverEnvChannel.js`
  (`SOLVER_ENV_NAMES`).
- `DASH_DOOR_CHECK`, `APITEM_START_WAIT`: `solverBot.js`, `solverEnvChannel.js`.
- `HAMMER_RUNG_STALL_SHARE`: `hammerRungStallShare.js` (owner), `solverBot.js`, `solverEnvChannel.js`.
- These four run only in the worker (and node). The worker reads `SEEDLING_*` through the env shim, so
  `?seedlingSolverEnv=SEEDLING_X=0` reaches them; the default needs no page code.
- `PIT_LANDING_PICK` also has page (main-thread) readers, all through `pitLandingPickMapperOn` in `pitLandingPick.js`:
  `realRoomPlaybackMap`'s `pitExitsField` (via `jsRuntimeSolver.js`), and `pitStarvedHeldOpen` /
  `pitStarvedRetryAsks` used by `jsRuntimeSolveService.js`, `wasmPlayback.js` (`expiryAction`) and
  `seedlingPlaybackController.js`. Node producers (`survey-seedling-route.mjs`, `seedling-divergence-bare.mjs`,
  `seedlingDivergenceLab.js`, `seedlingPitRungWitnessRows.js`) read `PIT_LANDING_PICK.enabled`.
  - Page and worker now agree: both default ON. `PIT_LANDING_PICK.enabled` also turns off under
    `?seedlingSolverEnv=SEEDLING_PIT_LANDING_PICK=0` (page, at load), and the mapper read honours the same opt-out.
  - Two new rows in `pitLandingPick.test.js` pin both opt-outs.

**Rows that stated the old OFF default** (updated to ON): the switch rows in `hammerDashWindowRefill.test.js`,
`hammerDashDoorCheck.test.js`, `hammerRungStallShare.test.js`, `hammerApitemStartWait.test.js`, `pitLandingPick.test.js`.

**Wraps (BEFORE rows wrapped OFF; values kept).** All are REFILL, except one DOOR wrap:
| file | what is wrapped | ON answer, not pinned |
|---|---|---|
| `hammerDashWindow.test.js` | `l4At`, `leg108At` (PART 1) | L4 at window 38: 235 → 219 t; leg 108 at 84: 343 → 328 t |
| `dashOnlyWindow.test.js` | the L4 threshold row | as above |
| `hammerDashWindowRefill.test.js` | `legAt` wrapped with `withDashDoorCheck(false)` (DOOR) | leg 130's refill pass: refused → 316 t |
| `fidelityLapseCost.test.js` | `solve` | |
| `fidelityMiscRes.test.js` | `solve637` | |
| `hammerHitTiebreak.test.js` | `solveLeg` | |
| `hammerAxisStrikes.test.js` | the AXISON `solveFixture` | |
| `hammerFadeMove.test.js` | `solveLeg` | |
| `fidelityDeterm.test.js` | `solve` | |
| `hammerClearTagStand.test.js` | `solveLeg` | |

The last seven files are the 8 rows CI's default tier failed at `53adafc359` (run 49741606793). With
`SEEDLING_DASH_WINDOW_REFILL=0` and the other four ON, all 70 rows in them pass, so REFILL alone moved them. The new ON
answers (from a log line in `solveAnytime`, removed afterwards; `evidence/unit-row-movers.txt`):
- L12 clear-tag leg 127: 494 t / 2 hits → 393 / 2; and 494 / 0 → 393 / 0.
- L12 leg 160: 632 / 2 → 478 / 2. (A 680 t dashless plan elsewhere: the refill is cut at the budget and nothing is replaced.)
- L40 leg 403 (reach-pit): 642 / 0 → 455 / 0.
- L22 leg 265: 116 / 0 → 103 / 0.
- L76 leg 650 and L82: the answer is unchanged (706 t, 1075 t); the refill adds a cut pass row.
- No row gains a hit and none becomes a refusal. The 2-hit legs keep exactly 2 hits.

**Bounded runs, all green** (`--maxWorkers=3`): 9 dash files (89 tests); 43 PIT, mapper and service files (760
tests); the 7 wrapped files (70); `no*References`, `solverEnvChannel`, `procgenDocs/generated` (69). Census `--check`
green (383 rows) at every commit.
Slow/train, one at a time: `pitLandingPick.slow` 5/5, `pitHitlessCostReplay.train` 1/1,
`seedlingPitHitlessCostWitness.train` 3/3, `hammerApitemStartWait.train` 2/2.

**CI at this branch.**
- `53adafc359` (run 49741606793): default tier red (the 8 REFILL rows); slow tier, producer checks, headless and browser gates green.
- `8a4d9eed7e` (run 49748660664): **green** — default and slow tiers, producer checks, headless and browser gates.
- `74ca7b544e` (the APITEM revert) and this report's commit: not waited for; the planner reads them at the tip.
- **The train tier was not run in CI.** Dispatching a workflow from this session is refused (HTTP 403). The planner
  owes a `train_only` dispatch at the tip.

## 4. Work: the page's budget (640, then 2560)

I replayed the captured page requests of sweep 46139991641 through the page's ladder (`pageLadder` in
`hammerHitPlanRetryRows.js`: 640, then ×4 = 2560 on a held retry), all five OFF vs this branch's defaults ON.
ON injects `pitSiblings` for `out_pit_` legs, as the page's mapper does (the capture predates it).

All 932 requests ran in both arms (`evidence/ladder-all-requests.tsv`, one line each; `ladder-compare.txt`,
`ladder-movers.txt`; scripts `ladder.mjs.txt`, `an*.mjs.txt`, `one.mjs.txt`).

| | OFF | ON (all five) |
|---|---|---|
| answered / retried / provisional / give-up | 888 / 27 / 8 / 9 | 887 / 26 / 8 / **11** |
| hits on solved answers | 4 | **0** |
| ticks over the 893 requests solved in both | 203,491 | 199,197 |

**Movers** (79 requests):
- **72 shorter** with the same hits (0 in all of them): the refill pass won. 4,294 ticks saved in total.
- **4 longer, hit removed** (PIT): the L16 pit legs `out_pit_7_2` / `out_pit_7_3` from L15 and L17: 371/1 → 422/0,
  381/1 → 422/0, 149/1 → 235/0, 174/1 → 212/0.
- **1 refusal → solved** (APITEM): L41 → L40 Totem Part 64,144: refused → **1616 t, 0 hits**.
- **2 solved → give-up** (APITEM): L72 → L71 Chest (`#0` and its held retry `#1`). OFF: solved at 2560, 181 t, 0 hits,
  2351 units. ON: give-up at 2560 and again at 10240.

**Attribution of the APITEM rows** (`evidence/apitem-attribution.jsonl`; the same request, one switch at a time):
| request | APITEM alone | the other four, APITEM off |
|---|---|---|
| L71 Chest | give-up (dashless 2562 of 2560, full 1; then 10243 of 10240) | solved, 181 t / 0, as OFF |
| L40 Totem Part 64,144 | solved, 1616 t / 0 (531 units) | refused, as OFF |

So APITEM gains one route and loses another. Its idle-and-retry in the dashless pass spends the whole budget on the
L71 Chest, at every rung, and the full pass gets 1 unit. The switch's own docblock already names "the L71 chest
capture's kill-count refusal" as a case it leaves alone; this is a different L71 Chest request, and it is not left alone.

**Budget use where the switches act:**
- The refill ran on 181 requests at 640: median 134 units, max 363. On 16 at 2560: median 763, max 875.
- With all five ON, 16 requests reach their budget where OFF finished under it (`over budget ON` in
  `ladder-compare.txt`). Apart from the L71 Chest, each keeps OFF's answer or a better one: the refill or the pit search
  uses the budget left over, is cut, and the plan in hand stands.
- The PIT search on the 4 L16 rows: 116–201 units OFF → 641–642 ON (it uses the whole 640; 2 picks, 12–18 tiles
  tried, 1 starved on the L17 arrivals). All 4 still answer at 640, with no retry.
- **The one request that solves today inside the budget and is cut ON:** the L71 Chest, by APITEM (above). No other.
- STALL_SHARE was never asked on these 932 requests. DOOR acted on 4 (L12 leg (0,80) arrivals; all 4 also took the
  refill and got shorter).

## 5. The five known gains, at this base

| switch | claim | at this base |
|---|---|---|
| REFILL | L12 leg 101: 475 → 328 t | **holds** (witness row green; the replay shows the same leg 475 → 328 t) |
| DOOR | L12 leg 451 → 317 t; 281 t with the refill | **holds** (rows green; the replay shows 451 → 281 t with all five ON) |
| STALL_SHARE | L40 Chest 497 s → 115 s, answer identical | answer identical: **holds**. Speed: **not reproduced** (below) |
| APITEM | L40 Totem Part leg: failed → solved, 1616 ticks | **holds**: the page request solves in 1616 t, 0 hits (§4). The train witness (another request) solves in 2153 t, 2/2 green. But APITEM also loses the L71 Chest (§4) |
| PIT | L16 232 t / 1 hit → 217 t / 0 | **holds** (train witness: OFF 232 with the landing hit; ON starved, the held retry picks (13,5): 217 t, no hit) |

**STALL_SHARE speed.** The request the old report timed (A1 19:2) lives only in the history repository, which this
session may not add. What I could run:
- `fixtures/hammer-kill880/P1-19-1` at 2560, passes [full]: OFF 77.5 s, ON 81.7 s, the same plan (`85c7dc2a524c`, 1642 t,
  1715 units, 0 hits). The share asked 6 times and knew 0 answers, so it had nothing to save. The box was loaded.
- The sweep's own L40 Chest requests (§4): the share is never asked (all counts 0); they take 35–108 s either way.
- So the switch is answer-safe, but I cannot confirm the speed gain at this base. The slow shape may no longer be reached.

**For the planner.** Land the four (REFILL, DOOR, STALL_SHARE, PIT) as the branch stands. APITEM needs the
maintainer: either it stays OFF (the L40 Totem Part request keeps refusing), or a later slice stops its waits from
spending the dashless pass's whole budget, then re-measures the L71 Chest.

## 6. The PIT rule: both tiles must lead to the same place

- `pitLandingTargetPin.test.js` is live in the default tier. It finds 4 committed worlds (`seedling_er/AP_1`,
  `seedling_playthrough/AP_1`, `seedling_playthrough/AP_14089154938208861744`, `seedling_playthrough_maze/AP_1`) and
  passes 7/7.
- It does go red if a world breaks the rule. I retargeted `out_pit_7_2` in the on-disk `seedling_er/AP_1` rules from
  `level_17` to `level_21`. The pin failed: "level 16: 7 pit exit(s) → 2 target(s)". The file was restored afterwards.

## 7. What I could not check

- The train tier in CI (dispatch refused, 403). Local train files above ran green.
- `action-nodes-compile` in the producer `--check`s: red only because the mystery submodule was not checked out in the
  scratch worktree (`REFUSED: ... visits.json is missing`). CI's "Producer --checks" job is green at `53adafc359` and
  `8a4d9eed7e` with all five ON.
- `plan-seedling-r7-ends-meet` and `make-demo-cloudberry-pack` were skipped (browser / local-only); CI's browser gates
  are green.
- Levels 74-75 in the browser game: another slice.
- The STALL_SHARE speed gain (§5).

## 8. What the brief got wrong

- APITEM's known evidence (one Totem Part leg failed → solved) was one request. Over all 932 page requests it also
  loses one (the L71 Chest, §4). The 1616 ticks are right for the page request; the train witness (another request)
  gives 2153.
- STALL_SHARE's 497 s → 115 s: not reproducible here (the request is in the history repo; the fixtures I had show no gain).
- `PIT_LANDING_PICK`'s page readers go through `pitLandingPickMapperOn` and `pitStarved*`; `seedlingPlaybackController.js`
  reads it only through those, not directly.
