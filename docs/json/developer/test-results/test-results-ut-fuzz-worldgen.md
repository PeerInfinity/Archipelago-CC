# Universal Tracker Fuzz Test Results

[<- Back to Fuzz Summary](./test-results-fuzz-summary.md) | [Main Test Results](./test-results-summary.md)

[View Comparison (Original vs Orig Seeded)](./test-results-ut-fuzz-comparison-original-original_seeded.md) | [View Comparison (Original vs Worldgen)](./test-results-ut-fuzz-comparison-original-worldgen.md) | [View Comparison (Original vs Hybrid)](./test-results-ut-fuzz-comparison-original-hybrid.md) | [View Comparison (Original vs Pickle)](./test-results-ut-fuzz-comparison-original-pickle.md) | [View Comparison (Worldgen vs Hybrid)](./test-results-ut-fuzz-comparison-worldgen-hybrid.md) | [View Comparison (Worldgen vs Pickle)](./test-results-ut-fuzz-comparison-worldgen-pickle.md)

[📖 Learn about fuzz tests](../tests/test-fuzz.md)

**Generated:** 2026-12-15 08:18:13 UTC

**Source Data Created:** 2026-12-15T08:18:13.442279+00:00

**Source Data Last Updated:** 2026-12-15T08:18:13.442279+00:00

**Universal Tracker Version:** Worldgen (regenerates world from rules.json)

**Seed Mode:** Fixed (seed=1)

**Runs Per Game:** 10

**Parallel Jobs:** 4

**Timeout Per Generation:** 60s

## Summary

- **Total Games:** 1
- **Games with 100% Pass Rate:** 1 (100.0%)
- **Games with Failures:** 0 (0.0%)
- **Total Fuzz Runs:** 10
- **Successful Runs:** 10 (100.0%)
- **Failed Runs:** 0
- **Timed Out Runs:** 0
- **Ignored Runs:** 0

### Expected vs Unexpected Results (based on tracking-mode-config.json)

- **Expected Passes:** 1 (passes worldgen mode per config)
- **Unexpected Passes:** 0 (expected to fail but passed)
- **Expected Failures:** 0 (doesn't pass worldgen mode per config)
- **Unexpected Failures (logic):** 0 (expected to pass but had logic mismatch)
- **Unexpected Failures (timeout only):** 0 (expected to pass but timed out)

### Explain Support Summary

- **Games with Explain Stats:** 1
- **Games with 100% Explain Coverage:** 1
- **Games with No Explain Support:** 0
- **Locations with Explain Support:** 3
- **Locations without Explain Support:** 0
- **Locations with Default Rule:** 21
- **Overall Explain Coverage:** 100.0%

### Generic Exporter/Logic Statistics

Of the 1 games with 100% pass rate:

- **Passing with Generic Exporter:** 1/1 (100.0%)
- **Passing with Generic Logic:** 1/1 (100.0%)
- **Passing with Both Generic:** 1/1 (100.0%)

**Combined Custom Code Size:**

- **Total Exporter Code:** 0.0KB
- **Total Game Logic Code:** 0.0KB
- **Combined Total:** 0.0KB

## Test Results

| Game Name | Result | Total | Success | Failure | Timeout | Ignored | Success Rate | Exporter | GameLogic | Rules Size |
|-----------|:------:|:-----:|:-------:|:-------:|:-------:|:-------:|:------------:|:--------:|:---------:|:----------:|
| Adventure | ✅ | 10 | 10 | 0 | 0 | 0 | **100.0%** | ✅ | ✅ | 25.8KB |

## Results Breakdown

### Expected Passes (1)

Games that pass worldgen mode per tracking-mode-config.json and passed the test.

| Game Name | Total | Success | Failure | Timeout | Success Rate |
|-----------|:-----:|:-------:|:-------:|:-------:|:------------:|
| Adventure | 10 | 10 | 0 | 0 | 100.0% |

## Explain Support Details

This section shows which games have rules that support the `explain_json()` method, which provides human-readable explanations of access rule logic.

| Game Name | Total Locs | With Explain | Without Explain | Default Rule | Coverage |
|-----------|:----------:|:------------:|:---------------:|:------------:|:--------:|
| Adventure | 24 | 3 | 0 | 21 | ✅ 100% |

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
