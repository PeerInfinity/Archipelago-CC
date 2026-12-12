# seedling-hammer-wbarm-pins — the WALK_BLADE_ARM flip's moved pins

Slice `seedling-hammer-wbarm-pins` (Opus, cloud). Planner: `seedling-hammer-phase-planning-26`. ⚖ The user approved the
split on 2026-12-12 (*"Split (Recommended)"*). Test rows only: no solver/runtime change, no switch, `WALK_BLADE_ARM`
stays ON by default.

## 1. Start SHA, head, branch

- Start: `hammer-flip-wbarm` @ `5b62294334` (= main `2d707cd35d` + the PHASE_PARTIAL_PREFIX flip + WALK_BLADE_ARM ON).
- Branch: `claude/seedling-wbarm-pins-test-3auo3u`.
- Head: the commit that carries this report. The code head is `635d4c9f`, and this report's commit sits on top of it.

## 2. The answer first

- **The one thing to know first: one regression (r).** At the full shipped defaults, `WALK_BLADE_ARM` ON **loses L40's
  Boss Key 2 from the pocket boot**. The row is `fidelityL40Bk2.train.test.js` › *"AFTER (the shipped defaults): the solve
  from the pocket boot SOLVES Boss Key 2 …"*.
  - OFF: SOLVED, 4692 t, 0 hits, 0 deaths, ends in L40.
  - ON: the walk selects the sword at t247 (from Fire). The solve then **refuses at 3702 t in level 43**:
    *"no corridor for goal collect-placement toward (168,680) in level 43 … A\* start tile (4,18) … not walkable"*.
  - The refused prefix's fresh replay takes **2 hits** (`chaser:bob@192,480` t3650, t3680).
  - I STOPPED on that row. It is **left unwrapped and red**; this is a hand-over (§9).
- **No switch.** The work is test rows only. `WALK_BLADE_ARM` is untouched (ON).
- **Census of the 35 failing rows** (18 files; my per-file runs and the base CI logs agree, row for row):
  - **(e) 0, (p) 34, (r) 1.**
  - Every (p) row is still solved or refused as before, or better. No (p) row gains a hit, and every (p) plan or prefix
    that was replayed is hitless.
  - Many get better at the flip: refusals turn into hitless solves (S1 37:8, the model-limit witnesses, the spear-gate
    witness), and several plans get shorter.
- **Fixed:** 34 rows, plus one new AFTER row.
  - 32 rows are BEFORE pins, now run under `withWalkBladeArm(false, …)`.
  - 1 AFTER row was re-recorded (`hammerL98L99`, the defaults row: 537 → 508 t, hitless).
  - 1 AFTER row was added (`hammerEntry37Wall`, S1 37:8 at the defaults: 497 t, 0 hits).
  - 1 AFTER row whose tape is a GAME recording (`fidelityL40Latch`) could not be re-recorded here. It became a BEFORE pin,
    with COVERAGE LOST and the new recording handed to fidelity (§8).
- **md5:** base `391322d681b7aa0229d94b3f6906d024`, head `391322d681b7aa0229d94b3f6906d024` (unchanged, as expected).

## 3. The reproduction (measured)

Each of the 18 files was run alone at the base, by path (`--maxWorkers=1`; slow/train under their configs). Each failing
file was then re-run as a throwaway `expect.soft` copy, so that every assertion's value at the flip was printed (the CI
logs show only the first failure per row). Where a row did not assert ticks, hits or verdict, a scratch probe replayed the
plan or prefix on a fresh run to count hits. The probes are untracked and were deleted.

The base CI (`48848824980` push, `48848822173` train_only) fails the same 18 files with the same per-file counts: 23
hammer rows and 12 fidelity rows. No file hides a second failing row.

**Classification** (BEFORE = the pinned value, WBA OFF; FLIP = WBA ON, the base default). "hitless" = 0 model hits,
counted on a fresh replay or by the row's own assert.

| # | file › row | BEFORE | FLIP | class | fix |
|---|---|---|---|---|---|
| 1 | pressWaitHitRefused › OFF: 497 t, one model hit | 497 t, 1 hit jellyfish@160,64 t168, wand→jelly t138 | 411 t, 1 hit jellyfish t164, no wand shot | p | BEFORE wrap |
| 2 | › ON: the press refuses by name | refusal, first hit t168 (18 after thrust) | same refusal, t164 (30 after) | p | BEFORE wrap |
| 3 | › ON + PRESS_GLIDE_FOLLOW | 483 t hitless | 390 t hitless | p | BEFORE wrap |
| 4 | › ON + GLIDE + STRIKE_SLOT | 443 t hitless | 390 t hitless | p | BEFORE wrap |
| 5 | hammerModelLimit › A OFF | threw `ModelLimit` | SOLVED 227 t, 0 hits | p | BEFORE wrap |
| 6 | › A ON | refused `model-limit` | SOLVED 227 t, 0 hits | p | BEFORE wrap |
| 7 | › B (IceTurret) | OFF threw / ON refused | SOLVED 5 t, 0 hits (both) | p | BEFORE wrap |
| 8 | spearPressGateWait › ON | levelRun wand-shot throw (asked 1) | SOLVED 390 t, 0 hits (asked 4) | p | BEFORE wrap |
| 9 | hammerLatchWeigh › ICEST pocket boot | SOLVED 4495 t hitless | SOLVED 4545 t hitless, +1 kill | p | BEFORE wrap |
| 10 | fidelityCorpseBump › tape is the solver's plan | 462 t = game tape | 449 t, model-hitless, into L43 | p | BEFORE wrap (game tape) |
| 11 | fidelityTurretCircle › Ghost Sword keeps the standing kill | 462 t, no circle | 449 t, no circle, model-hitless | p | BEFORE wrap |
| 12 | › sword-holder tape is the solver's plan | 518 t = game tape | 515 t, model-hitless, into L43 | p | BEFORE wrap (game tape) |
| 13 | fidelityWandTrapBodies.slow › S1 37:8 | OFF limit refusal / ON axe refusal | SOLVED 497 t, 0 hits (every key arm) | p | BEFORE wrap |
| 14 | fidelityWandEnemyBodies.slow › S1 37:8 | axe refusal `8c781b9832a7` | SOLVED 497 t, 0 hits | p | BEFORE wrap |
| 15 | hammerTurretApproach › OFF | refusal on the t917 blast, 1245 t | same refusal, 1239 t | p | BEFORE wrap |
| 16 | › ON | BK2 t4144, 0 hits, 0 deaths | BK2 t4132, 0 hits, 0 deaths | p | BEFORE wrap |
| 17 | › ICEST pocket boot | 4495 t | 4545 t hitless | p | BEFORE wrap |
| 18 | hammerSouthDoor › ON south | BK2 t4812 hitless | BK2 t4824, 0 hits, 0 deaths | p | BEFORE wrap |
| 19 | › latch staging | 4144 t | 4132 t, same approach | p | BEFORE wrap |
| 20 | › ICEST pocket boot | 4495 t | 4545 t hitless | p | BEFORE wrap |
| 21 | hammerL98L99 › LINE_STANCE + guard | 576 t hitless | 557 t hitless, same refused stand-out | p | BEFORE wrap |
| 22 | › step 227 at the shipped defaults (guard ON arm) | 537 t, 0 hits, 0 deaths, L99 | 508 t, 0 hits, 0 deaths, L99 | p | **AFTER re-recorded** |
| 23 | hammerEntry37Wall › OFF | refusal `8c781b9832a7` | SOLVED 497 t, 0 hits | p | BEFORE wrap |
| 24 | › AXE_TIMING_SWORD_SWAP ON | 617 t, 0 hits, swap landings | 497 t, 0 hits, no landing | p | BEFORE wrap (+ new AFTER row) |
| 25 | hammerApproachOrder › L43 OFF | full pass 4306 t hitless | 4325 t hitless | p | BEFORE wrap |
| 26 | › L43 ON | full pass 4308 t hitless | 4327 t hitless | p | BEFORE wrap |
| 27 | hammerPocketBurn › pocket open, ON | BK2 t4812 hitless | BK2 t4824, 0 hits, 0 deaths, no burn | p | BEFORE wrap |
| 28 | hammerBk2Combat › pocket open, no OPP, ON | BK2 t4812 hitless | BK2 t4824, 0 hits, 0 deaths | p | BEFORE wrap |
| 29 | fidelityL40Bk2 › pre-flip defaults (refused prefix = tape) | refused 2650 t (bob@352,416) | same refusal, 2629 t, +2 equips | p | BEFORE wrap |
| 30 | › **AFTER (the shipped defaults)** | **SOLVED 4692 t, 0 hits, L40** | **REFUSED 3702 t in L43, 2 hits** | **r** | **STOPPED, left red** |
| 31 | › AFTER control (minus CHOOSER_CUT) | refused 2650 t | same refusal, 2629 t | p | BEFORE wrap |
| 32 | fidelityCorpseBump2 › OFF (defect witness) | `BotDriverV2Error` "ALREADY on (30,24)", no perTick | strategy-bound `SolverRefusal`, 3561 t, hitless | p | BEFORE wrap |
| 33 | › ON | strategy-bound refusal, 3564 t (game tape prefix) | same refusal, 3561 t hitless, +2 equips | p | BEFORE wrap |
| 34 | › unmoved corpse costs nothing | 4144 t, arms equal | 4132 t, arms equal | p | BEFORE wrap |
| 35 | fidelityL40Latch › AFTER (shipped defaults), both ON | SOLVED BK2 4144 t, 0 hits, 0 deaths | SOLVED BK2 4132 t, 0 hits, 0 deaths | p | BEFORE wrap (game tape) |

**Why (r) on row 30.** The defaults lost a hitless solve and gained 2 hits.

- WALK_BLADE_ARM selects the sword at t247, at a walk where OFF kept Fire selected. The `equips` list of the refused
  prefix shows it: 74 equips vs 72.
- The chain that follows walks into the pit into L43 and asks for the L40 key from there.
- The same selection at t247 is harmless on the latch boot (rows 9 / 17 / 20: +1 kill, still hitless).

**The fidelity row numbers the planner asked for** (verdict, ticks, hits, deaths):

| row | BEFORE | AFTER |
|---|---|---|
| fidelityL40Latch › AFTER (shipped defaults) | SOLVED, 4144 t, 0 hits, 0 deaths | SOLVED, 4132 t, 0 hits, 0 deaths |
| fidelityL40Bk2 › AFTER (shipped defaults) | SOLVED, 4692 t, 0 hits, 0 deaths | REFUSED (r), 3702 t, 2 hits, 0 deaths |

Neither row was re-recorded. The first is a game tape (§8); the second is (r).

## 4. Design + change, OFF identity

- **No solver or runtime change, no switch.** The edits are to test rows only, in 18 files. Changed: 17 files. One file
  (`fidelityL40Bk2.train.test.js`) keeps its (r) row as it was. No fixture or tape was rewritten.
- **The BEFORE pins.**
  - Each row that witnesses the pre-flip defaults, or another switch recorded with WBA OFF, now runs inside
    `withWalkBladeArm(false, …)` (the `wbaFlipSet.js` / `l40FlipSet.js` precedent).
  - The hammer files carry: *"BEFORE pin: recorded with WALK_BLADE_ARM OFF (ON by default since the WBA-arm flip)"*, plus
    the measured value at the flip.
  - Fidelity's files carry the planner's form: *"BEFORE pin; recorded with WALK_BLADE_ARM OFF. COVERAGE LOST at defaults:
    <…>. An AFTER row is fidelity's follow-up."*
- **The AFTER re-record:** `hammerL98L99` › the shipped-defaults row, guard-ON arm: 537 → 508 t. The old value is named in
  its comment. The guard-OFF arm (477 t, 1 hit) is unchanged at the flip.
- **The AFTER row added:** `hammerEntry37Wall` › *"at the shipped defaults … 497-tick plan … no crossing swap"*. It pins:
  - answer `948269aa1764`, 497 t, 0 hits, work ≤ 2560 (measured 2337);
  - passes dashless ✗ / full ✓;
  - the sword at t0 and no wand equip;
  - the WBA row `{t:0, level:63, from:'wand', slot:0}`, and no swap landing.
- **Thread:** none. No switch was added or read.
- **md5** (`node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum`): base
  `391322d681b7aa0229d94b3f6906d024`, head `391322d681b7aa0229d94b3f6906d024`.
- **Generated surfaces:** `census-seedling-solver-surface --check` GREEN (382 rows), `generate-procgen-reference --check`
  all match, `generate-docs-index --check` current. No docs were edited.
- **Commits** (one per step; one per fidelity file):
  - `edb097a1`: four hammer default-tier files.
  - Fidelity, one file each:
    - `c58279da` fidelityCorpseBump;
    - `cc769797` fidelityTurretCircle;
    - `594bcf42` fidelityWandTrapBodies.slow;
    - `b5c20a6c` fidelityWandEnemyBodies.slow;
    - `94cae78e` fidelityCorpseBump2.train;
    - `f6a2518d` fidelityL40Latch.train;
    - `635d4c9f` fidelityL40Bk2.train.
  - `9a9bce03`: six hammer train files.
  - `11732ba2`: hammerTurretApproach.train.

## 5. Rows + bounded vitest runs

All runs were by path, at the head's content. Slow and train files ran one at a time (`--maxWorkers=1`).

- **Default tier:**
  - pressWaitHitRefused, hammerModelLimit, spearPressGateWait, hammerLatchWeigh: **35/35** (one run of the four).
  - fidelityCorpseBump **19/19**; fidelityTurretCircle **18/18**.
- **Slow** (`vitest.slow.config.js`): fidelityWandTrapBodies **3/3**, fidelityWandEnemyBodies **4/4**.
- **Train** (`vitest.train.config.js`):
  - hammerSouthDoor 4/4, hammerL98L99 7/7, hammerEntry37Wall 3/3 (with the new AFTER row), hammerApproachOrder 7/7;
  - hammerPocketBurn 4/4, hammerBk2Combat 4/4, hammerTurretApproach 3/3;
  - fidelityCorpseBump2 3/3, fidelityL40Latch 5/5;
  - **fidelityL40Bk2 2/3**: the one red row is the (r) row, left red on purpose.
- No unfiltered vitest was run locally (Ruling 52). The suite number comes from CI at the pushed SHA.

## 6. Page play / game witness

None. The brief asked for no page play or game recording, and none was made.

- Five committed GAME-witnessed tapes are no longer the solver's plan at the defaults:
  - `corpsebump-l40-t2-holder`;
  - `turretcircle-l40-t2-holder-sword`;
  - `corpsebump2-walk-press`;
  - `l40latch-orbit-shipped`;
  - `l40bk2-pocket-shipped`, the (r) row.
- They still replay byte for byte: `WALK_BLADE_ARM` is a solver switch, and a tape replay reads none of it.
- Their "the tape is the solver's plan" rows are BEFORE pins now. New recordings of the flip's plans are fidelity's
  follow-up (§9).

## 7. Census

- **Rows:** (e) 0, (p) 34, (r) 1 (§3).
- **Committed tapes and browser gates:**
  - No committed tape was changed.
  - No (p) changes a tape that a gate replays in the browser. The tapes replay byte-identically, because WBA acts only
    inside `solveSegment`'s walks.
  - At the base (WBA already ON), every *Browser gate shard* and the *Producer --checks* job of `48848824980` are green.
    No producer re-derives the five game tapes above (`ci-producer-checks.mjs`; none of their `probe-seedling-*.mjs` has a
    `--check`).
- **Seed-1 divergence-sweep legs this slice can move:** none. It changes test rows only.
- **What the flip moves, per the rows here:**
  - The L40 Boss Key 2 legs:
    - `level_40__r32c36 <- in_L43_176_464 ~> level_40__r23c29 -> location:Level 040 - Boss Key 2`: the page request's
      full pass grows 4306/4308 → 4325/4327 t and stays hitless (rows 25–26).
    - `level_40__r32c36 <- in_L39_144_0 ~> level_40__r23c29 -> location:Level 040 - Boss Key 2`: its rows do not move.
  - The entry-37 request: on `level_63 … -> exit (128,304)->L65` (captured request S1 37:8), the refusal becomes a
    hitless 497 t solve.
  - The (r) is on a **fixture staging**, not a route arrival: the pocket boot, `prox-l40-turret-volley`'s header at
    (480,456). That is why l65-wba2's survey (0 movers over 254 and 227 steps) and its 60 captured requests did not see it.

## 8. What the brief got wrong (measured)

- *"loses nothing on any replayed request … the survey has 0 movers"* (the l65-wba2 summary). This holds for route legs and
  captured requests. It does **not** hold for the L40 pocket boot: row 30 loses a 4692 t hitless solve at the shipped
  defaults (§2). The survey never stages that boot.
- *"A row about the SHIPPED DEFAULTS is re-recorded to the new default's value … if (e) or (p)"*. This is not possible for
  an AFTER row whose tape is a **game recording**. `l40latch-orbit-shipped` carries p4g `samples`, and the default tier
  replays them against the model. Rewriting its inputs without a new game recording would break that witness. So the
  `fidelityL40Latch` AFTER row became a BEFORE pin with COVERAGE LOST, and the new recording is handed to fidelity.
  The same applies to the other game-tape rows (rows 10, 12, 33).
- The brief's count matches exactly (18 files, 35 rows). No second failure hides behind a first.

## 9. Residue / hand-overs

- **(r) hand-over: the L40 pocket boot loses Boss Key 2 at the defaults** (row 30, `fidelityL40Bk2.train.test.js`, left
  red). To reproduce: `l40Bk2Solve(l40Bk2PocketBoot(), { weighHypothesisChain: true })`.
  - ON: the WBA row is `{t:247, level:40, from:'fire', slot:0}`, then the solve refuses at 3702 t in L43, with 2 replay
    hits on `bob@192,480`.
  - OFF: 4692 t hitless.
  - Owner: hammer, the walk-arm rule. The likely question is whether the arm should re-select a held verb item that a
    pending weigh or burn still needs (here, Fire). The fix lands switch-guarded. The flip should not land with this row
    red unless the user rules otherwise.
- **Fidelity's follow-ups (AFTER rows at the new defaults):**
  - new game recordings of `corpsebump-l40-t2-holder` (449 t), `turretcircle-l40-t2-holder-sword` (515 t),
    `corpsebump2-walk-press` and `l40latch-orbit-shipped` (4132 t);
  - AFTER rows for the S1 37:8 wand-key witnesses (the request now solves, so neither refusal is reached at the defaults);
  - an AFTER row for `corpseBumpRestRead`'s defect witness (not reached at the defaults).
- **Model files:** none touched. Nothing under `contactFidelity.js`, `levelRun.js`, `dangerMap.js`, `botDriverV*.js` or
  `flashPanel/*`.
- **Planner follow-up followed:** fidelity's comment form on every BEFORE wrap in fidelity's 7 files, and the per-row
  BEFORE/AFTER numbers for the AFTER rows (§3). The (r) STOP is in §2. One deviation: my direct message to the planner
  about the (r) was refused by the platform (cross-session trust), so this report is the only channel.
- **CI:** not quoted here. The push runs JSUT at the head; the train tier needs a dispatched `train_only` run at the tip.
  Expect exactly one red train row (row 30).
