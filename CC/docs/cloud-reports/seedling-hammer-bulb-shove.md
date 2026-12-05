# seedling-hammer-bulb-shove: the L74 Bulb shield shove (`BULB_SHOVE`, OFF)

## 1. Start, head, branch
- **Start (base):** `edcc82d8f5` (`origin/hammer-land-wba`: main dfcee4a2eb, train 298 W68, plus the WBA group, all OFF).
- **Branch:** `claude/seedling-bulb-shove-lure-cutp3s`.
- **Head:** the commit that carries this report. The code commits are `2393e44c` and `83e19c73`, plus the evidence and the delivered-set test row in this report's commit.
- **Planner follow-ups:** none arrived; I followed none.
- **Box:** a cloud container running Node 22. `session_bootstrap.sh --seedling` reported READY. Submodules: shared, bulletml-dodge, wasm `51e1e57a` and vendor/seedling `169247c4` are initialised.

## 2. The answer first
- **The switch:** `SEEDLING_BULB_SHOVE` (`bulbShove.js`: `BULB_SHOVE`, `withBulbShove`). It ships OFF. It is a new combat-ladder rung, **SHOVE-HAZARD**, asked just before BAIT.
- **Step 195** (L74: collect the Darkshield, then `teleporter@16,144` to L75):

  | | OFF (base) | ON |
  |---|---|---|
  | survey model | REFUSED (the refusal text is byte-identical to the END survey's) | **SOLVED, 403 t, 0 hits, 0 deaths, ends in L75** (`survey-seedling-route.mjs --through=end --only=195`) |
  | GAME page's own level set (delivered AP set) | REFUSED | **SOLVED, 368 t, 0 hits** |
  | that 368 t tape played on the GAME | — | **GAME YES on 2 of 2 fresh pages**: L75 (72,24), 0 hits, 0 contact ticks |

  The Bulb **drowns in the natural lava on tile (2,8)** and nothing is written. This is the rules-arc knockback witness's mechanism (021abdb `b-bulldoze-w.route-prefix`: the Bulb drowns at (35.8,131.7), also tile (2,8)). On the game the Bulb ends at (37.0,133.0)`X`, the model's position to 0.01 px.
- **OFF identity:** acceptance md5 `391322d681b7aa0229d94b3f6906d024` at the base and at head with the switch OFF.
- **The one thing to know first:** the brief's story ("an unplaced dark-shield bump kill writes (3,7)") is **wrong in its cause and right in its effect**.
  - The Bulb is killed by the solver's **own sword press**, during the KILL rung's dwell inside a BAIT walk. The drop-kill veto that exists to stop exactly this kill was **not on the run**.
  - `solveSegment`'s rewind (`rewind.to`, used by `stagedChaserHunt`) swaps `run` for a fresh fork view. It carries `SKIRTED` across, but **not `bulbPlacement`'s needs** (a WeakMap keyed by the old run).
  - Fixing that alone does not solve the step (§3c). That fix is reported as a hand-over (§9); it is not made here.

## 3. The reproduction (measured)
**(a) The request.**
- Remeasure-14 has no step-195 capture, so I fetched the END survey's own artifacts with `gh`: run 46804335823 (head `72d3c1d`), shard 11, row step 195.
- Its boot view is byte-identical to the knockback witness's `staging/survey-step-195-boot.json` and to the view my local survey writes.
- At the base, `node scripts/procgen/survey-seedling-route.mjs --through=end --only=195` gives:
  > REFUSED — `solverBot(survey-step-195): no corridor for goal reach-exit toward (24,136) in level 74. Obstacle: pickup:darkshield (darkshield@48,32). Strategy 'collect' failed to apply. Planner said: no walkable tile path in level 74 from tile (4,6) to (1,8). The two are in different connected components…`

  This is the survey's own text, word for word, with family `VERB-APPLY`.
- Under ALL+ (the 15 names) the refusal is the same. Every one of the 15 is still read at this base, and each defaults OFF. None is dropped.

**(b) Which families run, and how each refuses** (the ladder's own rows, `ladder-rows-base.txt`; a temporary env-gated log, reverted):
- The Darkshield is collected at t286. The exit walk's probe meets the Bulb, and **climb 1** runs:
  - **AVOID** refuses: the danger-forbidden corridor is "no walkable tile path (3,2)→(1,9)".
  - **TIME** refuses: "the aim is 116 px away", beyond `MOVER_RANGE` 48 px.
  - **BAIT** chooses stance (24,136), past the Bulb.
- The walk to that stance meets the Bulb again, and **climb 2** runs:
  - AVOID and TIME refuse.
  - BAIT refuses itself: `BAIT_REENTRY`.
  - **KILL**, the chaser arm, picks stance (72,104) (runners-up (72,120), (56,120), …). Along the way `stagedChaserHunt` rewinds the segment to t286, six times.
- The KILL dwell's sword press kills `bulb@48,112` at **t353** (`chaserKills`: `by: press, weapon: sword, hits 2`):
  - its drop starts at t354 on **tile (3,7)**;
  - **lava is written at t380**;
  - the body is removed at t407.
- BAIT's outer walk then re-plans from (4,6) and meets the separated components. `identifyAndSelect` finds only `pickup:darkshield` on the frontier, which gives the refusal in (a).

**(c) Why the veto missed, measured on the run object** (temporary instrumentation in `bulbPlacement.dropKillVetoFor`, reverted):
- `solveSegment` sets the needs at the goal (t286: the exit (16,144), aim (24,152)).
- The policies built after the t286 rewind (t315, t317) are built on the rewound view, which has **no needs entry**. The run that refuses is not the run that holds the needs (`same false`).
- With the needs carried across the rewind (a local experiment, not committed), the veto fires (VETO (3,7) at t317, then t359–367). But the step still refuses, for two more reasons:
  - **The veto under-reaches.** At t392–393 it clears a press because its candidate tile is only (4,7). It grows candidates by the Bulb's walk speed (`(SLASH_HIT_TICKS+2)·0.65`), not by knockback. The player walking west bumps the Bulb (a plain shield knockback; it was inside its i-frames) about 10 px in 3 ticks, and it drops on (3,7) at t396.
  - **The bump itself is unplaced.** With the veto widened by a tile (experiment), presses stop. The walk then shoves the Bulb west ahead of the player, and the **dark-shield bump kills it on (1,7)** at t411, the last cut cell. This is the brief's mechanism, and it is still a refusal.
- So making the kill a placed one needs three fixes (carry the needs, grow the veto by knockback, place the bump's kill), and even then it has no way out. The **shove into hazard is the smallest sufficient change**.
- The moving lure was not needed: the shove solves both the survey model and the delivered set.

## 4. Design and change; OFF identity
**`bulbShove.js` (new)** and **one call site in `solverBot.js`'s `climbLadderUnder`**, after `removable` is chosen and before BAIT (+52 lines in one hunk, plus 2 import lines). There are no other solverBot edits. `SOLVER_ENV_NAMES` gains `SEEDLING_BULB_SHOVE`.
- **Applicability** (`shoveInapplicable`): the run holds a shield; the body's class moves under a bump (`chaserKnocksBack`); and some tile within `reach` 2 of the body's tile is terrain that kills its class (`terrainKillsTag`, `Enemy.update`'s switch). No level, coordinate or class name is read.
- **Search** (`deriveHazardShove`):
  - Stances: "where it stands", then every planner-admitted tile centre within 2 of the body.
  - The fork walks to each stance **with no strike**. A press is what kills the Bulb in place, so the approach must not press.
  - From each stance it tries 8 held sets (the four facings and the four diagonals). Each is held until the body is dying, destroyed or gone (at most 120 t), then nothing is held until it is gone (at most 120 t).
  - A program is kept only when the fork had 0 hits, 0 deaths and no door crossed, the body is gone, and `planWaypoints` still plans the goal from the end. A death tile that cuts the way is therefore refused; a drowning writes nothing.
  - The shortest kept program is driven on the live run (`driveHazardShove`): keys onto `perTick`, `run.advance`. A hit, a door, or the body still present refuses by name.
- **Thread:** `solveSegment` only, i.e. the page's **solve worker** and node. No main-thread mapper reads it. The page wiring is `?seedlingSolverEnv=SEEDLING_BULB_SHOVE=1`.
- **OFF identity:** `node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum`

  | | md5 |
  |---|---|
  | base `edcc82d8f5` (tree reverted to the base) | `391322d681b7aa0229d94b3f6906d024` |
  | head, OFF | `391322d681b7aa0229d94b3f6906d024` |
  | head, ON | `9fa6fd02d0c47584c2dc8a6571f1c391` |

  ON moves exactly one acceptance row: generated `post-shield` seed 2 (water ×4). It is still certified, at the same 232→192 ticks and with the same requirement, but its 2-process tape hash moves `72725b5b…` → `ec1274c0…`. So the rung fired there and shoved a body into water (`acceptance-off-vs-on.diff`).

## 5. Rows and bounded vitest
`frontend/modules/seedlingDemo/hammerBulbShove.test.js` (7 rows). The fixture `fixtures/bulb-shove/survey-step-195-boot.json` is the survey's own boot view.
1. The switch ships OFF; the env and the channel name are set; `withBulbShove` works.
2. `PROGRAMS` holds the 8 distinct held sets.
3. `shoveInapplicable` names each refusal: no shield, no knockback, no killing tile near.
4. **OFF (RED at base):** step 195 refuses with the survey text; the rung is never asked.
5. **ON:** SOLVED, 403 t, 0 hits, 0 deaths, L75. The Bulb gets no kill row and no bulb event, `destroy` is set on tile (2,8), and the program is `left+down` from (72,104), 80 t, "drowned, nothing written".
6. **ON, delivered set** (the game page's): OFF refuses (4,6)→(1,9). ON gives 368 t and 0 hits; the Bulb is destroyed at (37.0,133.0), the GAME's position; the program is `left+down` from (72,88), 94 t.
7. **Control, where the Bulb must still be avoided:**
   - Setup: the same step with no shield staged, so the pickup grants Shield ×1.
   - The rung is asked and previews all 25 stances × 8 sets. Every one is hit or leaves the body alive, so it keeps nothing and drives nothing.
   - The step refuses with **the same message as OFF**.

Bounded vitest: every test file that names `bulbPlacement`, `bodyKillRegions` or `shieldBumpTouches` (`dangerMap.test.js`, `fidelityBulbPlacement.test.js`), plus `fidelityBulb.test.js`, `hammerBulbShove.test.js`, `solverEnvChannel.test.js` and `scripts/procgen/seedlingSolverSurface.test.js`.
- At head: **6 files, 135 tests, all pass**.
- The first five files also pass with `SEEDLING_BULB_SHOVE=1`: 5 files, 98 tests.

Generated and checked: `census-seedling-solver-surface.mjs --write` (375 rows; `bulbShove.js` is added to the stepper and `run:entities` rows) and `--check` are GREEN. `generate-procgen-reference.mjs` and `generate-docs-index.mjs` are current, with no change. No docs were edited.
- ⚠ The census test pins the files that read `run:progress`, so `bulbShove.js` takes the inventory from its caller rather than reading `run.progress` itself.

## 6. Game witness
`seedling-hammer-bulb-shove-evidence/play.mjs` is the witness's own `--play` loop, copied unchanged except for the tape input. It uses page `seedling_bot_ap_p4h`, the logic-only channel and the delivered level set. It took the box lock.

| tape | pages | verdict |
|---|---|---|
| `step-195-delivered-on` (the solver's 368 t, delivered set, ON) | 2 | **GAME YES ×2**: L75 (72,24), hits 0, 0 contact ticks; Bulb last seen `t327/t329 (37.0,133.0)X` |
| `survey-step-195-on` (the survey model's 403 t) | 2 | **GAME NO ×2**: contact at t349, (68,112), 1 hit; the Bulb ends alive at (56.2,119.9) |

- The GAME NO is a **staging difference, not a model miss**. The survey's level set treats the Darkshield as a vanilla pickup, so the model holds the **Dark Shield** from t286: a bump then deals 0.5 damage and opens i-frames.
- The logic-only page loads the delivered AP set, where the Darkshield is an AP item. With no server, the player keeps **Shield ×1**, as the witness's "route" holdings did.
- So the tape authored for the page's own set (row 6) is the one the page plays, and it is GAME YES. In a live AP walk the Dark Shield arrives asynchronously; that case was not witnessed (§9).

## 7. Census
**Survey sample, OFF vs ON** (`--through=end`, the default 120 s step timeout). Steps on every level the leg census flags: L5 (5), L40 (69, 99, 137, 139, 152, 169, 176), L65 (160, 185), L73 (194), L74 (195), L77 (199, 203).
- **Only step 195 moves** (REFUSED → SOLVED 403 t, 0 hits). Every other step keeps its verdict and tick count.
- Step 69 TIMEOUTs under both.
- Cost: steps 137 and 169 (L40) take +34% and +33% wall time ON (5448→7298 ms, 2466→3288 ms), so the rung is asked there and keeps nothing (`sx-off.log`, `sx-on.log`).

**Seed-1 divergence-sweep legs, static** (`leg-census.mjs` over `seedling-divergence-legs.mjs`'s 896 legs; `leg-census.txt`):
- **CAN MOVE: 64 legs.** A leg counts when its level holds a bump-moved body with a killing tile within 2 of its spawn, and the leg's inventory holds a Progressive Shield:
  - **L40: 50** (bobs beside water);
  - **L65: 7** (`bob@208,80`);
  - **L74: 4**: `level_74__r8c1 <- in_L75_64_0 -> exit:out_teleporter_16_144`, `level_74__r8c18 <- in_L73_64_0 -> exit:out_teleporter_288_144`, and the two `level_74__r2c2 … -> location:Level 074 - Darkshield`;
  - **L77: 2**: `level_77__r2c0 <- in_L76_304_112 -> exit:out_teleporter_0_32`, `level_77__r18c6 <- in_L78_256_0 -> exit:out_teleporter_96_304` (`bulb@80,72`);
  - **L5: 1**: `level_5__r1c1 <- in_L12_96_240 -> exit:out_stairsup_16_16`.
- **A Bulb, or a bump-moved body spawning in a 1-wide corridor cell: 71 legs.** The non-L40 ones:
  - the four L74 legs above (`bulb@48,112` [1-wide]);
  - L73 `level_73__r0c4 <- in_L74_288_144 -> exit:out_teleporter_64_0` and `level_73__r8c2 <- in_L72_176_0 -> exit:out_teleporter_32_144` (`bulb@80,80`);
  - the two L77 legs above;
  - L6 (bobs, 4 legs);
  - L100 `flyer@224,96` (2 legs);
  - L101 `flyer@120,240` (7 legs).
- This is a precondition count at spawn, not a sweep. Whether each moves is unmeasured; the sample above moved only step 195.

**⚖ Rule-K reach census** (`k-census.mjs`; `k-census.txt`):
- K guards only lavarunners on the delivered map: L72, L73, L74, L75, L77, L78, L80, L99. Lava does not kill a lavarunner; water and a pit do.
- **No K-guarded body has a killing tile within reach of its spawn**, so the rung cannot be asked for any of them at spawn.
- Level-wide, **only L80** holds terrain that kills a lavarunner: pits (1..4,15) and **(5,7)**. **(5,7) is Chebyshev 1 from L80's K cut cells**, among them `lavarunner@120,208`'s cut **(5,8)**.
- So a lavarunner chased to the (5,8) cut **can** meet the precondition, and a Shield ×1 shove into the (5,7) pit would pass K's cell without K's arm. That would be **solver ⊃ K** (a strict-direction disagreement, honesty-safe). It is unmeasured.
- Every K-dropped body (punchers, drills) is out: a puncher ignores knockback and a drill is not a transcribed chaser.
- No K and no rules change was made.

## 8. What the brief got wrong (measured)
- **"An unplaced bump kill writes (3,7)" is wrong at this base.** It was the solver's **sword press**, during KILL's dwell inside BAIT, unvetoed because the rewind dropped the drop-kill needs. The dark shield's bump kills it only once presses are vetoed (§3c), and then on (1,7), not (3,7). The separator (3,7) and its lava death are as the brief says.
- **The holdings:**
  - On the **survey model** the run holds the **Dark Shield** after t286, not "Shield ×1, no Dark Shield".
  - On the **game page's delivered set** it keeps Shield ×1.
  - The brief's "route's step-195 holdings (Shield ×1)" is the page's case.
- **"Re-run `replay/*.txt` at your base":** I re-ran A5 entry 39, request 4 (the L72 → L73 stop):
  - it reproduces, `ef8f6b452631` 3/3, under ALL+ and base;
  - it is unchanged with `SEEDLING_BULB_SHOVE=1` added (`replay/`).
  - The other 15 pairs (40 min each) were not re-run.
- **"Fetch step 195":** `gh` works in this box, so the request was fetched here and the planner fetch was not needed.

## 9. Residue and hand-overs
- **solverBot (a hand-over, not fixed: one switch, smallest change):**
  - `rewind.to` does not carry `bulbPlacement`'s drop-kill needs to the fork view, so the veto is silently off after any rewind.
  - Row: step 195 at base. Policies built at t315/t317 have `NEEDS.get(run) === undefined`, and the press at t353 kills on (3,7).
  - A one-line carry (`setDropKillNeeds(run, dropKillNeedsOf(was.run), …)`) restores the veto; measured in §3c.
- **`bulbPlacement.dropTileCandidates`** grows by walk speed only. A knocked-back body (here a plain shield bump during i-frames) leaves the candidate tile in 3 ticks: the veto cleared (4,7) at t392 and the Bulb dropped on (3,7) at t396. This is the veto's own reach, unchanged here.
- **Coverage:**
  - Stances are tile centres. The witness's Shield ×1 line walks x≈66, off that lattice, so the Shield ×1-from-boot control keeps nothing although the GAME has a line (021abdb `b-bulldoze-w.b44.*`).
  - An 8 px stance lattice would cost 4× the previews.
  - The moving lure (a no-item line) is not implemented.
- **Unwitnessed:** a live AP walk where the Dark Shield is granted at the pickup. The survey model's 403 t tape is GAME NO on the logic-only page because the page grants no Dark Shield.
- **Cost:** about 25 stances × 8 previews per ask, each a fork replay of the segment. Measured +33% on two L40 survey steps; not measured on a whole-game walk.
- **Not done:** a whole-game walk (the brief asks for none) and a divergence sweep (the census above is static).

Evidence (`seedling-hammer-bulb-shove-evidence/`):
- survey rows `s195-{base,allp,on}.row.json`;
- `ladder-rows-base.txt`;
- `acceptance-off-vs-on.diff`;
- `sx-{off,on}.log`;
- `k-census.{mjs,txt}` and `leg-census.{mjs,txt}`;
- `replay/`;
- `game/` (the two tapes, `play*.log`, the per-page JSON);
- probes `p195.mjs`, `t195.mjs`, `t195d.mjs` (read `.cache` / the fixture; run from the repo root).
