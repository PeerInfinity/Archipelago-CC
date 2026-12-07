# seedling-hammer-hit-ship — how often a hit-taking plan ships (MEASURE ONLY)

Opus cloud slice. Planner: `seedling-hammer-phase-planning-23`. ⚖ The user, 2026-12-06: *"Measure first (Recommended)"*.
**No behaviour change**: no switch, no solver edit. The only instruments are scratch tools in the evidence directory
(`seedling-hammer-hit-ship-evidence/tools/`); they rewrite the survey script in memory and change no repository file.

## 1. SHAs

- **Start:** `23865d97a0` (`hammer-stack-off7`).
- **Branch:** `claude/seedling-hammer-hit-ship-48amuo`.
- **Head:** the commit that carries this report (evidence commit before it: `1d7366b827`).
- No planner follow-up arrived during the slice.

## 2. The answer first

- **The one thing to know first:**
  - The survey's "5 hits on 3 steps" **overcounts** what ships.
  - The survey calls `solveSegment` once through `twoPassSolve` (`twoPassSolve.js:203`). It never runs `solveAnytime`, so `HIT_AWARE_ANSWER` never ranks anything there.
  - Asked through `solveAnytime` (the page's pass ladder), the L82 and L22 hit steps ship a **hitless dashless** plan.
  - Only the **L16 → L17 pit drop** ships a hit at defaults: steps 24 (full route) and 141 (route-only).
  - That hit lands on the **L17 arrival tick**, from `bob@96,32`.
  - Nothing found avoids it: no pass, none of the 16 hit-avoid delays, and no wait from 20 to 240 ticks.
  - The wasm game takes the same hit.
- **Shipped-hit counts** (survey `--through=end`, full route plus route-only; 4.2 = the full route through sphere 4.2):

| Arm | END full: solved / survey hit steps / **ships a hit via anytime** | END route-only: solved / hit steps / **ships** | 4.2: solved / hit steps / **ships** |
|---|---|---|---|
| defaults | 230/254 · 3 (24, 206, 224) · **1 (24)** | 187/227 · 3 (103, 141, 158) · **1 (141)** | 42/42 · 1 · **1 (24)** |
| off6 eight ON | 231/254 · 3 · **1 (24)** | 188/227 · 3 · **1 (141)** | 42/42 · 1 · **1 (24)** |
| off6 + WBA + W74 ON | 232/254 · 4 (+152) · **2 (24, 152)** | 188/227 · 3 · **1 (141)** | 42/42 · 1 · **1 (24)** |

- **Game check:** the wasm game (p4h) takes every one of these model hits, on the same tick (7/7 tapes).
- **The one new hit-shipping step** is step 152 (L40 "Totem Part 64,144"). It comes from **`SEEDLING_WALK_BLADE_ARM`** alone:
  - REFUSED → SOLVED, 2043 t, one bomb hit.
  - The plan is the same with or without the off6 eight.
  - A re-ask 40 ticks later solves it **hitless** (2252 t).
- **What a plan-level refusal would cost**, today's switch sets:
  - Steps 24 and 141 would refuse in every arm (1 route step per route).
  - No retry recovers them: every measured wait still takes the hit.
  - Step 152 would refuse unless the retry waits about 40 ticks.
  - L82 and L22 would cost nothing.
- **Switch:** none built. A design is named in § 4.

## 3. The reproduction (measured)

**Defaults.** CI's merged survey at `hammer-stack-off6@780c7673ce` (run 47726636732; main 33726e4888's run 47739297957 is
identical) gives END full 254/230, 5 hits on steps 24/206/224, and route-only 227/187, 4 hits on 103/141/158. 4.2 (run
47726646610): 42/42, 1 hit on step 24. My local survey at the base reproduces every one of these numbers exactly
(`arms.txt`).

**Instrument.** The survey's `replay.hits` is the JS model's `playerHits` ledger on a replay of the emitted inputs
(`survey-seedling-route.mjs:1753-1767`), counting every level the plan touched. These are **model hits**. The divergence
sweep's `roomHits` is the **game's** `hits`, sampled only while the player is in the leg's own level
(`seedlingDivergenceLab.js:230`, `s.level !== goal.level` → skip). I count model hits, and check each in the game.

### The paths that can return a plan with modelHits > 0

**The ship decision (worker thread, `jsRuntimeSolver.js`)**

| Path | file:line | Default |
|---|---|---|
| `solveAnytime` returns `best` whatever its verdict | `jsRuntimeSolver.js:893` | — |
| `betterAnswer` hit-verdict rank: ranks only, never refuses | `jsRuntimeSolver.js:377-390` (verdict at `:382`) | `HIT_AWARE_ANSWER` ON (`:417`) |
| Fewer-hits rank between two hit plans | `:385`, `:475` | `FEWER_HITS_RANK` OFF |
| `HIT_AVOID_PASS`: only ADDS a candidate; none hitless → the hit plan stays | `:849-854`, `:473` | ON |
| `HIT_AVOID_STAND_BOMBS`, `REFUSAL_STAND_BOMBS`, `DASH_WINDOW_REFILL` passes: add candidates only | `:857-888` | OFF |
| The `modelHits` stamp | `:1375`, `:1416-1419` | with `HIT_AWARE_ANSWER` |

**The page (main thread)**

| Path | file:line | Default |
|---|---|---|
| A budget-cut answer holding a plan is played (`'provisional'`) | `wasmPlayback.js:1133` | — |
| `HIT_PLAN_RETRY`: retries a cut hit plan once, then plays it | `wasmPlayback.js:1132`, `jsRuntimeSolveService.js:210`, `hitPlanRetry.js:30` | OFF |

**The segment (`solveSegment`, `solverBot.js:30985`)**

| Path | file:line | Default |
|---|---|---|
| Success return: no general hit check; a hit no executor guarded returns as a solve | `solverBot.js:38844` | — |
| `UNBILLED_DAMAGE` acceptance gate: the only general "a hit refuses" check | `solverBot.js:38817-38843`; `contactFidelity.js:382` | **OFF** |
| `FORCED_HITS` rung **bills** proven hits | `forcedHit.js:44`; `solverBot.js:35466-35800`, `36025-36118` | OFF |
| `OPP_PRESS_FALLBACK` adopts a redo that kills even with hits | `oppPressFallback.js:22`; `solverBot.js:22754` | **ON** |
| └ its hit audit (`OPP_FALLBACK_HITS`) | `oppFallbackHits.js:26` | OFF |
| `HAMMER_FIGHT_FALLBACK` retry "keeps any kill" | `solverBot.js:18684`, `22770-22820` | OFF; never ON |
| **Survey only:** one `solveSegment` per pass, no ranking | `twoPassSolve.js:203` | — |

### Per hit step: which path shipped it, and was a hitless plan found and lost?

Data: `targeted.txt`, `gate.txt`, `game-hits.jsonl`.

| Step (route) | Hit (model t / plan; game tick) | Trace row in force | Path that ships | Hitless plan found and lost? |
|---|---|---|---|---|
| 24 (full), L16 rope + pit → L17 | t273/273 in **L17**, `chaser:bob@96,32`; game 273 | t112 `walk` + swordDash | segment success without a hit check, then `solveAnytime` → `full` (`:893`) | **No.** dashless 393 t/1 hit; full 273 t/1 hit; hit-avoid 16 tries, none |
| 141 (route-only), L16 pit → L17 | t231/231 in L17, the same bob; game 231 | t0 `walk`/avoid | same | **No.** dashless 287 t/1; full 231 t/1; hit-avoid none |
| 206, 224 (full) and 103 (route-only), L82 → L96 | t150 and t853, `lavaExplosion` (lavaball #5, #26), under `lavaboss`; game 149/852 | t0 `lavaboss` | **The survey only.** `solveAnytime` ships **dashless 1141 t, 0 hits** | Found and **kept** by `HIT_AWARE_ANSWER` (full 1363 t/2 hits loses) |
| 158 (route-only), L22 → L21 | t69, `wallflyer@48,112`; game 69 | t0 `walk` + dash | **The survey only.** `solveAnytime` ships **dashless 199 t, 0 hits** | Found and kept (full 205 t/1 hit loses) |
| 152 (full; WALK_BLADE_ARM ON), L40 | t1576/2043, `bomb:bombpusher@112,128#7`; game 1575 | t1511 `kill` | segment success, then anytime `full` (`:893`) | **No.** dashless refused; full 2043 t/1; hit-avoid none |

- **Steps 24/141, the hit tick:** it is the plan's **last** tick, the one whose advance lands the player in L17 (game:
  L17 at (120, 40.2)).
- **Why no L16 rung sees it:** the hit is in the next room's arrival.
- **Why the sweep's 14 L16 pit legs count 0 room hits:** the same reason. The hit is outside the leg's room.

## 4. Design + change, OFF identity

**No change.**

- **Acceptance md5:** base `391322d681b7aa0229d94b3f6906d024` and head `391322d681b7aa0229d94b3f6906d024`.
  Both measured with `node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum`.

**Named design (not built): `SEEDLING_HIT_PLAN_REFUSAL` (`HIT_PLAN_REFUSAL`, OFF).** Worker thread, `solveAnytime`.

- **Where it sits:** after every pass and after the hit-avoid / stand-bombs / refill passes, at `jsRuntimeSolver.js:891`.
  If `planTakesHit(best.plan) === true`, return a refusal `{ok:false, kind:'refusal', code:'HIT_PLAN_REFUSED'}`. It
  carries the plan's `modelHits`, the first hit row (`t, level, source, id`) and the pass rows.
- **Why there and not in the segment:**
  - The existing segment gate (`SEEDLING_UNBILLED_DAMAGE_GATE=1`, fidelity's) refuses every pass's plan before the
    ranking sees it.
  - So `HIT_AVOID_PASS` never runs: it asks for a hit plan in hand.
  - Measured with the gate ON (`gate.txt`):
    - The **survey** refuses all 6 defaults hit steps.
    - **anytime** still solves L82 and L22 hitless (dashless), since only the full pass refused.
    - It refuses 24 and 141, and step 152 (WBA set: dashless and full both refused).
  - Plan-level placement keeps every hitless candidate path, hit-avoid included, and refuses only what would otherwise
    ship a hit.
- **The page:** with `HIT_PLAN_RETRY` ON a cut hit plan gets its held retry first. A refusal after that is a goal
  failed by name (`expiryFailure`). No main-thread mapper decides, so `solverEnvChannel` (worker) is the whole wiring.
- **Rows it would owe:**
  - OFF byte-identity.
  - Step 24's request refuses `HIT_PLAN_REFUSED` naming `bob@96,32` at the arrival tick.
  - L82's request still ships dashless 1141 t.
- **Census:** the L16 pit legs (§ 7) are the only seed-1 legs it would move today.

## 5. Rows + bounded vitest runs

- **No test added, no test file touched:** there is no behaviour change.
- **No vitest run:** there is nothing to bound by path.
- **The measurement rows** are the survey runs in the evidence directory:
  - `arms.txt`: 9 surveys = 3 arms × (END full, 4.2 full, END route-only).
  - `targeted.txt`: the hit steps re-asked through `solveAnytime`, plus the retry probe.
  - `gate.txt`: `UNBILLED_DAMAGE` ON.
  - `s152-attribution.txt`: step 152 with each WBA/W74 switch alone on the off6 eight, and WALK_BLADE_ARM alone at defaults.
  - `game-hits.jsonl`.
  - `arm-env.txt`: the exact env per arm.
- **The retry probe:** the same request after an idle prefix of D ticks (empty key sets), D ∈ {20, 24, 32, 40, 48, 64,
  80, 96, 128, 160, 192, 240}. It stops at the first D whose prefix and answer are both hitless.
  - Steps 24/141: **never hitless**, identical in all three arms.
    - 24: every D bills 1 hit.
    - 141: hit at D ≤ 96 and at D = 160/192; refused at D = 240.
    - 141 at D = 128: 291 t/1 hit at defaults, refused in off6 and the WBA set.
    - From D = 128 the idle itself is hit in L16.
  - Step 152: hitless at **D = 40** (2252 t). D = 20/24 refused; D = 32 hit.
  - L82 and L22: hitless at D = 20 (already hitless at D = 0 via dashless).

## 6. Game witness

- **What I ran:** a scratch Playwright driver (`tools/game-hits.mjs`) plays each survey walk tape on
  `seedling_bot_ap_p4h/game.html` (`botLoadTape` → `botStart`) and records each rise of `botStatus.hits`.
- **Result:** **7/7 tapes, the game takes the model's hits at the model's ticks** (`game-hits.jsonl`):
  - 24: 273 (L17).
  - 141: 231 (L17).
  - 158: 69.
  - 206/224/103: 149 and 852.
  - 152: 1575.
- **Not played on the game:** the anytime-chosen hitless plans. They are not survey tapes, so their "hitless" is the
  model's word.

## 7. Census (divergence-sweep legs, seed 1, by key)

There is no change, so no leg moves. The named design would move:

- **The 14 L16 pit-drop legs:** `level_16__r1c9 <- in_L15_144_16 ~> level_16__r1c1 -> exit:out_pit_{7,8,9}_{2,3}` and
  `-> exit:out_pit_8_4`, plus the same seven exits from `level_16__r1c9 <- in_L17_32_48 ~> level_16__r3c7`.
  - Why they move: the pit lands the player in L17 next to `bob@96,32`.
  - Assumption, not measured on the sweep: that every pit tile lands at the same spot. The survey measured
    `out_pit_7_2` (tile 12,3) only.
- **Possibly an L40 leg ending at "Level 040 - Totem Part 64,144":** only with `WALK_BLADE_ARM` ON.
- **Not moved:** the L82 boss legs and the L22 teleporter legs. The page already ships hitless there.

## 8. What the brief got wrong (measured)

- **"Survey hits today: 5 hits on 3 steps":** right as a count of model hits on the survey's single-pass solve, but not
  a count of shipped hit plans. 4 of those 5 hits (L82 ×2 steps) are in a plan the page's ranking discards.
  - Shipped hits at defaults: 1 step / 1 hit (END full); 1 / 1 (route-only, step 141); 1 / 1 (4.2).
- **"The divergence sweep's 896 legs had 0 hit legs":** both instruments are right. The sweep samples the game's hits
  only inside the leg's own room (`seedlingDivergenceLab.js:230`). The one hit that ships today lands in the **next**
  room (L17) on the crossing tick, so the sweep cannot see it.
- **"`HIT_AWARE_ANSWER` … when the only plan has hits it ships":** confirmed, with a sharper version.
  - The survey path never reaches `HIT_AWARE_ANSWER` at all.
  - In the segment, `OPP_PRESS_FALLBACK` (ON) is a second knowing hit-admitting path, besides the forced-hit rung
    (OFF) and the fight fallback (OFF).
  - The general guard against an unforeseen hit, `UNBILLED_DAMAGE`, is OFF.
- **The L63 example (497 t, 1 hit):** a `solveAnytime` request, not a survey step. I did not re-measure it.

## 9. Residue / hand-overs

- **L16 → L17 pit arrival hit (steps 24/141):**
  - The hammer-side question is whether any landing tile or arrival phase avoids `bob@96,32`. Delays up to 240 ticks
    do not.
  - A rung that changes the pit tile was not tried.
  - A plan-level refusal today would block the route's L16 → L17 crossing.
  - **Ruling for the user:** accept this arrival hit as forced (bill it), or refuse and lose the step.
- **Step 152 under `WALK_BLADE_ARM`:**
  - The switch turns a refusal into a 1-hit solve (bomb during `kill` at t1511–1576).
  - A 40-tick-later start is hitless, so `HIT_AVOID_MAX_DELAY` = 16 is too short for it.
  - Owner: the WBA slice's planner.
- **Survey instrument (hand-over to the survey's owner):** count shipped hits by asking `solveAnytime` for each step
  that bills a hit. That is the scratch loader's `HITDUMP_ANYTIME`. Otherwise the survey's hit column is not the
  page's.
- **Not run:** the wasm replay of the anytime-chosen hitless plans; the L63 request; a whole-game walk (not asked).
- **Scratch processes:** none left. The dev server I started (`serve-nocache.py`, port 8000) was stopped by PID.
