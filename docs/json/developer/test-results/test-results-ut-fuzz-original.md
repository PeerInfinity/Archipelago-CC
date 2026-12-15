# Universal Tracker Fuzz Test Results (Original UT)

[<- Back to Fuzz Summary](./test-results-fuzz-summary.md) | [Main Test Results](./test-results-summary.md)

[View Comparison (Original vs Orig Seeded)](./test-results-ut-fuzz-comparison-original-original_seeded.md) | [View Comparison (Original vs Worldgen)](./test-results-ut-fuzz-comparison-original-worldgen.md) | [View Comparison (Original vs Hybrid)](./test-results-ut-fuzz-comparison-original-hybrid.md) | [View Comparison (Original vs Pickle)](./test-results-ut-fuzz-comparison-original-pickle.md) | [View Comparison (Worldgen vs Hybrid)](./test-results-ut-fuzz-comparison-worldgen-hybrid.md) | [View Comparison (Worldgen vs Pickle)](./test-results-ut-fuzz-comparison-worldgen-pickle.md)

[📖 Learn about fuzz tests](../tests/test-fuzz.md)

**Generated:** 2026-12-15 05:05:35 UTC

**Source Data Created:** 2026-12-15T05:05:35.203476+00:00

**Source Data Last Updated:** 2026-12-15T05:05:35.203487+00:00

**Universal Tracker Version:** Original (FarisTheAncient)

**Seed Mode:** Fixed (seed=1)

**Runs Per Game:** 10

**Parallel Jobs:** 4

**Timeout Per Generation:** 60s

## Summary

- **Total Games:** 93
- **Games with 100% Pass Rate:** 51 (54.8%)
- **Games with Failures:** 42 (45.2%)
- **Total Fuzz Runs:** 930
- **Successful Runs:** 562 (60.4%)
- **Failed Runs:** 299
- **Timed Out Runs:** 0
- **Ignored Runs:** 69

### Expected vs Unexpected Results (based on tracking-mode-config.json)

- **Expected Passes:** 45 (passes original mode per config)
- **Unexpected Passes:** 6 (expected to fail but passed)
- **Expected Failures:** 41 (doesn't pass original mode per config)
- **Unexpected Failures (logic):** 1 (expected to pass but had logic mismatch)
- **Unexpected Failures (timeout only):** 0 (expected to pass but timed out)

## Test Results

| Game Name | Result | Total | Success | Failure | Timeout | Ignored | Success Rate |
|-----------|:------:|:-----:|:-------:|:-------:|:-------:|:-------:|:------------:|
| A Hat in Time | ❌ | 10 | 1 | 9 | 0 | 0 | ❌ 10.0% |
| A Link to the Past | ❌ | 10 | 0 | 9 | 0 | 1 | ❌ 0.0% |
| A Short Hike | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| *APCalc* | ❌ | 10 | 0 | 10 | 0 | 0 | ❌ 0.0% |
| APQuest | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| APQuest ServerData | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Adventure | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Aquaria | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Baking Adventure | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Blasphemous | ✅ | 10 | 4 | 0 | 0 | 6 | ❌ 40.0% |
| *Bomb Rush Cyberfunk* | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Bumper Stickers | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Castlevania - Circle of the Moon | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Castlevania 64 | ❌ | 10 | 1 | 9 | 0 | 0 | ❌ 10.0% |
| *Celeste (Open World)* | ❌ | 10 | 4 | 6 | 0 | 0 | ❌ 40.0% |
| Celeste 64 | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| ChecksFinder | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Choo-Choo Charles | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Civilization VI | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Coding Adventure | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| DLCQuest | ❌ | 10 | 9 | 1 | 0 | 0 | 90.0% |
| *DOOM 1993* | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| *DOOM II* | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Dark Souls III | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| DepGraph | ❌ | 10 | 5 | 5 | 0 | 0 | ⚠️ 50.0% |
| EarthBound | ❌ | 10 | 5 | 5 | 0 | 0 | ⚠️ 50.0% |
| Factorio | ❌ | 10 | 0 | 10 | 0 | 0 | ❌ 0.0% |
| Faxanadu | ❌ | 10 | 2 | 8 | 0 | 0 | ❌ 20.0% |
| Final Fantasy | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Final Fantasy Mystic Quest | ✅ | 10 | 9 | 0 | 0 | 1 | 90.0% |
| *Heretic* | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Hero Core | ✅ | 10 | 9 | 0 | 0 | 1 | 90.0% |
| Hollow Knight | ❌ | 10 | 0 | 10 | 0 | 0 | ❌ 0.0% |
| Hylics 2 | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Inscryption | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| *Jak and Daxter: The Precursor Legacy* | ❌ | 10 | 3 | 7 | 0 | 0 | ❌ 30.0% |
| *Journey to Ascension* | ✅ | 10 | 0 | 0 | 0 | 10 | ❌ 0.0% |
| *Kingdom Hearts* | ❌ | 10 | 4 | 6 | 0 | 0 | ❌ 40.0% |
| *Kingdom Hearts 2* | ✅ | 10 | 7 | 0 | 0 | 3 | ⚠️ 70.0% |
| *Kirby's Dream Land 3* | ❌ | 10 | 0 | 10 | 0 | 0 | ❌ 0.0% |
| Landstalker - The Treasures of King Nole | ❌ | 10 | 1 | 9 | 0 | 0 | ❌ 10.0% |
| *Lingo* | ✅ | 10 | 3 | 0 | 0 | 7 | ❌ 30.0% |
| *Links Awakening DX* | ❌ | 10 | 1 | 9 | 0 | 0 | ❌ 10.0% |
| Lufia II Ancient Cave | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Mario & Luigi Superstar Saga | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Mega Man 2 | ❌ | 10 | 9 | 1 | 0 | 0 | 90.0% |
| *Mega Man 3* | ❌ | 10 | 0 | 10 | 0 | 0 | ❌ 0.0% |
| MegaMan Battle Network 3 | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Meritous | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Metamath | ❌ | 10 | 7 | 3 | 0 | 0 | ⚠️ 70.0% |
| *Muse Dash* | ❌ | 10 | 0 | 10 | 0 | 0 | ❌ 0.0% |
| Mystery - The Fire at the Custom House | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Noita | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Ocarina of Time | ❌ | 10 | 0 | 8 | 0 | 2 | ❌ 0.0% |
| Old School Runescape | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Overcooked! 2 | ❌ | 10 | 0 | 5 | 0 | 5 | ❌ 0.0% |
| *Paint* | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| *Pokemon Emerald* | ❌ | 10 | 5 | 2 | 0 | 3 | ⚠️ 50.0% |
| *Pokemon Red and Blue* | ❌ | 10 | 0 | 8 | 0 | 2 | ❌ 0.0% |
| *Raft* | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Risk of Rain 2 | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Rule Builder Test | ✅ | 10 | 6 | 0 | 0 | 4 | ⚠️ 60.0% |
| *Satisfactory* | ❌ | 10 | 0 | 10 | 0 | 0 | ❌ 0.0% |
| Saving Princess | ❌ | 10 | 3 | 7 | 0 | 0 | ❌ 30.0% |
| *Secret of Evermore* | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| *Seedling* | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Seedling Playthrough | ✅ | 10 | 8 | 0 | 0 | 2 | ⚠️ 80.0% |
| Shivers | ❌ | 10 | 0 | 10 | 0 | 0 | ❌ 0.0% |
| Sonic Adventure 2 Battle | ❌ | 10 | 1 | 9 | 0 | 0 | ❌ 10.0% |
| *Starcraft 2* | ✅ | 10 | 0 | 0 | 0 | 10 | ❌ 0.0% |
| *Stardew Valley* | ❌ | 10 | 1 | 9 | 0 | 0 | ❌ 10.0% |
| Subnautica | ❌ | 10 | 1 | 9 | 0 | 0 | ❌ 10.0% |
| Super Mario 64 | ❌ | 10 | 0 | 10 | 0 | 0 | ❌ 0.0% |
| Super Mario Land 2 | ❌ | 10 | 9 | 1 | 0 | 0 | 90.0% |
| Super Mario World | ❌ | 10 | 7 | 3 | 0 | 0 | ⚠️ 70.0% |
| *Super Metroid* | ❌ | 10 | 0 | 4 | 0 | 6 | ❌ 0.0% |
| TOEM original | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| TOEM rule builder | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| *TUNIC* | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Terraria | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| The Legend of Zelda | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| The Messenger | ❌ | 10 | 1 | 9 | 0 | 0 | ❌ 10.0% |
| The Wind Waker | ❌ | 10 | 0 | 5 | 0 | 5 | ❌ 0.0% |
| *The Witness* | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| Timespinner | ❌ | 10 | 0 | 10 | 0 | 0 | ❌ 0.0% |
| Undertale | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| VVVVVV | ❌ | 10 | 8 | 2 | 0 | 0 | ⚠️ 80.0% |
| Wargroove | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |
| *Yacht Dice* | ❌ | 10 | 1 | 9 | 0 | 0 | ❌ 10.0% |
| Yoshi's Island | ❌ | 10 | 2 | 8 | 0 | 0 | ❌ 20.0% |
| *Yu-Gi-Oh! 2006* | ❌ | 10 | 5 | 5 | 0 | 0 | ⚠️ 50.0% |
| Zillion | ❌ | 10 | 0 | 9 | 0 | 1 | ❌ 0.0% |
| shapez | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** |

## Results Breakdown

### Expected Passes (45)

Games that pass original mode per tracking-mode-config.json and passed the test.

| Game Name | Total | Success | Failure | Timeout | Success Rate |
|-----------|:-----:|:-------:|:-------:|:-------:|:------------:|
| A Short Hike | 10 | 10 | 0 | 0 | 100.0% |
| APQuest | 10 | 10 | 0 | 0 | 100.0% |
| Aquaria | 10 | 10 | 0 | 0 | 100.0% |
| Baking Adventure | 10 | 10 | 0 | 0 | 100.0% |
| Blasphemous | 10 | 4 | 0 | 0 | 40.0% |
| Bomb Rush Cyberfunk | 10 | 10 | 0 | 0 | 100.0% |
| Bumper Stickers | 10 | 10 | 0 | 0 | 100.0% |
| Castlevania - Circle of the Moon | 10 | 10 | 0 | 0 | 100.0% |
| Celeste 64 | 10 | 10 | 0 | 0 | 100.0% |
| ChecksFinder | 10 | 10 | 0 | 0 | 100.0% |
| Choo-Choo Charles | 10 | 10 | 0 | 0 | 100.0% |
| Civilization VI | 10 | 10 | 0 | 0 | 100.0% |
| Coding Adventure | 10 | 10 | 0 | 0 | 100.0% |
| DOOM 1993 | 10 | 10 | 0 | 0 | 100.0% |
| DOOM II | 10 | 10 | 0 | 0 | 100.0% |
| Dark Souls III | 10 | 10 | 0 | 0 | 100.0% |
| Final Fantasy | 10 | 10 | 0 | 0 | 100.0% |
| Final Fantasy Mystic Quest | 10 | 9 | 0 | 0 | 90.0% |
| Heretic | 10 | 10 | 0 | 0 | 100.0% |
| Hylics 2 | 10 | 10 | 0 | 0 | 100.0% |
| Inscryption | 10 | 10 | 0 | 0 | 100.0% |
| Journey to Ascension | 10 | 0 | 0 | 0 | 0.0% |
| Kingdom Hearts 2 | 10 | 7 | 0 | 0 | 70.0% |
| Lingo | 10 | 3 | 0 | 0 | 30.0% |
| Lufia II Ancient Cave | 10 | 10 | 0 | 0 | 100.0% |
| Mario & Luigi Superstar Saga | 10 | 10 | 0 | 0 | 100.0% |
| MegaMan Battle Network 3 | 10 | 10 | 0 | 0 | 100.0% |
| Meritous | 10 | 10 | 0 | 0 | 100.0% |
| Noita | 10 | 10 | 0 | 0 | 100.0% |
| Old School Runescape | 10 | 10 | 0 | 0 | 100.0% |
| Paint | 10 | 10 | 0 | 0 | 100.0% |
| Raft | 10 | 10 | 0 | 0 | 100.0% |
| Risk of Rain 2 | 10 | 10 | 0 | 0 | 100.0% |
| Secret of Evermore | 10 | 10 | 0 | 0 | 100.0% |
| Seedling | 10 | 10 | 0 | 0 | 100.0% |
| Starcraft 2 | 10 | 0 | 0 | 0 | 0.0% |
| TOEM original | 10 | 10 | 0 | 0 | 100.0% |
| TOEM rule builder | 10 | 10 | 0 | 0 | 100.0% |
| TUNIC | 10 | 10 | 0 | 0 | 100.0% |
| Terraria | 10 | 10 | 0 | 0 | 100.0% |
| The Legend of Zelda | 10 | 10 | 0 | 0 | 100.0% |
| The Witness | 10 | 10 | 0 | 0 | 100.0% |
| Undertale | 10 | 10 | 0 | 0 | 100.0% |
| Wargroove | 10 | 10 | 0 | 0 | 100.0% |
| shapez | 10 | 10 | 0 | 0 | 100.0% |

### Unexpected Passes (6)

Games NOT expected to pass original mode (not in config or mode not listed) but passed anyway.

| Game Name | Total | Success | Failure | Timeout | Success Rate |
|-----------|:-----:|:-------:|:-------:|:-------:|:------------:|
| APQuest ServerData | 10 | 10 | 0 | 0 | 100.0% |
| Adventure | 10 | 10 | 0 | 0 | 100.0% |
| Hero Core | 10 | 9 | 0 | 0 | 90.0% |
| Mystery - The Fire at the Custom House | 10 | 10 | 0 | 0 | 100.0% |
| Rule Builder Test | 10 | 6 | 0 | 0 | 60.0% |
| Seedling Playthrough | 10 | 8 | 0 | 0 | 80.0% |

### Expected Failures (41)

Games NOT expected to pass original mode and failed as expected.

| Game Name | Total | Success | Failure | Timeout | Success Rate |
|-----------|:-----:|:-------:|:-------:|:-------:|:------------:|
| A Hat in Time | 10 | 1 | 9 | 0 | 10.0% |
| A Link to the Past | 10 | 0 | 9 | 0 | 0.0% |
| APCalc | 10 | 0 | 10 | 0 | 0.0% |
| Castlevania 64 | 10 | 1 | 9 | 0 | 10.0% |
| Celeste (Open World) | 10 | 4 | 6 | 0 | 40.0% |
| DLCQuest | 10 | 9 | 1 | 0 | 90.0% |
| DepGraph | 10 | 5 | 5 | 0 | 50.0% |
| EarthBound | 10 | 5 | 5 | 0 | 50.0% |
| Factorio | 10 | 0 | 10 | 0 | 0.0% |
| Faxanadu | 10 | 2 | 8 | 0 | 20.0% |
| Hollow Knight | 10 | 0 | 10 | 0 | 0.0% |
| Jak and Daxter: The Precursor Legacy | 10 | 3 | 7 | 0 | 30.0% |
| Kingdom Hearts | 10 | 4 | 6 | 0 | 40.0% |
| Kirby's Dream Land 3 | 10 | 0 | 10 | 0 | 0.0% |
| Landstalker - The Treasures of King Nole | 10 | 1 | 9 | 0 | 10.0% |
| Links Awakening DX | 10 | 1 | 9 | 0 | 10.0% |
| Mega Man 2 | 10 | 9 | 1 | 0 | 90.0% |
| Mega Man 3 | 10 | 0 | 10 | 0 | 0.0% |
| Muse Dash | 10 | 0 | 10 | 0 | 0.0% |
| Ocarina of Time | 10 | 0 | 8 | 0 | 0.0% |
| Overcooked! 2 | 10 | 0 | 5 | 0 | 0.0% |
| Pokemon Emerald | 10 | 5 | 2 | 0 | 50.0% |
| Pokemon Red and Blue | 10 | 0 | 8 | 0 | 0.0% |
| Satisfactory | 10 | 0 | 10 | 0 | 0.0% |
| Saving Princess | 10 | 3 | 7 | 0 | 30.0% |
| Shivers | 10 | 0 | 10 | 0 | 0.0% |
| Sonic Adventure 2 Battle | 10 | 1 | 9 | 0 | 10.0% |
| Stardew Valley | 10 | 1 | 9 | 0 | 10.0% |
| Subnautica | 10 | 1 | 9 | 0 | 10.0% |
| Super Mario 64 | 10 | 0 | 10 | 0 | 0.0% |
| Super Mario Land 2 | 10 | 9 | 1 | 0 | 90.0% |
| Super Mario World | 10 | 7 | 3 | 0 | 70.0% |
| Super Metroid | 10 | 0 | 4 | 0 | 0.0% |
| The Messenger | 10 | 1 | 9 | 0 | 10.0% |
| The Wind Waker | 10 | 0 | 5 | 0 | 0.0% |
| Timespinner | 10 | 0 | 10 | 0 | 0.0% |
| VVVVVV | 10 | 8 | 2 | 0 | 80.0% |
| Yacht Dice | 10 | 1 | 9 | 0 | 10.0% |
| Yoshi's Island | 10 | 2 | 8 | 0 | 20.0% |
| Yu-Gi-Oh! 2006 | 10 | 5 | 5 | 0 | 50.0% |
| Zillion | 10 | 0 | 9 | 0 | 0.0% |

### Unexpected Failures (Logic Mismatch) (1)

Games expected to pass original mode but failed due to logic mismatches.

| Game Name | Total | Success | Failure | Timeout | Success Rate |
|-----------|:-----:|:-------:|:-------:|:-------:|:------------:|
| Metamath | 10 | 7 | 3 | 0 | 70.0% |

## Notes

- *Italic game names* are in the exclude list for this test type
- **Result:** ✅ if all fuzz runs passed (0 failures, 0 timeouts), ❌ otherwise
- **Total:** Number of fuzz runs attempted for this game
- **Success:** Number of runs where UT matched Python sphere log
- **Failure:** Number of runs where UT mismatched or encountered errors
- **Timeout:** Number of runs that exceeded the time limit
- **Ignored:** Number of runs skipped due to option errors
- **Success Rate:** Percentage of successful runs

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
