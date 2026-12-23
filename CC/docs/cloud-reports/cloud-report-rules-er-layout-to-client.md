# rules-er-layout-to-client: a shuffled room plays with its own staircases on the web

Last code commit: **088e903907374228c54efe3b6b2eb1b8406fca5a**, on base 32deb19e3362489b8e5396b456ec98b2c41f90ab.
`origin/main` at setup: eaf2c56042659b32e15b9282a70706ea79ad4562. WASM_PAGE: `seedling_bot_ap_p4h/game.html`.
Evidence: `rules-er-layout-to-client-evidence/` beside this file (called `E/` below).

## Answers

| Question | Answer |
|---|---|
| A. No staircase back into its own level | **Done.** Over seeds 2 to 61, no drawn layout has such a pair. Only seed 9's layout changed; the other 59 are the same as on the base. |
| A. How often it draws again | Mean 3.98 redraws a seed (base 3.88), most 19. 13 of the 239 are for this reason. All 60 fills succeed. |
| A. Seed 9, certified | **Pass**: 7 redraws, 705 rules equal the recompile, certified, 33 accepted. |
| B1. What the room sends | The rules document **with the layout written in**, and **always** the layout itself (`slot_data.entrance_layout`). Over the cap, or at cap 0, only the layout, and `worldgen_rules_omitted` says so. |
| B2. Rules export | Carries the same `entrance_randomization` block and `er` exit fields as the frontend's own shuffle. |
| B3. The game follows the shuffled staircases | **GAME YES** on JS (5 staircase pairs, both ways) and on wasm (4 pairs, both ways), plus a walk two crossings from the start and back on each. The logic matches the seed. |
| B4. Wrong logic on the base | **GAME YES, it was real**: 44 of 653 exits differ, 9 regions wrongly in logic, 3 wrongly missing. |
| B4. Older-package room | **Refused by name**; nothing is loaded for it. One case can't be detected: see *Limits*. |
| B5. Universal Tracker | **Takes the layout from slot data**, tested with the real `TrackerCore`. |
| B6. Option off | Rules export and spoiler are identical. The multidata differs only in the embedded rules document: the effect's new data and the option's description. |
| Maze client | It can't play such a room, so it never plays the original stairs: see *Maze*. |

No rule, region, exit or location moved. No submodule pointer moved.

## CI at the last code commit: the planner's part

Started by the pushes:
- JavaScript Unit Tests, run 51270263453: **success** (default and slow tiers, headless and browser gates; train tier skipped).
- unittests, run 51270263469: **success**.
- At f63f66f8, whose Python is the same: type check 51268421110, Analyze modified files 51268421014 and
  upstream-rules-addon 51268420981: **success**.

**Not dispatched**: `workflow_dispatch` answers 403 from this session. The planner needs to start, on this branch:
- the train tier (`unittests_frontend.yml`, `train_only=true`);
- `test-templates.yml`, which also runs the new row's batch, `seedling-js`.

In place of the CI batch, all of `seedling-js` ran in this container at 088e9039: **53 of 53 passed** (`E/batch-seedling-js.txt`).
The first full run, one commit earlier, had failed the new row: it read the previous row's load result. 088e9039 fixes the row; it
is the only change after f63f66f8, where the measurements below were made or repeated.

## Design

**Rewritten document, not only a delta.** The server sends the document with the connections, `er` fields, block and room
doors rewritten. It then loads like any other room's, and is right even in a client cached before this change. The Python
that rewrites it is needed for the export anyway. The layout is sent beside it because the document can be left out: the
client then lays out whatever Seedling Playthrough rules the player has. Both ways give the same result; for 6 random
layouts, both equal the producer's own compile (`E/tools/layout-vs-compile.mjs`).

- `entrance_layout` = `{format: 1, option, er, entrance_randomization}`. The block carries no seed, so slot data doesn't give
  away the generation seed.
- The cap is measured on the rewritten document (about 10 KB more than the package's 418 KB; default cap 1024).
- "The same place" is a `place` on each entrance of the `entrance_shuffle` effect. The producer writes it from the atlas level;
  the Python only compares it. Staircases that aren't shuffled are listed as `fixed`, so the client can write their `er` too.
- Client code: `procgenCore/entranceLayout.js` lays rules out, `client/core/roomEntranceLayout.js` reads the room's layout and
  words the refusals. The existing load path does the rest.

**The refusal**, in the console and the waiting panels (`E/live/older-package-refusal.png`):

> This Seedling Playthrough room can't be played here. Its staircases are shuffled, and the room doesn't say where they lead,
> because it was made with an older version of the world. The host can generate it again with the current version, or with
> shuffle_staircases off. Playing on would send you to the wrong places, so nothing is loaded.

A layout in an unknown format, a damaged one, and one that doesn't fit the local rules are refused in the same way.

## Live rooms

Each was generated by `Generate.py`, served by the repo's `MultiServer.py`, and joined by the real client in a browser
(`E/tools/live-room.mjs`). "The seed says" is read from the generated multiworld (`E/tools/truth.py`), not from the client.

| Run (`E/live/`) | Code | Room | Result |
|---|---|---|---|
| `js-room9` | new | seed 9, JS | GAME YES. 0 of 653 exits differ; logic reaches exactly the seed's 30 regions. Pairs 0 to 4 both ways. One AP item picked up behind a moved staircase. |
| `wasm-room9` | new | seed 9, wasm | GAME YES. Pairs 0 to 3 both ways, and the walk. Headless, so no picture was checked. |
| `js-cap0` | new | seed 2, cap 0 | GAME YES. The client laid out the local preset itself: 0 exits differ, 15 of 15 regions. |
| `js-cap0-ap1` | new | same, with the unshuffled AP_1 preset loaded first | GAME YES. AP_1 is not kept as it is; same result. |
| `base-original2` | **base** | seed 2, older package, local preset | **Wrong**: 44 exits differ. For 3 pairs, both ways, the game went to the original level, not the seed's. |
| `base-ap1` | **base** | same, AP_1 loaded first | **Wrong** in the same way. |
| `older2`, `older2-ap1` | new | seed 2, older package; without and with AP_1 loaded | Refused. No rooms reach the game. |

- **The walk** (seed 9, on foot, no items, both runtimes): L0 → L97 → L6 → L97 → L0, four crossings of moved staircases. The
  second is two crossings from the start.
- In the pair legs the tool places the player beside the staircase, then walks onto it by keys.
- **Seed 2 couldn't be used for the walk.** Its first staircase leads to L14, where the enemies knocked the player back onto
  the stairs. The staircase itself led to the right level.
- The first wasm walk failed: the tool held a key too long and caught on a corner. The tool now takes one cell at a time.
- With AP_1 loaded by the player before joining, AP_1 stays the last document loaded after the refusal; nothing plays it.

## Maze

`seedling_playthrough_maze` is a different Archipelago game (`seedling`), so a maze client can't join as this room's slot. With the
committed maze build loaded, the client drops it and plays the room's own document. The layout code also refuses to lay
out maze rooms, because their doors carry no target level. Both are tested.

## Limits

- **An older package with `rules_in_slot_data_max_kb: 0` sent nothing about its rules.** Such a room looks like an unshuffled
  one, so the client can't refuse it. Rooms from older packages at any other cap are refused.
- The certifier and its excuses are unchanged, but `sweep-seedling-apworld-shuffle.mjs` has one changed line: it reads the
  staircases that aren't shuffled from the effect's new `fixed` list.

## Option off, compared with the base

`E/compare-off1.txt` and `compare-off2.txt` (seeds 1 and 2): the rules export has 0 differences and the spoiler is the same.
The multidata has 54, all inside the embedded rules document: the option's description, and the effect's `place`, `fixed` and `source`.
With the option on (`compare-on2.txt`), slot data gains the layout and the rules and loses the "omitted" note.
One of four base runs of seed 2 gave a different playthrough section in the spoiler; the other three equal the new code's. That
instability was there before.

## Checks run here

- `regen-seedling.mjs --check`: 10 of 10 steps OK. `check-worldgen-package-freshness.py`: all 19 packages regenerate byte for byte.
- pytest on 13 touched files: 300 passed, 4 failed, all 4 from this slice. After the fixes, the five files concerned pass (215 tests).
- vitest, bounded: 4449 passed in the module suites, 482 (1 skipped) in the script suites. Two failures in
  `testCaseUrlImports.test.js`: the `mystery-clue-game` submodule isn't checked out here. The base fails the same two.
- The in-app row `seedling-js-runtime-shuffled-staircases` (batch `seedling-js`) passes alone and inside the full batch. It loads a shuffled document, walks a
  staircase and back by keys, and restores the runtime setting.
- `apworlds/upstream_rules_addon.apworld` was re-packed, because it carries a copy of the exporter files changed here.
- The personal-info override was not used.
