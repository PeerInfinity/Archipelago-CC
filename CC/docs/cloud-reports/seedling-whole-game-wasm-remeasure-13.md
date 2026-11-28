# Cloud report: `seedling-whole-game-wasm-remeasure-13`

**The whole-game Seedling wasm walk, seed 1, on `hammer-harvest-entry38-step2` @`5a5a2af4a3`. It ran with every hammer switch ON (ALL+),
ALL+ minus `PRESS_GLIDE_FOLLOW` (N), and base defaults (L). MEASURE ONLY.**

Launcher: `seedling-hammer-phase-planning-18`. Rulings: Robert 2026-11-27, *"Re-measure-13 after entry 38"* and *"Hold until the wall harvests"*.
The harness pinned the branch **`claude/whole-game-remeasure-13-uan0z1`**, and every push went there. Nothing was fixed, and **no code commit
was made**: both MEASUREMENT-ONLY knobs are already in the base (below). Everything committed is evidence and this report. **Not for landing.**

⚠ **Labels.** Every number is labelled by its env, all at 5a5a2af4a3:
- "ALL+": Arms A and B, and the skip probe P;
- "N" = ALL+ minus PGF;
- "base defaults" (Arm L = the LHM flip).

The env sets:
- **ALL+** = `SEEDLING_PRESS_KILL_START_WAIT=1;SEEDLING_PRESS_KILL_REFUGE_BOMBS=1;SEEDLING_DASH_STAND_SIGHT=1;SEEDLING_OPP_AIM_CHASERS=1;SEEDLING_HIT_AVOID_STAND_BOMBS=1;SEEDLING_PRESS_KILL_STRIKE_BOMBS=1;SEEDLING_REFUSAL_STAND_BOMBS=1;SEEDLING_HIT_PLAN_RETRY=1;SEEDLING_KILLLOCK_PINNED_SPEAR=1;SEEDLING_PRESS_KILL_HOLD=1;SEEDLING_PRESS_KILL_HOLD_MODEL_UNDO=1;SEEDLING_WAND_SHOT_TRAP_BODIES=1;SEEDLING_WAND_SHOT_ENEMY_BODIES=1;SEEDLING_AXE_TIMING_SWORD_SWAP=1;SEEDLING_WALK_BLADE_ARM=1;SEEDLING_SPEAR_PRESS_GATE_WAIT=1;SEEDLING_PRESS_GLIDE_FOLLOW=1`.
  It is re-measure-12's ALL + `PRESS_KILL_STRIKE_BOMBS` + WBA + SPGW + PGF.
- **N** = ALL+ without `;SEEDLING_PRESS_GLIDE_FOLLOW=1`.

The walk is bimodal: every number is a sample ("k/N runs").

## Summary for Robert

- **Entry 38 now passes, in 6/6 ALL+ wasm runs (4/4 A, plus P1, plus N1 via a hit).** In every captured ALL+ run 38:2 (`wasm-exit-63`, L63 → L61) is
  **`3aaff030ee8b`, 694 ticks, 0 hits**: exactly the predicted answer, now on the walk.
  - **PGF alone over base solves it** (node).
  - SPGW is asked 8 times and waits 0; dropping it changes nothing.
  - The page's dashless candidate billed 2 hits, but the shipped plan is the full pass, at 0 hits; the replay confirms 694 t, 0 h.
- **ALL+ reaches 38/48 in 4/4 A runs** (plus P1: 38 real). It **reaches L71 and takes its chest**, and **KPS is exercised and does the work there**:
  - 38:13 (`wasm-location-71`, the held retry) solves as `733c3d7160f8`: 1081 ticks, 0 hits, a budget cut (2562/2560) played provisional.
  - `KILLLOCK_PINNED_SPEAR` asked 4 and killed `lavarunner@64,224` (5 presses), `lavarunner@64,192` and `lavarunner@48,200`.
  - **KPS alone over base solves it.** Without KPS it refuses `e410e113fd01`, the base answer (`the count is still waiting on [lavarunner@64,224] … PINNED`).
- **The next wall is entry 39, "Level 074 - Darkshield": the L75 → L74 exit**, in 6/6 wasm ALL+/N runs (A1–A4, N1, P1's skip 1). It is a named combat ladder
  EXHAUSTED on `hazard:spinningaxe@80,144`, the same answer `10274690e672` everywhere, and the same under base in replay.
  - No switch rescues it: AXE asked 0, RSB `noLobber 1`, KPS not asked. The live roster is two lavarunners, but the danger is the axe.
  - The full ladder is quoted below.
- **Page hits outside 5:7, in the captured ALL+ runs: A1 1 (24:3 tentacle, arrival-dependent, identical under base), P1 0.**
  - **The 37:9 L65 → L68 hit (`chaser:bob@208,80`) is gone.** The L65 exit is now `00ff039aabc7`, 593 t, 0 h, in every captured run.
  - Re-measure-12's own A1 37:9 request replays under ALL+, and under WBA alone, to that same `00ff039aabc7` at 0 h (WBA: 2 equips, wand → slot 0).
    Under re-measure-12's ALL it is still `b66bb6016c58`, 1 h.
- **WBA also takes over entry 37 from AXE.** L1's base stop request (37:8, the L63 → L65 exit) solves as `948269aa1764`, 497 t, 0 h, under **WBA alone**; it is the answer every A run ships at 37:7. Under ALL+:
  - AXE asked 0;
  - removing the wand keys or AXE gives the same answer;
  - removing WBA falls back to re-measure-12's AXE answer `6fc9184e21ed`.
- **N1 (no PGF): entry 38 refuses `ced4eb40568d` at 38:2, as expected** (route step 2: *"the spear's 32x5 rect facing W from there misses pushableblockspear@112,96"*).
  So **PGF's carriage is shown on the walk**. N1 did **not** stop there, though: the page's held retry 38:3 (budget 2560) **solved `e80ac309abe1` with 1 hit**
  (`t459 chaser:jellyfish@192,56`; the same answer under base). The page shipped it: HPR does not apply, because it was not a budget cut (689 < 2560).
  N1 then reaches 38/48, stopping at entry 39 like A. **PGF's value on the walk is the hit it avoids, not the entry it passes.**
- **Base (L1): 36/48, entry 37 WandShot (`9c5ba5c37277`)**, as re-measure-12. L1 drew the **bad L39 arrival**:
  18:11 `e92ccbb96f88`, budget cut (643/640), **1 hit, `t1522 spinner-hammer:spinner@112,88`**, shipped (base has no HPR).
  **No ALL+ run drew it**, so **HPR never fired on a walk**. HPR is shown ON on the page's main thread (`expiryAction: retry`), and under ALL+ the worker
  gives that request the same 1-hit budget-cut answer, which is exactly HPR's trigger.
- **JS (B1, ALL+): 8/48**, stopping at L22 → L25 on `CORRIDOR_LADDER_NEST 2` (`chaser:wallflyer@64,80`). That is re-measure-11's cause, not re-measure-12's L20 ShieldLock.
- **Skip probe P1:** 1 real refusal past 37, **entry 39 (the axe)**. Skips 2–10 are "no path from level_75__r0c4" artefacts.
  P1's row reads FAILED, but only as the skip probe's artefact: the record is STALE because the walk "completed".
- Heap: 656 MB flat in every wasm run. No OOM, no `RuntimeError`. The 300 s backstop ended no entry. **The container restarted once, mid-A2 (t=3330 s), and A2 was re-run in full.**

## Base, subject and box

| | |
|---|---|
| base | **`5a5a2af4a3`** = `origin/hammer-harvest-entry38-step2` (descends from re-measure-12's `d1725843a2`: + WBA, SPGW, PGF; 18 commits) |
| measured heads | smoke and A2's first (interrupted) attempt: `5a5a2af4`. Then `79f8a6fd` … `a2eecec3` (base + docs-only evidence commits, one per arm; `seq.log`). `git diff 5a5a2af4a3 HEAD -- frontend scripts test_json` is **empty**: no arm differs from the base in any code file |
| wasm submodule `frontend/modules/flashPanel/wasm` | **`9968c7dda4c08397e93b0900d73a9e8126cda8b6`** (re-measure-6..12's pin). `session_bootstrap.sh --all` → `[archcc-bootstrap] READY` |
| `vendor/seedling` | `ccdf189776471fa57be8c0568c6e881a2d5acc18` |
| box | Cloud container: 4 cores, 15 GB, headless Chromium, WebGPU via the batch's `webgpu: true`. Every wasm run reports `transport=wasm`. Dev server `scripts/serve-nocache.py 8000`. One `npm test` per arm, under the box lock (a fresh page per arm). Replays only after the last arm |
| row | `tutorial-walk-seedling-whole-game`, step `bot-plays`. Every arm's row reads `PASSED`, except P1's (the skip artefact). **PASSED is not victory** |

### Switch defaults at BASE (from source @5a5a2af4a3): all 17 OFF; LHM ON
- `solverBot.js` (`=== '1'`):
  - `:8331` `DASH_STAND_SIGHT`, `:16894` `OPP_AIM_CHASERS`, `:21298` `KILLLOCK_PINNED_SPEAR`;
  - `:22038` `PRESS_KILL_HOLD`, `:22150` `PRESS_KILL_HOLD_MODEL_UNDO`, `:22201` `PRESS_KILL_START_WAIT`, `:22242` `PRESS_KILL_REFUGE_BOMBS`, `:22268` `PRESS_KILL_STRIKE_BOMBS`;
  - `:28796` `AXE_TIMING_SWORD_SWAP`.
- `jsRuntimeSolver.js`: `:573` `HIT_AVOID_STAND_BOMBS`, `:624` `REFUSAL_STAND_BOMBS`.
- `hitPlanRetry.js:30–31`: `HIT_PLAN_RETRY` (`=== '1' || pageSolverEnvSwitchOn('SEEDLING_HIT_PLAN_RETRY')`).
- `contactFidelity.js`: `wandShotTrapBodies: false` / `wandShotEnemyBodies: false` (`:2621`/`:2663`), set at `:3127`/`:3130` (`=== '1'`).
- The new family files:
  - `walkBladeArm.js:36` `WALK_BLADE_ARM`;
  - `spearPressGateWait.js:33` `SPEAR_PRESS_GATE_WAIT`;
  - `pressGlideFollow.js:37` `PRESS_GLIDE_FOLLOW` (all `=== '1'`).
- **ON:** `solverBot.js:12219` `LATCHED_HOLD_MOVE` (`!== '0'`).
- `SOLVER_ENV_NAMES` (`solverEnvChannel.js`) gained `SEEDLING_PRESS_GLIDE_FOLLOW`, `SEEDLING_SPEAR_PRESS_GATE_WAIT` and `SEEDLING_WALK_BLADE_ARM` between d1725843a2 and the base.
  Every replay's `enabled` line confirms the env:
  - ALL+: `… KPS=true PKH_MU=true AXE=true WBA=true SPGW=true PGF=true WSTB=true WSEB=true`;
  - base: all 17 `false`, `LHM=true`.

## The capture and solver-env knobs (MEASUREMENT-ONLY)
- **Both knobs are already in the base**, as `58a65911` (capture) and `cd9c3719` (solver-env), which came in through the merged hammer branches (as in re-measure-12).
  `git patch-id --stable` gives `23401647d1d4` for both `0f6f207310` and `58a65911`, and `e49a598eaef5` for both `744e85dcd1` and `cd9c3719`.
  Both are ancestors of 5a5a2af4a3, and **the three files they touch** (`tutorialTests.js`, `walk-seedling-whole-game.mjs`, `app.spec.js`) **are unchanged** between
  d1725843a2 and the base. So no cherry-pick was made (it would conflict, as in re-measure-12), and there is **no code commit**.
- **OFF is byte-identical** (the same patch as re-measure-11/12's): with both env vars unset, nothing is bound and no URL param is added.
  L1 logs **0** `seedlingSolverEnv` URLs, and its **230/230** captured answers carry `solverEnv: null`.

## ⛔ Knob carriage
1. **Worker URL.** There is one distinct env URL per run: smoke, A1–A4, N1, P1, and B1's 21 JS workers. Under ALL+:
   `[MEASURE worker] http://localhost:8000/frontend/modules/seedlingDemo/jsRuntimeSolveWorker.js?seedlingSolverEnv=SEEDLING_AXE_TIMING_SWORD_SWAP%3D1%3BSEEDLING_DASH_STAND_SIGHT%3D1%3BSEEDLING_HIT_AVOID_STAND_BOMBS%3D1%3BSEEDLING_HIT_PLAN_RETRY%3D1%3BSEEDLING_KILLLOCK_PINNED_SPEAR%3D1%3BSEEDLING_OPP_AIM_CHASERS%3D1%3BSEEDLING_PRESS_GLIDE_FOLLOW%3D1%3BSEEDLING_PRESS_KILL_HOLD%3D1%3BSEEDLING_PRESS_KILL_HOLD_MODEL_UNDO%3D1%3BSEEDLING_PRESS_KILL_REFUGE_BOMBS%3D1%3BSEEDLING_PRESS_KILL_START_WAIT%3D1%3BSEEDLING_PRESS_KILL_STRIKE_BOMBS%3D1%3BSEEDLING_REFUSAL_STAND_BOMBS%3D1%3BSEEDLING_SPEAR_PRESS_GATE_WAIT%3D1%3BSEEDLING_WALK_BLADE_ARM%3D1%3BSEEDLING_WAND_SHOT_ENEMY_BODIES%3D1%3BSEEDLING_WAND_SHOT_TRAP_BODIES%3D1`
   That is **17 names, sorted** (checked by decoding). N1's URL has 16 names, sorted, with no `PRESS_GLIDE_FOLLOW`.
2. **The stamp on every answer.** Each capture holds exactly one distinct `solverEnv`:
   - A1: 246/246 and P1: 244/244, with the 17 names;
   - N1: 248/248, with the 16;
   - L1: 230/230 `null`;
   - the smoke: 24/24, with the 17.
3. **Counters on the page's requests, replayed under the same env** (each reproduces the page's answer and work; table below):
   - **PGF** on A1 38:2 (`asked 8, eligible 6`, 5 `followed` rows, e.g. `{t:353, step:1, next:2, leaned:29}`; 1 declined, "the lean dies on the fork") and `asked 2/6` elsewhere.
   - **SPGW** `asked 2..8, waited [] , refused 0` on every L63 press: carried, but it never had to wait.
   - **WBA** on L1 37:8 (2 equips, `from:"wand" → slot 0`, L63), on rm-12 A1 37:9 (L65), and on A1 38:13 (2 equips, `from:"spear"`, L71). A1 37:7 itself shows `equips 0`.
   - **KPS** on A1 38:13: 4 asks, 3 `killed`.
   - **PKH** on A1 19:2 (`refusedAt 653, wait 45 → solved`). PKRB `asked 170` and OAC `asked 124, withheld 0` there.
   - **RSB** `refusals 1, noLobber 1` on 38:12, 39:1, 39:2 and N1 38:2.
   - **HSB** `tried 1, replaced 0` on 5:7, 24:3, N1 38:3 and L1 18:11.
   - Not fired on any replayed request: **AXE** (`asked 0` everywhere: WBA now pre-empts its wall), **PKSB**, PKH_MU and PKSW.
4. **HPR on the page's MAIN thread** (`hpr-page.cjs` → `hpr-page.txt`; a fresh Chromium page that loads the modules with A1's own `?seedlingSolverEnv=`):
   ```
   HPR-PAGE A-env {"search":"?seedlingSolverEnv=SEEDLING_PRESS_KILL_START_WAIT%3D1%3BSEEDLING_PRESS_KILL_REFU","HPR":true,"switchOn":true,"asks":true,"expiryAction":"retry"}
   HPR-PAGE none {"search":"","HPR":false,"switchOn":false,"asks":false,"expiryAction":"provisional"}
   ```
   No ALL+ capture holds a budget-cut answer that bills a hit (scanned in all four captures), so HPR never fired on a walk.
   The only such answer is **L1 18:11** (base, no HPR), and it shipped.
5. **The JS frame (B1):** 22 worker URLs. 21 are `jsRuntimeSolveWorker.js?seedlingSolverEnv=…` with all 17 names, sorted; the other is `stateManagerWorker.js`.
   **Every worker switch reaches the JS frame**, and HPR reaches the main thread via the page URL.
6. There is no `SOLVER_ENV:` line in the walk's output (that line belongs to the divergence sweep). The URL and the stamp above are the walk's equivalent: both list every name, sorted.

## Knobs, arms and order

| knob | value | arms |
|---|---|---|
| `--budget-s` / `--stall-s` | `10800` / `300` | all (the smoke: `--budget-s=150`) |
| `--solver-env` | ALL+ | smoke, A1–A4, B1, P1 |
| `--solver-env` | N | N1 |
| (none) | base defaults | L1 |
| `--capture-requests` | `<jsonl>` | smoke, **A1**, **N1**, **L1**, **P1** |
| `--runtime=js` / `--skip-refusals=10` | | B1 / P1 |

**Order:**
- smoke (150 s, ON); **A2** (OFF), which was **cut off by a container restart** at t=3330 s, entry 32 (kept as `A2-interrupted.measure.log`);
- after the restart: **A2 re-run in full** (OFF), **A1** (ON), **N1** (ON), **L1** (ON), **A3** (OFF), **A4** (OFF), **B1**, **P1** (ON);
- then the replays (`replays.sh`), the ablations, and the HPR page check.

Runners: `run-arm.sh` and `seq.sh`; log `seq.log`.

## Per-arm table

| run | env | capture | checked / total (bot) | snapshot | stop: region / entry | `bot-plays` (row) | region changes / pushes | heap |
|---|---|---|---|---|---|---|---|---|
| **A2** | ALL+ | OFF | **38/48** | 67 | `level_75__r0c4`, **entry 39 "Level 074 - Darkshield"** (L75 axe) | 3944 s (3947.2) | 299 / 189 | 656 flat |
| **A1** | ALL+ | ON | **38/48** | 67 | entry 39, the same | 4049 s (4052.5) | 299 / 189 | 656 flat |
| **A3** | ALL+ | OFF | **38/48** | 67 | entry 39, the same | 3912 s (3914.9) | 299 / 189 | 656 flat |
| **A4** | ALL+ | OFF | **38/48** | 67 | entry 39, the same | 4231 s (4233.4) | 299 / 190 | 656 flat |
| **N1** | N | ON | **38/48** | 67 | entry 39, the same (entry 38 passed via 38:3, 1 hit) | 4054 s (4057.0) | 299 / 190 | 656 flat |
| **L1** | base | ON | **36/48** | 59 | `level_63__r6c9`, **entry 37 "Level 068 - Health"** (WandShot) | 3662 s (3664.2) | 269 / 176 | 656 flat |
| **B1** | ALL+, JS | — | **8/48** | 16 | `level_22__r8c0`, entry 9 "Level 025 - Chest" | 374 s (376.4) | 51 / 35 | (js) heap 273 MB |
| **P1** | ALL+, skip 10 | ON | 38/48 real (+10 skipped) | 67 | `level_75__r0c4`, the walk "completed" | 4446 s (4449.3, FAILED: stale-record artefact) | 299 / 189 | 656 flat |
| smoke | ALL+ | ON | 4/48 | | budget (150 s) | 180 s | | 656 |

### The stop lines
A1 (A2–A4 and N1 are identical apart from timings, `wasmPushes` and `jsHeapMB`):
```
[PROGRESS 1/1] tutorial-walk-seedling-whole-game PASSED 4052.5s
[MEASURE end] seedling-whole-game t=4049s step=bot-plays checked=67 botQueue=48 botCursor=38 botChecked=38 botHead="Level 074 - Darkshield" botRegion="level_75__r0c4" lastRegionEvent="level_75__r0c4" regionChanges=299 wasmPushes=189 transport=wasm wasmMemMB=656 jsHeapMB=215 status="error: level_75__r0c4: the bot cannot walk to exit \"level_75__r0c4 -> level_74__r2c2\" — the wasm playback failed: the solver declined level_75__r0c4 -> level_74__r2c2 in level 75 (pass dashless): solverBot(wasm-exit-75) reach-exit (64,0)->L74: the combat ladder is EXHAUSTED. …
```
**The ladder EXHAUSTED, in full** (A2's status, verbatim; 39:2 `10274690e672`, the held retry at 2560):
```
solverBot(wasm-exit-75) reach-exit (64,0)->L74: the combat ladder is EXHAUSTED. The corridor passes through danger at (104.3,160.6) — hazard:spinningaxe@80,144 (a SpinningAxe's 32 px blade on its update 124 of this visit (rate -6, 336°) — the exact `collideLine`/`collideRect` at THIS tick, not the disc) — and every rung of ⚖ §11.8a's order refused: — and the solver ran out of 640, then 2560 work units on its held retry on exit in level 75
  avoid: no admissible corridor with the danger map's 9 volume(s) forbidden — no walkable tile path in level 75 from tile (4,13) to (4,0). The two are in different connected components of the tiles the player box fits in — which at the v2 rung includes being separated by water,
  dodge: no stall of one revolution or less at the doorstep or 7 earlier walk-offset(s) (step 4) clears the corridor of hazard:spinningaxe@80,144 (…) (1711 preview(s)); and bent through via cells: no corridor bent through at most 2 via cell(s) of the 29 the walk can plan to probes clean: 60 candidate corridor(s) previewed with the bodies stepped against each, 2 prefix(es) dangerous before their last via, 60 preview(s) of the 60 bound spent and 355 leg(s) of the 500 planned, 193 candidate(s) left unasked.; and on the axe's clock at dash speed (AXETIMING, 0 preview(s)): this pass may not dash (`dashMode: none`), and the gap is a dash's
  time: the aim is 208 px away and `mover.MOVER_RANGE` measures this search reaching 48 px as an UPPER BOUND at dwell 4. TIME is the contested LAST-MILE tool (kickoff §3.1); it is not a room-crossing one, and the bound is named rather than widened.
  bait: NO LIVE BODY's removal admits a corridor — the danger on this corridor is [hazard:spinningaxe@80,144] and this room's live roster is [lavarunner@8,112, lavarunner@104,64]. A bait moves a body along its own straight line; a static census body, a hazard volume and an arrow lane do not have one, and a body whose removal changes no corridor is not what is in the way.
  kill: the danger on this corridor is not a body this run can watch die — a kill needs a target whose removal the model OBSERVES (…), and ⛔ a static "Enemy" body's own arrow death is REFUSED by name (§11.4): …
  narrow: the corridor walked with the pre-lapse strike admissions is dangerous too — hazard:spinningaxe@80,144 (…) at (104.3,160.6)
  forced-hit: no forced hit is proven from (72.0,216.0): the hitless input [· · ·] survives 3 tick(s) — no hit is forced inside the bound (the witness, 1 fork(s), before the tree) (37 fork step(s))
```
(the elisions `(…)` repeat the axe's description given in the first line; the unelided text is in `A2.measure.log`.)

L1:
```
[PROGRESS 1/1] tutorial-walk-seedling-whole-game PASSED 3664.2s
36/48, stop: entry 37 "Level 068 - Health" in level_63__r6c9, cause: refusal "error: level_63__r6c9: the bot cannot walk to exit \"level_63__r6c9 -> level_65__r0c8\" — the wasm playback failed: the solver declined level_63__r6c9 -> level_65__r0c8 in level 63 (refusal): levelRun: a WandShot in level 63 would collide with 5 Enemy-typed bod(ies) this run cannot place: grenade@128,128, darktrap@64,96, darktrap@80,64, darktrap@32,272, darktrap@128,272. …
```
B1:
```
[PROGRESS 1/1] tutorial-walk-seedling-whole-game PASSED 376.4s
8/48, stop: entry 9 "Level 025 - Chest" in level_22__r8c0, cause: refusal "error: level_22__r8c0: the bot cannot walk to exit \"level_22__r8c0 -> level_25__r2c7\" — the JS runtime's walk failed: the solver declined — solverBot(js-runtime-L22-exit) reach-exit (0,128)->L25 -> kill (bob@96,144) stance -> kill (bob@96,144) stance: CORRIDOR — the corridor meets chaser:wallflyer@64,80 (the wallflyer's contact: its `hitPlayer` gate fires against the player's start-of-tick box THIS tick (body at (79.0,88.0), forecast along the walk)) inside a climb already 2 deep (CORRIDOR_LADDER_NEST 2): a stance walk whose own corridor needs the ladder again is not converging — solving… (budget 640 work units)"
```
P1:
```
[PROGRESS 1/1] tutorial-walk-seedling-whole-game FAILED 4449.3s
67/48 (+10 skipped), stop: entry 49 "null" in level_75__r0c4, cause: none: the walk completed
    condition: seedling-whole-game — the record is STALE: step 7 (bot-plays) works now, and it every step works. Set firstFailingStep to null (or mark it ready).
```

## Per-entry wall
`work` is in units; `ticks` and `hits` are the page's own per-pass `modelHits` (dashless/full). R = the request indices that refused (+retry).
Wall = the time each entry was the head (`entrywall.py`, 15 s ticks).

**Wall, every wasm run (s):**
| run | 18 | 19 | 24 | 37 | 38 | 39 |
|---|---|---|---|---|---|---|
| A2 | 240 | 90 | 195 | 150 | 210 | stop (14) |
| A1 | 225 | 135 | 180 | 135 | 225 | stop (14) |
| A3 | 225 | 135 | 195 | 150 | 225 | stop (12) |
| A4 | 210 | 75 | 195 | 165 | 255 | stop (16) |
| N1 | 240 | 90 | 195 | 150 | 240 | stop (19) |
| L1 | 210 | 77 | 195 | stop (92) | — | — |
| P1 | 243 | 102 | 210 | 180 | 330 | skip (30) |

No entry was ENDED BY THE BACKSTOP in any run. Entries past 39 were reached by P1 only, as skips with no solve request.

**A1 (ALL+)**
| entry | request | outcome | work | ticks | hits | R |
|---|---|---|---|---|---|---|
| 18 L39 Totem 72,40 | 11 location-39 | SOLVED `a52db2c93b64` (budget-cut, provisional) | 642 | 3345 | dashless:0 | — |
| 19 L40 Chest | 2 location-40 (retry) | SOLVED `3c96d46580cc` (**PKH**) | 1736 | 1663 | full:0 | 1 |
| 24 L89 Feather | 16 location-89 | SOLVED `3292f58f68f9` (via 24:3 L57 exit `ea358a138d43`, **1 h**) | 110 | 188/163 | 0/0 | 7, 14 |
| 32 L40 Totem 64,144 | 10 continue-location-40 | SOLVED `5eb2a8d51155` | 507 | 794/822 | 0/0 | 6, 8 |
| 37 L68 Health | 9 location-68 | SOLVED `7aecb8d43c92` (via 37:7 **WBA** `948269aa1764`, 0 h; 37:8 L65 exit `00ff039aabc7`, 0 h) | 97 | 184/163 | 0/0 | 4, 6 |
| 38 L71 Chest | 13 location-71 (retry) | SOLVED `733c3d7160f8` (**KPS**; budget cut, provisional) via 38:2 **PGF** `3aaff030ee8b` (694 t, 0 h shipped) | 2562 | 1081 | dashless:0 | 3, 12 |
| 39 L74 Darkshield | 2 exit-75 (retry) | **REFUSED `10274690e672`** (the L75 axe ladder) | 2563 | — | — | 1, 2(retry) |

**N1 (N = ALL+ − PGF)**
| entry | request | outcome | work | ticks | hits | R |
|---|---|---|---|---|---|---|
| 18 | 11 location-39 | SOLVED `40278e3b90ad` | 641 | 3935 | dashless:0 | — |
| 19 | 2 location-40 (retry) | SOLVED `4c419e7d661c` | 1595 | 1118/1039 | 0/0 | 1 |
| 24 | 16 location-89 | SOLVED `3292f58f68f9` (24:3 `9a2dd6e53352`, 0 h) | 110 | 188/163 | 0/0 | 7, 14 |
| 32 | 12 location-40 (retry) | SOLVED `a404ddf42e41` | 1866 | 1889/1889 | 0/0 | 6, 8, 10, 11 |
| 37 | 9 location-68 | SOLVED `7aecb8d43c92` (37:7 `948269aa1764`, 37:8 `00ff039aabc7`, 0 h) | 97 | 184/163 | 0/0 | 4, 6 |
| 38 | 14 location-71 (retry) | SOLVED `733c3d7160f8` via **38:2 REFUSED `ced4eb40568d`** and then **38:3 (retry) `e80ac309abe1`, 1 h** | 2562 | 1081 | dashless:0 | 2, 4, 13 |
| 39 | 2 exit-75 (retry) | **REFUSED `10274690e672`** | 2563 | — | — | 1, 2(retry) |

**L1 (base):**
| entry | request | outcome | work | ticks | hits | R |
|---|---|---|---|---|---|---|
| 18 | 11 location-39 | SOLVED `e92ccbb96f88` (**budget cut, 1 h**, shipped) | 643 | 2864 | **dashless:1** | — |
| 19 | 2 location-40 (retry) | SOLVED `3ff0a60bc964` | 1459 | 1270/1222 | 0/0 | 1 |
| 24 | 16 location-89 | SOLVED `3292f58f68f9` (24:3 `9a2dd6e53352`, 0 h) | 110 | 188/163 | 0/0 | 7, 14 |
| 32 | 12 location-40 (retry) | SOLVED `a404ddf42e41` (LHM) | 1866 | 1889/1889 | 0/0 | 6, 8, 10, 11 |
| 37 | 8 exit-63 (retry) | **REFUSED `9c5ba5c37277`** (WandShot) | 2062 | — | — | 3, 5, 7, 8(retry) |

**P1 (ALL+, skip 10):**
- 18: 18:8 `2e1603a6ae22` (641, 3818 t, 0 h).
- 19: `8e2c3dcc23fd` (1631, 0 h; the other arrival).
- 24: `3292f58f68f9` (24:4 L57 exit `9a2dd6e53352`, 0 h).
- 32: `36dc93c0eff8` (424, 0 h).
- 37: `7aecb8d43c92`.
- **38**: 38:2 `3aaff030ee8b` (0 h shipped); 38:13 `733c3d7160f8`.
- **39: REFUSED `10274690e672`** → skip 1.

**A2–A4** (uncaptured) pass 18–38 and stop at 39 with the same stop text.

**Which switch fired at each entry** (replay counters and ablations; "alone" = that one switch over base, in node):
- **18:x:** no counter fired on A1 18:11. HPR never retried: no ALL+ run drew the bad arrival (A1 seam 30055, N1 30068; L1 drew it at 30173).
- **19:x:** **PKH** (A1 19:2: `{"t":0,"stand":636,"refusedAt":653,"tries":[{"wait":45,"verdict":"solved"}]}`; without PKH it refuses `9d91691740df`, the base answer).
  PKRB asked 170 and OAC asked 124 there. P1 drew the arrival that needs no switch.
- **37:x:** **WBA** (L63 → L65: 2 equips, `from:"wand" → slot 0`). It is `948269aa1764` under WBA alone, under ALL+, and under ALL+ minus the wand keys or minus AXE;
  ALL+ minus WBA gives `6fc9184e21ed` (re-measure-12's AXE answer). AXE asked 0. On 37:8 (L65 → L68), WBA's effect shows through the arrival:
  this walk's request needs no equip and is hitless under base too, while re-measure-12's 37:9 request needs WBA (above).
- **38:x:** **PGF** on 38:2 (alone over base: `3aaff030ee8b`); SPGW asked 8, waited 0 (ALL+ minus SPGW: the same answer).
  **KPS** on 38:13 (alone: `733c3d7160f8`; without it, `e410e113fd01`). WBA fired 2 equips on 38:13 but is not needed (ALL+ minus WBA: the same answer). RSB `noLobber 1` on 38:12.
- **39:x:** RSB `refusals 1, noLobber 1`; AXE asked 0; KPS asked 0; PGF/SPGW not asked. None helps; base gives the same two answers.
- **L71 entries:** 38:12 (budget-cut refusal `4e1b1b95b577`) and 38:13 (KPS, WBA), above. The L71 → L75 leg is 39:0 `ca8e3b516a83` (130, solved).

### Every answer with a page hit (`hits.py` over every solved answer; all carry `modelHits`)
| run | answer | goal | hash | hits (replayed under the run env) | under base |
|---|---|---|---|---|---|
| A1 | 5:7 | continue-exit-16 | `4ef7e74de551` | 1 `t273 chaser:bob@96,32` | the same |
| A1 | **24:3** | exit-57 | `ea358a138d43` | 1 `t863 tentacle:tentacle#41` | **the same** (arrival-dependent: N1, L1, P1 drew `9a2dd6e53352`, 0 h) |
| A1 | 26:7 | exit-39 (retry) | `5bb7994e268e` | **0** (only the full pass's stamp billed 1; the shipped plan is hitless) | the same, 0 |
| A1 | 38:2 | exit-63 | `3aaff030ee8b` | **0** (only the dashless candidate's stamp billed 2; the shipped full plan: 694 t, 0 h) | refuses `ced4eb40568d` |
| N1 | 5:7 | | `4ef7e74de551` | 1 | the same |
| N1 | **38:3** | exit-63 (retry) | `e80ac309abe1` | 1 `t459 chaser:jellyfish@192,56` (651 t) | **the same** |
| L1 | 5:7 | | `4ef7e74de551` | 1 | — |
| L1 | **18:11** | location-39 | `e92ccbb96f88` | 1 `t1522 spinner-hammer:spinner@112,88` (2864 t, budget cut) | under ALL+: the same (the worker; HPR acts on the page) |
| P1 | 5:7 | | `4ef7e74de551` | 1 | the same |
| P1 | 38:2 | exit-63 | `3aaff030ee8b` | 0 (the dashless stamp only) | |

**Shipped hits per run, outside 5:7:**
- A1: 1 (24:3);
- P1: 0;
- N1: 1 (38:3);
- L1: 1 (18:11);
- A2–A4: capture OFF, not on file.

**Hits an A run takes that L does not:** 24:3 in A1, which is arrival-dependent and identical under base, not a switch effect.
L1's 18:11 hit is one no A run took (none drew it). **The 37:9 `chaser:bob@208,80` hit is gone in every captured run.**

## Replay proof (`replay-seedling-solve-request.mjs --n=3 --live`, plus `replay-counts.mjs`)
Every replay file reads `REPLAY: leg <e> request <i> (budget …): 1 distinct answer(s) over 3, 1 distinct trace(s)`. A = ALL+, N = N, base = no SEEDLING env.

| request | run env → answer (work, ticks, hits) | base → answer | live (page) |
|---|---|---|---|
| A1 39:2 (stop) | `10274690e672` refusal (2563) | `10274690e672` | `10274690e672` |
| A1 39:1 | `82c6259304c4` refusal (644, budget cut) | the same | the same |
| N1 38:2 (N) | `ced4eb40568d` refusal (642) | `ced4eb40568d` | `ced4eb40568d` |
| N1 38:2 **under ALL+** | **`3aaff030ee8b` (581, 694 t, 0 h)** | | |
| N1 38:3 (hit) | `e80ac309abe1` (689, 651 t, **1 h** jellyfish@192,56) | the same | `e80ac309abe1` |
| L1 37:8 (stop) **under ALL+** | **`948269aa1764` (2337, 497 t, 0 h)** | `9c5ba5c37277` refusal (2062) | `9c5ba5c37277` |
| L1 18:11 (hit) under ALL+ | `e92ccbb96f88` (643, 2864 t, **1 h** spinner@112,88) | the same | `e92ccbb96f88` |
| A1 38:2 | `3aaff030ee8b` (581, 694 t, 0 h) | `ced4eb40568d` refusal (642) | `3aaff030ee8b` |
| A1 38:12 | `4e1b1b95b577` refusal (643) | the same | the same |
| A1 38:13 | **`733c3d7160f8` (2562, 1081 t, 0 h; KPS)** | **`e410e113fd01` refusal (1876)** | `733c3d7160f8` |
| A1 37:7 | `948269aa1764` (2337, 497 t, 0 h) | **the same** (this request's prefix already holds the blade) | the same |
| A1 37:8 | `00ff039aabc7` (200, 593 t, 0 h) | the same | the same |
| A1 19:1 | `7635932e5e2c` refusal (642) | the same | the same |
| A1 19:2 | **`3c96d46580cc` (1736, 1663 t, 0 h; PKH)** | **`9d91691740df` refusal (926)** | `3c96d46580cc` |
| A1 18:11 | `a52db2c93b64` (642, 3345 t, 0 h) | the same | the same |
| A1 24:3 (hit) | `ea358a138d43` (282, 1530 t, **1 h** tentacle#41) | the same | the same |
| A1 26:7 | `5bb7994e268e` (1468, 2567 t, 0 h) | the same | the same |
| A1 5:7 (hit) | `4ef7e74de551` (170, 161 t, 1 h bob@96,32) | the same | the same |

⚠ A1 37:7 under base solves too (and WBA equips 0 on it), unlike L1 37:8. They are different requests from different walks. My reading, not measured: the ALL+ walk's prefix already has the blade selected (WBA fired earlier on that walk), so no WandShot is attempted. On the walk, then, WBA's entry-37 effect is upstream of 37:7; L1 37:8 is the request that isolates it.

**Ablations and cross-replays** (`replay-counts.mjs` only, one run each; outputs `replay/ablate-*`, `replay/only-*`, `replay/rm12-*`):
| request | env | answer |
|---|---|---|
| L1 37:8 | ALL+ − WBA | `6fc9184e21ed` (2309, 617 t, 0 h): re-measure-12's AXE answer |
| L1 37:8 | ALL+ − wand keys / ALL+ − AXE | `948269aa1764` |
| L1 37:8 | **WBA alone** | `948269aa1764` (497 t, 0 h; 2 equips) |
| A1 38:2 | ALL+ − SPGW | `3aaff030ee8b` |
| A1 38:2 | **PGF alone** | `3aaff030ee8b` (694 t, 0 h) |
| A1 38:13 | ALL+ − KPS | `e410e113fd01` refusal |
| A1 38:13 | ALL+ − WBA | `733c3d7160f8` |
| A1 38:13 | **KPS alone** | `733c3d7160f8` (1081 t, 0 h) |
| A1 19:2 | ALL+ − PKH | `9d91691740df` refusal |
| **rm-12 A1 37:9** (the bob@208,80 request) | ALL+ / **WBA alone** | **`00ff039aabc7` (200, 593 t, 0 h)**; WBA 2 equips `wand → 0` at L65 |
| rm-12 A1 37:9 | rm-12's ALL | `b66bb6016c58` (346, 695 t, **1 h** `t665 chaser:bob@208,80`) |
| rm-12 A1 37:8 / 38:2 | ALL+ | `948269aa1764` / `3aaff030ee8b` |

⚠ HPR lives on the page: a node replay shows the worker's answer, not HPR's retry. That matters for **L1 18:11**: under ALL+ the worker gives the same 1-hit budget cut, and the page's `expiryAction` would answer `retry` for it (the HPR page check). No ALL+ walk drew it.

## The L40 entry-32 table (32:10 / 32:12)
| run | 32:10 (continue-location-40) seam → answer | 32:11 / 32:12 |
|---|---|---|
| A1 (ALL+) | 81930 → **SOLVED `5eb2a8d51155`** (507, 0 h) | — |
| P1 (ALL+) | 81742 → **SOLVED `36dc93c0eff8`** (424, 0 h) | — |
| N1 (N) | 81761 → refused `af052eb33878` | 32:11 refused `4af59f364225`; **32:12 SOLVED `a404ddf42e41`** (1866, 0 h) |
| L1 (base) | 79013 → refused `ad8fd51dab94` | 32:11 refused `4af59f364225`; **32:12 SOLVED `a404ddf42e41`** (1866, 0 h, LHM; = re-measure-11/12 L1) |

## Then / now
| | rm-12 A (ALL, 4) | rm-12 L (base, 1) | **A (ALL+, 4)** | **N (1)** | **L (base, 1)** |
|---|---|---|---|---|---|
| checked | 37/48 ×4 | 36/48 | **38/48 ×4** | 38/48 | 36/48 |
| stop entry | 38 ×4 | 37 | **39 ×4** | 39 | 37 |
| cause | L63 shove `b111a61f68bb` | WandShot | **L75 → L74 axe ladder EXHAUSTED `10274690e672`** | the same | WandShot `9c5ba5c37277` |
| wall (row) | 3890–4092 s | 3883 s | 3912–4231 s | 4054 s | 3662 s |
| entry 18 | 0 h | 0 h | 0 h (A1) | 0 h | **1 h (18:11, budget cut, shipped)** |
| entry 19 | passed; PKH (A1) | passed | passed 4/4; PKH (A1) | passed | passed |
| entry 37 | solved (AXE + wand keys) | refused | **solved 4/4 (WBA; AXE not asked)** | solved (WBA) | refused |
| 37:9 / L65 → L68 | **1 h bob@208,80** | — | **0 h (`00ff039aabc7`)** | 0 h | — |
| entry 38 | refused (shove) | — | **solved 4/4: 38:2 PGF `3aaff030ee8b` 0 h; L71 chest via KPS** | 38:2 refused `ced4eb40568d` → 38:3 **1 h** → passed | — |
| entry 39 | (skip) the same shove | — | **refused: L75 axe** | refused: the same | — |
| hits outside 5:7 (captured) | A1: 24:3, 37:9; P1: 37:9 | 0 | A1: 24:3; P1: 0 | 38:3 | 18:11 |
| JS | 8/48 (L20 ShieldLock) | | **8/48 (L22 `CORRIDOR_LADDER_NEST 2`)** | | |

## The next refusals (skip probe P1, ALL+, `--skip-refusals=10`)
| skip | entry | request | cause |
|---|---|---|---|
| 1 | 39 "Level 074 - Darkshield" | **39:2** `wasm-exit-75` (retry; 39:1 was a budget cut, `82c6259304c4`) | the L75 axe ladder EXHAUSTED, `10274690e672` |
| 2–10 | 40 Darksuit, 41 L63 Chest, 42 L80 Chest, 43 King of Fire, 44 L98 Chest, 45 Ghostsword, 46 Firewand, 47 Owl, 48 The Seed | none (no solve request) | `no path from level_75__r0c4 to …, nor from the restart target Menu`: artefacts of being stranded in L75 |

So the skip probe names **one real wall past 38: the L75 → L74 exit's SpinningAxe** (`hazard:spinningaxe@80,144`). It shadows everything after it.

## Evidence (`seedling-whole-game-wasm-remeasure-13-evidence/`, 12 MB)
- Per arm: `<arm>.measure.log` and `<arm>.summary.txt` (the last 40 lines), plus `A2-interrupted.*`. For the captured arms: `<arm>.page-hits.txt` and `<arm>.capture-summary.txt`
  (every request; env stamps elided to `…`, after the stamps were verified).
- Requests (gzip): A1 entries 19, 37, 38, 39; N1 32, 38, 39; L1 18, 32, 37; P1 39. The full captures are 120–130 MB each.
  **Dropped:** every other entry, and the whole smoke capture.
  ⚠ An earlier commit (`19d3e8b1`) pushed a 7.2 MB A1 gzip (entries 5–39), over the 5 MB per-file limit. It was replaced in the next commit, so it is not in the tree,
  but it remains in branch history. I did not rewrite history (force-push needs your say-so).
- `replay/` (87 files: replays, counts, ablations, rm-12 cross-replays) and `replay-table.txt`; `hpr-page.cjs` / `hpr-page.txt`.
- Scripts: `run-arm.sh`, `seq.sh`, `replays.sh`, `replay-counts.mjs` (+ WBA, SPGW, PGF counters), plus re-measure-12's `entrytable.py`, `entrywall.py`, `hits.py`, `sumcap.py`,
  `statuses.py`, `seam.mjs`, `keep.py`, `replay-table.py`, `extract.sh`.

## The criterion today

**Summary for Robert:** at 5a5a2af4a3 with everything ON (ALL+), the whole-game wasm walk reaches **38/48 in 4/4 runs**, one entry further than re-measure-12.
Four slices landed their walls on the walk:
- **PGF** passes entry 38's L63 → L61 shove with exactly the predicted answer (`3aaff030ee8b`, 694 t, 0 h);
- **KPS** kills the L71 lavarunners and takes the L71 chest (survey step 189's lock), its first exercise on a walk;
- **WBA** takes entry 37 from AXE (`948269aa1764`, 0 h) and **removes the L65 → L68 `chaser:bob@208,80` hit**;
- **PKH** still solves the L40 corner.

Without PGF (N1), entry 38's first ask refuses as predicted (`ced4eb40568d`). The page's held retry then ships a **1-hit** plan (`jellyfish@192,56`), so PGF's walk-level value is that hit.
**HPR is ON on the page's main thread but was not exercised on a walk.** Only the base run drew the bad L39 arrival (18:11, 1 hit, shipped), and that is the case HPR exists for.
**The next wall is entry 39: the L75 → L74 exit, a combat ladder EXHAUSTED on `hazard:spinningaxe@80,144`** (`10274690e672`). It is the same in 6/6 runs and under base,
no switch is asked for it, and it shadows entries 40–48. The page hits outside 5:7 in captured ALL+ runs are A1's arrival-dependent 24:3 tentacle hit and nothing else.
Base stays at 36/48 (WandShot), and JS at 8/48 (now `CORRIDOR_LADDER_NEST 2` in L22).
