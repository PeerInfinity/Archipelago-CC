# Bugs in the Original Seedling Game

Defects found in Seedling's own source, which the JavaScript model copies on purpose so that it stays the game: what happens, why, what it does to a randomizer, and what a fix in the game would be. **Nothing on this page is fixed.** Changing the game's code needs the maintainer's yes.

Source lines are in `vendor/seedling/src/`.

## A rock that finishes breaking as the player leaves marks something in the next room

**What happens.** A breakable rock plays a short animation after it is hit, and is only gone when the animation ends. If the player goes through a door on the exact update it ends, the game marks the rock's number as taken in the room being *entered*, not in the rock's own room. The rock is whole again on return, and whatever has that number in the next room is missing.

**The cause.**

- `BreakableRock.endAnim` calls `Game.setPersistence(tag, false)` with no level (`Puzzlements/BreakableRock.as`), so the write goes to `Main.level`, the level the game is in at that moment (`Game.as`, `setPersistence`).
- `Teleporter.update` makes the next room at once, `FP.world = new Game(to, …)` (`Teleporter.as`), and the `Game` constructor sets the level first thing.
- Doors are added to a room after its rocks (`Game.as`, the `breakablerock` and `teleporter` loops), and FlashPunk puts each new entity at the head of the update list (`net/flashpunk/World.as`, `addUpdate`). So on that update the door runs before the rock.

A rock with no tag (-1) writes the last slot of the level *before* the one entered: L92 into L87 writes `86:29`.

**What it reaches.** On the level set players load, two such slots are Archipelago checks:

| Door | Slot | Check | When the game page sends it | When the JS page sends it |
|---|---|---|---|---|
| L3 → L11 | `11:0` | Level 011 - Chest | at the crossing | at the crossing |
| L73 → L74 | `74:0` | Level 074 - Darkshield | the next time the game clears any flag | at the crossing |

The item is missing from the room in both. The L74 check waits on the game page because L74's light pole writes its own slot in the same frame and the page can read only the last write; the host re-reads the whole table at the next clear (`flashPanel/seedlingCheckBinding.js`, the reconcile). Until then the player has neither the item in the room nor the check. No check is lost. By the preset's rules the player could already have reached both items.

The other rocks within 40 px of a door write slots that nothing owns, except L15 → L16 (`16:3`, another rock), where a scan of 28,656 inputs found no crossing at all; that is a scan, not a proof. Pairs farther apart were not scanned.

**How rare.** The window is one update. In the model, for chosen inputs that swing at the rock from the door's side and leave 0 to 20 updates later (not a sample of real players): L73 → L74, 0 of 347 walking and 5 of 1,423 with a sword dash; L3 → L11, 16 of 378 walking and 64 of 2,472 with a dash.

**The recordings.** `frontend/modules/seedlingDemo/fixtures/rockleave-witness/`, made by `scripts/procgen/probe-seedling-rock-leave.mjs`: fourteen shapes, two fresh game pages each. The shapes named `-same-update` are this bug, and `l73-next-clear` is the late L74 check. The game's reports and flags are recorded; the checks are what the app's check binding makes of them in node, not a run of the whole app.

**The model copies it.** `CONTACT_FIDELITY.rockLeftMidBreak`, ON by default (`SEEDLING_ROCK_LEFT_MID_BREAK=0` turns it off). ⚖ the maintainer 2026-12-23: *"On like the game for now, but document this as a bug in the original game to consider fixing."* The same key holds the ordinary case, where the player leaves, or dies, *before* the animation ends: nothing is written and the rock is whole on return. That follows from the game's design and is not counted as a bug here.

**What a fix would be.** Either the rock remembers its own level when it is built and passes it, `Game.setPersistence(tag, false, ownLevel)` (the third argument already exists), so the rock stays broken; or `endAnim` writes nothing once its room has been left, so the rock comes back and nothing else is touched. Either one needs a rebuild of the game, and the model's key changed with it.

**Burnable trees** (`Scenery/BurnableTree.as`, `removed()`): same shape in the source, not recorded.

## A tree that finishes burning as the player leaves marks something in the next room

**What happens.** The same as the rock's bug above. A burnable tree is only gone when its burn ends, 41 updates after the fire first touches it. If the player goes through a door on the exact update it ends, the game marks the tree's number as taken in the room being *entered*. The tree is whole again on return.

**The cause.** `BurnableTree.removed` calls `Game.setPersistence(tag, false)` with no level (`Scenery/BurnableTree.as`), so the write goes to `Main.level`. It runs when FlashPunk removes the tree at the end of the update (`net/flashpunk/World.as`, `updateLists`), after every entity has moved. A door on that update has already set the next level, so unlike the rock's, this write goes astray whichever of the two updates first. A death stays in the same room, and its write is right.

A tree with no tag (-1) writes the last slot of the level *before* the one entered. No room of the game has one.

**What it reaches.** Only two trees stand near enough to an exit to leave during the burn: the others are 104 px or more from any door, and the most a player covered in 41 updates in the model was 46 px (a measured lane, not a proof). No Archipelago check is among the slots. L44 → L45 follows from the source; the other two are recorded.

| Door | Slot | What has that number |
|---|---|---|
| L24 → L23 | `23:0` | nothing |
| L44 → L45 | `45:0` | nothing |
| L44 → L87 | `87:0` | a talking statue (`adnanchar@208,224`) |

A statue whose number is taken removes itself when its room is built (`NPCs/NPC.as`, `check`), so L87 is without it from then on. Recorded: the player walks through its place on that first arrival and again after leaving and coming back, where its body stops them if the write was not made.

**The recordings.** `frontend/modules/seedlingDemo/fixtures/burnleave-witness/`, made by `scripts/procgen/probe-seedling-rock-leave.mjs --topic=burn`: eighteen shapes, two fresh game pages each. The shapes `l24-same-update`, `l44-same-update`, `untagged-same-update` and `statue-gone` are this bug.

**The model copies it** with `CONTACT_FIDELITY.treeLeftMidBurn`, ON by default (`SEEDLING_TREE_LEFT_MID_BURN=0` turns it off). The same key holds the ordinary case, where the player leaves, or dies, *before* the burn ends: nothing is written and the tree is whole on return, which is not counted as a bug here.

**What a fix would be.** The rock's: pass the tree's own level to `Game.setPersistence`, or write nothing once its room has been left.

## A drill sees and hops through walls on a room's first update

**What happens.** On the first update after a room is built, a resting drill within 48 px of the player hops at them even with a wall between, and can land inside the wall. In the recordings a drill that landed there never moved again.

**The cause.**

- A `Tile` is typed "Tile" by its constructor and takes its real type, "Solid" for a wall, only in its own first `update()` (`Scenery/Tile.as`). The wait is deliberate, for another reason: `Tile.check` finds its neighbours by the type "Tile" to pick their edge pictures.
- A room's drills are added after its tiles (`Game.as`, `loadLevelXML`), and FlashPunk puts each new entity at the head of the update list (`net/flashpunk/World.as`, `addUpdate`). So the drills update first.
- `Drill.update` asks for a clear line (`collideLine("Solid", …)`) and a free landing cell (`collideTypes(solids, …)`), and on that one update neither test meets a wall tile (`Enemies/Drill.as`).

**What it reaches.** No Archipelago check, and no play through doors. Drills stand in L28, L88 and L91. Of the nine doors into those rooms, the nearest puts the player 64 px from a drill, out of its range, and a death or a restart starts at the same places. Only a start no door gives can show it: the app's Teleport tool, a lab start, or a room edited by hand. The room generators place no drills.

| Room | Start | What the drill does |
|---|---|---|
| L88 | (174, 178), below the cliff | hops down beside the player, then comes on: 3 hits on a player who stands still |
| L88 | (152, 124), above the cliff | hops to the cliff's foot, no hit |
| L91 | (117, 72) and (88, 48) | hops into the cliff above it and stays there, no hit |

**The recordings.** `frontend/modules/seedlingDemo/fixtures/drillsight-witness/`, made by `scripts/procgen/probe-seedling-podtrap.mjs --table=drillsight`: sixteen shapes, two fresh game pages each. The four shapes named `placed-` are this bug; the others are the nine door arrivals, two doors walked through, and a death.

**The model copies it** with `CONTACT_FIDELITY.drillSightLineGame`, ON by default since ⚖ the maintainer 2026-12-27 (`SEEDLING_DRILL_SIGHT_LINE_GAME=0` turns it off).

**What a fix would be.** The drill skips its look on its first update: a flag in `Enemies/Drill.as`, tested just before the range and line test. A drill that really can see the player would then hop one update later. It needs a rebuild of the game, and the model's key changed with it.
