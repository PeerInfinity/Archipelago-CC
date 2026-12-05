# Seedling hammer-phase — L40 chest backstop race (`seedling-hammer-l40-chest-speed`)

Opus slice, cloud. Planner: `seedling-hammer-phase-planning-21`. ⚖ Approved by the user 2026-12-04: *"L40 chest backstop race"*
(measure first, switch-guarded OFF). Landing needs the user's own SHA-bound OK (the planner asks).

## 1. SHAs

| | |
|---|---|
| start (base) | `edcc82d8f5` (`hammer-land-wba`: main dfcee4a2eb, train 298, W68, + the WBA group, all OFF) |
| branch | `claude/seedling-l40-chest-race-i6qblx` |
| change | `5438551b` (the switch), `5e7a7d54` (rows + solver-surface census) |
| head | this report's commit (the report and its evidence only, on top of `5e7a7d54`) |

No planner follow-up arrived during the slice; only this brief was followed.

## 2. The answer

- **Switch: `HAMMER_RUNG_STALL_SHARE`** (`SEEDLING_HAMMER_RUNG_STALL_SHARE=1`, OFF by default). It lives in a family file,
  `frontend/modules/seedlingDemo/hammerRungStallShare.js`. There is one call site in `hammerPhaseRung` and one optional
  `known` hook in `previewPressApproach` (null when OFF).
- **It makes the L40 chest retry (19:2) 4.3× faster and changes nothing in the answer:**
  - plan `313c073d8b95`, trace `4cbcea83d06a`, 1968 work units, 1636 ticks, 0 hits, ON and OFF, under ALL+ and under base;
  - node, one process: **497 s → 115 s**;
  - M1's request (`5319b3133c35`, 2052 units, same trace both ways): 835–846 s → 168 s, with four processes sharing the box.
- **The one thing to know first:** the time went to the **hammer-phase rung's stall search** (69% of the solve's wall),
  and the preview meter does not count that search. So no work-unit budget could see it, and the wall clock was the
  only thing that could stop it.
  - The search re-walked the same stall prefix up to 44 times for each walk offset.
  - 99% of its tail walks re-walked into a corner that an earlier tail of the same ask had already reached.
  - ON walks each stall once and answers those tails from memory. Every answer stays the same (rows in §5; acceptance
    md5 ON = OFF).
- Solved / hitless: unchanged by construction. The 19:2 request solves hitless both ways.
- **The page backstop does not need to change for this leg.** L1's page solved this exact request in **283–298 s**,
  inside the 300 s line by less than 17 s. Scaling by the node ratio puts ON near 70 s on the page. That is an estimate,
  not a page measurement: no whole-game walk was run (the brief did not ask for one).

## 3. The reproduction (measured at `edcc82d8f5`)

**Re-measure-14's replays still reproduce at this base** (node, `replay-seedling-solve-request.mjs --one=19:2`):

| request | env | answer | work (dashless + full) | ticks / hits | trace | wall |
|---|---|---|---|---|---|---|
| A1 19:2 | base | `313c073d8b95` | 1968 (976 + 992) | 1636 / 0 | `4cbcea83d06a` | **497 s** (solo); 500 s (2 procs, `--cpu-prof`) |
| A1 19:2 | ALL+ | `313c073d8b95` | 1968 | 1636 / 0 | `4cbcea83d06a` | 503 s (2 procs, `--cpu-prof`) |
| M1 19:2 | base | `5319b3133c35` | 2052 | — / 0 | `1c73f64b290f` | 835 s (4 procs) |
| M1 19:2 | ALL+ | `5319b3133c35` | 2052 | — / 0 | `1c73f64b290f` | 846 s (4 procs) |
| A5 19:2 (another arrival) | base | `4eba547702ec` | 1909 | — / 0 | `72b6eed4a166` | 137 s (solo) |

- These are RM14's answers, units and ticks.
- Preview states: **675,102** for A1 19:2 (RM14's `replay-counts` reading: `PREVIEW_METER_COUNTS` 675,102 states, 522
  asks, 0 trips). The switch does not touch them (see below).
- **ALL+ at this base:** all 15 names are read, and all 15 default OFF (`=== '1'`). None was dropped.
  - Every ALL+ name is asked something on 19:2 (PKRB 172, OAC 226 in RM14) and nothing changes: same hash, same work.
  - So the race is a box-and-backstop race, not a switch effect, as RM14 said.

**Where the time goes** (CPU profile of A1 19:2 under base; `evidence/prof/A1-D.summary.txt`). Total 500.7 s, of which
the solve is 447 s:

| inclusive | share | frame |
|---|---|---|
| 432 s | 86% | `execKillByPressOnce` (the L40 spinner press kill) |
| **346.7 s** | **69%** | **`hammerPhaseRung`**, of which **344 s** is its stall loop's direct `previewPressApproach` calls; `clearAhead` (the per-tick preview) is 1.6 s |
| 327 s | 65% | `stepToward` inside those walks (the depth-`STEP_LOOKAHEAD` survival tree → player `step` → `collidesSolid` / `solidCandidates` / `liveRectOf`) |

- **Unmetered.** `meterPreviewStates` is called only from `previewWalk` (solverBot `:7977`). The rung's
  `previewPressApproach` walks are never metered, so the 675,102 metered states are *not* this cost.
- **Shape.** The rung fired on 30 cornered approaches (30 "asks").
  - Each ask searches `at` = `corner − 1 … 0` × hold `ticks` = 1 … 44, and every candidate re-walks from `at`.
  - Measured ON: 1,110 offsets, 48,840 (at, ticks) holds; 27,830 holds were answered by the shared stall and 21,010
    tails were walked.
  - Of those tails, **20,754 met a remembered corner** and 250,168 of 277,974 tail steps were re-walks (scratch probe,
    not committed).

**Why L1 got the same request done inside 300 s.**
- It was the same solve, not a different arrival and not a solve-ahead adoption. L1's log shows solve-ahead adoptions
  of entries 17 and 21 only, none of 19. A1's 19:2 request is byte-for-byte the one L1 solved (`313c073d8b95`, RM14 §replay).
- L1's retry was asked at `09:26:05` (between ticks t=1260 s and t=1275 s). It was still "solving again" at t=1545 s
  and "playing tick 427/1636" at t=1560 s, so **its solve took 283–298 s**.
- A1, A3 and M1 each asked the retry and were still solving at about +285 s; the backstop ended them at about +300 s
  (A1: retry at t≈1320, end at t=1623 s).
- So the page solve of this request sits right on the 300 s line, and box noise decided which side each run fell.
  - L1 started at load 1.76; A1 at 1.05. Load at start does not explain it.
  - The page ran this solve about 1.7× faster than node on the same box class (≈290 s vs 497 s solo). That is why the
    node figures exceed 300 s while L1 fits.

## 4. Design, change, OFF identity

**The redundancy.** In `hammerPhaseRung`, for one walk offset `at`, the walk with hold `ticks` and the walk with
`ticks + 1` drive the same first `ticks` stall ticks: the same hold point, and each stall tick a pure function of
(offset, state). After the stall, a tick is a pure function of (offset, state) for the whole ask, because the strike,
index, `lastPressAt`, alternatives and forecast are fixed within the ask. ON:

1. **Stall once per `at`.** `walkStall` (a `previewPressApproach` with `ticks = maxTicks`, `limit = at + maxTicks`)
   records the state at each offset. Hold `ticks` then walks only its tail, from offset `at + ticks` and the recorded
   state.
   - If the shared stall ended at `at + j`, every hold longer than `j` ends there with that answer (that offset is
     inside its stall).
   - A corner there corners all of them; they are counted in `tried` exactly as if walked, so the refusal text, which
     quotes `tried`, is unchanged.
2. **Remembered corners.** Every tail that cornered at `c` leaves `(o, exactStateKey(state)) → c` in the ask's memory.
   A later tail that meets one, with `c` inside its own horizon (`c < limit`), returns `{end: 'corner', at: c}`, which is
   what the walk would have returned.
   - The key is exact or absent: `-0`, NaN, ±∞ and `undefined` are told apart; top-level symbol keys are keyed by
     identity; any instance, function or non-enumerable property gives no key, so the walk simply proceeds.
   - On the witness: 0 states unkeyed.
3. The order, the first non-corner hold, `{at, ticks}`, `end` and `tried` are the original loop's. Nothing persists
   across asks or runs.

**Thread.** Read in `hammerPhaseRung`, which runs in solverBot's solve, i.e. the page's **solve worker** and node. No
main-thread mapper reads it, so the worker env channel (`?seedlingSolverEnv=SEEDLING_HAMMER_RUNG_STALL_SHARE=1`) is the
whole page wiring. The name is in `solverEnvChannel.SOLVER_ENV_NAMES`. The wrapper is `withHammerRungStallShare(enabled, fn)`.

**Hunks in `solverBot.js`** (local): one import line; `known = null` added to `previewPressApproach`'s parameters plus
a 3-line hook; a 5-line `if (HAMMER_RUNG_STALL_SHARE.enabled) return stallShareSearch(...)` in `hammerPhaseRung` after
`corner` is known. There are no renames and no reformatting.

**Acceptance md5** (`node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum`):

| tree | switch | md5 |
|---|---|---|
| base `edcc82d8f5` | — | `391322d681b7aa0229d94b3f6906d024` |
| `5438551b` | OFF | `391322d681b7aa0229d94b3f6906d024` |
| `5438551b` | **ON** | `391322d681b7aa0229d94b3f6906d024` |

OFF equals base (byte-identical). ON also equals OFF over the whole acceptance batch.

## 5. Rows and bounded vitest

New file: `frontend/modules/seedlingDemo/hammerRungStallShare.test.js`, 5 rows, default tier, about 20 s:

| row | what it holds |
|---|---|
| switch | OFF by default; exactly one `SOLVER_ENV_NAMES` entry; the wrapper restores |
| contract | over 400 synthetic worlds (a walk with the real walk's trail and `known` behaviour, with corners, reach, lapse, unknown and stall-phase corners), `stallShareSearch` returns `hammerPhaseRung`'s own loop's answer field for field, **`tried` included**, and walks fewer ticks. Every answer kind (`horizon`, `lapse`, `reach`, `unknown`, none) is reached |
| key | the key is exact or absent (-0/0, NaN/null, ±∞, undefined/missing, field order, 0.1+0.2, nested, symbol identity, instance → null, function → null, non-enumerable → null, Map) |
| witness, residue 42 | F1c's `r9-solve-18` staging (escape and strike-ETA floor OFF by their switches, F1c's question). The rung fires and a stall solves. ON's `perTick` and `phaseStalls` are OFF's, byte for byte; `skipped + known > 0` |
| witness, residue 18 | the rebound: the rung refuses `HAMMER_SAFETY`. ON's error (code and message) equals OFF's |

**Mutations** (run, then reverted; each turned one row red):
- `ticks > cut` → `>=`: contract row red.
- `c >= limit` guard dropped: contract row red.
- `-0` keyed as `0`: key row red.

**Bounded vitest:** `npx vitest run hammerRungStallShare.test.js solverEnvChannel.test.js
scripts/procgen/seedlingSolverSurface.test.js fidelityF1c.test.js` → **4 files, 66 tests passed**.

**The 19:2 request rows.** The witness is a measurement, not a vitest row, because its capture lives in the history
repo and it runs for minutes:

| request | env | OFF | ON | ON counts |
|---|---|---|---|---|
| A1 19:2 | base | `313c073d8b95`, 1968 u, trace `4cbcea83d06a`, **497 s** (solo) | the same, **115 s** (solo) | asks 30, stalls 1110, tails 21010, skipped 27830, known 20754 |
| A1 19:2 | ALL+ | the same, 503 s (2 procs) | the same, 120 s (2 procs) | the same |
| M1 19:2 | ALL+ / base | `5319b3133c35`, 2052 u, `1c73f64b290f`, 846 / 835 s (4 procs) | the same, 169 / 168 s (4 procs) | asks 36, known 22754 |
| A5 19:2 | base | `4eba547702ec`, 1909 u, `72b6eed4a166`, 137 s (solo) | the same, 104 s (solo) | asks 2, known 1856 |

Work units are identical ON vs OFF in every case. They cannot move: the removed walks were never metered.

**Regenerated:**
- `census-seedling-solver-surface.mjs --write` added the family file, and `--check` is GREEN (375 rows).
- `generate-procgen-reference.mjs` and `generate-docs-index.mjs` produced no diff.
- No docs under `docs/json/developer/procgen/` were edited, so no procgenDocs census pins are owed.

## 6. Page play / game witness

None. The brief asked for no whole-game walk. The change is a search-cost change with byte-identical answers, so a game
witness would replay the same plans. The page estimate (≈70 s for 19:2 ON, from L1's 283–298 s × 115/497) is an
inference, and is labelled as one in §2.

## 7. Census: which seed-1 divergence-sweep legs can it move

- **Answers: none, by construction.**
  - The search returns the original loop's answer (contract row).
  - Every witness (the F1c staging, three L40 chest requests, the acceptance batch) is byte-identical ON.
- **Wall time can drop on any leg whose solve fires the rung on a corner**, i.e. a spinner press kill whose approach
  preview corners. The L40 chest goal appears in the sweep's key list as:
  - `level_40__r26c13 <- in_L39_144_0 -> location:Level 040 - Chest`
  - `level_40__r26c13 <- in_L43_176_464 -> location:Level 040 - Chest`
- ⚠ The walk's 19:2 is a mid-room retry: it boots at L40 (480, 896) after 19:1's refusal. I did not establish which
  sweep leg's request it equals, so I name no leg as its witness.

## 8. What the brief got wrong (measured)

- *"taking 480–550 s there (675,102 preview states)"* reads as if the preview states were the cost. **They are not
  where the time goes.**
  - The 675,102 states are `previewWalk`'s metered ones (80 s either way: 16% of OFF's profiled wall, 57% of ON's).
  - 69% of OFF's wall is the rung's stall search, which the meter never sees.
- *"Say why L1's page solve was inside 300 s (a different arrival? solve-ahead adoption? box load?)"*: none of the
  three. L1's request is the same request, it was not adopted ahead, and L1 started on the *more* loaded box. Its solve
  took 283–298 s: inside the line by under 17 s on a solve whose page cost sits at the line.
- The rest held: the solve is deterministic, it gives the same plan under ALL+ and base, and it is hitless.

## 9. Residue and hand-overs

- **The backstop (report only, not changed).**
  - It is `SOLVE_BACKSTOP_MS = 300000` in `frontend/modules/seedlingDemo/jsRuntimeSolver.js:240`, owned by the js track.
  - Its comment says it is "~5× the calibrated worst SHIPPING attempt (an L40 leg, 62 s on the calibration box)".
  - The page's wasm playback (`frontend/modules/flashPanel/seedlingWasmPlayback.js`) takes it as `backstopMs`'s
    default. The live knobs are `flashPanel.seedlingSolverBackstopSeconds` (default 300) and `seedlingSolverBackstopOff`.
  - **It does not scale with the box:** it is a fixed constant measured from the worker's start.
  - With this switch ON, the L40 chest retry should no longer approach it (≈70 s estimated on the page). **I do not
    recommend changing the backstop for this leg.**
  - If js wants a box-scaled backstop, the numbers are in §3 (page ≈290 s vs node 497 s for the same request).
- **The next lever, not taken.** ON, `deriveStrike → walkTo → previewWalk` is about 57% of the remaining wall
  (`evidence/prof/A1-D-ON2.summary.txt`).
  - Its per-cell walk cache is per-derivation only.
  - A cross-derivation cache would have to re-charge the preview meter identically to keep work units, and so answers,
    fixed. That is a larger and riskier change, left for a later slice if wanted.
- **Landing.** OFF lands byte-identical. Turning it ON by default is the user's call, and the planner asks.
  - It can only change wall time, never an answer, so ON would be a "flip with no re-records" candidate.
  - A page whole-game walk ON (A1's arrival) would confirm the ≈70 s estimate.
- **Evidence** (`CC/docs/cloud-reports/seedling-hammer-l40-chest-speed-evidence/`):
  - `probe.mjs` (one replay plus the switch's counts) and `prof.mjs` (`.cpuprofile` → self, inclusive and child tables);
  - `out/*.txt` (every replay quoted above), `prof/*.summary.txt` (OFF and ON profiles), the three md5 files, and
    `ALL.env`.
  - The `.cpuprofile` files themselves (about 100 MB) were not kept.
