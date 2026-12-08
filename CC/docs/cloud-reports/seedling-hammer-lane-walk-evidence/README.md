# seedling-hammer-lane-walk evidence

MEASURE-ONLY tools and outputs for `CC/docs/cloud-reports/seedling-hammer-lane-walk.md`.

- **Captures** (not committed; they are in the l103-axe evidence of the history repo):
  `capture/req-A.jsonl.gz` (the L104 leg, `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144`), gunzipped
  to `cap/reqA.jsonl`, and `capture/req-on9.jsonl.gz` ROW 7 (the L102 leg, `level_103 <- in_L102_0_96 ->
  exit:out_teleporter_0_64`; the file holds 9 rows and the tools read the first), extracted to `cap/reqL102leg.jsonl`.
- **Env** for every run: `setA.txt`, plus per leg (`tools/sweep.sh`): the L104 leg `SEEDLING_AXE_PARTIAL_STALL=1`, the
  L102 leg `SEEDLING_AXE_TURN_SIDE=1`; both `SEEDLING_PHASE_SERIES_PARTIAL=1` (the base's state of the art).
- **Tools** (copied from the beam-tower evidence unless named new):
  - `lib.mjs`, `floor.mjs`, `phasesweep2.mjs` (beam-tower's; `phasesweep2` gained the `BEAM_WALL_LANE` counts,
    `ROWS=1` and `MSG=<n>`);
  - new `classify.mjs`: per arrival, the beam's fire windows and whether each leaves a PER-UPDATE lane on one side of
    the band for the whole window (strict: the planner's floor 241..252; loose: the physics' no-fall 238.45..255);
  - new `wallsteer.mjs` (v2): the scripted wall-side lane steer (previewWalk's `steer` hook) — the measured prototype of
    `frontend/modules/seedlingDemo/beamWallLane.js`;
  - new `lanewalk.mjs`: the kept axe partial as prefix, the walk to the doorstep, a doorstep stall 0..61, the row
    walked with the steer, then the rest after a stall 0..40; every candidate driven on a FRESH run (its hits are the
    verdict). `MODSTEER=1` uses the module's steer instead;
  - new `trace1.mjs` (one candidate's path, keys, band and the steer's aim), `phys.mjs` (the row's physics edges:
    a fall into the lethal pit at y > 255 and y < 238.45);
  - `sweep.sh` (a leg's 180-phase sweep in 4 shards), `lw.sh` (the lane walk over 180 phases), `env.sh`.
- New `lane-census.mjs` → `lane-census.txt` (the leg census, §7), `summ.py` (a base/ON sweep comparison),
  `mktapeD.mjs` and `play.mjs` (beam-tower's tape maker and wasm player).
- **Outputs** (`sweep/`): `l104-base.jsonl` and `l102-base.jsonl` (the base sweeps, `BIG=10240`), `l104-classify.txt`
  and `l102-classify.txt`, `lw-steer2.jsonl` (the scripted lane walk), `l104-on.jsonl` and `l102-on.jsonl` (the switch
  ON), and `l104-on-nogrid.jsonl` (the first cut, without the doorstep grid).
- **Game** (`game/`): the tapes, the two game rows per tape and the `ROW` lines (`play-*.rows.txt`).
