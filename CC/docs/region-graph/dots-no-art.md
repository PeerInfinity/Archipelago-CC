# Region Graph: Region Map cells only where there is art

Slice `region-graph-dots-no-art` (2026-11-30), cut at origin/main `ccb37d1543` (still origin/main at the packet: no merge needed).
Shots and measurements: [`dots-no-art-shots/`](dots-no-art-shots/) (`measurements-<world>.json` holds every number below).

## The ruling (session 84c8ab35)

- **2026-11-30T03:58:42.039Z** (AskUserQuestion). The question: with the new defaults, A Link to the Past (no map art) draws its
  regions as small plain rectangles instead of the old dots, and they overlap. The user picked **"Dots where no art"**: *"Use the
  old graph dots for worlds that have no Region Map art, and Region Map cells only where there is art. The setting still says
  Region Map cells."* (Not "Space for the cells", not "Leave it".)
- Mixed worlds, **per node** (the planner, archipelago-cc-23, on this slice's handshake): the ruling's own words are "Region Map
  cells only where there is art". A node whose region has art is a cell; a node without art in the same world is the graph's own
  node. An all-art world is unchanged.

## What the user sees

- **A world with no Region Map art** (A Link to the Past, and every classic world): with Node look = Region map cells, the
  regions are the graph's old coloured dots again, laid out exactly as with Node look = Graph nodes. The select still reads
  **Region Map cells**, and a line under it says **"This world has no Region Map art: drawing graph nodes"**.
- **A world where every region has art** (Seedling, mazes, procgen worlds): no change. No hint.
- **A mixed world** (some levels with a painter, some without: the omsi, jta, mystery and cloudberry test worlds): the levels
  with art are cells, the others are graph nodes. The hint reads **"Regions without Region Map art draw as graph nodes"**.
- Outside Draw as = Merged, the old hint ("Region Map cells need Draw as: Merged into one node per region") is shown, as before.

| Shot | What it shows |
|---|---|
| [alttp-before.png](dots-no-art-shots/alttp-before.png) | origin/main, fresh load: 238 plain cells, **12 overlapping pairs** |
| [alttp-after.png](dots-no-art-shots/alttp-after.png) | this branch: 239 graph nodes, no map canvas, **0 overlapping pairs** |
| [controls-alttp-after.png](dots-no-art-shots/controls-alttp-after.png) | the Controls: Node look still "Region Map cells", the no-art hint under it |
| [seedling_playthrough-before.png](dots-no-art-shots/seedling_playthrough-before.png) / [after](dots-no-art-shots/seedling_playthrough-after.png) | unchanged: 115 cells painted both sides, the same settled positions (digest `8708495c421dc2f9` both), 0 overlaps |
| [omsi_substrate_test-before.png](dots-no-art-shots/omsi_substrate_test-before.png) / [after](dots-no-art-shots/omsi_substrate_test-after.png) | mixed, every region discovered: before 3 cells (the omsi level a plain box); after 2 maze cells and the omsi level `region 1 1` a graph node; same positions (digest `ad8b39fbf051f66b`), 0 overlaps both |
| [phone-390-alttp-after.png](dots-no-art-shots/phone-390-alttp-after.png) | 390 × 844 phone, alttp: graph nodes, the hint, no horizontal scroll |

The defaults slice measured 7 overlapping pairs for alttp at the map look; this run measured 12 at the base (a different cose
run; the difference was not investigated). After: 0, as with the graph look.

## How "has art" is decided (measured, not assumed)

A Region Map cell has art when the Region Map would paint it with a substrate painter: its model cell (`buildRegionMapModel`) has a
`region` (a sidecar `playable_payload` that its substrate did not refuse) **and** `compositeMapPainterFor(cell.region)` names a
painter. That is the same test `regionMapCellDraw.js` `drawCellArt` counts as `stats.art`. Today the painters are `maze`,
`text_adventure`, `flash_seedling` and `flash_seedling_gen`; `omsi`, `jta`, `mystery`, `cloudberry`, `noiz2sa`, `bounce` and
`action_nodes` register none.

- `mapLookLayer.js` `artCoverage()`: once per rules document and player → `none` / `mixed` / `all`, with the cells' art keys.
- **The cheap path:** when no sidecar of the player names a painter substrate (`sidecarsMayHaveArt`), the answer is `none` and
  the Region Map model is **not built**. ALTTP has no `preset_sidecars`: in-app, its `modelBuilds` reads 0.
- The automatic layout's support check (`layoutControlsManager.directionSupport`) used to build the model to learn that a world
  with no sidecar exits has no door directions. It now answers that from the sidecars, so ALTTP never builds the model at all.
- With `none`, the map look layer stays OFF (no canvas, no view, no listener, no bypass): the nodes are byte-identical to the
  graph look's. With `mixed`, only the art keys get a cell and a bypass.
- The in-app rows reached the panel's `ui` through the map canvas, which an art-less world no longer has. The panel now hangs
  itself on its root element (`rootElement.regionGraphUI`), and `graphUi()` reads that.

## Census: committed presets (measured at `ccb37d1543`, not pinned)

Every `frontend/presets/**/_rules.json` × player, with the real substrate registry (a throwaway vitest scan, not committed):
**234** rows (16 of them are the multiworld's `_P<n>` split files, repeating the combined file's rows).

| Art coverage | Rows |
|---|---|
| none (ALTTP and every classic world, e.g. alttp: 238 cells, 0 art) | **188** |
| all (seedling_playthrough 115/115, procgen_maze, procgen_topdown, seedling_er, …) | **38** |
| mixed | **8** |

The 8 mixed: `cloudberry_maze_mix_worldgen` (2 of 5 cells with art), `jta_mixed_test` (1/2), `mystery_street_test` (1/2), and
`omsi_randomized_test` (2/3), `omsi_region_split_test` (2/4), `omsi_scaled_test` (2/3), `omsi_schedule_test` (2/3),
`omsi_substrate_test` (2/3). In each, the cells without art are the non-painter substrate levels. Menu has no Region Map cell in these worlds, so it was a
graph node at the base already (see the omsi shots).

## Proof

- **Vitest over frozen fixtures** (`dotsNoArt.test.js`; a new frozen fixture `omsi_substrate_test`, from the preset at the base):
  seedling_playthrough → every framed node keeps its cell, coverage `all`, no hint; alttp → layer off, element set + every
  bypass + every drawn size equal to the graph look's (so no overlap the graph look does not have), `modelBuilds` 0 including
  the support check, `ui.nodeLook` and the select still `map`, the no-art hint; omsi_substrate_test → cells on `region_0_0` and
  `region_1_0` only, every other node equal to the graph look's, the mixed hint; outside merged the "needs Merged" hint wins;
  the cheap check and the coverage/hint tables. `nodeLook.test.js`'s alttp row ("every region draws as a generic cell") pinned
  the old behaviour and now pins the ruled one.
- **In-app:** `test_graph_data_loading` (its ALTTP load, on push in `fast`) now also reads: art `none`, map look off, 0 cells, no
  map canvas, model builds 0, the select `map`, the hint text.
- Bounded vitest: `frontend/modules/regionGraph/` + `mazeRoom/mazeRegionMapHooks.test.js` + `regionView/` (every test importing a
  touched file): 38 files, 544 tests, 0 failed.

## `test_region_graph_click_default` (the defaults slice's follow-up 3)

CI, `test-substrates-repeat.yml`, `-f test=test_region_graph_click_default -f repeat=8`, solo:

| | base `ccb37d1543` | tip `633ed19907` | Δ median |
|---|---|---|---|
| unbundled | run 46494627284: 3.7–4.5 s, median 4.3 s | run 46494637956: 4.5–4.9 s, median 4.65 s | +0.35 s (noise) |
| bundled | run 46494632891: 5.8–6.1 s, median 5.95 s | run 46494643436: 5.3–5.9 s, median 5.35 s | −0.6 s |

Locally, the five Region Graph rows in sequence (`test_graph_data_loading` … `click_default`), one sample each: click_default
**20.3 s at the base, 21.7 s at the tip**, against ~4.5 s solo. **The row's extra cost is not in the node look** (the row already
set the graph look at the base, and the base pays it too): it comes from running after the earlier rows. Follow-up 3 stays open
and is not chased here.

## Gates

Code tip **`018975d132`** (this report's commit after it is docs only). origin/main is still the base `ccb37d1543`: no merge, so
the tip is the merge SHA. Train 259 (`bot-plan-path`) had not landed: not merged here (js-26 merge-trees against it).

- **JSUT** run 46499439934 at `018975d132`: green on attempt 2. Vitest suite 1507 files / 31151 tests, 0 failed, against the
  base's 1506 / 31146 (run at `ccb37d1543`): **+1 file / +5 tests, 0 failed**; slow battery 41/469. Attempt 1 failed in one
  browser gate, `seedling-editor-export` ("the SAME view exported twice is BYTE-IDENTICAL": two different frames). That is a
  Seedling editor export check, outside this diff; the same job was green at `633ed19907` (same frontend), it has flaked
  before, and the failed job passed on re-run.
- **unittests** run 46499439951 at `018975d132`: success.
- **TT** (`test-templates.yml`, dispatched) run 46499459624 at `018975d132`, job by job: ALTTP Spoiler & Frontend Regression ✓,
  fast ✓, fast (bundled boot) ✓, playback-bot ✓, seedling-js ✓, seedling-js-solver ✓, seedling-wasm ✓, apworld ✓, On-push
  substrate batches ✓.
- **tutorials-tracker** (`test-substrates-manual.yml -f batch=tutorials-tracker`) run 46499464208 at `018975d132`: success.
- **Headroom, `fast`:** tip 344.5 s of 600 s (57 %); main's last 3 TT runs 345.2 s (`ccb37d1543`, 46486059207), 341.2 s
  (`d78f5780df`, 46467691446) and 317.6 s (`89af6d7559`, 46420900177), median 341.2 s → **+3.3 s**, under the +20 s / 70 %
  stop; no re-sample needed. Per row in that fast run, one sample each, base → tip: `test_graph_data_loading` 3.7 → 3.6 s,
  `test_region_graph_sub_region_merged` 3.5 → 3.5 s, `test_region_graph_click_default` 7.6 → 10.6 s. The repeat=8 solo
  attribution above puts click_default's Δ at +0.35 s (≤ 0.5 s = noise).
- **Closure:** `node scripts/procgen/seedlingDerivedRuleTable.js --print-engine-closure` at the tip: 42 files, closure ∩ diff = ∅;
  engineMd5 `6c8cd75145bdf58d2eed7d7cc9e6b512` (no closure file changed, so it is origin/main's).
- 0 gitlinks; nothing under `CC/docs/cloud-reports/`, root `cloud-report-*.md` or `fuzz_output/`; no tracked file cites the gitignored plans tree.
- Lab-owned `procgenCore/mapCamera.js`, `regionLayout.js`, `regionLayoutResolve.js`: not touched.

## Follow-ups

1. **Follow-up 3 stays open** (above): click_default is ~4.5 s solo and ~20 s after the four rows before it, at the base too.
2. **The shot script's stall:** in one browser sequence, the scenario after the seedling_playthrough pair never reported its first
   settled layout (twice: once at the tip, once at the base, with a fresh browser per scenario too); every world settles in ~1.5 s
   on its own. The script now runs one world per invocation. Not investigated further.
3. The 2 `SecurityError` page errors on the phone are the pre-existing cross-origin frame ones (the defaults slice's follow-up 4).
