# seedling-hammer-beam-tower evidence

MEASURE-ONLY tools and outputs for `CC/docs/cloud-reports/seedling-hammer-beam-tower.md`. Tools copied from the
l103-axe evidence (`lib`, `replay`, `one`, `phasesweep`, `map3`, `reach`, `twostall`) are unchanged but for paths;
new: `beamtrace` (the tower's fire windows per arrival), `lanefree` (free centre-y per window), `pockethop` (stance
DFS: legs walked by the solver's own `previewWalk`, each candidate driven on a fresh run), `legtime`, `floor`.
Captures (not committed; they are in the l103-axe evidence): `capture/req-A.jsonl.gz` (the L104 leg) and
`capture/req-on9.jsonl.gz` (row `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64`, the L102 leg).
Env for every run: `setA.txt` (+ the switch named per file).
