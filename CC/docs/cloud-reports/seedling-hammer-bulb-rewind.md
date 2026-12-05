# seedling-hammer-bulb-rewind: carry the drop-kill needs across the rewind (`REWIND_CARRY_DROP_KILL`, OFF)

## 1. Start, head, branch
- **Start (base):** `2506a1fd9b` (`hammer-stack-off4`: main `176ef1c2ae`, train 308, plus the five OFF hammer switches).
- **Branch:** `claude/seedling-bulb-rewind-carry-rizvc0`.
- **Head:** the commit that carries this report. The code is in `f9c021eb3f` (the switch) and `6f27807ad3` (the rows); the evidence is in `8f652b681a`.
- **Planner follow-ups:** none arrived, so I followed none.
- **Box:** a cloud container running Node 22. `session_bootstrap.sh --seedling` finished, and every non-wasm submodule was initialised (the wasm one too).

## 2. The answer first
- **The switch:** `SEEDLING_REWIND_CARRY_DROP_KILL` (`bulbPlacement.js`: `REWIND_CARRY_DROP_KILL`, `withRewindCarryDropKill`, `carryDropKillNeeds`). It ships OFF and is listed in `SOLVER_ENV_NAMES`.
  - ON, `solveSegment`'s `rewind.to` gives the fresh view the old view's drop-kill needs, the same way it already carries `SKIRTED`.
- **The defect is real, and it is reproduced at the base.** Step 195 has one rewind (t286) in the survey set. That rewind meets a view holding `["the exit (16,144)"]` and leaves the fresh view with **none** (`carried: false`).
  - The KILL dwell's sword press then kills `bulb@48,112` at **t353** with no veto, and its lava on **(3,7)** seals the exit.
- **The switch restores the veto, but it does not solve step 195** (as the bulb-shove report predicted). ON, all 6 rewinds carry the needs, and the veto holds the press off until **t395**. By then a shield bump has knocked the Bulb about 11 px west, beyond the veto's walk-speed reach (`dropTileCandidates`), so the press still drops it on (3,7). The step still refuses, now from tile (4,7) instead of (4,6). Hits are 0 in every case.
- **With BULB_SHOVE ON, the step solves the same with or without this switch:** 403 t, 0 hits, L75 on the survey set, and 368 t, 0 hits on the delivered set. No rewind runs there, so the carry has nothing to act on.
- **OFF identity:** the acceptance md5 is `391322d681b7aa0229d94b3f6906d024` at the base, at head OFF, and **also at head ON**. The acceptance roster never rewinds a view that holds needs.
- **The one thing to know first:** the carry is a correctness fix with **no seed-1 row it solves**. The veto it restores is still beaten by knockback the veto does not model (§3c). That is a separate change of a different shape, reported in §9 and not fixed here.

## 3. The reproduction (measured)
All rows come from `seedling-hammer-bulb-rewind-evidence/t195.mjs`, which uses the bulb-shove slice's fixture `fixtures/bulb-shove/survey-step-195-boot.json` and the same goals. The instrument is `REWIND_CARRY_COUNTS`, which records one row per rewind that met a view holding needs. The output is in `t195-rows.txt`.

**(a) The lost entry, at base behaviour (switch OFF).**

| set | rewinds | met needs | carried | outcome |
|---|---|---|---|---|
| survey (fixture) | 1 (t286) | 1: `the exit (16,144)` | **0** | REFUSED, VERB-APPLY: "no walkable tile path in level 74 from tile (4,6) to (1,8)" |
| delivered AP set (GAME page) | 1 (t236) | 1: `the exit (16,144)` | **0** | REFUSED, no-corridor: (24,152) |

- On the survey set, the replayed refused tape has `chaserKills`: `bulb@48,112` killed **by press, sword, t353**. It drops at t354 on tile (3,7), and lava is written at t380.
- On the delivered set it is killed **by press at t291**, drops on (3,7), and its lava seals the exit.
- The refused tape is the one the refusal carries, `e.perTick`.
- The policies built after the rewind call `dropKillVetoFor(run)` on the fresh view. `NEEDS.get(view)` is undefined there, so they get `null`, meaning no veto.

**(b) With the switch ON.**

| set | rewinds | carried | outcome |
|---|---|---|---|
| survey | 6 (all at t286) | **6** | REFUSED: "(4,7) to (1,8)". The kill is **by press at t395** (`hits: 2.5`, i.e. a 0.5 dark-shield bump first), drop on (3,7) at t396, lava at t422. 0 hits |
| delivered | 7 (all at t236) | **7** | REFUSED by the KILL dwell itself: "the dwell's condition (bulb@48,112 has left the world …)". The veto holds every press, so the Bulb never dies and nothing is written |

**(c) Why the veto still under-reaches on the survey set (measured on the refused ON tape).** Positions are the Bulb's centre:
- t392 (69.0,120.4) and t393 (69.4,120.2): normal walk drift, 0.35 px/tick.
- t394 (69.7,120.4), then t395 (66.1,121.4) dying, then t396 (58.8,121.4).
- The 11 px west in two ticks is velocity left by a shield bump. The killing press itself takes no knockback (`levelRun.js`, `enemyHit` reports `knockedBack: false` on the kill).
- `dropTileCandidates` grows the box by `(SLASH_HIT_TICKS + 2) * speed`, the walk speed. So when the press was decided, its candidate set was tile (4,7) alone, and (3,7) was never asked about.

**(d) The bulb-shove report's widening experiment, re-measured here.** This was a temporary env-read `+XWIDEN` px on that radius, reverted.
- With the carry ON and the radius widened by 8 px or 16 px, the presses stop.
- The walk's dark-shield bump then kills the Bulb (`by: shield`, t411) on **(1,7)**, and the step still refuses.
- This matches that report's §3c exactly.

## 4. Design, change, OFF identity
- **`bulbPlacement.js`** (+66 lines, new exports only):
  - `REWIND_CARRY_DROP_KILL` / `_DEFAULT` / `withRewindCarryDropKill`;
  - the instrument `REWIND_CARRY_COUNTS` / `resetRewindCarryCounts`;
  - `carryDropKillNeeds(from, to, t)`. When the switch is ON and `from` holds an entry, `to` gets a copy of its needs and **the same `planOpts`** with an **empty verdict cache**, a fresh entry like the one `setDropKillNeeds` builds.
  - `planOpts` is `solveSegment`'s closure `() => solverPlanOpts(run, senseContacts(run))`. It reads the segment's live `run` variable, so after the swap it already reads the new view. That is why the entry is carried rather than rebuilt through `dropKillNeedsOf` / `setDropKillNeeds`, which would need `planOpts` from the call site.
- **`solverBot.js`** (+3 lines, one hunk): the import, and one call `carryDropKillNeeds(was.run, run, t)` in `rewind.to`, beside the existing `SKIRTED` carry. No other solverBot line changed.
  - `undo()` needs nothing: it restores `was.run`, which still holds its entry.
- **`solverEnvChannel.js`:** `SEEDLING_REWIND_CARRY_DROP_KILL` added to `SOLVER_ENV_NAMES`, in sorted position.
- **Thread:** asked inside `solveSegment`, so it runs on the page's **solve worker** and in node. No main-thread mapper reads it. The page wiring is `?seedlingSolverEnv=SEEDLING_REWIND_CARRY_DROP_KILL=1`.
- **OFF:** only the instrument counts; nothing a solve reads changes.
- **No single-game constant.** The carry reads no level, coordinate or class.
- **Acceptance md5** (`node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum`, in `acceptance-md5.txt`):

  | tree | md5 |
  |---|---|
  | base `2506a1fd9b` (the three files checked out at base) | `391322d681b7aa0229d94b3f6906d024` |
  | head, OFF | `391322d681b7aa0229d94b3f6906d024` |
  | head, ON | `391322d681b7aa0229d94b3f6906d024` |

## 5. Rows and bounded vitest
**`frontend/modules/seedlingDemo/hammerRewindCarry.test.js`** (5 rows, about 12 s):
1. The switch ships OFF, the env name is on the worker channel, and `withRewindCarryDropKill` restores the previous value.
2. **Unit:** `carryDropKillNeeds` copies the entry only when ON, and only from a run that holds one. After it, `dropKillVetoFor(to)` is non-null when ON and null when OFF. The counts and rows are pinned.
3. **OFF (the defect):** step 195's one rewind row is `{t: 286, had: [exit], carried: false}`. The step refuses "(4,6) to (1,8)", the Bulb is killed by press at t353, and lava lands on (3,7).
4. **ON (the veto is present after the rewind):** 6 rows, all `carried: true`. The kill moves to t395 by press, still on (3,7), and the step refuses "(4,7) to (1,8)" with 0 hits. This row is RED at the base, where the module has no carry and the press lands at t353.
5. **BULB_SHOVE ON, carry OFF and ON:** both solve with 403 t, 0 hits, L75, no Bulb kill and no lava, and 0 rewinds.

**Bounded vitest.** The set is every test file that names `bulbPlacement` or `rewind` (18 files, found by `grep -al`), plus `solverEnvChannel.test.js`, `hammerBulbShove.test.js` and `scripts/procgen/seedlingSolverSurface.test.js`.
- The default-tier ones were run in one call: 16 files (the 14 non-train files of that set, plus `solverEnvChannel` and `hammerBulbShove`), **16 files passed**.
- `hammerRewindCarry` + `fidelityBulbPlacement` + `solverEnvChannel`: 3 files, **26 tests passed**.
- `seedlingSolverSurface.test.js`: **36 passed**.
- The four `*.train.test.js` files (`hammerBombPhase`, `hammerNewLocks`, `hammerOppFallbackHits`, `hammerPressKillStartWait`) ran under `vitest.train.config.js`: **4 files, 9 tests passed**.
- The 16 default-tier files were re-run in one call for a count: **16 files, 239 tests passed**.
- **Under `SEEDLING_REWIND_CARRY_DROP_KILL=1`**, I ran `fidelityBulbPlacement`, `hammerFightFallback` and `hammerBulbShove`: 31 tests, **28 passed and 3 failed, all three in `hammerBulbShove.test.js`.** Each pins step 195's carry-OFF refusal, which this switch exists to move (§3b), so these are expected interactions, not regressions:
  - the OFF row expects "(4,6) to (1,8)", and gets "(4,7) to (1,8)";
  - the delivered row's OFF half expects "(4,6) to (1,9)", and gets the KILL dwell's refusal;
  - the Shield ×1 control expects BULB_SHOVE ON and OFF to refuse with the same text. With the carry ON there is no lava seal, so both refuse with "the combat ladder is EXHAUSTED", and the ON text adds its `shove-hazard` rung row.

  I did not edit those rows; the file is the bulb-shove slice's (§9).

**Generated and checked:**
- `census-seedling-solver-surface.mjs --write`: 376 rows, "same", no diff. `--check` is GREEN.
- `generate-procgen-reference.mjs` and `generate-docs-index.mjs`: no diff.
- No docs were edited.

## 6. Page play / game witness
None. The switch solves no row, so there is no new tape to witness. With BULB_SHOVE ON, the delivered-set tape is the bulb-shove slice's 368 t, and its GAME YES ×2 is unchanged by this switch (row 5 above, delivered set in `t195-rows.txt`).

## 7. Census

**(a) Every per-run side table a rewind (the fresh view over a fresh inner run) can drop.** The tables were found with `grep -an "new WeakMap"`, plus `.get/.set/.has(run)` over `seedlingDemo/*.js`.

| table | keyed by | carried by `rewind.to` today | dropping it changes a decision? |
|---|---|---|---|
| `solverBot` `SKIRTED` | the view | **yes** (existing line) | yes (the proximity skirt). Already carried |
| `bulbPlacement` `NEEDS` | the view | **no** → **this switch** | **yes**: the drop-kill veto (§3) |
| `solverBot` `WALKABLE_CELLS_MEMO` | run | no | no. A memo checked against `world` identity + `opts` by value; a miss recomputes (only `PRESS_KILL_COST_COUNTS.cellsMiss` moves) |
| `solverBot` `CARRIED_LINES` | run | no | no. A memo checked the same way (world + bag by value) |
| `solverBot` `KEYLOCK_REACH_MEMO` | run | no | no. A memo keyed by tick, position, contacts and id |
| `dangerMap` `lightsForecasts` | run | no | no. A memo keyed by `ticksCompleted` + the fight's JSON state |
| `escapeCrossPassScope` `runs` | inner run | n/a: `forkRun` is `twoPassSolve`'s `runFor`, which `adopt`s every fork, and `innerOf` walks the view's prototype chain | no. The fresh inner is served |
| `jsRuntimeSolver` `forkRecs` | inner (fork) run | n/a: every fork is registered at build, and `out.liveRun` picks the rewound one | no |
| `PRESS_ADMISSIONS`, `KILL_ORDER_ADMISSIONS` | a `plans` array | n/a (not keyed by run) | no |
| `nextDoorAfter` | a refusal | n/a | no |
| `activators`, `groupFreeze`, `levelWorld`, `pressKillCost` `CELL_ROWS`, `solveAheadPredict` | world / record / cell list / request | n/a | no |

- No property is assigned onto the view inside `solveSegment` (`grep` for `run.<x> =` found none), so nothing else rides the view object.
- **Only `NEEDS` is a same-shape decision gap.** The rest are caches whose miss recomputes the same answer.

**(b) Which seed-1 divergence-sweep legs (by key) the change can move.**
- A decision can move only where the run holds needs (every segment with `bulbLive`), **and a drop-death body is in the room** (the veto returns null for every other class), **and the segment rewinds** before a press on it.
- Statically, the bulb-shove slice's `leg-census.txt` (896 legs) lists the legs whose level holds a Bulb. There are 8:
  - L74 `bulb@48,112`:
    - `level_74__r8c1 <- in_L75_64_0 -> exit:out_teleporter_16_144`
    - `level_74__r8c18 <- in_L73_64_0 -> exit:out_teleporter_288_144`
    - `level_74__r2c2 <- in_L75_64_0 ~> level_74__r8c1 -> location:Level 074 - Darkshield`
    - `level_74__r2c2 <- in_L73_64_0 ~> level_74__r8c18 -> location:Level 074 - Darkshield`
  - L73 `bulb@80,80`:
    - `level_73__r0c4 <- in_L74_288_144 -> exit:out_teleporter_64_0`
    - `level_73__r8c2 <- in_L72_176_0 -> exit:out_teleporter_32_144`
  - L77 `bulb@80,72`:
    - `level_77__r2c0 <- in_L76_304_112 -> exit:out_teleporter_0_32`
    - `level_77__r18c6 <- in_L78_256_0 -> exit:out_teleporter_96_304`
- **Measured on the END survey's steps on those levels** (194 L73, 195 L74, 199 L77, 203 L77; `--through=end --only=194,195,199,203`, OFF and ON). A temporary file log in `carryDropKillNeeds` (reverted) is in `xlog-{off,on}.txt`, and the verdicts are in `survey-l73-l74-l77-{off,on}.tsv`:
  - **only step 195 rewinds** (1× OFF, 6× ON, all at t286);
  - 194 (SOLVED 119 t), 199 (REFUSED, VERB-MISSING, the lavatrap) and 203 (SOLVED 491 t) never rewind, and their verdicts and ticks are identical;
  - step 195 keeps its family; only the refusal's start tile moves from (4,6) to (4,7).
- So among the sweep legs, the two **L74 exit legs** (`… -> exit:out_teleporter_16_144`, `… -> exit:out_teleporter_288_144`) are the ones whose walks match step 195's: collect the Darkshield, then cross the bridge with the Bulb.
- The L73/L77 legs can move only if their sweep segment rewinds, which the survey sample does not. The sweep itself (browser + wasm) was **not run**.

## 8. What the brief got wrong (measured)
- **"Policies built at t315/t317"** applies to the survey set; it is right there. On the delivered set the rewind is at t236 and the unvetoed press is at t291.
- **The "knocked-back body leaves the candidate tile in 3 ticks" mechanism:** on the ON tape, the body that leaves the veto's candidate box is moved by a **shield bump's residual velocity during the dying slide**. The kill press itself adds none. The candidates grow by walk speed only, so (3,7) is never asked about (§3c).
  - Widening the radius was measured (§3d) and moves the failure to an unplaced dark-shield bump kill on (1,7). So it is **not the same small change**, and it is not made here (§9).
- **"Step 195 under BULB_SHOVE ON with and without the switch":** identical, and for a structural reason: the shove rung runs before BAIT/KILL, so no rewind runs at all.

## 9. Residue and hand-overs
- **Veto reach (bulbPlacement, not fixed):**
  - `dropTileCandidates` should grow by the body's current velocity, or by the worst-case knockback a bump can add within `SLASH_HIT_TICKS + 2` when the player box can bump it. Today it grows by walk speed only.
  - Row: the survey set with the carry ON, press at t395, Bulb at (69.7,120.4) at t394, dying at (58.8,121.4) at t396, drop on (3,7).
  - Fixing it alone moves the death to the dark-shield bump on (1,7) (§3d). The step needs BULB_SHOVE in any case.
- **Unplaced bump kill (named in `bulbPlacement`'s header, unchanged):** the dark shield's bump is a kill the policy does not decide.
- **Delivered set, carry ON:** the KILL dwell now refuses honestly instead of sealing the exit. A different refusal with the same "no solve"; with BULB_SHOVE ON it solves.
- **`hammerBulbShove.test.js` under the carry (a hand-over to the re-merge):** three rows pin step 195's carry-OFF refusal text and go red with `SEEDLING_REWIND_CARRY_DROP_KILL=1` in the env (§5). If both switches are ever run together in one env (an ALL+ run), those rows need `withRewindCarryDropKill(false, …)` around their OFF halves, or the carry-ON text. That is a one-line wrap per row in that file.
- **Not run:** the divergence sweep (browser + wasm) and a whole-game walk (the brief asks for neither).
- **Landing:** the switch is OFF and the acceptance is byte-identical even ON. Turning it ON moves no seed-1 survey verdict, only step 195's refusal text. Landing needs the user's SHA-bound OK (the planner asks).

Evidence (`seedling-hammer-bulb-rewind-evidence/`):
- `t195.mjs` (run from the repo root; `DELIVERED=1` for the GAME page's set), with its output in `t195-rows.txt` (2 sets × 4 switch combinations);
- `survey-l73-l74-l77-{off,on}.tsv` and `xlog-{off,on}.txt`;
- `acceptance-md5.txt` (base, head OFF, head ON).
