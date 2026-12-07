# seedling-hammer-l101-axe — the L101 spinning-axe wall

Slice `seedling-hammer-l101-axe` (planner `seedling-hammer-phase-planning-23`). ⚖ The user approved it on 2026-12-06: *"L101 axe wall (Recommended)"*. The brief: measure first, and land any change behind a switch that stays OFF. Landing needs the user's own OK, bound to the SHA.

## 1. Start SHA, head, branch

- **Start (base):** `hammer-stack-off7` @ `23865d97a0d011dbb13f05e2002512b58222e167`
- **Branch:** `claude/seedling-l101-axe-wall-ckk6uj` (off the base, not rebased)
- **Commits:**
  - `de0e1a53`: steps 1–2, the evidence (reproduction and game witness)
  - `c4df36d131`: the switch (OFF) and its rows
  - `2d5c0504`: the census
  - then this report
- **Head:** this report's commit. The chat message names its SHA.
- **Planner follow-ups:** none arrived during the session.

## 2. The answer first

**The wall is which side of the hub the corridor takes. It is not the timing.** The new switch is **`AXE_TURN_SIDE`** (`SEEDLING_AXE_TURN_SIDE=1`, OFF by default).

- **The planner's corridor turns against the blade.** It takes the U over the hub of `spinningaxe@80,224`. That U turns round the hub against the blade's spin: −2.47 rad of walk against a blade turning +5°/tick. So the blade's angle relative to the walk turns by the walk's turn *plus* the blade's.
  - The solver's own walker finds **0 of 72 stalls clean** on that U. Stalls 0–17 meet the axe, and stalls 18+ meet the flyer's drop.
  - With the flyers removed, the U is still 0 of 72.
- **The U under the hub has the same length and turns with the blade.** It crosses clean at stalls 0–17 (18/72) with the solver's own walker.
  - The game crosses it hitless: **GAME YES ×2** at stall 0 and at stall 10.
  - The planner's U, as a control, is hit at t206 in both the model and the game.
- **ON, the leg is solved:**
  - The captured request (budget 2560) is **SOLVED** with answer `587f06255c5c`: **318 ticks, 0 hits, 0 deaths, ending in L102**.
  - It costs **work 22**. OFF refuses at work 798, and still refuses at budget 40960.
  - It needs **no switch of set A**: it solves at base + the switch, at set A + the switch, and at set A + `AXE_HUB_HUG` + the switch.
  - The solver's ON plan played on the wasm game is **GAME YES ×2**.
  - In the page sweep ON, the leg goes from **refused to done**: 318 t, 0 room hits, in L102.
- **OFF identity:** acceptance md5 `391322d681b7aa0229d94b3f6906d024` at both base and head.
- **The one thing to know first:** no rung varied the side of the hub.
  - The stall search, the hub-hug and AXETIMING all work on the planner's own side.
  - The bent-via search, which could have found the other side, asks 24 copies of the planner's corridor before the first turn-side via. Live, its 500-leg bound stopped it after 7 candidates, all on the planner's side.

## 3. The reproduction (measured)

**Capture.** A keyed page sweep (`probe-seedling-divergence-sweep.mjs --keys=<the leg> --capture-requests`) ran on `seedling_bot_ap_p4h`, mode bare, once with set A and once with set A + `AXE_HUB_HUG`.

- All 21 names of set A are in `SOLVER_ENV_NAMES` at the base.
- The leg made two requests:
  - request 0: budget 640;
  - request 1: budget 2560, the held retry.
- Both refused on the page.
- Evidence: `capture/req-A.jsonl.gz`, `capture/req-AH.jsonl.gz`, and the sweep rows `capture/sweep-*.jsonl.gz`.

**Node replay** (`tools/replay.mjs`; every replay equals the page's live work; outputs in `replay/`):

| request | env | result | work | answer |
|---|---|---|---|---|
| 0 (640) | base | refused: ladder EXHAUSTED on `spinningaxe@80,224` | 642 | `c7ae2af975bc` |
| 0 (640) | A | refused: `axe-dodge` deadline after 161 previews | 642 | `66b3fe20c6b4` |
| 0 (640) | A + HUB_HUG | refused: deadline after 632 previews, hub-hug 630 | 641 | `1e7726e3da8d` |
| 1 (2560) | base | refused: ladder EXHAUSTED | 798 | `71073139da78` |
| 1 (2560) | A | refused: ladder EXHAUSTED | 798 | `c3fce2dc38ad` |
| 1 (2560) | A, budget 40960 | **the same** refusal (not a budget question) | 798 | `c3fce2dc38ad` |
| 1 (2560) | A + HUB_HUG | refused | 1428 | `a12ce67d2dda` |

**The rung rows** of request 1 under set A. The probe names `spinningaxe@80,224` at (101.5,216.1), on update 206; the blade is 32 px long with rate −5.

- **avoid:** the danger-forbidden corridor still probes dangerous, because the blade is a disc and the rung avoids rects.
- **dodge / `axeStall`:** no stall of 1–71 at the doorstep (sample ~150) or at the 7 earlier offsets is clean (**286 previews**).
- **dodge / hub-hug** (with `AXE_HUB_HUG` set):
  - It pulled 1 point and tried entries 0, −2, 2, −4, 4 and 6, with stalls of 0–71 at each.
  - It found nothing clean in **630 previews**.
- **dodge / bent-via search:** "7 candidate corridor(s) previewed … 500 leg(s) of the 500 planned, 319 candidate(s) left unasked".
- **dodge / AXETIMING:** not asked: "this pass may not dash (`dashMode: none`)". The run has no sword and no dash.
- **shove-hazard:** no shield.
- **bait:** no stance in the leash of `flyer@120,240` pulls it through a kill region.

**The room.** L101 is 23×20 tiles. The axe's hub is at (88,232), in tile (5,14), at the middle of a 3×3 walkable pocket (tiles 4–6 × 13–15), which the walk enters from the east along row 15.

- The arrival is at (296,248). The aim is the stairs at (56,104), up column 4.
- The planner's corridor is `(104,248) (104,216) (72,216) (72,104) (56,104)`: the U over the hub.
- The other U is `(104,248) (72,248) (72,104) (56,104)`: the U under the hub. It has the same number of tiles.
- `axeLine` draws the blade at −rate·u degrees, so rate −5 turns it toward +screen-angle (y down).
  - The over-U's angle round the hub falls: −2.47 rad over its in-reach part. That is **against** the blade.
  - The under-U's angle rises. That is **with** the blade.

**The flyer** (`flyer@120,240`, a `Flyer`) starts at the doorstep and follows the player at about 0.7 px/tick. The player walks at about 1.17 px/tick. The flyer drops when its point is in the player's box (`Flyer.as`). It is the bound on long stalls:

- Every stall of 16 or more ticks at the doorstep is hit by its drop at t149–155.
- It is not the wall. Stalls 0–15 on the over-U are hit by the axe, flyers or not.

**Stall sweeps** (`tools/pw.mjs`: the solver's own `previewWalk` stalled at sample 130, and each candidate driven on a fresh run whose own hits are the verdict; `tools/cross.mjs`: a pass-through controller):

| corridor | walker | flyers | clean stalls of 0–71 |
|---|---|---|---|
| planner (over the hub) | solver, full stop | in | **0** (0–17 axe, 18–71 flyer drop) |
| planner (over the hub) | solver, pass-through | in | **0** |
| planner (over the hub) | controller | removed | **0** (axe at every stall) |
| under the hub | solver, full stop | in | **18** (0–17; 18+ flyer drop) |
| under the hub | solver, pass-through | in | **18** |
| under the hub | controller | removed | 38 (0–31, 66–71) |

**Why each rung misses** (numbers per rung):

- **`axeStall` (the AXE arm's stall search, 286 previews)** varies only time on the planner's corridor. That corridor turns against the blade, so no stall is clean, flyer or not.
- **`AXE_HUB_HUG` (630 previews)** pulls the over-U's interior bend toward the hub and walks it pass-through. That shortens the time in reach, but the turn keeps its sign. The L75 corridor it was built for turns *with* its blade.
- **AXETIMING (0 previews)** needs a dash and a sword. The run has neither.
- **The bent-via search (`deriveChaserDetour`)** is the only rung that could change the side:
  - Its via set plans one leg to every lattice cell of the room: 23 × 20 = 460 cells, 66 of them reachable. That leaves about 40 of the 500-leg bound for candidates.
  - It orders vias by planned length plus the straight line to the aim. A via near the arrival has the smallest straight-line remainder, so the vias along the planner's own row come first, and each of them yields the planner's corridor again.
  - Measured with `tools/detour.mjs` (planner options `{}`, so an approximation of the walk's own `solverPlanOpts`; outputs `replay/detour-order-*.txt`): the first turn-side corridor, through via (88,248), is candidate **#24**. Candidates 0–23 are all the planner's over-U.
  - Live, the search previewed **7** candidates before the leg bound: 7 previews and 500 legs, with 319 left unasked.

## 4. Design and change, OFF identity

**The switch:**

- **Name:** `AXE_TURN_SIDE` (`SEEDLING_AXE_TURN_SIDE=1`), new in `SOLVER_ENV_NAMES`, sorted between `AXE_TIMING_SWORD_SWAP` and `AXIS_STRIKE`.
- **Wrapper:** `withAxeTurnSide(enabled, fn)`. The default is `false` (`AXE_TURN_SIDE_DEFAULT`).
- **Thread:** it is read inside `solveSegment`'s AXE arm in solverBot, so it runs in the page's **solve worker** and in node. No main-thread mapper reads it. A page turns it on with `?seedlingSolverEnv=SEEDLING_AXE_TURN_SIDE=1`, or the sweep's `--solver-env=`.

**The code:**

- **New module `frontend/modules/seedlingDemo/axeTurnSide.js`.** Every piece is pure:
  - `bladeTurnSign(axe)`: the sign of −rate, matching `axeLine`. A row checks it against `axeLine` itself.
  - `axeTurn(from, wps, axe)`: the walk's signed, unwrapped turn round the hub. The polyline is sampled every 1 px, counting only steps inside the blade's length + 5 px.
  - `turnsAgainst` / `turnsWith`.
  - `viasNear(axes, pitch, cols, rows)`: the lattice cells inside the reach.
  - `turnSideCandidates({from, aim, corridor, axes, vias, plan})`: for each via, `plan(from, v) ++ plan(v, aim)` using the caller's planner. It keeps the corridors that turn **with** every hit blade, drops the planner's corridor and repeats, orders them by length (then the via's y, then x), and caps them at `maxCandidates` 8.
- **`solverBot.js`** gets:
  - one import line;
  - one block in the AXE arm, ahead of the hub-hug block. It runs only when `!timing?.crossing && !tripped && AXE_TURN_SIDE.enabled` and the planner's corridor `turnsAgainst` a hit axe.
    - Each candidate is certified by **the bent-via search's own certificate**. First the corridor is previewed as it stands (with `stopWhen` at a danger), and a clean walk becomes `dodge = {at: null, wps}`. Otherwise, if every danger it met is an axe, `axeStall(wps, h, AXE_DODGE_RUNG.detourOffsets)` searches its stalls.
    - The first certified candidate becomes the arm's `dodge`, and the existing dodge code drives it, exactly as a bent corridor is driven.
    - The `axe-dodge` deadline is asked before each candidate.
  - `!dodge &&` added to the hub-hug block's condition and to the `axeStall` call's condition.
  - one `; and round the other side of the hub (AXE_TURN_SIDE): …` clause appended to `dodgeWhy` when the rung was asked and certified none.
- **OFF:** `dodge` is still `null` at both guards and `turnWhy` is `null`, so the arm is byte-identical.
- **No single-game constants:** the module reads the probe's named axes (hub and rate), the corridor, the caller's planner, and `SPINNING_AXE.length`. No level, coordinate or class name appears in the logic.
- **Untouched:** `contactFidelity.js`, `levelRun.js`, `dangerMap.js`, `botDriverV*.js`, `flashPanel/*`, rules, AS3, wasm and gitlinks.

**OFF identity:** `node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum`

- **base** `23865d97a0`: `391322d681b7aa0229d94b3f6906d024`
- **head** `c4df36d131` (the switch): `391322d681b7aa0229d94b3f6906d024`. It was measured before the switch commit and again at the head.

**Regenerated:**

- `census-seedling-solver-surface.mjs --write`, then `--check` **GREEN** (382 rows).
- `generate-procgen-reference.mjs` (`--check`: all match).
- `generate-docs-index.mjs` (`--check`: current).
- No docs under `docs/json/developer/procgen/` were edited.

## 5. Rows and bounded vitest runs

**`frontend/modules/seedlingDemo/axeTurnSide.test.js`** (default tier, 8 tests):

- the switch is OFF by default and named once in `SOLVER_ENV_NAMES`;
- `withAxeTurnSide` sets and restores, including on a throw;
- `bladeTurnSign` agrees with `axeLine`, and is 0 for rate 0;
- `axeTurn` gives opposite signs for the over-U and the under-U, and 0 out of reach;
- `turnsAgainst` / `turnsWith` follow the blade's sense;
- `viasNear` keeps only cells inside the reach;
- `turnSideCandidates` keeps only with-the-turn corridors, never returns the planner's corridor or a repeat, orders them shortest first and respects the cap;
- the mirror case (the blade the other way).

**`frontend/modules/seedlingDemo/hammerAxeTurnSide.test.js`** (default tier, 3 tests, about 1 s per solve):

- **Fixture:** `fixtures/hammer-l101-axe/l101-leg-request.json.gz`, the captured request 1 unchanged (key, boot L101 (288,240), budget 2560, goal `wasm-exit-101`). No other switch is set.
- **OFF:** refused `71073139da78`; the message names `spinningaxe@80,224`; the arm is not asked.
- **ON:** solved `587f06255c5c`, work ≤ 2560, `{ticks: 318, hits: 0, deaths: 0, level: 102}` on a fresh replay. The counts are asked 1 and crossed 1, with the row `{via: (88,248), stall: {at: 150, ticks: 4}}`.

**Runs (bounded by path):**

| command | result |
|---|---|
| `npx vitest run frontend/modules/seedlingDemo/axeTurnSide.test.js frontend/modules/seedlingDemo/hammerAxeTurnSide.test.js frontend/modules/seedlingDemo/solverEnvChannel.test.js scripts/procgen/seedlingDivergenceSolverEnv.test.js frontend/modules/seedlingDemo/axeHubHug.test.js` | 5 files, 39 passed |
| `npx vitest run scripts/procgen/seedlingSolverSurface.test.js` | 1 file, 36 passed |

- No unfiltered vitest and no pytest were run.
- The suite number is CI's at the pushed SHA: `node scripts/procgen/ci-vitest-summary.mjs <sha>`. The push run for `c4df36d131` is `actions/runs/47759900077`.
- ⚠ **The train-tier dispatch is the planner's.** The slice touches solverBot, so its packet owes a dispatched train-tier run at the tip: `gh workflow run unittests_frontend.yml -R PeerInfinity/Archipelago-CC --ref claude/seedling-l101-axe-wall-ckk6uj -f train_only=true`. From this session the dispatch API answered **HTTP 403** ("Resource not accessible by integration").

## 6. Page play / game witness

All of this ran on the wasm page `seedling_bot_ap_p4h` in the headless logic-only channel, using the delivered level set, via `tools/play.mjs`. That script is axe-l75's player, with the verdict on reaching L102 and a Flyer/SpinningAxe body filter.

- The request's L101 record equals the delivered set's L101 (`tools/setcheck.mjs`, which ignores the record's own `level` key). Its L100 and L102 records differ only by that key in length.
- Each tape was played twice. Rows are in `game/*.game{1,2}.json`.

| tape | what | game | ticks | contact ticks | end |
|---|---|---|---|---|---|
| `l101-south-s0` | the under-U, solver walker, no stall | GAME YES ×2 | 360 | 0 | L102 (56,104) |
| `l101-south-s10` | the under-U, stall 10 | GAME YES ×2 | 366 | 0 | L102 (56,104) |
| `l101-north-s0-control` | the planner's over-U (the control) | hit ×2 | — | 19, first contact t206 at (104,216) | stayed in L101 |
| `solver-l101-turnside-on` | **the solver's ON plan** (`587f06255c5c`, 318 t + 20 idle) | **GAME YES ×2** | 338 | 0 | L102 (56,104) |

- The control's first contact is t206 in both the model and the game, and its end position is the same in both.
- **Page sweep ON** (§7): the leg is played by the page's own engine to `done`: 318 t, room hits max 0, the tapes `wasm-exit-101` then `wasm-hold-102`, and no divergences.

## 7. Census (by key)

**Leg list:** `node scripts/procgen/seedling-divergence-legs.mjs --out=…`, 896 legs (seed 1).

**Static census:** `leg-census.mjs`, output `leg-census.txt`. It covers the 87 legs whose level holds a spinning axe (the axe-l75 census's corridor: `planWaypoints`, the goal's teleporter allowed):

| class | legs | meaning |
|---|---|---|
| AGAINST | 2 | the corridor turns against a reached blade **and** a turn-side corridor exists (the switch's precondition) |
| against-nocand | 2 | against, but no turn-side corridor (the switch is asked and changes nothing) |
| with | 3 | the corridor enters a reach turning with the blade (the switch is not asked) |
| clear | 42 | the corridor never enters a reach |
| loc | 22 | location goal |
| noplan | 16 | the static plan fails |

- **AGAINST:**
  - `level_101__r4c2 <- in_L100_288_96 -> exit:out_stairsup_48_96`: turn −2.47 against blade +; 3 candidates, the first via (88,248), length 380.
  - `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64`: turn +3.14 against blade −; 3 candidates.
- **against-nocand:**
  - `level_61__r0c7 <- in_L60_160_80 -> exit:out_teleporter_112_0`
  - `level_71__r0c6 <- in_L80_32_0 -> exit:out_teleporter_96_0`
- **with:**
  - `level_61__r0c7 <- in_L62_48_304 -> exit:out_teleporter_0_160`
  - `level_71__r0c6 <- in_L75_64_224 -> exit:out_teleporter_224_304`
  - `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144`

**Page sweep, measured.** It covered those 7 keys plus L75's 2 legs (`sweep/keys.txt`, recipe `sweep/sweep.sh`) on `seedling_bot_ap_p4h`, mode bare, one page:

- OFF used `--solver-env=` set A; ON used set A + `SEEDLING_AXE_TURN_SIDE=1`. Every ON row is stamped with the switch.
- Rows are in `sweep/sweep-{off,on}.jsonl.gz`, and the comparison in `sweep/sweepcmp.txt`.

| leg (key) | OFF | ON |
|---|---|---|
| `level_61__r0c7 <- in_L60_160_80 -> exit:out_teleporter_112_0` | done, 448 t, 0 hits | same |
| `level_61__r0c7 <- in_L62_48_304 -> exit:out_teleporter_0_160` | done, 330 t, 0 hits | same |
| `level_71__r0c6 <- in_L75_64_224 -> exit:out_teleporter_224_304` | done, 415 t, 0 hits | same |
| `level_71__r0c6 <- in_L80_32_0 -> exit:out_teleporter_96_0` | done, 414 t, 0 hits | same |
| `level_75__r0c4 <- in_L74_16_144 -> exit:out_teleporter_64_0` | done, 7 t | same |
| `level_75__r13c3 <- in_L71_96_0 -> exit:out_teleporter_64_224` | done, 6 t | same |
| **`level_101__r4c2 <- in_L100_288_96 -> exit:out_stairsup_48_96`** | refused: ladder EXHAUSTED on `spinningaxe@80,224`, dodge 286 previews | **done, 318 t, 0 room hits, L102** |
| `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64` | refused at `beamtower@208,248` (PHASE arm, deadline) | same: the AXE arm is never reached, so the switch is not asked |
| `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144` | refused on `spinningaxe@112,144`, dodge 1027 previews | identical: its corridor turns with the blade, so the switch is not asked |

**The switch moves exactly one sweep leg's outcome:** the L101 leg, from refused to done.

⚠ **Caveat:** the two sweeps' seam times differ by 4–7 ticks per leg, and by about 325 on the L103 rows. That is page timing, plus the ON L101 leg playing out before them. Each row is therefore a separate arrival.

## 8. What the brief got wrong (measured)

- **"The new hub-hug rung finds no crossing there."** That is true, and it explains the 630 previews. But the hub-hug is the wrong family for this wall:
  - It moves the planner's bend toward the hub on the same side.
  - The wall is the side itself: the over-U turns against the blade, so no time shift and no pull can make it clean (0/72 with the flyers removed).
  - The fix is a different rung, not an extension of `AXE_HUB_HUG`. With `AXE_HUB_HUG` also ON, the turn-side rung is asked first and gives the same answer `587f06255c5c`.
- **"Note the flyer@120,240 and the missing sword/dash."**
  - The flyer is not the wall. It bounds stalls at 16–18 ticks or more (its drop), and the turn-side crossing needs a stall of 0–4.
  - The missing dash and sword only explain why AXETIMING is never asked. They do not explain the refusal: the solved plan is dashless and swordless.
- **Set A plays no part.** The request refuses at base exactly as under set A, and solves at base + the switch. The rows set no other switch.
- **"Replay: base, set A, set A + AXE_HUB_HUG."** Done (§3). Budget does not matter either: request 1 at 40960 refuses with the same answer at work 798.

## 9. Residue / hand-overs

- **Landing** needs the user's SHA-bound OK. The switch stays OFF.
- **Train-tier dispatch:** owed at the tip (§5), and the planner's to dispatch (HTTP 403 here).
- **`level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144`** refuses on `spinningaxe@112,144` with 1027 dodge previews, and its corridor already turns *with* the blade. It is a different axe question, and possibly the next wall. It was not diagnosed here.
- **`level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64`** is AGAINST on the static census, but it refuses at a beam tower before the AXE arm. If that tower is ever solved, this switch may be asked there next.
- **The bent-via search's ordering** (est = planned length + straight line home, and the via set planning a leg to every room cell before any candidate) wastes its bound on vias that yield the planner's corridor again. A dedupe of candidate corridors there would be a general fix of its own. It was not changed: the slice keeps its hunks local.
- **The static census uses planner options `{}`,** not the walk's `solverPlanOpts`, so it is an upper bound (as in axe-l75's census). The ON page sweep covered every AGAINST, against-nocand and with leg.
- **No whole-route walk** was run; the brief asks for none.
- **Cleanup:** the dev server this session started (`serve-nocache.py 8000`, PID 1155) was killed by its PID. The scratchpad holds the only other files.
