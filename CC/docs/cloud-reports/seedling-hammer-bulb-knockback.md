# seedling-hammer-bulb-knockback: the drop-kill veto steps the shield's knockback (`BULB_KNOCKBACK_REACH`, OFF)

## 1. Start, head, branch
- **Start (base):** `d98002615e` (`hammer-stack-off6`: main `5f60cde84c`, train 314, W69, plus eight OFF hammer switches).
- **Branch:** `claude/bulb-knockback-veto-reach-8n4d4r`.
- **Head:** the commit that carries this report. The code is in `ee94beea9e` (the switch) and `560136a0ba` (through the door: the rows, the census and the carry-OFF wrap).
- **Planner follow-ups:** none arrived, so I followed none.
- **Box:** a cloud container running Node 22. `session_bootstrap.sh --seedling` finished, and every submodule was initialised.

## 2. The answer first
- **The switch:** `SEEDLING_BULB_KNOCKBACK_REACH`, in `bulbPlacement.js` (`BULB_KNOCKBACK_REACH`, `withBulbKnockbackReach`, `steppedDropTileCandidates`, plus the instrument `BULB_KNOCKBACK_REACH_COUNTS`). It ships OFF and is listed in `SOLVER_ENV_NAMES`.
  - **It needs `REWIND_CARRY_DROP_KILL` ON to act on step 195.** With the carry OFF, the t286 rewind drops the veto, and the reach has nothing to widen after it.
- **It solves no step; 0 steps were newly solved, so there is no new tape to prove hitless.**
  - With carry and reach ON (BULB_SHOVE OFF), step 195 no longer has a press kill. 338 veto asks are refused *only* because of the stepped tiles.
  - The walk's own **dark-shield contact** then kills `bulb@48,112` at **t411** on **(1,7)** (`by: shield`). The step refuses from (2,7) with **0 hits**.
  - This is the bulb-rewind report's §3d, now made by a model and not by a radius hack.
- **The brief's premise, corrected (§8):** the press that killed at t395 was decided at **t393**. At that tick the Bulb was walking at 0.65 px/tick (v = (0.60,0.25)), so no velocity existed yet. The ~11 px came from **two shield bumps of force 5 inside the press window** (t394, t395).
  - So "use the body's current velocity" alone moves nothing. The reach has to step the **shield's shove**, and it does.
- **OFF identity:** the acceptance md5 is `391322d681b7aa0229d94b3f6906d024` at the base, at head OFF, at head ON, and at head ON+carry.
- **The one thing to know first:** the press veto is now right, but step 195 cannot be solved by vetoing. The shield kill comes from *contact*, and the AVOID rung already measured that no contact-free corridor exists while the Bulb is on the bridge (§4c). The hitless solve remains `BULB_SHOVE` (403 t, unchanged with this switch ON).

## 3. The reproduction (measured)
The harness is `seedling-hammer-bulb-knockback-evidence/t195.mjs`: the bulb-rewind slice's `t195.mjs` with the same fixture and goals, plus velocity in the trace and the instrument. All rows are in `t195-knockback-rows.txt`.

**(a) Carry ON, reach OFF (the defect).** The step refuses "(4,7) to (1,8)". The press kill is at t395 (`hits 2.5`), the drop is on (3,7) at t396, and lava lands at t422. Hits: 0.

The Bulb, from the refused tape (centre, velocity, hits; the player stands at about (71,119)):

| t | centre | v | hits |
|---|---|---|---|
| 392 | (69.0,120.4) | (0.50,−0.41) | 0.5 |
| 393 | (69.4,120.2) | (0.60,0.25) | 0.5 |
| 394 | (69.7,120.4) | **(−3.83,2.07)** | 0.5 |
| 395 | (66.1,121.4) | **(−7.60,3.16)** | 2.5, dying |
| 396 | (58.8,121.4) | (−6.72,2.42) | dying, "drop" on (3,7) |

- The velocity jumps by about 4.4 px/tick at t394, then again at t395 (|v| ≈ 8.2, which is 4.35 − 0.25 friction + 5). Those are two `Player.shieldBump`s of `SHIELD_FORCE` 5.
  - They take the plain arm, because the earlier 0.5 bump had armed the i-frame (`hitsTimer` 5 at t393).
- **When the press was decided.** I logged the veto asks temporarily, then reverted the log. The last asks for this body are at `ticksCompleted` **392** and **393**. At t393 the centre was (69.4,120.2), the player was at (71.4,119.5) and `hitsTimer` was 5, so the candidate set was **(4,7) alone**.
  - The killing press is the one committed at t393 (it landed at t395).
  - The velocity it could have read was walk drift (0.60,0.25). The shove did not exist yet; it is caused by the walk's own shield in the press window.

**(b) Carry OFF (any reach).** The press kill is at t353, unvetoed (the rewind dropped the needs), and the step refuses "(4,6) to (1,8)". With the reach ON here, 118 asks are flipped, but all of them come from policies built before the t286 rewind, which the rewind discards. The verdict is unchanged.

## 4. Design, change, OFF identity
**(a) The candidate tiles, stepped.** The bulb-placement header's own rule holds: "drop" begins on the tile under the centre where the update after the blow leaves the body.
- ON, `steppedDropTileCandidates(tag, x, y, {v, player, shielded})` steps the centre over the same `SLASH_HIT_TICKS + 2` ticks:
  - `applyFriction(v, DEFAULT_FRICTION)` (`Mobile.friction`);
  - then, when the run holds a shield (`run.progress('inventory').hasShield`) and the body's box meets the **shield envelope** at the deciding player (`pressKillGuards.SHIELD_ENVELOPE`, every box `playerShieldRect` places), one shove `enemyKnockbackV(body, v, SHIELD_FORCE, player)`;
  - then the move.
- Each stepped centre is grown by `k · speed` after `k` ticks. That is the chase slack, the same allowance today's box gives.
- **The tile set is today's walk-speed set first, then the stepped extras.** So a veto today's set already gives is the same verdict, and ON never asks fewer tiles.
- **The velocity is the row's own `vx`/`vy` if it carries them.** Otherwise it is `run.entities('chasers')`'s `v` for that id, used only when the row is that body now (same centre). A forecast row of a later tick gets zero; its shove is still stepped.
- **Conservative readings, named in the code:** the player is held where it decides, and a shove is assumed on every tick the boxes meet (the `v.length > 0` gate and the facing are not read).
- **No single-game constant:** the logic reads no level, coordinate or class. Force, friction, envelope, box and speed all come from the model's own exports.

**(b) The shove reproduces the game.** Asked at t393's reading, the stepped path is shoved at k=1 and k=2, then coasts, matching the game's two bumps. It places the centre at about 65.0 then 56.3 against the game's 66.1 and 58.8, so it reaches (3,7) and (2,7). The unit rows pin the shove's arithmetic (§5).

**(c) The shield-bump kill (`by: shield` on (1,7)): how it would be vetoed, and why it is not built here.**
- **It is not a press.** `Player.shieldBump` hits every body the moving shield's box touches. With the dark shield and `hitsTimer <= 0`, that is `Enemy.hit(5, p, 0.5, "Shield")`, and a Bulb at 0.5 hits dies.
- **No strike policy decides it.** The veto's shape (refuse this press) cannot reach it. Only the walk's path does, by touching the body.
- **Vetoing it means forbidding contact with that body while the kill would be placed on a needed tile.** That is exactly the AVOID rung's question, and AVOID already refused it on this step at t286: "no admissible corridor with the danger map's 1 volume(s) forbidden — no walkable tile path in level 74 from tile (3,2) to (1,9)" (the refusal's `rows`).
  - So a shield-kill veto would turn step 195 into an earlier, honest refusal, never a solve. The hitless solves either move the body off the bridge (BULB_SHOVE) or lure it off (the KILL stance search, which found no qualifying stance here).
- **Where it belongs, as a hand-over (§9):** in the walk's forecast/danger union, not in `bulbPlacement`'s press veto. The forecast's `shieldBumpLedger` already reports `killed`. A walk whose forecast kills a drop-death body by shield or suit, with its drop tile (this switch's stepped set) needed, would be refused like a forecast hit.
  - That is a `solverBot` walk-admission change, larger than "new functions + one call site", so I did not build it.

**(d) Files.**
- `bulbPlacement.js`: new exports, plus one branch in `dropKillVetoFor`'s candidate loop.
- `solverView.js`: one line, `enemyKnockbackV` and `SHIELD_FORCE` added to the door's existing `bobBossFight.js` export.
- `solverEnvChannel.js`: the name, in sorted position.
- **No `solverBot.js` hunk.**
- **Thread:** the veto runs inside the strike policy built by `solveSegment`, i.e. the page's **solve worker** and node. No main-thread mapper reads it. Page wiring: `?seedlingSolverEnv=SEEDLING_BULB_KNOCKBACK_REACH=1;SEEDLING_REWIND_CARRY_DROP_KILL=1`.

**(e) OFF identity.** `node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum` (`acceptance-md5.txt`):

| tree | md5 |
|---|---|
| base `d98002615e` (the two files checked out at base) | `391322d681b7aa0229d94b3f6906d024` |
| head, OFF | `391322d681b7aa0229d94b3f6906d024` |
| head, `SEEDLING_BULB_KNOCKBACK_REACH=1` | `391322d681b7aa0229d94b3f6906d024` |
| head, reach + `SEEDLING_REWIND_CARRY_DROP_KILL=1` | `391322d681b7aa0229d94b3f6906d024` |

## 5. Rows and bounded vitest
**`hammerBulbKnockbackReach.test.js`** (new; 8 tests, about 13 s):
1. The switch ships OFF, the env name is on the channel, and the wrapper restores the previous value.
2. A body at rest with no shield asks exactly today's tiles (three positions).
3. A shielded player touching a body shoves it by `enemyKnockbackV(…, SHIELD_FORCE, player)` at k=1. The set is a strict superset of today's, and with no shield it is today's set.
4. A moving body coasts along its velocity under friction.
5. **Step 195, carry ON, reach OFF (control):** press kill at t395, lava on (3,7), refused "(4,7) to (1,8)", 0 hits, 0 reach asks.
6. **Carry ON, reach ON:** no press kill. Shield kill at t411, lava on (1,7), refused "(2,7) to (1,8)", 0 hits. `asks` 8956, `flipped` 338, and every flipped row is `bulb@48,112` needing the exit (16,144).
7. **Carry OFF, reach ON:** press kill at t353, refused "(4,6) to (1,8)". The reach is inert after the rewind.
8. **BULB_SHOVE ON, reach and carry ON:** solved in 403 t, 0 hits, L75, no Bulb kill or lava, 0 flipped.

**`hammerBulbShove.test.js`:** its carry-OFF rows (the OFF row, the delivered row's OFF half, and both halves of the Shield ×1 control) are now held in `withRewindCarryDropKill(false, …)` (the bulb-rewind report's §9 hand-over).

**Bounded vitest:**

The set was every default-tier `seedlingDemo/*.test.js` naming `bulbPlacement` or `rewind` (10 files, found by `grep -al`: `capabilityPlumbing`, `fidelityBulbPlacement`, `hammerApitemStartWait`, `hammerBulbKnockbackReach`, `hammerBulbShove`, `hammerFightFallback`, `hammerNewLocks`, `hammerOppPressFallback`, `hammerRewindCarry`, `pressKillStartWait`), plus `solverEnvChannel.test.js` and `scripts/procgen/seedlingSolverSurface.test.js`.
- **No env:** 12 files, 138 passed and 1 failed. The failure was `seedlingSolverSurface`'s progress-fold mutant (c), which pins the files the `run:progress` row names. `bulbPlacement.js` is now one of them, so I updated the pin (`88fa1a93c2`). Re-run: **36 passed**. The other 11 files: 103 tests passed.
- **Six-file env set** (`hammerBulbShove`, `fidelityBulbPlacement`, `fidelityBulb`, `hammerRewindCarry`, `hammerFightFallback`, `hammerBulbKnockbackReach`):
  - `SEEDLING_REWIND_CARRY_DROP_KILL=1`: **6 files, 53 passed.** The wrapped `hammerBulbShove` rows now hold; the bulb-rewind report measured 3 red there.
  - `SEEDLING_BULB_KNOCKBACK_REACH=1`: 53 tests, **1 failed**: `hammerRewindCarry`'s "ON: … the veto holds the press until t395". That press is the one this switch removes (§9 hand-over).
  - Both ON: the same, 1 failed of 53, the same row.

**Generated and checked:**
- `census-seedling-solver-surface.mjs --write` then `--check`: **GREEN, 378 rows.**
  - My first draft imported `bobBossFight.js`/`chasers.js` directly and read `run.chasers`/`run.inventory`, and the census refused it (door + fold). It now goes through `solverView` and the folded queries.
  - The two new import rows (`enemyKnockbackV`: physics/function; `SHIELD_FORCE`: seedling/constant) are classified.
- `generate-procgen-reference.mjs` and `generate-docs-index.mjs`: no diff. No docs were edited.

## 6. Page play / game witness
None. No step is newly solved, so there is no new tape to witness hitless. With BULB_SHOVE ON the tapes are the bulb-shove slice's: 403 t on the survey set, and 368 t on the delivered set (GAME YES ×2 in that report). Both are reproduced here with this switch ON (`t195-knockback-rows.txt`), so that witness stands.

## 7. Census
**(a) The survey set on the Bulb levels** (`--through=end --only=194,195,199,203`; `survey-bulb-levels.tsv`).
- The instrument counts per child process, via `NODE_OPTIONS=--import reachlog.mjs`.
- ⚠ A plain `--import` counts nothing, because the survey runs each step in a child process.

| set | step (level) | verdict | asks / widened / flipped |
|---|---|---|---|
| OFF | 194 (L73) / 195 (L74) / 199 (L77) / 203 (L77) | SOLVED 119 / REFUSED (4,6) / REFUSED (1,2) / SOLVED 491 | (not computed OFF) |
| reach | 194 / 195 / 199 / 203 | same as OFF | 67/0/0 · 2849/839/118 · 0 · 0 |
| reach + carry | 194 / 195 / 199 / 203 | SOLVED 119 / **REFUSED (2,7)** / REFUSED (1,2) / SOLVED 491 | 67/0/0 · 8956/2278/338 · 0 · 0 |

- On the survey set, **only step 195 has a body whose knockback carries its drop tile out of today's set**.
  - Step 194 (L73, `bulb@80,80`) is asked 67 times and never widened (no shield contact, no velocity).
  - Steps 199 and 203 (L77) never ask.
- **Delivered set (the GAME page), step 195:** reach alone 343 flipped, verdict unchanged (press at t291). With reach + carry, 743 flipped; it refuses in the KILL dwell, as the carry alone already does.

**(b) Which seed-1 divergence-sweep legs (by key) it can move.** A decision moves only where all of these hold:
- a drop-death body is asked;
- the run holds a shield, and the body is in the envelope (or moving) during a press window;
- an added tile is needed;
- for any segment that rewinds, the carry is ON.

Among the 8 Bulb legs of the bulb-shove slice's `leg-census.txt`, only these show that walk (collect the Darkshield, then cross the bridge with the Bulb there):
- the two **L74 exit legs**: `level_74__r8c1 <- in_L75_64_0 -> exit:out_teleporter_16_144` and `level_74__r8c18 <- in_L73_64_0 -> exit:out_teleporter_288_144`;
- possibly the two L74 Darkshield legs (`level_74__r2c2 <- … -> location:Level 074 - Darkshield`). Those legs end before the bridge, and the survey's step 195 Darkshield half asked no widened tile before t286 that moved a verdict.

The L73 legs (`level_73__r0c4 <- in_L74_288_144 -> exit:out_teleporter_64_0`, `level_73__r8c2 <- in_L72_176_0 -> exit:out_teleporter_32_144`) and the L77 legs (`level_77__r2c0 …`, `level_77__r18c6 …`) did not widen on the survey sample.

**I did not run the sweep itself (browser + wasm).**

## 8. What the brief got wrong (measured)
- **"The model already knows the Bulb's velocity after a bump" / "candidate tiles from the body's actual state (position + current velocity)":** at the decision (t393) there was no bump velocity yet; v was (0.60,0.25), walk drift (§3a). The bumps came at t394 and t395, inside the press window, from the walk's own moving shield.
  - So velocity alone moves nothing on step 195. The candidate set has to **step the shove** (force 5, away from the player, while the boxes meet). It does, with the model's own `enemyKnockbackV` and `SHIELD_ENVELOPE`.
  - `bodyVelocity` is still read, for a body already flung.
- **"Fixing this would make the rewind carry actually solve step 195 without BULB_SHOVE":** it does not. The fix stops the presses (338 flipped asks), and the contact kill takes their place (§4c), exactly as the bulb-rewind report's §3d radius experiment showed. The brief's own Background says as much.
- **"(t394 (69.7,120.4) → t396 (58.8,121.4))":** right, measured again, and t395 (66.1,121.4) is the second bump.

## 9. Residue and hand-overs
- **Shield/suit contact kill of a drop-death body (not built):** a walk-admission veto in `solverBot`'s forecast or danger union (§4c). On seed 1 it can only turn step 195 into an earlier honest refusal, because AVOID proves no contact-free corridor exists.
  - Row: the survey set, carry and reach ON, `by: shield` at t411, drop on (1,7) at t412, lava at t438.
- **`hammerRewindCarry.test.js` under this switch (a hand-over to the re-merge):** its ON row pins the t395 press kill, which this switch removes. With `SEEDLING_BULB_KNOCKBACK_REACH=1` in the env it goes red (measured: 1 failed of 53 in the six-file set). It needs `withBulbKnockbackReach(false, …)` around that row, or the reach-ON text, if both switches ever run in one env. I did not edit it (that slice's file; the brief named only `hammerBulbShove`).
- **Conservative readings** (the player held still, a shove on every touch): they can veto a press that the game would let through. On the measured set, the only flips are step 195's, where both the walk-speed press and the stepped one end in a Bulb death on the bridge. An exact reading would need the press window's own player path.
- **Not run:** the divergence sweep (browser + wasm), a whole-game walk, and the train tier (no solverBot/hammer pin moved; the touched paths have no train files of their own).
- **Landing:** the switch is OFF and the acceptance is byte-identical even ON. ON, it moves no seed-1 survey verdict, only step 195's refusal text and its killer. Landing needs the user's SHA-bound OK (the planner asks).

Evidence (`seedling-hammer-bulb-knockback-evidence/`):
- `t195.mjs` (run from the repo root; `DELIVERED=1` for the GAME page's set, `TRACE=1` for the Bulb trace from t370), with its output in `t195-knockback-rows.txt` (2 sets × 6 switch combinations);
- `reachlog.mjs` (the per-child instrument) and `survey-bulb-levels.tsv`;
- `acceptance-md5.txt`.
