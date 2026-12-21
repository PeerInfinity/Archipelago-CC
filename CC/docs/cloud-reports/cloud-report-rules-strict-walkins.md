# Cloud report: rules-strict-walkins

**L25 is GAME NO, so this slice stopped after Phase 1, as the brief says.** No rule, preset, atlas or table changed. The four
chest rows (L25 ×2, L11, L38) are GAME NO: the AP rule is exact, and the maze model is the one that is wrong. The two others
(L60, L101) are GAME YES with the Ghost Spear. They are recorded here for the planner, and no rule was built for them.

- Base: `git rev-parse origin/main` = `2abf3412b7ff280651622ae3cf077e1c1236578a` (train: rules-checker-tiles; e0f37502be is an ancestor).
- Branch `claude/rules-strict-walkins-slice-ugdzfl`. **Phase 1 commit: `65e912bb`** (the evidence). **Last code commit: none**, because
  Phase 2 did not start. This report is the only other commit.
- Game: `WASM_PAGE` = `seedling_bot_ap_p4h/game.html` (`frontend/presets/seedling_playthrough/AP_1`'s `flash_panel.wasm`; wasm
  submodule at `51e1e57a0e`, built from Seedling `p4h-as3` `169247c4c4` = the pinned `vendor/seedling`). Every page is headless
  logic-only (`CHANNEL: headless logic-only` proved per page). Each page is FRESH, runs under the box lock, and uses a dev server on :8000.
- Evidence: `CC/docs/cloud-reports/rules-strict-walkins-evidence/` (its README lists every file). All tapes are HAND-AUTHORED and
  open-loop (no solver).

## 1. Answer table

| Row (from → event's region) | Holding | GAME | Tape (deciding line) | Old rule | New rule | Checks gained |
|---|---|---|---|---|---|---|
| L25 `level_25__r2c7` → `r7c6` | [] | **NO**: 5 lines, 2 pages each + vanilla, 0 probe-line touches | `tapes/L25-r2c7-N1-down-x102.tape.json` (+N2-N5) | event in r7c6 `True_`; r2c7 → r7c6 `Has(L25 chest)` | none (exact) | — |
| L25 `level_25__r3c2` → `r7c6` | [Ghost Spear] | **NO**: 4 lines, 2 pages each + vanilla | `tapes/L25-r3c2-N1-down-x104.tape.json` (+N2-N4) | as above; r3c2 → r2c7 `Or(Sword, Spear, Shield, Wand)` | none (exact) | — |
| L11 `level_11__r0c2` → `r4c2` | [] | **NO**: 4 lines, 2 pages each + vanilla | `tapes/L11-r0c2-N1-down-centre.tape.json` (+N2-N4) | event in r4c2 `True_`; r0c2 → r4c2 `Or(Swim, L11 chest)` | none (exact) | — |
| L38 `level_38__r0c9` → `r8c9` | [] | **NO**: 4 lines, 2 pages each + vanilla | `tapes/L38-r0c9-N1-down-centre.tape.json` (+N2-N4) | event in r8c9 `True_`; r0c9 → r8c9 `Has(L38 chest)` | none (exact) | — |
| L101 `level_101__r4c9` → `r4c2` | [Ghost Spear] | **YES**: tick 18, cell (9,5), 2/2 pages + vanilla | `tapes/L101-r4c9-yes.tape.json` | event in r4c2 `Has(Ghost Spear)`; r4c9 → r4c2 `And(Ghost Sword Fusion, Ghost Spear, Sword)` | not built (stopped at Phase 1) | not measured here (the planner's sweep: none) |
| L60 `level_60__r5c9` → `r5c0` | [Ghost Spear] | **YES**: tick 479, cell (9,5), 2/2 pages + vanilla | `tapes/L60-r5c9-yes.tape.json` | event in r5c0 `And(Swim, Or(Shield×2, Spear, Sword, Wand))` | not built (stopped at Phase 1) | not measured here (the planner's sweep: none) |

**Why the maze said yes on the four chest rows:** the maze's event projection drops the chest's probe side, so it fires the
chest from any neighbour (§5). The AP rules already place these events correctly.

## 2. Method (one instrument, every row)

`tools/walkin.mjs` boots each tape at the REAL arrival of the near region: `boot: {level, x: playerx, y: playery}` of the door
that lands there (`Teleporter.as:110` `new Game(to, playerPos.x, playerPos.y)`). The flag is NOT cleared and nothing else is
staged (`persistence: []`), with `noDamage: false` and the row's holding as grants. Before the tape it loads the AP-delivered
level set (`fidelityL25ApItem.l25Sets(…).delivered`, the AP_1 placement). In that set all three chests are
`<apitem kind="chest" tag=… look="chest">` at their vanilla coordinates and tags (L11 32,48 tag 0; L25 96,96 tag 0; L38 144,112 tag 1),
which `Game.as:2335` builds as `APChest`. The instrument polls `botStatus` about every 15 ms: the first poll whose `persistence_cleared` holds
`{level, tag}` gives the clear tick and the player's position. The drained per-tick trail gives every cell, as
`(floor(x/16), floor((y+1)/16))` (`Player.as:434`'s check point), and its owner from the committed sub-region partition.
`far_before_clear` lists any far-region cell stood in before the clear. It is `[]` on every YES page.

Pages: every arm on 2 fresh pages on the delivered set, and each row's first arm once on the vanilla built-in rooms
(`runs/summary.txt`, 74 runs). Nine arms also got a third page launched with the pixel flags (`runs/pixels/`). The WebGPU device
was lost at the first present there too (`__swfGpu = {lost: 1}`), so those are logic-only third pages. They agree with pages 1-2.

**Screenshots: not possible in this container.** No page renders here. `shots/*.svg` are plots of the game's own drained
positions over the room's analysed grid, not frames. They show the player's 4×5 box at the clear tick (green) or, on a NO line,
at its deepest point over the chest (red), with the chest's probe line dashed.

## 3. The four chest rows: GAME NO

**Source line that decides it.** `Pickups/APChest.as:75` (vanilla `Chest.as:66` is the same):
`if (!collide("Solid", x, y) && FP.world.collideLine("Player", x - originX + m, y - originY + height + 1, x - originX + width - 2 * m, y - originY + height + 1)) open();`.
The chest is a 16×16 Solid at its tile (`APChest.as:55-58`). Its only trigger is the player's box touching the horizontal line
ONE PIXEL UNDER its bottom edge. The player's box is 4×5 (`Player.as:295` `normalHitbox = (2, 2, 4, 5)`). In each of these rooms,
the cells beside the chest are walls or rocks. So from the north cell, the box can at best rest on the chest's top face, 17 px
above the line. No weapon opens a chest. Only the player's box does (`APChest.update`). A thrust that reaches it hits a Solid with
no `genericHit` branch for it (`Player.as:1073-1135`).

**Per line** (`runs/no-lines.txt`). "On top" = ticks the box's bottom edge sat within 0.5 px of the chest's top face over its
columns. "Deepest" = the box's lowest bottom edge over those columns. All lines are identical on both pages and on vanilla.

| Row | Boot (door) | Line | What it does | On top | Deepest / line y | Flag |
|---|---|---|---|---|---|---|
| L25 r2c7 | `{level:25, x:128, y:32}` (L22 `teleporter@0,128`) | N1-down-x102 | (6,5) at x≈102, press down 60 | 24 | 95.99 / 113 | set |
| | | N2-down-x98 | (6,5) west edge, press down | 51 | 95.95 / 113 | set |
| | | N3-down-x108 | (6,5)/(7,5) seam, press down | 43 | 95.99 / 113 | set |
| | | N4-corner-7-6 | into (7,6) beside the chest, press down+left 60 | 0 (beside it; rock2 at (7,7) stops the box at bottom 112) | — | set |
| | | N5-idle-6-5 | rest on the chest top | 24 (then the room's enemies shove the player east, and it respawns at (8,2) at t233) | 95.99 / 113 | set |
| L25 r3c2 | `{level:25, x:16, y:96}` (L26 `teleporter@144,32`), Spear | N1-down-x104 | kill both Bobs from (2,5), cross row 5 to (6,5), press down | 103 | 95.75 / 113 | set |
| | | N2-thrust-down | the same, 4 Spear thrusts down at the chest, then press down | 184 | 95.8 / 113 | set |
| | | N3-corner-7-6 | to (7,6), press down+left, thrust left ×2 | 17 | 95.75 / 113 | set |
| | | N4-idle-6-5 | rest on the chest top 300 ticks | 333 | 95.85 / 113 | set |
| L11 r0c2 | `{level:11, x:32, y:16}` (L3 `teleporter@96,128`) | N1-down-centre | (2,2) x=40, press down | 123 | 47.95 / 65 | set |
| | | N2-down-west | x=34.8 | 123 | 47.95 / 65 | set |
| | | N3-down-east | x=45.2 | 123 | 47.95 / 65 | set |
| | | N4-idle | rest on the top 300 ticks | 323 | 47.95 / 65 | set |
| L38 r0c9 | `{level:38, x:144, y:16}` (L39 `teleporter@144,624`) | N1-down-centre | (9,6) x=152, press down | 90 | 111.75 / 129 | set |
| | | N2-down-west | x=146.9 | 90 | 111.75 / 129 | set |
| | | N3-down-east | x=157.1 | 90 | 111.75 / 129 | set |
| | | N4-idle | down, then idle 300 (stopped 1 px above the top) | 0 | 110.95 / 129 | set |

**Positive controls** (the instrument sees these flags clear; booted at the FAR region's own door). Each flag clears from the
south cell, and the player then walks north through the opened chest into the near region:
- L25: `{level:25, x:96, y:112}` (L28 `teleporter@96,0`). Press up from (6,7): **cleared at tick 16**, player (104.0, 113.4), cell (6,7).
  Then (6,6) at t19 and r2c7's (6,5) at t32. 2/2 pages.
- L11: `{level:11, x:32, y:64}` (L10 `stairsup@48,16`). Press up from (2,4): **tick 16**, (40.0, 65.4), cell (2,4). Then r0c2's (2,2) at t32. 2/2.
- L38: `{level:38, x:144, y:288}` (L37 `teleporter@288,0`). The chest sits under `cover@144,112` (tset 0, a Solid: `Cover.as:20,33`),
  and `APChest.as:75`'s `!collide("Solid", x, y)` keeps it shut while that cover is up. The control first walks the room's chain:
  `buttonroom@144,128` (9,8) (tset 2 → `cover@208,224` fades), then `buttonroom@208,224` (13,14) (tset 1 → `pulser@80,224` shoves
  the fire block onto `button@80,192`, tset 0 → the chest's cover fades). Then it goes back up column 9: **cleared at tick 531**,
  (152.0, 129.0), cell (9,8), and walks on to (9,2). 2/2.

The chest grants a Seal in AP_1's placement (`Level 011/025/038 - Chest`). That item is only granted on the far-side controls.

Since L25 is GAME NO, **Phase 2 was not started** (the brief: "If L25 is GAME NO, stop after Phase 1 and report").

## 4. L101 and L60: GAME YES (recorded; no rule built)

### L101: `L101 flag 0: lightpole@144,64` from `level_101__r4c9`, holding [Ghost Spear]
- Boot `{level:101, x:144, y:80}`: L102 `stairsdown@160,96` (`to 101, playerx 144, playery 80`), r4c9's own arrival.
- Tape `yes`: idle 10, tap up (face north), idle 5, ONE `primary`. **Cleared at tick 18, player (152.0, 86.3), cell (9,5)** (r4c9).
  The player never left (9,5). 2/2 delivered pages and vanilla. Grants nothing (an event).
- Controls (2/2 pages each, flag stays set): `ctl-no-thrust` (the same tape without the press), `ctl-no-spear` (nothing held),
  `ctl-sword` (Sword only).
- Source: `Player.as:1103-1108`. A `LightPole` is toggled only by a hit of type `"Spear"`. That is the Spear's thrust (`:954-990`,
  a 5×32 rect, no Solid line test) or the **Ghost Sword's** slash, which is typed `"Spear"` (`:924`). `LightPole.hit` toggles
  (`LightPole.as:77-84`, 25-tick guard), so a second hit re-sets the flag. The tape presses once.
  - Other single arms from the near side, from the source: **the Ghost Sword only**. Played (`other-ghostsword`, held as
    sword + spear + ghostsword): tick 18, 2/2. Sword, Wand and Fire hit with other types, so they never toggle it.
    The Sword was played as a control. The maze model admits only the Spear.
- The crossing the event opens: in the AP rules it opens `level_101__r4c9 → level_102__r5c9` (the stairs at (9,6)), not a way into
  r4c2. `walkon` (the yes tape, then down 40) lands in L102 at (184,104) = `level_102__r5c9`. **Note: `walkon-unlit` (Spear, no thrust)
  and `walkon-unlit-empty` (nothing held) land there too, 2/2 each.** So that exit's `Has(L101 pole)` is STRICTER than the game.
  It is outside this table and was not changed. See §6.

### L60: `L60 flag 0: lock@128,80` from `level_60__r5c9`, holding [Ghost Spear]
- Boot `{level:60, x:144, y:80}`: L61 `teleporter@0,160` (`to 60, playerx 144, playery 80`), r5c9's own arrival (the pocket east
  of the lock).
- Tape `yes`: idle 140 (`jellyfish@56,64` runs at the player and parks at (122,80), on the shut lock's far face). Up 3 (y≈84, still
  on (9,5), clear of the pit at (9,4)). Tap left, then `primary` ×5 at 30-tick spacing: the thrust kills it through the lock.
  Tap down, then `primary` ×5: `jellyfish@120,112` has floated to (147,110) at the pocket's south edge, and the thrust kills it.
  Idle. **Cleared at tick 479, player (150.3, 84.6), cell (9,5)**, after the last body at t≈370 and the lock's fade. The player
  never left (9,5). 2/2 delivered and vanilla.
- Controls (2/2 each, flag set): `ctl-no-thrust`, `ctl-no-spear`, `ctl-sword` (`Player.as:917`: the slash is `collideLine("Solid")`-tested,
  so it does not cross the shut lock).
- Source: `RockLock`/`Lock` opens on `Game.totalEnemies() == 0` (`Lock.as:114`, `RockLock.as:55`). The Spear's thrust is a `collideRectInto` with
  no line test (`Player.as:954-990`). The Ghost Sword's slash skips the Solid test (`:917` `|| hasGhostSword`). A `WandShot` stops
  at Solid (`WandShot.as:69`, its `solids`).
  - Other single arms from the near side: **the Ghost Sword only** (as the earlier session rules-l60-l71-killlock found).
    Played: `other-ghostsword` **cleared at tick 328**, 2/2. The maze model admits only the Spear.
- Earlier evidence covers this start: `probe-seedling-killlock-arms.mjs` boots its ARMS loop "behind the lock" = tile (9,5) × 16 =
  `{x:144, y:80}`, the same point as the L61 door landing, with the Spear alone. That earlier result (spear and ghostsword open, the
  rest shut) agrees with this replay.
- Walk on into the far region: `walkon-swim` (the yes tape holding Spear + conch, then left 260) passes the opened lock tile (8,5)
  at t576. It crosses the water cells (7..2,5) (the AP rule's Swim is real: those cells are gated water) and stands on r5c0's (1,5)
  at **t769**, then leaves by its door into L59. 2/2.

## 5. Why the maze model fires the chests from the north (a finding, not changed)

The certifier's walk-in uses the maze payload's event entry. For these chests the entry is `{"name": "L25 flag 0: chest@96,96
cleared", "side": "level_25__r7c6"}`, with **no `probe`** (`frontend/presets/seedling_playthrough_maze/AP_1/AP_1_rules.json`).
`deriveTileLogic.eventAdjacentCell` (`frontend/modules/mazeRoom/tileSpike/deriveTileLogic.js:229-230`) then tries
`['N','E','S','W']` and fires the event from the first reached neighbour: the north cell. The probe is dropped in
`seedlingAtlasAnalysis.js:362`, which copies `probe` only from `entitySemantics(entity)`. The `chest` row of `seedlingSemantics.js:420` has
none. The rules read the one-sided chest from the playthrough overlay (`seedlingPlaythroughOverlay.js:791`
`{kind: 'directional', probe: 'S', pocketReentry: true}`), and the maze projection does not.

A general fix to SKETCH, for the planner: give the maze event the probe side the rules already use, either from the overlay row
or as `probe: 'S'` on the semantics row. It is derived from `APChest.as:75`, the line under the chest, and has no level literal.
That should remove the four chest rows from `OPEN_WALK_INS`. ⚠ The semantics-row route is not neutral: `probe` there also
feeds the rules (`seedlingPlaythroughOverlay.js:1894`: a bosslock's `probe` is read as `enter` gates). The overlay route touches
only the maze. It is not done here: it is maze-side, not a rule change, and the brief's Phase 2 did not start.

## 6. Outside the table (listed, not changed)

| Room | From | Exit / event | Rule today | Game | Witnessed |
|---|---|---|---|---|---|
| L101 | `level_101__r4c9` | → `level_102__r5c9` (stairs at (9,6)) | `Has(L101 flag 0: lightpole@144,64 cleared)` | walks it with the pole unlit, empty-handed: lands at L102 (184,104), r5c9, 2/2 | yes (`walkon-unlit-empty`, `walkon-unlit`) |

The game is LOOSER than the rule here. The brief's rule ("unwitnessed looser rows do not go into the landing commits") does not
reach it, since nothing was built. It is recorded for the planner.

## 7. Gates and what was not done

- Phase 2 not started: no producer, preset, atlas, partition, maze, ER, expected-file or derived-table change. So there was no census, no
  `probe-seedling-er-sweep`, no vitest, no CI run and no train-tier dispatch. The branch's only non-report commit is evidence under
  `CC/docs/cloud-reports/`.
- `OPEN_WALK_INS` and the certifier were not re-run: nothing they read changed.
- The L25-from-r3c2 lines hold the Spear only. The row also admits Sword, Shield or Wand, but the verdict does not depend on the
  holding, because the chest tests only the player's box (§3).
- The L38 N4-idle line stopped 1.05 px above the chest top, not on it. The other three L38 lines rested on it for 90 ticks each.
- The history repository was read with `git clone --depth 1` (read-only).
