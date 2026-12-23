# Slice report: `rules-l3-app-landing`

When the app moves a player into level 3's west exit, it now puts them on the exit (0,64), not inside the rock (16,64). They can leave
again with no items. Of all exits in all presets, only this one changed.

- Base: `b26e08d91c2aab73feed87d2ea54115a602ecd06`. `origin/main` at the start: `0f91e4c72e84df9f3cd34fbaac993b1f8e121fb7`.
- **Last code commit: `1fec7648fb15f734e64a8fbe379606df06b3cd15`.** Evidence: `rules-l3-app-landing-evidence/`.
- WASM_PAGE: `seedling_bot_ap_p4h/game.html`. No submodule pointer moved. No rule, preset, atlas, room or solver change.

## Answers

| Question | Answer |
|---|---|
| Which exits land elsewhere now? | **Only the expected two entries**, `level_3__r4c0` by `out_teleporter_0_64` and by `in_L111_304_176`, (16,64) to (0,64), in `seedling_playthrough` AP_1 and AP_14089154938208861744 and `seedling_er` AP_1 (640 exits each). 0 changes in every other preset with a `region_atlas` (`landings.txt`) |
| App move into `level_3__r4c0`, no items, JS game | **GAME YES**: lands on (0,64), by the named door and with no door named; steps down and up; in level 111. 5 of 5 plain runs and 2 of 2 bundled runs on its own; it also passes in the whole batch, plain and bundled |
| The same row on the base code | **RED, as it should be**: "expected 3:0,64, got 3:16,64", then the step down never happens (1 run) |
| The same app move on the wasm game | **GAME YES** (1 run each side, `wasm-app-move-*.txt`): fixed, lands on (0,64), steps down, up, in level 111. Base code: lands on (16,64) and can't step down (8 s) or get out |
| Leg `level_3__r4c0 <- in_L111_304_176 -> exit:out_teleporter_0_64` | **Solves**, 12 ticks (`step-off`, `walk`). **GAME YES** on wasm: landed (0,64), 12 ticks, level 111, 0 hits, no divergence (`leg-wasm-play.jsonl`). From the base's leg row it is refused, `arrival-inside-solid` |
| Legs, plain and `--carry-route-flags` | 915 keys = 915 keys in both; none gone, none new. Exactly 1 leg's boot spot moves: the one above |
| Survey route files, both route modes | **Identical** (`survey-hashes.txt`) |
| Unit test red without the fix? | **Yes**: with the raw map put back, 6 of 15 fail, all three delivering presets among them (`mutant-raw-map.txt`) |

## What changed

- **One helper**, `frontend/modules/flashPanel/playedMapDocument.js`: given the map document and the level set the preset's load
  delivered, it answers the rooms the game plays and their return spawns. With nothing delivered it answers the map document itself.
- **What decides it** is the delivery: `loadSeedlingRandomizer`'s own answer (`.set`; null = the game runs its built-in map). The panel
  already kept it as `_seedlingRealSet`. No preset name, level or list is typed. A refused delivery falls back to the raw map, because
  the game then stays on it.
- **The panel** (`flashPanelUI._applyReturnSpawns`): the map file and the load arrive in either order, so both apply the table. The solve
  demo takes the same table.
- **Node callers** use `scripts/procgen/seedlingPlayedRooms.js`, which runs the panel's own load on files.
- `flash.md` said the table is read from the map document; corrected, and the generated docs index with it.

**`_atlasMapPath` needs nothing.** `loadWasmPlaybackEngine` takes its rooms from the generated set or the delivered set, and fetches
`mapPath` only when neither exists. So a patched preset's engine already used the delivered rooms, and the raw path is right for the rest.

## Every builder of `returnSpawnTable`

| Caller | Now |
|---|---|
| The panel, the solve demo, `seedling-divergence-legs.mjs`, `census-seedling-stepoff.mjs` | **Changed** to the played rooms. The census gains one boot, `3\|0\|64\|delivered`, which solves in 12 ticks (363 boots, was 362) |
| `seedlingLoopRestart`, `seedlingRestartWarp`, `seedlingReturnToMenu`, `jsRuntimeArrivalOnDoor` (tests) | **Changed.** The last keeps its built-in-map rows and adds the arrivals the delivered rooms move (one: `3\|0\|64`, crosses) |
| `make-seedling-playthrough-rules.mjs`, `census-seedling-er-doorways.mjs`, `probe-seedling-lethal-landings.mjs`, `probe-seedling-landing-contact.mjs`, `survey-seedling-route.mjs`, `seedlingArrivalSpawn.test.js` | Stay: they already read the patched or delivered rooms |
| `check-seedling-{atlas,atlas-host,atlas-location,sphere-room,spiral-room}-play.mjs`, `seedlingRegionBinding.test.js` | Stay: their presets deliver nothing and play the built-in map |
| `probe-seedling-wasm-playback.mjs` mode K; tests `jsRuntimeSolveProgress`, `jsRuntimeSolveService`, `jsRuntimeSolver`, `jsRuntimeDeclarations`, `jsRuntimeAtlas`, `jsRuntimeP4gPin`, `r5SwimCloseout`, `solverPrefix`; the in-app rows that boot a room on the vanilla map | Stay: they run the engine on the built-in map, whatever preset the payload is from |
| `seedlingReturnSpawns.test.js` | Stays: it tests the table itself |
| The in-app solver-routes row on `seedling_playthrough`, and `CC/docs/region-map/solver-routes-shots/shots.mjs` | Stay raw though the preset is patched: they ask only for rooms whose landing is the same in both maps. **The one leftover copy**; harmless today |

## Gates

| Gate | Result |
|---|---|
| Bounded vitest on the touched suites | Green: 264 tests in 10 files, the generated-docs pin (55), legs, `argvRefusal`, test batches and the `scripts/test` guards |
| `testCaseUrlImports.test.js`, local | **2 red here, not from this change**: it opens `mystery-clue-game`, a submodule the brief's setup does not check out. Green on CI |
| `node --check`, `generate-procgen-reference.mjs --check` | Green |
| Whole `seedling-js` batch, local, at the last code commit | Green: **53 of 53 on the plain boot and 53 of 53 bundled**, the new row in both (`seedling-js-batch.txt`) |
| JavaScript Unit Tests, run 51243024908 | **success**: 39755 passed, 7 skipped, 0 failed; slow tier 889 passed; all browser gates green |
| unittests, run 51243024890 | **success** |
| Train tier, `test-templates.yml`, `seedling-js` on CI | **NOT dispatched: this session gets 403 on every workflow dispatch. The planner needs to start them** at the last code commit |

## Limits

- The new row is on the JS runtime, in batch `seedling-js`: `seedling-js-runtime-app-move-lands-on-door`. No wasm row was added.
- `seedlingPlayedRooms.js` asks the JS runtime's load. Both runtimes answered alike for every preset in `landings.txt`.
- The first whole-batch run failed on the new row (52 of 53 passed). The landing and the crossing were right; the row read the previous
  row's "load finished" result, which the panel keeps until its own load ends. Fixed in the row (last code commit), not in the panel:
  the panel clears the delivered rooms themselves at every teardown.
- The solo runs above were made before that fix, which touches only the wait.
- The personal-info override was not used.
