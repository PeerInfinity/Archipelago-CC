# `rules-pole-credits`: a light pole struck in its own room is remembered

Base: `git rev-parse origin/main` = `561f1761b2e124ec6062dfec55aeb87e36e1dcd8`. **Last code commit: `3f673f3836d595d25dedcb5eab167567a2e80834`.**
Ruling: ⚖ the maintainer 2026-12-22, "Fix it". No new run of the real game: the witnesses are the earlier report's
(`cloud-report-rules-l62-l63-poles.md`, `WASM_PAGE` = `seedling_bot_ap_p4h/game.html`). Evidence: `rules-pole-credits-evidence/`.

## Answer

| Question | Before | After |
|---|---|---|
| L62 (7,12) struck, left, came straight back | dark, trap (7,13) back; event never reported | **lit, trap gone; reported once** |
| L63 (4,5) struck, left, came straight back | dark, traps (5,4) and (4,6) back; never reported | **lit, both gone; reported once** |
| The same after Reset Player, and in a new loop | L63 (4,5) still shut (for L62 see "The button on the way") | **like (3,17) and (7,17): open, still one report** |
| Poles lit by a button in another room, whole game | | **2**: L62 (7,12) tag 0, L63 (4,5) tag 1, as expected |
| Rule rows that move, per preset | | **4**: 2 new locations, 2 item counts 1 → 2 |
| Checks over 1500 item sets, `seedling_playthrough` and `seedling_er` AP_1 | | **0 lost, 0 gained**; regions the same |
| Certifier, option OFF, vanilla / ER | 22 / 13 problems | **the same, by name** |
| Certifier, option ON, vanilla / ER | 22 / 13 problems | **the same, by name** |
| ER sweep, seeds 1 to 6 | 6/6 PASS (94 swept) | **6/6 PASS** (96 swept: the two new places) |
| A second strike in the maze | accepted, nothing changes | **the same, and no second report** |

**CI:** no finished run at the last code commit. The planner runs it at the merged tip; see "CI" at the end. My own dispatches are refused (HTTP 403, "Resource not accessible by integration"). The new in-app row is in the on-push batch `fast` of `test-templates.yml`.

**Open defects:** none known.

## For the maintainer

> In the maze, the light pole in level 62 and the upper one in level 63 now stay lit after you strike them, like the other two. The dark traps beside them stay gone when you leave and come back, after Reset Player and in a new loop.
>
> The location list has two new entries, one per pole. Each is checked together with the button's entry, whichever you do first.
>
> No item became reachable or unreachable.

Pictures: `shots/L62-back-before.png` (the trap stands below the pole again) and `shots/L62-back-after.png` (it is gone);
`shots/locations-before.png` and `shots/locations-after.png` ("… cleared (from level_62)" and the button's entry, both Checked).

## What was built

- **Derivation.** `crossRoomPolesOf` lists every pole whose flag a button in another room writes. `strikePlaces` then finds the sub-regions of the pole's own room from which a thrust surely lights it. `deriveButtonEvents` gives each of those places a credit at the strike's rule. Nothing is typed in; the producer prints the poles, and any place it does not credit.
- **Stricter than the earlier patch.** That patch looked only at the sides of the landings. This one asks that every piece the standing traps cut the sub-region into has a place to strike from. The result is the same two credits.
- **Shape.** `<event> (from <cell>)`, one copy of the item, `credit_of` the event. `creditTies.js` is unchanged and ties them.
- **Maze.** A pole with a credit reports its event when struck, as the in-room poles do. A pole earned from two places would stop the producer by name; there is none.
- **Certifier.** `certifyPlaythroughMaze.js` reads the credit as a place where the event is earned.
- **Not looser than the game.** The new rule is `Has(Ghost Spear)`, as on the two in-room poles. In the game the Ghost Sword's swing also lights a pole, so the rule is on the strict side.

## Rows that move

The same four in `seedling_playthrough` AP_1 and seed 1, `seedling_playthrough_maze` AP_1 and `seedling_er` AP_1:

| Row | Before | After |
|---|---|---|
| `level_62` :: `L62 flag 0: lightpole@120,200 cleared (from level_62)` | none | `Has(Ghost Spear)` |
| `level_63__r0c1` :: `L63 flag 1: lightpole@64,88 cleared (from level_63__r0c1)` | none | `Has(Ghost Spear)` |
| item `L62 flag 0: lightpole@120,200 cleared` | count 1 | count 2 |
| item `L63 flag 1: lightpole@64,88 cleared` | count 1 | count 2 |

Seed 1's sphere log gains the two events at sphere 7.5 and two entries (8.4, 8.5); the later 8.x entries renumber. In the maze preset the two poles' room entries change from "lit elsewhere" to "reports its event".

## The button on the way

The only way from L63's upper entrance to its pole runs over the button that lights L62's pole. So after "strike L62, then L63", L62 is lit on main too, by the button. My first "before" run showed exactly that and proved nothing. The run and pictures kept here come back to L62 **before** entering L63. The in-app row checks the report right after each strike and also comes straight back.

## The second strike

Today and after the change alike: the maze accepts the strike, the pole stays struck, the traps stay gone, and nothing is reported again. In the game the second strike puts the pole out, and the traps stay gone. No way closes in either, so it is not modelled.

## Tests

- **In-app row** `maze-struck-poles-stay-lit` (category "Seedling atlas maze", batch **`fast`**, on push, not manual): PASSED locally. It strikes every light pole of the game and compares the two kinds. It loads the preset fresh and loads it again at the end.
- **The five tests of the earlier § 5** now ask for an event per place it is earned at: `mazeObstacleEvents`, `certifyEventCredits`, `certifyEventLocations`, `sphereOrderLevels.slow`, `seedlingPlaythroughObstacleEvents`.
- **Mutants, red as asked.** Credits removed from the derivation: 5 tests red in 3 files. The new tests on main's code and presets: 6 red in 2 more files, and the in-app row FAILS.
- **Found by the wider run:** `fidelityBindings.js` read the last place holding a flag, so L63 flag 1's button witness was compared with the strike. It now reads the event's own place.
- **Local bounded vitest:** of 177 files that read these presets or producers, 173 were green at once. Three needed the updates of the third commit; `romAtlasLevel` only lacked the `nesRom/engine` submodule here. All four pass now.
- **Slow and train files, run one by one locally:** all 9 slow files pass (`deriveLevelWorldLogic.slow` after its list of skipped own-event rows gained six, L62's and L63's), and all 4 train files pass.
- **Whole `fast` batch locally:** 153 of 155 rows pass. The 2 reds, `mystery-real-page-handshake` and `mystery-real-page-lock`, need the `mystery-clue-game` submodule, which is not checked out here.

## Found by CI on the third commit, fixed in the last two

My local list had missed these. The first three were real faults of this change; the rest are readers and tests that assumed one place per event, or no event of L62's own.

| What | Finding | Fix |
|---|---|---|
| `check-sidecar-fields.mjs` | called the two events names that are not in the room's region | a room that holds an event's credit may carry the event's name |
| apworld editor, Edit and Re-derive on **L62** | the room was refused ("the document's location … is not in the room"); it opened before | a credit is the document's own line: its rule is kept as it is (frozen). A missing ordinary check still refuses. Checked over all 116 rooms: L62 was the only one that had changed |
| `census-seedling-darktrap-gates.mjs` | lost L62's credit under its gated variants | places a credit whose side is a whole room at the pieces a thrust reaches the pole from |
| `mazeStrikeDerivation` | L62's re-derived rules were exact; now they are **stricter, never looser**: they do not count on the event held without the Spear | states exactly that; the pole that only another room's button lights is still tested as exact |
| `mazeStrikeFeatures`, `seedlingCompositeMap`, `seedlingVanillaArmMap` | no committed pole is lit only from elsewhere; two more event places; a credit's goal is a strike, its event's a press | say so |

⚠ **For the planner:** the `mazeStrikeDerivation` row is the only side effect I know of outside the presets. A copy of L62 made in the lab now gets rules like a copy of any other pole room. The committed rules do not come from that path.

## Generated files and pins

- `regen-seedling.mjs --write`: every producer WROTE. The census step was stale only on `campaign-frontier.json` `sources`, then edited by hand (`e0ec76e8…` → `b6a13cfc…`) and OK. `--write-frontier` was not used.
- Engine md5: `c3d08d8ecbc40798ea7890e77250bb79` → `d0aa35811f5d63e8549f7038f9ae7016`. Verifier source md5: `acece162e1fad1b95fe84cb9491b65bd` → `e6440d98f4f63eae9d727be4d0992ca9`, no version bump.
- Derived-rule table: **no row moves** (100 rows, 48 regions). Only its two hashes do.
- Derived-rule counts, both arms: elements +2, `location.derived` +4, `w0.location.equal` +2, all from the two credits.
- L69 checkpoint `mountKeySha256`: **moves**, `eda79f69…` → `76c3e7b2…`, because the key hashes the preset's events. The same command gives the old value on the old preset. Its in-app row `seedling-js-runtime-checkpoint-deep-resume` (manual batch `seedling-js`) PASSED locally; I could not run it in CI.
- Set ids: **do not move**; no room or atlas map changed.
- Divergence legs: 9 door legs come (L62's five arrivals, L63 r0c1's four), none goes, so later leg numbers shift by up to 9.
- No submodule pointer moves. `worlds/seedling_playthrough` holds producer output only. The personal-info override was not used.

## CI

**At the last code commit, `3f673f3836`: no result.** The planner cancelled runs 51164376381 (JavaScript Unit Tests) and 51164376255 (unittests) before any test job started. The planner runs JavaScript Unit Tests, unittests, the train tier and `test-templates.yml` at the merged tip (`40a1dbbbb9`, main `1d6a8941ef` merged onto `3f673f3836`).

**At the third commit, `acf6bacb08`:** unittests (51155054220) passed. JavaScript Unit Tests (51155054241) had five red jobs; the other test jobs that ran passed, and five jobs were still queued, unfinished, when the next push replaced the run.

| Red job in 51155054241 | Failure | Fixed in |
|---|---|---|
| Headless procgen gates, shard 1 | `sidecar-fields`, `LOCATION_UNKNOWN` on L62 and L63 | `a9b8fb87` |
| slow Vitest, shard 1/4 | `deriveLevelWorldLogic.slow`, six own-event rows | `a9b8fb87` |
| Vitest, shard 1/3 | `seedlingDarkTrapGateCensus`, `seedlingCompositeMap`, `mazeStrikeFeatures` | `3f673f38` |
| Vitest, shard 2/3 | `seedlingVanillaArmMap`, `mazeStrikeDerivation` | `3f673f38` |
| Vitest, shard 3/3 | `regionRoundTrip` (L62's Edit) | `3f673f38` |

**What I ran myself after the fixes, all green:** each file and gate in that table; the whole `apworldEditor` suite with `mazeHandRule` and `argvRefusal` (42 files, 1596 tests); `generate-procgen-reference.mjs --check`; `node --check` on every file touched.

**Run before `3f673f38` and not repeated on it:** the four train files, the other slow files, the 177-file set, the `fast` batch, the certifier, the ER sweep and the played witnesses. That commit changes three apworld editor modules, one census tool and five test files; no producer, preset, rule or maze runtime file.
