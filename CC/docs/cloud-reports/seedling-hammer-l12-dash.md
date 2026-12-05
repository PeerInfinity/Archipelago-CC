# seedling-hammer-l12-dash: why the solver gives up on L12's dashes (JS runtime page)

Slice `seedling-hammer-l12-dash` of the hammer-phase planner (`seedling-hammer-phase-planning-22`); cloud, Opus.
⚖ The user, 2026-12-05: *"Investigate why the solver gives up on finding dash opportunities in L12."* (follow-up: *"JS
runtime page"*). The work measured first. The change is switch-guarded and ships OFF. Landing needs the user's own
SHA-bound OK.

## 1. Start, head, branch

| | |
|---|---|
| Start SHA | `2506a1fd9b` (`hammer-stack-off4` = main `176ef1c2ae` + five OFF hammer switches) |
| Head | the commit that carries this report. Before it: step 1 `7ecf0ee15a` (capture) and step 3 `a743df488e` (switch, rows, fixtures, docs) |
| Branch | `claude/seedling-l12-dash-giveup-hsy5b2` (the harness's name; the brief called it `seedling-hammer-l12-dash`) |
| Planner follow-ups | none arrived during the session |

## 2. The answer first

**Switch: `DASH_WINDOW_REFILL` (`SEEDLING_DASH_WINDOW_REFILL=1`, `withDashWindowRefill`), OFF.** Worker thread.

**The one thing to know first:** the JS page's *"full stopped at its deadline (sword-dash)"* is not a JS-page problem,
and the dash search did not fail. The **dash-only window** (`DASH_ONLY_WINDOW`, ON; 85 `sword-dash` asks) cuts the
full pass while the scan is still certifying windows. A long L12 leg is ONE corridor of 300–550 ticks, and the scan
previews four prefixes per start tick, so the cut lands about 20 rejected start ticks into the corridor. Only the
windows found before the cut ship (`DASH_KEEP_PARTIAL`).
- **Witness:** `level_12__r0c19 <- in_L0_304_176 -> exit:out_teleporter_168_368`. This is the JS page's first L12
  solve, and the sweep's leg 101 is the same leg.
  - The scan is cut at walk-offset 96 of a 475-tick walk, after 84 previews and 5 windows (521 → 475 t).
  - The whole scan takes 188 previews, finds 15 windows and ends at **328 t**. Hits 0.
- **Same request, same worker.** The JS page and the wasm page send the same request shape to the same worker
  (`solveAnytime`, budget 640, window 85). A node replay of the page's own capture gives the page's answer. So the
  give-up comes from the solver's budget, not from timing or mapping.

**ON** runs a full pass that the window cut **once more**, after the passes (`pass: 'dash-refill'`).
- Its window counts the `sword-dash` asks since the scan's last ACCEPTED window. A scan that keeps finding windows
  keeps scanning, up to the attempt's 640-unit budget.
- Its plan replaces the one in hand only when `betterAnswer` prefers it. So it never ships a longer plan, and never a
  hit plan over a hitless one (HIT_AWARE_ANSWER is ON).

| population | requests the window cut | ON shorter | same | longer | ticks saved | extra units | hits |
|---|---|---|---|---|---|---|---|
| sweep `46139991641` (all levels, wasm page capture, defaults) | 190 | **71** | 117 | **0** | **4,885** | +32,594 | 186 hitless; 2 one-hit plans whose OFF answers bill the same hit |
| … of which L12 | 50 | 26 | 24 | 0 | **1,459** | +7,992 | 0 |
| JS walk J1 (base defaults, `--runtime=js`), its 26 L12 requests | 14 | **10** | 4 | **0** | **613** | +2,450 | 0 |

Wall time (node, box under load): +223 s over the 188 refill passes. Median +0.41 s, p90 +2.2 s, max +17.0 s
(`level_40__r26c13 <- in_L43_176_464 -> exit:out_pit_14_20`, 7.0 → 24.1 s). L12: +32 s over 50 requests, max +2.5 s.

## 3. The reproduction (measured)

- **Walk J1.** `walk-seedling-whole-game.mjs --runtime=js --capture-requests` at base defaults (budget 640, window 85;
  DASH_ONLY_WINDOW, DASH_KEEP_PARTIAL and DASH_LEG_PRECHECK ON).
  - Result 36/48. It stopped at entry 37 "Level 068 - Health" in `level_63__r6c9` on a WandShot ModelLimit refusal,
    which is unrelated to dashes.
  - 341 requests were captured, 26 of them L12.
- **At base, the capture did not reach the JS page.** Step 1 (`7ecf0ee15a`) fixed three things:
  - It wrapped only the wasm services. It now wraps `getSeedlingSolveServices()` under `MEASURE_RUNTIME === 'js'`.
  - The page's Map/Set records come from the iframe's realm, fail `instanceof`, and came out as `source.records = {}`.
    The codec now also accepts the `[object Map]`/`[object Set]` tag, with a test row on a `runInNewContext` Map/Set.
  - It serialized the request at settle time, after the page had appended to `perTick`, so repeated requests replayed
    as `divergence`. It now serializes at post time.
- **Node replay = page.** For 24 of the 26 L12 requests, node OFF equals the page's answer. The two that differ (4:2,
  14:6) are page requests that were superseded or cancelled.
- **Every long L12 corridor shows `full … window@sword-dash`.** In the table, t = ticks and u = work units.

| entry:req | goal | dashless | full (OFF) | OFF ships | dash-refill (ON) | ON ships |
|---|---|---|---|---|---|---|
| 4:2 / 4:4 / 4:6 | `level_12__r0c19 <- in_L0_304_176 -> exit:out_teleporter_168_368` | 521/34 | 475/118 window | 475 | 328/217 | **328** |
| 5:1 | L12 exit | 538/34 | 381/115 window | 381 | 311/160 | **311** |
| 5:6 | L12 `-> exit:out_teleporter_0_80` | 544/34 | 371/115 window | 371 | refusal/152 | 371 |
| 9:5 | L12 exit | 2564/372 | refusal/270 window | 2564 | refusal, budget | 2564 |
| 14:6 / 14:12 / 14:17 | L12 location | 2635/341 | refusal/301 **budget** | 2635 | not asked | 2635 |
| 15:0 | L12 exit | 1482/94 | 1327/175 window | 1327 | refusal/373, budget | 1327 |
| 18:4, 21:1, 21:6, 29:6, 29:15, 32:3, 34:2, 34:7, 35:3 | L12 exit/location | = full | no trip | dashless | not asked | dashless |
| 28:1 / 28:6 / 31:1 / 31:5 / 33:1 / 33:11 | L12 exit | 449/30 | 291/111 window | 291 | 274/149 | **274** |
| 37:0 | L12 exit | 459/30 | 459/116 window | 459 | 459/219 | 459 |

- **Corridor trace of the witness.** A `planSwordDash` trace hook was used; it was scratch only and never committed.
  - OFF: 84 previews (78 `not-faster`, 6 `certified`), giving 5 windows, with the last scan at walk-offset 96.
  - Window lifted: 188 previews, 15 windows (521 → 328). Request 5:1: 538 → 311 with 132 previews.
  - Prefix `[0]` never certifies. `DASH_NO_SWING_PREFIX` at window 85 recovers only 475 → 453 and 381 → 369.
- **The wasm path.** Divergence sweep `46139991641` (wasm page) leg 101 has the same leg key as J1's 4:4 and gives the
  same numbers.
  - The requests differ: the JS one adds `capabilities` and carries its own `staging.persistence` history.
  - Both pages post to the same worker `solveAnytime` (640/85).
  - They differ only in where the knobs come from (JS `?solverUpgradeWindowWork=` / `?dashOnlyWindow=`, against the
    flashPanel settings) and in the retry wrappers (JS solve-ahead and decline-retry, against the wasm held retry).
    None of these touch the scan.
- **Traces of the rows that did not move** (same hook):
  - 18:4: `DASH_LEG_PRECHECK` proves no dash pays. Its leg 7 runs 298 t over 351.8 px, and one window adds ≤ 48.8 px.
  - 9:5: the window is spent on 84 `leg-bound` rejections, with 0 windows.
  - 37:0: 3 windows are kept in the corridor (459 → 428), but the full pass reports 459. See § 9.

## 4. Design + change, OFF identity

- **Cause.** In `passShouldStop`'s dashOnly branch, the window counts `sword-dash` asks from the start of the pass.
  `planSwordDash` asks once per preview, scans earliest-first, and advances one tick on each rejection. So 85 asks
  cover about 21 start ticks of a corridor, wherever the windows are. Stopping there is not a verdict on the corridor.
- **Change (`a743df488e`).**
  - `solverBot.js`: `SEEDLING_DASH_WINDOW_REFILL=1` / `withDashWindowRefill`, with `DASH_WINDOW_REFILL_DEFAULT = false`.
    The name is in `SOLVER_ENV_NAMES`, kept sorted. One counter line in `planSwordDash`'s accept branch
    (`dashWindowAccepts += 1`), plus a read-only getter.
  - `jsRuntimeSolver.js`:
    - `passShouldStop` gains `refill` (default false), which resets the dash-ask count whenever the accept counter
      has moved.
    - New `dashRefillPass` and `dashRefillAsks`.
    - A call site at the end of `solveAnytime`, guarded by `DASH_WINDOW_REFILL.enabled && DASH_ONLY_WINDOW.enabled &&
      budgetLimited && dashRefillAsks(rows, best)`. It runs one extra `dash-refill` pass and swaps `best` only when
      `betterAnswer(best, refill)`.
  - No single-game constants, no reformatting, and no fidelity, driver or flashPanel files.
- **Why a separate pass.** The first design refilled inside the full pass.
  - It made 8 of 128 pilot requests LONGER: the fuller dash walk refused downstream and lost the partial plan that OFF
    had kept.
  - It also hit the budget more often.
  - As a separate pass gated by `betterAnswer`, "0 longer" holds by construction, and the census measures it.
- **OFF identity.** The acceptance md5 is `391322d681b7aa0229d94b3f6906d024` at base `2506a1fd9b`, in the scratch
  worktree, and in the main tree at `a743df488e`: identical. ON's first passes equal OFF's on 190/190 sweep requests.

## 5. Rows + bounded vitest

The rows are in `frontend/modules/seedlingDemo/hammerDashWindowRefill.test.js` (7 tests). The fixtures
`fixtures/hammer-l12-dash/leg101-l12-request.json.gz` and `leg130-…` are sweep captures, with the atlas cut to the
levels each leg touches.
- The switch ships OFF and toggles, and the env channel carries the name exactly once.
- **Witness** `level_12__r0c19 <- in_L0_304_176 -> exit:out_teleporter_168_368`:
  - OFF: dashless 521/34, then full 475/118 (window@sword-dash).
  - ON: adds `dash-refill` 328/217 and ships **328 t** (−147 t, +217 u), with 0 hits.
  - Its keys equal those of a solve with the window at 640.
- **Never worse** `level_12__r0c19 <- in_L36_32_128 -> exit:out_teleporter_0_80`: the refill pass refuses (152 u), and
  OFF's 371 t ships with the same keys.
- **Control** leg 108 (`hammer-dashwin/leg108-l12-request.json.gz`): both arms ship 328. The refill pass reaches
  328/200, cut by its own window, and the plan in hand stays.
- **Control** L4 stairs with the sword: the window never trips, and ON equals OFF ([255,23], [219,61]).
- With `DASH_ONLY_WINDOW` OFF, the switch does nothing.

**Bounded vitest** (main tree, `a743df488e`): 17 files, **606 passed**. The files: hammerDashWindowRefill,
dashOnlyWindow, hammerDashWindow, jsRuntimeSolverAnytime, jsRuntimeSolverShouldStop, solverEnvChannel, hammerFewerHits,
seedlingSolveRequestCodec, walkSeedlingWholeGame and `procgenDocs/`. The solver-surface census `--check` is GREEN at
376 rows, unchanged. The suite number is CI's at the pushed SHA (ruling 52) and is not quoted here.

## 6. Page play / game witness

- **The page witness is J1 itself.** On the JS runtime page, L12 requests 4:x, 5:1, 28/31/33:x and 37:0 all ship a
  window-cut plan. Their captured requests, replayed in node, give the page's own answer and the gains above.
- **No ON page walk was run.** The switch reaches the worker through the env channel. An ON JS walk and an ON wasm walk
  are the next measurements. They are listed in § 9, not claimed.

## 7. Census: which seed-1 legs the change can move

The data is divergence sweep `46139991641`: all seed-1 legs, captured on the wasm page at base defaults and replayed
in node. Requests are named by leg key.
- **932 requests replayed. The dash window cut the full pass in 190 of them.** Two of the 190 cannot be replayed at
  this base: the L57 tentacle legs 473 and 475 (`level_57 <- … -> exit:out_tentaclebeast_80_48`). Both give
  `divergence` at dashless, the same in both arms.
- **Result:** 71 shorter, 117 the same, **0 longer**. 4,885 t saved, at +32,594 u.
- **Refill outcomes:**
  - 57 shipped (not cut);
  - 12 shipped although their own window cut them;
  - 19 not shorter;
  - 81 cut by the window and not shorter;
  - 12 refused at the budget;
  - 4 refused with no cut (the `0_80` legs);
  - 3 refused at the window;
  - 2 not asked.
- **Hits:** 186 hitless. Two one-hit plans (829 and 832, `level_16` pits); OFF already ships a plan with the same hit.
- **OFF fidelity:** 186/190 node OFF answers equal the page.

| level | requests | ticks saved | extra units |
|---|---|---|---|
| level_12 | 50 | 1,459 | 7,992 |
| level_87 | 12 | 811 | 2,190 |
| level_57 | 4 | 749 | 266 |
| level_40 | 17 | 605 | 4,617 |
| level_38 | 3 | 357 | 534 |
| level_31 | 2 | 203 | 409 |
| level_67 | 1 | 163 | 308 |
| level_71 | 9 | 152 | 1,308 |
| level_29, 47, 105, 63 | 2, 2, 1, 1 | 82, 62, 62, 61 | 286, 255, 236, 317 |
| level_16, 62, 98, 113, 46, 0 | 7, 5, 3, 3, 5, 5 | 31, 30, 17, 15, 14, 12 | 1,046, 817, 335, 328, 589, 743 |
| level_52, 56, 76 | 2, 1, 2 | 0 | 220, 110, 506 |

**Refill passes cut by the budget, by key:**
- `level_12__r0c19 <- in_L95_624_{64,80} -> location:L12 flag {4,5}: bosslock@4{16,32},240 cleared`
- `level_40__r26c13 <- in_L39_144_0 -> exit:out_pit_14_21`
- `level_40__r26c13 <- in_L39_144_0 -> location:Level 040 - Chest`
- `level_40__r32c36 <- in_{L39_144_0,L43_176_464} ~> level_40__r26c13 -> location:Level 040 - Boss Key 2`
- `level_41__r7c15 <- in_L40_944_96 ~> … -> location:Level 041 - Totem Part 240,144`
- `level_42 <- in_L40_848_0 -> location:Level 042 - Totem Part 184,152`

## 8. What the brief got wrong (measured)

- **"The solver gives up on finding dash opportunities."** The search does not give up; a request budget cuts it off.
  The dash-only window, counted from the start of the pass, trips while the scan is still certifying windows. It is
  not specific to L12 either: 140 of the 190 window-cut requests are outside L12.
- **"On the JS runtime page."** The page is not the cause. The JS and wasm pages give the same numbers on the same leg
  key, through the same worker. The JS page's only part was that its requests could not be captured, which step 1
  fixed.
- **Step 2's "compare … on the wasm path."** No wasm-page re-walk was needed. The existing wasm sweep capture holds the
  same leg key, and node replays both captures to their pages' answers.

## 9. Residue / hand-overs

None of these were fixed here.
1. **Wrong-door crossing.** Affects the `-> exit:out_teleporter_0_80` legs (sweep 108/130/141/152/163, J1 5:6).
   - The fully dashed L12 walk crosses into level 35 instead of L0. The replanned corridor then stalls ("waypoint 1
     (8,88) not reached within 400 ticks … in level 35").
   - `planSwordDash`'s crossing check compares only crossed against not-crossed (`truncated.kind`). The destination
     appears only in its `why` text.
   - Not fixed because `truncated` feeds about 86 sites. Owner: the solverBot dash planner.
2. **First certificate too deep.** On the `in_L33_32_64` legs, the first certified window is at walk-offset 31, after
   127 `not-faster` previews (leg 108). Neither OFF nor refill reaches it. A candidate fix is a cheaper
   first-certificate probe: prefix `[0]` never certifies, so skipping it would save a quarter of the asks.
3. **Windows rejected only as `leg-bound`.** In J1 9:5, all 84 asks were rejected as `leg-bound`. The flag-10
   `shieldlocknorm@288,704` legs have no dash at all: leg 107 runs 566 previews, then hits the budget.
4. **Budget-bound legs.** The budget cuts the refill pass on the longest legs: J1 9:5 (2,564 t) and 15:0 (1,327 t).
   On 14:x the full pass itself hits the budget. Larger corridors need a budget decision; this switch does not
   address them.
5. **Pure cost.** 81 refill passes were cut by their own window and were not shorter. That is about 85 extra previews
   after the last acceptance. A tighter refill window is a tuning question for the planner.
6. **J1 37:0.** The corridor trace keeps 3 windows (459 → 428), but the full pass reports 459, and the refill pass
   also ends at 459. This was not resolved in this session.
7. **Not run:**
   - an ON page walk (JS and wasm) through the env channel;
   - CI's unfiltered suite at the head.

   Landing needs the user's SHA-bound OK, and the switch stays OFF until then.

The scratch tools (`rp.mjs`, `census.mjs`, `an.py`, `trace.patch`) lived in the session scratchpad and are not
committed.
