# Cloud report: `seedling-hammer-tentacle-243`

**Seedling hammer phase, slice 24:3 TENTACLE HIT.** This is an Opus cloud slice. The user approved it on 2026-11-28: *"24:3 tentacle-hit slice"*. Its planner is
`seedling-hammer-phase-planning-19`. No planner follow-up arrived during the slice, so none was followed.

Evidence is in [`seedling-hammer-tentacle-243-evidence/`](seedling-hammer-tentacle-243-evidence/), and its README lists the
files.

## 1. SHAs

- Start: `origin/main` @**`cbdfa4f99f`** (train 238; PKH and PKH_MODEL_UNDO are ON by default).
- Branch: **`claude/seedling-hammer-tentacle-243-nujyql`**.
- Head: the commit that carries this report. The code commits before it, in order:
  1. `3b42fd36cb` step 1 (recover and reproduce, with the clock and draw bands);
  2. `f1b663934f` step 3 (the switch);
  3. `c18bbc3040` step 4 (unit rows);
  4. `df72d7183a` (solver-surface census);
  5. `c558e7d3de` step 4 (train rows);
  6. `8308c1be83` step 5 (the measure).

## 2. The answer first

- **Switch: `TENTACLE_HITLESS_GRID`** (`SEEDLING_TENTACLE_HITLESS_GRID=1`, `withTentacleHitlessGrid`). It ships OFF and runs on the worker
  thread.
- **The one thing to know first:** the 24:3 hit is a **Tentacled Beast fight in L57**, not an L89 hit. The request is the
  L57 → L58 exit, `wasm-exit-57`, on the route to the L89 Feather.
  - At this arrival's **draw state** (`rng.seed` 29896057), every one of the five `TENTACLE_BEAST_POLICY_VARIANTS` takes a
    swipe on the fork.
  - `CONTACT_FIDELITY.tentacleHitlessFirst` then keeps its documented rule, *"a hit stays acceptable when no variant is
    hitless"*. It commits the fewest-hits variant, and the ladder ships that plan.
  - The arrival dependence is the room's **draw stream**. The game clock (`seam.time`) plays no part.
- **ON:** when no variant is hitless, the fork plays the variants' **own parameter grid** and commits the first hitless
  row.
  - The grid is the product of the values the table already holds, the listed five left out: 123 rows. It adds no new
    number.
  - If no grid row is hitless, the choice stays as it is OFF.
- **Numbers:**
  - A1 24:3: `ea358a138d43`, 1530 t, **1 h** (`t863 tentacle#41`) → **`3f1d9c611d47`, 1473 t, 0 h** (work 282 → 192).
  - Draw band of ±512 draws (1025 arrival states). At base: 1007 clean, **18 hit**, 0 refused. With the grid ON: **18/18 hitless**.
  - On the ±64 band, the 127 clean states keep their exact answers.
  - Survey `--through=end`: 250/250 steps identical.
  - The 11 L57/L89 sweep legs: unchanged.
  - p4g game witness of the new plan: **0 game hits**, 294/294 sampled positions equal.
- **OFF identity:** md5 `391322d681b7aa0229d94b3f6906d024` at base and at head.

## 3. The reproduction (measured)

**Recovering the request.** Re-measure-13 A1's capture holds entries 19/37/38/39 only.

- Re-measure-12's A1 capture (`claude/whole-game-remeasure-12-vi66rx`, `…-remeasure-12-evidence/A1.requests-19-24-37-38.jsonl.gz`)
  holds entry 24. Its request **24:3** is the same goal:
  - `wasm-exit-57`;
  - L57 boot (96,160), no prefix;
  - `rng.seed` **29896057**, `seam.time` 43620;
  - the same page answer, `ea358a138d43`.
- Re-measure-13 A1's request differs from it only in `seam.time` (43636, from its replay table's `seamTime`), and
  `SEAM_SHIFT=16` gives that.
- **Route taken: re-measure-12's capture**, shifted to re-measure-13's seam.

**The ladder, at base (no SEEDLING env), seam 43636** (`tools/solve2.mjs`):

| pass | verdict | ticks | work | model hits | cut |
|---|---|---|---|---|---|
| dashless | ok | 1530 | 55 | **1** (`t863 tentacle:tentacle#41`) | — |
| full | ok | 1530 | 141 | **1** | `deadline: sword-dash`, `limit: window` |
| hit-avoid | none | — | 86 | — | `window`, 2 tries |

- The answer is `ea358a138d43`, work 282. That is A1's page row exactly (`replay/A1-24-3-A.txt` on re-measure-13's ref).
- **Under the ALL+ names that exist at base** (11 of the 17), at seam 43636 (`measure/allplus-243.jsonl`), the request answers the
  same, plus a `stand-bombs` row marked `skipped`. That is the page's live row in every field.
  - Six ALL+ names are not on the base: `WAND_SHOT_TRAP_BODIES`, `WAND_SHOT_ENEMY_BODIES`, `AXE_TIMING_SWORD_SWAP`, `WALK_BLADE_ARM`,
    `SPEAR_PRESS_GATE_WAIT` and `PRESS_GLIDE_FOLLOW`. They appear in no SOLVER_ENV_NAMES entry, so `--solver-env` would refuse them.

**The fight verb's own record** (`tools/tb-hook.mjs`). The `tentaclebeast` verb (`execTentacleBeast`) plays each variant on a
fork:

| variant | 0 | 1 | 2 | 3 | 4 |
|---|---|---|---|---|---|
| hits / ticks | 1 / 3807 | 2 / 1995 | 1 / 4454 | **1 / 1329** | 2 / 2881 |

- `chooseTentacleVariant` → `{rule: 'fewest-hits', variant: 3, hits: 1, hitless: 0}`.

**Which gate lets a `modelHits` 1 plan ship:**
- **The verb.** `tentacleHitlessFirst` commits the fewest-hits variant when none is hitless. That is its documented
  behaviour ("a hit stays acceptable … only deaths are refused").
- **The ladder.** It ranks by the verdict (`betterAnswer`) but never refuses a billed plan. Both passes hold the same fight,
  so the billed plan is the best one in hand.
- **Hit-avoid** tried delays 1 and 2, then stopped at the 85-unit window. Its delayed start replays **the same fight**: the
  verb's record at `from: 1` is identical. The beast wakes on the player's proximity and draws only after the wake, so idle
  ticks before the walk move nothing.
- **HSB** is OFF at base. Under ALL+ it is `skipped`, because PSB is ON. In re-measure-12's A1 env, which has no PSB, it
  ran and kept the hit: its stand question is about bombs.
- **HPR would not have fired.** It asks only on a **budget-cut** answer (`hitPlanRetryAsks`), and 24:3 used 282 of 640 units.
  A retry would also replay the same draw state.

**The clean arrival.** N1/L1/P1's `9a2dd6e53352` (work 216) is **not reproducible from this capture**.
- It appears in neither band below: 101 clock shifts and 1025 draw states.
- Their requests were not captured (N1: 32/38/39; L1: 18/32/37; P1: 39).
- So those runs differed in more than the draw state, or by more than 512 draws.
- For contrast I give the band's own clean answers. There are 1007 of them, all different plans, all 0 h.

## 4. Seam band (step 2): the draw stream, not the clock

- **The clock band** (`measure/clock-band-base.txt`): `seam.time` shifted −200 … +200 in steps of 4 gives 101 requests, **one answer**
  (`ea358a138d43`), and the same hit every time. The beast's fight does not depend on the game clock.
- **The draw band** (`tools/solve2.mjs` `RNG_SHIFT=k` steps the arrival's `rng.seed` k draws forward, or back, with the game LFSR's own
  `step` and its inverse). This is the "seam" that moves this room. Shift −1 is exactly the L56 request's seed (59792114), so
  A1 entered L57 one draw after L56's.

  | band | states | clean | hit | refused |
  |---|---|---|---|---|
  | ±64 | 129 | 127 | 2 (0, +12) | 0 |
  | ±512 | 1025 | 1007 | **18** (1.8 %) | 0 |

  - Of the 18 hit states, 16 bill 1 hit. Two bill 2: −116 and +401.
  - In every hit state, all five variants take a hit, and the rule is `fewest-hits`.
- **What the tentacle does at t863** (`measure/t863-ticks.txt`):
  - The policy's "hold" spot is below the spawn band. In L57 that is the room's **floor**: the player is pinned at
    (103.4, 188.9) and pressing `down`.
  - `tentacle#41` spawns at (167,185), facing left. Its swipe rect is x 101–167, y 179–187, and the policy grows it by its margin.
  - From t846 (`hit`) the grown band covers the player's box, which is y 186.9–191.9.
  - `stepOutKey` picks `down`, because the clear spot 6 px below is the nearest. It does not test walls, and the floor is
    there.
  - So the player holds `down` against the floor for 17 ticks. At t862 the tentacle swipes (`hitting`), and at t863 the
    hit lands.
  - At the clean states, the draws put no tentacle facing the hold spot at that phase, or some variant's margins keep it out.

## 5. Design and change; OFF identity

- **The new family file, `tentacleHitlessGrid.js`:**
  - `TENTACLE_HITLESS_GRID {enabled}` (env `SEEDLING_TENTACLE_HITLESS_GRID === '1'`), `TENTACLE_HITLESS_GRID_DEFAULT = false`,
    and `withTentacleHitlessGrid`.
  - `tentacleHitlessGrid(variants)` is the product of each parameter's distinct values in table order: 4 × 4 × 4 × 2 = 128,
    minus the five listed, so 123 rows.
  - `tentacleHitlessGridChoice(choice, play)`. It is asked only when ON and only after a `fewest-hits` choice. It plays the
    rows in order on fresh forks and returns the first `ok && hits === 0` as `{params, choice: {rule: 'hitless-grid', grid: i, …}}`.
  - It is bounded by `TENTACLE_HITLESS_GRID_MAX_TRIES` = 64, a search bound. When nothing is found it returns null, and the OFF
    choice stands.
- **`solverBot.js` (14 lines):**
  - one import;
  - one guarded call in `execTentacleBeast`, inside the hitless-first branch, right after the choice. It carries the same
    drown catch as the variant loop.
  - The verb's existing check (the run's hits must equal the fork's) covers the new choice.
- **`solverEnvChannel.js`:** `SEEDLING_TENTACLE_HITLESS_GRID` is added to `SOLVER_ENV_NAMES`.
- **No-hit logic:** the grid only ever replaces a hit-taking choice with a hitless one. It never runs after a hitless choice
  and never refuses.
  - The ±64 band shows this: 127/127 clean states have the same answer under ON.
  - The door staging at seed 35 shows a fruitless search: it leaves the fewest-hits choice, and the solve completes.
- **No single-game constants:** the values come from the variant table, and the logic holds no level, coordinate or Seedling
  constant.
- **Thread:** the solve worker (inside `solveAnytime`), and node. The page wiring is `?seedlingSolverEnv=SEEDLING_TENTACLE_HITLESS_GRID=1`.
- **Cost:**
  - Fork plays do not tick the work clock. Work units fall at 24:3 (282 → 192), because the hit-avoid pass no longer runs.
  - Wall time ON over the band: median 2.8 s, max 7.1 s per request. Base is about 2.5 s.
  - A fruitless 64-row search (door, seed 35) costs about 5 s.
- **OFF identity:** `node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum` gives
  `391322d681b7aa0229d94b3f6906d024` in both places:
  - at base (a scratch worktree at `cbdfa4f99f` with the same submodule pins);
  - at head, switch OFF (the code is unchanged since `f1b663934f`).
- **Regenerated:**
  - `census-seedling-solver-surface.mjs --write`: 375 rows, **GREEN** on `--check`. The only diff is that `tentacleHitlessGrid.js`
    joins the closure.
  - `generate-procgen-reference.mjs` and `generate-docs-index.mjs`: no diff.
  - No docs under `docs/json/developer/procgen/` were edited, so the procgenDocs pins are not owed.

## 6. Rows and bounded vitest runs

- **`tentacleHitlessGrid.test.js`** (default tier, 4 rows, about 4 s):
  - the switch ships OFF, its name is in the env table, and the wrapper restores it;
  - the grid is the table's product minus the listed variants (plus a toy table);
  - the chooser gate (OFF / hitless / null choice → never asked; the first hitless row wins; the bound; no fork);
  - **the 24:3 draw state on the committed `tb-hitless-pit` staging at seed 29896057.** This reproduces 24:3 exactly: OFF is
    variant 3, `863:tentacle`, 1530 t; ON is grid row 2, hitless, 1473 t.
- **`hammerTentacleHitlessGrid.train.test.js`** (train tier, 4 rows, 19.7 s; cost row added to
  `scripts/test/train-shard-costs.json`):
  - pit staging at band +12, −458 and +401. OFF ships the band's own swipes (626 / 642 / 273+773), so the staging reproduces the
    request's fight. ON, the grid fights hitless.
  - door staging at seed 35: no row of the whole 128-row grid is hitless (measured), so the fewest-hits choice stands.
- The helper is `hammerTentacleHitlessGridRows.js`, which is test support only.
- **Mutants** (copy and restore):

  | mutant | red rows | predicted? |
  |---|---|---|
  | M1 no rule gate | the gate row | yes |
  | M2 accept any `ok` | the fight row, and the chooser row | the chooser row was not predicted |
  | M3 keep the listed variants | the grid row, and the fight row | the fight row was not predicted |
  | M4 drop the call site's write | the fight row | yes |
  | M5 throw after a fruitless search | the train door row | yes |

  - ⚠ The mutants ran while the first grid-ON band was running. That band's processes imported the mutated source, and 3
    states (35–37) came out wrong. **That band was discarded and re-run in full** on the restored code, and every number here
    is from the re-run. The OFF arms, the surveys and the sweep were unaffected: every mutant sat behind the enabled check, and
    the surveys and sweep had already loaded their modules.
- **Bounded runs, all green:**

  | file | tier | result |
  |---|---|---|
  | `tentacleHitlessGrid.test.js` | default | 4/4 |
  | `hammerTentacleHitlessGrid.train.test.js` | train | 4/4 |
  | `fidelityTentacleBeast.test.js` + `solverEnvChannel.test.js` | default | 49/49 |
  | `seedlingSolverSurface.test.js` + `entityBlocks.test.js` | default | 66/66 |
  | `trainShardPlan.test.js` | default | 21/21 |

- **Not run:** no unfiltered vitest, no pytest, no `standing-values --write`. **A dispatched train-tier run at the tip is owed**,
  because the slice touches a solverBot verb.

## 7. Page play and the game witness

**p4g fresh-page witness** (`tools/reqwitness2.mjs`, from chaser-stand's `reqwitness`, plus a per-sample position diff):
- The request was solved in node as the worker does, at seam 43636, then played on a fresh `seedling_bot_ap_p4g` page (headless,
  logic-only, under the box lock).

| arm | plan | game |
|---|---|---|
| **grid ON** | `3f1d9c611d47`, 1473 t, model 0 h | **finished 1473/1473, 0 hits on every sample**, end L58 (64,104), the model's end; **294/294 sampled positions equal** |
| OFF (control) | `ea358a138d43`, 1530 t, model 1 h (t863) | finished 1530/1530; **`hits` 1 from tick 864** (the counter is back to 0 by the end); 306/306 positions equal |

- So the billed swipe is real on the game, and the new plan's absence of it is real too.

**The page sweep** (`probe-seedling-divergence-sweep.mjs --mode=inv --page=seedling_bot_ap_p4g --page-legs=1`, the CI defaults): every leg
whose level is L57 or L89, by key, OFF and `--solver-env=SEEDLING_TENTACLE_HITLESS_GRID=1` (`sweep/compare.txt`).
- The container restarted during the ON arm. Its last 3 legs were re-run by key on a fresh server.
- **Results:** 0 room hits on every leg in both arms. 9/11 are identical in end and plan ticks.
- **473**'s second plan is 259 t OFF and 258 t ON. This is page timing: the ON page cut its continuation request one tick later
  (prefix 1821 vs 1822). Each captured request answers the same under both switches (`cb0a21e13142` / `00de0541cc35`).
- **685** (L89) ends `crossed` OFF and `done` ON, with the same 20 t plan. L89 holds no beast, so the switch cannot reach it.
- **Every L57 leg arrives at the fresh page's draw state 41952357.** There, both arrivals have hitless variants (pit: 0 and 4;
  door: all five), so the grid is never asked.

## 8. Census: which seed-1 divergence-sweep legs (by key) the change can move, and why

- **What the switch can move:** only the `tentaclebeast` verb, which is L57's fight. It acts only at a draw state where all five
  variants take a hit.
- The leg list at this head is `seedling-divergence-legs.mjs --presets=seedling_playthrough`, 915 legs. It holds **4 legs on
  L57**:
  - 473 `level_57 <- in_pit_L56_6_10 -> exit:out_tentaclebeast_80_48`;
  - 474 `level_57 <- in_pit_L56_6_10 -> location:Level 057 - Tentacled Beast`;
  - 475 `level_57 <- in_L58_48_112 -> exit:out_tentaclebeast_80_48`;
  - 476 `level_57 <- in_L58_48_112 -> location:Level 057 - Tentacled Beast`.
- On the seed-1 sweep (`--page-legs=1`, fresh pages), these arrive at draw state 41952357, which is hitless (§7). So **no seed-1
  sweep leg moves**, measured.
- The 7 L89 legs (685–691) cannot reach the verb.
- **Survey `--through=end`:** 250/250 steps are identical OFF vs ON (every field but `ms`). L57's step 110 uses the route's seed
  418414780, where all five variants are hitless, and it answers 1389 t, 0 h in both arms. **No step gains a hit.**
  - The survey's existing hits are the same in both arms: step 24 (L16, 1 h) and steps 202 and 220 (L82, 2 h each).
- **Where it does move:** the whole-game walk's L57 arrival. That arrival's draw state depends on the walk (A1 drew a hit state;
  N1/L1/P1 did not), and about 1.8 % of nearby states are hit states.

## 9. What the brief got wrong (measured)

- **"Level 089 - Feather, goal `wasm-exit-57` (the L89 → L57 exit)".** Entry 24 is *routing to* the L89 Feather. The request
  `wasm-exit-57` is solved **in L57**: its boot is L57 (96,160), and its goal is clear-tag {57,0} on `tentaclebeast@80,48`, then the
  mouth exit to L58. The hit is the Tentacled Beast's swipe.
- **"Seam band: shift the arrival around … (the 16-seam method)".** The clock seam does not move this fight: 101 shifts give
  one answer. The axis that moves it is the arrival's **draw state**, and I measured a 1025-state band on that axis instead.
- **"the clean arrival's `9a2dd6e53352` for contrast".** It cannot be recovered. Those runs' 24:3 requests are not on file, and
  the answer is in neither band (§3).
- **"did HSB / HPR / hit-avoid try".** Hit-avoid tried (2 delays, cut at the window). HSB is OFF at base, `skipped` under ALL+,
  and when it did run in re-measure-12's env it kept the hit. HPR could not fire, because this was not a budget cut. None of the
  three can change a draw-stream fight.
- **"A1's 24:3 hit is arrival-dependent, identical under base".** Confirmed. It also happened in **re-measure-12's A1**, at the
  same request and the same answer, so it is not a re-measure-13 one-off.

## 10. Residue and hand-overs

1. **The cause behind the grid** is the policy's `stepOutKey` (`tentacleBeastPolicy.js`). It ignores walls, and its "hold"
   spot can be the room's floor (§4). A wall-aware step-out is the root fix. It is the solver's own policy, not one of
   fidelity's files, but it would change every fight's play when ON and needs its own band. **Proposed as a follow-up**, not
   done here.
2. **Fruitless states exist.** At the committed door staging at seed 35, no row of the 128-row grid is hitless: the swipe at
   t169 comes during the approach. ON leaves the hit there, as OFF does.
   - None of the 18 band hit states was fruitless.
   - If a refusal is ever wanted at such a state, that is a ruling on `tentacleHitlessFirst`'s "hit stays acceptable", which
     belongs to fidelity.
3. **Owed for a landing:**
   - a dispatched train-tier run at the tip (`unittests_frontend.yml -f train_only=true`);
   - the CI suite number at the pushed SHA.
4. Cleanup is done: the scratch base worktree used for the base md5 was removed (`git worktree remove`), and the dev server this
   session started on :8000 was stopped by its PID. The head md5 was re-measured at `8308c1be83`: `391322d681b7aa0229d94b3f6906d024`.
