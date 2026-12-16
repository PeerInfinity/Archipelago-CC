# Seedling hammer: series stand at L72 (`seedling-hammer-l72-series-stand`)

Branch `claude/seedling-hammer-l72-stand-tlrg7p` (the harness branch), reset to base `006188e50e` (main 47423cd6ee plus
the fidelity flip). Code tip `2042603cf9`, then this report in its own commit.

## Answer first

**The approved landing conditions** (⚖ the maintainer 2026-12-16):

| Condition | What I measured | Verdict |
|---|---|---|
| (1) No route in the test sweeps and surveys is lost | L72 345 asks: 0 lost at 2560 or 640. Room census: 0 steps lost. The 4.2 survey is identical. **But 2 default-tier rows are red:** `hammerDetourLazyVias`, arrival +16 on the L103 leg, with `DETOUR_LAZY_VIAS`. That switch is OFF by default (§5). | **Not met as the branch stands.** The planner (and the maintainer, via the planner) must decide. The `--through=end` survey and the CI sweeps are the planner's. |
| (2) No new hits | 0 new hits in every table here: L72 (4 arms), both L103 legs (defaults and set A), the room census, the cap legs. Every game witness: 0 hits. | **Met in node.** |
| (3) L102 and L104 solve at least as often as now | At this base's defaults, ON = OFF on both L103 legs, at all 180 phases. L104 leg: 22/180 hitless, the same 22 answers. L102 leg: 0/180 both. | **Met at defaults.** With off-default switch sets the first stop loses phases (§4). |
| (4) One browser game from a checkpoint gets past L72 | Not run here (it is the planner's). In node, the real game (p4h wasm) played 7 ON L72 plans: 0 hits, arrived in L73, the player equal to the model on every tick. | **Left to the planner.** |

**Losses with off-default switches.** The first-stop rule loses some L103 arrivals the old stop solved. This happens only with switch sets that are OFF by default. At default switches, the same phases refuse in both arms, so nothing is lost there.
- **L104 leg** (set A + `AXE_PARTIAL_STALL` + both switches): 58/90 → 65/90. It loses d=10 (and its twin, d=100). It gains d = 30 and 63–69. d=10 now refuses on `chaser:flyer@192,144`: the first stop leaves the player where the flyer can reach it.
- **L102 leg** (set A + `AXE_TURN_SIDE` + both switches): 60/90 → 57/90. It loses d = 1, 2, 3, 28, 52, 80, 85, 87, 88, all refusing at `spinningaxe@112,144` (28, 52 and 80 on the deadline). It gains d = 13, 22, 74, 75, 78, 79.
- **The red rows.** `DETOUR_LAZY_VIAS` at arrival +16 is the same mechanism on another switch set: it now refuses at `beamtower@208,248`, even with no budget. The `BEAM_WALL_LANE` +17 row from CI run 49750550560 is NOT a loss: it still solves hitless, by another plan, and I re-recorded it (`2042603cf9`, §5).
- **What would recover the loss.** A variant that drives to the LAST standable stop (scratch, not committed) keeps the +16 row. But it is worse everywhere else: L72 306 solved with **18 plans that take a hit**, and L102 set A 31/90 (§6). I kept the first stop. I did not tune either rule to keep these rows.

**Everything else:**
- L72 at 2560: 24 → 333 of 345 solved, all hitless.
- L72 at 640: 0 → 312 of 345 solved, all hitless.
- Acceptance md5 is the same OFF and ON: `391322d681b7aa0229d94b3f6906d024`.

## 1. What was built

- **Commit `baea208919` (code, switches still OFF).**
  - A series partial drives to the FIRST sample `i ≥ at + ticks` where all of these hold:
    - at least one other phase hazard has been crossed;
    - no phase hazard's reach covers `i`;
    - a real preview, `seriesStands(at, ticks, i)`, passes. It plays the same stall, lets go at `i` (`previewWalk`'s new `release: {at, ticks: PHASE_DODGE_RUNG.rest}`), and needs the player to come to rest within the rung's `rest` (12 ticks). The let-go tail must stay out of every phase hazard's reach, and every sample through the rest must probe clean (`probeSamples`, the same dangers as the walk, live bodies included). The resting tile must pass `plannerObstacleAt`.
  - Each such preview is asked at `phase-dodge` (`askPhase`) and counted (`PHASE_SERIES_PARTIAL_COUNTS.stops`).
  - Samples past the first unclean sample are never offered (`standsAt` returns null there).
- **`phaseSeriesPartialOf`** gains an optional `standsAt(i)` and walks forward from the first sample. With no `standsAt`, it is the shape test alone: the first gap.
- **`seriesScreenStop`** (the rest screen) calls `phaseSeriesPartialOf` without `standsAt`. It only asks whether a stop of that shape exists. `certified` then applies the full rule, previews included, before anything is kept. So the screen is never stricter than the drive. Giving the screen the previews too would charge each screened length a preview, which `PHASE_DODGE_ASK_PER_PREVIEW` exists to avoid.
- **Commit `4e72e27fe0`.** Both switches default ON. `=0` still turns each one off; the existing `with…` helpers are unchanged.
- **Commit `860641aac3`.** The train rows the new stop and defaults move (§5).
- **Commit `2042603cf9`.** The `BEAM_WALL_LANE` +17 row re-recorded (§5).
- **Commit `7b4329a693`.** The two owed small fixes: a `hammerWbaVerbHold.train.test.js` cost row (133 s, measured locally under load, so an upper bound), and the `lobberSeen` index assertion in `hammerF1Refusal.test.js`.

**Can the stopped player wait there?** The stop's preview steps the whole world, with live bodies in it, and every sample through the rest is probed against them. The next climb starts from the stop, sees every body, and prices any stall it needs with its own preview. If a live body can reach the spot and the climb cannot get away, the solve refuses and names the body. It does not ship a hit. L104 d=10 under set A is this case: it refuses on `chaser:flyer@192,144` (§4).

**The stop is tested by the model, not by a constant.** I also measured a mutant, `m2b`.
- `m2b` still runs (and pays for) the let-go preview, but accepts any stop where the let-go happened. It skips the rest, reach, probe and planner checks.
- It passes the committed fixture.
- On all 345 L72 asks at 2560 it is byte-identical to the tip: the same plans and the same work (§2). So on L72 the checks never reject a stop the shape test offers, and the fixture cannot show them necessary.
- I did not measure a constant "N free samples" variant on the 345. The prototype's planner found N = 3 and 6 equal on 12 asks.
- I kept the model test. It costs nothing on L72 beyond the preview. It is the rule the brief asked for, and it is what keeps a stop off a tile the planner cannot start from in a room where that matters.

## 2. L72: 345 asks

Arms: OFF = the base; ON = this tip's code with both switches ON.

| Arm | Budget | Solved | Hitless | With a hit | Refused | Work | Seconds |
|---|---|---|---|---|---|---|---|
| OFF | 2560 | 24 | 24 | 0 | 321 | 884,456 | 2,253 |
| ON | 2560 | 333 | 333 | 0 | 12 | 274,710 | 1,564 |
| OFF | 640 | 0 | 0 | 0 | 345 | 221,835 | 512 |
| ON | 640 | 312 | 312 | 0 | 33 | 181,826 | 1,534 |
| m2b: the let-go preview run, its checks skipped (scratch) | 2560 | 333 | 333 | 0 | 12 | 274,710 | 1,383 |
| last standable stop (scratch variant, §6) | 2560 | 306 | 288 | **18** | 39 | 384,811 | 1,287 |

- **Lost ON, or with a new hit ON:** none at either budget. 309 asks are gained at 2560 and 312 at 640.
- **Spread.** The solves cover 85 of the 90 clock phases (84 at 640). Plan lengths run 648 / 703 / 805 ticks (min / median / max). The most work any ON ask used is 1,905 units, under the 2,560 budget.
- **What stops the 12 misses at 2560:**

  | Phase (`clk % 90`) | Asks |
  |---|---|
  | 17 | G2/32 ×3 |
  | 33 | G3/20 |
  | 34 | G1/20, G3/20 |
  | 40 | G4/8 |
  | 41 | G2/8 ×3 |
  | 42 | G3/12 |
  | 57 | G4/0 |

  - These are EXHAUSTED, not deadline: the most any of them used is 1,894 units.
  - In the samples read (111813/G3, 110937/G4), the first stop is kept after the chain at (192,160). The next climb then meets the arm of the chain at (160,144) and the LavaRunner at (216,240) inside its leash, and no rung clears both.
  - Per-ask data: `-evidence/l72-345-asks.jsonl.gz`.

## 3. Default switches: the L103 legs and every phase room

**The 180-phase scans at this base's defaults**, page budgets 640 then 2560 (the earlier reports' method, `tools/phasesweep.mjs`):

| Leg | Arm | Solved | Hitless | Hit | Refused | Work |
|---|---|---|---|---|---|---|
| `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144` | OFF | 22 | 22 | 0 | 158 | 247,288 |
| | ON | 22 | 22 | 0 | 158 | 247,288 |
| | old stop, both switches ON | 22 | 22 | 0 | 158 | 247,288 |
| `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64` | OFF | 0 | 0 | 0 | 180 | 459,848 |
| | ON | 0 | 0 | 0 | 180 | 408,484 |
| | old stop, both switches ON | 0 | 0 | 0 | 180 | 352,072 |

- **L104 leg.** The 22 solves are d = 73–83 and 163–173 in every arm, with byte-identical answers. The other 158 refuse at `spinningaxe@112,144`.
- **L102 leg.** OFF refuses 178 at the beam on the deadline and 2 at the axe. ON gets past the beam in more phases and refuses 122 at the axe, 34 at the axe on the deadline, and 24 at the beam on the deadline.
- Per phase, none of these arms lost anything or gained a hit.
- **The other 7 legs of the l103-axe capture** (d 0–29, defaults, OFF vs ON): identical answers on all 7.

  | id | Solved |
  |---|---|
  | 491, 492, 574, 581, 593, 594 | 30 / 30 each |
  | 717 | 0 / 30 |

  The two L103 legs at d 0–29 (`cap8` = leg 733) are also identical.

**Every phase room.** The atlas rooms with a `lavachain` are L72, 75, 76, 78, 79 and 99. Those with a `beamtower` are L103, 104, 105, 107 and 108. I ran all 13 `--through=end` route-survey steps in them, OFF / ON / old stop:

| Step | Level | OFF | ON | Old stop, both ON |
|---|---|---|---|---|
| 193 | L72 | refused (LavaRunner) | **solved 706 t, 0 hits, L73** | refused (`lavachain@224,160`) |
| 196 | L75 | refused, axe at (81.4,135.8) | refused, axe at (85.8,136.3) | refused, axe at (104.4,167.8) |
| 198 | L76 | 496 t | 496 t | 496 t |
| 200 | L78 | refused | refused | refused |
| 201 | L79 | 97 t | 97 t | 97 t |
| 202 | L78 | 392 t | 392 t | 392 t |
| 204 | L76 | 434 t | 434 t | 434 t |
| 232 | L99 | refused | refused | refused |
| 236 | L103 | refused (beam) | refused (axe) | refused |
| 237 | L104 | 261 t | 261 t | 261 t |
| 238 | L105 | 413 t | 413 t | 413 t |
| 242 | L107 | refused | refused | refused |
| 243 | L108 | refused | refused | refused |

- Only step 193 changes its verdict, and it is gained. Steps 196 and 236 refuse at a different place. Nothing is lost.
- Every solved step replays with 0 hits.
- **Other rooms.** No other room can change. The PHASE arm, and so `release`, is reached only for a phase hazard; the 4.2 survey (no phase room) is byte-identical OFF vs ON (42/42).

## 4. Off-default switch sets: the L103 legs (90 distinct phases; d and d+90 behave the same)

These are the earlier `seedling-hammer-l104-cost` sets. Set A is that report's 21 switches. "base" means this base with both switches ON, i.e. the old stop.

| Leg | Env | base (old stop) | first stop (this tip) | Lost | Gained | New hits |
|---|---|---|---|---|---|---|
| L104 | set A + `AXE_PARTIAL_STALL` + both | 58/90 (= that report's 116/180) | 65/90 | d=10 | 30, 63–69 | 0 |
| L102 | set A + `AXE_TURN_SIDE` + both | 60/90 (= that report's 120/180) | 57/90 | d = 1, 2, 3, 85, 87, 88 (axe); 28, 52, 80 (axe, deadline) | 13, 22, 78 (were beam deadline); 74, 75, 79 | 0 |
| L104 | the same, last standable stop (scratch) | | 60/90 | vs first: 30–35 | vs first: 10 | 0 |
| L102 | the same, last standable stop (scratch) | | 31/90 | vs first: 26 phases | vs first: 1, 28, 85, 87, 88 | 0 |

- **Work** (sum over the 90 phases): L104 114,408 → 108,659; L102 116,424 → 147,770.
- **The same phases at default switches:**
  - L104 d=10 refuses at `spinningaxe@112,144` OFF and ON.
  - Every L102 phase refuses OFF and ON.
  - So no lost phase is a loss at defaults.
- **Why they are lost.** The first stop leaves the player at the first standable spot past the crossed chain or beam. That is earlier than the old stop. From there, the next climb meets the spinning axe at (112,144), or a flyer, at a different clock phase. Sometimes it cannot get past.

## 5. The tests

**New rows (default tier).** `hammerL72SeriesStand.test.js`, 6 rows, using the fixture `fixtures/hammer-l72-series-stand/l72-asks.jsonl.gz` (3 asks, 1.8 KB):
- `previewWalk` `release` rows;
- **(a) the glide**, 119089/G2/32: the old stop drives to upto 244 and exhausts ("every input from here is hit"); the new stop solves hitless;
- **(b) the long drive**, 108933/G1/18: the old stop ships 1 hit (the LavaRunner, upto 466); the new stop is hitless;
- **(c) the work limit**, 110970/G1/21: with per-preview OFF it refuses on the deadline; ON it solves.

**Mutants, each shown red:**
- m1 (the old last-gap stop): rows a, b and c go red.
- m3 (per-preview forced false): row c goes red.
- m2 (drop the let-go reach test) and m2b (first gap with no let-go preview) stay green on the fixture. §1 and §2 say what that means.

**Unit rows.**
- `phaseSeriesPartial.test.js`: the first stop (upto 25 → 13); `standsAt` order, abort, and cleared-before-stop; counts include `stops`; the default is ON.
- `phaseDodgeAskPerPreview.test.js`: the default is ON.

**Re-recorded.** These rows pinned the old stop's own answer:
- `hammerPhaseSeriesPartial.test.js` +40: hash 72be9edd2e07 → 5b98ead96ec9; 631 → 634 ticks; upto 323 → 305.
- `hammerPhaseDodgeAskPerPreview.test.js` +55: answer 13071f6b5adc → dac41437b376; 741 → 739 ticks.
- `hammerAxeDoorstepKeep.train.test.js` d=74 OFF: was "refused"; now "solves hitless into L104" (657 t). Its refusal was the old stop's own; at the base with series OFF it also solves.

**Wrapped with a switch OFF** (BEFORE rows, values unchanged):
- `fidelityMiscRes.test.js` solve637: `withPhaseDodgeAskPerPreview(false)`.
- `fidelitySpinningAxe.test.js` D2: `withPhaseSeriesPartial(false)`. ON, that axe refuses at update 222 instead of 160.
- `phasePartialPrefix.train.test.js`: its solve, with both switches OFF.

**The planner's three red rows** (CI run 49750550560 at `860641aac3`; they are default-tier files, not train). I probed them with the series switch ON and OFF:

| Row | Pinned (old stop) | First stop (this tip) | Series OFF |
|---|---|---|---|
| `hammerBeamWallLane.test.js` +17, "ON … solved hitless in L102" | `8a848a594637`, 581 t | **solved hitless**, 679 t, 1,100 units, L102; kept 1, driven 1 | refused at `beamtower@208,248` |
| `hammerDetourLazyVias.test.js` +16, "ON: inside the page budget …" | solved, 1,894 units, 887 t | **refused**, `beamtower@208,248` on the deadline (2,561) | refused at the beam |
| `hammerDetourLazyVias.test.js` +16, "unbudgeted: byte-identical ON and OFF" | `24a44ce29437` | **refused** at `beamtower@208,248`, no budget | refused at the beam |

- **The wall-lane row is not a loss.** It is a different hitless plan, so I re-recorded it (`2042603cf9`, green).
- **The two lazy-vias rows are a real loss,** the same as §4: the first stop leaves the player at the beam row's doorstep earlier, and no lazy-via detour gets through from there.
  - They are still red. I did not change them.
  - Wrapping them with the series switch OFF would not bring their answer back (OFF refuses at the beam too). Their only BEFORE is the old stop.
  - So the choice is the maintainer's: re-record the row as a refusal, i.e. accept the loss, or keep the old stop where the first stop fails. The brief forbids hiding a loss, and condition (1) names lost routes.

**Bounded runs, all green after the edits** (`--maxWorkers=3`, slow and train files alone):

| Files | Tests |
|---|---|
| phaseSeriesPartial, phaseDodgeAskPerPreview, fidelityMiscRes, solverEnvChannel | 45 |
| hammerPhaseSeriesPartial, hammerPhaseDodgeAskPerPreview | 9 |
| fidelitySpinningAxe | 15 |
| hammerAxeDoorstepKeep.train | 5 |
| phasePartialPrefix.train | 5 |
| hammerF1Refusal, trainShardPlan | 29 |
| seedlingSolverSurface | 36 |
| hammerL72SeriesStand | 6 |
| no*References | 2 |

**The defaults trap run.** Every test file that reads either switch, with the defaults flipped (`-evidence/trap.txt`): green except the rows above. Also green: `hammerWallLaneLeashStall.train` and `hammerL98L99.train`.

**Regenerated:**
- the census: `seedling-solver-surface.json`, solverBot.js 402 → 403 and sites 484 → 485;
- the procgen reference and the docs index: no diff;
- no text in `docs/json/developer/procgen/` states either switch's default.

## 6. The trade-off: first stop vs last standable stop

A scratch variant (not committed) drives to the LAST standable stop instead of the first:
- it keeps the +16 lazy-vias row (solved, 2,472 units unbudgeted) and solves the +17 wall-lane row (1,016 units);
- it solves the glide and the work-limit fixture asks;
- it ships the long-drive ask 108933/G1 with 1 hit (the LavaRunner), as the old stop did. That breaks "no new hits" against the first stop, and the brief's stop rule.

Measured on the same sweeps:

| Sweep | Old stop | First stop | Last standable stop |
|---|---|---|---|
| L72, 345 asks, 2560 | — | 333 hitless, 0 hit | 306 solved, **18 with a hit** |
| L104 leg, set A | 58/90 | 65/90 | 60/90 |
| L102 leg, set A | 60/90 | 57/90 | 31/90 |

The last stop loses 27 L72 asks the first stop solves, and ships 18 plans with a hit. It is worse everywhere except the one +16 lazy-vias phase. I kept the first stop.

## 7. Game witness (the real game, p4h wasm, in node; `tools/witness.mjs`)

Every play: 0 hits, the arrival as planned, and `firstPlayerDiff` null (the player equal to the model on every compared tick).

| Ask (clk/game/idle) | Phase | Plan | Compared | End |
|---|---|---|---|---|
| 110970/G1/21 | 0 | 707 | 728/728 | L73 (40,136) |
| 110625/G4/8 | 25 | 705 | 713 | L73 |
| 113790/G1/20 | 40 | 654 | 674 | L73 |
| 109935/G3/18 | 45 | 690 | 708 | L73 |
| 108150/G1/18 | 60 | 685 | 703 | L73 |
| 109245/G1/19 | 75 | 691 | 710 | L73 |
| 108214/G3/18 (longest plan, 805) | 34 | 805 | 823 | L73 |
| L104 leg, defaults, d=73 | | 577 | full | L102 |
| L104 leg, defaults, d=168 | | 577 | full | L102 |
| L102 leg, set A + `AXE_TURN_SIDE`, d=0 (3 first-stop drives) | | 706 | full | L104 |

- The two L104-leg plans are the same OFF and ON at defaults.
- **Only one L102-leg plan.** The L102 leg solves 0/180 at defaults, so it has no default plan to play. I played one under set A instead.
- Records: `-evidence/witness/`.

## 8. Not checked here

- The `--through=end` full survey, OFF and ON. It is too long for this session; the planner runs it on CI. The argument that nothing outside the phase rooms changes is in §3.
- The browser game from a checkpoint (condition 4), the CI sweeps, and the landing.
- A dispatched train-tier run at the tip (the ⚖ hammer rule). The planner holds CI 49750550560 at `860641aac3`; the tip is now `2042603cf9` (one default-tier test file changed).

## 9. What the brief got wrong

- **The rooms.** The planner's list said "about L102–L107". The atlas gives beam towers in L103, 104, 105, 107 and **108**. L102 and L106 have none.
- **"2 each for L102 and L104."** At this base's defaults the L102 leg solves 0/180, ON and OFF, so it has no default plan to witness. I played one set-A plan.
- **"Three train-tier rows" as "the same loss".** The three red rows are in default-tier files. Only the two lazy-vias rows are lost; the wall-lane row was a changed hitless plan.
- **"The text in `docs/json/developer/procgen/` that states either switch's default."** There is none.
- **The 4.2 survey.** It has no phase-room step, so it cannot show this change. It is identical OFF and ON.

## Evidence (`seedling-hammer-l72-series-stand-evidence/`)

| Path | Contents |
|---|---|
| `l72-345-asks.jsonl.gz` | per-ask rows, 4 arms |
| `scans/` | the 180-phase default scans, the set-A scans, the cap legs |
| `room-census.jsonl` | the 13 phase-room survey steps, OFF / ON / old |
| `witness/` | the game plays |
| `acc-off.txt`, `acc-on.txt` | acceptance md5 |
| `tools/` | `phasesweep.mjs`, `scan.sh`, `rig2.mjs` (the planner's rig plus counts), `witness.mjs`, `cmp.js`, `l72cmp.js`. Set `ROOT` / `S` to your own paths. |
