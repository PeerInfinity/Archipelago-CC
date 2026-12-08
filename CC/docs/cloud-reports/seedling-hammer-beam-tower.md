# seedling-hammer-beam-tower — the L103 beam tower (both L103 legs)

Slice `seedling-hammer-beam-tower` (planner `seedling-hammer-phase-planning-24`). ⚖ The user approved it on 2026-12-08:
*"L103 beam tower (Recommended)"* and *"L103 from L102 / other axe"*. The brief: measure first, and land any change
behind a switch that stays OFF. Landing needs the user's own OK, bound to the SHA (the planner asks).

## 1. Start SHA, head, branch

- **Base:** `hammer-stack-off7` @ `b5d6861e74e464a3a9e49f85b17391e443429dc8` (off7 + the step152, l16-pit and l103-axe
  harvests, all switches OFF).
- **Branch:** `claude/l103-beam-tower-phase-pe4syz`. Not rebased.
- **Commits:**
  - `7cc3df5a`: steps 1–2, the reproduction and the stance candidates (evidence only);
  - `5b8d0460`: the switch `PHASE_SERIES_PARTIAL` (OFF), its unit rows, the solver-surface census;
  - `952a59f6`: the leg witness row;
  - `b10bfc1b`: the L104-leg phase sweep and its game witness;
  - `0a4c4dd9`: the L102-leg phase sweep;
  - the L102 witness and the AXE_TURN_SIDE sweep, then this report.
- **Head:** this report's commit (the chat message names its SHA).
- **Planner follow-ups:** none arrived during the session.

## 2. The answer first

**The switch is `PHASE_SERIES_PARTIAL`** (`SEEDLING_PHASE_SERIES_PARTIAL=1`, OFF by default).

**The one thing to know first:** the beam is not a bob that a stall can time.
- The tower fires 15 of every 62 ticks of the visit.
- Crossing its row takes about 100 ticks, so every crossing rides through one firing.
- The stall that works is a stance at the row's doorstep, off the band. It picks the firing the crossing meets.
- Behind that, the corridor crosses a **second clocked hazard in series**: `beamtower@144,200`'s lane, in column 6 on
  one side of the row and column 12 on the other.
- The PHASE arm searched for **one** stall that times every clock on the walk. Two clocks in series need **one stall
  each**.

**What the switch does:** a PHASE stall is kept as `partial` when its walk does all of the following:
- crosses another phase hazard's reach;
- then stands in the gap out of every phase reach;
- then stops at a phase hazard.

The kept stall is driven **through that gap**, and the rest of the corridor is re-probed. The next climb then times
the next clock alone. The arm's rest screen previews a screen hit of that shape, which it otherwise drops unseen.

**Results at the page budget** (640, then 2560), over 180 arrival phases:

| leg (key) | env | OFF | ON |
|---|---|---|---|
| `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144` | set A + `AXE_PARTIAL_STALL` | 58/180 | **90/180**, all hitless, ending in L102; 0 lost; the 58 OFF answers are identical |
| `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64` | set A | 0/180 | 0/180; the refusal moves from the beam to the axe (§3.4) |
| the same leg | set A + `AXE_TURN_SIDE` (l101's switch, OFF) | 0/180 | **58/180**, all hitless, ending in L104 |

- **Game:** GAME YES ×2 on wasm p4h for two solved arrivals of each leg (§6).
- **OFF identity:** the acceptance md5 is `391322d681b7aa0229d94b3f6906d024` at the base and with the switch in the
  tree.
- **No fidelity hand-over is needed.** The model and the game agree at all four arrivals played. Nothing here is a
  question about the bob's band.

## 3. The reproduction (measured)

Captures from the l103-axe evidence: `capture/req-A.jsonl.gz` (the L104 leg) and `capture/req-on9.jsonl.gz` (its
row for the L102 leg). The env file is `setA.txt`. Tools and outputs are in
`seedling-hammer-beam-tower-evidence/`.

### 3.1 Both legs in node (`measure/r-l10*.txt`)

| leg | request | env | result | work | answer |
|---|---|---|---|---|---|
| L104 | 0 (640) | A + AXE_PARTIAL_STALL | solved, 621 t, 0 hits, L102 | 321 | `df31727fa1d2` |
| L104 | 1 (2560) | A + AXE_PARTIAL_STALL | the same | 321 | `df31727fa1d2` |
| L102 | 0 (640) | A | refused at `beamtower@208,248`: PHASE arm deadline after 98 previews, lane walk hit | 641 | `d57d560b20d9` (= live 641) |
| L102 | 1 (2560) | A | refused, the same, after 313 previews | 2562 | `e747c137d7cd` (= live 2562) |

### 3.2 The beam's clock (`tools/beamtrace.mjs`, `measure/beam-windows.txt`)

Idling the captured arrival, `beamtower@208,248` (direction left, rate 4, speed 0.25) fires on visit ticks 17–31,
79–93, 141–155, and so on: **15 updates in every 62**, fixed to the visit.
- The beam is a 4 px band across the whole row.
- The bob moves its `y` with `Game.time`. Within one firing the band's rows move by up to ~8 px, and which rows
  depends on the arrival (d=0 vs d=30 differ by ~5–10 px per window).

The row's walkable centre-y is only 241–252 (`tools/floor.mjs`); the box is 5 px tall. The band blocks a ~9 px span
of centre-y, so a lane in the row has at most ~2 px (`measure/lanefree-l104.txt`: of the d 0–89 windows between ticks
200 and 600, most leave 0–2 px).

### 3.3 The crossing

The solver's walker crosses the row from (104,232) to (200,232) in ~100 ticks (`tools/legtime.mjs`: t344 → t446 at
d=0). The gap between firings is 47 ticks, so the crossing **always** meets one firing. A stall moves only which
firing that is; whether the band misses the centreline then decides the crossing.

### 3.4 The candidates, counted (no code; `tools/pockethop.mjs`)

Each candidate is a list of legs. Each leg is walked by the solver's own `previewWalk` after a stall at its start; a
DFS runs over the stalls. Every candidate is driven on a fresh run, and the run's own hits are the verdict. All on the
L104 leg after the kept axe partial.

| candidate | clean arrival phases |
|---|---|
| a second stall on the planner corridor at the beam's doorstep (l103-axe `twostall`) | d=30: 0/180; d=0: 2/90 |
| hide in the row's side pockets (8,16) / (10,14) during a firing (A, B, C) | d=0: none. The beam is cleared, but `flyer@192,144` (it chases through walls and drops on a standing player) hits every pocket stance longer than ~14 t |
| a lane y off the band for the crossing (E; 8 lanes 242.5–253) | d=20: none |
| **D: a full-stop stance at the row's doorstep (104,232), off the band, then one at the far side (200,232)** | **80/180** (`measure/candD-l104.jsonl`: stalls 34–39 at the first stance, 0–1 at the second) |
| D without its second stance | d=40 and d=130: none. Stalls 35–39 clear the row and are then hit at t476 by `beamtower@144,200`'s column-12 lane |

So the hammer's lever is **one stall per clock in series**. The flyer limits every standing wait to short stances;
waiting on the flyer is not a candidate.

**The L102 leg** (`[[200,152],[200,232]], [[200,248],[104,248],[104,232]], rest`): no clean stalls at d=0, 30 or 60.
- The descent into the row, the ~80-tick run and the climb out each cross the band.
- A long stance draws the flyer's drop (stall ≥ 48 at the column-12 stance).
- Its sweep ON with the switch (set A) shows the next wall once the beams are passed:
  - at 10240, 152 of 180 phases refuse on `spinningaxe@112,144`, the L102-side approach;
  - 28 still refuse at the beam.
- With l101's `AXE_TURN_SIDE` added, d=0, 30 and 60 solve hitless at 10240. `AXE_HUB_HUG` and `AXE_PARTIAL_STALL`
  alone do not (`phase/l102-on.jsonl`, §7).

## 4. Design and change, OFF identity

**The switch:**
- **Name:** `PHASE_SERIES_PARTIAL` (`SEEDLING_PHASE_SERIES_PARTIAL=1`), new in `SOLVER_ENV_NAMES` after
  `SEEDLING_PHASE_PARTIAL_PREFIX`.
- **Wrapper:** `withPhaseSeriesPartial(enabled, fn)`. The default is `false`.
- **Thread:** it is read inside `solveSegment`'s PHASE arm in solverBot. That is the page's **solve worker**, and node;
  no main-thread mapper reads it. A page turns it on with `?seedlingSolverEnv=SEEDLING_PHASE_SERIES_PARTIAL=1`, or the
  sweep's `--solver-env=`.

**The code:**
- **New module `frontend/modules/seedlingDemo/phaseSeriesPartial.js`:** the switch, its counts (`asked`, `kept`,
  `driven`, and the last 32 rows), and the pure predicate `phaseSeriesPartialOf({walk, at, ticks, stopSources,
  reachOf})`. It keeps a walk only when all of these hold:
  - it stopped past its stall;
  - every source of the stop is a phase hazard;
  - after the stall began, it crossed the reach of a phase hazard that is **not** among the stop's sources;
  - it then stood out of every phase reach at or after the stall's end.

  It returns `{partial, cleared, upto}`, where `upto` is through the last such gap sample.
- **`solverBot.js`** (local hunks in the PHASE arm's `phaseStall` and its drive, +40/−2):
  - one import;
  - `seriesKeep = PHASE_SERIES_PARTIAL.enabled && CONTACT_FIDELITY.partialDodgeReprobe`;
  - in `certified`, after the arm's own partial: the series keep, with the samples up to `upto` certified clean by
    the segment's own probe;
  - in the rest screen: when the screen's first hit has the predicate's shape, the stall is previewed
    (`certified`), so the keep can see it;
  - in the drive: `upto = dodge.upto ?? dodge.at + dodge.ticks`, and the count of driven partials.
- **Why drive through the gap:** a first cut drove the partial only to the stall's end, which is the arm's own
  partial's contract. That leaves the cleared hazard ahead, so the next search walks its doorstep back over it and
  times it again. At d=45 that cost 2972 work units against the budget's 2560 (`tools/sitecount.mjs`: axe-dodge 244,
  phase-dodge 2565, detour 163). Driving through the gap brought it to 988.
- **OFF:** `seriesKeep` is false, so no keep, no extra preview, and `dodge.upto` is never set. The arm is
  byte-identical.
- **No single-game constants:** nothing reads a level, a coordinate or a class name. The decision uses the walk's
  samples, the probe's sources (`phase`), `dangerMap.phaseHazardCanReach` and `phaseHazardHit` on the room's own phase
  hazards.
- **Untouched:** `contactFidelity.js`, `levelRun.js`, `dangerMap.js`, `beamTower.js`, `botDriverV*.js`,
  `flashPanel/*`, rules, AS3, wasm and gitlinks.

**OFF identity** (`node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum`):
- **base** `b5d6861e74`: `391322d681b7aa0229d94b3f6906d024`;
- **with the switch** (`5b8d0460`): `391322d681b7aa0229d94b3f6906d024`. No solver code changed after that commit.

**Regenerated:**
- `census-seedling-solver-surface.mjs --write`, then `--check`: **GREEN**, 382 rows.
- `generate-procgen-reference.mjs --check`: all match.
- `generate-docs-index.mjs --check`: current.
- No docs under `docs/json/developer/procgen/` were edited.

## 5. Rows and bounded vitest runs

**`frontend/modules/seedlingDemo/phaseSeriesPartial.test.js`** (default tier, 11 tests):
- the switch is OFF by default and named once in `SOLVER_ENV_NAMES`;
- the wrapper sets and restores, also on a throw;
- the counts reset and keep 32 rows;
- the predicate keeps a lane → gap → other-hazard stop, and drives through the last gap sample, never short of the
  stall;
- it refuses each of these:
  - the stopped-at hazard as the only one crossed;
  - a hazard crossed only before the stall;
  - a non-phase or mixed stop;
  - no gap;
  - a crossed, unfinished or dead walk;
  - an empty stop.

**`frontend/modules/seedlingDemo/hammerPhaseSeriesPartial.test.js`** (default tier, 4 tests):
- **Fixture:** the committed l103 fixture (`fixtures/hammer-l103-axe/l103-leg-request.json.gz`), with its arrival's
  `Game.time` shifted by +40. The env is `partialDodgeReprobe` + `AXE_PARTIAL_STALL`; set A gives the same answers
  (`tools/minenv.mjs`).
- **OFF:** refused at `beamtower@208,248`; the switch is not asked.
- **ON without `partialDodgeReprobe`:** not asked; the OFF answer.
- **ON:** solved `72be9edd2e07`, work 988 ≤ 2560, `{ticks: 631, hits: 0, deaths: 0, level: 102}` on a fresh replay.
  Counts: asked 1, kept 1, driven 1. Row: `{at: 139, ticks: 44, upto: 323, cleared: ['beamtower@208,248'], partial:
  ['beamtower@144,200']}`.

**Runs (bounded by path):**

| command | result |
|---|---|
| `npx vitest run …/phaseSeriesPartial.test.js …/solverEnvChannel.test.js scripts/procgen/seedlingDivergenceSolverEnv.test.js scripts/procgen/seedlingSolverSurface.test.js` | 4 files, **66 passed** |
| `npx vitest run …/hammerPhaseSeriesPartial.test.js …/hammerAxePartialStall.test.js …/axePartialStall.test.js …/phasePartialPrefix.test.js` | 4 files, **24 passed** |

- No unfiltered vitest and no pytest were run.
- The suite number is CI's: `node scripts/procgen/ci-vitest-summary.mjs 952a59f6…` (the last code commit). See §9 for
  its state when this report was written.
- ⚠ **The train-tier dispatch is the planner's.** The slice touches solverBot, so its packet owes a dispatched
  train-tier run at the tip: `gh workflow run unittests_frontend.yml -R PeerInfinity/Archipelago-CC --ref
  claude/l103-beam-tower-phase-pe4syz -f train_only=true`. From this session the dispatch answered **HTTP 403**
  ("Resource not accessible by integration").

## 6. Page play / game witness

Everything below ran on the wasm page `seedling_bot_ap_p4h`, in the headless logic-only channel, with the delivered
level set (`tools/play.mjs`, l103-axe's player). The L102, L103 and L104 records equal the request's (l103-axe
§6). Each tape was played twice; rows are in `game/*.game{1,2}.json`.

| tape | leg | env | game | ticks | contact ticks | end |
|---|---|---|---|---|---|---|
| `l104-series-d40` | L104 | A + AXE_PARTIAL_STALL + ON | **GAME YES ×2** | 651 | 0 | L102 (24,104) |
| `l104-series-d45` | L104 | the same | **GAME YES ×2** | 653 | 0 | L102 (24,104) |
| `l102-series-ts-d60` | L102 | A + AXE_TURN_SIDE + ON | **GAME YES ×2** | 681 | 0 | L104 (136,136) |
| `l102-series-ts-d14` | L102 | the same | **GAME YES ×2** | 678 | 0 | L104 (136,136) |

Each tape is the solver's plan plus 20 idle ticks. Every OFF solve of these four arrivals refuses.

No page sweep was run. The phase sweeps (§3, `phase/`) solve the captured request as the page solves it, at the page's
budgets.

## 7. Census (by key)

**Leg list:** `node scripts/procgen/seedling-divergence-legs.mjs --out=…`, 896 legs (seed 1).

**Static census:** `leg-census.mjs` → `leg-census.txt`. It uses the l103-axe census's corridor (`planWaypoints`, opts
`{}`), sampled every px, against every phase hazard's any-phase reach. It covers the 18 legs whose level holds a beam
tower:

| class | legs | meaning |
|---|---|---|
| series | **2** | one phase hazard's reach → a gap → **another** phase hazard's reach: the switch's shape (upper bound) |
| single | 7 | phase reach, but never two distinct hazards with a gap between (the same tower crossed again does not count) |
| clear | 9 | no phase reach on the corridor |

- **series:**
  - `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64`
  - `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144`
- **single:** `level_104 <- in_L103_0_64 -> exit:out_teleporter_0_16`, `level_104 <- in_L105_224_64 ->
  exit:out_teleporter_0_16`, `level_104 <- in_L105_224_64 -> exit:out_teleporter_144_128`, `level_105 <- in_L104_0_16
  -> exit:out_teleporter_80_144`, `level_105 <- in_L106_256_0 -> exit:out_teleporter_224_64`, `level_107 <-
  in_L102_224_96 -> exit:out_teleporter_304_176`, `level_107 <- in_L108_0_32 -> exit:out_teleporter_0_48`.

**What the switch can move:** the two L103 legs, both measured (§2, `phase/`).
- The 7 single legs are refused by the predicate's "another hazard" rule. On those, ON adds only the rest-screen check.
  It previews nothing, because the screen's predicate refuses the same shapes.
- The switch is not keyed to beam towers: a lava chain is a phase hazard too. No sweep leg pairs two different phase
  hazards with a gap apart from these two (the census also reads every `lavachain`).

## 8. What the brief got wrong (measured)

- **"Can a multi-stall PHASE arm time its 8.6 px bob?"** A stall does not time the bob. The beam fires 15 of every 62
  visit ticks, and the row takes ~100 ticks to cross, so the crossing always meets a firing. Which arrival phases clear
  is decided by where the bob has put the band at that firing; the doorstep stall chooses the firing (§3.2–3.3).
- **"Waiting on the flyer"** is not a lever. `flyer@192,144` chases through walls and drops on a standing player, so it
  caps every long stance: pocket hides and long doorstep waits are all hit (§3.4).
- **The second wall on the L104 leg is not the flyer.** It is the other tower's lane, `beamtower@144,200` in column 12,
  on its own clock. "More than one stall" is right, but the two stalls are one per clock, not two at the beam.
- **The L102 leg refuses at the beam "before its axe"**: true. Once the beams are passed (ON), its next wall is the axe
  approached from the L102 side, and l101's `AXE_TURN_SIDE` passes it. That leg needs both switches.
- **"If the model is the question":** it is not. The model and the game agree at all four arrivals played, ×2.

## 9. Residue / hand-overs

- **Landing** needs the user's SHA-bound OK. The switch stays OFF.
- **The remaining L104-leg refusals** (90/180) are all at `beamtower@208,248` on the page's deadline:
  - 32 of them solve hitless at budget 10240. That is cost, not the room.
  - The rest are arrivals where the band covers the row's centreline at every firing the crossing can meet.
  - The ~2 px lane is the only space left. The existing BEAMLANE steer (fidelity's `beamLaneSteer`, between two bands)
    does not ride a single band against a wall. A lane walk that holds the free sliver per update is a candidate for a
    later slice. This one did not measure it beyond the fixed lanes (E).
- **The L102 leg's solve needs `AXE_TURN_SIDE` + this switch together.** Of its refusals (set A + AXE_TURN_SIDE + ON),
  114 are at the beam's deadline and 6 at the axe's. Both legs' work peaks are under the budget when solved (≤ 2060).
- **Train-tier dispatch:** owed at the tip (§5). It is the planner's to dispatch (HTTP 403 here).
- **CI at `952a59f6`:** the JavaScript Unit Tests run (`actions/runs/48124527428`) was in progress when this report was
  written. The suite number is CI's, via `ci-vitest-summary.mjs`.
- **No whole-route walk** was run; the brief asks for none.
- **Cleanup:** the dev server this session started (`serve-nocache.py 8000`, PID 6850) was killed by its PID. Every
  other file is in the scratchpad.
