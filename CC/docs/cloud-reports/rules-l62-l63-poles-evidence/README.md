# Evidence: `rules-l62-l63-poles`

Real game = the committed wasm build (`seedling_bot_ap_p4h`). Case names: `L62` = the L62 pole; `L63a` = L63 tile (4,5); `L63b` = (3,17); `L63c` = (7,17).

| File | What it holds |
|---|---|
| `tools/cases.mjs`, `tools/make-tapes.mjs` | The cases, and the walker that authored the tapes by hand (no solver). |
| `tapes/*.json` | One tape per case, with its boot, items and marks. |
| `tools/play.mjs` | Plays tapes on the game, each on a fresh page. |
| `runs/play*.jsonl`, `runs/play*.log` | The results, 2 runs per case. `poleFlag` = the saved flag is set to "lit". |
| `runs/out-of-range-weapons.jsonl` | Sword, fire and wand from too far away. These prove nothing: use the `L62-near-*` rows. `play.log` still prints them. |
| `shots/*.png`, `tools/pictures.mjs` | Pictures from the game. |
| `tools/maze-reentry.mjs`, `runs/maze-reentry-*.jsonl` | The same steps on the maze engine: today (`base`) and with the scratch change. |
| `scratch-change.patch.txt` | The question 5 change. NOT applied anywhere. |
| `tools/rules-census.py`, `runs/rules-census.txt` | Every rule row the change moves, in three presets. |
| `tools/reach-census.mjs`, `runs/reach-*.txt` | Reachable checks over 1500 item sets, old against new. |
| `tools/level-certify.mjs`, `runs/certify-*.txt` | The maze certifier, old against new. |
| `runs/scratch-vitest.log`, `runs/scratch-vitest-maze-events.txt` | The bounded tests on the scratch copy. |
