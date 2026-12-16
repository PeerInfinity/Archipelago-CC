# Region Graph floor labels: a space before the letter (region-graph-floor-letter-space)

Slice `region-graph-floor-letter-space`, cut at origin/main `231ac906e2` (train 237); planner archipelago-cc-23, reviewer
js-24. The fix commit is `ae21a5dc8a`; this report is committed after it.

## What the user sees

Every floor box label now puts a space before its letter, in every form:

| Form | Before | After |
|------|--------|-------|
| single floor | Floor 0A, Floor −1B, Floor +1A, Floor −12AA | **Floor 0 A**, **Floor −1 B**, **Floor +1 A**, **Floor −12 AA** |
| range | Floor −3 to −1 A | Floor −3 to −1 A (unchanged) |
| unreached | Floor ? A | Floor ? A (unchanged) |

The floor numbers are as they were (Floor 0, Floor +1, Floor −1 with U+2212). No solver, layout, number, setting or CSS change.

![](floor-letter-space-shots/seedling-floors-m2-0-after.png)

seedling_playthrough, merged + Region Map cells, Floor grouping = Two-step + boxes, zoomed on Floors −2 … 0 ("Floor 0 A",
"Floor 0 H", "Floor −1 J", "Floor −2 D", …). The whole graph: `floor-letter-space-shots/seedling-merged-map-after.png`.
Taken with `scripts/dev/shot-region-graph-floor-stacking.mjs --port=8147` (its label regex now takes the space).

## Rulings (session 84c8ab35)

- 2026-11-28T15:33:26.959Z: range / unreached form "Keep the space (Recommended)".
- 2026-11-28T15:44:16.206Z: "Let's stick with the current system, not switch to using B."; letter gap "Space before letter
  (Recommended)".
- 2026-11-28T15:46:39.556Z: asked whether the space goes on today's names too ("Floor 0 A"), "Yes, "Floor 0 A"".

## The change

- `floorSolver.js` `withFloorLetter`: `${name} ${letter}` for every name (the single-floor glue test is gone); the §6
  header comment says so.
- Re-spelt: `floorSolver.test.js`, `floorSolver.presets.test.js`, `floors.test.js`, `floorGroups.test.js` (its label
  regex), the in-app assertion in `regionGraphPanelTests.js` (`test_region_graph_sub_region_merged`: `floorRe` and the
  description), the comments in `floors.js` / `floorBoxLayer.js`, the user page and the developer page. The quoted rulings
  of region-graph-floor-rename-letters ("Floor 0A, Floor −1B", 03:38:16Z) are kept verbatim. Historical reports here stay.

## Gates (tip `ae21a5dc8a`; origin/main had not moved, so it is also the merge SHA)

- Bounded vitest: `frontend/modules/regionGraph/` 21 files, 303 / 303; the test-case readers (bundledTestCases,
  testDiscovery, testBatches, documentLibrary) 117 / 117; `derivedRuleTableFresh` 2 / 2; `check-procgen-docs` passed.
- JSUT push run `46162015169` success: suite 30808 passed, 0 failed (1482 files); slow 470 / 470 — the same as main
  `231ac906e2` (run `46140029654`): +0 files, +0 tests.
- unittests `46162015190` success.
- Test ALTTP Spoiler & Frontend Regression (TT) dispatch `46162116143` at the tip: all 8 jobs success. Every Region Graph
  row (`test_region_graph_*`, `region-map-*`) PASSED on both boots; the changed row `test_region_graph_sub_region_merged`
  2.6 s (fast) / 2.5 s (bundled).
- Headroom: `fast` 341.4 s of 600 (57 %) vs main median 337.6 s (+3.8 s); bundled `fast` 329.1 s (55 %) vs main median
  327.1 s (+2.0 s); medians over main runs `46147804953`, `46139641133`, `46120623005`. Under +20 s and 70 %: no repeat=8.
- Engine: closure ∩ diff = ∅ (`--print-engine-closure`, 43 files); engineMd5 `6c8cd75145bdf58d2eed7d7cc9e6b512` = origin/main's.
  0 gitlinks.
