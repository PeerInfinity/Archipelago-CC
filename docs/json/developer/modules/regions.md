### Module: `Regions`

- **ID:** `regions`
- **Purpose:** Displays the game world organized by its regions. It serves as the primary tool for exploring the game's map, understanding connections between regions, and analyzing the requirements to traverse them.

---

#### Key Files

- `frontend/modules/regions/index.js`: The module's entry point for registration.
- `frontend/modules/regions/regionUI.js`: The UI class that renders the panel, including the collapsible region blocks and their contents.
- `frontend/modules/regions/levelFold.js`: Pure functions for "Whole regions": which regions are parts of one level, and how the list and the path fold.
- `frontend/modules/regions/regionBlockBuilder.js`: Builds one block, of a region or of a whole level.

#### Responsibilities

- **Render Region Hierarchy:** Displays the game's regions as a list of collapsible blocks. By default, it shows a "path view," starting with the "Menu" region and adding new regions as the user navigates through exits. An option to "Show All Regions" is available to display every region at once.
- **Display Region Contents:** Inside each region block, it lists all of the **exits** leading out of that region and all of the **locations** contained within it.
- **Show Real-Time Accessibility:**
  - The region header is color-coded to indicate if the region is currently reachable.
  - Each exit and location listed is also styled to show its individual accessibility status based on the current game state.
- **Visualize Rules:** It uses `commonUI` to render the detailed logic trees for each exit and location, allowing the user to see precisely why an element is or isn't accessible.
- **Enable Navigation:** Each exit has a "Move" button. In the default path view, clicking this button collapses the current region and appends the destination region to the bottom of the view, simulating movement through the world.
- **Path Analysis Integration:** Each region block contains an **"Analyze Paths"** button. Clicking this invokes the `Path Analyzer` module to perform a deep analysis and display all possible paths and requirements to reach that specific region.
- **Interactive Navigation:** The `RegionUI` listens for `ui:navigateToRegion` events, allowing it to automatically scroll to and expand a specific region block when a user clicks a region link elsewhere in the application.

#### Whole regions

`moduleSettings.regions.wholeRegions` (default on) shows a level that the rules split into several regions as one block. `showInnerExits` (default off) lists the exits between its parts under "Inside this region:".

- **Which regions fold** is the Region Graph's answer: `multiMemberGroups` minus what `boxedGroupsOf` always draws as a box (`regionGraph/subRegionGroups.js`). A level with ONE part (`isOnePartLevel`: its only region is named `<level>__<part>`) folds too, so its block has the level's name (⚖ the maintainer 2026-12-30, 7118a745); the Region Graph draws the region's own node there and only labels it so (`onePartLevelNames`). Action Nodes regions therefore stay single blocks outside Loop mode. `RegionUI.levelFold()` keeps the result for the loaded world.
- **A level's key** (`level_15`) is a display name, not a region of the rules. A block carries it in `data-region`; its rows, clicks and rules use the parts (`level_15__r1c5`). To find the block of a region, look for `levelFold().keyOf(region)`.
- **In Loop mode** every level and every Action Nodes place is one block, as in the Loops panel (⚖ the maintainer 2026-12-30): `foldWith` in `levelFold.js`, with the block groups of `loopState.levels()`. `DisplaySettingsManager.setWholeOnly` greys the two controls and shows `#region-levels-why`; it never writes the settings, so the player's own choice is back when Loop mode goes off.
- **The path:** visits inside one level that follow each other are one block. It stands for the last of them: that visit's uid, its open or closed state, and the place where **Trim Path** cuts. In the block the path begins with, which no move leads into, it cuts everything (`trimPath(region, 0)`; in Loop mode `loops/drawnWay.js` marks that row with `begins`). With **Show All Regions** ticked no block has that button (⚖ the maintainer 2026-12-27, 66f8cdf6).
- **A click that means the whole level** needs one part: `mostDirectPart` takes the player's own part, else the one with the fewest open exits on the way, else the first reachable one, else the first. Only **Analyze Paths** needs it.

Tests: `wholeRegions.test.js`, and the in-app category `Regions: whole levels`.

#### Events Published

- `user:checkLocationRequest`: When a "Check" button next to a location is clicked, this event is published to the `eventBus` (it should ideally be dispatched to the `eventDispatcher` in the future for consistency).
- It also indirectly triggers `ui:navigateToRegion` and `ui:navigateToDungeon` events through the `commonUI` links it renders.

#### Events Subscribed To

- `app:readyForUiDataLoad`: To trigger its initial setup.
- `stateManager:ready`: To perform its first full render once the `StateManager` has loaded the initial game data and snapshot.
- `stateManager:snapshotUpdated`: Listens for all state changes to re-evaluate and re-render the accessibility status of all its displayed regions, exits, and locations.
- `stateManager:rulesLoaded`: To get the new static list of regions and reset its view when a new game is loaded.
- `ui:navigateToRegion`: To handle requests from other panels to scroll to and highlight a specific region.
- `settings:changed`: To update its display based on settings like `colorblindMode`.

#### Public Functions (`centralRegistry`)

This module does not register any public functions.

#### Dependencies & Interactions

- **StateManager**: The `Regions` module is fundamentally dependent on the `StateManager`. It gets the static region graph from the `staticDataCache` and uses the `createSnapshotInterface` to evaluate the rules for all contained exits and locations during each render.
- **Path Analyzer Module**: The `RegionUI` instantiates and directly calls the `PathAnalyzerUI` to render the path analysis results within its own panel.
- **CommonUI**: It makes extensive use of `commonUI.renderLogicTree` and `commonUI.createRegionLink` to build its display.
- **Dungeons Module**: It renders links to dungeons, which, when clicked, publish an event to activate and navigate the `Dungeons` panel.
