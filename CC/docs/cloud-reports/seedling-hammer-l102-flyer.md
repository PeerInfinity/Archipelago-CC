# Seedling hammer-phase — L102 FLYER AT THE DOORSTEP (`seedling-hammer-l102-flyer`)

Cloud slice, Opus. Planner: `seedling-hammer-phase-planning-25`. ⚖ The user approved the slice on 2026-12-09
(*"(b) L102 flyer (Recommended)"*): measure first, switch-guarded OFF. Landing needs the user's own SHA-bound OK.
No planner follow-up arrived during the session.

## 1. Start SHA, head, branch

- Start: `hammer-stack-off7` @ `1fb6afad47fdd81173a14b07fc2b52833bf4fa8d`.
- Branch: `claude/seedling-l102-flyer-0imhk3`.
- Head: the commit that carries this report (`Cloud-Status: final`). The last code commit is `656e2499`.
- Evidence: `CC/docs/cloud-reports/seedling-hammer-l102-flyer-evidence/` (see its `README.md`).

## 2. The answer first

- **Switch: `WALL_LANE_LEASH_STALL`** (`SEEDLING_WALL_LANE_LEASH_STALL=1`, module `wallLaneLeashStall.js`, wrapper
  `withWallLaneLeashStall`), OFF. With it in the tree, the acceptance md5 is `391322d681b7aa0229d94b3f6906d024`, the
  same as the base's (both measured).
- **The measurement says the premise is right.** A walk that waits *outside the flyer's leash* (at the arrival), walks
  plainly to the band's doorstep and only then rides the wall lane gets 160 of the leg's 180 arrival phases solved and
  hitless (scripted walk plus the solver's own rest). That walk solves 58 of the 60 phases OFF refuses. Together with
  OFF it covers 178 of 180.
- **The solver build of that walk is NOT landable as built.** On the leg it solves 108/180 against OFF's 120/180
  (40 gained, 52 lost, no hits on either side). On the L104 leg (`level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144`) it **loses nothing**: 180/180 ON and OFF, the same 180 answers, 0 hits. The arm was asked 148 times there, and every time the stance was inside a chaser's leash (`unsafe` 148, kept 0) (`evidence/sweep/l104-*.jsonl`).
- **The game agrees with the model**: wasm `seedling_bot_ap_p4h`, two newly solved L102 arrivals (d=5, d=10), each
  played twice. All four plays were GAME YES with 0 hits and 0 contact ticks, ending in level 104. No fidelity hand-over.
- **The one thing to know first:** the flyer is beaten by *where* the walk waits, not by how long. What loses phases is
  *which* stall is kept. The arm commits to the first stall whose walk is clean past the band. Whether the rest of the
  leg then solves depends on the next hazard's clock at the cut (`spinningaxe@112,144`), and this arm does not read it.
  At d=29 the first clean stall (1) leaves a rest refused at the axe, but stall 10 solves. At d=42, stall 4 is refused
  and stall 48 solves. The fix is a selection that reads the axe's clock (the series / axe-partial owners' question,
  §9), not a different wait.

## 3. The reproduction (measured)

Leg `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64`.

- Capture: `req-on9.jsonl.gz` line 7 (0-based) of the l103-axe evidence.
- Arm: set A + `SEEDLING_AXE_TURN_SIDE=1` + `SEEDLING_PARTIAL_DODGE_REPROBE=1` + `SEEDLING_PHASE_SERIES_PARTIAL=1` +
  `SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW=1` + `SEEDLING_BEAM_WALL_LANE=1` (`evidence/setA.txt`, `tools/sweepn.sh`).
- Budget: the page's (640, held to 2,560). Each refusal was re-run at 10,240.
- Result (`evidence/sweep/l102-base.jsonl`): **120/180 solved, all hitless.** This is the brief's "120 with
  ASK_PER_PREVIEW", now measured with BEAM_WALL_LANE also on. Phases d and d+90 behave identically, as l104-cost found.

The 60 refusals:

| at 2,560 | at 10,240 | n | phases (d) |
|---|---|---|---|
| deadline, `beamtower@208,248` | refused at `spinningaxe@112,144` | 16 | 5–9, 13, 22, 78, 95–99, 103, 112, 168 |
| exhausted, `beamtower@208,248` | refused at the beam | 16 | 23–27, 45–47, 113–117, 135–137 |
| deadline, `beamtower@208,248` | refused at the beam | 12 | 10–12, 48–50, 100–102, 138–140 |
| exhausted, `spinningaxe@112,144` | refused at the axe | 8 | 68, 74–76, 158, 164–166 |
| deadline, `spinningaxe@112,144` | refused at the axe | 6 | 4, 51, 79, 94, 141, 169 |
| deadline, `beamtower@208,248` | **solves** (cost) | 2 | 77, 167 |

By the brief's classes:

- **Beam no-lane: 28** (the beam at 10,240). This is where the flyer lives; see below.
- **Axe: 14** (refused at the axe both times).
- **Beam, then the axe at 10,240: 16.**
- **Cost at 10,240: 2.**
- **Other: 0.**

No refusal names the flyer. It is the reason the beam class is refused, not the reason given.
`BEAM_WALL_LANE` was asked in every phase and kept in none (`wall.kept` = 0 over 180). The series partial was kept in
178.

- **Witness that the flyer, not the band, kills the wall-lane walks.**
  `evidence/scripted/lw-start.jsonl` d=0 tallies 91 stalls tried through the row:
  - 78 hit by `flyer@192,144`;
  - 12 hit by `beamtower@208,248` on the row;
  - 25 hit by `beamtower@144,200` on the descent.
  `evidence/scripted/trace-solved-d0.txt` traces the solved d=0 walk.
- **Where the arm holds** (the wall-lane steer, `tools/wallsteer102.mjs`, `tools/armemu.mjs`, `scripted/arm-*.sum`).
  - At tick 0 the PHASE arm's wall lane holds at the **column top (200,153)**, under the flyer's home, not at the
    doorstep. Its "soon" prices `beamtower@144,200`'s zone, which is 60+ px away, at 0.6 px/tick.
  - Later visits (tick 160 and on) stand at the doorstep (200,232). There the flyer's drop catches a stand about 50
    ticks after the walk arrives: flyer ≈0.7 px/tick against the player's ≈1.17.
- **Scripted candidates** (fresh run each; the run's own hits are the verdict; `tools/lw102.mjs`, `scripted/*-d5.txt`):

| candidate | measured |
|---|---|
| (a) enter the row early, ride the near edge | 6 phases cross clean (s0 0..5 only) |
| (a') pace the descent (16/24/32/40 px) | weak — no more than (a) |
| stall at the start within one fire period, then stand at the doorstep | 0 clean (flyer hits 503/539) |
| **(b) stall at the arrival 0..240 ticks (outside the leash), plain to the doorstep, wall lane on the row only, solver's rest** | **160/180 solved, 0 hits** (`scripted/lw-start.jsonl`) |
| whole-corridor wall steer with a far/near hold (HOLDNEAR, FAR, ROWONLY, LATE, NOHOLD) | much weaker (`scripted/arm-*.sum`) |

Candidate (b) in detail:

- 38 of its 160 need a start stall longer than 61 ticks: one 62-tick fire period of stalls is not enough, because the
  band's side per firing follows `Game.time`.
- Its failures are d = 1, 2, 67–71, 85–87, 91, 92, 157–161, 175–177.
- It solves 58 of OFF's 60 refusals. OFF ∪ (b) = 178/180.

## 4. Design + change, OFF identity

`frontend/modules/seedlingDemo/wallLaneLeashStall.js` (new) holds the switch, the counts, and three pure helpers:

- `leashSafe(chasers, at, leashOf)`: every live chaser outside its own `aggro.range`, centre to centre;
- `doorstepOf(samples, inReach)`: the last sample before the first one inside the reach;
- `gatedSteer(steer, upTo, tol)`: plain up to and including the doorstep waypoint, then the wall-lane steer.

`solverBot.js` gets one new function, `wallLaneLeashDodge`, placed before `solveSegment`, with one call site in the
PHASE arm after `BEAM_WALL_LANE`'s grid and before `phaseStall`. It has the same gate: every reason a beam tower's,
not axis-aligned, no dodge yet, not tripped. It also adds two lines in the driving block (the `driven` count, and
`if (dodge.leash && dodge.partial) return { escalations }`).

ON, the arm does this:

1. **Stance.** It asks only where every chaser is outside its leash.
2. **Doorstep.** It takes the plain walk's last sample before the hit sources' reach.
3. **Walk.** It inserts the doorstep into the corridor and walks plainly to it, then on with `beamWallLaneSteer`.
4. **Stall grid.** It stalls at the stance for 0..2·period−1 ticks, asking the deadline before each preview.
5. **Kept.** It keeps the first stall whose walk is clean *past the hit*, up to the first sample outside the sources'
   reach after the walk entered it. That walk is driven as a partial, then **re-plans from where it stands**. Failing
   that, it keeps a walk clean to its end (lane-shaped). Failing that, it applies the PHASE arm's own progress rule.

Nothing in it reads a level, a coordinate or a class name.

Measured design steps, each a fresh sweep or gate run:

- Without the doorstep inserted *into* the corridor, the walk went from the arrival straight at the doorstep, giving a
  lethal-pit truncation.
- Walks clean to their end never appear, because the axe follows the row. That is why the cut is placed past the hit.
- A partial that kept the stale waypoints still aimed back at (104,248), and the axe refused it. That is why the walk
  re-plans.
- Placing the arm *after* `phaseStall` changed nothing: the series partial is kept first in 178/180.

**Thread:** the switch is read in `solveSegment`'s PHASE arm, so on the page's solve worker and in node. No main-thread
mapper reads it.

**OFF identity:** `node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum` gives:

- base `1fb6afad47`: `391322d681b7aa0229d94b3f6906d024` (`evidence/md5-base.txt`);
- with the switch: `391322d681b7aa0229d94b3f6906d024` (`evidence/md5-switch.txt`).

## 5. Rows + bounded vitest runs

- `frontend/modules/seedlingDemo/wallLaneLeashStall.test.js` (new, default tier): **11 tests pass.** It covers:
  - OFF by default, and named exactly once in `SOLVER_ENV_NAMES`;
  - the wrapper restores the switch, also on a throw;
  - the counts keep 32 rows;
  - the rung is more than one period, by step 1;
  - `leashSafe` (inside/outside, dying, no leash);
  - `doorstepOf` (none, first sample, the last before);
  - `gatedSteer` (plain before, steered after).
- Bounded runs (by path):
  - `wallLaneLeashStall.test.js` + `solverEnvChannel.test.js` + `scripts/procgen/seedlingDivergenceSolverEnv.test.js`:
    3 files, **30 passed**;
  - `scripts/procgen/seedlingSolverSurface.test.js` + `scripts/procgen/lintGateLabels.test.js`: 2 files, **50 passed**.
- Regenerated:
  - `census-seedling-solver-surface.mjs --write` gave 382 rows, and `--check` is GREEN;
  - `generate-procgen-reference.mjs` and `generate-docs-index.mjs` left no diff.
  - No docs under `docs/json/developer/procgen/` changed, so the procgenDocs pins are not owed.
- **No leg witness row.** One phase of this leg at the page budget costs about 40 s of solve. OFF-refused/ON-solved on
  the leg is in the sweep files rather than a default-tier row, and an ON row would pin an arm that is measured as a
  net loss. If the planner wants one for a later selection fix, it belongs in the train tier.
- The train-tier dispatch is owed by whoever lands a `solverBot` change; it is not run here (§9).

## 6. Game witness

- Tapes from the solver ON at d=5 (779 ticks) and d=10 (568 ticks), arrival phases OFF refuses (`tools/mktapeD.mjs`).
- Played on wasm `seedling_bot_ap_p4h`, ×2 each (`tools/play.mjs`, box lock taken, headless logic-only channel, dev
  server on 8000, stopped by PID after).

| tape | rep | finished | end | hits | contact ticks | verdict |
|---|---|---|---|---|---|---|
| l102-leash-d5 | 1 | yes | L104 (136,136) | 0 | 0 | GAME YES |
| l102-leash-d5 | 2 | yes | L104 (136,136) | 0 | 0 | GAME YES |
| l102-leash-d10 | 1 | yes | L104 (136,136) | 0 | 0 | GAME YES |
| l102-leash-d10 | 2 | yes | L104 (136,136) | 0 | 0 | GAME YES |

Rows: `evidence/game/play.out`, `evidence/game/*.game{1,2}.json`.

The model and the game agree, so no fidelity hand-over is needed.

## 7. Census

Which legs the change can move. `tools/leash-census.mjs` (`evidence/census/leash-census.txt`) went over the seed-1
divergence-sweep legs: 896 legs, 18 of them in a level with a beam tower. For each, it took the corridor's plain walk,
its doorstep against the beam towers' phase reach, and the chasers within their own leash of the doorstep and of the
arrival.

- **Leash shape (a chaser at the doorstep, none at the arrival), 1 leg:**
  `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64`. Its door is (200,185), with `flyer@192,144` at the door.
  This is the only leg where the switch's precondition holds and the doorstep is chased.
- **Chaser at the door and at the arrival, 5 legs.** The stance is unsafe, so the arm returns without a preview:
  - `level_104 <- in_L103_0_64 -> exit:out_teleporter_0_16`
  - `level_104 <- in_L105_224_64 -> exit:out_teleporter_0_16`
  - `level_104 <- in_L105_224_64 -> exit:out_teleporter_144_128`
  - `level_105 <- in_L104_0_16 -> exit:out_teleporter_80_144`
  - `level_105 <- in_L106_256_0 -> exit:out_teleporter_224_64`
- **No chaser at the door, 3 legs.** The stance is safe, so the arm CAN run there if the PHASE arm reaches it with a
  beam reason:
  - `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144` (the brief's L104 leg). Measured in §2, the arm is asked
    there 148 times, but at the stance where the walk stands mid-leg a chaser is always within its leash, so it never
    previews: 180/180 either way. The census looks at the arrival and the doorstep only, not the mid-leg stance;
  - `level_107 <- in_L102_224_96 -> exit:out_teleporter_304_176`
  - `level_107 <- in_L108_0_32 -> exit:out_teleporter_0_48`
- **Clear (the plain walk never enters a beam reach), 9 legs.** The arm is not reached on them.

## 8. What the brief got wrong

1. **"The walk cannot wait at the doorstep" is right, but it is not where the arm waits first.** At tick 0 the PHASE
   arm's wall lane holds at the column top (200,153), about 80 px above the doorstep, under the flyer's home. Its
   steer prices `beamtower@144,200`'s band as "soon" from 60+ px. The doorstep stands (200,232) the lane-walk report
   measured are later visits (tick 160 and on). Both stances are inside the flyer's leash, so both lose to it.
2. **One fire period of stalls is not a full lane set.** `beamtower@208,248` fires 15 of every 62 visit ticks, but its
   band's side per firing follows `Game.time`. 38 of candidate (b)'s 160 solves need a start stall beyond 61 ticks.
3. **"Waiting outside the reach" is necessary, not sufficient.** The brief's step 3 assumes that a candidate that
   clears phases in a scripted walk transfers to the arm. The scripted walk took the stall that made the *whole leg*
   solve. The arm, which must commit at the band, takes the first stall clean past it, and the axe decides the rest.
   The measured transfer is −12 net (§2).

## 9. Residue / hand-overs

- **Selection against the axe's clock (hand-over to the axe-partial / series owners).** The arm's candidates are right,
  but the choice among them is not. Two ways forward:
  - rank the clean stalls by the next hazard's phase at the cut (the series partial already reads the axe's visit
    clock, `axeVisitClock`);
  - or ask the arm only after OFF's own ladder has refused (OFF ∪ ON = 160 here; OFF ∪ scripted (b) = 178).
  Both are untested here. The brief kept the axe partial and DETOUR's via-set cost out of scope, and they were not
  touched.
- **Leg witness row:** not built (§5). Owed in the train tier if a selection fix lands.
- **Train-tier dispatch:** owed by the landing train for any `solverBot` hunk (`unittests_frontend.yml` `train_only`);
  not run here.
- **Merge note for the planner:** the hunks are one new function before `solveSegment`, one call site after the
  `BEAM_WALL_LANE` block, two lines in the dodge-driving block, and one import line. No reformatting, no renames.
