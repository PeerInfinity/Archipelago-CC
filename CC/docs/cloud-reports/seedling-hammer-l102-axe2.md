# Seedling hammer-phase — L102 AXE RESIDUE (`seedling-hammer-l102-axe2`)

Cloud slice, Opus. Planner: `seedling-hammer-phase-planning-26`. ⚖ The user approved the slice on 2026-12-11 (*"L102 axe
residue"*): measure first, switch-guarded OFF. Landing needs the user's own SHA-bound OK. No planner follow-up arrived
during the session.

## 1. Start SHA, head, branch

- Start: `hammer-stack-off8` @ `46e54c48f3`.
- Branch: `claude/seedling-l102-axe-residue-kzkr0r`.
- Head: the commit that carries this report (`Cloud-Status: final`). The code is `4fcd4896` (switch) + `eaa62288` (rows).
- Evidence: `CC/docs/cloud-reports/seedling-hammer-l102-axe2-evidence/`.

## 2. The answer first

- **Switch: `AXE_DOORSTEP_KEEP`** (new, OFF; `SEEDLING_AXE_DOORSTEP_KEEP=1`; `axeDoorstepKeep.js`). Acceptance md5
  `391322d681b7aa0229d94b3f6906d024` at the base and at the head (both measured).
- **L102 arrival leg** (`level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64`, 180 arrival phases, page budget 640
  then the held 2,560, the l102-clock arm + `WALL_LANE_LEASH_STALL`): ON + `AXE_DOORSTEP_KEEP` solves **180/180, all
  hitless**. It gains exactly the 8 residue phases (d = 68, 74–76, 158, 164–166) and loses none of the 172.
  148 phases solve at 640 and 32 at the held 2,560.
- **L104 leg** (`level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144`, the l102-clock L104 arm +
  `WALL_LANE_LEASH_STALL`): ON + `AXE_DOORSTEP_KEEP` = ON on all 180 phases: 180/180 hitless, **all 180 answers
  identical** to the base's ON (and to the l102-clock report's).
- **Game:** d=68 and d=74 (one per mechanism), the head's ON tapes, played twice each on wasm `seedling_bot_ap_p4h`:
  four GAME YES (L104, 0 hits, 0 contact ticks).
- **The one thing to know first:** the brief's premise ("the next lever is the axe, not the stall") is right, but the
  axe's own search was never the gap. It was **where the walk stood when the AXE arm was asked.** Two defects put the
  player in the wrong place, and both are about the walk BEFORE the axe:
  - at d = 68/158, the PHASE arm's lane walk was cut inside the axe's reach (on the sample before the blade's hit), so
    the AXE arm had no doorstep (forced-hit proven at depth 1);
  - at d = 74–76/164–166, AXE_TURN_SIDE's far-side corridors were re-planned from the stance, dropping the corridor's
    first waypoint, so they met a beam tower before the axe and their stall searches never ran.

  With the walk up to the reach kept as the corridor's own, the AXE arm's existing searches solve all eight
  (d = 74–76: AXE_TURN_SIDE's far-side via with a 25-tick stall; d = 68: its bent-via corridor, no stall).

## 3. The reproduction (measured)

Capture: the l103-axe `req-on9.jsonl.gz` line 7, `requests[1]` (byte-equal to the l102-clock leg witness's fixture
`fixtures/hammer-l102-clock/l102-arrival-leg-request.json.gz`). Arm: the l102-clock `setA.txt` + `PHASE_SERIES_PARTIAL`
+ `PHASE_DODGE_ASK_PER_PREVIEW` + `BEAM_WALL_LANE` + `AXE_TURN_SIDE` + `WALL_LANE_LEASH_STALL` (`tools/eight.sh`).

**The 8 at base** (`repro/eight-base.jsonl`): all refused at `spinningaxe@112,144` at the held 2,560, the ladder
exhausted, with the l102-clock report's numbers: d = 68/158 `reachable` 0 (the leash series is not asked, work 1,934);
d = 74/164 three cuts tried (work 4,479), d = 75–76/165–166 two cuts (3,552, 3,511). d+90 behaves exactly as d, so
there are 4 distinct phases. The refusal the series returns is the disarmed ladder's (OFF's), so the diagnosis below
is of that ladder (`tools/diag.sh`, a scratch instrument in a worktree, `tools/dbg-instrument.diff`, not committed code).

**d = 68** (`repro/d68-climbs.jsonl`, `repro/d68-off-refusal.txt`):
- climb 1 (t0, at the arrival): the PHASE arm on `beamtower@208,248`. Its lane walk (fidelity BEAMLANE's lane, ON by
  default) is beam-clean past both towers and first meets `spinningaxe@112,144` at t397. The arm's progress rule drives
  it up to that danger: `lane.ticks` 396, `partial: [spinningaxe@112,144]`.
- climb 2 (t396): the player stands at (103.0, 154.5), inside the blade's reach, and the next tick is hit. The AXE
  arm's doorstep is sample 0 (inside the reach): 769 previews, all hit; AXE_TURN_SIDE 2 candidates, 28 previews; the
  bent vias 56/56 dangerous before their last via; forced-hit **proven at depth 1** (every input from there is hit).
- the AXE arm was asked with the axe's blade at its update 397, one tick before the hit. No AVOID re-plan, no stall
  search and no partial could act: AXE_PARTIAL_STALL is not in this arm, and adding it changes nothing (below).

**d = 74** (`repro/d74-climbs.jsonl`, `repro/d74-axe-stalls.jsonl`, `repro/d74-turnside-base.jsonl`):
- climbs 1–3: the PHASE arm's stalls and series partials take the walk through the beam band to (200.4, 235.6) at
  t289; climb 3's partial names the axe.
- climb 4 (t289, axe at update 474 when the corridor would meet it): AVOID refuses (the danger map's volumes cut the
  room in two); the AXE arm's stall search on the planner's corridor (up the x = 104 column, 8 px from the hub) gives
  doorstep 163 (t452, (104.2, 184.9)); every stall 1–12 at 8 walk-offsets still meets the blade at t474–478 or
  `beamtower@144,200` at t450, and the rest screen clears no longer stall: 159 previews, none clean.
- **AXE_TURN_SIDE**: 3 far-side candidates (vias (120,168), (136,152), (136,168)). All three walks stop at
  `beamtower@208,248` **at t341, at (138,247), before the axe**: each candidate is planned `stance → via → aim`, which
  drops the corridor's first waypoint (200,248) and crosses the beam band on another line at another tick. A candidate
  that does not meet the axe gets no stall search (`h.sources.every(axe)` is false), so the far side was never tried.
- the bent vias: 28 of the 60-preview bound, 5 prefixes dangerous; 358 candidates left unasked.
- d = 75 and 76 were not dumped climb by climb; with the prefix kept they solve by the same far-side via (136,152) and
  the same 25-tick stall at sample 163 (the prototype's rows, §3 classification).

**What AVOID re-plan tried:** at both phases AVOID was asked at the axe climb and refused (d = 68: the danger-forbidden
corridor still probes dangerous at the hit sample; d = 74: no admissible corridor with the 6 volumes forbidden). The
phases the solver does solve pass the axe after the series' last cut by AVOID on the far side (l102-clock §2); here
the walk never reached a stance from which AVOID's far-side corridor was admissible.

**Was an AXE_PARTIAL_STALL partial asked?** No: the switch is not in the L102 arm (the l102-clock recipe adds it only
for L104), so `asked` 0. **Existing switches added to the arm** (`levers/four-*.jsonl`, d = 68, 74, 75, 76):
`AXE_PARTIAL_STALL`, `AXE_HUB_HUG`, `DETOUR_LAZY_VIAS`, `DETOUR_VIA_BOUND` each move **0 of 4**, all still refused at
the axe.

**Classification (the brief's step 2).** All 8 are class **(a)**: a stance and a wait exist that the solver's own
walker passes hitless, and the game agrees.
- d = 74–76/164–166: the corridor's own walk to (104,248), then the far-side via (136,152), and a 25-tick stall at the
  doorstep (sample 163, t452). Measured: 0 model hits; GAME YES ×2 at d = 74 (§6).
- d = 68/158: the lane walk cut 4 samples before the axe's doorstep (t368, at (103,187)), then the AXE arm's bent-via
  corridor: down to (104,216), then round the hub's far side through (120,168), clean as walked, no stall (676
  previews in the climb; `repro/d68-on-rows.json`). Measured: 0 model hits; GAME YES ×2 at d = 68 (§6). A cut AT the
  doorstep (back-off 0) still refuses: from a doorstep the player stands on, every one of the arm's walk-offsets is
  behind the player, so only one stance is searched (all stalls 1–12 hit, at t397–403 on the column and t406–422 on
  the far side). Back-offs 4 and 12 solve; 28 runs out of budget (`crusher-fork` deadline).
- None is class (b) or (c): no fidelity hand-over.

## 4. Design + change, OFF identity

**New switch `AXE_DOORSTEP_KEEP`** (not inside AXE_TURN_SIDE or the BEAMLANE lane walk): the two defects sit in two
different arms, and the lane walk's progress rule is fidelity's `CONTACT_FIDELITY.beamLaneWalk` (ON by default, a
model owner's file), so a fix there must be a new ON-only switch anyway. One switch holds both hunks because they are
one rule: **the walk up to a spinning axe's reach stays the corridor's own, and a cut stops short of the axe's
doorstep.** Both hunks are needed: d = 68 needs (2), d = 74–76 need (1) (the mutants, §5).

`axeDoorstepKeep.js` (new): the switch, its counts, `withAxeDoorstepKeep`, and three pure functions.
1. **Far side keeps the near side** (`corridorPrefixOutOfReach`, `withCorridorPrefix`). The corridor's leading
   waypoints whose legs, walked straight from the stance, stay outside every hit axe's reach (the blade's length + 5 px,
   AXE_TURN_SIDE's own margin) are kept; `turnSideCandidates` is asked from the last kept waypoint with the corridor
   after it, and the kept prefix is put in front of every candidate. No prefix → the ask as it stands.
2. **The cut stops short of the doorstep** (`axeDoorstepCut`). When the danger the lane walk's progress cut stops at
   names an axe (`sources[i].axe`), the cut moves back to the axe's doorstep (the last sample no named axe can reach at
   any angle, `axeCanReach`: the AXE arm's own doorstep test), then `AXE_DODGE_RUNG.step` samples more (the arm's own
   walk-offset step), never below 0. A cut moved to 0 fails the arm's existing `at > 0` test and falls through.

`solverBot.js`: three hunks, local: the import line; in the AXE arm's AXE_TURN_SIDE branch, the
`turnSideCandidates({...})` call becomes `tsAsk(from, rest)` and is asked through `withCorridorPrefix` ON only (OFF:
`tsAsk(stance, corridor)`, the same call); in the PHASE arm's BEAMLANE lane walk, `const at` becomes `let at` and one
ON-only line calls `axeDoorstepCut`. `solverEnvChannel.js`: the new name. Nothing reads a level, a coordinate or a
class name; the constants are the model's blade length, AXE_TURN_SIDE's margin and the AXE rung's step.

⛓ **Thread:** `solveSegment`'s ladder, i.e. the page's SOLVE WORKER and node. No main-thread mapper reads it.

**OFF identity:** `node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum` =
`391322d681b7aa0229d94b3f6906d024` at the base `46e54c48f3` and at `4fcd4896` (`md5-base.txt`, `md5-head.txt`).

**Sweeps** (`sweep/`, `tools/sweep.sh`, 4 strided shards, each phase solved as the page does, 640 then the held 2,560,
the plan replayed on a fresh run for its hits):

| leg | arm | solved (hitless) | vs base ON | at 640 / 2,560 | file |
|---|---|---|---|---|---|
| L102 arrival | OFF (l102-clock's, `afde2f2b74`) | 120/180 | | 0 / 120 | the l102-clock evidence's `l102-off.jsonl` |
| L102 arrival | base ON (`46e54c48`) | **172/180** | — | 120 / 52 | `sweep/l102-baseon.jsonl` |
| L102 arrival | head ON + `AXE_DOORSTEP_KEEP` | **180/180** | **+8 / −0** | 148 / 32 | `sweep/l102-headon.jsonl` |
| L104 | base ON | 180/180 | — (all 180 answers = the l102-clock report's ON) | 174 / 6 | `sweep/l104-baseon.jsonl` |
| L104 | head ON + `AXE_DOORSTEP_KEEP` | 180/180 | +0 / −0, 180 identical answers | 174 / 6 | `sweep/l104-headon.jsonl` |

- The base's ON re-measured here equals the l102-clock report's ON exactly: 172/180, all 172 answers identical (its
  base `afde2f2b74` → this base changed nothing on this arm).
- L102, head vs base ON: the 8 gained are exactly the residue (d = 68, 74–76, 158, 164–166); 0 lost; 0 plans with a
  hit or a death. Of the 172 both solve, **104 answers are identical and 68 differ** (d = 4, 15–24, 26, 27, 29, 30, 42,
  43, 57–62, 65–67, 69–73, 79, 84, 88, 94, 105–114, 116, 117, 119, 120, 132, 133, 147–152, 155–157,
  159–163, 169, 174, 178): the switch also changes the walk on phases the base already solved (which hunk acted
  at each was not attributed per phase; the counts are not in the sweep rows). All 68 stay hitless into L104; plan length head − base: median −4 t (−168 … +239).
  28 phases the base solved only at the held 2,560 now solve at 640 (none moved the other way); the median work per
  phase is 728.5 (base 770).

## 5. Rows + bounded vitest runs

- `frontend/modules/seedlingDemo/axeDoorstepKeep.test.js` (default tier): **9 pass**: the switch is OFF and its wrapper
  restores (also on a throw); `corridorPrefixOutOfReach` (keeps legs outside the reach, stops at the first that enters,
  a leg that only crosses is not kept, never the aim, a stance inside keeps nothing); `withCorridorPrefix` (asks from
  the prefix's end with the rest and prefixes every candidate; no prefix = the ask as it stands); `axeDoorstepCut`
  (back to the doorstep then `back`, never below 0, a non-axe danger or a cut of 0 untouched). Made-up geometry.
- `frontend/modules/seedlingDemo/hammerAxeDoorstepKeep.train.test.js` (TRAIN tier, the leg witness; fixture: the
  l102-clock's `l102-arrival-leg-request.json.gz`, reused): **5 pass, 54 s**: the fixture; d=68 OFF refused at the
  axe; d=68 ON solved hitless into L104 (`cut` ≥ 1); d=74 OFF refused at the axe; d=74 ON solved hitless into L104
  (`kept` ≥ 1). At 2,560 without the leash arm (the ladder its series asks first). Train tier because d=74 is ~20 s a
  solve.
- **Mutants** (`mutants.txt`): `axeDoorstepCut` returning its `at` unchanged → 2 default rows + d=68 ON red;
  `withCorridorPrefix` asking from the stance with the whole corridor → 1 default row + d=74 ON red. Source restored.
- Bounded runs at the head: `axeDoorstepKeep.test.js`, `axeTurnSide.test.js`, `hammerAxeTurnSide.test.js`,
  `solverEnvChannel.test.js`, `wallLaneLeashStall.test.js`, `scripts/procgen/seedlingDivergenceSolverEnv.test.js`,
  `seedlingSolverSurface.test.js`, `lintGateLabels.test.js`: 8 files, **113 passed**; `seedlingDemo/jsRuntimeSolver*` +
  `seedlingDemo/hammerAxe*` (default tier): 11 files, **147 passed**.
- Regenerated: `census-seedling-solver-surface.mjs --write` (382 rows; `--check` GREEN; the drift was the new family
  file and call-site counts); `generate-procgen-reference.mjs` and `generate-docs-index.mjs` left no diff. No docs under
  `docs/json/developer/procgen/` changed, so the procgenDocs pins are not owed.
- The L101 turn-side witness's request (`hammerAxeTurnSide.test.js`'s fixture) with AXE_TURN_SIDE on: DOORSTEP_KEEP
  off and on give the same answer `587f06255c5c` (318 t, work 22; `kept` 0) (`tools/l101.mjs`).

## 6. Page play / game witness

Tapes from the head's ON (the full arm + `AXE_DOORSTEP_KEEP`) at 2,560 (both phases solve only at the held budget;
`tools/mktapeD.mjs`), played ×2 each on wasm `seedling_bot_ap_p4h` (`tools/play.mjs`, `GOAL_LEVEL=104`, box lock taken,
headless logic-only channel; the dev server on 8000 was started for it and stopped by PID after). Both phases are
refused by OFF and by the base's ON.

| tape | plan | mechanism | rep | finished | end | hits | contact ticks | verdict |
|---|---|---|---|---|---|---|---|---|
| l102-axe2-d68 | 662 t (model 0 hits) | (2) the lane cut short of the doorstep | 1 | yes | L104 (136,136) | 0 | 0 | GAME YES |
| l102-axe2-d68 | | | 2 | yes | L104 (136,136) | 0 | 0 | GAME YES |
| l102-axe2-d74 | 726 t (model 0 hits) | (1) far side via (136,152), stall 25 | 1 | yes | L104 (136,136) | 0 | 0 | GAME YES |
| l102-axe2-d74 | | | 2 | yes | L104 (136,136) | 0 | 0 | GAME YES |

Rows: `game/play.out`, `game/*.game{1,2}.json`. The model and the game agree; no fidelity hand-over.

## 7. Census

The switch acts only when ON, and then only at two sites:
- **(2) the lane cut** acts only where the PHASE arm's BEAMLANE lane walk is asked (every reason a beam tower's) and
  its walk's first non-phase danger names a spinning axe. In the seed-1 atlas, **only level 103 holds both a beam tower
  and a spinning axe** (beam towers (208,248), (144,200); axe (112,144)). So it can move only L103's four legs:
  `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64` (measured, +8),
  `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144` (measured, ON = base ON on all 180),
  `level_103 <- in_L102_0_96 -> exit:out_teleporter_304_144` and
  `level_103 <- in_L104_144_128 -> exit:out_teleporter_0_64` (l102-flyer census: "clear"; not swept here: the brief
  asks for the two legs above).
- **(1) the far-side prefix** acts only where AXE_TURN_SIDE is ON and asked (the corridor turns round a hit axe's hub
  against its blade) and the corridor has a leading leg outside the reach. It can move any of the axe legs (the
  axe-next census: 87 sweep legs whose room holds a spinning axe), but only under AXE_TURN_SIDE, which is itself OFF.
  Measured: the L101 witness leg (`level_101__r4c2 <- in_L100_288_96 -> exit:out_stairsup_48_96`) is unchanged
  (`kept` 0: its stance was already at the reach). Where (1) does act, the candidates change, so a leg AXE_TURN_SIDE
  already solved can take another far-side corridor; on the L102 leg that was 0 lost.

## 8. What the brief got wrong (measured)

1. **"The next lever is the axe, not the stall" — half right.** The lever is the AXE arm's, but its search was not
   short. At all 8 phases the gap was the stance the AXE arm was asked from: a cut inside the reach (d = 68/158), or
   far-side candidates that had lost the corridor's own approach (d = 74–76/164–166). The axe's own stall search,
   AXE_TURN_SIDE and the stall screen are unchanged, and solve all 8 once the stance is right.
2. **"At d = 68 and 158 the disarmed ladder never reaches the leash arm at a leash-safe stance"** is true, but it is
   not why those phases refuse: the PHASE arm's lane walk (which runs before any leash question) drove the player
   396 ticks into the axe's reach in one climb.
3. **"Every cut tried (2–3) refuses at the axe" at d = 74–76** is true of the leash cuts, and the cut is not the
   problem: the disarmed ladder alone (no leash arm) solves those phases at 2,560 once the far side keeps the
   corridor's prefix (the leg witness).
4. **"AXE_PARTIAL_STALL (with the axe-hitplan fix) … in your base"**: in the base, yes; in this leg's arm, no. The
   l102-clock recipe sets it only for L104. Adding it to the L102 arm moves 0 of the 8 (§3).
5. **"The solver usually passes that axe by its ladder's AVOID re-plan on the axe's far side"**: at these 8 phases
   AVOID is refused at the axe climb (d = 68: the corridor still probes dangerous at the hit sample; d = 74: the
   volumes cut the room). The solves here go round the far side through AXE_TURN_SIDE's via (d = 74) or the AXE
   arm's bent-via corridor from the earlier stance (d = 68), not AVOID.

## 9. Residue / hand-overs

- **Train-tier dispatch owed by the landing train**: the leg witness is `*.train.test.js`, so a slice push does not run
  it; the landing packet quotes a dispatched `train_only` run at its tip.
- **Other cuts that can stop inside an axe's reach are not changed.** Only the BEAMLANE lane walk's progress cut moved
  the player into the reach on this leg. The PHASE arm's stall `partial`, `PHASE_SERIES_PARTIAL`'s partial and
  `WALL_LANE_LEASH_STALL`'s cuts also drive a walk up to a non-phase danger; whether one of them can stop inside an
  axe's reach elsewhere is not measured (at the 8 phases none did). If one does, `axeDoorstepCut` is the shape of the
  fix.
- **The changed answers (68 phases on L102) were checked in the model only** (hitless, into L104); two plans were
  played on the game (§6). The rest are not game-witnessed.
- **Not swept:** the other two L103 legs (`level_103 <- in_L102_0_96 -> exit:out_teleporter_304_144`,
  `level_103 <- in_L104_144_128 -> exit:out_teleporter_0_64`), the only other legs hunk (2) can reach; and every axe leg
  under AXE_TURN_SIDE + this switch (hunk (1)) beyond the L101 witness.
- **The L104 arm** is the l102-clock recipe (it sets `AXE_PARTIAL_STALL`, not `AXE_TURN_SIDE`), so hunk (1) is not
  exercised there; hunk (2) can be, and no answer moved.
- **Merge note for the planner's re-merge.** `solverBot.js`: one import line after the `axeTurnSide.js` import; in the
  AXE arm's AXE_TURN_SIDE branch, the `const cands = turnSideCandidates({...})` statement becomes `const tsAsk = (from,
  rest) => turnSideCandidates({...})` plus a 4-line `const cands = AXE_DOORSTEP_KEEP.enabled ? … : tsAsk(…)`; in the
  PHASE arm's BEAMLANE branch, `const at` → `let at` and a 3-line ON-only `axeDoorstepCut` call. `solverEnvChannel.js`:
  one name. Everything else is the new `axeDoorstepKeep.js`.
- **md5 at head was measured in the primary tree** (at `4fcd4896`, the tree the base md5 was measured in). A first
  attempt from a git worktree without submodules printed the empty-input md5 `d41d8cd9…`; that run is not evidence.
- **Evidence tools** carry `$S` scratch paths; they are a recipe, not a harness. `tools/dbg-instrument.diff` is the
  scratch instrument (with the XPRE/XDOOR/XBACK prototypes) used for §3; it is not the shipped code. The shipped switch's
  answers at d = 68 (work 1,187, 662 t) and d = 74 (961, 726 t) equal the prototype's.
- No hand-over to fidelity: the four game plays agree with the model (§6).
