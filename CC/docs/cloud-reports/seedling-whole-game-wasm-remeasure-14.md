# Cloud report: `seedling-whole-game-wasm-remeasure-14`

**The whole-game Seedling wasm walk, seed 1, after the axe-arc rule. Base: `hammer-probe-rm14` @`e73fc5cbaf` (main `d7b7f9e0ee` + the WBA group).
Arms: ALL+, ALL++, M, base defaults, JS and the skip probe. MEASURE ONLY.**

Launcher: `seedling-hammer-phase-planning-21`. Ruling: Robert 2026-12-03, *"Launch, full arms (Recommended)"*. The harness pinned the branch
**`claude/whole-game-wasm-remeasure-14-b03ug9`**, and every push went there. **No code commit was made.** The one code-file change in the measured
tree is the capture-instrument patch (below), which stayed uncommitted and is filed as evidence. **Not for landing.**

⚠ **Labels.** Every number is labelled by its env, all at `e73fc5cbaf`:
- "ALL+": arms A1–A5, B1 and P1;
- "ALL++": arm A2+;
- "M": arm M1;
- "base defaults": arm L1.

The walk is bimodal, so every number is a sample ("k/N runs").

## Summary for Robert

- **ALL+ wasm, 2/4 (3/5 with the extra run A5): 38/48.** The walk takes the new route L71 → L72 and stops at **entry 39 on the L72 → L73 exit**.
  - In 2/3 of those runs (A2, A5) the cause is a danger-map refusal on `hazard:lavachain@224,160`, answer `ef8f6b452631`; in A4 the solve ran out of work units (the anytime deadline).
  - JS (B1, ALL+) also reaches **38/48** and stops at the same exit (re-measure-13: 8/48).
- **The other 2/4 ALL+ runs (A1, A3), and M1: 18/48.** They stop at **entry 19 (the L40 chest), ended by the 300 s backstop**. That is a wall-clock race, not a switch effect:
  - the stop request replays in node to the same plan under ALL+ and under base (`313c073d8b95`, 1968 work units, 1636 ticks, 0 hits);
  - it takes **480–550 s** there (675,102 preview states);
  - L1 (base) got the same request done inside 300 s on the page.
- **ALL++ (A2+) and base (L1): 31/48.** They stop at **entry 32 (the L40 totem)**: 32:12 refuses `4af59f364225` at 2562 work units on the anytime deadline, identically under ALL+, ALL++ and base.
  - Re-measure-13's L1 32:12 request still solves at this base (`a404ddf42e41`), so this is a **different arrival** (`seam.time` 80483 → 81722), not a solver regression.
  - The ALL+ runs that pass entry 32 do it by the continuation 32:11: `eb1337adcf98` under ALL+, refused `704da55057af` under base.
- **Entry 38:3/38:4 (Q1): L61 is left by the dash.** The dashless pass refuses; the full plan `661813735933` is 227 ticks, **0 hits**, with **16 sword-dash presses**. Its answer is the same under base.
- **Entry 39 (Q2): the re-route runs, but only to L72.**
  - The continuation from the L71 chest refuses (39:1 is a ladder EXHAUSTED on `igneous:igneous@11,17`).
  - A fresh L71 → L72 ask then solves: `37baaf7bcf9c`, 504 ticks, 0 hits.
  - **L72 → L73 refuses** (the lava chain), so L73 → L74 is never asked.
  - The old L75 axe wall `10274690e672` is gone: no run asks for a L75 exit.
- **Step 195 (Q3): no run reaches it.** On the solver side, the planner's "different connected components" separator between L74 (4,6) and (1,8) is **exactly one tile, (3,7)**: the tile `bulb@48,112` stands on, once its kill-in-place death has written Lava (type 17) there.
  - Writing that single tile reproduces the refusal word for word, and the Dark Suit removes it.
  - Per follow-up 3 (the game exits hitless without the suit, by a shield-bump shove into lava or a lure), a stop there would be a **SOLVER wall**.
  - The solver has a lure-into-lava family (BAIT) and a lure-then-kill-elsewhere family (KILL with the drop-kill veto). It has **no shove-into-hazard strategy**, and it explicitly does not place a dark-shield-bump kill.
- **HPR**: ON on the page's main thread (`expiryAction: retry`); **never exercised** on any walk (no retry follows an OK answer in any capture).
- **The capture knob on main is broken under solve-ahead.** With `--capture-requests` the walk dies at its first solve (`Maximum call stack size exceeded`, 3/3).
  - I measured with a local, uncommitted, test-only patch: `capture-under-solve-ahead.patch`, which has no effect with capture OFF.
  - Main needs that fix before the next re-measure.

## Base, subject and box

| | |
|---|---|
| base | **`e73fc5cbaf15458b302a43e2b353bea8ea010fdd`** = `origin/hammer-probe-rm14` = main `d7b7f9e0ee` + a merge of `hammer-probe-rm12-wba` @`5a5a2af4a3`. `git diff --stat d7b7f9e0ee e73fc5cbaf`: 137 files, +9797 −1279 |
| measured heads | `e73fc5cb`, then evidence-only commits on top (`seq.log`'s `head`). `git diff e73fc5cbaf HEAD -- frontend scripts test_json` is empty in the commits. The working tree carried one uncommitted change, `frontend/modules/tests/testCases/tutorialTests.js` (the capture patch, below), in every arm after the smoke diagnostics |
| wasm submodule `frontend/modules/flashPanel/wasm` | **`51e1e57a0e343b0b38d5a198b97df2a7175df3bf`** (re-measure-13: `9968c7dd`). `session_bootstrap.sh --all` → `[archcc-bootstrap] READY` |
| `vendor/seedling` | `169247c4c4ca0d1958b95c6ebe2d5f43f7ca9692` |
| box | Cloud container: 4 cores, 15 GB, headless Chromium. WebGPU comes from the batch's `webgpu: true`; the page logs `WebGPU device lost (reason 1)` at boot, as in re-measure-13, and the movie keeps running. Every wasm run reports `transport=wasm`. Dev server `scripts/serve-nocache.py 8000`. One `npm test` per arm, a fresh page per arm, no restarts. Replays only after the last arm |
| row | `tutorial-walk-seedling-whole-game`, step `bot-plays`. Every arm's row reads `PASSED`. **PASSED is not victory** |

### Switch defaults at BASE (from source @e73fc5cbaf)
- **OFF** (`=== '1'`):
  - `solverBot.js`: `:8347` DASH_STAND_SIGHT, `:16936` OPP_AIM_CHASERS, `:21340` KILLLOCK_PINNED_SPEAR, `:22245` PRESS_KILL_START_WAIT, `:22286` PRESS_KILL_REFUGE_BOMBS, `:22312` PRESS_KILL_STRIKE_BOMBS, `:28875` AXE_TIMING_SWORD_SWAP;
  - `jsRuntimeSolver.js`: `:578` HIT_AVOID_STAND_BOMBS, `:629` REFUSAL_STAND_BOMBS;
  - `hitPlanRetry.js:30` HIT_PLAN_RETRY;
  - `contactFidelity.js:3127/:3130` WAND_SHOT_TRAP_BODIES / WAND_SHOT_ENEMY_BODIES;
  - `walkBladeArm.js:36` WALK_BLADE_ARM, `spearPressGateWait.js:33` SPEAR_PRESS_GATE_WAIT, `pressGlideFollow.js:37` PRESS_GLIDE_FOLLOW;
  - `tbWeaponArms.js:35` TB_WEAPON_ARMS, `tentacleHitlessGrid.js:29` TENTACLE_HITLESS_GRID.
- **ON** (`!== '0'`): `solverBot.js:22081` **PRESS_KILL_HOLD**, `:22194` **PRESS_KILL_HOLD_MODEL_UNDO**, `:12261` LATCHED_HOLD_MOVE.
- ⚠ **PKH and PKH_MU have landed ON.** Passing `=1` would be a no-op, so per the brief **both are dropped** from every set. The base-defaults arm (L1) has them ON.
  Every replay's `enabled` line confirms this: base reads `LHM=true PKH=true PKH_MU=true`, and every other switch `false`.
- All 17 names are in `SOLVER_ENV_NAMES` (`solverEnvChannel.js`), including `SEEDLING_TB_WEAPON_ARMS` and `SEEDLING_TENTACLE_HITLESS_GRID`.

The env sets as run (`seq.sh`; `;`-separated):
- **ALL+ (15)** = `SEEDLING_PRESS_KILL_START_WAIT=1;SEEDLING_PRESS_KILL_REFUGE_BOMBS=1;SEEDLING_DASH_STAND_SIGHT=1;SEEDLING_OPP_AIM_CHASERS=1;SEEDLING_HIT_AVOID_STAND_BOMBS=1;SEEDLING_PRESS_KILL_STRIKE_BOMBS=1;SEEDLING_REFUSAL_STAND_BOMBS=1;SEEDLING_HIT_PLAN_RETRY=1;SEEDLING_KILLLOCK_PINNED_SPEAR=1;SEEDLING_WAND_SHOT_TRAP_BODIES=1;SEEDLING_WAND_SHOT_ENEMY_BODIES=1;SEEDLING_AXE_TIMING_SWORD_SWAP=1;SEEDLING_WALK_BLADE_ARM=1;SEEDLING_SPEAR_PRESS_GATE_WAIT=1;SEEDLING_PRESS_GLIDE_FOLLOW=1`
- **ALL++ (17)** = ALL+ `;SEEDLING_TB_WEAPON_ARMS=1;SEEDLING_TENTACLE_HITLESS_GRID=1`
- **M (11)** = ALL+ without the four WBA-group names.

## ⚠ The capture knob is broken at this base: the instrument patch

`--capture-requests` (`TEST_MEASURE_CAPTURE_REQUESTS` → `tutorialTests.js` `startRequestCapture`) **kills the walk at the first solve**:
`the wasm playback engine threw in adoptLatched (phase held): Maximum call stack size exceeded`. It reproduced 3/3 with capture ON (ALL+ and base), and 0/2 with capture OFF
(`setup/chk-capON.tail.log`, `setup/chk-capOFF.tail.log`).

The stack (`setup/diag2.stack.txt`, from a temporary `console.log` in `seedlingWasmPlayback.js`'s `guarded`, which was reverted) reads:
`svc.start (tutorialTests.js:716)` ← `svc.start (:716)` ← `Proxy.start (solveAheadCore.js:456)` ← `svc.start (:716)` …

**Cause:** solve-ahead (landed on main after re-measure-13) makes the engine's service a `Proxy` over the live worker (`solveAheadCore.js:390`), and the Proxy has no `set` trap.
1. The capture's `svc.start = wrapper` therefore writes **through to the live service**.
2. The Proxy's own `start` then calls `live.start`, which is now the wrapper.
3. The wrapper calls the Proxy's `start` again, and the calls never end.

**The patch** (`capture-under-solve-ahead.patch`, test instrument only, **uncommitted in the measured tree**):
- It wraps the live worker's **own** `start`, read through the Proxy's descriptor, and the ahead worker's `start`. Ahead rows are filed as `1000+entry`, tagged `ahead`.
- It logs every `adopted` / `reasked` / `mismatch` event against the walk entry.
- It runs only inside `startRequestCapture`, so **with capture OFF it does nothing**.

With it applied, the ALL+ smoke reaches 4/48 in 150 s, the same as capture OFF.

⚠ **Two consequences for this report:**
- At this base the page stamps hits on `answer.plan.modelHits`, which the capture never stored (`handle.passes` no longer carries `modelHits`). So **every hit count here is a node replay of the page's answer**, not the page's own stamp.
- The ahead chain adopted answers on the walk (A5: 23 adoptions and 3 mismatches in entries 17–33). Those asks have no live row; their ahead request sits in row `1000+entry`.

## The capture and solver-env knobs (MEASUREMENT-ONLY)
Both knobs are on main; no cherry-pick was needed. The two lines relied on:
- `scripts/procgen/walk-seedling-whole-game.mjs:75`: `case '--capture-requests': … o.captureRequests = v; break;`. Lines `:76–79` hold `--solver-env`, which is split on `,` and joined with `;`; a `;`-joined value passes the guard as one part.
- `test_json/e2e/app.spec.js:94–95`: `if (process.env.TEST_MEASURE_SOLVER_ENV) { APP_URL += '&seedlingSolverEnv=' + encodeURIComponent(process.env.TEST_MEASURE_SOLVER_ENV); }`

## ⛔ Knob carriage
1. **Worker URL.** Each env arm logs **exactly one** distinct `jsRuntimeSolveWorker.js?seedlingSolverEnv=…` URL, which the live and ahead workers share. Decoded, the names are always sorted:

   | arm | names |
   |---|---|
   | ALL+: A1, A2, A3, A4, A5, P1, smoke | 15 |
   | ALL++: A2+ | 17 |
   | M: M1 | 11 |
   | base: L1 | 0 URLs |
   | B1 (JS) | 15 (the JS frame's workers) |

   A5's URL begins `…/jsRuntimeSolveWorker.js?seedlingSolverEnv=SEEDLING_AXE_TIMING_SWORD_SWAP%3D1%3BSEEDLING_DASH_STAND_SIGHT%3D1%3BSEEDLING_HIT_AVOID_STAND_BOMBS%3D1%3BSEEDLING_HIT_PLAN_RETRY%3D1%3B…`.
2. **The stamp on every settled answer.** Each capture holds exactly one distinct `solverEnv`:

   | capture | settled answers | stamp |
   |---|---|---|
   | A1 | 94/94 | the 15 names |
   | A5 | 253/253 | the 15 names |
   | P1 | 226/226 | the 15 names |
   | smoke | 22/22 | the 15 names |
   | A2+ | 197/197 | the 17 names |
   | M1 | 94/94 | the 11 names |
   | L1 | 198/198 | `null` |

   Cancelled rows (`result: null` or `cancelled`) carry no stamp.
3. **Counters on replays under the same env** reproduce the page's answer and work everywhere (replay table below), and show the switches firing:
   - **PGF** on A5 38:2: asked 8, eligible 6, `followed` rows such as `{t:353, step:1, next:2, leaned:29}`.
   - **SPGW** asked 8 on 38:2 and 2 on 37:7, waited 0.
   - **KPS** on A5 38:13: 4 asks, rows including `lavarunner@64,224 killed, 5 presses`.
   - **WBA** on A5 38:13: 2 equips, `from:"spear" → slot 0`, L71.
   - **PKRB** asked 172 and **OAC** asked 226 on the 19:2 requests; PKRB asked 59 (refused 40) and OAC 29 on A5 32:11.
   - **RSB** `refusals 1, noLobber 1` on A5 39:1 and 39:4.
   - **AXE asked 0** on every replayed request.
   - Under base, every one of these counters is 0.
4. **HPR on the page's MAIN thread** (`hpr-page.cjs` → `hpr-page.txt`, run with A5's own `?seedlingSolverEnv=`):
   ```
   HPR-PAGE A-env {"search":"?seedlingSolverEnv=SEEDLING_AXE_TIMING_SWORD_SWAP%3D1%3BSEEDLING_DASH_STAND_SIGH","HPR":true,"switchOn":true,"asks":true,"expiryAction":"retry"}
   HPR-PAGE none {"search":"","HPR":false,"switchOn":false,"asks":false,"expiryAction":"provisional"}
   ```
5. **The JS frame (B1):** its jsRuntimeSolveWorker URLs carry the 15 names, sorted. **Every worker switch reaches the JS frame**, and HPR reaches the main thread through the page URL.
6. There is no `SOLVER_ENV:` line in the walk's output (it belongs to the divergence sweep). The URL and the stamp above are the walk's equivalent.

## Knobs, arms and order

| knob | value | arms |
|---|---|---|
| `--budget-s` / `--stall-s` | `10800` / `300` | all (smoke and diagnostics: `--budget-s=150`/`60`) |
| `--solver-env` | ALL+ | smoke, A1–A5, B1, P1 |
| `--solver-env` | ALL++ / M | A2+ / M1 |
| (none) | base defaults | L1 |
| `--capture-requests` | `<jsonl>` | smoke, **A1, A2+, M1, L1, P1, A5** |
| `--runtime=js` / `--skip-refusals=10` | | B1 / P1 |

**Order:**
1. Diagnostics, all with capture ON: smoke (dies), smoke-base (dies), diag (OFF, with the stack print: walks), chk-capON (dies), chk-capOFF (walks), diag2 (the stack).
2. The patch, then the ALL+ smoke (ON).
3. **A2** (OFF), **A1** (ON), **A2+** (ON), **A3** (OFF), **M1** (ON), **L1** (ON), **A4** (OFF), **B1**, **P1** (ON).
4. **A5** (ON, extra). It was added because no capture-ON run had passed L40, so nothing had captured entries 37–39. A6 was conditional and did not run, because A5 reached 38.
5. Then the replays (`replays14.sh`), the plan dump (`plan-keys.mjs`), the hit replays (`hits-all.sh`), the HPR page check and the step-195 planner probe.

The container did not restart.

## Per-arm table

| run | env | capture | checked / total (bot) | snapshot | stop: region / entry | `bot-plays` (row) | region changes / pushes | heap |
|---|---|---|---|---|---|---|---|---|
| **A2** | ALL+ | OFF | **38/48** | 71 | `level_72__r0c11`, **entry 39**, L72 → L73 (lava chain, danger map) | 4512.4 s | 314 / 192 | 655 MB flat |
| **A1** | ALL+ | ON | **18/48** | 36 | `level_40__r26c13`, **entry 19 "Level 040 - Chest"** (backstop 300 s) | 1625.4 s | 113 / 73 | 655 |
| **A3** | ALL+ | OFF | **18/48** | 36 | entry 19, the same | 1656.1 s | 113 / 73 | 655 |
| **A4** | ALL+ | OFF | **38/48** | 71 | entry 39, L72 → L73 (deadline 640 → 2560) | 4126.4 s | 314 / 192 | 655 |
| **A5** | ALL+ | ON | **38/48** | 71 | entry 39, L72 → L73 (lava chain, `ef8f6b452631`) | 4422.6 s | 314 / 192 | 655 |
| **A2+** | ALL++ | ON | **31/48** | 56 | `level_40__r4c4`, **entry 32 "Level 040 - Totem Part 64,144"** (deadline, `4af59f364225`) | 3119.6 s | 241 / 152 | 655 |
| **M1** | M | ON | **18/48** | 36 | entry 19 (backstop) | 1670.9 s | 113 / 73 | 655 |
| **L1** | base | ON | **31/48** | 56 | entry 32 (deadline, `4af59f364225`) | 3617.5 s | 241 / 150 | 655 |
| **B1** | ALL+, JS | — | **38/48** | 71 | entry 39, L72 → L73 (deadline) | 3415.7 s | 314 / 178 | (js) heap 150 MB |
| **P1** | ALL+, skip 10 | ON | 32 real + 1 skipped (summary: "57/48 (+1 skipped)") | 58 | `level_43__r13c7`, **entry 34 "Level 043 - Wand"**: a STALL | 3862.2 s | 269 / 171 | 655 |

The heap is flat at 655 MB in every wasm run. There was no OOM and no `RuntimeError`.

### The stop lines (verbatim, `[PROGRESS` + `[MEASURE end]` + the summary's cause)

**A5** (A2's text is the same apart from timings and the coordinate's last digits, `(229.50041554912255,204.2527165366728)`):
```
[PROGRESS 1/1] tutorial-walk-seedling-whole-game PASSED 4422.6s
[MEASURE end] seedling-whole-game t=4420s step=bot-plays checked=71 botQueue=48 botCursor=38 botChecked=38 botHead="Level 074 - Darkshield" botRegion="level_72__r0c11" lastRegionEvent="level_72__r0c11" regionChanges=314 wasmPushes=192 transport=wasm wasmMemMB=655 jsHeapMB=169 status="error: level_72__r0c11: the bot cannot walk t…
38/48, stop: entry 39 "Level 074 - Darkshield" in level_72__r0c11, cause: refusal "error: level_72__r0c11: the bot cannot walk to exit \"level_72__r0c11 -> level_73__r8c2\" — the wasm playback failed: the solver declined level_72__r0c11 -> level_73__r8c2 in level 72 (refusal): solverBot(wasm-exit-72) reach-exit (176,0)->L73: the danger map forbids (229.45040831916364,204.25187673180793) — hazard:lavachain@224,160 (avoid (phase-band) — rect: the arm, +y). Slice 2 has NO DODGE POLICY (kickoff §4: combat is slice 3); sensing and refusing loudly is the whole of this slice's danger response."
```

**A4:**
```
[PROGRESS 1/1] tutorial-walk-seedling-whole-game PASSED 4126.4s
38/48, stop: entry 39 "Level 074 - Darkshield" in level_72__r0c11, cause: refusal "error: level_72__r0c11: the bot cannot walk to exit \"level_72__r0c11 -> level_73__r8c2\" — the wasm playback failed: the solver ran out of 640, then 2560 work units on its held retry on exit in level 72: solverBot(wasm-exit-72): the caller's anytime deadline (`shouldStop`) was reached at the `walk` site before solverBot(wasm-exit-72) reach-exit (176,0)->L73's corridor (attempt 1) — the segment's own work is bounded there, so the solve stops here instead of overrunning. ⏱ DEADLINE: the caller's `shouldStop` tripped (first at `walk`) and refused 1 `walk` scan(s) — this refusal may be the deadline's, not the room's."
```

**B1 (JS):**
```
[PROGRESS 1/1] tutorial-walk-seedling-whole-game PASSED 3415.7s
38/48, stop: entry 39 "Level 074 - Darkshield" in level_72__r0c11, cause: refusal "error: level_72__r0c11: the bot cannot walk to exit \"level_72__r0c11 -> level_73__r8c2\" — the JS runtime's walk failed: the solver ran out of 640, then 2560 work units on its held retry on exit in level 72: solverBot(js-runtime-L72-exit): the caller's anytime deadline (`shouldStop`) was reached at the `walk` site before solverBot(js-runtime-L72-exit) reach-exit (176,0)->L73's corridor (attempt 1) — … — solving… (budget 640 work units)"
```

**A1** (A3 and M1 are the same apart from timings):
```
[PROGRESS 1/1] tutorial-walk-seedling-whole-game PASSED 1625.4s
18/48, stop: entry 19 "Level 040 - Chest" in level_40__r26c13, cause: refusal "error: level_40__r26c13: the bot cannot walk to location \"Level 040 - Chest\" — the wasm playback failed: the solve exceeded the backstop on this machine (300 s) on location in level 40 (terminated; the solve's own budget is 2560 work units)"
```

**L1** (A2+ is the same apart from timings):
```
[PROGRESS 1/1] tutorial-walk-seedling-whole-game PASSED 3617.5s
31/48, stop: entry 32 "Level 040 - Totem Part 64,144" in level_40__r4c4, cause: refusal "error: level_40__r4c4: the bot cannot walk to location \"Level 040 - Totem Part 64,144\" — the wasm playback failed: the solver ran out of 640, then 2560 work units on its held retry on location in level 40: solverBot(wasm-location-40): the caller's anytime deadline (`shouldStop`) was reached at the `walk` site before solverBot(wasm-location-40) apitem (64,144) contact's corridor (attempt 1) — the segment's own work is bounded there, so the solve stops here instead of overrunning. ⏱ DEADLINE: the caller's `shouldStop` tripped (first at `walk`) and refused 1 `walk` scan(s) — this refusal may be the deadline's, not the room's."
```

**P1:**
```
[PROGRESS 1/1] tutorial-walk-seedling-whole-game PASSED 3862.2s
57/48 (+1 skipped), stop: entry 34 "Level 043 - Wand" in level_43__r13c7, cause: stall "done check threw: the app shows it cannot finish: the Playback Bot has said \"blocked: the check of \"Level 043 - Wand\" did not land\" for 300 s"
```

**The ladder EXHAUSTED on the walk, in full:** A5 39:1, `wasm-continue-exit-71` (retry 1, 2560), `f858fcf14869`, the same under base (`replay/full-A5-39-1.txt`):
```
solverBot(wasm-continue-exit-71) reach-exit (304,96)->L72: the combat ladder is EXHAUSTED. The corridor passes through danger at (175.5,283.1) — igneous:igneous@11,17 (Igneous-to-Lava tile (11,17) is breaking (frame 2, counter 7) and is LAVA from tick 1060; the box stands on it at 1060) — and every rung of ⚖ §11.8a's order refused:
  avoid: the danger-forbidden corridor STILL probes dangerous at (175.5,283.1) — igneous:igneous@11,17 (Igneous-to-Lava tile (11,17) is breaking (frame 2, counter 7) and is LAVA from tick 1060; the box stands on it at 1060). ⚠ The AVOID rung routes around RECTS and the probe asks the whole union, which includes the point tests a rect cannot carry (a disc hazard); that gap is why the ladder has a second rung.
  time: the aim is 224 px away and `mover.MOVER_RANGE` measures this search reaching 48 px as an UPPER BOUND at dwell 4. TIME is the contested LAST-MILE tool (kickoff §3.1); it is not a room-crossing one, and the bound is named rather than widened.
  bait: NO LIVE BODY's removal admits a corridor — the danger on this corridor is [igneous:igneous@11,17] and this room's live roster is [empty]. A bait moves a body along its own straight line; a static census body, a hazard volume and an arrow lane do not have one, and a body whose removal changes no corridor is not what is in the way.
  kill: the danger on this corridor is not a body this run can watch die — a kill needs a target whose removal the model OBSERVES (a live chaser or spinner the run steps; a live body without a recorded removal is not a target), and ⛔ a static "Enemy" body's own arrow death is REFUSED by name (§11.4): its clear is the tape's DECLARED v9 `at` row, and a second writer of one persistence slot is two cost models. (F4: the classes whose death the run computes, [SandTrap], are targets of the static arm, not of this one.)
  forced-hit: no forced hit is proven from (167.2,274.8): the hitless input [· · ·] survives 3 tick(s) — no hit is forced inside the bound (the witness, 1 fork(s), before the tree) (37 fork step(s))
```
It is not the stop: the walk then re-asks L71 → L72 fresh (39:2), which solves.

## Per-entry wall
Wall is the time each entry was the head (`entrywall.py`, 15 s ticks). The 300 s backstop ended **only the L40 chest solves** (A1, A3, M1, at entry 19); it ended no other entry.

| run | 18 | 19 | 24 | 32 | 37 | 38 | 39 |
|---|---|---|---|---|---|---|---|
| A2 (ALL+) | 226 | 134 | 180 | 405 | 180 | 300 | stop (40) |
| A1 (ALL+) | 240 | **stop (453), BACKSTOP** | — | — | — | — | — |
| A3 (ALL+) | 210 | **stop (528), BACKSTOP** | — | — | — | — | — |
| A4 (ALL+) | 210 | 120 | 180 | 345 | 165 | 285 | stop (29) |
| A5 (ALL+) | 212 | 193 | 180 | 390 | 180 | 285 | stop (25) |
| A2+ (ALL++) | 195 | 150 | 180 | stop (327) | — | — | — |
| M1 (M) | 210 | **stop (528), BACKSTOP** | — | — | — | — | — |
| L1 (base) | 212 | 479 | 195 | stop (390) | — | — | — |
| B1 (JS) | 195 | 75 | 165 | 285 | 120 | 165 | stop (8) |
| P1 (skip) | 210 | 135 | 180 | 345 (skip 1) | — | — | — |

No run reached an entry past 39.

**A5 (ALL+, captured; the run that reached 39).** Hits are node replays of the page's answer under ALL+ (`replay-counts.mjs`). R = the requests that refused (+retry).

| entry | request | outcome | work | ticks | hits | R |
|---|---|---|---|---|---|---|
| 18 L39 Totem | 18:8 location-39 | SOLVED `86da5b893f1d` (budget cut 642/640) | 642 | 2743 | 0 | — |
| 19 L40 Chest | 19:2 location-40 (retry) | SOLVED `4eba547702ec` (no switch: the same under base) | 1909 | 1609 | 0 | 19:1 `8242a4b12e74` (644, deadline) |
| 24 L89 Feather | 24:15 location-89 | SOLVED `3292f58f68f9` | 110 | | | 24:6 `7a183280bda8`, 24:13 `3955a8b535dd` (→ 24:14 `54915ffd6edf`, 1455) |
| 32 L40 Totem | 32:11 continue-location-40 (retry) | SOLVED `eb1337adcf98` (**ALL+; base refuses `704da55057af`**) | 314 | 814 | 0 | 32:6 `bff14518fe9b`, 32:8 `ce350ba73e1d`, 32:10 `38d2be74ce4c` (ladder) |
| 37 L68 Health | 37:9 location-68 | SOLVED `7aecb8d43c92`, via 37:7 L63 exit `948269aa1764` (2337, 497 t, 0 h) and 37:8 L65 exit `00ff039aabc7` | 97 | | | 37:4 `90a5b1d9deed`, 37:6 `2e192645c34b` (deadlines) |
| 38 L71 Chest | 38:13 location-71 (retry) | SOLVED `ae47d3cfa4d6` (**KPS**, budget cut 2562/2560; base refuses `15ba916496f9`) | 2562 | 1052 | 0 | 38:3 `7c141afaadb9`, 38:12 `5af6947ea111` (deadlines) |
| 38 (L63 exit) | 38:2 exit-63 | SOLVED `3aaff030ee8b` (**PGF**; base refuses `ced4eb40568d`) | 581 | 694 | 0 | |
| 38 (L61 exit) | 38:4 exit-61 (retry) | SOLVED `661813735933` (the dash; the same under base) | 2326 | 227 | 0 | 38:3 |
| 39 L74 Darkshield | 39:4 exit-72 (retry) | **REFUSED `ef8f6b452631`** (the lava chain) | 2530 | — | — | 39:0 `d98c95134ade` (642), 39:1 `f858fcf14869` (ladder), 39:3 `09b91cf503f5` (643) |

**The captured stops of the other arms:**
- **A1** 19: 19:1 refuses `8242a4b12e74` (644). 19:2 (retry) is **cancelled by the backstop**; in node it solves `313c073d8b95` (1968, 1636 t, 0 h) in 486 s.
- **M1** 19: 19:1 refuses `8242a4b12e74`. 19:2 is cancelled; in node it solves `5319b3133c35` (2052, 1634 t, 0 h) in 829–859 s.
- **L1** 19: 19:2 SOLVED `313c073d8b95` on the page, the same request as A1's.
  - 32: 32:8 `ce350ba73e1d`, then 32:9 `7839897c470f` (2066, solved), then 32:10 continue-location-40 refused `fa60fab4035e`.
  - Then 32:11 `4af59f364225` (642) and **32:12 REFUSED `4af59f364225`** (2562), the stop.
- **A2+** 19: 19:2 SOLVED `27951deda098` (1850). Entry 32 runs as in L1 (32:10 `42e50f8c99e5`), and **32:12 REFUSED `4af59f364225`**.
- **P1**: entry 32 as in A2+, then skip 1. Entry 33 passes. Entry 34 solves every leg (34:8 `wasm-location-43` `e82712b554f8`, 48) and then **stalls**: "the check of Level 043 - Wand did not land" for 300 s.

**Which switch fired at each entry** (replay counters on A5's requests; "base" = the same request with no env):
- **18:x**: the budget-cut answer (hits table). HPR did not retry.
- **19:x**: **no switch decides it**. 19:2 gives the same answer and the same work under ALL+ and under base, on all three arrivals (`313c073d8b95`, `4eba547702ec`, `5319b3133c35`). PKRB (asked 172) and OAC (asked 226) are asked but change nothing.
  - **The stop is the wall-clock backstop.** The A1/L1 arrival's solve needs 675,102 preview states. The page did it inside 300 s in L1 and not in A1, A3 or M1.
  - PKH (now default ON) is not visible here: the 19:2 requests solve without a hold.
- **32:x**: **32:11 needs the ALL+ set**: base refuses `704da55057af` (`… -> kill (spinner@192,128) by press: every key set — the plan's own and 5 …`), while ALL+ solves `eb1337adcf98`. PKRB asked 59 (refused 40) and OAC asked 29 there; I did not isolate which switch decides it.
- **37:x**: 37:7 `948269aa1764` under ALL+ **and base**: this request's prefix already holds the blade, as in re-measure-13's A1 37:7. WBA equips 0 here; SPGW asked 2, waited 0; PGF asked 2, eligible 0; AXE asked 0.
- **38:x**:
  - **PGF** on 38:2 (asked 8, eligible 6, ≥4 `followed`); base refuses it `ced4eb40568d`. SPGW asked 8, waited 0.
  - 38:4 (L61 exit) uses no switch.
  - **KPS** on 38:13: 4 asks, rows starting with `lavarunner@64,224 killed (5 presses)`. **WBA** on 38:13: 2 equips, `spear → slot 0`. Base refuses `15ba916496f9`.
- **39:x**: RSB `refusals 1, noLobber 1` on 39:1 and 39:4. AXE, KPS, PGF, SPGW and WBA are not asked. Every 39:x answer is the same under base.
- **L71–L74 entries**:
  - L71 is 38:12/38:13 (above), then 39:0/39:1 (continue-exit-71 refused) and 39:2 (exit-71 solved `37baaf7bcf9c`, 172 work, 504 t, 0 h, no switch asked).
  - L72 is 39:3/39:4 (refused).
  - **L73 and L74 are never asked.**

### Every answer with a hit
Method: `hits-all.sh` replays every SOLVED live answer of A5 under ALL+ through `replay-counts.mjs`. It replays the plan's keys on a fresh run after the request's prefix (`hits/A5.all-solved-under-ALLplus.txt`).
- **196/196** solved A5 answers replay to the page's own hash.
- **Exactly one bills a hit:**

| run | answer | goal | hash | hits (replayed under ALL+) |
|---|---|---|---|---|
| A5 | 5:7 | continue-exit-16 | `4ef7e74de551` | 1, `t273 chaser:bob@96,32` (161 t), as in re-measure-13 |

**Shipped hits per run, outside 5:7:**
- **A5: 0.** Re-measure-13's A1 had 24:3's arrival-dependent tentacle hit; A5 drew 24:3 = `35b517de2a51`, 1491 t, 0 h.
- The captured requests of A1, M1, L1, A2+ and P1 before their stops are a prefix of the same walk. Their stop and witness requests were replayed (table above), all at **0 h**. I did not replay their full captures.
- A2, A3 and A4 had capture OFF.

**The budget-cut answers (HPR's precondition), A5, all 0 hits:**
- 9:5 `29090a254529` (642/640, 2564 t);
- 10:1 `6485ba65c223` (609 t);
- 14:6 `7491ccfdd684` (2625 t);
- **18:8 `86da5b893f1d` (642/640, 2743 t, 0 h)**: entry 18, the L39 arrival. Re-measure-13's bad L1 arrival billed 1 h here; A5 drew the clean one;
- 26:6 `2c1899c66695`;
- 26:12 `535a61951b01` (2561/2560, 4491 t);
- 29:11 `5f46423586e1`;
- 38:13 `ae47d3cfa4d6` (2562/2560, 1052 t).

None bills a hit, so **HPR had nothing to retry**.

## Replay proof (`replay-seedling-solve-request.mjs --n=3 --live`, plus `replay-counts.mjs`)
Every replay file reads `REPLAY: leg <e> request <i> (budget …): 1 distinct answer(s) over 3, 1 distinct trace(s)`, under both the run's env and base.

| request | run env → answer (work, ticks, hits, node ms) | base → answer | live (page) |
|---|---|---|---|
| **A5 39:4 (stop)** | `ef8f6b452631` refusal (2530) | the same | `ef8f6b452631` |
| A5 39:3 | `09b91cf503f5` refusal (643, deadline) | the same | the same |
| A5 39:1 (ladder) | `f858fcf14869` refusal (2372) | the same | the same |
| A5 39:2 (L71 → L72) | `37baaf7bcf9c` (172, 504 t, 0 h) | the same | the same |
| **A1 19:2 (stop, backstop)** | `313c073d8b95` (1968, 1636 t, 0 h; **486 s**) | the same (480 s) | cancelled (`8761d26fb8d6`) |
| **M1 19:2 (stop, backstop)**, M | `5319b3133c35` (2052, 1634 t, 0 h; **829 s**) | the same (859 s) | cancelled |
| L1 19:2 (A1's request, solved on the page) | `313c073d8b95` (552 s) | the same (532 s) | `313c073d8b95` |
| A5 19:2 | `4eba547702ec` (1909, 1609 t, 0 h; 144 s) | the same | the same |
| **L1 32:12 (stop)** | `4af59f364225` refusal (2562) under ALL+ | the same | `4af59f364225` |
| **A2+ 32:12 (stop)**, ALL++ | `4af59f364225` refusal (2562) | the same | `4af59f364225` |
| re-measure-13 L1 32:12, at this base | | **`a404ddf42e41` (1866, 1889 t, 0 h)**: still solves | |
| A5 32:11 | **`eb1337adcf98` (314, 814 t, 0 h)** | **`704da55057af` refusal (111)** | `eb1337adcf98` |
| A5 37:7 | `948269aa1764` (2337, 497 t, 0 h) | the same | the same |
| A5 38:2 | **`3aaff030ee8b` (581, 694 t, 0 h)** | **`ced4eb40568d` refusal (642)** | `3aaff030ee8b` |
| A5 38:3 | `7c141afaadb9` refusal (643, deadline) | the same | the same |
| A5 38:4 | `661813735933` (2326, 227 t, 0 h) | the same | the same |
| A5 38:13 | **`ae47d3cfa4d6` (2562, 1052 t, 0 h; KPS + WBA)** | **`15ba916496f9` refusal (1876)** | `ae47d3cfa4d6` |

⚠ Node wall times were measured with four replay processes sharing 4 cores, so they are relative, not the page's. The page's 300 s backstop is wall-clock;
`--n=3 --live` agrees on the answer and trace in every case, so the backstop stop is a time race on a deterministic solve.

## Q1: entry 38:3 — how the walk leaves the L61 pocket
In A5 the L63 door (38:2, PGF, `3aaff030ee8b`) lands in L61's pocket.
- The next ask is the L61 exit `wasm-exit-61`, `reach-exit (0,160)->L60`. At 640, **38:3 refuses on the anytime deadline** (`7c141afaadb9`).
- The held retry **38:4 solves `661813735933`**: 2326 work units, 227 ticks, **0 hits**, ending in L60.
- **Passes:** `dashless` **refused** (1976 work units); `full` solved (350 units).
- **It is the dash.** The shipped plan makes **16 sword-dash presses** (the solver's own `slashDashed` test, `plan-keys.mjs`), at ticks 26, 32, 38, 62, 103, 109, 115, 133, 139, 145, 172, 192, 198, 212, 218 and 224.
  The key runs are `primary+<direction>` single-tick taps inside held-direction runs, for example `t170 [primary+right]`, `t190–198 [down+primary]…`, `t210–224 [left+primary]…` (`replay/plan-A5-38-4.txt`).
- The same answer comes back under base: the dash is the room's, not a switch's. The Progressive Sword is held from 0.1.

## Q2: entry 39 — the re-route
**Partly.** The walk now goes L71 → L72 and never asks for the L75 exit, so the old wall `10274690e672` has vanished.

| leg | request | outcome | hash | ticks | hits |
|---|---|---|---|---|---|
| L71 chest → L72 (continuation) | 39:0 / 39:1 `wasm-continue-exit-71` | REFUSED: 642 deadline, then 2372 ladder EXHAUSTED (`igneous:igneous@11,17` turns to lava at tick 1060) | `d98c95134ade` / `f858fcf14869` | — | — |
| L71 → L72 (fresh ask) | 39:2 `wasm-exit-71`, `reach-exit (304,96)->L72` | **SOLVED** | `37baaf7bcf9c` | 504 | 0 |
| L72 → L73 | 39:3 / 39:4 `wasm-exit-72`, `reach-exit (176,0)->L73` | **REFUSED**: 643 deadline, then 2530, `hazard:lavachain@224,160` (danger map) | `09b91cf503f5` / `ef8f6b452631` | — | — |
| L73 → L74 | — | never asked | | | |

In 3 runs (A2, A5 wasm; B1 JS) the L72 → L73 stop is the lava chain or the deadline. A4's stop is the deadline. No switch is asked on the L72 requests, and base gives the same two answers.

## Q3: step 195 — the solver's claim (standalone; forwarded verbatim)

**Framing.** This section is the SOLVER side only, per the planner's follow-ups 1 and 2. The game-side witness is slice `rules-l74-darkshield-witness`'s.

**(a) Does the walk reach that request?** **No.** In no run of this slice (A1–A5, A2+, M1, L1, B1, P1) does the walk reach L74.
- The furthest any run gets is L72 (`level_72__r0c11`), refused on the L72 → L73 exit. No `wasm-exit-73`, `-74` or `-75` request is in any capture.
- So there is **no walk request id, arrival position or held item set** for step 195 to quote, and no page refusal.

**(b) The solver's refusal.** Not produced on the walk. The text the END survey quoted is reproduced below by the planner itself, word for word, on L74's geometry.

**(c) A node replay of that request.** It cannot be done from this walk: there is no captured request.
**The missing evidence is exactly that request:** the END survey run 46804335823's step-195 solve request, or a walk that reaches L74. This box has no `gh`, so the survey's artifacts were not fetched.

**(d) Which tiles the planner treats as blocked between (4,6) and (1,8), and why.**
I ran the solver's own planner, read-only (`step195/l74probe.mjs` → `l74probe.txt`):
- `botDriverV2.planTilePath` on `levelWorld.buildLevelWorld(atlasLevelSource()(74))`;
- from (4,6) to (1,8) at the default 16 px lattice, `allowTeleporter` = `teleporter@16,144`;
- once on the static map and once with one tile write, `withTileWrites(world, {'3,7': 17})`, i.e. Lava at (3,7);
- each without and with the Dark Suit (`inventory.hasDarkSuit`).

```
static / no suit:     PATH [[4,6],[4,7],[3,7],[2,7],[1,7],[1,8]]
static / dark suit:   PATH [[4,6],[4,7],[3,7],[2,7],[1,7],[1,8]]
lava@(3,7) / no suit: REFUSED no walkable tile path in level 74 from tile (4,6) to (1,8). The two are in different connected components of the tiles the player box fits in — which at the v2 rung includes being separated by water, a pixelmask or a teleporter volume, none of which is a wall in the game.
lava@(3,7) / dark suit: PATH [[4,6],[4,7],[3,7],[2,7],[1,7],[1,8]]
static     (1,7)=open (2,7)=open (3,7)=open (4,7)=open
lava@(3,7) (1,7)=open (2,7)=open (3,7)=lethal-terrain:Lava (4,7)=open
```

The planner's L74 obstacle map, no suit (`step195/l74grid.txt`; `l` = lethal-terrain (Lava, type 17), `s` = solid (Dark Stone), `t` = teleporter, `.` = open):
```
 0 llllllllllllllllllll
 1 lllssll...llllllllll
 2 ll..s.......llllllll
 3 l......ll.....llllll
 4 l.....lllll...llllll
 5 lls..slllll....lllll
 6 llss.sllllll...lllll
 7 l....sllllllll.....l
 8 l.lsslllllllllllls.l
 9 ltlllllllllllllllltl
```
- The only way from (4,6) to (1,8) is **row 7, cols 4 → 1**: a corridor one tile high.
  - North of it: (2,6), (3,6) Dark Stone, and (0,6), (1,6) Lava.
  - South of it: (0,8), (2,8) Lava, and (3,8), (4,8) Dark Stone.
- `bulb@48,112` stands on **tile (3,7)**, inside that corridor.
- The solver models the Bulb's death as a terrain edit (`bulb.js`: the drop death writes Lava under its centre for the rest of the visit).
- `bulbPlacement.js` says that its veto places only the kills the strike policy decides, and that a Bulb killed by *"the dark suit's retaliation, the dark shield's bump, an arrow … dies where it stands"*.
  It also records the measured precedent: survey step 160, L74, *"the lava landed there 27 ticks later, and the way back to `teleporter@16,144` was gone"*.

**The solver's claim.** The "different connected components" separator is **exactly one tile, (3,7)**, made lethal terrain by the Bulb's death-lava. Nothing else separates (4,6) from (1,8):
- it is not a hazard volume, a pixelmask, water or a missing traversal primitive;
- writing Lava there alone reproduces the refusal word for word;
- the Dark Suit (`hasDarkSuit`, the lethal arm's exemption) alone removes it.

**Confirmed: the separator is the Bulb's kill-in-place death-lava.**
- The Bulb's "drop" death writes Lava under its centre (`bulb.js`).
- Its drop and die phases run no `Enemy.update`, so *"it does not drown on the lava it just wrote"*.
- A Bulb that dies where it stands on (3,7) cuts the only corridor.

**Follow-up 3 supersedes follow-up 2's framing.** The rules-arc knockback witness shows the exit leg is **GAME YES, 0 hits, without the Dark Suit**: a Shield ×1 side bump that shoves the Bulb into the (2,8) lava (it drowns and writes no lava), or a lure from the corridor's east edge.
**So a stop at 195 would be a SOLVER wall ("the bot fails where the game allows"), not a rules wall.** This walk does not reach it: it stops two rooms earlier, at L72 → L73.

**Which strategy families the solver has for the Bulb.** These come from source at `e73fc5cbaf`. Without the step-195 request **I cannot quote the per-family refusal text**: that needs the request, which no run of this slice produced.
- **AVOID / DODGE / bent-via / TIME** (the combat ladder, §11.8a) route or time around a danger. They do not change terrain, so none can open (3,7) once it is Lava.
  Against the live Bulb before it dies, they would have to pass a chaser inside a corridor one tile high.
- **BAIT, the LURE family.** It does exist: `dangerMap.bodyKillRegions` (`:1880–1894`) derives the bait stance so that *"the straight line from body to player crosses a lane"*. The lanes are armed arrow lanes, pits, and **water or lava, where `Enemy.update`'s terrain switch kills a body that walks in**.
  So the solver can in principle plan *a lure into lava*, which is follow-up 3's mechanism (1) by luring, not by shoving. Whether its stance search finds one for `bulb@48,112` from (4,6) is not measured.
  ⚠ BAIT moves a body *"along its own straight line"* (the ladder's own wording), and follow-up 3's lure (2) pulls the Bulb *into r2c2*, out of the corridor, not into a hazard. The source names no bait goal of "move the body off the path" without a kill region.
- **KILL** (the strike policy, `strikePolicy.createStrikePolicy`) with the **drop-kill veto** (`bulbPlacement.dropKillVetoFor`):
  - a press is **vetoed** whenever the Bulb's candidate drop tiles include a tile a still-owed goal needs;
  - the KILL rung's stance search keeps only stances *"where the body comes to the player somewhere its lava cuts nothing: the kill is lured off the path"*.
  So the solver's own kill strategy is **lure-then-kill elsewhere**. It never plans a kill on (3,7).
- **SHOVE-INTO-HAZARD by the shield's bump: not a planned strategy.** The bump is modelled (`solverBot.js:122` *"the classes a shield's bump moves"*, `shieldBumpTouches`, `pressEscapeExact.shieldBumpFiresAt`) as a contact effect and a hazard.
  `bulbPlacement.js` names it among the kills the solver **does not place**: *"What this does NOT place, named: a kill the policy does not decide — the dark suit's retaliation, the dark shield's bump, an arrow. A Bulb those kill dies where it stands."*
  I found no rung or family that chooses a bump direction to push a body into lava. Follow-up 3's mechanism (1), a side bump into (2,8), has no solver counterpart at this base.
- **The likely solver story at step 195** (inferred from the source and the probe, not measured on a request): the Darkshield pickup puts the dark shield's bump on the player. An unplaced bump kill of the Bulb on (3,7) then writes the lava, and every later plan from (4,6) meets the separated components. That matches survey step 160's measured precedent quoted in `bulbPlacement.js`.

The rules rows at the preset I read (`frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json`):
- `level_74__r8c18 → level_74__r2c2` = `And(Has Dark Suit, Or(Progressive Sword, Ghost Spear, Wand, Progressive Shield×2))`;
- **`level_74__r2c2 → level_74__r8c1` = `Or(Progressive Sword, Ghost Spear, Wand, Progressive Shield×2)`**: no Dark Suit term;
- `level_74__r8c1 → level_75__r0c4` = `True_`.

## Q4: how far, the comparison

| | rm-13 A (ALL+ at 5a5a2af4a3, 4) | rm-13 L (base, 1) | **A (ALL+, 4 + A5)** | **A2+ (ALL++, 1)** | **M (1)** | **L (base, 1)** | B1 (JS, ALL+) |
|---|---|---|---|---|---|---|---|
| checked | 38/48 ×4 | 36/48 | **38/48 ×2 (+A5), 18/48 ×2** | 31/48 | 18/48 | 31/48 | **38/48** (rm-13: 8/48) |
| stop entry | 39 ×4 | 37 | 39 (A2, A4, A5); 19 (A1, A3) | 32 | 19 | 32 | 39 |
| cause | L75 axe ladder `10274690e672` | WandShot | L72 → L73: lava chain `ef8f6b452631` (A2, A5) / deadline (A4); L40 chest backstop (A1, A3) | L40 totem deadline `4af59f364225` | L40 chest backstop | L40 totem deadline `4af59f364225` | L72 → L73 deadline |
| wall (row) | 3912–4231 s | 3662 s | 4126–4512 s (38/48); 1625–1656 s (18/48) | 3120 s | 1671 s | 3618 s | 3416 s |
| entry 18 | 0 h | 1 h | 0 h (A5 18:8, budget cut) | | | | |
| entry 19 | passed 4/4 (PKH) | passed | passed 3/5; backstop 2/5 | passed (`27951deda098`) | backstop | passed (`313c073d8b95`) | passed |
| entry 32 | passed | passed (32:12 `a404ddf42e41`) | passed 3/3 reached (A5: 32:11 `eb1337adcf98`, ALL+ only) | **refused** | — | **refused** (another arrival) | passed |
| entry 37 | solved (WBA) | refused | solved 3/3 (`948269aa1764`, 0 h) | — | — | — | passed |
| entry 38 | solved (PGF, KPS) | — | solved 3/3 (PGF `3aaff030ee8b`; L61 by dash `661813735933`; KPS `ae47d3cfa4d6`; all 0 h) | — | — | — | passed |
| entry 39 | refused: L75 axe | — | **re-routed to L72; refused at L72 → L73** | — | — | — | the same |
| page hits outside 5:7 (captured) | A1: 24:3 | 18:11 | **A5: 0** (196 answers replayed) | stop and witness requests 0 h | 0 h | 0 h | — |

**ALL+ is 2/4 at 38/48 (3/5 with A5)**, with 0 hits on every answer replayed at entries 19, 32, 37, 38 and 39. **The next wall is the L72 → L73 exit.**

- **ALL++ vs ALL+:** A2+ stopped at entry 32 on an arrival whose 32:12 is a deadline refusal under every env. **No entry is gained or lost that can be put on TB_WEAPON_ARMS or TENTACLE_HITLESS_GRID** from one sample.
- **M vs ALL+:** M1 stopped at the entry-19 backstop, as A1 and A3 did. One sample says nothing about the WBA group beyond that. On A5's requests, the group's work is PGF on 38:2 (base refuses) and WBA's 2 equips on 38:13 (KPS decides that one: base refuses it).

## Q5: HPR
**Not exercised on any walk.**
- No capture holds a retry that follows an OK answer: A1, A2+, M1, L1, P1 and A5 were all scanned.
- The budget-cut answers (HPR's precondition) are listed in the hits section, with their replayed hits.
- HPR is ON on the page's main thread under the run's URL (`expiryAction: retry`) and OFF without it.

## The next refusals (skip probe P1, ALL+, `--skip-refusals=10`)

| skip | entry | request | cause |
|---|---|---|---|
| 1 | 32 "Level 040 - Totem Part 64,144" | **32:12** `wasm-location-40` (retry; 32:11 `4af59f364225` at 642) | the anytime deadline at 2562, `4af59f364225` (as in L1 and A2+) |
| — | 34 "Level 043 - Wand" | none refused: 34:8 `wasm-location-43` SOLVED `e82712b554f8` (48) | **a STALL, not a refusal**: "the check of Level 043 - Wand did not land" for 300 s, which ends the probe |

So the skip probe names only **one refusal** past entry 18: the L40 totem. It then stops on a non-refusal stall at L43 (the Wand's check does not land), which the skip mechanism does not skip.
**The probe did not reach entries 35–48.** The walls past 39 come from A2, A4, A5 and B1: **L72 → L73** (`hazard:lavachain@224,160` / the deadline).

## Evidence (`seedling-whole-game-wasm-remeasure-14-evidence/`)
- **Per arm:** `<arm>.measure.log` and `<arm>.summary.txt` (the last 40 lines), and `seq.log`.
- **Setup diagnostics:** `setup/` (the smoke-base, chk-capON, chk-capOFF and diag2 tails, the stack, and the gzipped smoke log).
- **The patch:** `capture-under-solve-ahead.patch`.
- **Requests** (gzip, `requests/`): A5 entries 18, 19, 24 and 32, and A5 entries 37–39 (split under the 5 MB per-file limit); A1 19; M1 19; L1 19 and 32; A2+ 32; P1 32–34.
  The full captures are 50–130 MB each. **Dropped:** every other entry, the ahead rows outside those entries, and the whole smoke capture. The total is about 14 MB.
- **Replays:** `replay/` (replays, counts, full refusals, plan dumps) and `hits/` (every A5 solved answer replayed under ALL+).
- **Step 195:** `step195/` (`l74probe.mjs`/`.txt`, `l74grid.mjs`/`.txt`).
- **HPR check:** `hpr-page.cjs` / `hpr-page.txt`.
- **Scripts:**
  - re-measure-13's copies of `run-arm.sh` (work dir changed), `seq.sh` (this order and env sets), `replays.sh`, `replay-counts.mjs`, `entrywall.py`, `extract.sh`, `sumcap.py`, `hits.py`, `seam.mjs` and the rest. I took them from re-measure-13's branch rather than re-measure-9's, because they are the same tools with the WBA, SPGW and PGF counters added; `seq2.sh` is re-measure-9's.
  - New: `seq-extra.sh`, `replays14.sh`, `plan-keys.mjs`, `hits-all.sh`.

## The criterion today

**Summary for Robert:** at `e73fc5cbaf` (the axe-arc rule plus the WBA group), with every OFF switch ON (ALL+), the whole-game wasm walk reaches **38/48 in 2/4 runs (3/5 with an extra run)**.
- **The axe-arc re-route works on the walk:**
  - the L75 axe wall is gone;
  - entry 38 leaves L61 by the dash, hitless;
  - the walk crosses L71 → L72.
- It then stops at the **L72 → L73 exit** on `hazard:lavachain@224,160`, or on the deadline there. The JS runtime now reaches the same wall (38/48, up from 8/48).
- **The other ALL+ runs stop at 18/48 on a wall-clock race.** The L40 chest's retry is a deterministic, hitless 1968-unit solve that does not finish inside the page's 300 s backstop on this 4-core box. L1 got the same solve done on the page.
  That is a box/backstop issue, not a switch or a rule.
- **Base and ALL++ stop at 31/48 on an L40-totem arrival.** Its held retry refuses on the deadline under every env, while re-measure-13's arrival still solves.
- **Step 195 is not reached.** The solver's L74 separator is exactly the Bulb's kill-in-place death-lava tile (3,7).
  The game exits without the suit, so a stop there would be a solver wall. No solver family plans the shield-bump shove that the game witness uses.
- **HPR was never exercised.**
- **The capture knob on main recurses under solve-ahead**: it needs the instrument fix in `capture-under-solve-ahead.patch` before the next re-measure.
