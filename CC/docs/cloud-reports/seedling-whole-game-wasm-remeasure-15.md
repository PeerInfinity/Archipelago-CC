# Cloud report: `seedling-whole-game-wasm-remeasure-15`

**The whole-game Seedling wasm walk, seed 1, with the five new hammer switches (and fidelity's `PARTIAL_DODGE_REPROBE`). Base: `hammer-stack-off4`
@`2506a1fd9b` (main `176ef1c2ae` + the five OFF slices). Arms: A (ALL+ ; NEW) ×3, P (ALL+, the control), L (base defaults), and the skip probe. MEASURE ONLY.**

Launcher: `seedling-hammer-phase-planning-22`. Ruling: Robert 2026-12-05, *"Re-measure-15 walk (Recommended)"*. The harness pinned the branch
**`claude/seedling-whole-game-wasm-remeasure-ucz2lr`**, and every push went there. **No code commit was made**; every commit on top of the base is
evidence under `CC/docs/cloud-reports/` (`git diff --stat 2506a1fd9b HEAD -- frontend scripts test_json` is empty). No instrument patch was needed. **Not for landing.**

⚠ The walk is bimodal: every number is a sample ("k/N runs"). Labels: **A** = ALL+ ; NEW (21 names), **P** = ALL+ (15), **L/base** = no `SEEDLING_*`.

## Summary for Robert

- **A crosses L72 → L73 → L74 → L75 in 2 of its 4 runs (A1 and the skip probe S1; 1 of the 3 plain A runs): 39/48.** It is the first walk past L72.
  - **L72 → L73** (39:4) solves hitless, 803 / 802 ticks, by `PHASE_PARTIAL_PREFIX` (+ `PARTIAL_DODGE_REPROBE`). The same request under P or base refuses `ef8f6b452631` (the lava chain).
  - **L73 → L74** and the **L74 Darkshield** solve hitless without any new switch.
  - **L74 → L75** (40:0, through `teleporter@16,144`) solves hitless, 153 ticks, by **`BULB_SHOVE`**: `bulb@48,112` *"drowned, nothing written"*. Under P and base the same request refuses `4ebe05e5bfa7`.
- **The next wall is the L75 → L71 exit** (entry 40 "Level 079 - Darksuit", `level_75__r13c3 -> level_71__r0c6`, rule `True_`), 2/2 of the runs that reach L75.
  - On the page it is the anytime deadline (640, then 2560): `c2ef30e8a5e6`.
  - **It is not a budget wall.** At 10240 and at 40960 work units the same request ends at 5572 units in a **combat ladder EXHAUSTED on `hazard:spinningaxe@80,144`**.
  - From there the walk is stranded: the skip probe's next 8 heads are all *"no path from level_75__r13c3 … nor from the restart target Menu"*.
- **The other 2 A runs (A2, A3) and P1 stop at L72 → L73 (38/48)**: A2 and P1 on the deadline, A3 on a ladder EXHAUSTED on `chaser:lavarunner@216,240`.
  - P1's own 39:4 request refuses `09b91cf503f5` **under A as well** (and under base), so passing L72 depends on the arrival, not only on the switches.
  - A2 and A3 had capture OFF, so their requests cannot be replayed.
- **L (base): 31/48**, stop at the L40 totem (32:12 `4af59f364225`, deadline), as in re-measure-14. That same request **solves under A** (`c24241860cb7`, 2153 ticks, 0 hits) by `APITEM_START_WAIT` (`wait 25`): the l40-totem slice's answer, byte for byte.
- **L40 chest:** no backstop in any of the 6 runs.
  - This walk's chest arrivals never asked the hammer rung (HRSS `asks 0`), and the page solved them in **35–62 s per pass** under every env.
  - On re-measure-14's slow arrival (`313c073d8b95`), node solo: **519 s under P vs 119 s under A** (HRSS: 30 asks, 21,010 tails, 20,754 `known`), with the same answer.
  - So the ≈70 s page estimate stands as a node ratio (4.4×). It was not measured on the page, because no run drew that arrival.
- **No model-limit refusal and no `threw`** in any capture. **HPR is ON** on the page's main thread and was **never exercised** (no retry follows an OK answer).
- **Shipped hits:** 5:7 (1 hit, every arm, as before) and S1 26:8 (1 hit, `t839 chaser:bob@736,752`). Every other solved answer stamps 0.

## Base, subject and box

| | |
|---|---|
| base | **`2506a1fd9bc08b521612a2156d63509bcc1eae0f`** = `origin/hammer-stack-off4` = main `176ef1c2ae` + five OFF slices |
| measured heads | `2506a1fd9b`, then evidence-only commits (`seq.log`'s `head`: `2506a1fd9b` for smoke and A1, `afd6f6119e` for P1 and A2, `d953e1dd94` for L1, A3 and S1). None touches `frontend`, `scripts` or `test_json` |
| wasm submodule `frontend/modules/flashPanel/wasm` | **`51e1e57a0e343b0b38d5a198b97df2a7175df3bf`** (the same as re-measure-14). `session_bootstrap.sh --all` → `[archcc-bootstrap] READY` |
| `vendor/seedling` | `169247c4c4ca0d1958b95c6ebe2d5f43f7ca9692` |
| box | Cloud container: 4 cores, 15 GB, headless Chromium. WebGPU comes from the batch's `webgpu: true`; the page logs `WebGPU device lost (reason 1) … the movie keeps running` at boot, as before. Every run reports `transport=wasm`. Dev server `scripts/serve-nocache.py 8000`. One `npm test` per arm, a fresh page per arm. No replay ran while an arm ran |
| row | `tutorial-walk-seedling-whole-game`, step `bot-plays`. Every arm's row reads `PASSED` except S1's (below). **PASSED is not victory** |

The container did not restart.

### Switch defaults at BASE (from source @2506a1fd9b): all 21 names are OFF (`=== '1'`)
- **ALL+ (15)**:
  - `solverBot.js`: `:8493` DASH_STAND_SIGHT, `:17082` OPP_AIM_CHASERS, `:21494` KILLLOCK_PINNED_SPEAR, `:22399` PRESS_KILL_START_WAIT, `:22440` PRESS_KILL_REFUGE_BOMBS, `:22466` PRESS_KILL_STRIKE_BOMBS, `:29029` AXE_TIMING_SWORD_SWAP;
  - `jsRuntimeSolver.js`: `:578` HIT_AVOID_STAND_BOMBS, `:629` REFUSAL_STAND_BOMBS;
  - `hitPlanRetry.js:30` HIT_PLAN_RETRY (with `|| pageSolverEnvSwitchOn('SEEDLING_HIT_PLAN_RETRY')` at `:31`);
  - `contactFidelity.js:3127/:3130` WAND_SHOT_TRAP_BODIES / WAND_SHOT_ENEMY_BODIES;
  - `walkBladeArm.js:36`, `spearPressGateWait.js:33`, `pressGlideFollow.js:37`.
- **NEW (6)**:
  - `phasePartialPrefix.js:31` PHASE_PARTIAL_PREFIX;
  - `contactFidelity.js:2772` PARTIAL_DODGE_REPROBE;
  - `bulbShove.js:31` BULB_SHOVE;
  - `hammerRungStallShare.js:52` HAMMER_RUNG_STALL_SHARE;
  - `solverBot.js:3237` APITEM_START_WAIT and `:539` MODEL_LIMIT_REFUSAL.
- ON at base and not in any set: `solverBot.js:22235` PRESS_KILL_HOLD, `:22348` PRESS_KILL_HOLD_MODEL_UNDO (`!== '0'`), and LATCHED_HOLD_MOVE.
- All 21 names are in `SOLVER_ENV_NAMES` (`solverEnvChannel.js`). **No name was dropped.**

The env sets as run (`seq.sh`; `;`-separated):
- **A** = the brief's ALL+ `;SEEDLING_PHASE_PARTIAL_PREFIX=1;SEEDLING_PARTIAL_DODGE_REPROBE=1;SEEDLING_BULB_SHOVE=1;SEEDLING_HAMMER_RUNG_STALL_SHARE=1;SEEDLING_APITEM_START_WAIT=1;SEEDLING_MODEL_LIMIT_REFUSAL=1`
- **P** = ALL+ exactly as the brief's.

## The knobs (on main; no patch)
- `scripts/procgen/walk-seedling-whole-game.mjs:75`: `case '--capture-requests': … o.captureRequests = v; break;`. Lines `:76–80` hold `--solver-env`, which is split on `,` and joined with `;`; a `;`-joined value passes as one part.
- `test_json/e2e/app.spec.js:93–95`: `if (process.env.TEST_MEASURE_SOLVER_ENV) { APP_URL += '&seedlingSolverEnv=' + encodeURIComponent(process.env.TEST_MEASURE_SOLVER_ENV); }`
- **The capture recursion is fixed** (`solveAheadCore.js:405–408`, the Proxy's `set` trap: `if (prop === 'start') { startOverride = value ?? null; return true; }`). The 150 s smoke with capture ON reached 3/48 and captured 21 requests (re-measure-14 died there 3/3).
  - **No ahead rows** (`id ≥ 1000`) are filed now; the capture wraps the Proxy's own `start`, so adopted answers appear as live rows.
  - **No row is unsettled** in any capture (0 cancelled).
- The page stamps `modelHits` on `result.passes[]` again, so the hit table below is **the page's own stamp** (`hits.py`), checked by node replays.

## ⛔ Knob carriage
1. **Worker URLs** (`worker-urls.txt`). Each env arm logs **exactly one** distinct `jsRuntimeSolveWorker.js?seedlingSolverEnv=…` URL (3 occurrences). Decoded, the names are sorted:

   | arm | names in the URL |
   |---|---|
   | A1, A2, A3, S1 | 21, sorted |
   | P1 | 15, sorted |
   | L1 | no URL |

   A1's URL begins `…/jsRuntimeSolveWorker.js?seedlingSolverEnv=SEEDLING_APITEM_START_WAIT%3D1%3BSEEDLING_AXE_TIMING_SWORD_SWAP%3D1%3BSEEDLING_BULB_SHOVE%3D1%3BSEEDLING_DASH_STAND_SIGHT%3D1%3BSEEDLING_HAMMER_RUNG_STALL_SHARE%3D1%3B…`.
2. **The stamp on every settled answer.** Each capture holds exactly one distinct `solverEnv`:

   | capture | settled answers | stamp |
   |---|---|---|
   | A1 | 254/254 | the 21 names (`SEEDLING_APITEM_START_WAIT=1;…;SEEDLING_WAND_SHOT_TRAP_BODIES=1`, sorted) |
   | S1 | 249/249 | the 21 names |
   | P1 | 249/249 | the 15 names |
   | L1 | 198/198 | `null` |
   | smoke | 20/20 | the 21 names |
3. **The new names' counters fire on replays under the same env** (`replay/counts-*.txt`), and are 0 under base:
   - **PPP** on A1 39:4 and S1 39:4: `asked 2, refused 1`, row `{level:72, at:227, ticks:6, stop:287, met:{tick:229, ids:["lavachain@224,160"]}}` (the slice's own stall, refused);
   - **BS** on A1 40:0: `asked 2, previews 71, kept 1, driven 1`, row `{t:381, level:74, id:"bulb@48,112", program:"left+down", stance:{x:72,y:104}, ticks:97, outcome:"drowned, nothing written"}`;
   - **ASW** on L1 32:12 under A: `asked 2, deferred 1, tries [{t:0, wait:25, ok:true}]`;
   - **HRSS** on re-measure-14's A1 19:2 under A: `asks 30, stalls 1110, tails 21010, skipped 27830, known 20754, unkeyed 0`;
   - **PDR** has no counter. `CONTACT_FIDELITY.partialDodgeReprobe` reads `true` under A (`PDR=true` in every A `COUNTS` line) and `false` under P and base. A1 39:4 under P (PDR and PPP both OFF) refuses `ef8f6b452631`;
   - **MLR** reads `true` under A (`MLR=true`), with nothing to classify (§Q4).
4. **HPR on the page's MAIN thread** (`hpr-page.cjs` → `hpr-page.txt`, A's URL with the names sorted):
   ```
   HPR-PAGE A-env {"search":"?seedlingSolverEnv=SEEDLING_APITEM_START_WAIT%3D1%3BSEEDLING_AXE_TIMING_SWORD_SW","HPR":true,"switchOn":true,"asks":true,"expiryAction":"retry"}
   HPR-PAGE none {"search":"","HPR":false,"switchOn":false,"asks":false,"expiryAction":"provisional"}
   ```
5. There is **no `SOLVER_ENV:` line** in the walk's output (0 matches in every log): it belongs to the divergence sweep. The worker URL and the per-answer stamp above are the walk's equivalent; both list every name, sorted.

## Knobs, arms and order

| knob | value | arms |
|---|---|---|
| `--budget-s` / `--stall-s` | `10800` / `300` | all (smoke: `--budget-s=150`) |
| `--solver-env` | A | smoke, A1, A2, A3, S1 |
| `--solver-env` | P | P1 |
| (none) | base | L1 |
| `--capture-requests` | `<jsonl>` | smoke, **A1, P1, L1, S1** (capture OFF: A2, A3) |
| `--skip-refusals=10` | | S1 |

**Order** (`seq.sh`, a fresh page per arm, capture interleaved): smoke (A, ON, 150 s) → **A1** (A, ON) → **P1** (P, ON) → **A2** (A, OFF) → **L1** (base, ON) → **A3** (A, OFF) → **S1** (A, skip 10, ON).
Then `replays15.sh` (4 processes at a time), then `probes15.sh` (one process at a time: the budget and chest-timing probes).

## Per-arm table

| run | env | capture | checked / total (bot) | snapshot | stop: region / entry | `bot-plays` (row) | region changes / pushes | heap |
|---|---|---|---|---|---|---|---|---|
| **A1** | A | ON | **39/48** | 72 | `level_75__r13c3`, **entry 40 "Level 079 - Darksuit"**, L75 → L71 (deadline) | PASSED 5092.2 s | 327 / 195 | 655 MB |
| **P1** | P | ON | 38/48 | 71 | `level_72__r0c11`, entry 39, L72 → L73 (deadline) | PASSED 4993.7 s | 314 / 192 | 655 |
| **A2** | A | OFF | 38/48 | 71 | entry 39, L72 → L73 (deadline) | PASSED 5131.6 s | 314 / 191 | 655 |
| **L1** | base | ON | 31/48 | 56 | `level_40__r4c4`, entry 32 "Level 040 - Totem Part 64,144" (deadline, `4af59f364225`) | PASSED 3669.4 s | 241 / 151 | 655 |
| **A3** | A | OFF | 38/48 | 71 | entry 39, L72 → L73 (ladder EXHAUSTED, `chaser:lavarunner@216,240`) | PASSED 5141.6 s | 314 / 192 | 655 |
| **S1** | A, skip 10 | ON | **39/48 real** + 9 skipped (summary "72/48 (+9 skipped)") | 72 | entry 40, L75 → L71 (deadline); skips 2–9 "no path" | **FAILED** 4635.9 s (see below) | 327 / 194 | 655 |

The heap is flat at 655 MB in every run; there was no OOM and no `RuntimeError`.
**S1's FAILED** is the skip probe's artefact, not a defect. After the 9 skips its queue is empty, so the row reads *"the record is STALE: step 7 (bot-plays) works now … Set firstFailingStep to null"*. 39 real checks, not 48.

### The stop lines (verbatim: `[PROGRESS`, `[MEASURE end]`, and the summary's cause)

**A1** (S1's entry-40 text is the same; S1's own end line is the skip probe's):
```
[PROGRESS 1/1] tutorial-walk-seedling-whole-game PASSED 5092.2s
[MEASURE end] seedling-whole-game t=5089s step=bot-plays checked=72 botQueue=48 botCursor=39 botChecked=39 botHead="Level 079 - Darksuit" botRegion="level_75__r13c3" lastRegionEvent="level_75__r13c3" regionChanges=327 wasmPushes=195 transport=wasm wasmMemMB=655 jsHeapMB=159 status="error: level_75__r13c3: the bot cannot walk to exit \"level_75__r13c3 -> level_71__r0c6\" — t…
39/48, stop: entry 40 "Level 079 - Darksuit" in level_75__r13c3, cause: refusal "error: level_75__r13c3: the bot cannot walk to exit \"level_75__r13c3 -> level_71__r0c6\" — the wasm playback failed: the solver ran out of 640, then 2560 work units on its held retry on exit in level 75: solverBot(wasm-exit-75): the caller's anytime deadline (`shouldStop`) was reached at the `walk` site before solverBot(wasm-exit-75) reach-exit (64,224)->L71's corridor (attempt 1) — the segment's own work is bounded there, so the solve stops here instead of overrunning. ⏱ DEADLINE: the caller's `shouldStop` tripped (first at `walk`) and refused 1 `walk` scan(s) — this refusal may be the deadline's, not the room's." (transport wasm; walk 5082 s, run 5100 s)
```
**S1:**
```
[PROGRESS 1/1] tutorial-walk-seedling-whole-game FAILED 4635.9s
[MEASURE skip 1] t=4625s skipping entry 40/48 "Level 079 - Darksuit" (sphere 12.2)
[MEASURE skip 2] … status="error: no path from level_75__r13c3 to level_63__r6c15, nor from the restart target Menu"   (skips 3–9: level_80, 82, 98, 106, 109, 112, 115: the same words)
72/48 (+9 skipped), stop: entry 49 "null" in level_75__r13c3, cause: none: the walk completed (transport wasm; walk 4626 s, run 4644 s)
```
**P1** (A2's text is the same apart from timings):
```
[PROGRESS 1/1] tutorial-walk-seedling-whole-game PASSED 4993.7s
[MEASURE end] seedling-whole-game t=4991s step=bot-plays checked=71 botQueue=48 botCursor=38 botChecked=38 botHead="Level 074 - Darkshield" botRegion="level_72__r0c11" lastRegionEvent="level_72__r0c11" regionChanges=314 wasmPushes=192 transport=wasm wasmMemMB=655 …
38/48, stop: entry 39 "Level 074 - Darkshield" in level_72__r0c11, cause: refusal "error: level_72__r0c11: the bot cannot walk to exit \"level_72__r0c11 -> level_73__r8c2\" — the wasm playback failed: the solver ran out of 640, then 2560 work units on its held retry on exit in level 72: solverBot(wasm-exit-72): the caller's anytime deadline (`shouldStop`) was reached at the `walk` site before solverBot(wasm-exit-72) reach-exit (176,0)->L73's corridor (attempt 1) — … this refusal may be the deadline's, not the room's." (transport wasm; walk 4984 s, run 5001 s)
```
**A3:**
```
[PROGRESS 1/1] tutorial-walk-seedling-whole-game PASSED 5141.6s
38/48, stop: entry 39 "Level 074 - Darkshield" in level_72__r0c11, cause: refusal "error: level_72__r0c11: the bot cannot walk to exit \"level_72__r0c11 -> level_73__r8c2\" — the wasm playback failed: the solver declined level_72__r0c11 -> level_73__r8c2 in level 72 (pass dashless): solverBot(wasm-exit-72) reach-exit (176,0)->L73: the combat ladder is EXHAUSTED. The corridor passes through danger at (224.8,203.0) — chaser:lavarunner@216,240 (inside leash 80 (d=9.4), box grown 1.5 px/tick x 0 + pad 0) — and every rung of ⚖ §11.8a's order refused: — and the solver ran out of 640, then 2560 work units on its held retry on exit in level 72
  avoid: no admissible corridor with the danger map's 20 volume(s) forbidden — A* start tile (14,12) in level 72 — … is not walkable: danger:lavachain@224,160 (avoid: the arm, +y) at (224,176). …
  time: the aim is 196 px away … bait: NO LIVE BODY's removal admits a corridor — … live roster is [lavarunner@136,88, lavarunner@216,240] … kill: … narrow: … chaser:lavarunner@216,240 … at (224.8,203.0)
  detour: no corridor bent through at most 2 via cell(s) of the 78 the walk can plan to probes clean: 78 candidate corridor(s) previewed …"
```
**L1:**
```
[PROGRESS 1/1] tutorial-walk-seedling-whole-game PASSED 3669.4s
31/48, stop: entry 32 "Level 040 - Totem Part 64,144" in level_40__r4c4, cause: refusal "error: level_40__r4c4: the bot cannot walk to location \"Level 040 - Totem Part 64,144\" — the wasm playback failed: the solver ran out of 640, then 2560 work units on its held retry on location in level 40: solverBot(wasm-location-40): the caller's anytime deadline (`shouldStop`) was reached at the `walk` site before solverBot(wasm-location-40) apitem (64,144) contact's corridor (attempt 1) — … this refusal may be the deadline's, not the room's." (transport wasm; walk 3659 s, run 3678 s)
```

**The ladder EXHAUSTED at the next wall, in full** (A1 40:2 at 40960 work units, `replay/full-A1-40-2-A-b40960.txt`, ends at 5572 units, `0f0ff46504cc`; the same at 10240):
```
solverBot(wasm-exit-75) reach-exit (64,224)->L71: the combat ladder is EXHAUSTED. The corridor passes through danger at (81.2,135.8) — hazard:spinningaxe@80,144 (a SpinningAxe's 32 px blade on its update 160 of this visit (rate -6, 120°) — the exact `collideLine`/`collideRect` at THIS tick, not the disc) — and every rung of ⚖ §11.8a's order refused:
  avoid: no admissible corridor with the danger map's 9 volume(s) forbidden — A* start tile (4,2) in level 75 — for (66.4639610306789,47.636038969321056) — is not walkable: danger:lavachain@96,32 (avoid: the arm, -x) at (48,32). The planner works in whole tiles, so both ends of …
  dodge: no stall of one revolution or less at the doorstep or 7 earlier walk-offset(s) (step 4) clears the corridor of hazard:spinningaxe@80,144 (…) (1441 preview(s)); and bent through via cells: no corridor bent through at most 2 via cell(s) of the 29 the walk can plan to probes clean: 60 candidate corridor(s) previewed with the bodies stepped against each, 2 prefix(es) dangerous before their last via, 60 preview(s) of the 60 bound spent and 320 leg(s) of the 500 planned, 305 candidate(s) left unasked.; and on the axe's clock at dash speed (AXETIMING, 140 preview(s)): no stall of 0..59 at the doorstep (sample 75) × 10 phase(s) of the dash chain [0,2,8,14] every 20 t crosses spinningaxe@80,144's reach clean
  time: the aim is 184 px away and `mover.MOVER_RANGE` measures this search reaching 48 px as an UPPER BOUND at dwell 4. …
  bait: NO LIVE BODY's removal admits a corridor — the danger on this corridor is [hazard:spinningaxe@80,144] and this room's live roster is [lavarunner@8,112, lavarunner@104,64]. …
  kill: the danger on this corridor is not a body this run can watch die — …
  narrow: the corridor walked with the pre-lapse strike admissions is dangerous too — hazard:spinningaxe@80,144 (… update 155 …, rate -6, 150°) at (66.8,136.4)
  forced-hit: no forced hit is proven from (66.5,47.6): the hitless input [· · ·] survives 3 tick(s) — no hit is forced inside the bound (the witness, 1 fork(s), before the tree) (37 fork step(s))
obstacle={"kind":"danger","id":"spinningaxe@80,144","sources":["hazard:spinningaxe@80,144"]}
```
The rules row at the preset is `level_75__r13c3 -> level_71__r0c6` = `True_`. No game witness was made here, so this is a **SOLVER wall unless the game shows otherwise**.
Note that the bent-via rung **spent its 60-preview bound with 305 candidates unasked**: a bound, not a proof of no corridor.

## Per-entry wall
Wall is the time each entry was the head (`entrywall.txt`, 15 s ticks). **The 300 s backstop ended no solve in any run.**

| run | 18 | 19 (L40 chest) | 32 (L40 totem) | 37 | 38 | 39 (L71–L74) | 40 (L74→L75, L75→L71) |
|---|---|---|---|---|---|---|---|
| A1 (A) | 255 | 181 | 480 | 195 | 315 | 105 | stop (19) |
| P1 (P) | 255 | 195 | 390 | 210 | 330 | stop (41) | — |
| A2 (A) | 240 | 165 | 465 | 240 | 330 | stop (44) | — |
| L1 (base) | 228 | 267 | stop (426) | — | — | — | — |
| A3 (A) | 255 | 195 | 480 | 195 | 330 | stop (39) | — |
| S1 (A, skip) | 226 | 164 | 392 | 195 | 300 | 106 | stop (14) |

### Per request (captured arms). Hits = the page's own `modelHits` stamp per pass; "node" = a replay of the same request (`replay/`)

**A1** (S1 is identical at 39:2–40:2 apart from 39:4's hash):

| entry | request | outcome | work | ticks | hits | page solve wall | refused before (+retry) |
|---|---|---|---|---|---|---|---|
| 18 L39 Totem | 18:8 location-39 | SOLVED `732758026814` (budget cut 641/640) | 641 | 3882 | 0 | 2.2 s | — |
| **19 L40 Chest** | 19:2 location-40 (retry) | SOLVED `84935d272ebb` | 1880 | 1679/1630 | 0/0 | 34.7 / 35.0 s | 19:1 `8242a4b12e74` (644, deadline, 33.9 s) |
| 26 L40 Boss Key 2 | 26:13 location-40 (retry) | SOLVED `535a61951b01` (2561/2560) | 2561 | 4491 | 0 | | 26:6, 26:8, 26:10, 26:11, 26:12 |
| **32 L40 Totem** | 32:11 continue-location-40 (retry) | SOLVED `eb1337adcf98` (full pass) | 1910 | 814 | 0 | 10.8 s | 32:6, 32:8, 32:10 |
| 37 L68 Health | 37:9 location-68 | SOLVED `7aecb8d43c92` | 97 | 184/163 | 0/0 | | 37:4, 37:6 |
| 38 L71 Chest | 38:13 location-71 (retry) | SOLVED `ae47d3cfa4d6` (2562/2560; KPS + WBA) | 2562 | 1052 | 0 | 3.1 s | 38:3, 38:12 |
| 38 (L63 exit) | 38:2 exit-63 | SOLVED `3aaff030ee8b` (PGF; full pass ships, 694 t) | 581 | 694 | full 0 (dashless 2, not shipped) | 1.5 s | |
| 39 L71 → L72 | 39:2 exit-71 | SOLVED `37baaf7bcf9c` | 172 | 504 | 0 | 0.7 s | 39:0 `d98c95134ade`, 39:1 `f858fcf14869` (ladder, igneous) |
| **39 L72 → L73** | **39:4 exit-72 (retry)** | **SOLVED `99928382f622`** (dashless; **PPP + PDR**) | 2562 | 803 | 0 | 4.9 s | 39:3 `09b91cf503f5` (643, deadline) |
| 39 L73 → L74 | 39:5 exit-73 | SOLVED `ee12421af7ec` | 100 | 119 | 0 | 0.2 s | |
| 39 L74 Darkshield | 39:6 location-74 | SOLVED `4b581809f907` | 128 | 284 | 0 | 0.6 s | |
| **40 L74 → L75** | **40:0 continue-exit-74** | **SOLVED `9622d3f04f26`** (dashless, 641/640; **BULB_SHOVE**) | 641 | 153 | 0 | 1.2 s | |
| **40 L75 → L71** | **40:2 exit-75 (retry)** | **REFUSED `c2ef30e8a5e6`** (deadline, 2563 in the dashless pass) | 2564 | — | — | 6.2 s | 40:1 `c2ef30e8a5e6` (643) |

**S1:** 39:4 SOLVED **`a84323fdc1d6`** (2562, 802 t, 0 h, PPP `asked 2 refused 1` with the same row): a different arrival from A1's that gets the same mechanism.
26:8 SOLVED `c1508d62bb2c` (2517 work units, 1187 t, **1 hit**: see hits). 40:0 `9622d3f04f26` and 40:2 `c2ef30e8a5e6` are the same as A1's.

**P1:**
- 19:2 SOLVED `3e8db0e41a67` (2028, 1651 t, 0 h, 41.7/39.6 s);
- 32:10 SOLVED `36dc93c0eff8` (424, 0 h; this arrival needs no retry);
- 38 as A1's;
- **39:4 REFUSED `09b91cf503f5`** (2564, deadline) after 39:3 `09b91cf503f5`.

**L1:**
- 19:2 SOLVED `4eba547702ec` (1909, 0 h, 61.9/62.6 s: the same answer as re-measure-14's A5);
- 32:10 `fa60fab4035e` (refused, 208), 32:11 `4af59f364225` (642);
- **32:12 REFUSED `4af59f364225`** (2562), the stop.

## Replay proof (`replay-seedling-solve-request.mjs --n=3 --live`, plus `replay-counts.mjs`)
Every replay file reads `REPLAY: leg <e> request <i> (budget …): 1 distinct answer(s) over 3, 1 distinct trace(s)`, under the run's env and under base (e.g. `A1-40-2-A.txt`, `A1-40-2-D.txt`).
Every run-env replay reproduces the page's answer.

| request | run env → answer (work, ticks, hits) | base → answer | live (page) |
|---|---|---|---|
| **A1 40:2 (stop)**, A | `c2ef30e8a5e6` refusal (2564) | `9165c0424721` refusal (2562) | `c2ef30e8a5e6` |
| **S1 40:2 (stop)**, A | `c2ef30e8a5e6` refusal (2564) | `9165c0424721` refusal | `c2ef30e8a5e6` |
| A1 40:1, A | `c2ef30e8a5e6` refusal (643) | the same | the same |
| A1 40:2 at 10240 / 40960, A | **`0f0ff46504cc` ladder EXHAUSTED at 5572 units** (`spinningaxe@80,144`), both budgets | | |
| **A1 40:0 (L74 → L75)**, A | **`9622d3f04f26` (641, 153 t, 0 h; BS driven 1)** | **`4ebe05e5bfa7` refusal (643)**; under **P** the same refusal | `9622d3f04f26` |
| **A1 39:4 (L72 → L73)**, A | **`99928382f622` (2562, 803 t, 0 h; PPP)** | **`ef8f6b452631` refusal (2530, the lava chain)**; under **P** the same | `99928382f622` |
| **S1 39:4**, A | **`a84323fdc1d6` (2562, 802 t, 0 h)** | `ef8f6b452631` refusal | `a84323fdc1d6` |
| **P1 39:4 (stop)**, P | `09b91cf503f5` refusal (2564) | the same | `09b91cf503f5` |
| P1 39:4 **under A** | **`09b91cf503f5` refusal (2564)**: PPP asked 0; RSB `refusals 1, noLobber 1` | | |
| A1 39:3, A | `09b91cf503f5` refusal (643) | the same | the same |
| A1 39:5 / 39:6, A | `ee12421af7ec` (100, 119 t, 0 h) / `4b581809f907` (128, 284 t, 0 h) | the same | the same |
| **L1 32:12 (stop)**, base | `4af59f364225` refusal (2562) | | `4af59f364225` |
| L1 32:12 **under A** | **`c24241860cb7` (2561, 2153 t, 0 h; ASW `wait 25`)** | | |
| A1 32:11, A | `eb1337adcf98` (1910, 814 t, 0 h) | `704da55057af` refusal (222); **under P: `eb1337adcf98` (776)** | `eb1337adcf98` |
| A1 38:13, A | `ae47d3cfa4d6` (2562, 1052 t, 0 h; KPS 4 asks, WBA 2 equips) | `15ba916496f9` refusal | the same |
| A1 38:2, A | `3aaff030ee8b` (581, 694 t, 0 h; PGF 8 asked, 5 followed) | `ced4eb40568d` refusal | the same |
| A1 24:12, A | `7c9a3f164d6c` (145, **389 t, 0 h**: the full pass ships) | the same | the same |
| A1 18:8, A | `732758026814` (641, 3882 t, 0 h) | the same | the same |
| S1 26:8, A | `c1508d62bb2c` (2517, 1187 t, **1 h `t839 chaser:bob@736,752`**) | the same answer (1529 work units in the counts replay), 1 h | `c1508d62bb2c` |

**L40 chest timings, node, ONE process at a time** (`probes.log`, `probe-*.txt`):

| request | under A (HRSS ON) | under P (HRSS OFF) | HRSS counters (A) |
|---|---|---|---|
| A1 19:2 `84935d272ebb` | 107 s | 102 s | `asks 0` |
| P1 19:2 `3e8db0e41a67` | 119 s | 120 s | `asks 0` |
| **re-measure-14 A1 19:2 `313c073d8b95`** (the slow arrival) | **119 s** (`ms=119259`) | **519 s** (`ms=519052`) | `asks 30, stalls 1110, tails 21010, skipped 27830, known 20754` |

## Q1: past L73
**Yes, in 2/4 A runs (A1, S1), and 1/3 counting only the three plain A runs.**

| leg | request | hash | ticks | hits | which switch fired |
|---|---|---|---|---|---|
| L71 → L72 | 39:2 exit-71 | `37baaf7bcf9c` | 504 | 0 | none (as re-measure-14) |
| **L72 → L73** | 39:4 exit-72 (retry) | A1 `99928382f622` / S1 `a84323fdc1d6` | 803 / 802 | 0 | **PHASE_PARTIAL_PREFIX** (`asked 2, refused 1`, the stall at walk offset 227 that meets `lavachain@224,160` at t229) **+ PARTIAL_DODGE_REPROBE**. P and base refuse `ef8f6b452631` |
| L73 → L74 | 39:5 exit-73 | `ee12421af7ec` | 119 | 0 | none (the same under base) |
| L74 Darkshield | 39:6 location-74 | `4b581809f907` | 284 | 0 | none (the same under base) |
| **L74 → L75** (`teleporter@16,144`, step 195's leg) | 40:0 continue-exit-74 | `9622d3f04f26` | 153 | 0 | **BULB_SHOVE**: `bulb@48,112` shoved `left+down` from (72,104) for 97 ticks, *"drowned, nothing written"*. P and base refuse `4ebe05e5bfa7` |

⚠ 39:4 and 40:0 are both **budget-cut answers** (2562/2560 and 641/640), with 0 hits.

## Q2: the next wall
**L75 → L71, entry 40 "Level 079 - Darksuit", 2/2 runs that reach L75 (A1, S1).**
- **On the page:** the deadline at 640 and at 2560, `c2ef30e8a5e6`, deterministic (3/3), the same in both runs.
- **Beyond budget:** a ladder **EXHAUSTED on `hazard:spinningaxe@80,144`** (full text above), whose AVOID rung is blocked at the start tile by `lavachain@96,32`'s arm. Base refuses differently (`9165c0424721`).
- **Among all 6 runs:** L72 → L73 is still the stop in 3/6 (P1, A2, A3).
  - In P1 the arrival's 39:4 refuses under A too.
  - A2 and A3 had no capture, so whether their arrivals were like P1's is not measured.
  - A3's text names `chaser:lavarunner@216,240` instead of the lava chain: a third L72 arrival shape.

## Q3: the L40 timings on the page
- **Chest (entry 19): no backstop in 6/6.** The page solve of the retry 19:2 per pass:

  | run | per-pass solve | entry wall |
  |---|---|---|
  | A1 | 35 s | 181 s |
  | S1 | 40 s | 164 s |
  | P1 | 40–42 s | 195 s |
  | L1 | 62 s | 267 s |

  - None of these arrivals asks the hammer rung, so A vs P shows no HRSS effect on the page (node: 107 vs 102 s and 119 vs 120 s, i.e. noise).
  - On re-measure-14's slow arrival HRSS cuts **519 s → 119 s (4.4×)** in node, with the same answer. The l40-chest-speed estimate (≈70 s on the page) is consistent with this ratio but **was not measured on the page**: no run drew that arrival.
- **Totem 32:12 (entry 32):** only L1 (base) reached 32:12, and refused `4af59f364225`. **Under A the same request solves `c24241860cb7`** (2153 t, 0 h, ASW `wait 25`).
  - Every A and P run passed entry 32 earlier, by 32:10 or 32:11.
  - A1's 32:11 `eb1337adcf98` solves under P too (776 work units), so the new names do not decide it.
  - Entry 32's wall was 390–480 s in every run that passed it.

## Q4: model-limit refusals and `threw`
**None.** No answer in A1, P1, L1 or S1 has kind `model-limit`, an `obstacle.kind` of `model-limit`, `ModelLimit` or `threw` in its text.
The only "threw" in the logs is the walk harness's own *"done check threw: the app shows it cannot finish: …"* wrapper around the stop. MLR was ON (A) with nothing to classify.

## Q5: HPR
**Not exercised.**
- No capture (A1, P1, L1, S1) holds a retry that follows an OK answer.
- The budget-cut answers on A1's walk all stamp 0 hits, so HPR's precondition (a budget-cut answer with a hit) never held:
  - 18:8 (641/640), 26:13 (2561/2560), 38:13 (2562/2560), 39:4 (2562/2560), 40:0 (641/640).
- HPR is ON on the page's main thread under A's URL (`expiryAction: retry`) and OFF without it.

## Q6: P vs re-measure-14's A (ALL+ at `e73fc5cbaf`)
**The new base moved nothing on the route without the new names:**
- **Same path and stop.** P1 walks the same route (entry 18 0 h, 19 solved, 32 passed, 37/38 the same answers `7aecb8d43c92`, `3aaff030ee8b`, `661813735933`, `ae47d3cfa4d6`). It stops at the same L72 → L73 exit, at the same 38/48.
- **L72 cause.** P1's own 39:4 is a deadline (`09b91cf503f5`), the cause re-measure-14's A4 recorded; A2/A5 had the lava chain `ef8f6b452631`.
- **L40 chest.** This sample drew fast arrivals (P1: 40 s per pass), so the 18/48 backstop mode of re-measure-14 (A1, A3, M1) did not recur in any of the 6 runs. That is a sample, not a change: re-measure-14's slow request still takes 519 s without HRSS at this base.

## Then / now

| | rm-14 A (ALL+, `e73fc5cbaf`, A1–A5) | rm-14 L (base) | **A (ALL+ ; NEW), A1–A3 + S1** | **P (ALL+), P1** | **L (base), L1** |
|---|---|---|---|---|---|
| checked | 38/48 ×3, 18/48 ×2 | 31/48 | **39/48 ×2 (A1, S1)**, 38/48 ×2 (A2, A3) | 38/48 | 31/48 |
| stop entry | 39 ×3; 19 ×2 | 32 | **40** (A1, S1); 39 (A2, A3) | 39 | 32 |
| cause | L72 → L73 lava chain / deadline; L40 chest backstop | L40 totem deadline `4af59f364225` | **L75 → L71 deadline `c2ef30e8a5e6` (beyond budget: EXHAUSTED on `spinningaxe@80,144`)**; L72 → L73 deadline (A2) / EXHAUSTED on `lavarunner@216,240` (A3) | L72 → L73 deadline `09b91cf503f5` | L40 totem deadline `4af59f364225` |
| wall (row) | 4126–4512 s; 1625–1656 s | 3618 s | 5092 s (A1), 4636 s (S1), 5132 s (A2), 5142 s (A3) | 4994 s | 3669 s |
| entry 19 (chest) | passed 3/5; backstop 2/5 | passed (`313c073d8b95`) | passed 4/4 (35–40 s per pass; HRSS not asked) | passed (`3e8db0e41a67`, 40 s) | passed (`4eba547702ec`, 62 s) |
| entry 32 (totem) | passed (32:11 `eb1337adcf98`) | refused 32:12 | passed 4/4 (A1 32:11 `eb1337adcf98`; S1 32:10) | passed (32:10 `36dc93c0eff8`) | **refused 32:12**; under A it solves `c24241860cb7` |
| entry 39 L72 → L73 | refused 3/3 | — | **solved 2/4** (PPP) | refused | — |
| L73, L74, L74 → L75 | never asked | — | **solved 2/2** (L74 → L75 by BULB_SHOVE) | — | — |
| page hits outside 5:7 | A5: 0 | 0 | A1: 0; **S1: 26:8, 1 h** | 0 | 0 |

## Every answer with a hit (the page's own stamp, `hits-page.txt`; confirmed by node replays)
- **Solved answers scanned:** A1 224, P1 221, L1 177, S1 224, every one with a `modelHits` stamp.
- **Shipped answers that bill a hit:**

  | run | answer | goal | hash | shipped pass | hits (page; node) |
  |---|---|---|---|---|---|
  | A1, P1, L1, S1 | 5:7 | continue-exit-16 | `4ef7e74de551` | full (161 t) | 1; as in re-measure-13/14 |
  | **S1** | **26:8** | location-40 (retry), "Level 040 - Boss Key 2" | `c1508d62bb2c` | full (1187 t, the only OK pass) | **1; node `t839 chaser:bob@736,752`, 0 deaths, under A and base** |

  - S1 26:8 used 2517/2560 work units, so it is not budget-cut and HPR does not ask.
  - BULB_SHOVE was asked 5 times there: *"no stance and held set shoves bob@736,752 clear"*.
  - The other arms' entry 26 shipped `535a61951b01` (0 h).
- **Answers with a hit on a pass that did NOT ship** (the other pass, shorter or hitless, was chosen; node replays confirm the shipped plan's ticks and 0 hits):
  - A1 24:12 `7c9a3f164d6c`: dashless 1 h; the full pass ships, 389 t, 0 h;
  - 38:2 `3aaff030ee8b` (A1, P1, S1): dashless 2 h; the full pass ships, 694 t, 0 h.

## The next refusals (skip probe S1, A, `--skip-refusals=10`)

| skip | entry | cause |
|---|---|---|
| 1 | 40 "Level 079 - Darksuit" | the L75 → L71 deadline `c2ef30e8a5e6` (40:2) |
| 2–9 | 41 "Level 063 - Chest", 42 "Level 080 - Chest", 43 "Level 082 - King of Fire", 44 "Level 098 - Chest", 45 "Level 106 - Ghostsword", 46 "Level 109 - Firewand", 47 "Level 112 - Owl", 48 "Level 115 - The Seed" | **not solver refusals**: *"no path from level_75__r13c3 to <region>, nor from the restart target Menu"*. The walk is stranded in L75, and every later head is unreachable without the L75 → L71 exit |

So the probe names **one** solver refusal past entry 39, and it is the L75 → L71 exit. Entries 41–48 are not tested until that exit opens.

## Evidence (`seedling-whole-game-wasm-remeasure-15-evidence/`, 8.2 MB, every file under 5 MB)
- **Per arm:** `<arm>.measure.log` (the `[MEASURE` / `[PROGRESS` lines), `<arm>.summary.txt` (the last 40 lines of the walk's output), and `seq.log`.
- **Tables:** `entrywall.txt`, `entrytable.txt`, `hits-page.txt`, `worker-urls.txt`, `hpr-page.txt`.
- **Requests** (gzip, `requests/`):
  - A1 entries 19, 32, 38, 39, 40; S1 26, 39, 40; P1 19, 39; L1 32;
  - each captured arm's one-line-per-request summary (`<arm>.capture-summary.txt.gz`).
  - The full captures are 105–135 MB each. **Dropped:** every other entry, and the smoke capture.
- **Replays:** `replay/` (every `--n=3 --live` file, every `counts-*` file, the probes, `full-A1-40-2-A-b40960.txt`, and `probe-rm14A1-19-2.log`), plus `replays.log` and `probes.log`.
- **Scripts:**
  - re-measure-14's `run-arm.sh` (work dir changed), `entrywall.py`, `entrytable.py`, `hits.py`, `sumcap.py`, `statuses.py`, `plan-keys.mjs`, `seam.mjs`;
  - `replay-counts.mjs`, extended with the PPP, PDR, BS, HRSS, ASW and MLR counters, the `obstacle` line and `FULLMSG=1`;
  - new: `seq.sh` (this order and env sets), `replays15.sh`, `probes15.sh`, `hpr-page.cjs` (re-measure-14's).

## The criterion today

**Summary for Robert:** at `2506a1fd9b` with every OFF switch ON plus the five new names and `PARTIAL_DODGE_REPROBE` (set A), the whole-game wasm walk reaches **39/48 in 2 of 4 runs**, one room further than any walk before.
- **The new names do the work they were built for, on the page:**
  - `PHASE_PARTIAL_PREFIX` (with `PARTIAL_DODGE_REPROBE`) takes L72 → L73 hitless;
  - `BULB_SHOVE` takes L74 → L75 hitless by drowning the Bulb in the natural lava;
  - `APITEM_START_WAIT` solves the base arm's L40 totem stop request hitless;
  - `HAMMER_RUNG_STALL_SHARE` cuts re-measure-14's slow L40 chest solve from 519 s to 119 s (node). No run here drew that arrival, and no run hit the backstop.
- **The next wall is the L75 → L71 exit.** The rules say `True_`; the solver runs out of budget there, and with 16× the budget its combat ladder is EXHAUSTED on `spinningaxe@80,144` (AVOID blocked at the start by `lavachain@96,32`'s arm; bent-via ran out of its 60-preview bound). The walk is then stranded in L75, so entries 41–48 are untested.
- **The other half of the A runs still stop at L72 → L73** on arrivals the new names do not fix: P1's arrival refuses under A too, and A3's names a lavarunner. Passing L72 is now arrival-dependent rather than impossible.
- **No model-limit refusal, no `threw`. HPR ON and never exercised.** One shipped hit appeared outside 5:7: S1's L40 Boss Key 2 retry (`t839 chaser:bob@736,752`), not a budget-cut answer.
- **Without the new names (P), the base behaves like re-measure-14's ALL+:** 38/48, stopping at L72 → L73.
