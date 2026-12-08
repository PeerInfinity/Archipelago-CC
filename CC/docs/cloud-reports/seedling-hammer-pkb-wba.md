# seedling-hammer-pkb-wba — PRESS_KILL_BOMBS in the WBA set (MEASURE ONLY)

Opus cloud slice. Planner: `seedling-hammer-phase-planning-24`. ⚖ The user, 2026-12-08: *"Measure PKB in WBA set
(Recommended)"*: measure only, then a re-ask with the numbers. **No behaviour change, no new switch, no flip.** The
instruments are scratch tools in `seedling-hammer-pkb-wba-evidence/tools/`. They change no repository file; the survey
loader rewrites the survey script in memory only.

## 1. SHAs

- **Start:** `b5d6861e74` (`hammer-stack-off7`).
- **Branch:** `claude/seedling-pkb-wba-census-2ypb50` (the session's designated branch).
- **Head:** the commit that carries this report. The evidence commits before it hold only `CC/docs/cloud-reports/`.
- No planner follow-up arrived during the slice.

**Arms** (`evidence/arm-env.txt`):

| Arm | Switches |
|---|---|
| A | WBA4 + LIGHTS: `AXE_TIMING_SWORD_SWAP`, `LIGHTS_ROLLOUT_SHARE`, `PRESS_GLIDE_FOLLOW`, `SPEAR_PRESS_GATE_WAIT`, `WALK_BLADE_ARM` |
| B | A + `PRESS_KILL_BOMBS` |
| C | defaults |
| D | defaults + `PRESS_KILL_BOMBS` |

## 2. The answer first

- **The one thing to know first:** step 152's page fix is **PKB's alone**.
  - Nothing else moves on today's seed-1 route surveys or on today's 46 L40 sweep legs.
  - Its only measured loss is on the 2026-10-26 request: 4 phases that A solves only by taking bomb hits.
  - On the page, step 152 ships **hitless** (dashless 2388 t) in **B and D**. A and C ship **no plan**: the held retry
    gives up.
  - The WBA switches do not change that. B equals D, and A equals C, at step 152's page ask.
- **Step 152 under B, the page's ladder:**
  - 640 units: cut, no plan.
  - Held retry at 2,560: dashless **2388 t, 0 model hits**. The dashless pass used 1,334 units; the window cut the full
    pass at 1,227.
  - The wasm game plays it with **0 hits** (×1 here). The tape equals the step152 slice's PKB tape in every field but
    its name, and that tape played hitless ×2 there.
- **Losses B has against A, named with phase counts:**
  - **Whole-route survey** (END full and route-only, all 481 steps): **one mover, step 152**. A: SOLVED 2043 t with 1
    hit. B: REFUSED. That refusal is the survey's single full solve. The page ladder ships 152 hitless in B.
  - **Today's L40 legs** (46 runnable): **0 movers** in the page-ladder replay of each leg's arrival request. The
    browser sweep (A ×2, B ×1, page budget) also moves **0 of 46**, with no room hits in any run (§ 7.3).
  - **Today's Totem 64,144 leg** (`level_40__r4c4 <- in_L42_240_336 ~> level_40__r0c53 -> location:Level 040 - Totem
    Part 64,144`): **45 of 45** in all four arms. Every phase gives the same 1239 t hitless walk. The 3-phase loss is
    not on this leg any more.
  - **The 2026-10-26 request itself** (the repo fixture of old leg 371, without the staged flags):
    - A = C: 40 of 45 solve, **only 29 hitless**. 11 phases ship `bombpusher@112,128` hits. The game takes them on all
      3 tapes I played (§ 6).
    - B = D: 37 of 45 solve, **all 37 hitless**.
    - B loses **4 phases**: 5257 and 5258 (2-hit plans in A), 5265 and 5266 (1-hit plans in A).
    - B gains 1 phase (5254). Seven more A hit plans become hitless.
    - Counting hitless solves only: **29 → 37 (+8)**.
- **Switch:** none built (measure only). Acceptance md5 is `391322d681b7aa0229d94b3f6906d024` at base and head (§ 4).

## 3. The reproduction (measured)

**Step 152** (L40 "Level 040 - Totem Part 64,144": `clear-tag` wandlock@208,128, then collect 64,144). Measured with
survey `--only=152` and the step152 slice's `HITDUMP_EXP` loader. `tools/exp-page.mjs` asks the step's request the
page's way, through `hammerHitPlanRetryRows.pageLadder` (640, then the held retry at ×4 on the passes left, window 85).
It then asks it unbudgeted. Data: `step152-page.jsonl`.

| Arm | Survey (one full solve) | Page: 640 | Page: held retry 2,560 | Unbudgeted `solveAnytime` |
|---|---|---|---|---|
| A | SOLVED 2043 t, **1 hit** (`bomb:bombpusher@112,128#7`) | cut (dashless 641 / full 1) | **give-up**: dashless refuses (1,288), full cut (1,274) | full 2043 t, 1 hit; hit-avoid 16 tries, none hitless (1,243 s) |
| B | REFUSED (collect stance: no corridor) | cut (641 / 1) | **dashless 2388 t, 0 hits** (1,334); full cut by window (1,227) | dashless 2388 t, 0 hits; full refuses |
| C | REFUSED (the same collect-stance text) | cut | **give-up** (1,288 / 1,274) | not asked |
| D | REFUSED | cut | **dashless 2388 t, 0 hits** (1,334 / 1,227) | not asked |

- **A reproduces the step152 slice's WBA row** with the brief's 5-switch set: 2043 t, one hit, at t1576.
  - That slice measured with hit-ship's 13-switch "WBA set".
  - Its report says the plan is the same with or without the off6 eight, and this run agrees.
- **B reproduces that slice's `pkb-152.txt`:**
  - 2388 t, 0 hits.
  - 1,334 units for the dashless pass on the 2,560 retry.
  - The 640 attempt is cut.
- **Game** (`game-witness.jsonl`, `tools/game-hits.mjs` on `seedling_bot_ap_p4h`):
  - `tapes/step152-B-page.json` plays to tick 2388 in L40 with **hits 0**, no rises.
  - The tape equals the step152 slice's `step152-pkb-dashless.json` in every field but `name`, inputs included.

## 4. Design + change, OFF identity

**No change.** Measure only: no switch, no solver or test edit.

| Tree | Acceptance md5 (`node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null \| md5sum`) |
|---|---|
| Base `b5d6861e74` | `391322d681b7aa0229d94b3f6906d024` |
| Head | `391322d681b7aa0229d94b3f6906d024` |

The head differs from the base only under `CC/docs/cloud-reports/`.

## 5. Rows + bounded vitest runs

**None.** No code moved, so there is no row to add and no vitest run is owed. The measured rows are survey steps,
captured page requests and game tapes. They are too heavy for a vitest row. Each is reproducible from the evidence
tools:

| Instrument | What it is |
|---|---|
| `hitdump-hook.mjs` + `hitdump-loader.mjs` | Hit-ship's in-memory survey rewrite, with the step152 slice's `HITDUMP_EXP` hook |
| `exp-page.mjs` | One step's request, through the page ladder and unbudgeted; writes the tape |
| `page-phase.mjs` | One captured page request at a given seam, through the page ladder; fresh-replay hits; optional tape |
| `phase-census.sh`, `phases.cjs` | 45 phases + a 10-seam overlap, one process per seam; the tally and the transitions |
| `legs-replay.sh`, `legs-diff.cjs` | Every captured L40 leg's arrival request, per arm; the movers by key |
| `summarize.cjs`, `diff-surveys.cjs` | Survey hit steps and the per-step verdict/ticks/hits diff |
| `sweep-diff.cjs` | Divergence-sweep rows of two runs, by key |
| `game-hits.mjs` | Hit-ship's wasm-game player; records every rise of the game's `hits` |

## 6. Page play / game witness

`game-witness.jsonl`, `seedling_bot_ap_p4h`, one fresh page per tape:

| Tape | Ticks | Game hits | Model hits |
|---|---|---|---|
| `step152-B-page` (B, the page's held-retry plan) | 2388, finished, L40 | **0** | 0 |
| `old371-A-5226` (A, phase 5226) | 1622, finished | **1** at 1247 | t1248 `bomb:bombpusher@112,128#9` |
| `old371-A-5257` (A, a phase B loses) | 1855, finished | **2** at 1247, 1293 | t1248 #9, t1294 #10 |
| `old371-A-5265` (A, a phase B loses) | 1681, finished | **1** at 1247 | t1248 #9 |
| `old371-B-5226` (B, phase 5226) | 1590, finished | **0** | 0 |

- The game takes every A model hit, one tick earlier. That is the same offset the step152 slice saw: game 1575 against
  model t1576.
- The phases B loses therefore ship real hits in A.
- **Not checked on the game:** that the placement was collected. The driver reads hits, ticks and level only.

## 7. Census

### 7.1 Whole-route survey, `--through=end`

`HITDUMP_ANYTIME=1` asks each hit step again through `solveAnytime`, unbudgeted. Data: `survey/*.json.gz`,
`survey/AB.txt`, `survey/CD.txt`.

| Arm | END full: solved · survey hit steps · ships a hit via anytime | END route-only: solved · hit steps · ships |
|---|---|---|
| A | 230/254 · 3 (24, 206, 224) · 1 (24); **step 152 TIMEOUT** (see below). Targeted, 152 = SOLVED 2043 t, 1 hit, so **231/254 · 4 · 2 (24, 152)** | 187/227 · 3 (103, 141, 158) · 1 (141) |
| B | **230/254 · 3 (24, 206, 224) · 1 (24)** | 187/227 · 3 · 1 (141) |
| C | 230/254 · 3 · 1 (24) | 187/227 · 3 · 1 (141) |
| D | 230/254 · 3 · 1 (24) | 187/227 · 3 · 1 (141) |

**Movers, per step** (verdict, ticks or replay hits):

| Pair | END full | Route-only |
|---|---|---|
| A → B | 1: step 152 (A TIMEOUT in the census run / SOLVED 2043 t, 1 h targeted → B REFUSED) | 0 |
| C → D | **0** | **0** |
| C → A | 1: step 152 (C REFUSED → A SOLVED, 1 h) | 0 |
| D → B | 0 | 0 |

- **A's step-152 TIMEOUT is my instrument, not the solver.**
  - The census child solves the step and then asks `solveAnytime` in the same child (hit-avoid: 16 tries, ~1,240 s).
  - Under the box's load of ~15, that crossed `--timeout=1500`.
  - The targeted `--only=152` run gives SOLVED 2043 t, 1 hit.
  - C and D ran with `--timeout=3600`.
- **B's step-152 survey REFUSED is not what the page ships** (§ 3). The page ships hitless 2388 t.
- **So on the page:** B makes step 152 ship hitless where A ships nothing, and A's 1-hit plan is never shipped at the
  page budget.
- **No other step of either route moves with PKB,** with or without the WBA set.

### 7.2 Old leg 371's request: its 45 arrival phases

This is the 2026-10-26 PKB-OFF request: the repo fixture `fixtures/hammer-bx-371/leg371-l40-request.json.gz`, key
`level_40__r0c53 <- in_L42_240_336 -> location:Level 040 - Totem Part 64,144`, captured at seam 5242.

- **Recipe:** PKB-flip's `l371-solve` recipe. One fresh process per seam, over seams 5226–5270 plus a 10-seam overlap.
  Each seam is solved the page's way (`page-phase.mjs`): 640, then the held retry at 2,560.
- **Data:** `phases/371-*.jsonl`, `phases/371-census.txt`.
- **Overlap:** 10 of 10 pairs identical (answer and units) in every arm.

| Arm | Phases solving of 45 | Hitless | Classes over the period |
|---|---|---|---|
| A | 40 | **29** | 29 SOLVE · 9 SOLVE +1 hit · 2 SOLVE +2 hits · 2 OPP_PRESS_FALLBACK · 1 EXHAUSTED (budget-cut) · 1 PRESS_KILL_REBOOT_GUARD · 1 EXHAUSTED |
| B | 37 | **37** | 37 SOLVE · 4 EXHAUSTED · 2 OPP_PRESS_FALLBACK · 2 press-kill "nowhere to be" (PKB suffix) |
| C | = A, phase for phase | | |
| D | = B, phase for phase | | |

**A → B transitions:**

| A | B | Phases |
|---|---|---|
| SOLVE | SOLVE | 29 |
| SOLVE +1 hit | **SOLVE, hitless** | 7 (5226, 5252, 5253, 5267–5270) |
| SOLVE +2 hits | EXHAUSTED: the combat ladder on `spinner@192,160`'s body | **2 (5257, 5258)** |
| SOLVE +1 hit | the kill on `spinner@192,128`: *"The room has nowhere to be. (PRESS_KILL_BOMBS: a refuge … a forecast Bomb's Explosion lands on is not counted.)"* | **2 (5265, 5266)** |
| EXHAUSTED (budget-cut) | **SOLVE** | 1 (5254) |
| PRESS_KILL_REBOOT_GUARD | EXHAUSTED | 1 (5255) |
| OPP_PRESS_FALLBACK / EXHAUSTED | unchanged | 3 |

- **Every A hit is a `bombpusher@112,128` blast** (#9 at t1248, #10 at t1294). These are exactly the blasts PKB prices.
- **The 2026-10-26 losses** (5257, 5258, 5266) **are still lost on this base.** In A all three solve only by taking
  bomb hits, which the game takes too (§ 6).
- **The leg as the sweep lists it today** (§ 7.3) is a different request and loses nothing.

### 7.3 Today's L40 divergence-sweep legs, by key

**Leg list:** `seedling-divergence-legs.mjs --presets=seedling_playthrough`. 896 legs; L40 has 50, and 4 are
skipped by name.

**Capture.** One browser sweep under A (`--mode=inv --page=seedling_bot_ap_p4h --page-legs=1 --capture-requests`)
recorded each leg's arrival request (`legs/capL40-requests.jsonl.gz`). That request is the game's arrival, so it is
the same for every arm.

**Replay.** Each arrival request was replayed under every arm, the page's way (`legs-replay.sh`; `legs/legs-*.jsonl`,
`legs/legs-diff.txt`).

| Pair | Solve (hitless) of 46 | Movers |
|---|---|---|
| A → B | 43 (43) → 43 (43) | **0** |
| C → D | 43 (43) → 43 (43) | **0** |
| C → A | — | 1: `level_40__r32c36 <- in_L43_176_464 ~> level_40__r26c13 -> location:Level 040 - Boss Key 2`, the same 4527 t plan in 2,431 → 2,433 units (held retry) |

The three refusals are identical in every arm:
- `level_40__r48c54 <- in_L39_144_0 ~> level_40__r26c13 -> location:L40 flag 12: wandlock@480,560 cleared`: no
  reachable hold stance in `buttonroom@880,768`.
- The same goal from `in_L43_176_464`: the same refusal.
- `level_40__r4c4 <- in_L41_0_160 ~> level_40__r0c53 -> location:Level 040 - Totem Part 64,144`: the combat ladder is
  EXHAUSTED on `chaser:puncher@816,128`.

**Today's Totem 64,144 leg from in_L42:**
- Key `level_40__r4c4 <- in_L42_240_336 ~> level_40__r0c53 -> location:Level 040 - Totem Part 64,144`; list id 830 at
  this SHA.
- Census over 45 phases plus the overlap, at seams 5442–5496 (`phases/830-*.jsonl`): **45 of 45, hitless**, in A, B,
  C and D.
- One answer at every seam: `ae1624a3c5be`, 1239 t, 155 units, dashless, verbs hold + walk.
- Its request carries the staged L40 flags 1 and 7 (both wandlocks cleared) and the spear. So no press kill is asked,
  and the bombs never matter.

**Browser sweep, page budget** (`legs/sweep-*.jsonl`, `legs/sweep-diff.txt`). Seed 1, `--mode=inv`, `--page=seedling_bot_ap_p4h`,
`--page-legs=1`, the default 90 s leg budget, with each arm's switches passed through `--solver-env`:

| Run | Load | done · timeout · failed | Legs with room hits > 0 |
|---|---|---|---|
| A0 (the capture run) | ~15 | 39 · 4 · 3 | 0 |
| A1 | ~2 | 39 · 4 · 3 | 0 |
| B1 | ~2 | 39 · 4 · 3 | 0 |

- **Movers, by key** (end, room hits, each plan's ticks/pass):
  - A1 → B1: **0 of 46**.
  - A0 → A1: **0 of 46**.
  - A therefore ran ×2 and B ×1. No leg moved, so no mover was owed a second B run.
- **The 4 timeouts are not load.** They are the same 4 legs in all three runs, at load 2 as at 15:
  - The two Chest legs (`level_40__r26c13 <- in_L39_144_0 -> location:Level 040 - Chest`, and the same from
    `in_L43_176_464`).
  - The two Boss Key 2 legs: 4491 t and 4527 t plans, too long to play inside 90 s.
- **The 3 failures** are § 7.3's three refusals.

### 7.4 Which seed-1 legs PKB can move, and why

- **The rule:** PKB reads nothing outside a room that holds a lobber or a bomb (`bombsInPlay`).
  - Only L40 (`Dungeon4/2.oel`) holds a BombPusher.
  - Inside L40 it moves only a press kill's strike stand or refuge whose window meets a forecast blast.
- **Measured:** of today's 46 runnable L40 legs, no arrival request's page answer moves (§ 7.3).
  - The press-kill-bearing L40 asks on seed 1's route are step 152 (moved: no plan → hitless, on the page) and the old
    371 arrival (§ 7.2), which is no longer a sweep leg.
  - Every non-L40 leg is untouched by construction. The two whole-route surveys confirm it: 0 movers outside step 152.

## 8. What the brief got wrong (measured)

- **"Leg 371's key: is the 3-phase loss still there on this base?"** The key no longer exists as a sweep leg.
  - Today's leg list reaches Totem 64,144 through the door-less sub-region `level_40__r4c4`, entered by a logical link.
  - Its arrivals stage L40 flags 1 and 7. Today's in_L42 leg (830) is therefore a plain 1239 t walk, seam-invariant,
    45/45 in every arm.
  - The 2026-10-26 request (the repo's own fixture) still loses the same phases with PKB ON (5257, 5258, 5266, plus
    5265).
  - But on this base those phases solve OFF **only with bomb hits the game takes**. Counted as hitless solves, PKB is
    **+8** there, not −3.
- **"B makes step 152 hitless":** true on the page, but **not because of the WBA set.**
  - D (defaults + PKB) ships the identical 2388 t hitless plan in the same units.
  - A, like C, ships nothing at the page budget.
  - So on the page, `WALK_BLADE_ARM`'s step-152 change (REFUSED → a 1-hit SOLVE) exists only in unbudgeted asks: the
    survey, node, and the in-place service.
- **"Survey: every step whose verdict moves":** PKB moves the survey's verdict at step 152 the "wrong" way (A SOLVED →
  B REFUSED).
  - That is because the survey asks one full solve (`twoPassSolve`).
  - The page's ladder ships B's dashless plan.
  - A survey count alone reads B as a loss there.

## 9. Residue / hand-overs

- **For the planner (the re-ask):**
  - With PKB ON, step 152 ships hitless on the page, with or without the WBA set.
  - The measured costs are:
    - The survey's one-solve verdict at step 152: SOLVED with a hit → REFUSED.
    - On the old 371 request, the four phases that OFF solves only with hits.
  - Nothing else moves on seed 1's route or today's L40 legs.
  - The PKB-OFF ruling's page measurement (leg 371 "3/3 OFF vs 1/3 ON" on the page, 90 s leg budget) was on the old
    request. Its leg no longer exists in today's list. The leg-budget question of that ruling was not re-measured on
    the old request in a browser.
- **Not run:** the whole 896-leg sweep (only L40's legs; PKB is inert elsewhere by construction); a whole-game walk
  (not asked).
- **Instrument caveats:**
  - A's census-run step 152 TIMEOUT (§ 7.1).
  - The capture sweep under A ran at load ~15. Its verdicts equal the low-load A run leg for leg (§ 7.3). Its 4
    timeouts are the same 4 legs' 90 s leg budget at any load: Chest ×2 and Boss Key 2 ×2.
  - The survey loader file was replaced once while the A/B surveys ran (the step152 copy, with the `HITDUMP_EXP` hook).
    The hook is inert without its env var, so every survey child ran the same rewrite.
- **Scratch processes:** the dev server I started (`serve-nocache.py`, port 8000) was stopped by PID. Nothing else is
  left running.
