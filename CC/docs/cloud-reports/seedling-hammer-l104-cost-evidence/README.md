# seedling-hammer-l104-cost evidence

MEASURE-ONLY tools and outputs for `CC/docs/cloud-reports/seedling-hammer-l104-cost.md`.

- **Captures** (not copied; they are in the l103-axe evidence): `capture/req-A.jsonl.gz` (the L104 leg; request 1 is the
  page's 2560 request and equals the committed fixture `fixtures/hammer-l103-axe/l103-leg-request.json.gz`,
  `tools/fxcheck.mjs`) and `capture/req-on9.jsonl.gz` (9 legs; line 7 is `level_103 <- in_L102_0_96 ->
  exit:out_teleporter_0_64`, the L102 leg, extracted as `reqL102.jsonl`).
- **Env:** `setA.txt` for every run, plus the switches each script names.
- **Tools.** Copied unchanged from the beam-tower evidence: `phasesweep2.mjs`, `mktapeD.mjs` and `play.mjs` (only the
  lock name differs). `phasesweep3.mjs` is `phasesweep2` with `LINE=`. New: `stagecount.mjs` (one dashless pass with
  fine checkpoints and a counting `shouldStop`; every ask attributed to its site and to the innermost frames of its
  stack), `timeit.mjs` (wall ms per unit), the sweep runners `run104.sh`, `run102.sh` and `runcap.sh`, `diff.py`, and
  `leg-census-phase.mjs` (the beam-tower census widened to every level with a beam tower OR a lava chain).
- **Outputs:**
  - `sweep/l104-{off,on}.jsonl`: the L104 leg, 180 arrival phases, the page ladder (640 → 2560), set A +
    `AXE_PARTIAL_STALL` + `PHASE_SERIES_PARTIAL`, with the switch OFF/ON.
  - `sweep/l102-{off,on}.jsonl`: the L102 leg, 180 phases, set A + `AXE_TURN_SIDE` + `PHASE_SERIES_PARTIAL`.
  - `sweep/cap-{off,on}.jsonl`: all 9 captured legs, d 0–29, set A.
  - `measure/stages-32.jsonl`: the per-site units of the 16 distinct phases (of the 32) OFF/ON, unbudgeted.
  - `measure/stack-d55.txt`: the stack split and the site sequence.
  - `measure/timing.txt`: ms per unit.
  - `game/`: the two witness tapes and their wasm p4h rows (×2 each).
  - `survey/`: the whole-route survey comparisons (`tools/cmp-survey.cjs`, copied from the l16-pit evidence) and the
    step lines of all four runs.
  - `leg-census-phase.txt`: the static leg census.
