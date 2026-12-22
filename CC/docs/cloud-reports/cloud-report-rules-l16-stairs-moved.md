# Slice report: `rules-l16-stairs-moved`

Level 16's stairs are out of the arrow lane, in the delivered rooms and in the logic. The game plays them as the ruling
intends, and no weapon is needed.

- Base: `git rev-parse origin/main` = `cb1f205ed52b20eb558e7a9d677666b585986e36`.
- **Last code commit: `ce197974cf3ed74aa21e1cded7ee70e9f3d2b7d1`.** Evidence: `rules-l16-stairs-moved-evidence/`.
- WASM_PAGE: `seedling_bot_ap_p4h/game.html`. No wasm build was made and no submodule pointer moved: the change is data only.

## Answers

| Question | Answer |
|---|---|
| L17 → L16 → right → L17, no weapon / Sword | **GAME YES**, 0 hits: L16 at t7, L17 at t25 |
| L17 → L16 → west → L15, no weapon / Sword | **GAME YES**, 0 hits: L16 at t7, L15 at t131 |
| L15 → L16 → the new stairs → L17, no weapon / Sword | **GAME YES**, 0 hits: L16 at t7, L17 at t124 |
| Do the new walls stop the arrows on (7,7) and (6,7)? | **GAME YES**: 0 hits in 240 ticks, rocks whole or broken |
| Same tiles without the walls | **GAME YES, hit** at t18 and t41, **but only with the three rocks broken**. With the rocks whole: no hit in 60 ticks (see § 2) |
| Is a weapon needed on the new ways? | **No.** The three recorded walks are hitless without one |
| Can anyone without the rope cut be stranded? | **No** (§ 4). From a pit's landing in L17: L16 at t60, L15 at t179, **GAME YES**, 0 hits |
| Rope, arrow lane, rocks, crossing to L18 | **GAME YES**, as before: rope t90, rocks t70 / 73 / 309, L18 at t655, 0 hits |
| `Level 017 - Chest` without the rope cut | **Yes.** First reachable in sphere 1.3 before, **0.2** now (seed 1); collected in 2.2 before, 1.4 now |
| Did any other check, exit or route change? | **Vanilla layout: no**, on both `seedling_playthrough` seeds and the maze preset; `Level 020 - Shield` only renumbers from 2.3 to 2.2 (§ 8). **`seedling_er`: its seed 1 draws a different shuffle** (§ 6) |
| Certifier, rule K D* off / on | Derived rules 22 / 33 / 0 → **6 / 32 / 0**; on: 22 / 39 / 0 → **6 / 38 / 0** |
| Shuffle sweeps, seeds 1 to 6 | All PASS before and after, 94/94 each. All six shuffles change |
| L40 solve work | Unchanged: 615 and 412 units, same answers |

Every game case ran twice on a fresh page, and both runs gave one stream (`data/witness-checks.txt`; its `FAIL` lines are
`pit-fall`'s, before that row was held to its first hit). The model matches it tick for tick, except
`pit-fall` after its first hit (§ 3).

## For the maintainer

> Level 16's stairs moved one tile right and three tiles down. Three new wall tiles above them block the arrows. We also
> moved the spot where you arrive from level 17, so you now stand beside the stairs instead of under the arrows.
>
> You can now go up from level 17, turn round, or walk west to level 15 at any time, without cutting the rope. The logic
> therefore allows level 17's chest earlier. The rope is still needed for the east side of level 16.
>
> No weapon is needed: we walked every new way in the real game without one and were never hit.

Pictures from the real game: `pictures/L16-before.png`, `pictures/L16-after.png` in the evidence folder. The first shows the arrows
coming down on the old stairs.

## Decisions and follow-ups

1. **One edit is not in the maintainer's words:** L17's return spawn, `stairsup@32,48`, `playerx`/`playery` 112,48 → 112,112. Without
   it the player would still land in the lane.
2. **`seedling_er` AP_1 holds another shuffle.** The staircase's own key is part of the pool, so the same seed draws again.
3. **One row was added to the derived-rule table** (100 → 101): `level_17 -> level_16__r1c1`, `True_`. None was removed or re-ruled.
   It owes the tile-primitives designer review.
4. **Solver follow-up, not touched here.** The solver's danger map lets arrow lanes pass through walls, so it refuses to walk from the new
   landing without a weapon while the rope is uncut. The game and the model walk it. The recordings use authored tapes for that reason.
5. **CI dispatches were refused (403).** The train tier and `test-templates.yml` need the planner (§ 9).

## 1. The change

Rows of `frontend/modules/seedlingDemo/seedlingSetPatches.js`: the stairs' `move`, three `tileRow`s, and `set-attrs` on L17's stairs.
Only levels 16 and 17 of the 116 rooms differ. The raw map is untouched.

Which presets deliver the patched rooms, measured through the page's own loader (`data/delivered-l16.txt`):

| Presets | Rooms |
|---|---|
| `seedling_playthrough` (both seeds), `seedling_er`, **`seedling`** (the upstream world) | patched |
| `seedling_playthrough_maze` | no game; its tiles are built from the patched rooms |
| `seedling_atlas`, `_atlas_host`, `_atlas_location`, `_sphere_room`, `_spiral_room` | built-in map |
| `seedling_atlas_maze`, `seedling_atlas_sphere` | no game; not regenerated |
| `seedling_generated_*` | the loader called them ineligible for a set in this check; no delivered set |

The table's old note said only `seedling_playthrough` is delivered patched. I corrected it.

## 2. The walls

The brief expected a hit on both tiles without the walls. That holds once the three breakable rocks are gone. While they stand,
the rocks and the wall at (8,4) already stop the arrows. So the walls matter from the moment the rocks are broken, and the rocks
can be broken with the rope uncut. The control stages the rocks broken (tags 3, 4, 5).

The lane itself still fires: standing at (7,3) is hit at t6 and t35, and with the rope cut it is not hit.

## 3. `bob@48,96` and weapons

It chases from the first tick, as the brief says (`Bob.as:21`, `:59`). Measured in the model:

- From the landing going west: leaving after any wait from 0 to 240 ticks is hitless.
- From L15: straight down and then right is hitless from x 36 to 44. Other lines can be hit. Stepping back onto the stairs
  resets the room, so the player can always start over.

Falling into L17 through a pit: `pit-landing` walks from a pit's landing up to L16 and on to L15 with 0 hits. The one recording of
the whole fall, `pit-fall`, was hit at t137 and t174 on the game, by L17's own Bobs. This does not touch the logic: the pits are in
`level_16__r1c9`, which costs the rope cut, and so a weapon or Fire, before and after.

In that recording (`pit-fall`) the game and the model part at t157, 20 ticks after the first hit. The row is held to the first hit
only. Contact changes are out of this slice. The game still climbs back to L16 at t254.

## 4. Nobody is stranded without the cut

| Way in | Way on, rope uncut |
|---|---|
| L15 → L16 west part | back to L15, or down to L17 |
| L17 → L16 (7,7) | back down, or west to L15 |
| L16's stairs → L17 | the chest, and back up |
| A pit → L17 | up to L16's west part, then L15 (`pit-landing`) |
| L18 → L16 east part | unchanged; its pits lead to L17, then as above |

The three tiles that became walls enclosed the pocket `level_16__r3c7`. No door lands in it any more, and it is gone from the logic.

## 5. Rules that moved

The same rows in `seedling_playthrough` AP_1, its seed 1 and `seedling_playthrough_maze` (`data/rule-rows.txt`):

| Row | Before | After | Direction |
|---|---|---|---|
| `level_16__r1c1 -> level_17` | none | free | looser |
| `level_17 -> level_16__r1c1` | none | free | looser |
| `level_16__r3c7 <-> level_17` (2) | free | gone | replaced by the two above |
| `level_16__r1c1 <-> level_16__r3c7` (2) | rope cut | gone | the pocket is gone |
| `level_16__r1c9 <-> level_16__r3c7` (2) | rope cut | gone | the pocket is gone |

No location rule moves, and nothing gets stricter.

2,000 item sets on `seedling_playthrough` AP_1: `Level 017 - Chest` and `level_17` gained on 198 (smallest: one
Progressive Swim). No check lost.

`regen-seedling.mjs --write`: every producer WROTE. The census step then named `campaign-frontier.json` `sources` as stale, and I
edited that by hand, as briefed. I set `SKIP_REQUIREMENTS_UPDATE=1` for the seed step, because the container has a newer `bsdiff4`
than the pin.

## 6. `seedling_er`

Two comparisons, 2,000 item sets each:

- **The old shuffle on both rooms** (the fair one, `data/er-same-layout.json`). `Level 098 - Chest` is gained on 35 sets, with
  `level_98__r3c3` and two parts of L93, because this staircase leads to L98 in that shuffle. No check lost.
- **The committed presets, old draw against new draw** (`data/er-own-draws.json`). Many checks move both ways. That is the
  other shuffle, not the room.

Sweeps, digests before → after:

| Seed | Before | After |
|---|---|---|
| 1 | 49d826d364da5ef9 | 33ca4ed49c8b03d8 |
| 2 | e7efd13f76d4845b | a628a6e4d8eb21af |
| 3 | 18fcbfd352a26a94 | 25bafd4bd06be481 |
| 4 | 1674d1a1fcc35812 | 193004f1fb375964 |
| 5 | 6067feff5b53cd50 | ff954b0b49731b59 |
| 6 | 46cfd53077124f8d | 8ba374de8f0f2a85 |

`seedlingErStaircaseRules`: the default file and the train file (every pairing) pass. The mutant that needs a landing in the
lane plants the old one, because no delivered landing stands in a lane any more.

## 7. Certifier rows, by name

| Arm | Before | After | Rows |
|---|---|---|---|
| Derived rules, off | 22 / 33 / 0 | 6 / 32 / 0 | The 16 problems `level_17 → level_16__r3c7` go, and that crossing's accepted row. The six `level_12__r13c6 → level_5__r1c1` problems stay |
| Derived rules, on | 22 / 39 / 0 | 6 / 38 / 0 | The same six remain; the same 19 pinned counts move by the same amounts |
| Shuffled preset, off | 13 / 33 / 0 | 0 / 33 / 0 | The 13 problems `level_98__r3c3 → level_16__r3c7` go. Accepted: `level_100__r2c3 → level_5__r1c1` out, `level_102__r5c9 → level_5__r1c1` in (the new draw), both by Progressive Swim |
| Shuffled preset, on | 13 / 39 / 0 | 0 / 39 / 0 | The same 13 go |

L16's 16 rows left `OPEN_TURN_ROUNDS`, so `arrivalTurnsRound` frees L5 only.

## 8. Recordings and pins

**Re-recorded** on `seedling_bot_ap_p4g`. Only the set ids moved: moonrock (15 arms), descent (6), l25apitem, bobiframe (2).

**L69 checkpoint:** `cp.set` cf2f9f98 → dc16fca6 and `mountKeySha256` → 2639d515…, computed by hand. The same command reproduces the old
value. It was not recorded again, because levels 69 and 70 are equal in both sets.

**New:** `fixtures/l16stairs-witness/`, 19 recordings read by `fidelityL16Stairs.test.js`.

**L16 and L17 recordings kept as they are:**

| Recording | Why |
|---|---|
| `arrowlane-l16-arrival-down`, `-right`, `-stand` | They play the built-in room, where the lane is still the landing. The test replays them there and passes; its header says so now |
| The rope, ghost-rope, rope-stance, dash, `f6`/`f7`, `r9-solve-15`/`16`, `robust-l16-*`, `r8-hammer-arm` and step-off tapes | Built-in map (`atlasLevelSource()`) |
| `l16-corner-pit-*`, `chestseal-seal-edge`, `sandtrap-live`/`-kill`, `rock-rebuild-witness` | Made on older delivered sets; kept as history |

Campaign and playthrough acceptance: the md5 is `9163af91ef3d07a1070acf77d7f12ac3` at the base and at the head.

**Other pins:**

- `Level 020 - Shield` is first accessible in 2.2, was 2.3 (seed 1). Only sub-steps renumber: `Level 017 - Chest` leaves sphere 2,
  and every other check keeps its major sphere and its order. Its rule is unchanged.
- The entrance shuffle's 40-seed test refuses 9 / 6 first draws (dead-end guard on / off), was 6 / 5. Production draws again:
  all 40 seeds generate, at most 16 of the 50 draws allowed (`data/er-production-draws.txt`).
- The maze preset has 253 regions, was 254, and 137 of them have no room of their own, was 138.
- Divergence legs: 922 → 925. Door keys: 784 → 787. Every goal-event id from 479 on shifts by 3.
- The pit-rung witness leg solves on built-in rooms, so it now takes its landing from the built-in map. Its numbers hold.
- L40 solve work, base = head: `leg377` 615 units / 1438 t / `909da7f220cf`; `leg403` 412 units / 479 t / `71f38886f972`.
- `train-shard-costs.json`: the staircase file is entered at 87 s, from CI job 157835581084. The file holds CI seconds. The
  brief's 272 s was a container figure.

## 9. Gates

At `ce197974`:

| Gate | Result |
|---|---|
| JavaScript Unit Tests | **green**, run 51177782846: vitest 39,641 passed / 0 failed, slow tier 889 passed / 0 failed, producer checks, both procgen gate shards and the 11 browser shards the plan chose |
| unittests | **green**, run 51177782697 |
| Train tier in CI | **not dispatched** (403, "Resource not accessible by integration"). The planner must |
| `test-templates.yml` | **not dispatched** (403). The planner must |
| `node --check` on the touched JS files, the plans-path guard | pass |

**Train tier in the container** (`data/train-tier-local.txt`): 12 files pass, among them the staircase file, `sphereOrderLevels` and `deriveLevelWorldLogic.train`.
`deriveLevelWorldLogic.latchSandwich` fails on time limits only (1,200 / 900 / 360 s; the limits are CI's). It reads L40, whose maze
level and rules are identical at the base and the head. I stopped the run there, so the other 61 train files are
**not verified** and wait for the planner's dispatch.

Commits `68d1ab89` and `edd4c4d0` were red in CI on stale pins (region counts, a sphere number, refusal counts, one uncommitted
generated file, a mutant that needed a baseline row). All are fixed at `ce197974`.
