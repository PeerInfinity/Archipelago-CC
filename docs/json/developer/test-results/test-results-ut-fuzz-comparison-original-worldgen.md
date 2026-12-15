# Universal Tracker Fuzz Test Comparison: Original vs Worldgen

**Generated:** 2026-12-15 08:18:13 UTC

**Source Data Last Updated:** 2026-06-28T16:55:03

This report compares fuzz test results between the Original Universal Tracker (FarisTheAncient) and the Worldgen Universal Tracker (regenerates world from rules.json).

[<- Back to Fuzz Summary](./test-results-fuzz-summary.md) | [Main Test Results](./test-results-summary.md)

[📖 Learn about fuzz tests](../tests/test-fuzz.md)

### Individual Test Results

- [Original UT Results](./test-results-ut-fuzz-original.md)
- [Worldgen UT Results](./test-results-ut-fuzz-worldgen.md)

## Summary

- **Total Games Tested:** 89
- **Passing Both:** 0 (0.0%)
- **Passing Original Only:** 46 (51.7%)
- **Passing Worldgen Only:** 1 (1.1%)
- **Passing Neither:** 42 (47.2%)
- **Passing Worldgen with no custom code:** 1 (1.1%)
- **Passing Worldgen Only with no custom code:** 1 (1.1%)

## Full Comparison

| Game Name | Original Result | Worldgen Result | Exporter | GameLogic | Rules Size |
|-----------|:---------------------:|:---------------------:|:--------:|:---------:|:----------:|
| A Hat in Time | ❌ 1/10 | N/A | 18.2KB | ✅ | 230.4KB |
| A Link to the Past | ❌ | N/A | 14.0KB | ✅ | 663.8KB |
| A Short Hike | ✅ | N/A | ✅ | ✅ | 74.4KB |
| APCalc | ❌ | N/A | ✅ | ✅ | 352.4KB |
| APQuest | ✅ | N/A | ✅ | ✅ | 11.1KB |
| Adventure | ⚠️ 9/10 | ✅ | ✅ | ✅ | 25.8KB |
| Aquaria | ✅ | N/A | 1.8KB | ✅ | 277.5KB |
| Baking Adventure | ✅ | N/A | ✅ | ✅ | 18.0KB |
| Blasphemous | ✅ | N/A | ✅ | ✅ | N/A |
| Bomb Rush Cyberfunk | ✅ | N/A | ✅ | ✅ | N/A |
| Bumper Stickers | ✅ | N/A | ✅ | ✅ | 50.5KB |
| Castlevania - Circle of the Moon | ✅ | N/A | 4.0KB | ✅ | 93.9KB |
| Castlevania 64 | ❌ 1/10 | N/A | ✅ | ✅ | 137.9KB |
| Celeste (Open World) | ❌ 4/10 | N/A | ✅ | ✅ | N/A |
| Celeste 64 | ✅ | N/A | 4.1KB | ✅ | 53.8KB |
| ChecksFinder | ✅ | N/A | ✅ | ✅ | 16.6KB |
| Choo-Choo Charles | ✅ | N/A | ✅ | ✅ | 281.4KB |
| Civilization VI | ✅ | N/A | ✅ | ✅ | 163.1KB |
| Coding Adventure | ✅ | N/A | ✅ | ✅ | 54.3KB |
| DLCQuest | ⚠️ 9/10 | N/A | 1.2KB | ✅ | 49.8KB |
| DOOM 1993 | ✅ | N/A | ✅ | ✅ | 282.1KB |
| DOOM II | ✅ | N/A | ✅ | ✅ | 327.8KB |
| Dark Souls III | ✅ | N/A | ✅ | ✅ | 1034.4KB |
| DepGraph | ⚠️ 9/10 | N/A | ✅ | ✅ | 410.6KB |
| EarthBound | ⚠️ 5/10 | N/A | ✅ | ✅ | 337.7KB |
| Factorio | ❌ | N/A | 8.8KB | ✅ | 290.8KB |
| Faxanadu | ❌ 2/10 | N/A | ✅ | ✅ | 68.2KB |
| Final Fantasy | ✅ | N/A | ✅ | ✅ | 50.3KB |
| Final Fantasy Mystic Quest | ✅ | N/A | 14.0KB | ✅ | 549.4KB |
| Heretic | ✅ | N/A | ✅ | ✅ | 367.8KB |
| Hollow Knight | ❌ | N/A | ✅ | ✅ | N/A |
| Hylics 2 | ✅ | N/A | ✅ | ✅ | 100.4KB |
| Inscryption | ✅ | N/A | 8.0KB | ✅ | 84.6KB |
| Jak and Daxter: The Precursor Legacy | ❌ 3/10 | N/A | ✅ | ✅ | N/A |
| Journey to Ascension | ✅ | N/A | ✅ | ✅ | 48.4KB |
| Kingdom Hearts | ❌ 4/10 | N/A | ✅ | ✅ | 748.9KB |
| Kingdom Hearts 2 | ✅ | N/A | 20.4KB | ✅ | 1630.7KB |
| Kirby's Dream Land 3 | ❌ | N/A | 10.1KB | ✅ | 528.8KB |
| Landstalker - The Treasures of King Nole | ❌ 1/10 | N/A | 3.6KB | ✅ | 209.2KB |
| Lingo | ✅ | N/A | ✅ | ✅ | N/A |
| Links Awakening DX | ❌ 1/10 | N/A | 7.3KB | ✅ | 705.1KB |
| Lufia II Ancient Cave | ✅ | N/A | ✅ | ✅ | 122.8KB |
| Mario & Luigi Superstar Saga | ✅ | N/A | ✅ | ✅ | 395.5KB |
| Mega Man 2 | ⚠️ 9/10 | N/A | ✅ | ✅ | 51.8KB |
| Mega Man 3 | ❌ | N/A | ✅ | ✅ | 71.7KB |
| MegaMan Battle Network 3 | ✅ | N/A | ✅ | ✅ | 204.7KB |
| Meritous | ✅ | N/A | ✅ | ✅ | 57.0KB |
| Metamath | ✅ | N/A | ✅ | ✅ | 56.1KB |
| Muse Dash | ❌ | N/A | ✅ | ✅ | 229.8KB |
| Noita | ✅ | N/A | ✅ | ✅ | 73.9KB |
| Ocarina of Time | ❌ | N/A | ✅ | ✅ | N/A |
| Old School Runescape | ✅ | N/A | 1.0KB | ✅ | 305.2KB |
| Overcooked! 2 | ❌ | N/A | 28.5KB | ✅ | 488.6KB |
| Paint | ✅ | N/A | 2.7KB | ✅ | 123.5KB |
| Pokemon Emerald | ⚠️ 5/7 | N/A | ✅ | ✅ | N/A |
| Pokemon Red and Blue | ❌ | N/A | ✅ | ✅ | N/A |
| Raft | ✅ | N/A | 6.5KB | ✅ | 195.1KB |
| Risk of Rain 2 | ✅ | N/A | ✅ | ✅ | 131.4KB |
| SMZ3 | ❌ | N/A | ✅ | ✅ | N/A |
| Satisfactory | ❌ | N/A | 41.8KB | ✅ | 1624.0KB |
| Saving Princess | ❌ 3/10 | N/A | ✅ | ✅ | 33.7KB |
| Secret of Evermore | ✅ | N/A | ✅ | ✅ | N/A |
| Seedling | ✅ | N/A | 1.7KB | ✅ | 157.0KB |
| Shivers | ❌ | N/A | ✅ | ✅ | 150.1KB |
| Sonic Adventure 2 Battle | ❌ 1/10 | N/A | ✅ | ✅ | 262.4KB |
| Starcraft 2 | ✅ | N/A | ✅ | ✅ | N/A |
| Stardew Valley | ❌ 1/10 | N/A | ✅ | ✅ | N/A |
| Subnautica | ❌ 1/10 | N/A | 2.2KB | ✅ | 205.5KB |
| Super Mario 64 | ❌ | N/A | ✅ | ✅ | 101.3KB |
| Super Mario Land 2 | ⚠️ 9/10 | N/A | 96.3KB | ✅ | 920.0KB |
| Super Mario World | ⚠️ 7/10 | N/A | ✅ | ✅ | 177.9KB |
| Super Metroid | ❌ | N/A | ✅ | ✅ | N/A |
| TOEM original | ✅ | N/A | 0.6KB | ✅ | 99.6KB |
| TOEM rule builder | ✅ | N/A | 0.5KB | ✅ | 99.7KB |
| TUNIC | ✅ | N/A | 3.1KB | ✅ | 649.4KB |
| Terraria | ✅ | N/A | 16.9KB | ✅ | 279.4KB |
| The Legend of Zelda | ✅ | N/A | ✅ | ✅ | 558.4KB |
| The Messenger | ❌ 1/10 | N/A | 15.2KB | ✅ | 211.0KB |
| The Wind Waker | ❌ | N/A | 7.0KB | ✅ | 250.3KB |
| The Witness | ✅ | N/A | 26.9KB | ✅ | 415.3KB |
| Timespinner | ❌ | N/A | 2.2KB | ✅ | 263.1KB |
| Undertale | ✅ | N/A | ✅ | ✅ | 56.3KB |
| VVVVVV | ⚠️ 8/10 | N/A | 3.8KB | ✅ | 22.7KB |
| Wargroove | ✅ | N/A | ✅ | ✅ | 44.3KB |
| Yacht Dice | ❌ | N/A | ✅ | ✅ | N/A |
| Yoshi's Island | ❌ 2/10 | N/A | 9.2KB | ✅ | 295.8KB |
| Yu-Gi-Oh! 2006 | ⚠️ 5/10 | N/A | ✅ | ✅ | N/A |
| Zillion | ❌ | N/A | ✅ | ✅ | N/A |
| shapez | ✅ | N/A | ✅ | ✅ | 153.8KB |

## Games Passing Original Only (46)

These games pass in the Original UT but fail in the Worldgen UT.

| Game Name | Exporter | GameLogic | Rules Size |
|-----------|:--------:|:---------:|:----------:|
| A Short Hike | ✅ | ✅ | 74.4KB |
| APQuest | ✅ | ✅ | 11.1KB |
| Aquaria | 1.8KB | ✅ | 277.5KB |
| Baking Adventure | ✅ | ✅ | 18.0KB |
| Blasphemous | ✅ | ✅ | N/A |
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
| Kingdom Hearts 2 | 20.4KB | ✅ | 1630.7KB |
| Lingo | ✅ | ✅ | N/A |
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
| Secret of Evermore | ✅ | ✅ | N/A |
| Seedling | 1.7KB | ✅ | 157.0KB |
| Starcraft 2 | ✅ | ✅ | N/A |
| TOEM original | 0.6KB | ✅ | 99.6KB |
| TOEM rule builder | 0.5KB | ✅ | 99.7KB |
| TUNIC | 3.1KB | ✅ | 649.4KB |
| Terraria | 16.9KB | ✅ | 279.4KB |
| The Legend of Zelda | ✅ | ✅ | 558.4KB |
| The Witness | 26.9KB | ✅ | 415.3KB |
| Undertale | ✅ | ✅ | 56.3KB |
| Wargroove | ✅ | ✅ | 44.3KB |
| shapez | ✅ | ✅ | 153.8KB |

## Games Passing Worldgen Only (1)

These games pass in the Worldgen UT but fail in the Original UT.

| Game Name | Exporter | GameLogic | Rules Size |
|-----------|:--------:|:---------:|:----------:|
| Adventure | ✅ | ✅ | 25.8KB |

## Games Passing Neither (42)

These games fail in both Universal Tracker versions.

| Game Name | Exporter | GameLogic | Rules Size |
|-----------|:--------:|:---------:|:----------:|
| A Hat in Time | 18.2KB | ✅ | 230.4KB |
| A Link to the Past | 14.0KB | ✅ | 663.8KB |
| APCalc | ✅ | ✅ | 352.4KB |
| Castlevania 64 | ✅ | ✅ | 137.9KB |
| Celeste (Open World) | ✅ | ✅ | N/A |
| DLCQuest | 1.2KB | ✅ | 49.8KB |
| DepGraph | ✅ | ✅ | 410.6KB |
| EarthBound | ✅ | ✅ | 337.7KB |
| Factorio | 8.8KB | ✅ | 290.8KB |
| Faxanadu | ✅ | ✅ | 68.2KB |
| Hollow Knight | ✅ | ✅ | N/A |
| Jak and Daxter: The Precursor Legacy | ✅ | ✅ | N/A |
| Kingdom Hearts | ✅ | ✅ | 748.9KB |
| Kirby's Dream Land 3 | 10.1KB | ✅ | 528.8KB |
| Landstalker - The Treasures of King Nole | 3.6KB | ✅ | 209.2KB |
| Links Awakening DX | 7.3KB | ✅ | 705.1KB |
| Mega Man 2 | ✅ | ✅ | 51.8KB |
| Mega Man 3 | ✅ | ✅ | 71.7KB |
| Muse Dash | ✅ | ✅ | 229.8KB |
| Ocarina of Time | ✅ | ✅ | N/A |
| Overcooked! 2 | 28.5KB | ✅ | 488.6KB |
| Pokemon Emerald | ✅ | ✅ | N/A |
| Pokemon Red and Blue | ✅ | ✅ | N/A |
| SMZ3 | ✅ | ✅ | N/A |
| Satisfactory | 41.8KB | ✅ | 1624.0KB |
| Saving Princess | ✅ | ✅ | 33.7KB |
| Shivers | ✅ | ✅ | 150.1KB |
| Sonic Adventure 2 Battle | ✅ | ✅ | 262.4KB |
| Stardew Valley | ✅ | ✅ | N/A |
| Subnautica | 2.2KB | ✅ | 205.5KB |
| Super Mario 64 | ✅ | ✅ | 101.3KB |
| Super Mario Land 2 | 96.3KB | ✅ | 920.0KB |
| Super Mario World | ✅ | ✅ | 177.9KB |
| Super Metroid | ✅ | ✅ | N/A |
| The Messenger | 15.2KB | ✅ | 211.0KB |
| The Wind Waker | 7.0KB | ✅ | 250.3KB |
| Timespinner | 2.2KB | ✅ | 263.1KB |
| VVVVVV | 3.8KB | ✅ | 22.7KB |
| Yacht Dice | ✅ | ✅ | N/A |
| Yoshi's Island | 9.2KB | ✅ | 295.8KB |
| Yu-Gi-Oh! 2006 | ✅ | ✅ | N/A |
| Zillion | ✅ | ✅ | N/A |

## Notes

- **Original Result:** ✅ if all runs passed, ❌ if none passed, or passes/total as a fraction (success/failure only, excludes timeouts and ignored)
- **Worldgen Result:** ✅ if all runs passed, ❌ if none passed, or passes/total as a fraction (success/failure only, excludes timeouts and ignored)
- **Exporter:** ✅ Uses generic exporter, or shows file size of custom Python exporter script
- **GameLogic:** ✅ Uses generic logic, or shows total size of custom JavaScript game logic files
- **Rules Size:** File size of rules.json for seed 1 (N/A if not generated)
- A game is considered "passing" if it has a 100% success rate (0 failures, 0 timeouts)
