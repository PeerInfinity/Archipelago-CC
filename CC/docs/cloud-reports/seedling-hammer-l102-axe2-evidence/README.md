# Evidence: seedling-hammer-l102-axe2

The report is `../seedling-hammer-l102-axe2.md`. Tools ran from a scratch directory (`$S`); `base`, `head` and `dbg`
there were git worktrees: `base` = `46e54c48f3`, `head` = `4fcd4896` (the switch), `dbg` = the base plus the scratch
instrument and prototypes in `tools/dbg-instrument.diff` (measurement only, never committed as code).

Inputs: the l103-axe capture `req-on9.jsonl.gz` line 7 (the L102 arrival leg `level_103 <- in_L102_0_96 ->
exit:out_teleporter_0_64`; byte-equal to `fixtures/hammer-l102-clock/l102-arrival-leg-request.json.gz`) and its
`req-A.jsonl.gz` line 0 (the L104 leg `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144`), both `requests[1]`.
The env is the l102-clock evidence's `setA.txt` plus the arm's switches (`tools/sweep.sh`).

| path | what |
|---|---|
| `md5-base.txt`, `md5-head.txt` | the acceptance md5 at the base and at `4fcd4896` (primary tree) |
| `repro/eight-base.jsonl` | the 8 residue phases at base, the l102-clock ON arm (`tools/eight.sh`) |
| `repro/d68-*`, `repro/d74-*` | OFF's (= the disarmed ladder's) refusal, its climbs, the AXE arm's stall and far-side candidates |
| `repro/d68-on-rows.json` | d=68 with the prototype ON: the climbs (the bent-via corridor) |
| `levers/four-*.jsonl` | existing switches added to the ON arm, d = 68, 74, 75, 76 |
| `sweep/l102-baseon.jsonl`, `sweep/l102-headon.jsonl` | the L102 leg, 180 phases, base ON and head ON + `AXE_DOORSTEP_KEEP` |
| `sweep/l104-baseon.jsonl`, `sweep/l104-headon.jsonl` | the L104 leg, the same |
| `mutants.txt` | the two mutants' red rows |
| `game/` | the d=68 and d=74 tapes (head ON at 2,560), the wasm p4h plays ×2 (`*.game{1,2}.json`) and `play.out` |
| `tools/` | `sweep.sh`, `eight.sh`, `four.sh` (sweeps), `ps4.mjs` (one phase), `diag.sh`/`diag.mjs` (one solve with the scratch instrument), `cmp2.py`, `l101.mjs`, `mktapeD.mjs`, `play.mjs`, `chain.sh`, `dbg-instrument.diff` |
