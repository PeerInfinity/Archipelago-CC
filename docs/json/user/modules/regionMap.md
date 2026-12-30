# Region Map Panel

The Region Map shows the loaded world as a flat map: each region is drawn as its own picture, laid out in groups. It has no node-and-edge graph. For Seedling worlds, each cell is the level as the game draws it. For any other world, each cell is a labelled box.

A rules.json saved by the Seedling lab carries its own map data, so loading that one file alone (no bundle) shows each room at its real shape, as loading the lab's bundle does.

**Opening it:** pick **Region Map** from the panel menu (*Analysis Panels*). It is not in any layout preset, so it appears only when you open it. On the mobile layout too it appears when you open it, and its tab sits right after the **Region Graph**'s.

**Tutorial:** *Tracking: the Region Map* walks through it on Seedling Playthrough: open the app with `?tutorial=tracker-region-map`, or start it from the [Tutorial panel](tutorials.md). Its [guide](../tutorials/tracker-region-map.md) is the same walk as text.

## What you see

- **Cells.** One cell per *whole level*. A Seedling level split into several sub-regions is drawn once, whole, and its sub-regions' locations all appear in it.
- **Groups.** Regions joined by **edge transitions** (walk off one side of a level and you are in the next one) form a group, and the groups are separated by gaps. A doorway or a teleporter (a **warp**) does not join two groups, but a group you can only reach through one sits beside the group it is reached from. A group reached by going **down** stairs or a pit sits below the group it is reached from, and a group you can only go down *from* sits just above the first group it leads to.
- **Location squares.** Each location is a square on its tile. Event locations are drawn as diamonds.

  | Colour | Meaning |
  |---|---|
  | Green | Accessible now |
  | Red | Not accessible yet |
  | Grey (dimmed) | Already checked |
  | Light grey | Reachability is not shown (the accessibility colours are turned off, or the region is undiscovered) |

  A square on a tile is never larger than its tile. Zoomed in, it never gets smaller than the **minimum square size** setting; when you zoom out far enough that the tile itself is smaller than that, the square fills its tile, down to a 1-pixel dot, which stays visible however far you zoom out. Clicking and hovering follow the size drawn, so a zoomed-out square is a small target. In a region without tiles, a square never gets smaller than the minimum square size, however far you zoom out.

  In a region the map has no tiles for (a classic world, such as A Link to the Past), the squares sit in a grid **below the region's name**, so the name never covers one, at any zoom. They are drawn twice as wide and tall as a square on a tile, and shrink only in a region with too many locations to fit at that size. A level that draws its own picture but has no tiles for its locations (a maze level) keeps the smaller squares, so they do not cover the picture.
- **Links.** Thin arrows link two *groups*. Blue arrows go down stairs or a pit, orange arrows go up, and green dashed arrows are warps (doorways and teleporters). Where the world names the door a link uses, the line starts or ends **at that door tile**, running over the level's picture to it: a small ring marks the door (never wider than the door's tile, so when you zoom far out the ring disappears), and at the end an arrow points to, its head marks the door instead. Where it names none (a classic world, or a level the map has no size for), that end stops at the **edge of the level's picture** (not the outline of its cell, which can be much bigger), aimed at the picture's centre. Inside a group, the levels you walk between (an *edge transition*) are joined in yellow, with no arrowhead: when the two squares sit side by side, by a short thick yellow line across the gap between them, placed where you walk off; when they are not side by side, by a yellow line ending at the doors or the pictures' edges, as above. Two cells side by side that you cannot walk between get no line. The legend in the toolbar names each colour. On a world with no map of its own (a classic Archipelago world), every link between its regions is inside a group, so it is drawn as one of these yellow lines.
- **Markers.** The region you are in has a white outline, and the regions on your current path have a thin blue one. Regions that are only in entries of the Loops queue that don't fit have a dashed grey outline. A hovered cell gets a light outline and a clicked cell a yellow one.
- **Not on map.** A location the map cannot place on a tile is listed in a yellow line above the map. It is never dropped silently.

Hover over a cell to see its name and its counts (checked, accessible and inaccessible locations). Hover over a square to see the location's name and state.

## Moving around

- **Drag** to pan, and use the **mouse wheel** to zoom around the cursor.
- **+** and **−** (beside **Fit all**) zoom in and out on the middle of the view; each press is about three notches of the wheel.
- On a phone or a touch screen, drag with one finger to pan and **pinch** with two fingers to zoom. A pinch only moves the map: it never zooms the page and never counts as a click.
- **Centre on start** goes to the start region. **Fit all** shows the whole map.
- **Follow player** keeps your current region in the middle of the view: the view glides there whenever you move. Panning or zooming by hand turns it off, and the checkbox shows that. Tick it again to turn it back on.

## Clicking

- **Click a cell** to select it (a yellow outline) and run the **On click** strip's *Region* actions on its region. By default that extends your path to the region, which moves you there (in Loop mode it only [writes the queue](loops.md#clicks-in-other-panels)), and opens it in the Regions panel.
- **Click a location square** to run the strip's *Location* actions on it. By default that checks the location. A location you cannot reach yet is refused, exactly as it is in the Region Graph.

**Go to** (in the toolbar, folded) does the same without the mouse: unfold it, then choose a level under *Region* or a location under *Location*. Choosing one does exactly what clicking it on the map does, and then centres the view on it. It lists only the levels the map draws, and their locations.

A dragged pan never counts as a click. In loop mode, a Region Map click plans your path the way a Region Graph click does. With discovery mode on, a location you have not discovered shows as `???` when you hover over it.

## The "On click" strip

What a click does is set in the **On click** strip, the row at the very top of the panel, above the toolbar. It is the same strip as the [Region Graph's](regionGraph.md#the-on-click-strip), with the same actions:

- **Folded**, it is one line saying what a click does — for example *On click: extend path · Regions — location: check* — with the **⏸** switch beside it. **⏸** turns every click action off at once (a click then only selects the cell); **▶** turns them back on. The line then reads *On click: ⏸ paused*.
- **Unfolded** (press **▸**), it lists the **Region** actions (route to the region, check all its accessible locations, open it in the Regions panel, discover it, teleport there in Flash, centre the Region Graph on it) and the **Location** actions (check it now, send the Playback Bot to check it, or add the check to the path; teleport to it in Flash; scroll the Regions panel to it; in Loop mode, what a click does with the Loops queue). Each is described under the [Region Graph's strip](regionGraph.md#the-on-click-strip); the Region Map offers to centre the *Region Graph*, never itself.

The Region Map keeps its own settings (`moduleSettings.regionMap.clickActions`), separate from the Region Graph's: changing one strip never changes the other. The first time the Region Map opens, it starts from a copy of the Region Graph's current setup, except for the actions other panels add (discover, teleport in Flash, centre, scroll the Regions panel, perform an Action Nodes action): those start **off** on the Region Map. So a Region Map click teleports in Flash only once you tick **Teleport there in Flash** in its strip.

In Loop mode the choices that would go past the Loops queue are switched off, and a click by one of them shows why at the bottom of the map: see [what a click does in Loop mode](loops.md#clicks-in-other-panels).

## Discovery mode

With discovery mode on, regions you have not discovered are not drawn. A region you can already enter from a discovered one is drawn as a grey **fog** cell with a question mark, with no picture and no squares. Untick **Show undiscovered** to hide the fog cells too.

## Controls and settings

| Control | Setting | Default | What it does |
|---|---|---|---|
| Follow player | `followPlayer` | on | Keep the current region centred |
| Show undiscovered | `showUndiscovered` | on | Discovery mode: draw fog cells for regions you can reach next |
| Links | `showLinks` | on | Draw the links: the arrows between groups and the yellow lines between neighbours |
| Cells | `cellSize` | sized by level | **Sized by level**: one tile scale for every level, so a small level looks small. **Uniform**: every level scaled to fill the same square |
| Grouping | `groupingRule` | R1 | How regions are grouped. **R1** groups everything joined by edge transitions |
| — | `minSquarePx` | 6 | The smallest a location square gets on screen, in pixels (on a tile, never more than the tile) |
| On click strip | `clickActions` | a copy of the Region Graph's, on first open | What a click on a cell or a location square runs (above) |

The settings are under **Region Map** in the Settings panel (`moduleSettings.regionMap.*`).
