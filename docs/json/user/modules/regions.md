# Regions Panel

The Regions panel is the primary tool for exploring the game world. It shows regions as collapsible blocks containing their entrances, exits, and locations, with real-time accessibility coloring.

## The "On click" strip

The row at the top of the panel sets what a click on a location, an exit or an entrance in a region block does. The setting is this panel's own: no other panel's setting changes it. With **Show All Regions** ticked, a click on an exit or an entrance here shows its region instead; the [Exits panel](exits.md) still goes through.

- **Folded**, it says what a click does, for example *On click: check — exit: go through*. **⏸** beside it turns the clicks off; **▶** turns them back on.
- **Unfolded** (press **▸**), it lists the choices:
  - **Check the location** — *Check it now* (the default), *Send the bot to check it* (the [Playback Bot](playbackBot.md) goes there and checks it), *Add the check to the path* (only the check, without a route; the location then says **Queued**), or *off*.
  - **Teleport to it in Flash** — off at first; there while the [Flash panel](flashPanel.md) runs a game that can teleport.
  - **Take the exit** — for exits and entrances: *Go through it now* (the default), *Send the bot through it*, or *off*. In the block of a region you're not in, you first walk to that region, exit by exit. If there's no way there from where you are, you stay, and the panel says so.
  - **In Loop mode** — one for locations and one for exits, there only while Loop mode is on: *Same as above* (the default), *Add it to the Loops queue*, or *Rebuild the Loops queue up to it*. See [what a click does in Loop mode](loops.md#clicks-in-other-panels).

While a click sends the bot, a second line shows what the bot says.

## Display Modes

### Navigation Mode (Default)

Shows the regions you've visited as a path chain. Only the most recent region is expanded. As you move through exits, new regions are appended to the path. You can click earlier regions in the path to navigate backwards.

In Loop mode the panel shows the rooms of the [Loops queue](loops.md). A grey block is in the queue but doesn't fit. Blocks you open stay open.

### Show All Regions

Check **Show All Regions** to display every region in the game at once, sorted and filtered by the controls below. Useful for reviewing the full map or jumping to a specific region. The **Trim Path** buttons are hidden while it is checked.

A click on the name of a region that is not in your path checks the box for you. It stays checked, also after a reload, until you uncheck it.

### Show Paths

When enabled (default), the full path history is visible. Uncheck to show only the current region for a cleaner view.

### Whole regions and Subregions

Some worlds split one level into several regions, for example the Seedling worlds, where a level can have parts that need an item to get from one to the next. The menu beside **Show Paths** says how the panel shows such a level:

- **Whole regions** (the default) — one block for the level, with the exits, locations and entrances of all its parts. Exits between its parts are not shown.
- **Subregions** — one block for each part, with all its exits.

In a world without such levels, both look the same.

While [Loop mode](loops.md) is on, the panel shows **Whole regions**, also for the places of an Action Nodes world, as the Loops panel does. **Subregions** and **Show Exits Inside a Region** are grey then, and a line under them says why. Your own choice comes back when Loop mode goes off.

With **Whole regions**:

- The level's header is green as soon as you can reach one of its parts. An exit or location in a part you can't reach yet stays red.
- A click on an exit or location acts on the part it belongs to, also when you are in another part of the level.
- Going from part to part inside a level stays in one block. If you leave the level and come back, it gets a second one, with "(2)" after its name.
- **Analyze Paths** looks at the part you can reach most directly. To analyze another part, choose **Subregions**.
- To see what the way between two parts needs, turn on **Show Exits Inside a Region**. A click on one of these exits doesn't move you. To move from part to part by a click, choose **Subregions**.
- "Not reachable yet: ..." on a red exit or location means that its own rule is met, but you can't reach its part of the level yet. The line names that part.

## Controls

- **Search** — Filter regions by name. A level is also found by the name of one of its parts.
- **Sort** — Original Order, Alphabetical, Sort by Accessibility (Original), or Sort by Accessibility (Name).
- **Show Reachable / Show Unreachable** — Filter by accessibility status.
- **Show All Regions** — Toggle between navigation mode and full-map mode.
- **Show Paths** — Toggle path history visibility.
- **Whole regions / Subregions** — One block for each level, or one for each of its parts (see above). In Loop mode always whole regions.
- **Show Undiscovered** — Discovery mode filter (only visible when discovery mode is active).
- **Expand All / Collapse All** — Toggle all region blocks.

### Visibility Toggles

Control which sections appear inside each region block:
- **Show Entrances** — Entrances into this region from other regions
- **Show Exits** — Exits leading out of this region
- **Show Exits Inside a Region** — Off at first. With **Whole regions**, a level's block also lists the exits between its own parts, under "Inside this region:". Needs **Show Exits**. Grey while Loop mode is on.
- **Show Locations** — Item locations within this region
- **Show Logic Trees** — Access rule details for exits and locations

### Section Order

Change the order of sections within each region block (e.g., "Exits, Locations, Entrances" vs. "Locations, Exits, Entrances") via the section order dropdown.

## Region Blocks

Each region block contains:

- **Header** — Region name with accessibility color-coding. Click to expand/collapse.
- **Entrances** — Connections from other regions into this one, with access rules.
- **Exits** — Connections to other regions. Each exit shows the destination as a clickable link and an access rule logic tree. Click an exit to move through it (in navigation mode) or navigate to the destination (in show-all mode).
- **Locations** — Items available in this region. Each shows its access rule. Click to check a location, or to do what the **On click** strip is set to.

## Interactions

| Action | Effect |
|--------|--------|
| **Click exit** | Move to the destination region (navigation mode) or navigate to it (show-all mode) |
| **Click location** | Check the location if its access rule is met, or do what the **On click** strip says |
| **Click region link** | Navigate to that region and expand it |
| **Click dungeon link** | Open the [Dungeons](dungeons.md) panel |

## Cross-Panel Navigation

Other panels can send you to a specific region — when they do, the Regions panel activates, switches to show-all mode if the region isn't in your path, expands the target region (with **Whole regions**, the block of its level), scrolls it into view, and briefly highlights it. The same works for navigating to a specific location within a region.

## Discovery Mode

When discovery mode is active, undiscovered items are hidden or shown as placeholders depending on the [Discovery](discoveryPanel.md) panel settings. Expanding a region header can optionally discover that region (if "Click Discovers Region" is enabled); the header of a whole level discovers all its parts. A level counts as discovered when one of its parts is.
