# Universal Tracker Fuzz Test Comparison: Original vs Worldgen

**Generated:** 2026-12-15 05:08:14 UTC

**Source Data Last Updated:** 2026-06-28T16:55:03

This report compares fuzz test results between the Original Universal Tracker (FarisTheAncient) and the Worldgen Universal Tracker (regenerates world from rules.json).

[<- Back to Fuzz Summary](./test-results-fuzz-summary.md) | [Main Test Results](./test-results-summary.md)

[📖 Learn about fuzz tests](../tests/test-fuzz.md)

### Individual Test Results

- [Original UT Results](./test-results-ut-fuzz-original.md)
- [Worldgen UT Results](./test-results-ut-fuzz-worldgen.md)

## Summary

- **Total Games Tested:** 94
- **Passing Both:** 41 (43.6%)
- **Passing Original Only:** 5 (5.3%)
- **Passing Worldgen Only:** 33 (35.1%)
- **Passing Neither:** 15 (16.0%)
- **Passing Worldgen with no custom code:** 46 (48.9%)
- **Passing Worldgen Only with no custom code:** 18 (19.1%)

## Full Comparison

| Game Name | Original Result | Worldgen Result | Exporter | GameLogic | Rules Size |
|-----------|:---------------------:|:---------------------:|:--------:|:---------:|:----------:|
| A Hat in Time | ❌ 1/10 | ⚠️ 6/10 | 18.2KB | ✅ | 230.4KB |
| A Link to the Past | ❌ | ✅ | 14.0KB | ✅ | 663.8KB |
| A Short Hike | ✅ | ✅ | ✅ | ✅ | 74.4KB |
| APCalc | ❌ | ✅ | ✅ | ✅ | 352.4KB |
| APQuest | ✅ | ✅ | ✅ | ✅ | 11.1KB |
| APQuest ServerData | N/A | ✅ | ✅ | ✅ | 11.1KB |
| Adventure | ⚠️ 9/10 | ✅ | ✅ | ✅ | 25.8KB |
| Aquaria | ✅ | ✅ | 1.8KB | ✅ | 277.5KB |
| Baking Adventure | ✅ | ✅ | ✅ | ✅ | 18.0KB |
| Blasphemous | ✅ | ❌ | ✅ | ✅ | N/A |
| Bomb Rush Cyberfunk | ✅ | ✅ | ✅ | ✅ | N/A |
| Bumper Stickers | ✅ | ✅ | ✅ | ✅ | 50.5KB |
| Castlevania - Circle of the Moon | ✅ | ✅ | 4.0KB | ✅ | 93.9KB |
| Castlevania 64 | ❌ 1/10 | ✅ | ✅ | ✅ | 137.9KB |
| Celeste (Open World) | ❌ 4/10 | ❌ | ✅ | ✅ | N/A |
| Celeste 64 | ✅ | ✅ | 4.1KB | ✅ | 53.8KB |
| ChecksFinder | ✅ | ✅ | ✅ | ✅ | 16.6KB |
| Choo-Choo Charles | ✅ | ✅ | ✅ | ✅ | 281.4KB |
| Civilization VI | ✅ | ✅ | ✅ | ✅ | 163.1KB |
| Coding Adventure | ✅ | ✅ | ✅ | ✅ | 54.3KB |
| DLCQuest | ⚠️ 9/10 | ✅ | 1.2KB | ✅ | 49.8KB |
| DOOM 1993 | ✅ | ✅ | ✅ | ✅ | 282.1KB |
| DOOM II | ✅ | ✅ | ✅ | ✅ | 327.8KB |
| Dark Souls III | ✅ | ✅ | ✅ | ✅ | 1034.4KB |
| DepGraph | ⚠️ 9/10 | ✅ | ✅ | ✅ | 410.6KB |
| EarthBound | ⚠️ 5/10 | ✅ | ✅ | ✅ | 337.7KB |
| Factorio | ❌ | ✅ | 8.8KB | ✅ | 290.8KB |
| Faxanadu | ❌ 2/10 | ✅ | ✅ | ✅ | 68.2KB |
| Final Fantasy | ✅ | ✅ | ✅ | ✅ | 50.3KB |
| Final Fantasy Mystic Quest | ✅ | ✅ | 14.0KB | ✅ | 549.4KB |
| Heretic | ✅ | ✅ | ✅ | ✅ | 367.8KB |
| Hero Core | N/A | ✅ | 4.2KB | ✅ | 111.9KB |
| Hollow Knight | ❌ | ❌ | ✅ | ✅ | N/A |
| Hylics 2 | ✅ | ✅ | ✅ | ✅ | 100.4KB |
| Inscryption | ✅ | ✅ | 8.0KB | ✅ | 84.6KB |
| Jak and Daxter: The Precursor Legacy | ❌ 3/10 | ⚠️ 8/10 | ✅ | ✅ | N/A |
| Journey to Ascension | ✅ | ✅ | ✅ | ✅ | 48.4KB |
| Kingdom Hearts | ❌ 4/10 | ❌ 2/10 | ✅ | ✅ | 748.9KB |
| Kingdom Hearts 2 | ✅ | ❌ | 20.4KB | ✅ | 1630.7KB |
| Kirby's Dream Land 3 | ❌ | ✅ | 10.1KB | ✅ | 528.8KB |
| Landstalker - The Treasures of King Nole | ❌ 1/10 | ✅ | 3.6KB | ✅ | 209.2KB |
| Lingo | ✅ | ❌ 1/3 | ✅ | ✅ | N/A |
| Links Awakening DX | ❌ 1/10 | ⚠️ 7/10 | 7.3KB | ✅ | 705.1KB |
| Lufia II Ancient Cave | ✅ | ✅ | ✅ | ✅ | 122.8KB |
| Mario & Luigi Superstar Saga | ✅ | ✅ | ✅ | ✅ | 395.5KB |
| Mega Man 2 | ⚠️ 9/10 | ✅ | ✅ | ✅ | 51.8KB |
| Mega Man 3 | ❌ | ✅ | ✅ | ✅ | 71.7KB |
| MegaMan Battle Network 3 | ✅ | ✅ | ✅ | ✅ | 204.7KB |
| Meritous | ✅ | ✅ | ✅ | ✅ | 57.0KB |
| Metamath | ✅ | ✅ | ✅ | ✅ | 56.1KB |
| Muse Dash | ❌ | ✅ | ✅ | ✅ | 229.8KB |
| Mystery - The Fire at the Custom House | N/A | ✅ | ✅ | ✅ | 27.8KB |
| Noita | ✅ | ✅ | ✅ | ✅ | 73.9KB |
| Ocarina of Time | ❌ | ❌ | ✅ | ✅ | N/A |
| Old School Runescape | ✅ | ✅ | 1.0KB | ✅ | 305.2KB |
| Overcooked! 2 | ❌ | ✅ | 28.5KB | ✅ | 488.6KB |
| Paint | ✅ | ✅ | 2.7KB | ✅ | 123.5KB |
| Pokemon Emerald | ⚠️ 5/7 | ✅ | ✅ | ✅ | N/A |
| Pokemon Red and Blue | ❌ | ❌ | ✅ | ✅ | N/A |
| Raft | ✅ | ✅ | 6.5KB | ✅ | 195.1KB |
| Risk of Rain 2 | ✅ | ✅ | ✅ | ✅ | 131.4KB |
| Rule Builder Test | N/A | ❌ | ✅ | ✅ | 24.3KB |
| SMZ3 | ❌ | N/A | ✅ | ✅ | N/A |
| Satisfactory | ❌ | ✅ | 41.8KB | ✅ | 1624.0KB |
| Saving Princess | ❌ 3/10 | ✅ | ✅ | ✅ | 33.7KB |
| Secret of Evermore | ✅ | ❌ | ✅ | ✅ | N/A |
| Seedling | ✅ | ✅ | 1.7KB | ✅ | 157.0KB |
| Seedling Playthrough | N/A | ✅ | ✅ | ✅ | 1167.9KB |
| Shivers | ❌ | ✅ | ✅ | ✅ | 150.1KB |
| Sonic Adventure 2 Battle | ❌ 1/10 | ✅ | ✅ | ✅ | 262.4KB |
| Starcraft 2 | ✅ | ✅ | ✅ | ✅ | N/A |
| Stardew Valley | ❌ 1/10 | ❌ | ✅ | ✅ | N/A |
| Subnautica | ❌ 1/10 | ✅ | 2.2KB | ✅ | 205.5KB |
| Super Mario 64 | ❌ | ✅ | ✅ | ✅ | 101.3KB |
| Super Mario Land 2 | ⚠️ 9/10 | ✅ | 96.3KB | ✅ | 920.0KB |
| Super Mario World | ⚠️ 7/10 | ✅ | ✅ | ✅ | 177.9KB |
| Super Metroid | ❌ | ❌ | ✅ | ✅ | N/A |
| TOEM original | ✅ | ✅ | 0.6KB | ✅ | 99.6KB |
| TOEM rule builder | ✅ | ✅ | 0.5KB | ✅ | 99.7KB |
| TUNIC | ✅ | ⚠️ 6/10 | 3.1KB | ✅ | 649.4KB |
| Terraria | ✅ | ✅ | 16.9KB | ✅ | 279.4KB |
| The Legend of Zelda | ✅ | ✅ | ✅ | ✅ | 558.4KB |
| The Messenger | ❌ 1/10 | ✅ | 15.2KB | ✅ | 211.0KB |
| The Wind Waker | ❌ | ✅ | 7.0KB | ✅ | 250.3KB |
| The Witness | ✅ | ✅ | 26.9KB | ✅ | 415.3KB |
| Timespinner | ❌ | ✅ | 2.2KB | ✅ | 263.1KB |
| Undertale | ✅ | ✅ | ✅ | ✅ | 56.3KB |
| VVVVVV | ⚠️ 8/10 | ✅ | 3.8KB | ✅ | 22.7KB |
| Wargroove | ✅ | ✅ | ✅ | ✅ | 44.3KB |
| Yacht Dice | ❌ | ❌ | ✅ | ✅ | N/A |
| Yoshi's Island | ❌ 2/10 | ✅ | 9.2KB | ✅ | 295.8KB |
| Yu-Gi-Oh! 2006 | ⚠️ 5/10 | ❌ | ✅ | ✅ | N/A |
| Zillion | ❌ | ❌ | ✅ | ✅ | N/A |
| shapez | ✅ | ✅ | ✅ | ✅ | 153.8KB |

## Games Passing Both (41)

These games have 100% success rate in both Universal Tracker versions.

| Game Name | Exporter | GameLogic | Rules Size |
|-----------|:--------:|:---------:|:----------:|
| A Short Hike | ✅ | ✅ | 74.4KB |
| APQuest | ✅ | ✅ | 11.1KB |
| Aquaria | 1.8KB | ✅ | 277.5KB |
| Baking Adventure | ✅ | ✅ | 18.0KB |
| Bomb Rush Cyberfunk | ✅ | ✅ | N/A |
| Bumper Stickers | ✅ | ✅ | 50.5KB |
| Castlevania - Circle of the Moon | 4.0KB | ✅ | 93.9KB |
| Celeste 64 | 4.1KB | ✅ | 53.8KB |
| ChecksFinder | ✅ | ✅ | 16.6KB |
| Choo-Choo Charles | ✅ | ✅ | 281.4KB |
| Civilization VI | ✅ | ✅ | 163.1KB |
| Coding Adventure | ✅ | ✅ | 54.3KB |
| DOOM 1993 | ✅ | ✅ | 282.1KB |
| DOOM II | ✅ | ✅ | 327.8KB |
| Dark Souls III | ✅ | ✅ | 1034.4KB |
| Final Fantasy | ✅ | ✅ | 50.3KB |
| Final Fantasy Mystic Quest | 14.0KB | ✅ | 549.4KB |
| Heretic | ✅ | ✅ | 367.8KB |
| Hylics 2 | ✅ | ✅ | 100.4KB |
| Inscryption | 8.0KB | ✅ | 84.6KB |
| Journey to Ascension | ✅ | ✅ | 48.4KB |
| Lufia II Ancient Cave | ✅ | ✅ | 122.8KB |
| Mario & Luigi Superstar Saga | ✅ | ✅ | 395.5KB |
| MegaMan Battle Network 3 | ✅ | ✅ | 204.7KB |
| Meritous | ✅ | ✅ | 57.0KB |
| Metamath | ✅ | ✅ | 56.1KB |
| Noita | ✅ | ✅ | 73.9KB |
| Old School Runescape | 1.0KB | ✅ | 305.2KB |
| Paint | 2.7KB | ✅ | 123.5KB |
| Raft | 6.5KB | ✅ | 195.1KB |
| Risk of Rain 2 | ✅ | ✅ | 131.4KB |
| Seedling | 1.7KB | ✅ | 157.0KB |
| Starcraft 2 | ✅ | ✅ | N/A |
| TOEM original | 0.6KB | ✅ | 99.6KB |
| TOEM rule builder | 0.5KB | ✅ | 99.7KB |
| Terraria | 16.9KB | ✅ | 279.4KB |
| The Legend of Zelda | ✅ | ✅ | 558.4KB |
| The Witness | 26.9KB | ✅ | 415.3KB |
| Undertale | ✅ | ✅ | 56.3KB |
| Wargroove | ✅ | ✅ | 44.3KB |
| shapez | ✅ | ✅ | 153.8KB |

## Games Passing Original Only (5)

These games pass in the Original UT but fail in the Worldgen UT.

| Game Name | Exporter | GameLogic | Rules Size |
|-----------|:--------:|:---------:|:----------:|
| Blasphemous | ✅ | ✅ | N/A |
| Kingdom Hearts 2 | 20.4KB | ✅ | 1630.7KB |
| Lingo | ✅ | ✅ | N/A |
| Secret of Evermore | ✅ | ✅ | N/A |
| TUNIC | 3.1KB | ✅ | 649.4KB |

## Games Passing Worldgen Only (33)

These games pass in the Worldgen UT but fail in the Original UT.

| Game Name | Exporter | GameLogic | Rules Size |
|-----------|:--------:|:---------:|:----------:|
| A Link to the Past | 14.0KB | ✅ | 663.8KB |
| APCalc | ✅ | ✅ | 352.4KB |
| APQuest ServerData | ✅ | ✅ | 11.1KB |
| Adventure | ✅ | ✅ | 25.8KB |
| Castlevania 64 | ✅ | ✅ | 137.9KB |
| DLCQuest | 1.2KB | ✅ | 49.8KB |
| DepGraph | ✅ | ✅ | 410.6KB |
| EarthBound | ✅ | ✅ | 337.7KB |
| Factorio | 8.8KB | ✅ | 290.8KB |
| Faxanadu | ✅ | ✅ | 68.2KB |
| Hero Core | 4.2KB | ✅ | 111.9KB |
| Kirby's Dream Land 3 | 10.1KB | ✅ | 528.8KB |
| Landstalker - The Treasures of King Nole | 3.6KB | ✅ | 209.2KB |
| Mega Man 2 | ✅ | ✅ | 51.8KB |
| Mega Man 3 | ✅ | ✅ | 71.7KB |
| Muse Dash | ✅ | ✅ | 229.8KB |
| Mystery - The Fire at the Custom House | ✅ | ✅ | 27.8KB |
| Overcooked! 2 | 28.5KB | ✅ | 488.6KB |
| Pokemon Emerald | ✅ | ✅ | N/A |
| Satisfactory | 41.8KB | ✅ | 1624.0KB |
| Saving Princess | ✅ | ✅ | 33.7KB |
| Seedling Playthrough | ✅ | ✅ | 1167.9KB |
| Shivers | ✅ | ✅ | 150.1KB |
| Sonic Adventure 2 Battle | ✅ | ✅ | 262.4KB |
| Subnautica | 2.2KB | ✅ | 205.5KB |
| Super Mario 64 | ✅ | ✅ | 101.3KB |
| Super Mario Land 2 | 96.3KB | ✅ | 920.0KB |
| Super Mario World | ✅ | ✅ | 177.9KB |
| The Messenger | 15.2KB | ✅ | 211.0KB |
| The Wind Waker | 7.0KB | ✅ | 250.3KB |
| Timespinner | 2.2KB | ✅ | 263.1KB |
| VVVVVV | 3.8KB | ✅ | 22.7KB |
| Yoshi's Island | 9.2KB | ✅ | 295.8KB |

## Games Passing Neither (15)

These games fail in both Universal Tracker versions.

| Game Name | Exporter | GameLogic | Rules Size |
|-----------|:--------:|:---------:|:----------:|
| A Hat in Time | 18.2KB | ✅ | 230.4KB |
| Celeste (Open World) | ✅ | ✅ | N/A |
| Hollow Knight | ✅ | ✅ | N/A |
| Jak and Daxter: The Precursor Legacy | ✅ | ✅ | N/A |
| Kingdom Hearts | ✅ | ✅ | 748.9KB |
| Links Awakening DX | 7.3KB | ✅ | 705.1KB |
| Ocarina of Time | ✅ | ✅ | N/A |
| Pokemon Red and Blue | ✅ | ✅ | N/A |
| Rule Builder Test | ✅ | ✅ | 24.3KB |
| SMZ3 | ✅ | ✅ | N/A |
| Stardew Valley | ✅ | ✅ | N/A |
| Super Metroid | ✅ | ✅ | N/A |
| Yacht Dice | ✅ | ✅ | N/A |
| Yu-Gi-Oh! 2006 | ✅ | ✅ | N/A |
| Zillion | ✅ | ✅ | N/A |

## Notes

- **Original Result:** ✅ if all runs passed, ❌ if none passed, or passes/total as a fraction (success/failure only, excludes timeouts and ignored)
- **Worldgen Result:** ✅ if all runs passed, ❌ if none passed, or passes/total as a fraction (success/failure only, excludes timeouts and ignored)
- **Exporter:** ✅ Uses generic exporter, or shows file size of custom Python exporter script
- **GameLogic:** ✅ Uses generic logic, or shows total size of custom JavaScript game logic files
- **Rules Size:** File size of rules.json for seed 1 (N/A if not generated)
- A game is considered "passing" if it has a 100% success rate (0 failures, 0 timeouts)
