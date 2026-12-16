# Region Graph: new defaults, and the Direction-aware layout running by itself

Slice `region-graph-defaults-autolayout` (2026-11-30), cut at `1e1d62594e`, merged with origin/main `ca489c80b2`.
Shots and measurements: [`defaults-autolayout-shots/`](defaults-autolayout-shots/) (`measurements.json` holds every number below).

## The rulings (session 84c8ab35)

- **2026-11-30T02:26:21.441Z:** *"I want “Merged into one node per region” to be the default setting for “Draw as”. I want “Region
  map cells” to be the default setting for “Node look”. I want “All doors” to be the default for “Exits used”. I want “Soft pull
  together” to be the default for “Floor grouping”. I would also like “Run Direction-aware layout” to run automatically, if the
  currently loaded data has the information required for it."*
- **2026-11-30T02:39:23.575Z** (AskUserQuestion), when it runs: **"On load, unless I chose"**.
- **2026-11-30T02:51:17.038Z** (AskUserQuestion, a world with grid positions AND door directions): *"I want an option for whether the
  region graph uses the grid positions or ignores them. I want the default to be using the grid positions, when they exist."*
- **2026-11-28T03:38:16.825Z:** *"There are currently no users. There is no need to worry about backwards compatibility for the
  saves."* So there is no migration: a value someone saved is kept.

## What the user sees

When a world opens in the Region Graph, it now shows one node per region, each drawn as its Region Map cell (the level art, with
the location squares coloured by state). On a world with door directions (Seedling, generated worlds, mazes), those nodes are
placed by the Direction-aware layout, which runs by itself and uses all doors and the soft floor pull. The status line under
**Run Direction-aware layout** begins "Ran automatically (this world has N exit directions)". On seedling_playthrough the line reads
"Ran automatically (this world has 316 exit directions): 116 nodes in 196 ms, 0 overlaps, mean direction error 39°, 16/83 nodes mixed".

Once the user picks a layout in the page session, the automatic run stops, on this world and on any world loaded after it. A pick
is a **Layout Preset** change, **Apply**, or **Run Direction-aware layout**. Reloading the page starts afresh, and nothing about the
pick is saved. **Re-layout** is not a pick: it runs the automatic choice again.

**Use grid positions** is a new checkbox under the Layout Editor, on by default, with a hint. While it is on, a generated world with
`grid_cell` positions keeps today's Procgen Grid layout, and the automatic run does not fire there. Turned off, the grid is ignored:
the Direction-aware layout runs if the world has directions; otherwise the world gets today's non-grid choice (cose, or the hierarchy
layout on a DAG). Changing it re-runs the automatic choice unless the user has picked a layout, and changing it is not a pick.

| Shot | |
|---|---|
| [seedling_playthrough-before.png](defaults-autolayout-shots/seedling_playthrough-before.png) | origin/main, fresh load: 307 separate graph nodes, cose |
| [seedling_playthrough-after.png](defaults-autolayout-shots/seedling_playthrough-after.png) | this branch, fresh load: 116 nodes (60 merged), Region Map cells, Direction-aware run by itself, 0 overlapping cells |
| [alttp-before.png](defaults-autolayout-shots/alttp-before.png) / [alttp-after.png](defaults-autolayout-shots/alttp-after.png) | A Link to the Past, before / after |
| [controls.png](defaults-autolayout-shots/controls.png) | the Controls: Use grid positions + hint, the Direction-aware section at its new defaults and the "Ran automatically" line, Draw as / Node look |
| [phone-390-after.png](defaults-autolayout-shots/phone-390-after.png) | 390 × 844 phone, seedling_playthrough after: the same automatic layout, no horizontal scroll |

"Before" is served by origin/main's own frontend: a copy of this tree's frontend, with every file this branch changed put back to
origin/main's version, served on a second port. Writing the old settings in this branch's page would not reproduce it, because the
panel builds at boot, before a page script can run.

### ⚑ A non-direction world (alttp) is somewhat worse than before

A Link to the Past has no door positions and no sub-regions. "Merged" draws exactly what "Separate" did (239 nodes), and the layout
is today's cose, unchanged; the automatic run correctly does not fire (supported = false). The difference is the **Node look**:
- **Before:** each region was a coloured dot.
- **Now:** each region is a small plain dark rectangle (alttp has no level art) carrying its location squares. A region shows
  red/green squares, or an empty blue-grey outline when it has no locations.

It is legible but busier. cose spaced the nodes for the old ellipses, and the cells are larger, so **7 pairs of cells overlap**
(0 before; `drawnBoxOverlaps` in `measurements.json`). This is flagged as a follow-up below. It is not changed here, because the
look is the user's chosen default.

## The "supported" rule

`directionLayoutSupported({sidecars, model, tileOf, exits})` (`directionLayout.js`) is true when **at least one** rules exit has a
direction under the Exits-used filter the run will use: `exitDirections(...).counts.withDirection > 0`. It is false when there is
no Region Map model, no sidecars or no `tileOf`.

The threshold is one exit because with none, `edgePreferences` is empty and the Direction-aware layout *is* the plain spring layout:
the strength term has nothing to act on, so running it by itself would only swap today's layout for another one with no
directions. One direction is enough for at least one edge to have a side to aim for.

Measured over the frozen fixtures (`defaultsAutolayout.test.js` § 2):

| World | Grid positions | with direction, Exits used = all | border only | supported (all) | automatic choice at the defaults |
|---|---|---|---|---|---|
| seedling_playthrough | no | 316 / 320 exits | 208 | **yes** | Direction-aware |
| seedling_playthrough_maze | no | 318 / 322 | 208 | **yes** | Direction-aware |
| seedling_generated_room (generated Seedling) | yes (5) | 4 / 8 | 4 | **yes** | Procgen Grid (Direction-aware with the grid off) |
| procgen_maze (generated procgen) | yes (11) | 22 / 22 | 22 | **yes** | Procgen Grid (Direction-aware with the grid off) |
| alttp | no | 0 / 0 (no sidecars) | 0 | no | today's (cose) |
| noiz2sa_substrate_test | yes (4) | 0 / 4 | 0 | no | Procgen Grid (cose / hierarchy with the grid off) |

Also measured live (not pinned): adventure has no sidecars, so it is not supported; procgen_topdown has 16/16 exits with a direction
and grid positions.

## How it is built

- **Defaults:** the schema `default` only (`subRegionGroups.js`, `nodeLook.js`, `directionLayout.js`, `floorGroups.js`). No
  settings file sets these keys, and there is no migration.
- **`autoLayout.js`** holds:
  - the `useGridPositions` setting: boolean, default `true`, registered in `index.js`;
  - the pure `automaticLayoutChoice({hasGrid, useGrid, supported, picked})`, which returns grid when the grid is used, else
    Direction-aware when supported and not picked, else today's choice;
  - the page session's pick flag (module-level, never persisted). It is set only by three DOM listeners: the Layout Preset select's
    change and Apply (`regionGraphLayoutEditor.js`), and Run Direction-aware layout (`layoutControlsManager.js`).
- **When it fires:** `layoutControlsManager.runLayout()` asks for the choice at its *fresh-layout* branch. That is a build with no
  saved positions for the view, or the forced re-layout of a new rules load. So the automatic run **is** the first layout, not a
  second one after it.
  - It calls `runDirectionLayout({auto: true})`, which writes the "Ran automatically" line and `report.auto`.
  - `ui.lastAutoLayout` records the choice, its inputs and `decideMs`.
  - With no support, the path is today's code, unchanged: grid, else hierarchy / cose.
- **Supporting changes:**
  - A Use grid positions write supersedes a layout that is still animating; without that, `runLayout` would be a no-op.
  - The late raw-rules catch-up (`regionGraphUI.js`) re-lays out only when the automatic choice changed.

### Timing (seedling_playthrough, desktop, 5 fresh contexts each)

The panel builds at boot (hidden), so the measured span is the page load to the panel's first **settled** layout
(`layoutRunOf(cy).settled >= 1`):

| | median | samples (ms) |
|---|---|---|
| origin/main (separate, graph, cose; 307 nodes) | 36,711 ms | 36618, 36147, 36711, 38084, 38161 |
| this branch (merged, map, automatic Direction-aware; 116 nodes) | 31,856 ms | 30800, 31992, 31083, 31856, 32180 |

The automatic run costs **215 ms** of layout (`totalMs`) plus **5 ms** to decide. The first settled layout comes **4.9 s sooner**
than before, because the merged view draws 116 nodes instead of 307. The run does not block the load: it replaces the layout the
load would have run anyway. The cap was +1 s.

## A hidden panel does no work (⚖ js-25 / archipelago-cc-23, 2026-11-30)

The Region Graph panel stays mounted when another tab of its stack is shown, or after its own rows, so on main it rebuilt and
laid out on every world load even while hidden. The new defaults made that rebuild heavier: the merged build, the map look and the
automatic layout. That cost the fast batch about +25 s in rows that never look at the graph, and it costs a user the same on
every world load.

Now, while the panel's container has no size (a background tab), four kinds of change only record their work
(`regionGraphUI.whenVisible`):
- a world load;
- a settings change that rebuilds;
- a Node look change;
- a layout-setting change (Direction-aware, Use grid positions).

The next show runs the recorded work once (`flushHiddenWork`; a rebuild supersedes the rest), with the same automatic choice:
the pick, Use grid positions, `directionLayoutSupported`. A "Centre the Region Graph on it" still applies on show. A visible
panel works exactly as before.

**Proof:**
- `defaultsAutolayout.test.js` § 6 pins the defer and flush logic.
- In-app, `test_region_graph_defaults_autolayout` loads its world with the panel hidden behind a sibling tab: 0 rebuilds,
  0 layouts, and the map look model unchanged. Shown, it does ONE rebuild and ONE layout.

**First show after a hidden seedling_playthrough load** (3 samples): 2.5–2.7 s from the tab click to the settled
Direction-aware layout, including its 1 s animation. The automatic layout is about 200 ms and the map model about 25 ms;
0 layouts ran while hidden.

## Headroom (the fast batch; main's median of its last 3 = 334.2 s: 328.4 / 334.2 / 341.5)

| tip | fast | Δ vs main |
|---|---|---|
| a58f681cd4 (before (b); first version of the new row, 4 world loads) | 364.0, re-sample 369.2 s | +29.8 / +35.0 |
| 0fe41ec4b0 (new row cut to 1 load) | 373.8 s | +39.6 |
| a8b98e7e91 ((b) + click_default's state) | 332.6 s and 358.5 s | −1.6 / +24.3 |
| **d6d4af4e7a** (+ data_loading's settle wait removed; the gated tip) | **339.2 s and 352.5 s** (runs 46367511296, 46367514297) | **+5.0 / +18.3, median +11.7** |

repeat=8 (solo rows, CI), median Δ vs main ca489c80b2:

| Row | at 0fe41ec4b0 (before (b)) | at a8b98e7e91 |
|---|---|---|
| maze-seedling-art-static-room | +2.5 s (n=8) | |
| rule-converter-exact-mode-round-trips | +1.65 s (n=8) | |
| seedling-playthrough-maze-l15-level-world | +1.85 s | |
| mana-depletion-flag-jta | +0.2 s | |
| test_region_graph_click_default | +0.8 s | +5.0 s (6.3 → 11.3) |
| test_graph_data_loading | | +2.5 s (4.0 → 6.5) |
| test_region_graph_sub_region_merged | | +1.0 s |
| test_region_graph_sub_region_nested | | +0.8 s |
| test_region_graph_defaults_autolayout (new) | | 5.4 s |

At a8b98e7e91 the non-Region Graph spread is gone: sample A's rows sum to 332.0 s against main's 327.9 s.

What remains is in the Region Graph rows. A later commit removed the data-loading row's settle wait.
`test_region_graph_click_default` loads ALTTP because the click actions need a world with accessible neighbours, then restores
the previous world because its tap moves the player. It sets the graph node look for the ALTTP load, and restores the world
before the settings. It is still +5 s in CI after the merged row. Locally a CPU profile of that sequence shows Cytoscape's
style/render frames up from 7.7 s (main) to 9.6 s (branch); the cause is not isolated.

## JSUT (attributed file by file against main's run 46335519355, ca489c80b2: 1499 files / 31033 tests)

At a8b98e7e91 (run 46361142413): 1500 / 31057, 0 failed, **+1 file / +24 tests**:
- `regionGraph/defaultsAutolayout.test.js`: +1 file / +23 tests;
- `regionView/nodeSelectedRetired.test.js`: +1 test (it enumerates the registered in-app rows; one was added).

⚠ **A gitlink revert, found and fixed.** At a58f681cd4 a `git commit -a` staged the worktree's stale `frontend/modules/shared`
checkout (b0b54c6, from before the merge) and so reverted origin/main's shared bump to 25e7034 (js-helpers-removal). It showed
only as JSUT +1 file / +4 tests (`shared/gameLogic/soe/soeLogic.test.js` came back). The shared gitlink is restored to
25e7034, and `git diff --raw origin/main...<tip> | grep 160000` is empty.

## Pins moved (old → new)

- `directionLayout.test.js`:
  - `DIRECTION_EXITS_SCHEMA.default` border → all;
  - `normaliseDirectionSettings()` / an unknown value: exits border → all;
  - the panel reads exits border → all.
- `floorGroups.test.js`:
  - `normaliseGroupingSettings()` / an unknown value: none → soft;
  - `loadGroupingSettings()` ×3: none → soft;
  - § 1 "the default call is `none`'s digest" → "the default call is soft + all". That digest differs from `none`'s on the Seedling
    worlds, and is **equal** on alttp and procgen_maze, which are inert.
- `nodeLook.test.js`: the default graph → map; an unknown value reads map.
- `subRegionView.merged.test.js`, `subRegionView.collapsible.test.js`: default separate → merged; an unknown value reads merged.
- `subRegionView.nested.test.js`: schema default separate → merged; the panel reads merged; an unknown value reads merged.
- In-app `test_region_graph_sub_region_nested`, `test_region_graph_sub_region_merged`: the "starts at the schema default separate"
  check → the row SETS separate (+ graph); "restored" now = the schema default (merged, and the map look back).

## Rows that now set their own state

Each of these read the schema defaults without setting them. Each now sets the settings it was pinned at.

| Row | Sets |
|---|---|
| `directionLayout.test.js` § 3 determinism, § 5, § 6 (`layout()`, `AS_BUILT`) | exits `border`, grouping `none` |
| `floorGroups.test.js` (`run()`, § 5 determinism) | exits `border` |
| `floors.test.js` (`S()`) | exits `border` |
| `nodeLook.test.js` graph-identity, merged | look `graph` |
| `subRegionView.identity.test.js` | view `separate` |
| `mazeRoom/mazeRegionMapHooks.test.js` § 4 | exits `border`. It also now pins that `all` counts every door with an offset |
| In-app `test_region_graph_sub_region_nested` | view `separate` |
| In-app `test_region_graph_sub_region_merged` | view `separate` and look `graph`; during its Floor-grouping writes the drawn preset reads as none, so a write never re-runs an automatic Direction-aware layout mid-step |
| In-app `test_node_selection` | look `graph` (session-only). In the map look, a tap on a node's centre can land on a location square, which by design runs the location click |

The in-app helper `graphShowsWorld` now counts a merged node's members, so "the graph shows the world" holds in the default view.

## Proof

- **Vitest** `defaultsAutolayout.test.js` (20 rows, frozen rules + atlases):
  - the four defaults and the new setting;
  - `directionLayoutSupported` per fixture, and the threshold;
  - the choice table;
  - the pick is held once per page session, and only the three DOM listeners set it;
  - one automatic run on a fresh seedling_playthrough load (merged, map, all, soft, 0 overlaps), with the drawn positions equal to
    the layout's and the same digest twice (`984c89e725479e50`);
  - no run on alttp, none after a pick; a second load runs again; Re-layout is not a pick;
  - Use grid positions on a grid + directions world and on a grid-only one, and its re-run.
- Two new frozen fixtures in `fixtures/sub-region-view/`: `seedling_generated_room` and `noiz2sa_substrate_test`.
- **In-app** (both boots, all 25 Region Graph + Region Map rows green):
  - `test_region_graph_sub_region_nested` checks, on its own fresh seedling_atlas load (no extra load), the four defaults and
    the automatic run: the status line, and the settled positions are that layout's within 2 px.
  - The new row `test_region_graph_defaults_autolayout` (fast batch) makes ONE small world load, seedling_generated_room, with the
    panel HIDDEN: 0 rebuilds, 0 layouts, no map-look model; then shown: ONE rebuild and ONE layout. It also checks
    Use grid positions on → Procgen Grid, off → Direction-aware by itself and not a pick. Then a Layout Preset change is a pick,
    after which Re-layout leaves the Direction-aware layout out, and switching back on re-runs nothing.
  - `test_graph_data_loading` checks alttp at the new defaults with today's layout.
  - `test_region_graph_click_default` sets the graph node look for its ALTTP load (session-only), and restores the world before
    the settings.
  - seedling_playthrough's own fresh load is proved by the frozen vitest row and the shots, not in-app: its 307 regions would
    cost far more than the 1 s cap.
  - ⚑ A first version of the new row did four world loads (5.8 s in CI, over the cap). It was cut to this one.
- **Census:** no row moves. `frontend/settings/settings.schema.json` and the storage census list no Region Graph keys; the settings
  live in the module's registered schema.

## Follow-ups

1. **alttp with the map look:** 7 overlapping cells (0 before). **RULED**, the maintainer, 2026-11-30T03:58:42.039Z (AskUserQuestion):
   **"Dots where no art"**: draw the old graph dots for worlds that have no Region Map art, and Region Map cells only where there
   is art; the setting keeps saying Region Map cells. This is a small follow-up slice after this one lands, and is not in it.
2. The graph fits into the left third of a maximised desktop panel, before and after alike. This is pre-existing (the fit runs
   before the maximise).
3. **`test_region_graph_click_default` is +5 s in CI, UNEXPLAINED** (repeat=8 at a8b98e7e91: 6.3 → 11.3 s, after the merged
   row). Already ruled out: the map look (the row uses the graph look), the painter's bake queue (empty), and a second Cytoscape
   instance (only one: 11 nodes, not animating). A local CPU profile of the merged → click_default sequence shows Cytoscape's
   style/render frames at 9.6 s against 7.7 s on main. Follow-up slice: find what leaves that render work behind.
4. Phone: two `SecurityError` (a cross-origin frame) page errors on load. They are pre-existing: origin/main throws the same two.
