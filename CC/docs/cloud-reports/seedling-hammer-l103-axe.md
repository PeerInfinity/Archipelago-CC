# seedling-hammer-l103-axe — the L103 spinning-axe wall (from L104)

Slice `seedling-hammer-l103-axe` (planner `seedling-hammer-phase-planning-23`). ⚖ The user approved it on 2026-12-07: *"L103 axe wall (Recommended)"*. The brief: measure first, and land any change behind a switch that stays OFF. Landing needs the user's own OK, bound to the SHA.

## 1. Start SHA, head, branch

- **Base:** `hammer-stack-off7` @ `23865d97a0d011dbb13f05e2002512b58222e167`. As the brief says, `claude/seedling-l101-axe-wall-ckk6uj` @ `0f61d819` (AXE_TURN_SIDE) was merged in first. It was a fast-forward, since l101 is off7 plus four commits, so the start is `0f61d819`.
- **Branch:** `claude/seedling-l103-axe-wall-6ifvng`. It was not rebased.
- **Commits:**
  - `a0fcca7d`: step 1, the evidence (the reproduction);
  - `5d8b3df8`: the switch (OFF) and its rows;
  - `006d0e00`: the game witness;
  - `8f6b59ec`: the census;
  - `22e9491d`: more evidence (the beam stall sweeps, the reach spans);
  - then this report.
- **Head:** this report's commit. The chat message names its SHA.
- **Planner follow-ups:** none arrived during the session.

## 2. The answer first

**The wall is a second hazard, not the axe alone.** The new switch is **`AXE_PARTIAL_STALL`** (`SEEDLING_AXE_PARTIAL_STALL=1`, OFF by default).

**What the wall is:**
- The planner's corridor crosses `spinningaxe@112,144`'s pocket turning *with* the blade.
- The axe **has** a window on that corridor: 19 of 72 stalls clear the blade, using the solver's own walker.
- Every one of those walks is then hit further down the same corridor by **`beamtower@208,248`**, at t330. The model and the game agree on this.
- The AXE arm certifies a stall only when the **whole** walk is clean, so it threw all 19 away, and the ladder refused after 1027 previews.
- The PHASE arm already has the mirror of this, `partial` (fidelity SPINNINGAXE D2): it keeps a phase stall whose next danger is an axe. The AXE arm had no such keep.

**What the switch does:**
- ON, the AXE arm keeps the first axe-clean stall whose walk leaves the axe's reach and then stops at a non-axe danger. It drives that stall and hands the rest of the corridor back as `partial`, so the walk re-probes it.
- It is asked only with `partialDodgeReprobe` ON. That is set A's `SEEDLING_PARTIAL_DODGE_REPROBE`, and it is the one switch of set A the fix needs.

**Results ON:**
- **The captured request is solved:** answer `df31727fa1d2`, **621 t, 0 hits, 0 deaths, ending in L102**, at work 321. OFF refuses it at work 1558, and still refuses at budget 40960.
- **The game agrees:** GAME YES ×2 on wasm p4h, at two arrival times (d=0 and d=5).
- **The page sweep ON:** the leg played to `done` (581 t, 0 room hits) on one run, and refused on another.

**The one thing to know first: the switch clears the axe, but the beam tower behind it is a separate wall.**
- I shifted the captured arrival's `Game.time` over 180 consecutive values:
  - **ON solves 58/180**;
  - **OFF solves 22/180**, a subset of ON's, with identical answers.
- Every one of the 122 ON refusals is at `beamtower@208,248`, *after* the axe partial was driven.
- The tower's 8.6 px bob runs on `Game.time` and moves its beam across the bottom-row corridor for a 117-sample stretch. The PHASE arm's single stall can't time it at most arrivals.
- That is the same tower the other L103 leg refuses on.
- The page's own arrival time therefore decides whether the leg solves: one of the two page runs ON was a beam refusal.

**OFF identity:** the acceptance md5 is `391322d681b7aa0229d94b3f6906d024` at the start and at the head.

## 3. The reproduction (measured)

**Capture.** A keyed page sweep ran on `seedling_bot_ap_p4h`, mode bare, `--solver-env=` set A (`setA.txt`, the l101 set), with `--capture-requests`. The leg made two requests (640, then the held retry at 2560), and both refused. Evidence: `capture/req-A.jsonl.gz` and `capture/sweep-A.jsonl.gz`.

**Node replay** (`tools/replay.mjs`, l101's, unchanged; outputs in `replay/`). Every replay equals the page's live work.

| request | env | result | work | answer |
|---|---|---|---|---|
| 0 (640) | A | refused: ladder EXHAUSTED on `spinningaxe@112,144` | 642 | `c0c6ae3d1cca` |
| 1 (2560) | base | refused, the same | 1558 | `5fb1b668ad5c` |
| 1 (2560) | A | refused, the same | 1558 | `5fb1b668ad5c` |
| 1 (2560) | A, budget 40960 | **the same** (not a budget question) | 1558 | `5fb1b668ad5c` |
| 1 (2560) | A + `AXE_TURN_SIDE` + `AXE_HUB_HUG` | the same (TURN_SIDE is not asked; hub-hug asked 1, pulled 0) | 1558 | `5fb1b668ad5c` |

The refusal's rungs (request 1, set A):
- **dodge:** 1027 previews (the stall search). The bent-via search previewed 35 candidates and used all 500 of its planned legs. AXETIMING was not asked, because the pass may not dash.
- **avoid:** the start and the aim are in different components once the danger volumes are forbidden. The axe's pocket is a chokepoint.
- **bait:** the room's only live body is `flyer@192,144`.

**The room** (`tools/map3.mjs` → `replay/map-l103.txt`). L103 is 20×19 tiles. The arrival is at (16,64)→(24,72), and the aim is the teleporter at (304,144).

- **The axe:** its hub is at (120,152), with rate 5. It sits in the middle of a 3×3 walkable pocket, tiles 6–8 × 8–10. The walk enters the pocket at the top of column 8 and leaves at the bottom of column 6.
- **The planner's corridor:** `(136,72) (136,136) (104,136) (104,248) (200,248) (200,152) (312,152) (304,144)`.
  - It goes over the north side of the hub, turning −3.14 rad; the blade's sense is − as well, so the corridor is *with* the blade (l101's census row).
  - It then goes down column 6, along the bottom row (y 248) and up column 12.
- **The other side of the hub** (down column 8, then the south row of the pocket) turns against the blade.

**Reach spans along the planner's corridor** (`tools/reach.mjs` → `replay/reach-planner.txt`, the solver's walker with no stall):

| samples | what can reach the player |
|---|---|
| 142–230 | the axe |
| 233–254 | `beam@144,200` (its left lane, column 6) |
| 255–272 | nothing |
| 273–389 | `beam@208,248` (the whole bottom row) |
| 408–430 | `beam@144,200` (its right lane, column 12) |

**Stall sweeps** (`tools/pw.mjs`, l101's, parametrised by env for this level: the solver's own `previewWalk`, with each candidate driven on a fresh run whose own hits are the verdict; `replay/pw-*.txt`):

| corridor | stall at | stalls of 0–71 that clear the axe | first hit on those |
|---|---|---|---|
| planner (north of the hub, with the blade) | sample 80 | **19** (11–29) | **`beamtower@208,248` at t330**, every one |
| planner | sample 95 | **19** (18–36) | `beamtower@208,248` at t330, every one |
| the other side (against the blade) | 80 / 95 | **0** | — |

**The game agrees** (`game/l103-planner-s20-control.*`). The planner's corridor with an axe-clean stall of 20 at sample 80:

- In the model, it is first hit at t330 by `beamtower@208,248`.
- On the wasm game ×2, its first contact is **t330 at (119,248)**, with no contact before it, so the game crosses the axe clean too. It ends at (119.7,72), as the model does.

## 4. Design and change, OFF identity

**The switch:**
- **Name:** `AXE_PARTIAL_STALL` (`SEEDLING_AXE_PARTIAL_STALL=1`), new in `SOLVER_ENV_NAMES`. It is sorted between `AXE_HUB_HUG` and `AXE_PRICED_CROSSING`.
- **Wrapper:** `withAxePartialStall(enabled, fn)`. The default is `false` (`AXE_PARTIAL_STALL_DEFAULT`).
- **Thread:** it is read inside `solveSegment`'s AXE arm in solverBot. That is the page's **solve worker**, and node; no main-thread mapper reads it. A page turns it on with `?seedlingSolverEnv=SEEDLING_AXE_PARTIAL_STALL=1`, or the sweep's `--solver-env=`.

**The code:**
- **New module `frontend/modules/seedlingDemo/axePartialStall.js`:** the switch, its counts (`asked`, `kept`, `driven`, and the last 32 rows), and the pure predicate `axePartialOf({walk, at, ticks, stopSources, inReach})`. The predicate keeps a walk only when all of these hold:
  - it was `stopped` at a danger, after the stall ended;
  - no source of that danger is an axe;
  - the walk entered and then left every hit axe's reach before the stop.
- **`solverBot.js`** (local hunks, +23/−2):
  - one import line;
  - in the AXE arm's `axeStall`: `keepPartial = AXE_PARTIAL_STALL.enabled && CONTACT_FIDELITY.partialDodgeReprobe`. When it is true, each candidate's `stopped` walk is offered to `axePartialOf`, using the probe's own sources at the stop and `axeCanReach` against the hit axes. The first kept partial is remembered. The search's final `return null` becomes `return partial`, so a clean stall is still preferred whenever one exists.
  - in the dodge drive: when `dodge.partial` is set, the returned `{wps, escalations}` gets `partial`. The existing `partialDodgeReprobe` loop in `walkTo` then re-probes the rest, as it does for the PHASE arm's partial.
- **OFF:** `partial` stays `null`. `return partial` is the old `return null`, and the spread adds nothing, so the arm is byte-identical.
- **No single-game constants:** nothing reads a level, a coordinate or a class name. The decision uses the walk's samples, the probe's sources (`axe`) and `axeCanReach` on the probe's own axes.
- **Untouched:** `contactFidelity.js`, `levelRun.js`, `dangerMap.js`, `botDriverV*.js`, `flashPanel/*`, rules, AS3, wasm and gitlinks.
- **Hunks in the same arm as `AXE_TURN_SIDE`:** a turn-side candidate and a bent-via candidate are certified through `axeStall` too, so with this switch ON a partial can come back from them as well. On this leg, neither is asked.

**The ON plan** (`replay/plan-on-spans.txt`) has two standing spans:
- 9 t at (136.6,114.7), at the doorstep of the axe's pocket. This is the kept partial: the stall at sample 137 of 12 ticks, which names `beamtower@208,248`.
- 42 t at (104.5,234.9), at the doorstep of the bottom row. This is the PHASE arm's beam stall on the re-probe.

**OFF identity** (`node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum`):
- **start** `0f61d819` (off7 + l101; the l101 report measured off7 itself at the same value): `391322d681b7aa0229d94b3f6906d024`.
- **after the switch**, `5d8b3df8`: `391322d681b7aa0229d94b3f6906d024`. No solver code changed after that commit.

**Regenerated:**
- `census-seedling-solver-surface.mjs --write`, then `--check`: **GREEN**, 382 rows.
- `generate-procgen-reference.mjs`: `--check` says all match.
- `generate-docs-index.mjs`: `--check` says it is current.
- No docs under `docs/json/developer/procgen/` were edited.

## 5. Rows and bounded vitest runs

**`frontend/modules/seedlingDemo/axePartialStall.test.js`** (default tier, 8 tests):
- the switch is OFF by default and is named once in `SOLVER_ENV_NAMES`;
- the wrapper sets and restores, including on a throw;
- the counts reset and keep 32 rows;
- `axePartialOf` keeps a left-the-reach, non-axe stop;
- it refuses a stop at an axe, a stop inside the reach, a walk that never entered the reach, a crossed, unfinished or dead walk, a stop before the stall ended, and a stop with no named danger.

**`frontend/modules/seedlingDemo/hammerAxePartialStall.test.js`** (default tier, 4 tests, 1–9 s per solve):
- **Fixture:** `fixtures/hammer-l103-axe/l103-leg-request.json.gz`, the captured request 1 unchanged (key, boot L103 (16,64), budget 2560, goal `wasm-exit-103`).
- **OFF** (with `partialDodgeReprobe` ON): refused `5fb1b668ad5c`, the message names `spinningaxe@112,144`, and the switch is not asked.
- **ON without `partialDodgeReprobe`:** not asked; the OFF answer.
- **ON:** solved `df31727fa1d2` at work ≤ 2560, `{ticks: 621, hits: 0, deaths: 0, level: 102}` on a fresh replay. Counts: asked 1, kept 1, driven 1. Row: `{level: 103, at: 137, ticks: 12, partial: ['beamtower@208,248']}`.

**Runs (bounded by path):**

| command | result |
|---|---|
| `npx vitest run …/axePartialStall.test.js …/hammerAxePartialStall.test.js …/axeTurnSide.test.js …/hammerAxeTurnSide.test.js …/axeHubHug.test.js …/solverEnvChannel.test.js scripts/procgen/seedlingDivergenceSolverEnv.test.js` | 7 files, **51 passed** |
| `npx vitest run scripts/procgen/seedlingSolverSurface.test.js` | 1 file, 36 passed |

- No unfiltered vitest and no pytest were run.
- The suite number is CI's at the pushed SHA (`node scripts/procgen/ci-vitest-summary.mjs <sha>`). The push run for `5d8b3df8` is `actions/runs/47893661403`.
- ⚠ **The train-tier dispatch is the planner's.** The slice touches solverBot, so its packet owes a dispatched train-tier run at the tip: `gh workflow run unittests_frontend.yml -R PeerInfinity/Archipelago-CC --ref claude/seedling-l103-axe-wall-6ifvng -f train_only=true`. From this session the dispatch API answered **HTTP 403** ("Resource not accessible by integration"), as it did for l101.

## 6. Page play / game witness

Everything below ran on the wasm page `seedling_bot_ap_p4h`, in the headless logic-only channel, with the delivered level set. The script is `tools/play.mjs`: l101's player, with `GOAL_LEVEL=102` and BeamTower added to its body filter.

- The request's L102, L103 and L104 records equal the delivered set's `rooms[n].source.record`, ignoring the record's own `level` key (`tools/setcheck-rooms.mjs`).
- Each tape was played twice. Rows are in `game/*.game{1,2}.json`.

| tape | what | game | ticks | contact ticks | end |
|---|---|---|---|---|---|
| `solver-l103-partial-on` | **the solver's ON plan** (`df31727fa1d2`, 621 t + 20 idle), the captured arrival | **GAME YES ×2** | 641 | 0 | L102 (24,104) |
| `solver-l103-partial-on-d5` | the solver's ON plan at arrival `Game.time` + 5 (620 t + 20) | **GAME YES ×2** | 640 | 0 | L102 (24,104) |
| `l103-planner-s20-control` | the planner's corridor, an axe-clean stall of 20, beam not timed (the control) | hit ×2 | — | 19, first contact t330 at (119,248) | stayed in L103 (119.7,72) |

**Page sweep ON**, the page's own engine (§7):
- On one run the leg was `done`: 581 t, room hits max 0 over 863 samples, no divergences.
- On the other run it was refused at the beam, as described in §7.

## 7. Census (by key)

**Leg list:** `node scripts/procgen/seedling-divergence-legs.mjs --out=…`, 896 legs (seed 1).

**Static census:** `leg-census.mjs` → `leg-census.txt`. It uses l101's corridor (`planWaypoints`, opts `{}`) and covers the 87 legs whose level holds a spinning axe:

| class | legs | meaning |
|---|---|---|
| REACH+after | 5 | the corridor enters an axe's reach **and** the room holds a non-axe hazard or live body: the switch's upper bound |
| reach-only | 2 | the corridor enters a reach and nothing else is in the room, so no partial can be kept |
| clear | 42 | the corridor never enters a reach |
| loc | 22 | location goal |
| noplan | 16 | the static plan fails |

- **REACH+after:**
  - `level_71__r0c6 <- in_L75_64_224 -> exit:out_teleporter_224_304`
  - `level_71__r0c6 <- in_L80_32_0 -> exit:out_teleporter_96_0`
  - `level_101__r4c2 <- in_L100_288_96 -> exit:out_stairsup_48_96`
  - `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64`
  - `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144`
- **reach-only:**
  - `level_61__r0c7 <- in_L60_160_80 -> exit:out_teleporter_112_0`
  - `level_61__r0c7 <- in_L62_48_304 -> exit:out_teleporter_0_160`

**Page sweep, measured.** It covered the l101 sweep's 9 keys (all 7 reach legs plus L75's 2) on `seedling_bot_ap_p4h`, mode bare, one page:
- OFF used `--solver-env=` set A; ON used set A + `SEEDLING_AXE_PARTIAL_STALL=1`. Every ON row is stamped with the switch.
- ON was run twice: run 1 (`sweep-on`) and run 2 (`sweep-on2`, which also captured its requests).
- Rows are in `sweep/*.jsonl.gz`; the comparisons are in `sweep/sweepcmp*.txt`.

| leg (key) | OFF | ON run 1 | ON run 2 |
|---|---|---|---|
| `level_61__r0c7 <- in_L60_160_80 -> exit:out_teleporter_112_0` | done, 448 t | same | same |
| `level_61__r0c7 <- in_L62_48_304 -> exit:out_teleporter_0_160` | done, 330 t | same | same |
| `level_71__r0c6 <- in_L75_64_224 -> exit:out_teleporter_224_304` | done, 415 t | same | same |
| `level_71__r0c6 <- in_L80_32_0 -> exit:out_teleporter_96_0` | done, 414 t | same | same |
| `level_75__r0c4 <- in_L74_16_144 -> exit:out_teleporter_64_0` | done, 7 t | same | same |
| `level_75__r13c3 <- in_L71_96_0 -> exit:out_teleporter_64_224` | done, 6 t | same | same |
| `level_101__r4c2 <- in_L100_288_96 -> exit:out_stairsup_48_96` | refused on `spinningaxe@80,224` (286 previews) | same | same (`AXE_TURN_SIDE`'s leg, not this switch's) |
| `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64` | refused: out of work at `beamtower@208,248` | same | same |
| **`level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144`** | refused on `spinningaxe@112,144` (1027 previews) | **refused at `beamtower@208,248`** after the axe partial was driven (the walk stands at (136.6,114.7)); PHASE arm out of stalls (261 previews) and out of work | **done, 581 t, 0 room hits** |

**Why the two ON runs differ: the arrival's `Game.time`.**
- The phase sweep is `tools/phasesweep.mjs`, recipe `phase/phasesweep.sh`, rows `phase/{on,off}.jsonl`. It takes the captured request with `staging.seam.time` shifted by d = 0…179, solved as the page solves it (640, then 2560) and replayed for its hits.
- The pattern repeats with a period of 90.

| | solved (all hitless, L102) | refused |
|---|---|---|
| OFF | 22 / 180 (d 73–83 and 163–173) | 158, all on `spinningaxe@112,144` |
| ON | **58 / 180**: the 22 OFF arrivals with identical answers (a clean stall exists, so no partial is driven), plus 36 through the partial (579–621 t) | 122, **all on `beamtower@208,248` after the partial was driven** |

**The beam is the second wall.**
- The bottom row is in `beam@208,248`'s reach for 117 samples.
- The tower's bob drifts its beam by up to 8.6 px (`BEAM_BOB_SPAN`) on `Game.time`, so its band covers the corridor at some arrival phases and not at others.
- After the partial, at d=30, no second stall of 0–179 at the beam's doorstep (sample 265) clears the rest (`replay/twostall-d30.txt`):
  - stalls 0–69 are hit by the beam at t331–341 or at t389;
  - stalls 70+ are hit at t336 by `flyer@192,144`.
- At d=0, 2 of 90 stalls clear (`replay/twostall-d0.txt`).
- Even at budget 40960, d=30 refuses the same way (`tools/one.mjs`).

**What the switch moves:**
- Of the sweep legs, **one**: `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144`.
  - Its axe is passed at every arrival.
  - It is solved at 58/180 arrival phases instead of 22/180.
  - The page's own seam decides which: one of two ON page runs was done, the other refused at the beam.
- On the other legs, the switch moved nothing:
  - L101's leg refuses on the axe itself, with no partial;
  - `level_103 <- in_L102_0_96` refuses at the beam before the AXE arm;
  - every other leg's outcome is identical.

## 8. What the brief got wrong (measured)

- **"Its corridor already turns with the blade, so it's a new problem."** It does turn with the blade (−3.14 rad, blade sense −), and the axe is **not** the wall: the axe has a 19/72 window on the planner's own corridor. The new problem is the **beam tower behind the axe**, which the AXE arm's whole-walk certificate refused to let any axe stall pass.
- **"1027 dodge tries"** is the stall search exhausting stalls that each *did* clear the axe. They were rejected for the beam, not the blade. The refusal names the axe only because the probe's first danger on the unstalled walk is the axe.
- **The brief's framing is "one leg, one wall".** There are two walls in series. This slice clears the first (the axe: every arrival is driven past it ON, GAME YES ×2). The second, the beam at `beamtower@208,248`, refuses at 122/180 arrival phases. It is shared with the other L103 leg.
- **Set A plays a part, but only one switch of it:** `PARTIAL_DODGE_REPROBE`. Without it the switch is not asked, deliberately, because without the re-probe the rest of the corridor would be walked unprobed into the beam.

## 9. Residue / hand-overs

- **Landing** needs the user's SHA-bound OK. The switch stays OFF.
- **Train-tier dispatch:** owed at the tip (§5). It is the planner's to dispatch (HTTP 403 here).
- **The beam wall at `beamtower@208,248` is the next wall, and the owner question is open.** It is shared by both L103 legs.
  - The PHASE arm stalls once at the bottom row's doorstep, but the 117-sample lane, the tower's 8.6 px `Game.time` bob and `flyer@192,144` (which reaches a long stall at t336) leave no single stall clean at most arrival phases.
  - Candidates for the fix:
    - a PHASE-arm change (more than one stall, or a lane stance off the beam's band). This is in the hammer's lane (the ladder);
    - a model question about the bob's band. That would be fidelity's (`dangerMap.js`/`beamTower.js`), which this slice did not touch.
  - Witness: `replay/twostall-d30.txt`, `phase/on.jsonl` (122 rows), and the ON run-1 page row.
- **The switch's reach beyond this leg:** a turn-side or bent-via candidate certified through `axeStall` can also return a partial when the switch is ON. No sweep leg exercised that path.
- **The static census uses planner options `{}`,** so it is an upper bound (as in l101's census). The ON page sweep covered every REACH leg.
- **Page timing:** the two sweeps' seam times differ by 2–160 ticks per leg, so each row is a separate arrival. That is why the L103 leg's ON outcome differs between the runs.
- **No whole-route walk** was run; the brief asks for none.
- **Cleanup:** the dev server this session started (`serve-nocache.py 8000`) was killed by its PID. The scratchpad holds the only other files.
