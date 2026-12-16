# Spoiler Fuzz Test Results

[<- Back to Fuzz Summary](./test-results-fuzz-summary.md) | [Main Test Results](./test-results-summary.md)

[📖 Learn about fuzz tests](../tests/test-fuzz.md)

**Generated:** 2026-12-16 04:08:25 UTC

**Source Data Created:** 2026-12-16T04:08:24.950879+00:00

**Source Data Last Updated:** 2026-12-16T04:08:24.950879+00:00

**Seed Mode:** Random

**Runs Per Game:** 1

**Generation Timeout:** 300s

**Test Timeout:** 120s

## Summary

- **Total Games:** 1
- **Games with 100% Pass Rate:** 1 (100.0%)
- **Games with Failures:** 0 (0.0%)
- **Total Fuzz Runs:** 1
- **Successful Runs:** 1 (100.0%)
- **Generation Failures:** 0
- **Test Failures:** 0
- **Timed Out Runs:** 0

## Test Results

| Game Name | Result | Total | Success | Gen Fail | Test Fail | Timeout | Success Rate | Rules Size |
|-----------|:------:|:-----:|:-------:|:--------:|:---------:|:-------:|:------------:|:----------:|
| Adventure | ✅ | 1 | 1 | 0 | 0 | 0 | **100.0%** | 25.8KB |

## Excluded Templates

These templates are excluded from testing:

| Template | Reason |
|----------|--------|
| APWorld Manager.yaml | Not a game. |
| Archipelago.yaml | Not a game. |
| Blasphemous.yaml | The spoiler test currently freezes. |
| Bomb Rush Cyberfunk.yaml | Support dropped 2026-11-29 (js-helpers-decision.md): its per-game JavaScript helpers, preset and custom exporter were removed, with no port (Robert's ruling). |
| Dark Souls III.yaml | Temporarily excluded. It takes too long to process, and causes timeouts in the multiworld test. |
| Final Fantasy.yaml | Requires manual configuration and is not compatible with the spoiler test. |
| Hollow Knight.yaml | The spoiler test currently freezes. |
| JSON Tools Installer.yaml | Not a game. |
| Jak and Daxter The Precursor Legacy.yaml | Support dropped 2026-11-29 (js-helpers-decision.md): its per-game JavaScript helpers, preset and custom exporter were removed, with no port (Robert's ruling). |
| Lingo.yaml | Support dropped 2026-11-29 (js-helpers-decision.md): its per-game JavaScript helpers, preset and custom exporter were removed, with no port (Robert's ruling). |
| Ocarina of Time.yaml | The default yaml file fails to generate. |
| Pokemon Emerald.yaml | Support dropped 2026-11-29 (js-helpers-decision.md): its per-game JavaScript helpers, preset and custom exporter were removed, with no port (Robert's ruling). |
| Pokemon Red and Blue.yaml | Support dropped 2026-11-29 (js-helpers-decision.md): its per-game JavaScript helpers, preset and custom exporter were removed, with no port (Robert's ruling). |
| SMZ3.yaml | Support dropped 2026-11-29 (js-helpers-decision.md): its per-game JavaScript helpers, preset and custom exporter were removed, with no port (Robert's ruling). |
| Secret of Evermore.yaml | Support dropped 2026-11-29 (js-helpers-decision.md): its per-game JavaScript helpers, preset and custom exporter were removed, with no port (Robert's ruling). |
| Spoiler Export Hook.yaml | Not a game. A helper apworld that refuses to be played. |
| Starcraft 2.yaml | Support dropped 2026-11-29 (js-helpers-decision.md): its per-game JavaScript helpers, preset and custom exporter were removed, with no port (Robert's ruling). |
| Stardew Valley.yaml | Support dropped 2026-11-29 (js-helpers-decision.md): its per-game JavaScript helpers, preset and custom exporter were removed, with no port (Robert's ruling). |
| Sudoku.yaml | Cannot be used for generating worlds. |
| Super Metroid.yaml | Support dropped 2026-11-29 (js-helpers-decision.md): its per-game JavaScript helpers, preset and custom exporter were removed, with no port (Robert's ruling). |
| UT Pickle Mode.yaml | Not a game. Universal Tracker pickle-mode meta-template, not a playable world (its worldgen variant fails with AttributeError in ut_pickle_worldgen._place_original_items). |
| Universal Tracker.yaml | Not a game. |
| Upstream Rules Addon.yaml | Not a game. A helper apworld for hosts (sends upstream worlds' rules in slot_data) that refuses to be played. |
| Yacht Dice.yaml | Support dropped 2026-11-29 (js-helpers-decision.md): its per-game JavaScript helpers, preset and custom exporter were removed, with no port (Robert's ruling). |
| Yu-Gi-Oh! 2006.yaml | Support dropped 2026-11-29 (js-helpers-decision.md): its per-game JavaScript helpers, preset and custom exporter were removed, with no port (Robert's ruling). |
| Zillion.yaml | Uses the external zilliandomizer tool for its logic, which is not compatible with this system. |

## Notes

- *Italic game names* are in the exclude list for this test type
- **Result:** ✅ if all fuzz runs passed (0 failures, 0 timeouts), ❌ otherwise
- **Total:** Number of fuzz runs attempted for this game
- **Success:** Number of runs where spoiler test completed successfully
- **Gen Fail:** Number of runs where seed generation failed
- **Test Fail:** Number of runs where spoiler test failed
- **Timeout:** Number of runs that exceeded the time limit
- **Success Rate:** Percentage of successful runs
- **Rules Size:** File size of rules.json for seed 1 (N/A if not generated)

### About This Test

The spoiler fuzz test validates game configurations by:
1. Generating random game configurations (YAML options) using the fuzzer
2. Creating an Archipelago seed with those options
3. Exporting the seed to JSON rules
4. Running the frontend spoiler playthrough test

Failures indicate that certain option combinations cause issues with either seed generation or the frontend spoiler test playthrough.
