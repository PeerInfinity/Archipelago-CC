# seedling-hammer-tentacle-243 evidence

Measurement only (nothing here is imported by the app).

- **The request.** re-measure-13's A1 capture holds entries 19/37/38/39 only, so its 24:3 is not on file. re-measure-12's A1
  capture (`claude/whole-game-remeasure-12-vi66rx`, `CC/docs/cloud-reports/seedling-whole-game-wasm-remeasure-12-evidence/A1.requests-19-24-37-38.jsonl.gz`)
  holds entry 24: its request 3 is the same goal (`wasm-exit-57`, L57 boot (96,160), `rng.seed` 29896057, `seam.time` 43620)
  and its page answer was the same `ea358a138d43`. Fetched to a scratch dir as `r12-A1.jsonl`; the jobs name that path.
  `SEAM_SHIFT=16` puts it at re-measure-13 A1's seam (43636); it answers the same.
- `tools/solve2.mjs`: chaser-stand's `solve.mjs` (STACK4's) + `RNG_SHIFT=<k>` (the arrival's `rng.seed` stepped k draws
  forward, or back for k < 0, by the game LFSR's own step and its inverse) and a `tb` column (each `tentaclebeast` verb
  call: its ticks, hits, chooser rule, variant, and each variant's `hits/spent` or why it failed), via `tb-hook.mjs`
  (an in-memory loader patch). `grid-hook.mjs`: `TB_GRID=<json>` replaces the variant table (measurement only).
  `pit.test.mjs`: the committed `tb-hitless-pit` / `tb-hitless-door` stagings at a seed, OFF vs grid ON.
- `measure/`: `clock-band-base` (seam.time −200…+200, step 4), `rng-band-64-base` (±64 draws), `rng-band-512-base`
  (±512 draws = 1025 states; the ±64 rows included; `.jsonl.gz` raw), `rng-band-grid-on` (the 18 hit states + ±64, grid ON;
  `rng-band-grid-on.CONTAMINATED` is NOT here: a first ON run overlapped a mutant run and was discarded, see the report §5),
  `allplus-243.jsonl` (the 11 ALL+ names on the base, OFF/ON, at shift 0 and +12), `t863-ticks.txt` (the per-tick fight at
  the hit), `md5-*.txt` (OFF identity).
- `survey/`: `--through=end` OFF and ON (`.json.gz`) and `survey-compare.txt`.
- `sweep/`: the 11 L57/L89 legs by key, OFF and `--solver-env=SEEDLING_TENTACLE_HITLESS_GRID=1` (rows + `compare.txt`).
- `game/`: the p4g fresh-page witnesses of A1 24:3 (grid ON, and the OFF control): `tools/reqwitness2.mjs`.
