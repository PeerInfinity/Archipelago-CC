# Seedling hammer-phase — L102 STALL SELECTION BY THE AXE CLOCK (`seedling-hammer-l102-clock`)

Cloud slice, Opus. Planner: `seedling-hammer-phase-planning-25`. ⚖ The user approved the slice on 2026-12-10
(*"(a) L102 axe clock (Recommended)"*): measure first, switch-guarded OFF. Landing needs the user's own SHA-bound OK.
No planner follow-up arrived during the session.

## 1. Start SHA, head, branch

- Start: `hammer-base-l102clock` @ `afde2f2b747739982f02fed97d4b74aaf772233c`.
- Branch: `claude/l102-axe-clock-stall-1565rr`.
- Head: the commit that carries this report (`Cloud-Status: final`). The last code commit is `5a24672a`.
- Evidence: `CC/docs/cloud-reports/seedling-hammer-l102-clock-evidence/` (see its `README.md`).

## 2. The answer first

- **Switch: none new.** The change lives inside `WALL_LANE_LEASH_STALL` (still OFF; `SEEDLING_WALL_LANE_LEASH_STALL=1`).
  The acceptance md5 is `391322d681b7aa0229d94b3f6906d024` at the base and at the head (both measured).
- **L102 arrival leg** (`level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64`, 180 arrival phases, budget 640 then
  2,560, the l102-flyer arm): OFF solves 120, the base's ON 108 (+40/−52), the head's ON **172 (+52/−0), all hitless**.
  It solves 52 of OFF's 60 refusals and loses none of OFF's 120.
- **L104 leg** (`level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144`): ON = OFF on all 180 phases: 180/180 both, 0 hits, all 180 answers identical to the l102-flyer report's L104 OFF. The disarmed ladder never reached the arm at a leash-safe stance there (`reachable` 0 on all 180), so the series never ran.
- **Game:** two arrivals that both OFF and the base's ON refused (d=22, d=26), the head's ON tapes played twice each on
  wasm `seedling_bot_ap_p4h`: four GAME YES (L104, 0 hits, 0 contact ticks).
- **The one thing to know first:** the cut cannot be ranked by a PREVIEW of the rest. From a cut the real rest solves,
  the solver passes the axe by its ladder's AVOID re-plan (13 work units), which no preview takes; a lookahead that
  previewed the rest with a stall at the cut certified 0 of the 8 cuts it asked at d=29, six of which the solver solves
  from (l102-flyer `gate2-d29`: stalls 10–19). So the shipped selection asks the SOLVER: `solveAnytime` first solves with the arm disarmed (OFF's ladder, so
  nothing OFF solves can be lost), and only a refusal whose ladder reached the arm at a leash-safe stance asks the arm,
  then the arm's next distinct cut, each a whole solve, all on one more budget the request's size. That is design (b)
  with design (a)'s ranking done by the rest's own answer. Measured over all 180 phases, the preview lookahead certified no cut (0 of 12,288 asks), so ON with it = OFF.

## 3. The reproduction (measured)

Capture `req-on9.jsonl.gz` line 7, `requests[1]`; the arm and the recipe are the l102-flyer report's (`setA.txt`,
`tools/sweepn.sh`); page budget 640, held 2,560.

| sweep (base `afde2f2b74`) | solved | vs OFF | hits | answers |
|---|---|---|---|---|
| OFF (`sweep/l102-off.jsonl`) | 120/180 | — | 0 | all 180 byte-identical to the l102-flyer report's `l102-base` |
| ON (`sweep/l102-on.jsonl`) | 108/180 | +40 / −52 | 0 | all 180 identical to its `l102-on2` |
| ON + `DETOUR_LAZY_VIAS` (`sweep/l102-ondlv.jsonl`) | 108/180 | +40 / −52 | 0 | all 180 identical to ON |

- OFF never solves this leg at 640: all 120 solves are at the held 2,560. OFF's 60 refusals (at 2,560): 30
  `beamtower@208,248` at the deadline, 16 `beamtower@208,248` exhausted, 8 `spinningaxe@112,144` exhausted, 6
  `spinningaxe@112,144` at the deadline.
- **The 52 lost phases** (d = 15–21, 29, 30, 42, 43, 57–62, 65–67, 69–73, 84, 105–111, 119, 120, 132, 133, 147–152,
  155–157, 159–163, 174). The arm kept one cut in each (`leash.kept` 1, driven 1). The first refusal of the rest, at
  2,560, the ladder exhausted in all 52:
  - 46 at `spinningaxe@112,144` (the next hazard after the cut);
  - 6 (d = 69–71, 159–161) at `flyer@192,144`'s drop column, at the cut itself (≈(104,231), where the walk re-plans).
- **Does a later clean stall solve them?** Yes, for 46 of the 52 (`sweep/l102-lostcuts.jsonl`, `tools/lostcuts.mjs`: the arm armed at 2,560, its first `k`
  distinct cuts passed over, `k` = 0..3, the series bypassed). The second cut solves 22, the third 16, the fourth 8,
  all hitless into L104. The 6 that no cut of the first four solves (d = 17–19, 107–109) refuse at the axe at every
  cut (stalls 0, 3, 66, 119); OFF solves all 6 at 2,560. At d = 69–73 and 159–163 one refused cut's message names no
  hazard (`solverBot(wasm-exit-10…`; this tool solves at 2,560 directly, not 640 then the held 2,560, so its message
  differs from the ON sweep's flyer column), and the solving try's kept cut has no stall row (`cut` null). So the loss is the SELECTION, as the
  l102-flyer report said: a later cut solves, and OFF's own answer covers the rest.

## 4. Design + change, OFF identity

### What was measured first: design (a) as a preview lookahead (not shipped)

`tools/design-a-preview.diff` (worktree `va`): each cut the arm would keep (clean past the band) is played on a fork up
to the cut, the rest is planned from there (`planWaypoints` to the climb's aim), and previewed after a stall at the cut
of 0, 4, … up to the NEXT hazard's period (the axe's `period`, 72, off its own danger source); the cut is kept only when
one rest preview is clean or passes every hazard's reach before a non-hazard danger, else the next cut, and at most 8
distinct cuts; none certified → the arm keeps nothing and the PHASE arm goes on (`phaseStall`, OFF's path).
- d=29 (`design-a/`): 0 of 8 cuts certified (stalls 1, 3, 10, 12, 13, 16, 17, 19; cuts 298–316). The stall-0 rest
  from cut 299 meets `spinningaxe@112,144` at t386; every cut's LAST stall meets `flyer@192,144` (a walk that stands at
  the cut waits for the flyer). The solver's own rest from that cut (`tools/gate3.mjs`, `design-a/d29-solver-rest.txt`)
  solves in its dashless pass with 13 work units: it turns right at y≈168 and passes the axe on its far side to
  (136,144), where the preview's corridor goes up to (104,136) beside the hub. From stall 1's cut (316) the solver's
  rest refuses at the axe after 1,918 units.
- Its sweep: 180 phases (`design-a/l102-preview.jsonl.gz`): 120/180, 0 hits, all 180 answers identical to
  OFF. The arm was asked 12,288 times and certified no cut, so it never kept one and the PHASE arm went on to OFF's
  path every time. As a selection it is a no-op: safe (0 lost) and useless (0 gained). The shipped series beats it by 52.

### Shipped: the cut chosen by the rest's own answer

`wallLaneLeashStall.js` § L102 CLOCK; three hunks.

- **`jsRuntimeSolver.solveAnytime`** (one new function `leashCutSeries`, one call before the pass loop; ON only):
  1. solve the request with the arm DISARMED (`withWallLaneLeashSelect({armed: false})`): the ladder without the arm;
  2. a plan, a divergence, or a refusal whose ladder never reached the arm at a leash-safe stance (`reachable` 0) is
     the answer (`leashSeriesAsks`);
  3. else solve again with the arm armed and its first `skip` distinct cuts passed over, `skip` = 0, 1, 2, 3
     (`WALL_LANE_LEASH_STALL_RUNG.cuts` 4), each a whole `solveAnytime`, sharing ONE more budget the request's size
     split evenly over the tries still to run (`leashCutBudget`); a try whose arm kept no cut ends the series;
  4. the first plan is the answer (`plan.leashCut` = its cut index); all refused → OFF's refusal. Rows carry `leash`;
     a try's budget cut is `leashLimit`, so the held retry still reads the ladder's own `limit`; `onPass` hears the first
     solve only.
- **`solverBot.wallLaneLeashDodge`**: before each of its three keeps (past the band / clean / progress), `passed(kind,
  walk, n)` passes the cut over when it is among the first `skip` distinct cuts (`leashCutPassed`). A cut is the kind
  and the tick the walk is driven to (`leashCutKey`); two cuts of one kind within `near` 4 ticks are one cut (d=29's
  stalls 1 and 3 cut one tick apart and both rests refuse at the axe, l102-flyer `gate2-d29`).
- **`solverBot` call site**: disarmed, the arm's gate (every reason a beam tower's, no dodge, not tripped, not
  axis-aligned) counts `reachable` when `leashSafe` holds at the stance, instead of asking the arm.

Nothing reads a level, a coordinate or a class name. ⛓ **Thread:** `solveAnytime` and `solveSegment`, i.e. the page's
SOLVE WORKER and node; no main-thread mapper reads it.

Why no new switch: the change is the selection of `WALL_LANE_LEASH_STALL`'s own cuts and lands OFF with it; the arm's
measured-as-built shape (keep the first cut, inside the first solve) is not worth keeping separable (108 < 120).

**OFF identity:** `node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum` = `391322d681b7aa0229d94b3f6906d024`
at the base `afde2f2b74` and at the head (`md5-base.txt`, `md5-head.txt`).

## 5. Rows + bounded vitest runs

- `frontend/modules/seedlingDemo/wallLaneLeashStall.test.js` (default tier): **24 pass** (11 before + 13): the
  selection state and its wrapper (restores on a throw); `leashCutKey`; `leashCutPassed` (skip 0, the first `skip`
  distinct, `near` merges, another kind, a cut met again keeps its answer); `leashSeriesAsks` (refusal only, and only
  when the arm was reachable); `leashCutBudget` (none, the even split with carry, 0 when spent); the counts' shape.
- `frontend/modules/seedlingDemo/hammerWallLaneLeashStall.train.test.js` (TRAIN tier, the leg witness the l102-flyer
  report owed; fixture `fixtures/hammer-l102-clock/l102-arrival-leg-request.json.gz`, 87 KB): **4 pass, 128 s** — the
  fixture; d=22 OFF refused; d=22 ON solved by the fourth cut (`leashCut` 3, `cutTried` 4), hitless into L104, the
  series' work ≤ 640; d=29 ON solved by the second cut. Train tier because one phase is ~a minute of solve.
- **Mutant** (`leashCutPassed` returns false: every try keeps the first cut): 3 default rows and the d=22 ON leg row go
  red (`mutant-skip-reverted.txt`).
- Bounded runs at the head: `wallLaneLeashStall.test.js` + `solverEnvChannel.test.js` +
  `scripts/procgen/seedlingDivergenceSolverEnv.test.js` + `scripts/procgen/seedlingSolverSurface.test.js` +
  `scripts/procgen/lintGateLabels.test.js`: 5 files, **93 passed**; `frontend/modules/seedlingDemo/jsRuntimeSolver*`
  (default tier): 8 files, **137 passed**.
- Regenerated: `census-seedling-solver-surface.mjs --write` (382 rows; `--check` GREEN; the drift was call-site
  counts); `generate-procgen-reference.mjs` and `generate-docs-index.mjs` left no diff. No docs under
  `docs/json/developer/procgen/` changed, so the procgenDocs pins are not owed.

## 6. Page play / game witness

Tapes from the head's ON at the page's first budget (640; `tools/mktapeD.mjs`), played ×2 each on wasm
`seedling_bot_ap_p4h` (`tools/play.mjs`, box lock taken, headless logic-only channel, dev server on 8000 stopped by PID
after). Both phases were refused by OFF and by the base's ON.

| tape | plan | cut | rep | finished | end | hits | contact ticks | verdict |
|---|---|---|---|---|---|---|---|---|
| l102-clock-d22 | 562 t | 4th (`leashCut` 3) | 1 | yes | L104 (136,136) | 0 | 0 | GAME YES |
| l102-clock-d22 | | | 2 | yes | L104 (136,136) | 0 | 0 | GAME YES |
| l102-clock-d26 | 567 t | 2nd (`leashCut` 1) | 1 | yes | L104 (136,136) | 0 | 0 | GAME YES |
| l102-clock-d26 | | | 2 | yes | L104 (136,136) | 0 | 0 | GAME YES |

Rows: `game/play.out`, `game/*.game{1,2}.json`. The model and the game agree; no fidelity hand-over.

## 7. Census

The change acts only when `WALL_LANE_LEASH_STALL` is ON. Then every request pays one disarmed solve (OFF's ladder:
the same answer as OFF, so every leg OFF solves is unchanged), and the series runs only on a REFUSAL whose ladder
reached the arm's gate (every reason a beam tower's, no dodge, not tripped, not axis-aligned) at a stance outside every
chaser's leash (`reachable` > 0). So it can move only a leg that OFF refuses and on which the PHASE arm is asked with a
beam reason at a leash-safe stance. Against the l102-flyer report's census of the seed-1 divergence-sweep legs
(`evidence/census/leash-census.txt` there: 896 legs, 18 in a level with a beam tower):

- **Leash shape, 1 leg:** `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64`. Moved: 120 → 172 (§2, §3).
- **No chaser at the door, 3 legs** (the stance can be safe):
  - `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144`: measured, 180/180 ON = OFF, identical answers (`sweep/l104-ser.jsonl`). `reachable` is 0 on all 180 phases: as the l102-flyer report found, a chaser is within its leash wherever the walk stands mid-leg, so the series is never asked
  - `level_107 <- in_L102_224_96 -> exit:out_teleporter_304_176` and
    `level_107 <- in_L108_0_32 -> exit:out_teleporter_0_48`: CAN move, if OFF refuses them at some phase and the walk
    reaches the arm at a leash-safe stance; not swept here (the brief asks for L102 and L104 only). Where they do, the
    worst case is OFF's own refusal, returned after the series.
- **Chaser at the door and at the arrival, 5 legs** (`level_104 <- in_L103_0_64 -> exit:out_teleporter_0_16`,
  `level_104 <- in_L105_224_64 -> exit:out_teleporter_0_16`, `level_104 <- in_L105_224_64 -> exit:out_teleporter_144_128`,
  `level_105 <- in_L104_0_16 -> exit:out_teleporter_80_144`, `level_105 <- in_L106_256_0 -> exit:out_teleporter_224_64`):
  the census reads the arrival and the doorstep, not the mid-leg stance, so these can move only where a mid-leg stance
  is leash-safe; the answer is OFF's on any phase where it is not.
- **Clear, 9 legs:** the arm is never asked; ON = OFF.
- Every other leg (878 with no beam tower): the arm's gate never passes, so `reachable` is 0 and ON = OFF, at the cost
  of the disarmed solve, which is OFF's solve.

## 8. What the brief got wrong (measured)

1. **Design (a) as the brief words it ("rank the clean stalls by the next hazard's phase at the cut") does not rank
   anything the solver can use.** The axe's phase at the cut does not say whether the rest solves: the real rest passes
   the axe by the ladder's AVOID re-plan, on the axe's far side, which neither the clock nor a preview walk models. At
   d=29 a preview over the axe's whole period certified 0 of 8 cuts, six of which the solver solves from (§2, §4).
   What works is (a)'s ORDER (try the cuts in turn) with the solver's own rest answer as the rank, inside (b)'s shell.
2. **Design (b) cannot sit inside the arm.** "Ask the arm only after the ladder without it has refused" needs the
   ladder's whole answer, which exists only at `solveAnytime`'s level (both passes, the held budget); a check inside
   `solveSegment` sees one segment. So the series is one new function in `jsRuntimeSolver.js` plus a cut filter in the
   arm, not a change inside the arm alone.
3. **"DETOUR_LAZY_VIAS moved this leg 120 → 122 on its own"** is not seen on the ON arm: ON + `DETOUR_LAZY_VIAS` = ON on
   all 180 phases (108/180, identical answers). It does not reach the phases the arm loses.
4. **OFF never solves this leg at the page's first budget (640).** Every OFF solve is at the held 2,560, so the series'
   disarmed first solve refuses at 640 on every phase and the series runs there. Of the 52 gains, 42 are solved at 640
   and 10 at the held 2,560 (`sweep/l102-ser.jsonl` `budget`); 40 by the arm's first cut and 12 by a later one.
5. **The "first clean stall" was only half the loss.** 46 of the 52 lost phases refuse at the axe, as the brief says;
   the other 6 (d = 69–71, 159–161) refuse at `flyer@192,144`'s drop column at the cut itself, before the axe.

## 9. Residue / hand-overs

- **8 L102 phases still refused** (d = 68, 74–76, 158, 164–166), all at `spinningaxe@112,144`. At d = 68 and 158 the
  disarmed ladder never reaches the arm at a leash-safe stance (`reachable` 0), so the series is not asked; at d = 74–76
  and 164–166 every cut tried (2–3) refuses at the axe. These are the l102-flyer report's "exhausted at the axe" class:
  the next lever is the axe, not the stall.
- **Cost.** On a refused leg whose ladder reached the arm, the series spends up to one more budget the request's size
  (split over the tries); a leg OFF solves, or whose arm is not reachable, pays nothing extra. On this leg the summed
  work was LOWER than OFF's (median 786 vs 1,629 units per phase), because most phases solve at 640 instead of 2,560.
- **Train-tier dispatch owed by the landing train**: the leg witness is `*.train.test.js`, so a slice push does not run
  it; the landing packet quotes a dispatched `train_only` run at its tip.
- **Merge note for the planner's re-merge.** `solverBot.js`: the import line; in `wallLaneLeashDodge`, one local helper
  (`cuts`, `passed`) and one `if (passed(...)) continue;` before each of the three keeps; the call site's new disarmed
  branch. `jsRuntimeSolver.js`: the import, one call before `let best = null;` in `solveAnytime`, the new function
  `leashCutSeries`. Everything else is in `wallLaneLeashStall.js`.
- **L104 OFF at this base was re-measured on 41 phases only** (`sweep/l104-off-partial.jsonl`, all identical to the
  l102-flyer report's L104 OFF); the full 180-phase OFF is the flyer report's (`sweep/l104-off-flyer.jsonl`).
- **Not run:** the head's ON + `DETOUR_LAZY_VIAS` sweep (stopped for time; the base's ON + DLV = ON, §3).
- **Evidence tools** carry scratch paths (`$S/...`) from this session; they are a recipe, not a runnable harness.
- No hand-over to fidelity: the four game plays agree with the model (§6).
