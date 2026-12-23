# Slice report: `rules-l0-rock-west`

Level 0's east rock stands one tile further left. A player who comes from L12 lands on free floor beside it, in the game, the logic
and the maze.

- Base: `git rev-parse HEAD` = `ce197974cf3ed74aa21e1cded7ee70e9f3d2b7d1`. Everything below compares against it.
- **Last code commit: `920b966020cdffc2dd22f744d42d3606e069ea78`.** Evidence: `rules-l0-rock-west-evidence/`.
- WASM_PAGE: `seedling_bot_ap_p4h/game.html`. No wasm build and no submodule pointer moved: the change is data only.

## Beyond what the maintainer was told

**The rock's event leaves the logic.** `L0 flag 1: breakablerock@288,176 cleared` was both a location and an item in the rules.
It is gone from all four presets. The rules make such an event only when a door lands the player inside the obstacle
(`seedlingObstacleEvents.js:42`, `:119`), and no door does that here any more. Only the two doorway rules in § 3 read it.
Consequences, all measured:

- No real check, no other rule and no other route changes. The rock still costs the same items.
- The tracker no longer lists that entry. In seed 1's sphere log only sub-steps of sphere 1 renumber.
- It is also why there is no credit on the door side (§ 3).
- In the maze, a broken rock stayed broken through this event. Now the maze's own list of saved rocks keeps it: 21 rocks, and the
  maintainer was told 20 when that list was made. The server and the tracker do not see that list (`mazeObstacleMemory.js`).

Nothing else came up beyond these: no solver route lost, no hit, L40 not slower.

## Answers

| Question | Answer |
|---|---|
| L12 → L0, rock whole, no item: is the landing free, and does right lead back? | **GAME YES**, 0 hits: L0 at t7, L12 again at t25 |
| Control, the old room | **Stuck**: L0 at t7, then no movement in any direction |
| Does the rock still close the way without a weapon? | **GAME YES**: 161 ticks of left, up, down and diagonals; the player never gets past x 290.01 |
| Break it from the landing and walk on | **GAME YES**, 0 hits: Sword (flag at t10, L2 at t71), Fire (t12, t132), Ghost Spear (t19, t110) |
| Break it from the room, enter L12, come back | **GAME YES**, 0 hits: Sword (flag t26, L12 t70, back t77), Fire (t71, t137, t144), Ghost Spear (t89, t124, t183). The flag is kept |
| Can the Sword's dash slip past the whole rock? | **GAME NO**: the rock breaks first (flag at t11) |
| Does the new tile touch anything else in L0? | **No.** L0 holds no enemies, and none of its 8 landings is on the tile (`data/l0-landings.txt`) |
| `level_12__r0c19 -> L0` in the rules | **Free now**, was the rock's event. The region is `level_0__r11c18` |
| Checks gained or lost, 2,000 item sets, both presets | **None** gained, none lost, apart from the event |
| Certifier, rule K D* off / on | Derived rules 6 / 32 / 0 off, 6 / 38 / 0 on; shuffled preset 0 / 33 / 0 off, 0 / 39 / 0 on. The same rows |
| Shuffle sweeps, seeds 1 to 6 | All PASS, 93/93 each (94 before: the event) |
| L40 solve work | Unchanged: 615 and 412 units, same plans |
| Maze, L0's room | As expected (§ 5). Nobody gets stuck |
| **Added by the planner: L16 with no item, rope uncut, no Swim** | **GAME YES, 0 hits in every case**, also after 10, 20 and 40 idle ticks (§ 6) |

Every game case ran twice on a fresh page. Both runs gave one stream, and the model matches it tick for tick.

## For the maintainer

> The rock by the door to level 12 now stands one tile further left. When you come through that door, you stand on free ground beside
> it. You can walk straight back, or break the rock with the Sword, Ghost Spear or Fire and go on. Without one of those it still
> blocks the way.
>
> We played all of this in the real game, from both sides, without a single hit. No check moved in the logic. One helper entry,
> "this rock is broken", disappeared from the tracker, because nothing needs it any more.

Pictures from the real game: `pictures/L0-before.png` (the player is hidden inside the rock) and `pictures/L0-after.png`.

## 1. The change

One `move` row, `l0-rock-west`, in `frontend/modules/seedlingDemo/seedlingSetPatches.js`: (288,176) → (272,176), tag 1 untouched. The raw map
file is untouched, and tests on the raw atlas keep the old room.

Source lines that decide the game cases: the rock is a 16 × 16 `Solid` (`BreakableRock.as:41-42`), the player's steps stop at solids
(`Player.as:1733`, `:1763`), a hit breaks it (`Player.as:1091-1093`, `BreakableRock.as:56`), and the flag is saved when its
animation ends (`BreakableRock.as:68-70`).

## 2. Phase 0: who used the rock, its flag or the doorway

The full list, by leg and by file, is `data/phase0.txt`. In short:

- **8 legs staged the flag**, the eight the brief names. None stages it now. The one from L0 re-keys to
  `level_0__r11c18 <- in_L12_0_80 -> exit:out_teleporter_304_176`; the seven L12 legs keep their keys.
- **6 legs had the event as their goal** (from L2, L13, L86, L94 twice, and the start). They are gone: 925 → 919 legs, door keys 787 → 781.
- Recordings on the raw map (`firebreak-l0-rock-east`, `firebreak-l0-wand-fire`, `rules-l0-east-cross`, the `r2` walks, `leg7-l0-statue2`,
  `route-legs-l74-darkshield`, `r9-solve-0-v3`) keep the old room and still pass.

## 3. Rules that moved

The same rows in `seedling_playthrough` AP_1 and seed 1, `seedling_er` and `seedling_playthrough_maze` (`data/rule-rows.txt`):

| Row | Before | After | Direction |
|---|---|---|---|
| `level_12__r0c19 -> level_0__r11c18` | the rock's event | free | looser |
| `level_0__r11c18 -> level_0__r7c6` | (Sword, Ghost Spear or Fire) and the event | Sword, Ghost Spear or Fire | looser, as text |
| `level_0__r7c6 -> level_0__r11c18` | Sword, Ghost Spear or Fire | the same | renamed only |
| `level_0__r11c18 -> level_12__r0c19` | free | the same | renamed only |
| `L0 flag 1: breakablerock@288,176 cleared` | at `level_0__r7c6` | gone | see the top |

Before the change these rows named the region `level_0__r11c19`. Nothing gets stricter.

**No credit on the door side.** A credit (`credit_of`) is a second place to earn an event that exists. With no landing inside the rock
there is no event, so there is nothing to credit. The door side pays for the rock in its exit rule instead.

2,000 item sets: `level_0__r11c18` is reached on 1,749 sets (`seedling_playthrough`) and 1,729 (`seedling_er`), against 1,599 before;
the smallest new set is two Progressive Swims. No real check moves.

`regen-seedling.mjs --write`: every producer WROTE, and `--check` is OK on every step. `campaign-frontier.json` `sources` by hand.

## 4. Certifier, sweeps and L40

- Derived rules, off: 6 / 32 / 0. The six problems are the old `level_12__r13c6 → level_5__r1c1` ones.
- On: 6 / 38 / 0, the same six. The ON arm ran in a scratch checkout; both pins are re-recorded, and the same six counts
  move by the same amounts (`elements` 409 → 408, `sharedBinding` 168 → 161, and four more).
- The committed ER shuffle is the same draw as before.

| Seed | Before | After |
|---|---|---|
| 1 | 33ca4ed49c8b03d8 | 6b8ad967af4fbe6e |
| 2 | a628a6e4d8eb21af | caf231523c0271c7 |
| 3 | 25bafd4bd06be481 | 5eaddaa90ec9efd9 |
| 4 | 193004f1fb375964 | 803a68a3a08e8019 |
| 5 | ff954b0b49731b59 | bed715a09f6fe1af |
| 6 | 8ba374de8f0f2a85 | b2c62fc5d0565719 |

L40, base = head: `leg377` 615 units / 1438 t / `3e3fbf4bfa4a`; `leg403` 412 units / 479 t / `7134655568f8`.

## 5. The maze

`seedling_playthrough_maze`, L0 around the doorway (`data/maze-l0.txt`; `R` rock, `@` landing, `E` door):

```
before          after
12     19       12     19
##..####        ##..####
......RE        .....R@E
...#.###        ...#.###
```

- The arrival is still (18,11), now an ordinary floor tile. A bare player steps right onto the door and back.
- The rock asks for Sword, Ghost Spear or Fire from both sides, as the rule does. A bare player gets past it from neither side.
- No other tile, exit or item of the room changes. Pinned by the new `mazeL0Rock.test.js`.

## 6. L16 with no item (the planner's added request)

Played on the final rooms: rope uncut, no Swim, no item, two runs per case, 0 hits everywhere.

| Case | Crossings |
|---|---|
| L15 → L16 → L17 | L16 t7, L17 t124 |
| L17 → L16 → L15 | L16 t7, L15 t131 |
| L17 → L16 → L17 | L16 t7, L17 t25 |
| L15 → L16, wait 10, → L17 | L16 t7, L17 t134 |
| L15 → L16, wait 20, → L17 | L16 t7, L17 t144 |
| L15 → L16, wait 40, back to L15, down again, → L17 | L16 t7, L15 t54, L16 t61, L17 t178 |

The three waits are new rows of `fidelityL16Stairs.test.js`. The rule stays free.

## 7. Recordings, tests and names

**Re-recorded, the base's list:** moonrock (15 arms), descent (6), l25apitem, bobiframe (2). Only the set ids move. I also recorded the 19
`l16stairs-witness` arms again, for the same reason; their streams are the same. The L69 checkpoint record's set id and mount key are by hand,
and it holds 63 checks, was 64 (the event).

**New:** `fixtures/l0rock-witness/` (11 recordings, read by `fidelityL0Rock.test.js`).

**`level_0__r11c19` → `level_0__r11c18`** in: `maze.md`, `probe-seedling-l0-tighter.mjs`, `divergence-door-leg-keys.json`,
`seedlingAtlasDoorCensus`, `seedlingDivergenceLegs`, `seedlingRockOwnEvent`, `deriveLevelWorldLogic` (fast and slow), and the generated files.

**Moved to the twin rock** under L1's door (`L0 flag 4`, tile (5,7)), which still lands the player inside: the tests of the event route, collector,
maze events, checkpoint, save, logical links and connected events; the in-app checkpoint row; the probes for arrival escape and obstacle
events, both green on the game; and the examples in `playback-and-debugging.md` and `seedling-bot.md`.

**Kept as they are:** history notes, tests on the raw map, and the starter atlas's `overworld_start__r11c19`, which is another world.
`deriveTileLogic.js:392` and a note in `deriveLevelWorldLogic.js` still say `r11c19` in comments: any edit there makes the derived-rule table stale.

**Counts and goldens that moved with it:** gated doors 61 → 60, composite-map events 43 → 42, landings on an obstacle 5 → 4, saved maze
rocks 20 → 21, the L0 bake and two L0 sprite goldens (the rock drawn at x 272).

The slow certifier list goes from 110 to 108 skipped rows: the rock's own row and L0's landing row. The event also leaves the item axis,
so L0's and L12's point counts halve. No row became a problem.

## 8. Gates

At `920b966020cdffc2dd22f744d42d3606e069ea78`:

| Gate | Result |
|---|---|
| JavaScript Unit Tests | **Green**, run 51226054299: suite 39,672 passed, 7 skipped, 0 failed; slow battery 889 passed; producer checks, headless and browser gates green |
| unittests | **Green**, run 51226054401 |
| Train tier, dispatch | **Not dispatched: 403. The planner needs to start it.** All six train files pass in this container, one file per process; they ran a few commits earlier, and only tests, goldens, docs and a pin changed after |
| `test-templates.yml` | **Not dispatched: 403. The planner needs to start it.** |
| NES: `nesRom`, `nesMaze` | 60 fast and 6 slow files at this commit, one file per process: all green |
| `regen-seedling.mjs --check` | OK on every step |
| In-app row `seedling-js-runtime-checkpoint-deep-resume` | Green, run locally before the last test fixes |
| `generate-procgen-reference.mjs --check`, `node --check`, plans-path guard | Clean |

Earlier CI runs of this branch were red on nine tests in all: eight pins of the old room, and one lint refusal of a count I had typed into a test
title. All are fixed in the commits above. `PERSONAL_INFO_GUARD` was not used.
