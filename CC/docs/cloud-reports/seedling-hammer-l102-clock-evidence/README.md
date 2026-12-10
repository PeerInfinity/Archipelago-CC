# Evidence: seedling-hammer-l102-clock

The report is `../seedling-hammer-l102-clock.md`. The tools were run from a scratch directory, and their paths name it
(`…/scratchpad/w`); `base`, `vb`, `va` and `dev` there were git worktrees: `base` = the start SHA, `vb` = the shipped
selection (byte-identical to the branch's `wallLaneLeashStall.js`, `solverBot.js`, `jsRuntimeSolver.js`), `va` = the
design-(a) preview lookahead (measured, not shipped; its diff is `tools/design-a-preview.diff`).

Inputs: the l103-axe capture `req-on9.jsonl.gz` line 7 (0-based; the L102 arrival leg `level_103 <- in_L102_0_96 ->
exit:out_teleporter_0_64`, `cap/reqL102leg.jsonl`) and its `req-A.jsonl.gz` line 0 (the L104 leg `level_103 <-
in_L104_144_128 -> exit:out_teleporter_304_144`, `cap/reqA.jsonl`), both `requests[1]`. The L102 capture is also the
leg witness's fixture (`frontend/modules/seedlingDemo/fixtures/hammer-l102-clock/`).

| path | what |
|---|---|
| `setA.txt` | set A (the env every sweep exports); the sweep scripts add the arm's switches (`tools/sweepn.sh`, `sweepr.sh`) |
| `md5-base.txt`, `md5-head.txt` | the acceptance md5 at the start SHA and at the head |
| `sweep/l102-off.jsonl` | OFF (the arm's switches, `WALL_LANE_LEASH_STALL` unset), 180 arrival phases, budget 640 then 2,560 |
| `sweep/l102-on.jsonl` | the base's ON (`SEEDLING_WALL_LANE_LEASH_STALL=1`), same 180 phases (= the l102-flyer report's `l102-on2`) |
| `sweep/l102-ondlv.jsonl` | the base's ON + `SEEDLING_DETOUR_LAZY_VIAS=1` |
| `sweep/l102-ser.jsonl` | the head's ON: the cut series (`leash.solves`/`cutTried`/`cutSolved`/`cwork` = its counts) |
| `design-a/l102-preview.jsonl.gz` | design (a) as a preview lookahead (`va`), not shipped, 180 phases |
| `design-a/d29-*` | d=29: the preview's rows and rests, and the solver's own rest from the cut (`tools/gate3.mjs`) |
| `sweep/l104-off-flyer.jsonl` | the L104 leg OFF, 180 phases (the l102-flyer report's) |
| `sweep/l104-off-partial.jsonl` | the L104 leg OFF re-measured at this base, 41 phases (all identical to the flyer's) |
| `sweep/l104-ser.jsonl` | the L104 leg, the head's ON, 180 phases |
| `sweep/l102-lostcuts.jsonl` | the 52 phases the base's ON lost: the arm armed with its first k distinct cuts passed over (k = 0..3), one solve each at 2,560 |
| `game/` | the two witness tapes (d=22, d=26, the head's ON at 640), the wasm p4h plays ×2 (`*.game{1,2}.json`) and `play.out` |
| `mutant-skip-reverted.txt` | the mutant (`leashCutPassed` returns false): the rows that go red |
| `tools/` | `sweepn.sh`/`sweepr.sh` (180-phase sweeps in 4 strided shards), `ps4.mjs` (one phase, the l102-flyer `phasesweep3.mjs` with `ROOT`), `cmp.py` (gain/lost vs OFF), `one.sh` (one phase), `gate3.mjs` (the solver's rest from a captured cut), `lostcuts.mjs`, `mktapeD.mjs`, `play.mjs` |
