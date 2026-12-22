# `rules-l62-l63-poles`: a struck light pole stays lit in the game; the maze forgets two of the four

Base: `git rev-parse origin/main` = `cb1f205ed52b20eb558e7a9d677666b585986e36`. Game: `WASM_PAGE` = `seedling_bot_ap_p4h/game.html`,
wasm submodule `51e1e57a0e34`, `vendor/seedling` `169247c4c4ca`. Evidence: `rules-l62-l63-poles-evidence/` (its README lists the files).
Nothing changed: no rule, preset, atlas, table or pointer.

## Answer

| Pole (tile) | Struck, left by a door, came back | Struck, died in the room | Lit by the other level's button, then entered | Never struck | Maze today, after coming back |
|---|---|---|---|---|---|
| L62 (7,12) | **GAME YES**, lit, trap gone | **GAME YES** | **GAME YES** (L63 button) | dark, trap stands | ⛔ **dark, trap shut** |
| L63 (4,5) | **GAME YES**, lit, both traps gone | **GAME YES** | **GAME YES** (L61 button) | dark, traps stand | ⛔ **dark, both traps shut** |
| L63 (3,17) | **GAME YES**, lit, trap gone | **GAME YES** | no button writes it | dark, trap stands | open (agrees) |
| L63 (7,17) | **GAME YES**, lit, trap gone | **GAME YES** | no button writes it | dark, trap stands | open (agrees) |

- Every case ran twice, with the same outcome both times.
- Save and reload: **UNWITNESSED**. The source keeps the flag (question 1), but this build models the save file only inside one page.
- The rules lose no reachable check from this. The difference is what the player sees in the maze.
- The earlier note is wrong: (5,4) and (4,6) are **darktraps**. One pole stands between them, at (4,5), and lights both.
- An extra difference: in the game a second strike puts the pole **out** again. The traps stay gone, so the way stays open.

## For the maintainer

> In the real game, a light pole you strike stays lit when you leave and come back, and after you die in the room. The dark traps beside it are gone for good.
>
> The maze gets this right for two of the four poles. For the other two (the one in level 62, and the upper one in level 63) the pole goes dark and the traps return when you come back. A button in another room can also light those two, and the maze only remembers the button.
>
> No item becomes unreachable because of this. A small fix is measured, not applied.
>
> Also, in the game, striking a lit pole again turns it off. The traps stay gone.

Pictures (before, after the strike, after coming back): `shots/L62-pole-before-after-back.png`, `shots/L63-pole-4-5-before-after-back.png`.
The other two poles have no finding, so they have no picture.

## 1. What the source says

Paths are under `vendor/seedling/src/`.

- **What lights a pole.** `Player.as:1103-1109`: only a hit of type `"Spear"` reaches `LightPole.hit()`. Two weapons send it: the Ghost Spear's thrust (`Player.as:989`) and the Ghost Sword's swing (`Player.as:924`). The plain sword sends `"Sword"`, and fire sends `"Fire"` (`:1032`).
- **The strike is a toggle.** `Scenery/LightPole.as:77-84` flips `activate`, with a cooldown of 25 ticks. The old test "not if it is wired to a button" is commented out at `:79`, so all four poles accept a strike.
- **What it writes.** `Scenery/LightPole.as:94-97`: `Game.setPersistence(tag, !activate)`, at once. That is the pole's own flag in `SAVE_FILE.data.levelPersistence[level*30+tag]` (`Game.as:1902-1904`, `Main.as:221-222`).
- **Room change: kept.** A door builds a new `Game` (`Teleporter.as:110`), and the pole's constructor reads the flag back (`LightPole.as:50`).
- **Death: kept.** `Player.as:1487-1490` calls `Game.restartLevel` (`Game.as:2031-2034`), which also only builds a new `Game`. It does not touch the table.
- **Save and reload: kept, from the source only.** The table is in the SharedObject (`Main.as:44`). `LevelSet.reconcileSave` (`LevelSet.as:590-640`) keeps it for the same level set. `Main.clearSave` (`Main.as:224`) wipes it.
- **Darktraps.** `Enemies/DarkTrap.as:27-54`: a trap dies when a light that is lit, and is not the player's, is within that light's inner radius (28 px, `LightPole.as:41`). When it is removed it clears its own flag (`Enemies/SandTrap.as:82-86`), and a trap with a cleared flag is removed on entry (`:41-48`). So the traps do not need the pole any more. A weapon does nothing to them (`DarkTrap.as:56`, an empty `hit`).
- **Buttons.** `Puzzlements/ButtonRoom.as:67-98`: a press latches, and `:93` writes the **same flag** in the other room that the strike writes. L63 (2,4) writes tag 0 of room 62; L61 (11,2) writes tag 1 of room 63.

## 2. Strike, on the real game

All tapes are hand-authored (a waypoint walker chose the keys; no solver). Every result is read from the game: the saved flag, the traps, the level and the player. Ticks are from run 1; run 2 is the same within one tick.

| Tape | Lit | Traps dying / gone | Left, came back | After coming back | Hits |
|---|---|---|---|---|---|
| `L62-spear-door` | 131 | 162 / 204 | 402 to L61, 414 | lit, gone; walked through the trap's cell by 710 | 0 |
| `L63a-spear-door` (4,5) | 42 | 73 / 115 | 210 to L62, 221 | lit, both gone; walked through both cells by 528 | 0 |
| `L63b-spear-door` (3,17) | 81 | 112 / 155 | 278 to L61, 290 | lit, gone; walked through by 522 | 0 |
| `L63c-spear-door` (7,17) | 33 | 64 / 106 | 204 to L65, 216 | lit, gone; walked through by 381 | 0 |
| `L62-spear-death` | 131 | 162 / 204 | died in a pit, restart 393 | lit, gone | 0 |
| `L63a-spear-death` | 42 | 73 / 115 | restart 216 | lit, both gone | 0 |
| `L63b-spear-death` | 81 | 113 / 154 | restart 268 | lit, gone | 0 |
| `L63c-spear-death` | 33 | 64 / 106 | restart 195 | lit, gone | 0 |

**Controls**, never struck (`*-control-door`, `*-control-death`): all four poles stay dark and every trap stands after the door trip and after the death.

**Weapons**

| Weapon | Result | Tapes |
|---|---|---|
| Ghost Spear | lights | above, and `L62-near-spear` |
| Ghost Sword | lights all four, and the light is kept across a door trip | `L62-`, `L63b-`, `L63c-ghost-door`, `L63a-ghost-near-door` |
| Sword, fire, wand | do not light, from right beside the L62 pole | `L62-near-sword`, `-fire`, `-wand` |

- The Ghost Sword does not reach the (4,5) pole from (4,3) (`L63a-ghost-door`); from (4,4) it does.
- The three `L62-near-*` negatives were played on the L62 pole only. For the other poles the same source line decides.

**Second strike** (`*-twice-door`, all four poles): striking the lit pole again after coming back puts it out. It is still out after another door trip, and the traps are still gone.

## 3. Button, on the real game

| Tape | Pressed | Entered | Traps dying / gone | Result |
|---|---|---|---|---|
| `L62-button` | L63 (2,4), tick 64 | L62, tick 166 | 197 / 239 | **GAME YES**: lit on arrival, trap gone |
| `L63a-button` | L61 (11,2), tick 62 | L63, tick 157 | 188 / 230 | **GAME YES**: lit on arrival, both traps gone |

`L62-button` took one hit on the way; it does not affect the result. No item was held.

## 4. What the rules and the maze say today

The rules are the same in `seedling_playthrough`, `seedling_er` and `seedling_playthrough_maze` (AP_1).

| Event | Earned at | Needed by |
|---|---|---|
| `L62 flag 0: lightpole@120,200 cleared` | `level_63__r0c1`, free (the button) | `level_62` ↔ `level_64`: this event **or** Ghost Spear |
| `L63 flag 1: lightpole@64,88 cleared` | `level_61__r0c10`, free (the button) | `level_62` ↔ `level_63__r0c1` (#2): this event **or** Ghost Spear. `level_63__r6c9` → `level_63__r0c1`: this event **and** Ghost Spear |
| `L63 flag 6: lightpole@48,272 cleared` | `level_63__r10c2`, Ghost Spear | `level_63__r10c2` ↔ `level_65__r0c2`: this event **or** a way to strike the pole from there |
| `L63 flag 7: lightpole@112,272 cleared` | `level_63__r6c9`, Ghost Spear | `level_63__r6c9` ↔ `level_65__r0c8`: the same kind of rule, with a second condition beside it |

Only exits name these events; no location does.

**Maze** (its own engine, `runs/maze-reentry-base.jsonl`): a strike opens the traps on all four poles during that visit.
- (3,17) and (7,17) report their event when struck, so they are open on the next visit.
- The L62 pole and (4,5) carry only `opened_by` (the button's event). A strike reports **nothing**, so the next visit starts dark.

**Credits: none of the four poles has one.** The existing credits are the L60 lock (from `r5c9`) and the L101 pole (from `r4c9`).
- `encounterLockCredits` reads only encounter locks, never poles.
- `pocketSeal` is asked only for the poles of `inRoomPolesOf`, which leaves out every pole that a button in another room writes. That drops L62 tag 0 and L63 tag 1.
- L63 tags 6 and 7 are in that list, but their event already stands where they are struck, so they need no credit.

## 5. The smallest general change, measured on a scratch copy

**Not committed as code.** The diff is `scratch-change.patch.txt`. When a button in another room writes a pole's flag, the pole's own room gets a credit for the same event, at the strike's rule. The place is derived: each sub-region where every piece the traps leave holds a tile a thrust can light the pole from. No level is named.

| File | Change |
|---|---|
| `make-seedling-playthrough-rules.mjs`, `seedlingObstacleEvents.js` | derive the credits and put them in the event layer |
| `make-seedling-playthrough-maze.mjs` | a pole with a credit in its own level reports its event when struck |
| `certifyPlaythroughMaze.js` | reads a credit as the event's place in that region |

**What moves in the rules:** 4 rows in each of the three presets, and nothing else (`runs/rules-census.txt`).
- New location `L62 flag 0: … (from level_62)`, Ghost Spear.
- New location `L63 flag 1: … (from level_63__r0c1)`, Ghost Spear.
- The two event items go from 1 to 2 in the pool.

**Which checks move**, over 1500 item sets each (`runs/reach-*.txt`):

| Preset | Looser | Stricter | Item sets that differ |
|---|---|---|---|
| `seedling_playthrough` AP_1 | 0 checks, 0 regions | 0 checks, 0 regions | none, so there are none to name |
| `seedling_er` AP_1 | 0 checks, 0 regions | 0 checks, 0 regions | none |

**Maze after the change:** all four poles are still open after coming back (`runs/maze-reentry-scratch.jsonl`).

**Maze certifier:**
- L61, L62 and L63 together: 0 problems before and after.
- Whole game: the same 22 problems before and after, none new and none gone.
- Without the reader change, L61 to L63 give 10 new problems, so it is part of the fix.

**Tests on the scratch copy.** Five files, run bounded; 5 tests fail (`mazeObstacleEvents` ran apart from the others, in `runs/scratch-vitest-maze-events.txt`; its load error in `scratch-vitest.log` came from a symlink in my scratch copy):

| Failing test | Why |
|---|---|
| `seedlingPlaythroughObstacleEvents`: committed rules equal the fresh derivation | its own list of events leaves out the button credits; it needs them added |
| same file: the seed-1 export carries every event | I did not regenerate the world and the seed-1 export |
| `certifyEventLocations`: L63's in-room poles without L65 | it lists the poles that report an event: 2 before, 4 now |
| `mazeObstacleEvents`: five pick-ups | the test keeps one place per event; one of these two events is now filed as a strike, so it counts 4 |
| `mazeObstacleEvents`: the L62 credit is reported once | same cause: it plays the L63 room instead of L62. With the test pointed at the credit's own room, both new credits pass on hand play, replay and the visualizer |

A landing would also owe the full regeneration (world, seed 1, sphere order, derived-rule table) and a CI run. I did neither.

**Left out of the change:** the second strike that puts a pole out. The traps stay gone, so it cannot shut a way.

## Limits

- "Lit" is the saved flag, plus the trap dying from the light. The pictures show it for two of the poles; the build has no direct readout of a pole.
- The tapes start placed in or next to the room, with the items given. They do not show how a player gets there.
- `runs/play.log` still prints sword, fire and wand cases played from too far away. They prove nothing; only the `L62-near-*` rows count.
- The witness tools the brief names are not on main now; I read them in the history repo at `5a19b0d86fc8`.
- I dispatched no CI, and did not use the personal-info override.
