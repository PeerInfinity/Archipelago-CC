# Evidence of `rules-pole-credits`

- `shots/`: L62 in the maze after striking its pole, leaving and coming straight back, and the Locations panel at that moment;
  `-before` = main `561f1761`, `-after` = this branch.
- `runs/play-{before,after}.jsonl`: the played session, one line per pole and moment (traps, reports, items held, checks).
- `runs/rules-census-*.txt`: every changed row of each regenerated rules file. `runs/reach-census-*.txt`: 1500 item sets.
- `runs/certifier-by-name.txt`: both sources, both arms, before and after, compared by name, and the problems listed.
- `runs/er-sweep-1-6.txt`: the ER sweep, before and after.
- `runs/mutant-no-credits-vitest.log`: this branch with the credits taken out of the derivation.
  `runs/mutant-old-presets-vitest.log`, `runs/mutant-inapp.txt`: the new tests on main's code and presets.
- `tools/play-pictures.mjs <port> <label> <out>` plays and takes the pictures. `tools/mount-key.mjs <rules.json>` prints the
  L69 record's mount key. `rules-census.py` and `reach-census.mjs` are copies of the earlier slices' tools.
  `maze-reentry.mjs` (copied) drives the engine without a browser.
