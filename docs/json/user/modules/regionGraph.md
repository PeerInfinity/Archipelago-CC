# Region Graph Panel

The Region Graph provides an interactive visual map of the game world using a node-and-edge graph. Regions appear as nodes, exits as directional edges, and the display updates in real time as your accessibility changes.

## Graph Display

- **Region nodes** — Rectangular nodes showing the region name. Hub regions (with many connections) are drawn larger.
- **Location nodes** — Smaller nodes around their parent region, visible at higher zoom levels.
- **Player marker** — A blue dot showing your current position.
- **Edges** — Directional arrows between regions. Bidirectional exits show arrows on both ends.

### Color Coding

| Color | Meaning |
|-------|---------|
| **Green border** | Region or exit is accessible |
| **Dark green fill** | All locations in this region are accessible |
| **Gold fill** | Mix of accessible and inaccessible locations |
| **Red fill** | All locations inaccessible |
| **Black fill, green border** | All locations checked (completed) |
| **Gray** | Inaccessible region or exit |
| **Purple border** | Region is in the current path |
| **Dashed grey border or line** | In the Loops queue, but it doesn't fit |
| **Magenta ring, dashed magenta edges** | The Playback Bot's planned path to its next goal (◎ marks the goal; `→ ???` marks an exit to a region the bot has not found yet) |
| **Yellow border** | Current region (player location) |

### Zoom-Based Detail

The graph adjusts detail based on zoom level. Zooming in progressively reveals:
1. Region names
2. Location counts (checked/accessible/inaccessible out of total)
3. Edge labels
4. Location nodes
5. Location labels

## The "On click" strip

What a click on the graph does is set in the **On click** strip at the top right of the panel, separate from the Controls.

- **Folded**, it is one line saying what a click does — for example *On click: extend path · Regions — location: check* — with the **⏸** switch beside it. **⏸** turns every click action off at once (a click then only selects the node); **▶** turns them back on. The line then reads *On click: ⏸ paused*.
- **Unfolded** (press **▸**), it lists the actions in two groups:
  - **Region** (a click on a region node):
    - **Route to the region** — *Extend the path from its end*, *Restart the path from the start*, or *off*. A route always goes all the way to the region, exit by exit. If there's no way, you stay where you are and the status bar says so; *Restart the path from the start* has then already put you back at the start. In Loop mode a route only [writes the queue](loops.md#clicks-in-other-panels).
    - **Check all accessible locations there**.
    - **Open it in the Regions panel** — opens the [Regions](regions.md) panel at the region. It is there while the Regions panel's module is loaded.
    - **Discover the region** — in [Discovery mode](discoveryPanel.md), discovers a clicked undiscovered region. It does something only while Discovery mode is on and **Click Discovers Region** is ticked (loop mode turns that off). On by default here.
    - **Teleport there in Flash** — the [Flash panel](flashPanel.md) teleports the player to the clicked region. It is there while the Flash panel runs a game that can teleport. Off by default.
    - **Perform the node's action once** — in an [Action Nodes](actionNodes.md) world, does the clicked node's action once (in Loop mode, adds it to the queue). While it is on it takes the place of the route on the nodes. On by default here; it is listed only in those worlds. When the action can't be done now, the status line at the bottom left says why, as the Action Nodes panel does (for example "Eat Bread: needs Bread 1 (has 0)"); on the start's node it says "Loops start here: this card has no action."
    - **Centre the Region Map on it** — the [Region Map](regionMap.md) eases its view onto the clicked region. Off by default.
  - **Location** (a click on a location node):
    - **Check the location** — *Check it now*, *Send the bot to check it* (the [Playback Bot](playbackBot.md) goes there and checks it; a second line under the strip shows what it says), *Add the check to the path* (the route above takes you to its region first), or *off*.
    - **Teleport to it in Flash** — as above, for a location. Off by default.
    - **Scroll the Regions panel to it** — opens the Regions panel at the location and highlights it. Off by default.
    - **In Loop mode** — there only while Loop mode is on: *Same as above* (the default), *Add it to the Loops queue*, or *Rebuild the Loops queue up to it*. See [what a click does in Loop mode](loops.md#clicks-in-other-panels). A click on a region keeps its route setting.
- Other panels can add actions of their own to these lists. An action whose panel is not loaded keeps its setting and shows greyed out as *(not loaded)*.
- Actions run in this order: discover and teleport first, then the route, then the checks, then the rest.

The default is: extend the path to a clicked region and open it in the Regions panel (and, in Discovery mode, discover it); check a clicked location. In an Action Nodes world a click on a node does its action once instead of extending the path. The settings are kept per panel (`moduleSettings.regionGraph.clickActions`). The first time the panel opens, it carries over what the old **On Region Node Click** checkboxes were set to. The old *Move player one step towards region* option is gone: a click goes all the way.

## Controls

Click the +/- toggle at the top to expand the control panel:

### Main Controls
- **Reset View** — Zoom to fit all nodes
- **Re-layout** — Recalculate node positions using the layout algorithm
- **Export Positions** — Download current node positions as a JSON file

### Go to (instead of clicking a node)
A folded section under the main controls. Type or choose a **Region** or a **Location** by name: it does exactly what clicking that node does (the **On click** strip's actions apply), and centres the view on it. The lists hold the regions the graph shows and every location in them, drawn as a node right now or not. Useful when a node is hard to find or click, or from the keyboard.

### Sub-regions
Some worlds split one region into several **sub-regions** (a Seedling level is cut into rooms, `level_7__r0c3`, `level_7__r1c0`, …). **Draw as** chooses how the graph shows them:
- **Separate nodes** — every sub-region is its own node, as the graph drew it until 2026-11-30.
- **Nested in region boxes** — each region split into two or more sub-regions gets a dashed box labelled with the region's name (`level_7`), with its sub-regions drawn inside. Exits still connect the exact sub-regions. A region with a single sub-region has no box; its node is labelled with the region's name. The box's border and tint follow its sub-regions together: green when any of them is accessible, gray when none is, and the fill sums their locations (dark green, gold, red, or black when all are checked) — the same rule the [Region Map](regionMap.md) uses for a whole region. A box is not a region: clicking it does nothing (click a sub-region inside it), it is not in the **Go to** list, and it is never part of a path.
- **Merged into one node per region** (the default) — each region split into two or more sub-regions is drawn as ONE node (a double border marks it), labelled with the region's name and its sub-regions' location counts summed. Its colour follows the same rule as a box's. Hover it to list its sub-regions. Exits between two of its own sub-regions are not drawn; an exit to another region ends on the merged node, and several exits between the same two nodes are drawn as one edge — hover that edge to see each exit, from which sub-region to which, with ✓ (passable now) or ✗. The edge is green when ANY of its exits is passable. Clicking a merged node runs the **On click** Region actions on one of its sub-regions: the one the [Region Map](regionMap.md) picks when you click that region (the region itself if it is one of its sub-regions, else the first). **Go to** still lists every sub-region by name and takes you to its merged node. A path drawn through sub-regions is drawn through the merged nodes; moving between two sub-regions of the same region draws no edge. The player marker sits on the merged node of the sub-region the player is in. With location nodes shown, a merged node carries all its sub-regions' locations in one ring. Its layout is kept separately: arranging the merged graph never moves the nodes of the **Separate nodes** graph, and switching back shows that layout as you left it.
- **Collapsible (click + to open)** — starts exactly like **Merged**: every region split into sub-regions is one node, with the same colours, hover, edges and click. Each of those nodes also has a small round **+** badge on its top-right corner. Click (or tap) the **+** to open that one region into its box, as in **Nested**: its sub-regions appear around where the merged node was, with their own exits, while every other region stays merged. The open box has a **−** badge on its corner; click it to close the region back into one node, placed at the centre of its sub-regions. Opening or closing does not re-arrange the rest of the graph or move the view. A badge only opens and closes: it never runs your **On click** actions. Clicking the node itself still runs them, exactly as in **Merged**; an open box, as in **Nested**, does nothing, and its sub-regions run their own. The badges show at the zoom levels where region names show, and are hidden when you zoom out further (zoom in to use them). Which regions are open is remembered per world for the session (switching **Draw as** to another option and back keeps them), and every region starts closed when the page is reloaded. Opening or closing never changes the **Separate nodes** or **Merged** layouts.

Worlds without sub-regions (most Archipelago worlds) look the same in every option. Changing it redraws the graph, keeping the regions where they were. The setting is `moduleSettings.regionGraph.subRegionView` (`separate`, `nested`, `merged` or `collapsible`).

**Node look** (beside **Draw as**) chooses how each node is drawn:
- **Graph nodes** — the graph's own coloured nodes, as above.
- **Region Map cells** (the default) — each node is drawn as that region's cell on the [Region Map](regionMap.md): the level's picture (on worlds with level art, such as Seedling; a plain dark cell on worlds without, such as A Link to the Past), its location squares coloured by state (green accessible, red not yet, grey checked, light grey unknown), and its name in the top-left corner once the cell is wide enough. It is the Region Map's own drawing, so the two panels always look alike. The nodes stay where the graph's layout put them; each becomes a rectangle shaped like its level. The border keeps the graph's colours (green when accessible, yellow for the player's region, purple on the path, red when selected), and the edges, the player marker and the location nodes are drawn on top. Click a location square to run the **On click** Location actions on that location, as on the Region Map; click anywhere else on the node to run the Region actions, as usual. A region with no Region Map cell (Seedling's `Menu`) keeps its graph node.

  **Region Map cells** works with **Draw as: Merged into one node per region** only, the view that draws one node per region as the Region Map does. With any other **Draw as** the nodes are drawn as **Graph nodes**, and the **Node look** box is greyed out with a note saying so; your choice is kept and comes back when you switch to **Merged**. Changing **Node look** does not redraw or re-arrange the graph. The setting is `moduleSettings.regionGraph.nodeLook` (`graph` or `map`).

The force-directed layouts (**Force-Directed**, COSE) arrange the boxes around their sub-regions. The layouts that do not know about boxes (breadth-first, circle, grid, concentric, the procgen grid, a preset) place the sub-regions as usual and draw each box around wherever its sub-regions landed, so a box can be large or overlap another; use **Re-layout** with a force-directed layout for a tidy picture.

### Location Visibility
- **Always show/hide locations** — Override zoom-based location visibility
- **Max location nodes** — Limit the number of location nodes rendered (0 = unlimited)
- **Keep region sets complete** — Allow exceeding the limit to avoid splitting a region's locations
- **Only show locations in view** — Only render location nodes within the current viewport
- **Viewport stabilize delay** — Debounce delay before refreshing viewport-filtered locations

### Discovery Mode
When discovery mode is active, a checkbox appears to show or hide undiscovered regions and exits.

## Interactions

| Action | Effect |
|--------|--------|
| **Click region node** | Selects it and runs the **On click** strip's Region actions |
| **Click location node** | Runs the strip's Location actions (by default, checks the location) |
| **Drag a region node** | Reposition it manually (positions persist until re-layout) |
| **Scroll/pinch** | Zoom in and out |
| **Click and drag background** | Pan the view |

## Layout

When a world loads, the graph picks a layout by itself:

1. **Grid positions.** If the world gives each region a grid position (a generated world), the graph uses that grid (**Procgen Grid**), unless **Use grid positions** is off.
2. **Direction-aware.** If not, and the world has exit directions (Seedling, generated and maze worlds), the [Direction-aware layout](#direction-aware-layout) runs by itself. Its status line (under **Run Direction-aware layout**) begins "Ran automatically".
3. **Otherwise** the graph uses COSE (Compound Spring Embedder), or a top-to-bottom hierarchy when the world's exits all point one way.

Once you pick a layout yourself in this page session, the Direction-aware layout stops running by itself, on this world and on any you load next. Picking means choosing a **Layout Preset**, pressing **Apply**, or pressing **Run Direction-aware layout**. Reloading the page starts afresh, and nothing is saved. **Re-layout** is not a pick: it runs the same automatic choice again.

**Show the Playback Bot's planned path** (a checkbox under Use grid positions; on by default; `moduleSettings.regionGraph.showBotPlan`). On, the graph marks the [Playback Bot](playbackBot.md)'s plan: the regions on it get a magenta ring just outside the node (the node itself, and a map-look cell's art, are left untouched), its hops dashed magenta edges, and the goal a thicker ring with ◎ after its name. When the next hop is an exit whose destination the bot has not found yet, the region it leaves reads `→ ???`; nothing beyond it is marked. The plan is drawn in and outside Loop mode, beside Loop mode's purple path: a region on both keeps the purple border inside the magenta ring, and an edge on both keeps Loop's solid purple line with a magenta halo round it. Off, nothing is drawn (the bot still plans).

**Use grid positions** (a checkbox under the Layout Editor; on by default; `moduleSettings.regionGraph.useGridPositions`). On, a world with grid positions is laid out on its grid. Off, the grid is ignored: the Direction-aware layout runs if the world has exit directions, else COSE or the hierarchy. Changing it re-runs the automatic choice straight away (unless you have picked a layout), and changing it is not itself a pick.

You can manually drag nodes to adjust positions after the layout runs. Use **Re-layout** to recalculate positions, or **Export Positions** to save your arrangement.

### Direction-aware layout

The **Direction-aware** layout places each neighbouring region on the side of the exit that leads to it, the way a map would: if a level's door to another level is on its east edge, that neighbour goes to its right. Where the door sits along the edge matters too, so a level with two doors on its east edge, one near the top and one near the bottom, puts the first neighbour up-and-right and the second down-and-right. This is a preference, not a rule: when two neighbours want the same spot, or the exits disagree, each node is placed as close to where its exit points as the others allow, and no two nodes overlap.

It runs by itself when a world with exit directions loads (see [Layout](#layout) above). Run it yourself from **Controls → Direction-aware layout → Run Direction-aware layout**, or choose **Direction-aware (exit sides)** in the Layout Editor's **Layout Preset** list. It works with every **Draw as** choice and both **Node look**s (with **Region Map cells**, the nodes are kept apart at their rectangle size). In **Merged**, a region's node points the way its sub-regions' exits point. The same graph and settings always give the same arrangement.

Only worlds whose regions carry door positions (generated and Seedling worlds, maze levels) have exit directions. In a world without them (for example A Link to the Past) the layout is a plain spring layout.

| Setting | Range | Default | What it does |
|---|---|---|---|
| **Strength** | 0 – 1 | 0.7 | How strongly each neighbour is pulled to its exit's side. 0 ignores the exit directions (a plain spring layout); 1 is as map-like as the graph allows. |
| **Spacing (px)** | 0 – 300 | 40 | The gap aimed for between two neighbouring nodes' borders. Larger spreads the graph out. |
| **Exits used** | Border doors only, All doors | All doors | Which exits give a direction. **Border doors only** uses the doors on a level's edge (the walk-off-the-edge kind). **All doors** adds the doors inside a level (staircases, teleporters), which often lead somewhere unrelated to where they sit. |

Changing a setting while the Direction-aware layout is the one shown re-runs it straight away; otherwise the new value is used the next time you run it. The settings are `moduleSettings.regionGraph.directionStrength`, `directionSpacing` and `directionExits`. Like every layout, it moves the nodes of the view you are in only (each **Draw as** choice keeps its own positions), and opening or closing a group in **Collapsible** keeps the positions as they are.

#### Floor grouping

**Floor grouping** (in the same section) keeps each floor group's levels together, apart from the other floor groups. A floor group is one of the Region Map's groups: levels you walk between by their edges belong together, and a doorway, staircase, pit or teleporter into another group does not join the two (so levels behind a doorway are always a floor group, and a block, of their own). In **Separate** and **Nested**, a level's sub-regions belong to that level's floor group. Nodes the Region Map does not place (the Menu) belong to no floor group.

| Value | What you see |
|---|---|
| **Off (as before)** | The Direction-aware layout exactly as above. Nodes from different floor groups can sit side by side. |
| **Soft pull together** (the default) | One layout, with each node also pulled towards its own floor group and pushed away from nearby nodes of other floor groups. Floor groups mostly read as clusters, but some exit directions bend to make room. **Floor pull** (0 – 1, default 0.5) sets how strongly; 0 is the same as Off. |
| **Two-step layout** | Each floor group is laid out on its own first, then the floor groups are placed as solid blocks, **stacked by floor**: higher floors above lower ones (see below), and, along each floor, in the left-right order their doors and stairs point to. Blocks never overlap, so no node lands inside another floor group's area. Two floor groups joined by stairs or a pit are on different **floors**: see below. |
| **Two-step + boxes** | The same arrangement, plus a faint dashed box round each floor group of two or more nodes, labelled with its **floor** and letter (below). The box is only a drawing: it cannot be clicked, picked or pathed to, and it is not saved with the positions. It stays until another layout runs or the graph is redrawn. |

In a world with no floor groups that link to each other (for example A Link to the Past, or a single maze), every value gives the same arrangement as **Off**. The settings are `moduleSettings.regionGraph.floorGrouping` (`none`, `soft`, `twoStep`, `twoStepBoxes`), `moduleSettings.regionGraph.floorGroupStrength` and `moduleSettings.regionGraph.floorGap` (below); a change re-runs the layout when it is the one shown, like the other Direction-aware settings.

The defaults of **Draw as** (Merged), **Node look** (Region Map cells), **Exits used** (All doors) and **Floor grouping** (Soft pull together) changed on 2026-11-30. A value you saved yourself is kept.

This setting was called **Dungeon grouping** (`dungeonGrouping`, `dungeonGroupStrength`, "Dungeon pull") until 2026-11-28; the older reports under `CC/docs/region-graph/` use those names. A value saved under the old names is not carried over: it reads as the default.

#### Floors

Because a staircase or a pit never joins two levels into one floor group, the two two-step values lay the floor groups out as floors:

- **Walking links stay as they were.** Inside a floor group, levels you walk between by their edges are laid out exactly as before: side by side, in the direction of the door.
- **Higher floors sit above lower ones.** Each floor is a horizontal band: Floor +1's blocks above Floor 0's, above Floor −1's, and so on, the bands the **Floor gap** apart (in Controls, under Floor pull; 0 – 600 px, default 160), plus one more gap for each empty floor between two used ones. Along a band, the blocks keep the left-right order the doors and stairs give them (stairs in the east of a level put the floor they lead to further east, so its block sits further right in its own band); the floor order always wins over a stair's up / down side. A floor group with a **range** (below) sits in the band of the middle of its range (rounded up); the **Floor ?** groups get a band of their own at the bottom; a node with no floor group (the Menu) sits with Floor 0. A world whose floor groups are all on one floor (no stairs or pits between them) is laid out as before, without bands.
- **Each box is labelled by its floor and a letter.** The floor holding the start region is **Floor 0**. Stairs up and down change the floor by one, and so does a pit (down). A doorway or teleporter **may** change the floor by one, or not: the floor numbers are worked out so that every link between floor groups agrees, choosing, when there is a choice:
  1. as few extra floors on staircases as possible (a staircase spans more than one floor only when the links between floor groups cannot agree otherwise);
  2. then as few doorways that change floor as possible;
  3. then as few floors in all as possible.
  Every floor group then gets a **letter**, in the order the groups on that floor are reached from the start (A is the nearest): **Floor 0 A**, **Floor 0 B**, **Floor +1 A**, **Floor −1 A**, **Floor −1 B**, …; after Z come AA, AB, …. A floor group gets a letter even when it is the only one on its floor. The floor group's first level (its old label) is kept on the box (hover it) for tools that read it.
- **When the links cannot agree**, for example pits leading round in a loop back to the start with no way up, as few links as possible are set aside. A floor group whose floor then depends on which ones are set aside shows the **range** of floors it could be, with its letter after a space: **Floor −3 to −1 A**.
- **Floor ? A** marks a floor group that no link from the start reaches at all (lettered in the order of their first level's name).

Floors come from the world's own exits, never from hand-made labels, so they follow entrance randomization or any other change to how the levels connect. Off and Soft pull together are unchanged by floors. The Region Map does not use floors.

## Where its state and actions live

The Region Graph draws; it no longer decides. Whether a region is reachable, how many of its locations are checked or accessible, and whether discovery mode hides it or shows it as `???` all come from the shared region view model (`frontend/modules/regionView/regionViewModel.js`). What a click does is a list of registered click actions (`frontend/modules/regionView/clickActions.js`), shown and edited by the shared **On click** strip (`frontend/modules/regionView/clickActionsUI.js`); the actions themselves move the player, edit the path or check locations through the shared region actions (`frontend/modules/regionView/regionActions.js`). The Region Map panel uses the same files. See `frontend/modules/regionView/README.md`.
