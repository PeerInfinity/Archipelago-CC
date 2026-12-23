# Slice report: `rules-l3-west-shift`

Level 3's west exit has a way off, in the delivered rooms and in the logic. From level 111 the player lands on the exit, dry, and can
leave again without items. **One new problem needs a decision: when the app itself moves a player into this exit, it still puts them
on the old spot, which is now inside the rock (finding 1).**

- Base: `12d70906cf385cb7d819964ead5b412e5c6638a7`. Its branch got one later code commit, `920b9660` (a test title); it is merged.
- **Last code commit: `b26e08d91c2aab73feed87d2ea54115a602ecd06`.** Evidence: `rules-l3-west-shift-evidence/`.
- WASM_PAGE: `seedling_bot_ap_p4h/game.html`. No wasm build was made and no submodule pointer moved: the change is data only.

## Findings for the maintainer to decide

1. **NEW, a player can get stuck.** The app's panel looks up its landing spots in the map file *without* our room changes
   (`flashPanelUI._loadReturnSpawns` → `resolveArrivalSpawn`). For a move the app makes into `level_3__r4c0` (a region move, a replayed
   queue; not walking through the door) it answers (16,64), and the ghost rock stands there now. **GAME YES, 2 runs:** with no items no
   direction moves the player in 120 ticks (`panel-landing`). With the ghost sword they break the rock (hit t3) and are in L111 at t24
   (`panel-landing-ghost`). In the old room (16,64) was the water beside the rock. Walking through the door is not affected.
   What was played is a start on that spot; that the app's move ends there is computed with the panel's own functions, not played.
   This lookup already gives 17 such spots on other doors (locks, trees, rocks, a pit; `data/panel-landing.txt`); it gives 19 now, the
   two new ones being this door's. *Not fixed, as instructed.* General fix: build that table from `patchedMapDocument(map)`, which
   gives (0,64). `seedling-divergence-legs.mjs` needs the same.
2. **The new leg in the leg list does not solve, for the same reason.** `level_3__r4c0 <- in_L111_304_176 ->
   exit:out_teleporter_0_64` boots at (16,64) and the solver refuses it by name: `arrival-inside-solid`. From the real landing (0,64)
   it solves in 12 ticks, with or without items (`data/leg-boot.txt`).
3. **The old landing was not endless, and the new room closes an item-free way in.** In the old room a player who holds right at once
   walks out of the water, and is in L2 at t92 with no items (`land-right-old`). One who stands still drowns every 31 ticks (t38, 69,
   100, …), but gets out by holding right after 2 to 4 more drownings (`land-wait-right-old`; the range is the model's). The logic asked
   for Swim there, so no logical route is lost.
4. **Case 9 crosses: the ghost sword and no Swim gets in by a sword dash.** From L111 with the rock whole: break it (t10), dash over
   (2,4), in L2 at t136 (`enter-dash`). Walking drowns (t70, `enter-walk`). The rules ask for Swim, so this is outside the logic. It is
   not a wider way in than before: in the old room the same player walks in without touching the rock (L2 at t92, `enter-walk-old`).
5. **The dash over the one water tile without Swim works in both rooms**, both directions, rock already broken. Not new.
6. **The path between L2's door and L4's / L11's is 13 to 22 ticks shorter.** No other difference on it, no hit.

## Answers

| Question | Answer |
|---|---|
| 1, 7. L111 → L3 → down → up → L111, no items | **GAME YES**, 0 hits: L3 at t7, L111 at t30 |
| 7. Standing on the landing for 60 ticks | **GAME YES, stays in L3** (`stand`) |
| 1. Old room, no Swim | **GAME YES, drowns** at t38, 69, 100, 131, … if idle or holding left; can get out by holding right (finding 3) |
| 2. No items / Swim / Swim and Sword: can the two tiles be left without the ghost sword? | **GAME NO**, every direction, left edge and Sword dashes included |
| 3. Rock and Swim, from the exit side and from the path, both ways | **GAME YES**, 0 hits. In: rock t10, L2 t125, L111 t227, back in L3 t234. Out: L111 t103 (old 102). Flag kept |
| 4. Reach from the path over one water tile | **GAME YES**, hit t2, gone t9, in both rooms |
| 4. Reach from the exit side | **GAME YES** from the exit's far end (x 7.2) and from (0,5) below it |
| 5. No Swim, rock broken, walk over (2,4) | **GAME NO**, drowns at t39, both directions, both rooms |
| 5. The same, sword dash | **GAME YES in both rooms**: west t19 (old t13), double press only t32 (old t16) |
| 6. L2 → L4 / L4 → L2, no items | **GAME YES**, 0 hits: 223 / 213 ticks (old 245 / 235). With the Sword, L2 → L4 139 (154) |
| 6. L2 → L11 with the Sword / plain rock already broken | **GAME YES**: 139 (153) / 176 (198). L11 → L2 with the Sword 139 (152) |
| 6. Dashes beside the torch pole at (4,4) | **GAME YES**, not caught, 0 hits (`pole-dash`, `path-dash`) |
| 8. Stuck in the rock on the landing? | **GAME NO.** Swing at once: ghost sword breaks it (t9); Spear alone and Sword alone do not |
| 9. Rock whole, ghost sword, no Swim | Walk **GAME NO**, dash **GAME YES** (finding 4) |
| Checks lost or gained, 2018 and 2000 item sets | **0 and 0**, on both presets |
| Certifier, off / on | Derived rules 6 / 32 / 0 and 6 / 38 / 0; ER 0 / 33 / 0 and 0 / 39 / 0. All as pinned; the six are listed in § 5 |
| ER sweep, seeds 1 to 6 | All PASS, 93/93, same six digests as the base |
| L40 solve work | Unchanged: 615 and 412 units, same answers |
| Survey route steps through L3 | All solve, 0 hits: step 3 223 (245), step 12 139 (152), step 242 92 (82); step 243 in L111 112 (112) |
| Tile picture | As shown to the maintainer. Pictures below |

57 cases, two fresh pages each, one stream per case, and the model gives the game's stream every tick (`data/witness-table.md`).
The tapes and readings are `frontend/modules/seedlingDemo/fixtures/l3west-witness/`, read by `fidelityL3West.test.js`. Most tapes are
authored; L2 / L4 / L11 / L111 door-to-door cases are the solver's own.

Deciding source: `Player.as:1446` `checkDrowning` and `:1490` `restartLevel`; `:779` `set slashing` and `:788` `knockback(2)` (the dash);
`:1093` `hit(hasGhostSword ? 1 : 0)`; `Teleporter.as:70` and `:96`-`:116` `playerTouching` (fires only after the player has left the tile).

## For the maintainer

> Level 3's west part is one tile further right. Coming from level 111 you now arrive on dry floor, with one more floor tile below
> it. You can step off and go back without any items. To go further in, you break the rock and swim.
>
> No check became easier or harder to reach. The walk through the room is slightly shorter.
>
> One problem is left: if the app moves you there itself, instead of you walking through the door, it puts you inside the rock.
> Without the ghost sword you are stuck. We suggest fixing that next.

Pictures from the real game: `pictures/L3-before.png`, `pictures/L3-after.png` in the evidence folder.

## 1. The change

`frontend/modules/seedlingDemo/seedlingSetPatches.js`, `L3_WEST_SHIFT`: 16 `tile` rows, one `move`, one `set-attrs`, built from the map.
Only levels 3 and 111 of the 116 rooms differ from the base. The raw map and the two south rows stay.

## 2. Who uses this part of the room (Phase 0)

| Item | Status |
|---|---|
| `ghostsword-l3-rockghost` (boots (28,64)) | **Built-in map**, not the delivered set. Still valid, unchanged |
| `r7-act2-full`, `r8-solve-3`, `r9-solve-3` (walk L3 at x under 64) | Built-in map, unchanged |
| `r2-route`, `r2-walk-1` to `-6`, `r2-walk-full` (stage L3 flag 1) | Built-in map, unchanged |
| Survey steps 3, 12, 242 (L3) and 243 (L111) | Delivered set; solved again, above |
| Legs | 5 gone, 1 new, 2 with a new target (§ 4) |
| `probe-seedling-l3-water-door`, `probe-seedling-certifier-tail`, `probe-seedling-ghostsword-items` | Updated to the new tiles |
| Tests that named the door, the old rule or a count | Updated in `4b411d7a`, `085d8ccc` and the last code commit; each new count carries its reason |

## 3. Names

- Rock id `breakablerockghost@0,64` → `@16,64`, same tag 1. **Flag L3:1 itself stays:** every breaking case ends with exactly
  `{level 3, tag 1}` cleared, in both rooms.
- **No player or client sees the rock's id:** no preset, world, atlas, event or location names it.
- **What a client does see:** region `level_3__r4c0`, and the exits `level_111 -> level_3__r4c0`, `level_3__r4c0 -> level_111` and the
  four between it and `r0c4` / `r8c6`. `level_111 -> level_3__r0c4` and `level_3__r0c4 -> level_111` are gone.
- The old id stays in the built-in-map tapes above, `ghostSword.test.js`, `plan-seedling-ghostsword.mjs`, the old-room controls and two
  historical comments (`make-seedling-playthrough-rules.mjs`, `solverBot.js`).

## 4. Rules, legs and crossings

Rules moved exactly as the planner predicted, the same rows in `seedling_playthrough` (both seeds), `seedling_playthrough_maze` and
`seedling_er` (`data/rule-rows-*.txt`):

| Row | Old | New |
|---|---|---|
| L111 → the exit | Swim (into `r0c4`) | free (into `r4c0`): looser |
| the exit → L111 | from `r0c4`: Swim and ghost sword items | from `r4c0`: free: looser |
| `r4c0` ↔ `r0c4`, `r4c0` ↔ `r8c6` | — | Swim, Ghost Sword Fusion, Ghost Spear, Progressive Sword |
| L111 → into the room, in total | Swim | Swim and the three: **stricter**, as the maintainer was told |

The only thing gained over the item sets is the region `level_3__r4c0` itself. The seed-1 sphere log moves by that region alone. The ER
layout draws the same 50 departures.

Legs, plain and `--carry-route-flags`: 919 → 915, the planner's prediction exactly. The crossings no leg holds now, solved by the solver
and played on the game (ticks, 0 hits everywhere, `data/solve-crossings.txt`):

| Crossing | Old | New |
|---|---|---|
| L2 → L111 | 82 | 92 |
| L4 → L111 | 166 | 152 |
| L111 → L2 | 35 | 102 |
| L111 → L4 | 118 | 145 |

With the old legs' full items and with only the rule's four the ticks are equal. Without items all four are refused in both rooms.
L111 → L2 is longer because the old landing was already past the rock.

## 5. Generated files and recordings

- `regen-seedling.mjs --write`: every producer WROTE, one commit (`483f513d`); `--check` is clean. `campaign-frontier.json` `sources`
  by hand; `--write-frontier` not used.
- **Certifier's six problems, unchanged from the base:** all on `level_12__r13c6 -> level_5__r1c1`. The derived-rule table is 101 → 103
  rows: `level_111 -> level_112__r2c2` and `level_111 -> level_3__r4c0`, both `True_`. 16 counts re-pinned per arm, off and on.
  `probe-rule-k-dstar-on.mjs` passes with its list unchanged.
- **Re-recorded on `seedling_bot_ap_p4g`,** the base slice's list: moonrock, descent, l25apitem, bobiframe (2). Only set ids moved.
  New witnesses are on p4h.
- **L69 checkpoint, by hand:** `cp.set` a7a0ea4f → eb874e6e, `mountKeySha256` → 4538017939a2…. The same command gives the old value on
  the base. All 63 checked names are still in the preset.
- `sweep-seedling-apworld-shuffle.mjs` is not in this base: not run.

## 6. The maze (`seedling_playthrough_maze`)

    before              after
    # # # # E # # # #   # # # # E # # # #
    # ~ ~ ~ . ~ ~ ~ #   # # ~ ~ . ~ ~ ~ #
    # ~ . . . ~ ~ ~ #   # # ~ . . ~ ~ ~ #
    # ~ . ~ ~ ~ . . E   # # ~ . ~ ~ . . E
    E ~ . ~ # ~ . ~ #   E R ~ . # ~ . ~ #      left E: the exit to L111 (the ghost rock stood on it before)
    # ~ . ~ ~ ~ . ~ #   . # ~ . ~ ~ . ~ #
    # ~ . . . . . ~ #   # # ~ . . . . ~ #
    # ~ ~ ~ ~ ~ R # #   # # ~ ~ ~ ~ R # #
    # # # # # # E . #   # # # # # # E . #

Measured on the maze's own engine and landing (`mazeL3West.test.js`):

| Way | Gets in with | Gets out with |
|---|---|---|
| From L111, landing on (0,4) (before: (1,4)) | nothing: only the step down to (0,5) is open | nothing: stepping back up uses the exit |
| From that pocket into the room, through the rock | all four: Swim, Fusion, Spear, Sword; no three of them | the same four |
| From the room into the pocket | the same four | nothing more: the exit to L111 is free |

Nobody gets stuck: whoever enters the pocket can always leave to L111.

## 7. Gates

| Gate | Result |
|---|---|
| JavaScript Unit Tests at `b26e08d9` | run 51235471198, **still queued at hand-off: not evidence yet** |
| unittests (Python) | run 51230842653 at `af42daa1`: success. Only one JS test file changed after it; run 51235471190 at `b26e08d9` was queued, and the report push restarts it |
| nesRom and nesMaze, all 66 files, run at `af42daa1` | green: 739 tests in the fast files, 133 in the six slow files, one at a time. The first try was red only because the engine submodule was not checked out |
| Fast vitest on every file that reads the atlas, the presets or the room rows | green. `seedlingPlaythroughLocationCrossing` timed out once in its setup on the loaded box and passes alone (8 of 8) |
| Slow files that read them, one at a time | green |
| Train files that read them, one at a time | green (11 files). Not the whole tier |
| `node --check` on touched JS, `generate-procgen-reference.mjs`, lint and guard tests | green |

The slow and train files ran between `eb7069a5` and `b26e08d9`; the commits between those change two test files only.

**For the planner to dispatch at the last code commit (refused here with 403):** the train tier
(`unittests_frontend.yml -f train_only=true`) and `test-templates.yml`.
