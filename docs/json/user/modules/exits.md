# Exits Panel

The Exits panel shows every region exit (transition between regions) in the game, with real-time accessibility status and the logic required to traverse each one.

## Controls

- **Search** — Filter exits by name, source region, or destination region.
- **Sort** — Choose from Original Order, Sort by Name, Sort by Accessibility (Original), or Sort by Accessibility (Name).
- **Filter checkboxes**:
  - **Show Traversable** — Exits where all conditions are met (default: on)
  - **Show Non-Traversable** — Exits where any condition fails (default: on)
  - **Show Explored** — Discovered exits in discovery mode (only visible when discovery mode is active)
  - **Show Undiscovered** — Undiscovered exits in discovery mode (only visible when discovery mode is active)
- **Column controls** — Adjust the grid from 1 to 10 columns using the +/- buttons. Not shown in the mobile layout, which sets the columns itself.

## Exit Cards

Each exit is displayed as a card showing:

- **Exit name**
- **From** — The source region (clickable link to the [Regions](regions.md) panel) with accessibility indicator
- **To** — The destination region (clickable link) with accessibility indicator
- **Rule** — A logic tree showing the access rule, with met conditions in green and unmet in red
- **Status** — A text label describing the exit's state

### Status Colors

| Status | Meaning |
|--------|---------|
| **Green** (Traversable) | Source region reachable, rule passes, destination reachable |
| **Red** (Non-traversable) | One or more conditions fail — rule fails, source locked, or destination locked |
| **Gray** (Unknown) | Accessibility cannot be determined |

## The "On click" strip

The row at the top of the panel sets what a click on an exit card does. The setting is this panel's own: no other panel's setting changes it.

- **Folded**, it says what a click does, for example *On click: go through* or *On click: send the bot*. **⏸** beside it turns the clicks off; **▶** turns them back on.
- **Unfolded** (press **▸**), it lists the choices:
  - **Take the exit** — *Go through it now* (the default), *Send the bot through it*, or *off*. The [Playback Bot](playbackBot.md) takes exits of the region you are in.
  - **In Loop mode** — there only while Loop mode is on: *Same as above* (the default), *Add it to the Loops queue*, or *Rebuild the Loops queue up to it*. See [what a click does in Loop mode](loops.md#clicks-in-other-panels).

While a click sends the bot, a second line shows what the bot says, or why it could not go. While the bot is in a run, and in Loop mode, a click does not send it.

## Interactions

**Click an exit card** to go through it, or to do what the **On click** strip is set to. If you're in another region, you first walk to the exit's region, exit by exit, and then go through. If there's no way there from where you are, you stay, and the panel says so. In Loop mode it does nothing, and the panel says so; only in an Action Nodes world does it still take the free moves inside a region. To plan the move, set **In Loop mode** to *Add it to the Loops queue*. The first click on an unknown exit there only discovers it. **Show All Regions** in the Regions panel changes nothing here.

Region name links within exit cards navigate to that region in the Regions panel.

## Discovery Mode

When discovery mode is active, additional filter checkboxes appear. Undiscovered exits show as "???" placeholders with minimal information (unless the "Show Undiscovered Details" setting is enabled in the [Discovery](discoveryPanel.md) panel).
