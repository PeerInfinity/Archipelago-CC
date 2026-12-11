# Cloud report: `seedling-whole-game-remeasure-16`

**The whole-game Seedling walk, seed 1, at the post-flip defaults (JS and wasm runtimes), against today's main (C). Base: `hammer-flip-ppp`
@`5b62294334` (main `2d707cd35d` + the pending PHASE_PARTIAL_PREFIX / WALK_BLADE_ARM flip). Arms: D-JS ×2, D-W ×1, C-JS ×1. MEASURE ONLY.**

Launcher: `seedling-hammer-phase-planning-26`. Ruling: Robert 2026-12-11 (cbccbe25), *"Whole-game re-measure"*. The harness pinned the branch
**`claude/whole-game-remeasure-16-oyzium`**, and every push went there (the brief's `seedling-whole-game-remeasure-16` exists only locally, at
the same base). **No code commit was made**: every commit on top of the base is evidence under `CC/docs/cloud-reports/`. No instrument patch was
needed; the one helper edit (`replay-counts.mjs`: + the LRS / PKB counters) is to the evidence copy of re-measure-15's script. **Not for landing.**

Labels: **D** = base defaults (no `SEEDLING_*`); **C** = `SEEDLING_PHASE_PARTIAL_PREFIX=0;SEEDLING_WALK_BLADE_ARM=0` (= today's main).
Request ids are `entry:i` in *this* walk's numbering. The brief's "37:8, 37:9 (L65→L68)" are an older walk's indices: here the L63 / L65 / L68
legs are D-JS1 37:12 / 37:13 / 37:14 and D-W 37:7 / 37:8 / 37:9. Every request is named by its goal below as well.

## Summary for Robert

- **D walks L63 → L65 → L68 → Health hitless on both runtimes, 3/3 runs** (D-JS1, D-JS2, D-W). The answers are byte-identical to the
  l65-wba2 slice's chain:
  - L63 exit `948269aa1764` (497 t);
  - L65 → L68 `00ff039aabc7` (593 t);
  - L68 Health `7aecb8d43c92` (163 t).
  - All have 0 hits on the page stamp and in node.
- **WALK_BLADE_ARM does its work upstream, not on those legs.** It equips the sword in place of the wand at **35:3 (L12 Witch, `t1`, `from wand,
  slot 0`)**, and the sword stays in hand from then on. So the L60 / L63 / L65 / L68 requests of a D walk replay **identically under C, with 0
  WBA equips**.
- **The next wall is the L71 Chest (entry 38 "Level 071 - Chest"): 2/2 JS and 1/1 wasm, the same wall on both runtimes.** The refusal is a
  **kill-lock**: *"the count is still waiting on [lavarunner@64,224] … the body is PINNED on the solid between them"*, obstacle
  `kill-lock lock@112,192`.
  - Every stop request replays 3/3 to the page's answer, under D and under C.
  - **It is a switch wall, not a budget wall.** With `SEEDLING_KILLLOCK_PINNED_SPEAR=1` (OFF at base) the same requests solve hitless:
    D-W 38:13 → `ae47d3cfa4d6` (1052 t), which is re-measure-15's A1 38:13 answer byte for byte; D-JS1 38:13 → `4da6089f2816` (943 t);
    38:19 → `d119db3e6997` (1012 t).
- **C (today's main) stops one room earlier than expected: at the L63 exit (entry 37), 36/48**, not at L65→L68.
  - On its arrival the wand is still selected. L60 first refuses on a **wand-shot model limit** (`jellyfish@56,64`, "not a BossTotem"). A later
    L60 request passes.
  - The **L63 exit then refuses with a combat ladder EXHAUSTED on `hazard:spinningaxe@128,80`**.
  - **Under D both C requests solve**: L60 → `421d3aafd275` with WBA equips at `t0`, and L63 → `948269aa1764` with WBA equips at `t1`. That is
    the l65-wba2 chain again.
- **D loses nothing C solves.** Every captured D request replayed under C, and every C request replayed under D, gives the same answer, or D
  solves where C refuses. No entry C passed is refused by D.
- **No `threw`, no BACKSTOP and no unsettled request** in any capture. There is **one model-limit refusal**, in C only (C-JS 37:3, the wand
  shot). D has none.
- **Shipped hits:**
  - The old 5:7/5:16 L16 exit (`chaser:bob@96,32`, 1 hit) appears on every arm, as in re-measure-13/14/15.
  - **C-JS 26:19** (L40 Boss Key 2, `bb6081fcf445`): page stamp 1 hit; node fresh replay 3 hits + 1 death. It is the same answer under D, so
    it is an arrival, not the env. D-JS1 and D-W shipped hitless answers at entry 26.

## Base, subject and box

| | |
|---|---|
| base | **`5b62294334d52afc1f83a3f25b72d99b953e36d6`** = `origin/hammer-flip-ppp` (main `2d707cd35d` = train 377, which contains train 382's WBA split flip, + the PPP/WBA flip). Every arm ran at head `5b622943` (`seq.log`) |
| wasm submodule `frontend/modules/flashPanel/wasm` | **`51e1e57a0e343b0b38d5a198b97df2a7175df3bf`** (the same as re-measure-14/15). `session_bootstrap.sh --all` → `[archcc-bootstrap] READY` (`seedling wasm builds: OK (6 dirs)`) |
| `vendor/seedling` | `169247c4c4ca0d1958b95c6ebe2d5f43f7ca9692` |
| box | Cloud container: 4 cores, 15 GB, headless Chromium (`/opt/pw-browsers`). **WebGPU:** the D-W page logs `WebGPU canvas configured …` and then `WebGPU device lost (reason 1) … the movie keeps running` at boot, as in re-measure-15; the run reports `transport=wasm`. The JS arms report `transport=js`. Dev server `scripts/serve-nocache.py 8000`. One walk at a time, a fresh page per arm; **no replay ran while an arm ran** |
| row | `tutorial-walk-seedling-whole-game`, step `bot-plays`. Every arm's row reads `PASSED`. **PASSED is not victory** |

The container did not restart. No heavy build was run.

### Switch defaults at BASE (quoted from source @5b62294334)
| switch | line | default |
|---|---|---|
| AXE_TIMING_SWORD_SWAP | `solverBot.js:29133` `enabled: …SEEDLING_AXE_TIMING_SWORD_SWAP !== '0'` | **ON** |
| PRESS_GLIDE_FOLLOW | `pressGlideFollow.js:38` `!== '0'` | **ON** |
| SPEAR_PRESS_GATE_WAIT | `spearPressGateWait.js:34` `!== '0'` | **ON** |
| LIGHTS_ROLLOUT_SHARE | `lightsRolloutShare.js:30` `!== '0'` (`LIGHTS_ROLLOUT_SHARE_DEFAULT = true`) | **ON** |
| PRESS_KILL_BOMBS | `pressKillCost.js:325` `!== '0'` (`PRESS_KILL_BOMBS_DEFAULT = true`) | **ON** |
| PHASE_PARTIAL_PREFIX | `phasePartialPrefix.js:32` `!== '0'` | **ON** (the pending flip) |
| WALK_BLADE_ARM | `walkBladeArm.js:37` `!== '0'` | **ON** (the pending flip) |
| PARTIAL_DODGE_REPROBE | `contactFidelity.js:522` `partialDodgeReprobe: false`; `:2953/2954` `=== '1'` → true, `=== '0'` → false | OFF |
| WAND_SHOT_ENEMY_BODIES | `contactFidelity.js:2664` `wandShotEnemyBodies: false`; `:3311/3312` | OFF |
| WAND_SHOT_TRAP_BODIES | `contactFidelity.js:2622` `wandShotTrapBodies: true`; `:3308/3309` | **ON** |

The replays' `COUNTS` lines confirm it: under D, `WBA=true … PPP=true PDR=false … LRS=true PKB=true WSTB=true WSEB=false`; under C, `WBA=false`, `PPP=false`, and the rest the same.
Both C names are in `SOLVER_ENV_NAMES` (`solverEnvChannel.js:87`, `:107`).

## The knobs (on the base; no patch)
- `scripts/procgen/walk-seedling-whole-game.mjs`:
  - `:67`: `case '--runtime': if (!['wasm', 'js'].includes(v)) throw …; o.runtime = v; break;`
  - `:101`: `if (o.runtime) env.TEST_MEASURE_FLASH_RUNTIME = o.runtime;`
  - `:76`: `case '--capture-requests': … o.captureRequests = v; break;`
  - `:77–82`: `--solver-env`, split on `,` and joined with `;`. A `;`-joined value passes as one part.
- `test_json/e2e/app.spec.js:94–95`: `if (process.env.TEST_MEASURE_SOLVER_ENV) { APP_URL += '&seedlingSolverEnv=' + encodeURIComponent(…) }`.
  `:81–82` does the same for `TEST_MEASURE_FLASH_RUNTIME` → `&measureFlashRuntime=`.
- With `--runtime=js` the capture records the JS runtime page's solve requests. **No `ahead` row** was filed in any capture (`ahead: true`
  count 0), and **no row is unsettled**.

## ⛔ Knob carriage
1. **Worker URLs** (`worker-urls.txt`):

   | arm | `jsRuntimeSolveWorker.js?seedlingSolverEnv=` |
   |---|---|
   | smoke (C) | 3× `SEEDLING_PHASE_PARTIAL_PREFIX%3D0%3BSEEDLING_WALK_BLADE_ARM%3D0` (one distinct URL) |
   | **C-JS** | **8× the same URL**: one distinct URL, both names, sorted |
   | D-JS1, D-W, D-JS2 | no URL (nothing passed) |

2. **The stamp on every settled answer:**

   | capture | answers | `solverEnv` stamp |
   |---|---|---|
   | smoke | 57 + 1 | `SEEDLING_PHASE_PARTIAL_PREFIX=0;SEEDLING_WALK_BLADE_ARM=0` ×57; the 1 `null` is a budget-cancelled row |
   | **C-JS** | **323 + 6** | **the two names ×323**; the 6 `null` are the 6 `kind=budget, "cancelled"` rows (4:3, 6:2, 14:7, 19:1, 24:3, 34:1), which never reached the worker's answer |
   | D-JS1 | 355 | `null` ×355 |
   | D-W | 240 | `null` ×240 |

   The walk logs `[MEASURE capture] first answer's worker solverEnv="SEEDLING_PHASE_PARTIAL_PREFIX=0;SEEDLING_WALK_BLADE_ARM=0"` (C-JS, smoke)
   and `=null` (D-JS1, D-W).
3. **The two names read OFF on replays under C.** Every `counts-*-C.txt` line reads `WBA=false … PPP=false` and `WALK_BLADE_ARM_COUNTS={"equips":0,"rows":[]}`.
   The same requests under D read `WBA=true PPP=true`, and WBA equips where the sword was not in hand:
   - C-JS 37:3: `{t:0, level:60, from:"wand", slot:0}` ×2;
   - C-JS 37:10: `{t:1, level:63, …}` ×2;
   - C-JS 37:0: `{t:1677, level:12, …}` ×2;
   - D-JS1 35:3: `{t:1, level:12, …}` ×2.
4. **No `SOLVER_ENV:` line** appears in any walk log (0 matches). That line belongs to `probe-seedling-divergence-sweep.mjs:744`, not to the
   walk. The worker URL and the per-answer stamp above are the walk's equivalent; both list every name, sorted.

## Knobs, arms and order

| knob | value | arms |
|---|---|---|
| `--budget-s` / `--stall-s` | `10800` / `300` | all (smoke: `--budget-s=150`) |
| `--runtime` | `js` | smoke, D-JS1, C-JS, D-JS2 |
| `--runtime` | `wasm` | D-W |
| `--solver-env` | C | smoke, C-JS |
| `--capture-requests` | `<jsonl>` | smoke, **D-JS1, D-W, C-JS** (capture OFF: D-JS2) |

**Order** (`scripts/seq.sh`, a fresh page per arm): smoke (C, JS, ON, 150 s) → **D-JS1** (JS, ON) → **D-W** (wasm, ON) → **C-JS** (JS, ON) →
**D-JS2** (JS, OFF). Then `replays16.sh` (4 processes at a time), then the targeted replays (35:3, 37:0, 37:3, 2:0; 4 at a time).

## Per-arm table

| run | env / runtime | capture | checked / total (bot) | last sphere | stop: region / entry / cause | `bot-plays` (row) | wall (walk) | region changes / pushes | heap |
|---|---|---|---|---|---|---|---|---|---|
| **D-JS1** | D / JS | ON | **37/48** | 11.6 | `level_71__r0c6`, **entry 38 "Level 071 - Chest"**, kill-lock `lavarunner@64,224` (PINNED) | PASSED 3309.2 s | 3302 s | 314 / 177 | JS heap ≤ 179 MB |
| **D-W** | D / wasm | ON | **37/48** | 11.6 | `level_71__r0c6`, **entry 38**, kill-lock `lavarunner@64,224` (PINNED) | PASSED 4215.2 s | 4206 s | 314 / 189 | wasm 655 MB, JS heap ≤ 169 MB |
| **C-JS** | C / JS | ON | **36/48** | 11.5 | `level_63__r6c9`, **entry 37 "Level 068 - Health"**, L63 → L65 exit, ladder EXHAUSTED on `spinningaxe@128,80` | PASSED 3061.6 s | 3054 s | 291 / 164 | JS heap ≤ 179 MB |
| **D-JS2** | D / JS | OFF | **37/48** | 11.6 | `level_71__r0c6`, **entry 38**, the same kill-lock text as D-JS1 | PASSED 3362.4 s | 3356 s | 314 / 177 | JS heap ≤ 169 MB |

There was no OOM, no `RuntimeError` and no crash. "checked" in `[MEASURE end]` reads 70 (D) and 63 (C), counting the walk-past pickups; the bot's
own count is the `/48`.

### The stop lines (verbatim)
**D-JS1** (D-JS2 is the same text apart from timings: `[PROGRESS 1/1] … PASSED 3362.4s`, `t=3361s`, `(walk 3356 s, run 3368 s)`):
```
[PROGRESS 1/1] tutorial-walk-seedling-whole-game PASSED 3309.2s
[MEASURE end] seedling-whole-game t=3306s step=bot-plays checked=70 botQueue=48 botCursor=37 botChecked=37 botHead="Level 071 - Chest" botRegion="level_71__r0c6" lastRegionEvent="level_71__r0c6" regionChanges=314 wasmPushes=177 transport=js wasmMemMB=? jsHeapMB=169 status="error: level_71__r0c6: the bot cannot walk to location \"Level 071 - Chest\" — the JS runtime's walk failed: not reached within 1800 ticks — s…
37/48, stop: entry 38 "Level 071 - Chest" in level_71__r0c6, cause: refusal "error: level_71__r0c6: the bot cannot walk to location \"Level 071 - Chest\" — the JS runtime's walk failed: not reached within 1800 ticks — stalled at (45.66268042533316, 264.21261797304334); the planner said: no walkable tile path in level 71 from tile (2,16) to (10,16). The two are in different connected components of the tiles the player box fits in — which at the v2 rung includes being separated by water, a pixelmask or a teleporter volume, none of which is a wall in the game.; the solver declined: solverBot(js-runtime-L71-location) apitem (160,256) contact -> kill: the count is still waiting on [lavarunner@64,224] and no stance kills one of them in 1 attempt(s), each rewound (KILLLOCK_CHASER_REWIND) — lavarunner@64,224 at (45.66268042533316,264.21261797304334): hole 112-tick bound (0 guard step(s)); it stands at (54.6,233.8), 31.7 px from the player, and its straight chase line to the player is blocked by tile:Dark Stone — the body is PINNED on the solid between them (a chaser does not path-find). — the solver declined — … ; walking instead (after 3 retries)" (transport js; walk 3302 s, run 3315 s)
```
(On the JS runtime the bot falls back to a plain walk after the solver's refusal, and that walk stalls. The cause is the solver's kill-lock refusal.)

**D-W:**
```
[PROGRESS 1/1] tutorial-walk-seedling-whole-game PASSED 4215.2s
[MEASURE end] seedling-whole-game t=4212s step=bot-plays checked=70 botQueue=48 botCursor=37 botChecked=37 botHead="Level 071 - Chest" botRegion="level_71__r0c6" lastRegionEvent="level_71__r0c6" regionChanges=314 wasmPushes=189 transport=wasm wasmMemMB=655 jsHeapMB=150 status="error: …
37/48, stop: entry 38 "Level 071 - Chest" in level_71__r0c6, cause: refusal "error: level_71__r0c6: the bot cannot walk to location \"Level 071 - Chest\" — the wasm playback failed: the solver declined Level 071 - Chest in level 71 (refusal): solverBot(wasm-location-71) chest (160,256) stance -> kill: the count is still waiting on [lavarunner@64,224] and no stance kills one of them in 1 attempt(s), each rewound (KILLLOCK_CHASER_REWIND) — lavarunner@64,224 at (24,296): hole 144-tick bound (0 guard step(s)); it stands at (54.8,233.5), 69.7 px from the player, and its straight chase line to the player is blocked by tile:Dark Stone — the body is PINNED on the solid between them (a chaser does not path-find)." (transport wasm; walk 4206 s, run 4221 s)
```
**C-JS:**
```
[PROGRESS 1/1] tutorial-walk-seedling-whole-game PASSED 3061.6s
[MEASURE end] seedling-whole-game t=3059s step=bot-plays checked=63 botQueue=48 botCursor=36 botChecked=36 botHead="Level 068 - Health" botRegion="level_63__r6c9" lastRegionEvent="level_63__r6c9" regionChanges=291 wasmPushes=164 transport=js wasmMemMB=? jsHeapMB=169 status="error: level_63__r6c9: the bot cannot walk to exit \"level_63__r6c9 -> level_65__r0c8\" — …
36/48, stop: entry 37 "Level 068 - Health" in level_63__r6c9, cause: refusal "error: level_63__r6c9: the bot cannot walk to exit \"level_63__r6c9 -> level_65__r0c8\" — the JS runtime's walk failed: the solver declined level_63__r6c9 -> level_65__r0c8 in level 63 (pass dashless): solverBot(js-runtime-L63-exit) reach-exit (128,304)->L65: the combat ladder is EXHAUSTED. … and the solver ran out of 640, then 2560 work units on its held retry on exit in level 63 …" (transport js; walk 3054 s, run 3067 s)
```
**C-JS's ladder, EXHAUSTED in full** (37:10, the node replay under C with `FULLMSG=1`, which is the page's answer `6ec6bbad9f9d`; `CJS-37-10-full-ladder.txt`; long rungs cut at 700 characters):
```
solverBot(js-runtime-L63-exit) reach-exit (128,304)->L65: the combat ladder is EXHAUSTED. The corridor passes through danger at (120.2,107.6) — hazard:spinningaxe@128,80 (a SpinningAxe's 32 px blade on its update 262 of this visit (rate 5, 230°) — the exact `collideLine`/`collideRect` at THIS tick, not the disc) — and every rung of ⚖ §11.8a's order refused:
  avoid: no admissible corridor with the danger map's 4 volume(s) forbidden — no walkable tile path in level 63 from tile (6,6) to (8,19). The two are in different connected components of the tiles the player box fits in — which at the v2 rung includes being separated by water,
  dodge: no stall of one revolution or less at the doorstep or 7 earlier walk-offset(s) (step 4) clears the corridor of hazard:spinningaxe@128,80 (…) (1132 preview(s)); and bent through via cells: no corridor bent through at most 2 via cell(s) of the 58 the walk can plan to probes clean: 28 candidate corridor(s) previewed …, 28 preview(s) of the 60 bound spent and 500 leg(s) of the 500 planned, 372 candidate(s) left unasked.; and on the axe's clock at dash speed (AXETIMIN…
  time: the aim is 210 px away and `mover.MOVER_RANGE` measures this search reaching 48 px as an UPPER BOUND at dwell 4. …
  bait: NO LIVE BODY's removal admits a corridor — the danger on this corridor is [hazard:spinningaxe@128,80] and this room's live roster is [jellyfish@160,64, jellyfish@192,56]. …
  kill: the danger on this corridor is not a body this run can watch die — …
  narrow: the corridor walked with the pre-lapse strike admissions is dangerous too — hazard:spinningaxe@128,80 (…) at (120.2,107.6)
  forced-hit: no forced hit is proven from (105.7,104.3): the hitless input [· · ·] survives 3 tick(s) — no hit is forced inside the bound (the witness, 1 fork(s), before the tree) (37 fork step(s))
obstacle={"kind":"danger","id":"spinningaxe@128,80","sources":["hazard:spinningaxe@128,80"]}
```
The D wall (L71 Chest) is a kill-lock refusal, not a ladder: the full text is the one line quoted above. Obstacle: `{"kind":"kill-lock","id":"lock@112,192"}` (`counts-DJS1-38-19-D.txt`, `counts-DW-38-13-D.txt`).

## Per-entry wall (`entrywall.txt`, 15 s ticks; **no 300 s backstop ended any solve**)

| run | 19 (L40 chest) | 26 (L40 Boss Key 2) | 32 (L40 totem) | 35 (L12 Witch) | 37 (L60 → L68 Health) | 38 (L71 Chest) |
|---|---|---|---|---|---|---|
| D-JS1 | 60 | 360 | 285 | 90 | 120 | stop (201) |
| D-W | 450 | 510 | 315 | 120 | 135 | stop (162) |
| C-JS | 90 | 375 | 270 | 105 | stop (74) | — |
| D-JS2 | 75 | 435 | 285 | 105 | 120 | stop (196) |

### Per request, entries 37 and 38 (`<arm>.entrytable.txt`: per pass ticks / page `modelHits` / page solve ms / work)

**D-JS1** (D-W is the same request for request, with the ids in brackets; only the hashes noted differ):

| leg | request | outcome | work | ticks (shipped) | hits | page solve wall | refused before (+retry) |
|---|---|---|---|---|---|---|---|
| L12 → L95 → L59 | 37:0–37:2 [37:0–37:2] | SOLVED `072dfe0843b0`, `75a451c119fb`, `45b410673603` | 145, 160, 92 | 428, 548, 150 | 0 | ≤ 0.4 s | |
| L60 exit | 37:3 [37:3] | SOLVED `421d3aafd275` | 114 | 222 | 0 | 0.2 s | |
| L61 exit | 37:10 [37:5] (retry) | SOLVED `730e078f79e2` | 1583 | 423 | 0 | 1.0 s | 37:4/8/9 `0909ca6f034a` (JS) · 37:4 `90a5b1d9deed` (wasm), deadline 643 |
| **L63 exit** | **37:12 [37:7]** (retry) | **SOLVED `948269aa1764`** (full; dashless refused) | 2222 [2337] | **497** | **0** | 11.7 + 0.9 s [12.8 + 0.9] | 37:11 `38fe9339f0a7` [37:6 `2e192645c34b`] (deadline 644) |
| **L65 → L68** | **37:13 [37:8]** | **SOLVED `00ff039aabc7`** | 200 | **593** (dashless 667) | **0** | 0.3 s | |
| **L68 Health** | **37:14 [37:9]** | **SOLVED `7aecb8d43c92`** | 97 | **163** (dashless 184) | **0** | 0.0 s | |
| L68 → … → L85 | 38:0–38:11 | all SOLVED (L61 on its retry: JS `4d957230a209`, wasm `661813735933`) | | | 0 (38:2: dashless 2 h, full ships 0 h) | | 38:3 (deadline) |
| **L71 Chest** | **38:12–38:19 [38:12–38:13]** | **REFUSED** (kill-lock) | 643 / 1854–1990 [643 / 1876] | — | — | 1.0 s / 2.9–3.1 s | JS: 4 × (640 `62350e5ec6fc` → 2560 `a1d599ce9dfb`, `990e7e5a01ae`, `49f418de5193`, `5fabf2a99a4b`) · wasm: 640 `5af6947ea111` → 2560 `15ba916496f9` |

**C-JS:**

| leg | request | outcome | work | ticks | hits | page solve | note |
|---|---|---|---|---|---|---|---|
| L12 exit | 37:0 | SOLVED `8e607d36726f` | 146 | 459 | 0 | 0.6 s | D replays this request as `072dfe0843b0` (428 t), with WBA equips at t1677 |
| L60 exit | **37:3** | **REFUSED `8f63b305b6aa`: wand-shot model limit** | 642 | — | — | 1.1 s | *"levelRun: a wand shot (wand@60#115) reached the enemy "jellyfish@56,64" at tick 123 in level 60, and it is not a BossTotem. `Enemy.hit(3, p, 0.5, "Wand")` would land — and the only fight model this rung carries is the totem's. Plan the shot at a `magicallock`, or route around the body."* |
| L60 exit | 37:6 (a later arrival) | SOLVED `75d48b223bdc` | 117 | 264 | 0 | 0.3 s | |
| L61 exit | 37:8 (retry) | SOLVED `cf1703d4b045` | 1724 | 461 | 0 | 1.2 s | 37:7 `0909ca6f034a` |
| **L63 exit** | **37:10 (retry)** | **REFUSED `6ec6bbad9f9d`: ladder EXHAUSTED, `spinningaxe@128,80`** | 2563 | — | — | 11.8 + 1.3 s | 37:9 `38fe9339f0a7` (deadline 644): **the stop** |

## Replay proof (`replay-seedling-solve-request.mjs --n=3 --live`, plus `replay-counts.mjs` for ticks, hits and counters)
**Every replay file (all 62 `--n=3` files) reads `REPLAY: leg <e> request <i> (budget …): 1 distinct answer(s) over 3, 1 distinct trace(s)`,
and every replay under the run's own env reproduces the page's answer** (`counts-table.txt`; `replay/`).

| request | run env → answer (work, ticks, hits) | other env → answer | page (live) |
|---|---|---|---|
| **D-JS1 38:12 (stop, 640)**, D | `62350e5ec6fc` refusal (643) | C: the same | `62350e5ec6fc` |
| **D-JS1 38:13 / 38:15 / 38:17 / 38:19 (stops, 2560)**, D | `a1d599ce9dfb` (1854) / `990e7e5a01ae` / `49f418de5193` / `5fabf2a99a4b` (1990), kill-lock | C: the same four | the same |
| **D-W 38:12 / 38:13 (stop)**, D | `5af6947ea111` (643) / `15ba916496f9` (1876), kill-lock | C: the same | the same |
| *probe:* D-JS1 38:13 under D + `KILLLOCK_PINNED_SPEAR=1` | **`4da6089f2816` SOLVED, 2562, 943 t, 0 h** (WBA equips at t192/t204 `from spear`) | | |
| *probe:* D-JS1 38:19 under D + KPS | **`d119db3e6997` SOLVED, 2562, 1012 t, 0 h** | | |
| *probe:* D-W 38:13 under D + KPS | **`ae47d3cfa4d6` SOLVED, 2562, 1052 t, 0 h** (= re-measure-15 A1 38:13) | | |
| **C-JS 37:10 (stop)**, C | `6ec6bbad9f9d` refusal (2563), EXHAUSTED `spinningaxe@128,80` | **D: `948269aa1764` SOLVED (2222, 497 t, 0 h; WBA 2 equips t1 L63)** | `6ec6bbad9f9d` |
| C-JS 37:9, C | `38fe9339f0a7` (644, deadline) | D: the same | the same |
| **C-JS 37:3 (model limit)**, C | `8f63b305b6aa` refusal (642) | **D: `421d3aafd275` SOLVED (114, 222 t, 0 h; WBA 2 equips t0 L60)** | `8f63b305b6aa` |
| C-JS 37:0, C | `8e607d36726f` (146, 459 t, 0 h) | D: `072dfe0843b0` (145, 428 t, 0 h; WBA t1677 L12) | `8e607d36726f` |
| D-JS1 37:12 / D-W 37:7 (L63), D | `948269aa1764` (2222 / 2337, 497 t, 0 h; **WBA 0 equips**) | C: the same answer | the same |
| D-JS1 37:13 / D-W 37:8 (L65 → L68), D | `00ff039aabc7` (200, 593 t, 0 h; WBA 0) | C: the same | the same |
| D-JS1 37:14 / D-W 37:9 (L68 Health), D | `7aecb8d43c92` (97, 163 t, 0 h) | C: the same | the same |
| D-JS1 37:3 / D-W 37:3 (L60), D | `421d3aafd275` (114, 222 t, 0 h; WBA 0) | C: the same | the same |
| D-JS1 37:0 / D-W 37:0 (L12 exit), D | `072dfe0843b0` (145, 428 t, 0 h) | C: the same | the same |
| **D-JS1 35:3 (L12 Witch)**, D | `480398ec77e2` (149, 1676 t, 0 h; **WBA 2 equips `{t:1, level:12, from:"wand", slot:0}`**) | C: the same keys, 0 equips | the same |
| D-JS1 / D-W 38:2 (L63 exit back), D | `71872d5791fe` (577, 693 t, 0 h) / `3aaff030ee8b` (581, 694 t, 0 h) | C: the same | the same |
| D-JS1 2:0 / D-W 2:0 (L10 exit) | `5f94e90dcd1d` / `fede41eb3d2b` (9 work) | C: the same | the same |
| D-JS1 / C-JS 5:16, D-W 5:7 (L16 exit) | `2ee9f83c33ff` (159 t, **1 h `t250 chaser:bob@96,32`**) / `4ef7e74de551` (161 t, **1 h `t273 chaser:bob@96,32`**) | C / D: the same | the same |
| D-JS1 24:16 (L92 exit) | `a3d529484d98` (389, 466 t, 0 h) | C: the same | the same |
| **C-JS 26:19 (L40 Boss Key 2)**, C | `bb6081fcf445` (1526, 1183 t, **3 h + 1 death**: `t614 spinner:spinner@816,848`, `t902 chaser:bob@736,752`, `t951 chaser:bob@736,800`) | D: the same answer and hits | `bb6081fcf445` |

The first D/C capture divergence (D-JS1 vs C-JS, 2:0) replays the same under both envs, so it is a different arrival (the JS runtime's timing), not the switches.
The first difference the switches cause is WBA's equip at **35:3**. That is the first request where `staging.seam.primary` (3, the wand, from 35:2)
differs between the two walks' next requests: D-JS1 37:1 and D-W 37:1 have `primary=0`, while C-JS keeps `primary=3` through 37.

## Q1: does D walk L63 → L65 → L68 → Health hitless?
**Yes: 3/3 D runs (2/2 JS, 1/1 wasm), the same answers on both runtimes.**

| leg | request (JS / wasm) | hash | ticks | hits (page; node) | which switch fired |
|---|---|---|---|---|---|
| (upstream) L12 Witch | 35:3 / 35:2 | `480398ec77e2` | 1676 | 0; 0 | **WALK_BLADE_ARM**: equips the sword at t1 in L12, `from wand, slot 0`. The sword stays selected from here on |
| L60 exit | 37:3 / 37:3 | `421d3aafd275` | 222 | 0; 0 | none on this request (the sword is already in hand) |
| L61 exit (retry) | 37:10 / 37:5 | `730e078f79e2` | 423 | 0; — | |
| **L63 → L65** (retry) | 37:12 / 37:7 | `948269aa1764` | 497 | 0; 0 | none on this request (WBA 0 equips, the same under C). AXE_TIMING_SWORD_SWAP is ON in D and C alike. Its counter was not separated here |
| **L65 → L68** | 37:13 / 37:8 | `00ff039aabc7` | 593 | 0; 0 | none on this request: l65-wba2's WBA-ON answer, reached by the earlier equip |
| **L68 Health** | 37:14 / 37:9 | `7aecb8d43c92` | 163 | 0; 0 | none |

PPP asked 0 on every replayed request (`PHASE_PARTIAL_PREFIX_COUNTS={"asked":0,"refused":0,"rows":[]}` ×23 under D). PPP's own room (L72 → L73) is past this walk's stop.

## Q2: the next wall past L68
**The L71 Chest (entry 38 "Level 071 - Chest", `level_71__r0c6`), 2/2 on JS and 1/1 on wasm: the same wall on both runtimes.**
- **Cause:** a kill-lock. The chest stance waits on `lavarunner@64,224`, which is PINNED on the Dark Stone between it and the player, so no
  stance kills it. Obstacle `kill-lock lock@112,192`.
- **Deterministic:** every stop request replays 3/3 to the page's answer, under D and under C. The arrivals differ (four distinct 2560-unit
  answers on JS), but every one is the same refusal.
- **The 640-unit pass is a deadline; the 2560-unit retry is a real refusal at 1854–1990 units.** So it is **not a budget wall**.
- **It is a switch wall:** `KILLLOCK_PINNED_SPEAR` (OFF at base) solves it hitless on every request tried. On wasm it gives re-measure-15's A1
  answer `ae47d3cfa4d6` byte for byte; on JS it gives `4da6089f2816` (943 t) and `d119db3e6997` (1012 t).
- **Re-measure-15** (whose set A had KPS ON) passed this room in all 6 runs, and met its walls at L72 → L73 and L75 → L71.
- On the JS runtime the bot then falls back to a plain walk ("walking instead (after 3 retries)"), which stalls at the same spot.

## Q3: C vs D
- **C stops at the L63 exit (entry 37, 36/48), one room before the L65 → L68 wall the brief expected.**
  - Its arrival carries the wand (`primary=3`).
  - L60 first refuses on the wand-shot model limit (`jellyfish@56,64`); a later L60 request passes.
  - L63 then refuses with the axe ladder EXHAUSTED.
  - Under D, both C requests solve hitless, by WBA equipping the sword at t0 / t1. **C at this base therefore never reaches L65**, so the
    `chaser:bob@208,80` L65 hit was not drawn.
- **D loses nothing C solves.** Of the 31 requests replayed under both envs (62 `--n=3` files):
  - every D request replayed under C gives the same answer;
  - every C request replayed under D gives the same answer, or D solves where C refuses (37:3, 37:10).
  - C passed entries 1–36; D passed all of them and entry 37.
  - C's one shipped hit outside entry 5 (26:19, 3 h + 1 death in node) is the same answer under D, so it is C's arrival, not the env. Both D
    JS walks and the D wasm walk shipped hitless answers at entry 26.

## Q4: `threw`, model-limit refusals, BACKSTOP
- **`threw`: none** in any capture or log (the walk harness's "done check threw" wrapper does not appear either).
- **BACKSTOP: none.** No `backstop` in any log; no entry wall near 300 s ended a solve; no row is unsettled. The 13 `kind=budget "cancelled"`
  rows (D-JS1 7, C-JS 6) are requests the walk cancelled when it moved on, and they occur on both envs.
- **Model-limit refusals: one, in C only.** C-JS 37:3 (the wand shot at `jellyfish@56,64`). `MODEL_LIMIT_REFUSAL` is OFF at base
  (`solverBot.js:556`), so it is filed as `kind=refusal`. D has none, because WBA keeps the wand from being pressed.
- **One other non-deadline refusal on D-W:** 16:0 `wasm-continue-exit-38` *"no REACHABLE stance inside buttonroom@144,288 in level 38"*. The
  walk passed entry 16 on its next request.

## Every answer with a hit (the page's own `modelHits` stamp, `hits-page.txt`; checked by node replays)
- **Solved answers scanned:** D-JS1 308, D-W 217, C-JS 293. Every one carries a `modelHits` stamp.
- **Shipped answers that bill a hit:**

  | run | answer | goal | hash | shipped pass | hits (page; node) |
  |---|---|---|---|---|---|
  | D-JS1, C-JS | 5:16 | L16 exit | `2ee9f83c33ff` | full | 1; 1 `t250 chaser:bob@96,32` (both envs) |
  | D-W | 5:7 | L16 exit (wasm) | `4ef7e74de551` | full (161 t) | 1; 1 `t273 chaser:bob@96,32`, as in re-measure-13/14/15 |
  | **C-JS** | **26:19** | L40 Boss Key 2 (retry) | `bb6081fcf445` | full (1183 t; hit-avoid cut by `window` after 1 try) | **1 on the page; node 3 h + 1 death** (`t614 spinner:spinner@816,848`, `t902 chaser:bob@736,752`, `t951 chaser:bob@736,800`). The same under D. The page and node counts differ; that is not investigated here |

- **Answers with a hit on a pass that did NOT ship** (node replays confirm the shipped plan has 0 hits):
  - D-JS1 24:16 `a3d529484d98`: full 1 h; the dashless pass ships, 466 t, 0 h.
  - D-JS1 38:2 `71872d5791fe` and D-W 38:2 `3aaff030ee8b` (L63 exit back): dashless 2 h; the full pass ships, 693 / 694 t, 0 h.

## The next refusals
No skip probe was in the brief, so this walk names **one** refusal past L68 per runtime: the L71 Chest kill-lock. Re-measure-15's set A
(which had KPS ON) shows what lies past it: L71 → L72, then L72 → L73 (PPP, arrival-dependent), then L74 → L75 (BULB_SHOVE, OFF at base),
then the L75 → L71 axe wall. That is the then, not measured here.

## Then / now

| | rm-15 A (ALL+ ; NEW, wasm, `2506a1fd9b`) | rm-15 L (base then, wasm) | **D-JS1, D-JS2** | **D-W** | **C-JS** |
|---|---|---|---|---|---|
| checked | 39/48 ×2, 38/48 ×2 | 31/48 | **37/48 ×2** | **37/48** | 36/48 |
| stop entry | 40 (×2), 39 (×2) | 32 | **38** | **38** | 37 |
| cause | L75 → L71 deadline (EXHAUSTED on `spinningaxe@80,144` beyond budget); L72 → L73 | L40 totem deadline `4af59f364225` | **L71 Chest kill-lock, `lavarunner@64,224` PINNED** | **the same** (`15ba916496f9`) | L63 exit, EXHAUSTED on `spinningaxe@128,80` (`6ec6bbad9f9d`) |
| wall (row) | 4636–5142 s | 3669 s | 3309 / 3362 s | 4215 s | 3062 s |
| entry 32 (L40 totem) | passed 4/4 | **refused** | passed | passed | passed |
| L63 exit | `3aaff030ee8b` back / `661813735933` | — | `948269aa1764` | `948269aa1764` | **refused** |
| L65 → L68 → Health | passed (`7aecb8d43c92`) | — | **passed, hitless** | **passed, hitless** | not reached |
| entry 38 L71 Chest | passed (38:13 `ae47d3cfa4d6`, KPS + WBA) | — | **refused** (KPS OFF) | **refused**; under KPS `ae47d3cfa4d6` | — |
| page hits outside entry 5 | S1 26:8, 1 h | 0 | 0 | 0 | 26:19, 1 h (node 3 h + 1 death) |

Today's defaults (D) gain **6 entries over rm-15's base (31 → 37)**, with no switch beyond the flips. They stop **1–2 entries short of rm-15's
all-switches set**, at the first room that set needed `KILLLOCK_PINNED_SPEAR` for.

## Evidence (`seedling-whole-game-remeasure-16-evidence/`, 17 MB, every file under 5 MB)
- **Per arm:**
  - `<arm>.measure.log` (every `[MEASURE` / `[PROGRESS` line);
  - `<arm>.summary.txt` (the last 40 lines of the walk's output);
  - `<arm>.capsum.txt` (one line per captured request: goal, budget, outcome, hash, stamp);
  - `<arm>.entrytable.txt` (entries 37 and 38, per pass);
  - `seq.log`.
- **Tables:** `entrywall.txt`, `hits-page.txt`, `worker-urls.txt`, `counts-table.txt`, `CJS-37-10-full-ladder.txt`.
- **Requests** (gzip, `requests/`):
  - D-JS1 entries 2, 5+24, 35, 37, 38;
  - D-W entries 2, 5, 35, 37, 38;
  - C-JS entries 2, 5, 26, 35, 37.
  - These are the stop requests, the L60–L68 legs, the WBA equip request and every hit request.
  - **Dropped:** every other entry, and the smoke capture. The full captures are 187 MB (D-JS1), 127 MB (D-W) and 173 MB (C-JS); D-JS2 had capture OFF.
- **Replays:** `replay/` (every `--n=3 --live` file with its `ROW`s, every `counts-*` file), `replays.log`.
- **Scripts** (`scripts/`):
  - `run-arm.sh`, `seq.sh` (this order and env sets), `replays16.sh`;
  - `replay-counts.mjs` (re-measure-15's + the LRS / PKB counters);
  - `entrytable16.py` (new), and re-measure-15's `entrywall.py`, `hits.py`, `sumcap.py`, `statuses.py`.

## The criterion today

**Summary for Robert:** at `5b62294334` (main + the PPP / WBA flip), at the defaults you will have after the flip, the whole-game walk
reaches **37/48 on both runtimes in 3 of 3 runs**. It goes L63 → L65 → L68 → Health hitless, with exactly the l65-wba2 chain's answers.
- **WALK_BLADE_ARM earns that by equipping the sword once, at the L12 Witch (35:3)**. Every later leg carries the sword without the switch
  firing again.
- **Today's main (C) stops at the L63 exit (36/48)**: with the wand still selected, the L60 wand shot hits the model limit and the L63 axe
  ladder is EXHAUSTED. Under the flip both of those requests solve hitless. Across every request replayed both ways, the flip loses nothing.
- **The next wall is the L71 Chest kill-lock on the pinned `lavarunner@64,224`**, the same on JS and wasm, deterministic, and not a budget
  wall. `KILLLOCK_PINNED_SPEAR` (OFF at base) solves every stop request tried hitless, giving re-measure-15's own answer on wasm. So the next
  candidate flip is KPS, and past it re-measure-15 says L72 → L73 (PPP, now ON) and L74 → L75 (BULB_SHOVE, OFF) come next.
- **No `threw`, no BACKSTOP, no unsettled request.** There is one model-limit refusal, and it is in C only. The only shipped hit outside the
  old L16 one is C's L40 Boss Key 2 arrival (page 1, node 3 + a death).
