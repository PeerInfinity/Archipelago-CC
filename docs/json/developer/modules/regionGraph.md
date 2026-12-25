# Region Graph Module

**Module ID:** `regionGraph`

**Purpose:** Provides an interactive visualization of the game world's region connectivity using Cytoscape.js. Displays regions as nodes and exits as edges, with real-time updates showing accessibility status, location counts, and player position.

## Key Files

- `frontend/modules/regionGraph/index.js` - Module entry point and registration
- `frontend/modules/regionGraph/regionGraphUI.js` - Main UI class managing the graph visualization
- `frontend/modules/regionGraph/graphDataManager.js` - Graph data structure and visual updates
- `frontend/modules/regionGraph/graphInteractionManager.js` - User interactions with graph nodes and edges
- `frontend/modules/regionGraph/navigationManager.js` - Player movement and pathfinding logic
- `frontend/modules/regionGraph/layoutControlsManager.js` - Control panel and layout editor management
- `frontend/modules/regionGraph/regionGraphLayoutEditor.js` - Graph layout editing functionality
- `frontend/modules/regionGraph/pathfinder.js` - Pathfinding algorithm implementation
- `frontend/modules/regionGraph/regionGraphOriginators.js` - The `source` / `originator` strings its dispatches carry
- `frontend/modules/regionGraph/nodeLook.js` - The `nodeLook` setting (`graph` | `map`; `map` takes effect only with `subRegionView` = `merged`) and its control's sync
- `frontend/modules/regionGraph/mapLookLayer.js` - `nodeLook` = `map`: draws each node as its Region Map cell (the Region Map's model, frames and `regionMap/regionMapCellDraw.js`) on one canvas under Cytoscape's; each map node gets a style bypass (a rectangle at its cell's aspect, body and label transparent); squares re-colour from `regionView/regionViewState.js`; `squareAtNode` lets a tap on a square run the location click
- `frontend/modules/regionGraph/layoutRun.js` - One layout run at a time: every panel layout starts through `startLayout` and a rebuild or new layout replaces a running one through `supersedeLayout`. A run SETTLES once, on its own `layoutstop` (after its last position change, animated or not): positions saved, location nodes and player re-seated, "Layout complete", `isLayoutRunning` cleared, the cy event `rg-layoutsettled`, `whenLayoutSettled(ui)` resolved. A superseded run never settles; `layoutRunOf(cy)` gives a reader holding only the cy (an in-app row) the same state
- `frontend/modules/regionGraph/directionLayout.js` - The Direction-aware layout, pure: the per-exit preferred direction (door tile ÷ level extent: the door's side, tilted by its place along the side), the per-edge preference (a merged node takes its members' exits), a deterministic vector-spring relaxation with a final overlap-free separation, the measures (overlaps, angle errors) and the three settings' schema entries (`directionStrength`, `directionSpacing`, `directionExits`); `layoutControlsManager.js` feeds it the graph as drawn (drawn sizes, the Region Map model from `mapLookLayer.js`'s `regionMapModel()`) and runs the result as a `preset` layout
- `frontend/modules/regionGraph/botPlanLayer.js` - The Playback Bot's planned path (slice bot-plan-path): the `showBotPlan` setting (boolean, default on), the pure `botPlanMarks(plan)` (which nodes / edges get `bot-plan` / `bot-plan-goal` / `bot-plan-unknown`, and the label suffixes ` ◎` / ` → ???` shown through a `label` style BYPASS on the node (the literal `botPlanLabel`: a `data(…)` mapper does not hold in a bypass) (class `bot-plan-label`; a bypass because the zoom-based label visibility appends `node.region` label rules after every stylesheet rule; under the map node look the suffix alone, with the look's `text-opacity: 0` lifted while marked); an unknown destination marks only the region it leaves), its Cytoscape styles (magenta `#ff4dd2`: a node is marked by an OUTLINE ring outside its bounds, never an underlay, which would tint the map look's cell art drawn under Cytoscape's canvas; edges are dashed with an underlay halo; after Loop's rules; `edge.in-path.bot-plan` keeps Loop's solid purple line), and `BotPlanLayer`: it stores the last `playbackBot:planUpdated` payload and draws it only on a visible panel with the setting on (a hidden panel draws once on its next show); a rebuild redraws it; Loop's path update and a snapshot re-append the suffixes. Loop's `in-path` / `path-single` / `path-multiple` classes and labels are never touched (`botPlanLayer.test.js` pins them)
- `frontend/modules/regionGraph/autoLayout.js` - Which layout runs by itself (region-graph-defaults-autolayout): the `useGridPositions` setting (boolean, default on), the pure `automaticLayoutChoice` (grid when used > Direction-aware when `directionLayoutSupported` and not picked > today's hierarchy / cose), and the page session's "the user picked a layout" flag (module-level, never persisted; set only by the Layout Preset change, Apply and Run Direction-aware layout listeners). `layoutControlsManager.runLayout()` asks it at its fresh-layout branch, so the automatic run IS the first layout, not a second one; `ui.lastAutoLayout` records the choice
- `frontend/modules/regionGraph/floorGroups.js` - The Direction-aware layout's Floor grouping (named Dungeon grouping until region-graph-floor-rename-letters), pure: the two settings' schema entries (`floorGrouping`: `none` | `soft` | `twoStep` | `twoStepBoxes`; `floorGroupStrength`), a node's floor group from the Region Map model's `groupOf` (no second grouping), `groupedDirectionLayout` (`none` = the same `directionLayout` call; `soft` = its `floorGroupPull` term; `twoStep` = each floor group alone, then the floor groups as rigid blocks: the same relaxation over the block graph sets their left-right order, then `stackByFloor` (region-graph-floor-stacking) puts each block in its floor's horizontal band, highest floor on top, `floorGap` apart, a range group at its range's midpoint rounded up, unreached at the bottom; fewer than 2 numbered floors: the relaxation's placement as is; `floorOrderCheck` counts the pairs on ordered floors sitting the wrong way up), and the measures (mixing, block overlaps, intruders). `floorBoxLayer.js` draws `twoStepBoxes`' boxes as a DOM overlay under the canvas, never a Cytoscape element
- `frontend/modules/regionGraph/floors.js` - The two-step values' FLOORS, pure: the `floorGap` setting's schema entry; a vertical link = a `down` / `up` link of the Region Map model's layout graph between two groups; its direction by the VECTOR rule (`stairOffset`: the stair's tile from its level's centre, `doorOffset`'s normalisation, none within 0.05 of the centre); the floor numbers and labels live in `floorSolver.js`. `floorGroups.js`' block step makes a block edge with a vertical link a floor link (its vertical directions, rest gap `floorGap`)
- `frontend/modules/regionGraph/floorSolver.js` - The floor NUMBERS, pure: a constraint solve over every link between two groups (`up` Δ ≥ +1, `down` Δ ≤ −1, `warp` |Δ| ≤ `DOORWAY_FLOOR_BOUND` = 1; a stair and its twin one connection). Difference constraints; min-cost flow by cycle-cancelling picks, lexicographically, the least total stair stretch (the admissible set, whose per-group intervals and min / max floor count it reports), the least doorway Σ|Δ|, the least span, then nearest-0 in sorted id order. A contradiction (negative cycle) drops the fewest connections; a group whose floor depends on the drop is ranged. Deterministic op budget (`SOLVE_BUDGET`) with a nearest-0 fallback. `floorLabels`: the floor ("Floor 0", "Floor +1", "Floor −2", a range "Floor −3 to −1", "Floor ?") then a letter per group sharing it (`floorLetter`: A … Z, AA, …; BFS order, A nearest the start; unreached by id), after a space in every form ("Floor −1 B", "Floor −3 to −1 A", "Floor ? A")

**Where state and actions live (region map step 2).** The renderer-agnostic answers are in `frontend/modules/regionView/`: `regionViewModel.js` (reachability, location states and counts, the interior and colour states, exit traversability, the one discovery hide/placeholder decision, the `displayRegionOf` fold) and `regionActions.js` (moves, the restart step, path edits, location checks, select/show publishes). `graphDataManager.js` turns those answers into Cytoscape classes and labels; `navigationManager.js` and `graphInteractionManager.js` supply the Region Graph's own handles (its `moduleDispatcher`, its event bus) and show the results (the status bar, the "No path" flash). The Region Graph does not use `regionView/regionViewState.js` for its own nodes; its trigger wiring in `regionGraphUI.js` is unchanged. The one exception is the `map` node look (`mapLookLayer.js`), which colours its squares from a view state of its own, created only while that look is on. Equivalence instrument: `scripts/dev/region-graph-class-snapshot.mjs`.

## Responsibilities

- **Graph Visualization:** Renders interactive graph using Cytoscape.js with dynamic loading of library files
- **Region Display:** Shows regions as nodes with customizable labels and location counts (checked/accessible/inaccessible/total)
- **Exit Visualization:** Displays region connections as directional edges with support for bidirectional exits
- **Accessibility Coloring:** Updates node and edge colors based on real-time reachability status
- **Location Nodes:** Dynamically creates location nodes positioned around region nodes with zoom-based visibility
- **Hub Detection:** Identifies and styles hub regions (high-degree nodes) for better layout
- **Player Positioning:** Tracks and displays player location as a marker node on the graph
- **Path Visualization:** Highlights the current player path with visual indicators
- **Discovery Mode Integration:** Hides undiscovered regions/locations/exits with "???" placeholders
- **Layout Management:** Supports COSE-based layout algorithm with reset, re-layout, and position saving
- **Control Panel:** Provides UI controls for location visibility, player movement, and settings

## Events Published

| Event | Description |
|-------|-------------|
| `ui:activatePanel` | Activates the Region Graph panel |
| `ui:navigateToRegion` | Navigates to a specific region in the panel |
| `user:regionMove` | User attempts to move player to a region |
| `user:locationCheck` | User checks a location |
| `regionView:regionClicked` / `regionView:locationClicked` | Every region / location click, `{ panelId: 'regionGraph', regionName, locationName? }`, before the click actions (CA-S4). A click on an overlay card's body publishes it too, once. They are the only click events the Graph publishes: CA-S5 retired `regionGraph:nodeSelected` |
| `ui:navigateToLocation` | The Regions panel's `regions.scrollTo` click action, on this bus |

## Events Subscribed To

| Event | Handler |
|-------|---------|
| `stateManager:snapshotUpdated` | Updates graph accessibility coloring when game state changes |
| `stateManager:rulesLoaded` | Loads graph data when new rules are loaded |
| `stateManager:ready` | Ensures graph is loaded once state manager is ready |
| `gameState:regionChanged` | Updates player location marker |
| `gameState:pathUpdated` | Updates path highlighting |
| `playbackBot:planUpdated` | Stores the Playback Bot's plan and draws it (`botPlanLayer.js`; only while the panel is visible and `showBotPlan` is on). A panel mounted later reads the current one through `playbackBot.getPlan` |
| `discovery:modeChanged` | Toggles discovery mode filtering |
| `discovery:settingsChanged` | Updates discovery display settings |
| `discovery:changed` | Updates graph visibility when discovery state changes |
| `app:readyForUiDataLoad` | Triggers initial Cytoscape library loading |

## Public Functions

- `viewRegions(names)`: fit the view to these regions: to the box they share, or else to their nodes. A panel that is hidden, or whose layout is still running, does it once it can (`regionsView.js`); the player's own touch, a centring, or leaving the tab drops the wish. Used by the Action Nodes panel's **View in Region Graph**.

## Dependencies & Interactions

- **`stateManager`:** Uses `getStaticData()` for region/exit definitions, `getLatestStateSnapshot()` for current state
- **`settingsManager`:** Loads and saves display settings and location visibility
- **`eventBus`:** Primary communication mechanism with other modules
- **`discoveryStateSingleton`:** Queries discovery state for regions, locations, and exits
- **`gameState`:** Gets current player location and path data
- **`Cytoscape.js`:** External graph visualization library (dynamically loaded)
- **`ruleEngine`:** Evaluates location and exit access rules (through `regionView/regionViewModel.js`)
- **`regionView`:** The shared view model and actions (see Key Files)
- **`commonUI`:** Shared UI utilities

## Features

### Layout Management

The module supports multiple layout features:
- The automatic choice on load (`autoLayout.js`): Procgen Grid when the world has `grid_cell` and `useGridPositions` is on; else the Direction-aware layout when `directionLayoutSupported` (≥ 1 exit with a direction under the current Exits used) and the user has not picked a layout this page session; else COSE / the hierarchy layout
- The Direction-aware layout (`directionLayout.js`): each neighbour placed towards its exit's door side, as a soft preference (vector springs), with Strength / Spacing / Exits used settings; deterministic (node ids sorted, no random, no clock) and overlap-free at the drawn size
- Floor grouping (`floorGroups.js`): keeps each Region Map group (a floor group) together in the Direction-aware layout, in four ways chosen by `floorGrouping`; inert (the same positions as `none`) when no drawn edge joins two groups
- Floors (`floors.js`): in `twoStep` / `twoStepBoxes`, stairs and pits between groups are floor links (their direction orders the blocks within a band; the bands are stacked by floor, `floorGap` apart) and each box is labelled by its floor number from the start's group (the constraint solve, `floorSolver.js`); `none` / `soft` never read them
- Manual node dragging with position persistence
- Layout reset and re-layout functions
- "Layout complete" (and `isLayoutRunning = false`) means the nodes have stopped moving: `layoutRun.js` settles a run on its own `layoutstop`, never on another layout's, and nothing moves after it
- Export layout positions as JSON
- A hidden panel (`whenVisible`, `flushHiddenWork` in `regionGraphUI.js`) puts off its rebuilds (a world load, a discovery setting, the first snapshot of a world it does not draw yet), its re-layouts and the recolouring on a discovery, and does each once on its next show, from the state of then. While it still draws the world before the loaded one, it ignores the loaded world's snapshots, moves and paths (`drawsAnotherWorld`)

### Discovery Mode

When discovery mode is enabled:
- Undiscovered regions show as "???"
- Undiscovered exits are hidden or shown as dashed lines
- Location counts only reflect discovered locations
- Regions become visible when entered by the player

### Location Display

Locations can be displayed as small nodes around their parent region:
- Visibility controlled by zoom level
- Color indicates accessibility status
- Click to check/uncheck locations
- Grouped in a ring pattern around the region node
