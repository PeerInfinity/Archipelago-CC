# Evidence: seedling-hammer-l102-flyer

The report is `../seedling-hammer-l102-flyer.md`. The tools were run from a scratch directory, and their paths name it.
Inputs: the l103-axe capture `req-on9.jsonl.gz` line 7 (the L102 leg) and the L104 leg's capture.

| path | what |
|---|---|
| `setA.txt` | the arm's env (set A + the partial/series/ask-per-preview/beam-wall-lane switches) |
| `sweep/l102-base.jsonl` | OFF, 180 arrival phases at the page budget (re-run at 10,240 on a refusal: `big`) |
| `sweep/l102-on2.jsonl` | ON (`SEEDLING_WALL_LANE_LEASH_STALL=1`), same 180 phases; `leash` = the arm's counts |
| `sweep/l104-off.jsonl`, `sweep/l104-on2.jsonl` | the L104 leg OFF / ON, 180 phases each |
| `scripted/lw-start.jsonl` | candidate (b): stall at the arrival, plain to the doorstep, wall lane on the row, solver's rest |
| `scripted/*-d5.txt`, `*-d30.txt` | the other scripted candidates at one phase (early entry, pacing, hold variants) |
| `scripted/arm-*.sum` | the whole-corridor wall-steer emulations (hold near/far, row only) |
| `scripted/trace-solved-d0.txt` | trace of a solved d=0 walk |
| `gate/gate2-d{20,29,42}.txt` | per stall: where the leash walk exits the band, the next danger, and whether the rest solves |
| `census/leash-census.txt` | §7: the beam-tower legs, by key, with doorstep and chasers in leash |
| `game/` | the two ON tapes (d=5, d=10), the wasm p4h plays ×2 (`*.game{1,2}.json`) and `play.out` |
| `md5-base.txt`, `md5-switch.txt` | the acceptance md5 at the base and with the switch |
| `tools/` | sweep drivers (`sweepn.sh`, `phasesweep3.mjs`, `resume.sh`, `queue.sh`), `cmp.py` (gain/lost), `lw102.mjs` (scripted walks), `wallsteer102.mjs`/`armemu.mjs` (arm emulation), `gate2.mjs`, `leash-census.mjs`, `mktapeD.mjs`, `play.mjs` |
