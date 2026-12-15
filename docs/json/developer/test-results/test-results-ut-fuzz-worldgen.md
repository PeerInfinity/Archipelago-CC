# Universal Tracker Fuzz Test Results

[<- Back to Fuzz Summary](./test-results-fuzz-summary.md) | [Main Test Results](./test-results-summary.md)

[View Comparison (Original vs Orig Seeded)](./test-results-ut-fuzz-comparison-original-original_seeded.md) | [View Comparison (Original vs Worldgen)](./test-results-ut-fuzz-comparison-original-worldgen.md) | [View Comparison (Original vs Hybrid)](./test-results-ut-fuzz-comparison-original-hybrid.md) | [View Comparison (Original vs Pickle)](./test-results-ut-fuzz-comparison-original-pickle.md) | [View Comparison (Worldgen vs Hybrid)](./test-results-ut-fuzz-comparison-worldgen-hybrid.md) | [View Comparison (Worldgen vs Pickle)](./test-results-ut-fuzz-comparison-worldgen-pickle.md)

[📖 Learn about fuzz tests](../tests/test-fuzz.md)

**Generated:** 2026-12-15 02:46:02 UTC

**Source Data Created:** 2026-12-15T02:46:02.723171+00:00

**Source Data Last Updated:** 2026-12-15T02:46:02.723184+00:00

**Universal Tracker Version:** Worldgen (regenerates world from rules.json)

**Seed Mode:** Fixed (seed=1)

**Runs Per Game:** 10

**Parallel Jobs:** 4

**Timeout Per Generation:** 60s

## Summary

- **Total Games:** 93
- **Games with 100% Pass Rate:** 74 (79.6%)
- **Games with Failures:** 19 (20.4%)
- **Total Fuzz Runs:** 930
- **Successful Runs:** 732 (78.7%)
- **Failed Runs:** 128
- **Timed Out Runs:** 2
- **Ignored Runs:** 68

### Expected vs Unexpected Results (based on tracking-mode-config.json)

- **Expected Passes:** 67 (passes worldgen mode per config)
- **Unexpected Passes:** 7 (expected to fail but passed)
- **Expected Failures:** 17 (doesn't pass worldgen mode per config)
- **Unexpected Failures (logic):** 2 (expected to pass but had logic mismatch)
- **Unexpected Failures (timeout only):** 0 (expected to pass but timed out)

### Explain Support Summary

- **Games with Explain Stats:** 86
- **Games with 100% Explain Coverage:** 74
- **Games with No Explain Support:** 0
- **Locations with Explain Support:** 9,359
- **Locations without Explain Support:** 671
- **Locations with Default Rule:** 24,503
- **Overall Explain Coverage:** 93.3%

### Generic Exporter/Logic Statistics

Of the 74 games with 100% pass rate:

- **Passing with Generic Exporter:** 46/74 (62.2%)
- **Passing with Generic Logic:** 74/74 (100.0%)
- **Passing with Both Generic:** 46/74 (62.2%)

**Combined Custom Code Size:**

- **Total Exporter Code:** 385.5KB
- **Total Game Logic Code:** 0.0KB
- **Combined Total:** 385.5KB

## Test Results

| Game Name | Result | Total | Success | Failure | Timeout | Ignored | Success Rate | Exporter | GameLogic | Rules Size |
|-----------|:------:|:-----:|:-------:|:-------:|:-------:|:-------:|:------------:|:--------:|:---------:|:----------:|
| A Hat in Time | ❌ | 10 | 6 | 4 | 0 | 0 | ⚠️ 60.0% | 18.2KB | ✅ | 230.4KB |
| A Link to the Past | ✅ | 10 | 9 | 0 | 0 | 1 | 90.0% | 14.0KB | ✅ | 663.8KB |
| A Short Hike | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 74.4KB |
| *APCalc* | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 352.4KB |
| APQuest | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 11.1KB |
| APQuest ServerData | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 11.1KB |
| Adventure | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 25.8KB |
| Aquaria | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | 1.8KB | ✅ | 277.5KB |
| Baking Adventure | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 18.0KB |
| Blasphemous | ❌ | 10 | 0 | 4 | 0 | 6 | ❌ 0.0% | ✅ | ✅ | N/A |
| *Bomb Rush Cyberfunk* | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | N/A |
| Bumper Stickers | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 50.5KB |
| Castlevania - Circle of the Moon | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | 4.0KB | ✅ | 93.9KB |
| Castlevania 64 | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 137.9KB |
| *Celeste (Open World)* | ❌ | 10 | 0 | 10 | 0 | 0 | ❌ 0.0% | ✅ | ✅ | N/A |
| Celeste 64 | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | 4.1KB | ✅ | 53.8KB |
| ChecksFinder | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 16.6KB |
| Choo-Choo Charles | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 281.4KB |
| Civilization VI | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 163.1KB |
| Coding Adventure | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 54.3KB |
| DLCQuest | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | 1.2KB | ✅ | 49.8KB |
| *DOOM 1993* | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 282.1KB |
| *DOOM II* | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 327.8KB |
| Dark Souls III | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 1034.4KB |
| DepGraph | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 410.6KB |
| EarthBound | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 337.7KB |
| Factorio | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | 8.8KB | ✅ | 290.8KB |
| Faxanadu | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 68.2KB |
| Final Fantasy | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 50.3KB |
| Final Fantasy Mystic Quest | ✅ | 10 | 9 | 0 | 0 | 1 | 90.0% | 14.0KB | ✅ | 549.4KB |
| *Heretic* | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 367.8KB |
| Hero Core | ✅ | 10 | 9 | 0 | 0 | 1 | 90.0% | 4.2KB | ✅ | 111.9KB |
| Hollow Knight | ❌ | 10 | 0 | 10 | 0 | 0 | ❌ 0.0% | ✅ | ✅ | N/A |
| Hylics 2 | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 100.4KB |
| Inscryption | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | 8.0KB | ✅ | 84.6KB |
| *Jak and Daxter: The Precursor Legacy* | ❌ | 10 | 8 | 2 | 0 | 0 | ⚠️ 80.0% | ✅ | ✅ | N/A |
| *Journey to Ascension* | ✅ | 10 | 0 | 0 | 0 | 10 | ❌ 0.0% | ✅ | ✅ | 48.4KB |
| *Kingdom Hearts* | ❌ | 10 | 2 | 8 | 0 | 0 | ❌ 20.0% | ✅ | ✅ | 748.9KB |
| *Kingdom Hearts 2* | ❌ | 10 | 0 | 7 | 0 | 3 | ❌ 0.0% | 20.4KB | ✅ | 1630.7KB |
| *Kirby's Dream Land 3* | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | 10.1KB | ✅ | 528.8KB |
| Landstalker - The Treasures of King Nole | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | 3.6KB | ✅ | 209.2KB |
| *Lingo* | ❌ | 10 | 1 | 2 | 0 | 7 | ❌ 10.0% | ✅ | ✅ | N/A |
| *Links Awakening DX* | ❌ | 10 | 7 | 3 | 0 | 0 | ⚠️ 70.0% | 7.3KB | ✅ | 705.1KB |
| Lufia II Ancient Cave | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 122.8KB |
| Mario & Luigi Superstar Saga | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 395.5KB |
| Mega Man 2 | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 51.8KB |
| *Mega Man 3* | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 71.7KB |
| MegaMan Battle Network 3 | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 204.7KB |
| Meritous | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 57.0KB |
| Metamath | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 56.1KB |
| *Muse Dash* | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 229.8KB |
| Mystery - The Fire at the Custom House | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 27.8KB |
| Noita | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 73.9KB |
| Ocarina of Time | ❌ | 10 | 0 | 8 | 0 | 2 | ❌ 0.0% | ✅ | ✅ | N/A |
| Old School Runescape | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | 1.0KB | ✅ | 305.2KB |
| Overcooked! 2 | ✅ | 10 | 5 | 0 | 0 | 5 | ⚠️ 50.0% | 28.5KB | ✅ | 488.6KB |
| *Paint* | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | 2.7KB | ✅ | 123.5KB |
| *Pokemon Emerald* | ✅ | 10 | 7 | 0 | 0 | 3 | ⚠️ 70.0% | ✅ | ✅ | N/A |
| *Pokemon Red and Blue* | ❌ | 10 | 0 | 8 | 1 | 1 | ❌ 0.0% | ✅ | ✅ | N/A |
| *Raft* | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | 6.5KB | ✅ | 195.1KB |
| Risk of Rain 2 | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 131.4KB |
| Rule Builder Test | ❌ | 10 | 0 | 6 | 0 | 4 | ❌ 0.0% | ✅ | ✅ | 24.3KB |
| *Satisfactory* | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | 41.8KB | ✅ | 1624.0KB |
| Saving Princess | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 33.7KB |
| *Secret of Evermore* | ❌ | 10 | 0 | 10 | 0 | 0 | ❌ 0.0% | ✅ | ✅ | N/A |
| *Seedling* | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | 1.7KB | ✅ | 157.0KB |
| Seedling Playthrough | ✅ | 10 | 8 | 0 | 0 | 2 | ⚠️ 80.0% | ✅ | ✅ | 1167.9KB |
| Shivers | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 150.1KB |
| Sonic Adventure 2 Battle | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 262.4KB |
| *Starcraft 2* | ✅ | 10 | 0 | 0 | 0 | 10 | ❌ 0.0% | ✅ | ✅ | N/A |
| *Stardew Valley* | ❌ | 10 | 0 | 10 | 0 | 0 | ❌ 0.0% | ✅ | ✅ | N/A |
| Subnautica | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | 2.2KB | ✅ | 205.5KB |
| Super Mario 64 | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 101.3KB |
| Super Mario Land 2 | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | 96.3KB | ✅ | 920.0KB |
| Super Mario World | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 177.9KB |
| *Super Metroid* | ❌ | 10 | 0 | 4 | 0 | 6 | ❌ 0.0% | ✅ | ✅ | N/A |
| TOEM original | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | 0.6KB | ✅ | 99.6KB |
| TOEM rule builder | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | 0.5KB | ✅ | 99.7KB |
| *TUNIC* | ❌ | 10 | 6 | 4 | 0 | 0 | ⚠️ 60.0% | 3.1KB | ✅ | 649.4KB |
| Terraria | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | 16.9KB | ✅ | 279.4KB |
| The Legend of Zelda | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 558.4KB |
| The Messenger | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | 15.2KB | ✅ | 211.0KB |
| The Wind Waker | ✅ | 10 | 5 | 0 | 0 | 5 | ⚠️ 50.0% | 7.0KB | ✅ | 250.3KB |
| *The Witness* | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | 26.9KB | ✅ | 415.3KB |
| Timespinner | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | 2.2KB | ✅ | 263.1KB |
| Undertale | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 56.3KB |
| VVVVVV | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | 3.8KB | ✅ | 22.7KB |
| Wargroove | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 44.3KB |
| *Yacht Dice* | ❌ | 10 | 0 | 10 | 0 | 0 | ❌ 0.0% | ✅ | ✅ | N/A |
| Yoshi's Island | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | 9.2KB | ✅ | 295.8KB |
| *Yu-Gi-Oh! 2006* | ❌ | 10 | 0 | 10 | 0 | 0 | ❌ 0.0% | ✅ | ✅ | N/A |
| Zillion | ❌ | 10 | 0 | 8 | 1 | 1 | ❌ 0.0% | ✅ | ✅ | N/A |
| shapez | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 153.8KB |

## Results Breakdown

### Expected Passes (67)

Games that pass worldgen mode per tracking-mode-config.json and passed the test.

| Game Name | Total | Success | Failure | Timeout | Success Rate |
|-----------|:-----:|:-------:|:-------:|:-------:|:------------:|
| A Link to the Past | 10 | 9 | 0 | 0 | 90.0% |
| A Short Hike | 10 | 10 | 0 | 0 | 100.0% |
| APCalc | 10 | 10 | 0 | 0 | 100.0% |
| APQuest | 10 | 10 | 0 | 0 | 100.0% |
| Adventure | 10 | 10 | 0 | 0 | 100.0% |
| Aquaria | 10 | 10 | 0 | 0 | 100.0% |
| Baking Adventure | 10 | 10 | 0 | 0 | 100.0% |
| Bumper Stickers | 10 | 10 | 0 | 0 | 100.0% |
| Castlevania - Circle of the Moon | 10 | 10 | 0 | 0 | 100.0% |
| Castlevania 64 | 10 | 10 | 0 | 0 | 100.0% |
| Celeste 64 | 10 | 10 | 0 | 0 | 100.0% |
| ChecksFinder | 10 | 10 | 0 | 0 | 100.0% |
| Choo-Choo Charles | 10 | 10 | 0 | 0 | 100.0% |
| Civilization VI | 10 | 10 | 0 | 0 | 100.0% |
| Coding Adventure | 10 | 10 | 0 | 0 | 100.0% |
| DLCQuest | 10 | 10 | 0 | 0 | 100.0% |
| DOOM 1993 | 10 | 10 | 0 | 0 | 100.0% |
| DOOM II | 10 | 10 | 0 | 0 | 100.0% |
| Dark Souls III | 10 | 10 | 0 | 0 | 100.0% |
| DepGraph | 10 | 10 | 0 | 0 | 100.0% |
| EarthBound | 10 | 10 | 0 | 0 | 100.0% |
| Factorio | 10 | 10 | 0 | 0 | 100.0% |
| Faxanadu | 10 | 10 | 0 | 0 | 100.0% |
| Final Fantasy | 10 | 10 | 0 | 0 | 100.0% |
| Final Fantasy Mystic Quest | 10 | 9 | 0 | 0 | 90.0% |
| Heretic | 10 | 10 | 0 | 0 | 100.0% |
| Hylics 2 | 10 | 10 | 0 | 0 | 100.0% |
| Inscryption | 10 | 10 | 0 | 0 | 100.0% |
| Journey to Ascension | 10 | 0 | 0 | 0 | 0.0% |
| Kirby's Dream Land 3 | 10 | 10 | 0 | 0 | 100.0% |
| Landstalker - The Treasures of King Nole | 10 | 10 | 0 | 0 | 100.0% |
| Lufia II Ancient Cave | 10 | 10 | 0 | 0 | 100.0% |
| Mario & Luigi Superstar Saga | 10 | 10 | 0 | 0 | 100.0% |
| Mega Man 2 | 10 | 10 | 0 | 0 | 100.0% |
| Mega Man 3 | 10 | 10 | 0 | 0 | 100.0% |
| MegaMan Battle Network 3 | 10 | 10 | 0 | 0 | 100.0% |
| Meritous | 10 | 10 | 0 | 0 | 100.0% |
| Metamath | 10 | 10 | 0 | 0 | 100.0% |
| Muse Dash | 10 | 10 | 0 | 0 | 100.0% |
| Noita | 10 | 10 | 0 | 0 | 100.0% |
| Old School Runescape | 10 | 10 | 0 | 0 | 100.0% |
| Overcooked! 2 | 10 | 5 | 0 | 0 | 50.0% |
| Paint | 10 | 10 | 0 | 0 | 100.0% |
| Pokemon Emerald | 10 | 7 | 0 | 0 | 70.0% |
| Risk of Rain 2 | 10 | 10 | 0 | 0 | 100.0% |
| Satisfactory | 10 | 10 | 0 | 0 | 100.0% |
| Saving Princess | 10 | 10 | 0 | 0 | 100.0% |
| Seedling | 10 | 10 | 0 | 0 | 100.0% |
| Shivers | 10 | 10 | 0 | 0 | 100.0% |
| Sonic Adventure 2 Battle | 10 | 10 | 0 | 0 | 100.0% |
| Starcraft 2 | 10 | 0 | 0 | 0 | 0.0% |
| Subnautica | 10 | 10 | 0 | 0 | 100.0% |
| Super Mario 64 | 10 | 10 | 0 | 0 | 100.0% |
| Super Mario Land 2 | 10 | 10 | 0 | 0 | 100.0% |
| Super Mario World | 10 | 10 | 0 | 0 | 100.0% |
| TOEM original | 10 | 10 | 0 | 0 | 100.0% |
| TOEM rule builder | 10 | 10 | 0 | 0 | 100.0% |
| Terraria | 10 | 10 | 0 | 0 | 100.0% |
| The Legend of Zelda | 10 | 10 | 0 | 0 | 100.0% |
| The Messenger | 10 | 10 | 0 | 0 | 100.0% |
| The Wind Waker | 10 | 5 | 0 | 0 | 50.0% |
| Timespinner | 10 | 10 | 0 | 0 | 100.0% |
| Undertale | 10 | 10 | 0 | 0 | 100.0% |
| VVVVVV | 10 | 10 | 0 | 0 | 100.0% |
| Wargroove | 10 | 10 | 0 | 0 | 100.0% |
| Yoshi's Island | 10 | 10 | 0 | 0 | 100.0% |
| shapez | 10 | 10 | 0 | 0 | 100.0% |

### Unexpected Passes (7)

Games NOT expected to pass worldgen mode (not in config or mode not listed) but passed anyway.

| Game Name | Total | Success | Failure | Timeout | Success Rate |
|-----------|:-----:|:-------:|:-------:|:-------:|:------------:|
| APQuest ServerData | 10 | 10 | 0 | 0 | 100.0% |
| Bomb Rush Cyberfunk | 10 | 10 | 0 | 0 | 100.0% |
| Hero Core | 10 | 9 | 0 | 0 | 90.0% |
| Mystery - The Fire at the Custom House | 10 | 10 | 0 | 0 | 100.0% |
| Raft | 10 | 10 | 0 | 0 | 100.0% |
| Seedling Playthrough | 10 | 8 | 0 | 0 | 80.0% |
| The Witness | 10 | 10 | 0 | 0 | 100.0% |

### Expected Failures (17)

Games NOT expected to pass worldgen mode and failed as expected.

| Game Name | Total | Success | Failure | Timeout | Success Rate |
|-----------|:-----:|:-------:|:-------:|:-------:|:------------:|
| Blasphemous | 10 | 0 | 4 | 0 | 0.0% |
| Celeste (Open World) | 10 | 0 | 10 | 0 | 0.0% |
| Hollow Knight | 10 | 0 | 10 | 0 | 0.0% |
| Jak and Daxter: The Precursor Legacy | 10 | 8 | 2 | 0 | 80.0% |
| Kingdom Hearts | 10 | 2 | 8 | 0 | 20.0% |
| Kingdom Hearts 2 | 10 | 0 | 7 | 0 | 0.0% |
| Lingo | 10 | 1 | 2 | 0 | 10.0% |
| Ocarina of Time | 10 | 0 | 8 | 0 | 0.0% |
| Pokemon Red and Blue | 10 | 0 | 8 | 1 | 0.0% |
| Rule Builder Test | 10 | 0 | 6 | 0 | 0.0% |
| Secret of Evermore | 10 | 0 | 10 | 0 | 0.0% |
| Stardew Valley | 10 | 0 | 10 | 0 | 0.0% |
| Super Metroid | 10 | 0 | 4 | 0 | 0.0% |
| TUNIC | 10 | 6 | 4 | 0 | 60.0% |
| Yacht Dice | 10 | 0 | 10 | 0 | 0.0% |
| Yu-Gi-Oh! 2006 | 10 | 0 | 10 | 0 | 0.0% |
| Zillion | 10 | 0 | 8 | 1 | 0.0% |

### Unexpected Failures (Logic Mismatch) (2)

Games expected to pass worldgen mode but failed due to logic mismatches.

| Game Name | Total | Success | Failure | Timeout | Success Rate |
|-----------|:-----:|:-------:|:-------:|:-------:|:------------:|
| A Hat in Time | 10 | 6 | 4 | 0 | 60.0% |
| Links Awakening DX | 10 | 7 | 3 | 0 | 70.0% |

## Explain Support Details

This section shows which games have rules that support the `explain_json()` method, which provides human-readable explanations of access rule logic.

| Game Name | Total Locs | With Explain | Without Explain | Default Rule | Coverage |
|-----------|:----------:|:------------:|:---------------:|:------------:|:--------:|
| Pokemon Red and Blue | 578 | 29 | 114 | 435 | 🔶 20% |
| Timespinner | 725 | 178 | 447 | 100 | 🔶 28% |
| Kingdom Hearts 2 | 669 | 46 | 30 | 593 | ⚠️ 61% |
| Terraria | 128 | 69 | 23 | 36 | ⚠️ 75% |
| A Link to the Past | 226 | 114 | 27 | 85 | ⚠️ 81% |
| Super Mario 64 | 164 | 30 | 4 | 130 | ⚠️ 88% |
| The Wind Waker | 228 | 173 | 16 | 39 | ⚠️ 92% |
| Rule Builder Test | 27 | 11 | 1 | 15 | ⚠️ 92% |
| Kirby's Dream Land 3 | 832 | 118 | 5 | 709 | ⚠️ 96% |
| The Messenger | 136 | 52 | 2 | 82 | ⚠️ 96% |
| Mega Man 2 | 44 | 29 | 1 | 14 | ⚠️ 97% |
| Blasphemous | 305 | 123 | 1 | 181 | ⚠️ 99% |
| A Hat in Time | 304 | 113 | 0 | 191 | ✅ 100% |
| A Short Hike | 131 | 82 | 0 | 49 | ✅ 100% |
| APCalc | 361 | 1 | 0 | 360 | ✅ 100% |
| APQuest | 6 | 1 | 0 | 5 | ✅ 100% |
| APQuest ServerData | 7 | 1 | 0 | 6 | ✅ 100% |
| Adventure | 24 | 3 | 0 | 21 | ✅ 100% |
| Aquaria | 219 | 36 | 0 | 183 | ✅ 100% |
| Baking Adventure | 16 | 9 | 0 | 7 | ✅ 100% |
| Bumper Stickers | 100 | 38 | 0 | 62 | ✅ 100% |
| Castlevania - Circle of the Moon | 123 | 45 | 0 | 78 | ✅ 100% |
| Castlevania 64 | 339 | 0 | 0 | 339 | ✅ 100% |
| Celeste (Open World) | 1035 | 123 | 0 | 912 | ✅ 100% |
| Celeste 64 | 49 | 20 | 0 | 29 | ✅ 100% |
| ChecksFinder | 25 | 20 | 0 | 5 | ✅ 100% |
| Choo-Choo Charles | 691 | 64 | 0 | 627 | ✅ 100% |
| Civilization VI | 270 | 91 | 0 | 179 | ✅ 100% |
| Coding Adventure | 62 | 43 | 0 | 19 | ✅ 100% |
| DLCQuest | 31 | 22 | 0 | 9 | ✅ 100% |
| DOOM 1993 | 474 | 0 | 0 | 474 | ✅ 100% |
| DOOM II | 479 | 0 | 0 | 479 | ✅ 100% |
| Dark Souls III | 1190 | 208 | 0 | 982 | ✅ 100% |
| DepGraph | 300 | 0 | 0 | 300 | ✅ 100% |
| EarthBound | 250 | 38 | 0 | 212 | ✅ 100% |
| Factorio | 309 | 288 | 0 | 21 | ✅ 100% |
| Faxanadu | 110 | 24 | 0 | 86 | ✅ 100% |
| Final Fantasy | 0 | 0 | 0 | 0 | ✅ 100% |
| Final Fantasy Mystic Quest | 251 | 61 | 0 | 190 | ✅ 100% |
| Heretic | 691 | 0 | 0 | 691 | ✅ 100% |
| Hero Core | 58 | 1 | 0 | 57 | ✅ 100% |
| Hollow Knight | 731 | 731 | 0 | 0 | ✅ 100% |
| Hylics 2 | 166 | 88 | 0 | 78 | ✅ 100% |
| Inscryption | 100 | 65 | 0 | 35 | ✅ 100% |
| Kingdom Hearts | 523 | 464 | 0 | 59 | ✅ 100% |
| Landstalker - The Treasures of King Nole | 291 | 1 | 0 | 290 | ✅ 100% |
| Lingo | 165 | 165 | 0 | 0 | ✅ 100% |
| Links Awakening DX | 220 | 0 | 0 | 220 | ✅ 100% |
| Lufia II Ancient Cave | 77 | 72 | 0 | 5 | ✅ 100% |
| Mario & Luigi Superstar Saga | 598 | 372 | 0 | 226 | ✅ 100% |
| Mega Man 3 | 64 | 22 | 0 | 42 | ✅ 100% |
| MegaMan Battle Network 3 | 263 | 80 | 0 | 183 | ✅ 100% |
| Meritous | 104 | 0 | 0 | 104 | ✅ 100% |
| Metamath | 11 | 0 | 0 | 11 | ✅ 100% |
| Muse Dash | 606 | 606 | 0 | 0 | ✅ 100% |
| Mystery - The Fire at the Custom House | 25 | 21 | 0 | 4 | ✅ 100% |
| Noita | 376 | 0 | 0 | 376 | ✅ 100% |
| Old School Runescape | 76 | 67 | 0 | 9 | ✅ 100% |
| Overcooked! 2 | 43 | 9 | 0 | 34 | ✅ 100% |
| Paint | 167 | 167 | 0 | 0 | ✅ 100% |
| Pokemon Emerald | 967 | 312 | 0 | 655 | ✅ 100% |
| Raft | 154 | 141 | 0 | 13 | ✅ 100% |
| Risk of Rain 2 | 324 | 324 | 0 | 0 | ✅ 100% |
| Satisfactory | 549 | 104 | 0 | 445 | ✅ 100% |
| Saving Princess | 24 | 9 | 0 | 15 | ✅ 100% |
| Secret of Evermore | 913 | 913 | 0 | 0 | ✅ 100% |
| Seedling | 47 | 44 | 0 | 3 | ✅ 100% |
| Seedling Playthrough | 48 | 14 | 0 | 34 | ✅ 100% |
| Shivers | 76 | 22 | 0 | 54 | ✅ 100% |
| Sonic Adventure 2 Battle | 1046 | 227 | 0 | 819 | ✅ 100% |
| Stardew Valley | 1722 | 0 | 0 | 1722 | ✅ 100% |
| Subnautica | 161 | 161 | 0 | 0 | ✅ 100% |
| Super Mario Land 2 | 59 | 35 | 0 | 24 | ✅ 100% |
| Super Mario World | 743 | 396 | 0 | 347 | ✅ 100% |
| TOEM original | 156 | 4 | 0 | 152 | ✅ 100% |
| TOEM rule builder | 191 | 4 | 0 | 187 | ✅ 100% |
| TUNIC | 6804 | 528 | 0 | 6276 | ✅ 100% |
| The Legend of Zelda | 155 | 151 | 0 | 4 | ✅ 100% |
| The Witness | 268 | 255 | 0 | 13 | ✅ 100% |
| Undertale | 106 | 95 | 0 | 11 | ✅ 100% |
| VVVVVV | 20 | 2 | 0 | 18 | ✅ 100% |
| Wargroove | 38 | 28 | 0 | 10 | ✅ 100% |
| Yoshi's Island | 221 | 121 | 0 | 100 | ✅ 100% |
| Yu-Gi-Oh! 2006 | 151 | 63 | 0 | 88 | ✅ 100% |
| Zillion | 147 | 147 | 0 | 0 | ✅ 100% |
| shapez | 2870 | 25 | 0 | 2845 | ✅ 100% |

## Notes

- *Italic game names* are in the exclude list for this test type
- **Result:** ✅ if all fuzz runs passed (0 failures, 0 timeouts), ❌ otherwise
- **Total:** Number of fuzz runs attempted for this game
- **Success:** Number of runs where UT matched Python sphere log
- **Failure:** Number of runs where UT mismatched or encountered errors
- **Timeout:** Number of runs that exceeded the time limit
- **Ignored:** Number of runs skipped due to option errors
- **Success Rate:** Percentage of successful runs
- **Exporter:** ✅ Uses generic exporter, or shows file size of custom Python exporter script
- **GameLogic:** ✅ Uses generic logic, or shows total size of custom JavaScript game logic files
- **Rules Size:** File size of rules.json for seed 1 (N/A if not generated)

### Explain Support Columns

- **Total Locs:** Total number of locations with addresses (excludes events)
- **With Explain:** Locations with rules that have `explain_json()` support
- **Without Explain:** Locations with custom rules but no explain support (lambdas/functions)
- **Default Rule:** Locations with no access rule set (always accessible)
- **Coverage:** Percentage of custom-rule locations that have explain support

### About This Test

The UT fuzzer tests Universal Tracker compatibility by:
1. Generating random game configurations (YAML options)
2. Creating an Archipelago seed with those options
3. Exporting the seed to JSON rules
4. Regenerating the world using the world generator
5. Comparing UT's accessibility calculations to the Python sphere log

Failures indicate that for certain option combinations, UT's logic differs from Python's logic. This helps identify edge cases that need fixing.

## Excluded Templates

These templates are excluded from testing:

| Template | Reason |
|----------|--------|
| APCalc.yaml | Ruled out (user, 2026-10-31): apcalc_worldgen was deleted and must not be regenerated, by generate-presets.yml or by test-world-generator.py. worlds/apcalc is procedural (its rules.json is one seed's puzzle), so a worldgen round trip of it tests nothing the frontend-built APCalc Puzzle .apworld does not; the whitelist entry was removed in the same slice (sdc-apcalc-rename). |
| APWorld Manager.yaml | Not a game. |
| Archipelago.yaml | Not a game. |
| Bomb Rush Cyberfunk.yaml | Support dropped 2026-11-29 (js-helpers-decision.md): its per-game JavaScript helpers, preset and custom exporter were removed, with no port (Robert's ruling). |
| Celeste (Open World).yaml | Temporarily excluded. Supporting this game through WorldGen might not be possible. |
| DOOM 1993.yaml | Temporarily excluded. Helper references original module data (Maps.map_names, self.all_boss_levels, self.included_episodes, Locations.location_table) causing NameError. |
| DOOM II.yaml | Temporarily excluded. Same pattern as DOOM 1993 — helper references original module data (Maps.map_names) causing NameError. |
| Heretic.yaml | Temporarily excluded. Same pattern as DOOM 1993 — helper references original module data (Maps.map_names) causing NameError. |
| JSON Tools Installer.yaml | Not a game. |
| Jak and Daxter The Precursor Legacy.yaml | Support dropped 2026-11-29 (js-helpers-decision.md): its per-game JavaScript helpers, preset and custom exporter were removed, with no port (Robert's ruling). |
| Journey to Ascension.yaml | JtA is not compatible with WorldGen. |
| Kingdom Hearts 2.yaml | Temporarily excluded. Supporting this game through WorldGen might not be possible. |
| Kingdom Hearts.yaml | Temporarily excluded. Supporting this game through WorldGen might not be possible. |
| Kirby's Dream Land 3.yaml | Temporarily excluded. Supporting this game through WorldGen might not be possible. |
| Lingo.yaml | Support dropped 2026-11-29 (js-helpers-decision.md): its per-game JavaScript helpers, preset and custom exporter were removed, with no port (Robert's ruling). |
| Links Awakening DX.yaml | Temporarily excluded. Same mode as Mega Man 3: the WorldGen variant intermittently fails test/general/test_items.py::test_item_links with 'Fill.FillError: No more spots to place 270 items' on certain pytest seeds (CI run 31572464285, 2026-08-12; green on the next run with no change). worlds/ladx_worldgen is still committed, so ladx_worldgen is ALSO parked in conftest.py's KNOWN_FLAKY_WORLDS until a regeneration run removes the directory. |
| Mega Man 3.yaml | Temporarily excluded. WorldGen variant intermittently fails test_explicit_indirect_conditions_spheres with Fill.FillError on certain pytest seeds (e.g. 57516062135983689099). |
| Muse Dash.yaml | Temporarily excluded. Block-bodied helper inlined into expression context causes SyntaxError. |
| Paint.yaml | Temporarily excluded. Helper paint_percent_available not in JSON helpers dict causing NameError (calculate_paint_percent_available is present but referenced under wrong name). |
| Pokemon Emerald.yaml | Support dropped 2026-11-29 (js-helpers-decision.md): its per-game JavaScript helpers, preset and custom exporter were removed, with no port (Robert's ruling). |
| Pokemon Red and Blue.yaml | Support dropped 2026-11-29 (js-helpers-decision.md): its per-game JavaScript helpers, preset and custom exporter were removed, with no port (Robert's ruling). |
| Raft.yaml | Temporarily excluded. The WorldGen spoiler test times out at 300 seconds. (Strict world_generator generates it since 2026-10-24: the exporter now reads a LogicMixin's self.has(item, player) as an item check, not a helper named has.) |
| SMZ3.yaml | Support dropped 2026-11-29 (js-helpers-decision.md): its per-game JavaScript helpers, preset and custom exporter were removed, with no port (Robert's ruling). |
| Satisfactory.yaml | Temporarily excluded. Calls self.state_logic.can_produce_all() which resolves to state.has_all() but is not exported, causing AttributeError. |
| Secret of Evermore.yaml | Support dropped 2026-11-29 (js-helpers-decision.md): its per-game JavaScript helpers, preset and custom exporter were removed, with no port (Robert's ruling). |
| Seedling.yaml | WorldGen variant generation produces a broken world (worlds/seedling_worldgen missing Items.py, causing ModuleNotFoundError on load). |
| Spoiler Export Hook.yaml | Not a game. A helper apworld that refuses to be played. |
| Starcraft 2.yaml | Support dropped 2026-11-29 (js-helpers-decision.md): its per-game JavaScript helpers, preset and custom exporter were removed, with no port (Robert's ruling). |
| Stardew Valley.yaml | Support dropped 2026-11-29 (js-helpers-decision.md): its per-game JavaScript helpers, preset and custom exporter were removed, with no port (Robert's ruling). |
| Super Metroid.yaml | Support dropped 2026-11-29 (js-helpers-decision.md): its per-game JavaScript helpers, preset and custom exporter were removed, with no port (Robert's ruling). |
| TUNIC.yaml | Temporarily excluded. Supporting this game through WorldGen might not be possible. |
| The Witness.yaml | Temporarily excluded. The WorldGen spoiler test takes 261 seconds. |
| UT Pickle Mode.yaml | Not a game. Universal Tracker pickle-mode meta-template, not a playable world (its worldgen variant fails with AttributeError in ut_pickle_worldgen._place_original_items). |
| Universal Tracker.yaml | Not a game. |
| Upstream Rules Addon.yaml | Not a game. A helper apworld for hosts (sends upstream worlds' rules in slot_data) that refuses to be played. |
| Yacht Dice.yaml | Support dropped 2026-11-29 (js-helpers-decision.md): its per-game JavaScript helpers, preset and custom exporter were removed, with no port (Robert's ruling). |
| Yu-Gi-Oh! 2006.yaml | Support dropped 2026-11-29 (js-helpers-decision.md): its per-game JavaScript helpers, preset and custom exporter were removed, with no port (Robert's ruling). |
