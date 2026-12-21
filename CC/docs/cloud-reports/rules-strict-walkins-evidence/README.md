# rules-strict-walkins evidence (Phase 1: the game)

Every run is the wasm game `seedling_bot_ap_p4h/game.html` (the base's default build; the `flash_panel.wasm` of
`frontend/presets/seedling_playthrough/AP_1`), headless logic-only (`CHANNEL: headless logic-only` proved per page), on a FRESH
page, under the box lock, against a dev server on :8000 at origin/main `2abf3412b7`.

- `tools/walkin.mjs` — the instrument. `--row --arm [--set=delivered|vanilla] [--pages=N] [--out=dir]`. Boots the tape at the real
  arrival of the near region (the door's own `playerx`/`playery`, which `Teleporter.as:110` passes to `new Game`), grants the
  row's holding, stages NO persistence, loads the AP-delivered level set (`l25Sets(…).delivered`: every chest is an
  `<apitem kind="chest">`, built as `APChest`, `Game.as:2335`) unless `--set=vanilla`, polls `botStatus` every ~15 ms for the
  event's `{level, tag}` in `persistence_cleared`, then drains the per-tick trail. Cell = `(floor(x/16), floor((y+1)/16))`
  (`Player.as:434`, the check point); owner = the committed sub-region partition.
- `tools/rows.json` — the rows, their doors and boots, and every arm (`segs` = `[[keys], ticks]` in order, a `why` each).
  All tapes are HAND-AUTHORED (no solver), open-loop.
- `tools/run-all.sh` — every arm × 2 fresh pages on the delivered set, then each row's first arm once on the vanilla rooms.
- `tools/summary.py` → `runs/summary.txt`; `tools/no-lines.py` → `runs/no-lines.txt` (the chest rows: the player's 4x5 box
  against the chest's top face and its probe line); `tools/plot.mjs` → `shots/*.svg`.
- `tapes/` — the tapes exactly as played (`<row>-<arm>.tape.json`).
- `runs/` — one JSON per page (`<row>-<arm>-<set>-p<n>.json`: the result row + the full per-tick trail); `runs/run-all.log` the
  console. `runs/pixels/` — a third page of the nine pictured arms, launched with the pixel flags: the WebGPU device was
  lost at the first present anyway (`__swfGpu = {lost: 1}`), so they are logic-only third pages and agree with pages 1-2.
- `shots/*.svg` — NOT rendered frames (no page renders in this container): a plot of the game's own drained positions over
  the room's analysed grid, with the player's box at the clear tick (green) or, for a NO line, at its deepest over the chest
  (red), and the chest's probe line dashed.
