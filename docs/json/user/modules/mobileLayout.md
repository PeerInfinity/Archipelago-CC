# Mobile Layout Panel

The Mobile Layout panel arranges the tabs of the **mobile layout** (the layout a phone gets, or any page opened with
`?layout=mobile`). The mobile layout shows one panel at a time, with a bar of tabs at the bottom; the tabs are split
into **groups**, and the ◀ ▶ buttons move between groups. This panel decides how many groups there are, which group
each panel is in, and the order of the tabs in a group. It is the last panel of the first column in the default
layout, and Quick Launch lists it under *Data and Configuration Panels*.

## Moving a panel

Tap a panel to select it, then move it with the arrows:

| Button | What it does |
|---|---|
| **↑** Move up | One place up in its group. Off for the group's first panel. |
| **↓** Move down | One place down in its group. Off for the group's last panel. |
| **←** Move to the previous group | To the end of the group before. Off in Group 1. |
| **→** Move to the next group | To the end of the group after. Off in the last group. |

Tap the selected panel again to unselect it.

## Groups

**Groups:** sets how many groups there are, from 1 to 6. More groups are added empty at the end. With fewer groups,
the panels of the groups taken away move, in order, to the end of the last group that is left.

## Close (×) on tabs

**Show close (×) on tabs** puts a × on every mobile tab. It is off by default. Closing a tab hides the panel; the
panel keeps running, and Quick Launch opens it again.

## Reset to default

**Reset to default** asks first, then puts the groups and order back to the default layout's. The × setting is kept.

## What it does not decide

- **Which panels open at start.** That is still the default layout's list (plus a mode's own panels). A panel opened
  later from Quick Launch gets its tab in its place here.
- **A panel this arrangement does not list** (one opened later, or a mode's own panel) goes to the end of the
  group on its desktop side (a left-column panel in the first group, a right-column one in the last, any other in the
  middle), or right after the panel it belongs next to (the Region Map after the Region Graph).
- **A panel this page does not have** (a mode without it) is left out, and keeps its place for when it comes back.

On a phone a change applies at once. On a phone, a listed panel with no tab is marked **(no tab)**.

## On the desktop

The panel edits the same arrangement, but nothing on the desktop layout moves. The arrangement is saved **in this
browser only**: it applies when this browser shows the mobile layout (for example through **Open mobile view**, which
opens this page with `?layout=mobile` in a new tab). It does not reach your phone or any other device.

The arrangement is one localStorage key, `mobileLayout_arrangement`; the [Storage panel](storagePanel.md) lists it.
Test modes and automated browsers use the full layout and ignore it.
