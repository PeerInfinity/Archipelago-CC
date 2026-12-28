# Desktop and Mobile Layout

The frontend supports two distinct layout modes: a **desktop layout** using Golden Layout for a multi-panel dockable interface, and a **mobile layout** using a tab-based single-panel view with column navigation. The application automatically detects which mode to use at startup.

## Device Detection and Layout Selection

Layout mode is determined in `frontend/app/initialization/layoutManager.js` via `determineLayoutMode()`:

1. **URL parameter override** (highest priority):
   - `?layout=mobile` forces mobile layout
   - `?layout=desktop` forces desktop layout

2. **Auto-detection** (when no URL parameter is set):
   - Viewport width: `window.matchMedia('(max-width: 768px)')`
   - Touch capability: `'ontouchstart' in window || navigator.maxTouchPoints > 0`
   - Mobile layout is used if **either** condition is true

Once determined, the choice is applied by adding a CSS class to `<body>`:
- `body.desktop-layout-active` - desktop mode
- `body.mobile-layout-active` - mobile mode

These classes control which layout container is visible and which is hidden.

## Desktop Layout

**Implementation:** `frontend/app/layout/desktopLayout.js`

The desktop layout uses [Golden Layout](https://golden-layout.com/), a web-based window manager that provides a dockable, multi-panel interface.

### How It Works

1. A `GoldenLayout` instance is created and attached to the `#goldenlayout-container` DOM element
2. All panel components registered in the `centralRegistry` are registered with Golden Layout as component factories
3. A layout configuration is loaded from `layout-configs/layout_presets.json` (filtered by enabled modules)
4. The `PanelManager` is initialized to provide a runtime API for panel activation and creation

### Panel Arrangement

Panels are organized into **stacks** (tabbed groups) arranged in **rows** and **columns**. Users can drag, drop, resize, and rearrange panels. The layout is persisted to `localStorage`.

### Layout Presets (`layout-configs/layout_presets.json`)

The file defines named presets. Each preset specifies a tree of rows, columns, and stacks:

**`default` preset** - what a plain address opens: 3 columns, 11 panels (the last of the first column is Mobile Layout, which `full` does not list). Every other panel opens on demand (Quick Launch, or any `ui:activatePanel` / `ensurePanel`). A panel whose module the launch mode disables is dropped when the layout loads, by `app/layout/layoutFilter.js`.

| Column | Width | Panels |
|--------|-------|--------|
| Left stack | 20% | Quick Launch, Inventory, Tutorial |
| Middle stack | 35% | Console, Region Graph, Presets, Options |
| Right stack | 45% | Regions, Locations, Exits |

**`default+loops` and `default+flash` presets** - the `default` set plus the panels the named mode needs, at the end of their columns: `?mode=loops` adds Loop Stats (left), Loops and Menu (right); loop mode is entered from the Loops panel, so the mode needs its tab; on a layout without it, the loops module opens the Loops tab (without taking focus) once panels can be opened (`frontend/modules/loops/loopModeEntry.js`). `?mode=flash` adds Flash Panel, Tile Map Analyzer and Region Marking Tool (right). A mode named `X` with a `default+X` preset gets it in place of `default`; the other named modes (`discovery-entrance`, `discovery-fog`, `check-all-from-graph`) open the plain `default`.

**Dungeons** is in no small preset: on a small preset (`default`, `default+<mode>`) its tab opens (without taking focus) when the loaded rules list dungeons for the active player, which today means A Link to the Past and worlds derived from it, and closes on a world without (the module stays on; Quick Launch still opens it). Only a change into a world with dungeons opens it, so a tab closed by hand stays closed while such worlds are loaded. `full` keeps it for every world (`frontend/modules/dungeons/dungeonsTabFollower.js`).

**`full` preset** - every panel; the `default` list before the small default. Test modes load it (below).

| Column | Width | Panels |
|--------|-------|--------|
| Left stack | 20% | Quick Launch, Tutorial, Inventory, JSON, Storage, Modules, Loop Stats, Spoiler Checklist, Tests, Events |
| Middle stack | 35% | Console, Region Graph, Playback Bot, Presets, Editor, Editor (CM6), Options, Path Analyzer, Spoiler Test, Game State, Iframe Manager, JtA Game Data, JtA Action Queue, JtA Cost Debugger, Window Manager, Rule Converter |
| Right stack | 45% | Regions, Locations, Exits, Cost Debugger, Loops, Menu, Helpers, Dungeons, Iframe Panel, Window Panel, Proof Graph, Proof Queue, Flash Panel, Tile Map Analyzer, Region Marking Tool, APWorld Editor, Maze Room, Maze Procgen Lab, Seedling Procgen Lab, Substrate Registry, Text Adventure Substrate, JtA Substrate, Idle Loops Substrate, Flash Substrate, Bounce Demo, Cloudberry Kingdom, Noiz2sa, Procgen Pipeline, Bounce Region Editor |

**`compact` preset** - 2-column layout:

| Column | Width | Panels |
|--------|-------|--------|
| Left stack | 50% | Console, Quick Launch, Inventory |
| Right stack | 50% | Locations, Regions |

The active preset is selected via the `activeLayout` application setting (defaults to `"default"`), resolved at boot by `app/layout/layoutPresetChoice.js`:

1. `?layoutPreset=<id>` in the address loads that preset (`?layout=` is a different parameter: it forces `mobile` or `desktop`).
2. When the setting is a small set (`default` or a `default+<mode>`), a test mode (any `?mode=test…`) loads `full`, so the in-app tests see every panel.
3. The same for a page driven by automation (`navigator.webdriver`: every Playwright script, the box and CI gates included): it loads `full`; such a script passes `?layoutPreset=default` (or `default%2Bloops`; a typed `+` works too) to see a small set.
4. When the setting is `default` and a preset `default+<mode>` exists for the boot's mode, that preset.
5. Otherwise the setting is used as it is; an explicit preset (`compact`, `metamath`, …) is never replaced.

The mobile layout resolves the same way: a phone opens the small set (plus the mode's extras), and tests and automation get `full`.

The boot logs its choice and leaves it on `window.G_layoutPresetChoice` (`{id, reason}`).

### Key Features

- **Drag-and-drop** panel rearrangement
- **Resizable** columns and rows
- **Tabbed stacks** for grouping panels
- **Layout persistence** via `localStorage`
- **Module filtering** - disabled modules are removed from the layout before loading

## Mobile Layout

**Implementation:** `frontend/app/core/mobileLayoutManager.js`
**Styles:** `frontend/styles/mobile.css`

The mobile layout replaces the multi-panel Golden Layout with a single-panel view and a bottom navigation bar.

### How It Works

1. The `MobileLayoutManager` (a singleton) receives all panel component registrations, and gives every panel its place
   in a column (the preset's columns; a panel the preset does not list goes right after its `mobileAfter` panel, or at
   the end of the column its `moduleInfo.column` declares: 1 → the first, 3 → the last, otherwise the middle)
2. On `initialize()`, it builds a mobile-specific DOM structure:
   - A **content area** that fills the viewport (minus the bottom bar)
   - A **bottom bar** with left/right navigation buttons and a scrollable tab bar
3. The panels that open at startup are created synchronously (matching desktop behavior so event subscriptions work
   correctly). On a small preset (`default`, `default+<mode>`) those are the preset's panels; on any other preset
   (`full` for tests and automation, or a named one) they are every registered panel
4. Only one panel is visible at a time; switching panels hides all others and shows the selected one

### Opening and Closing Panels

- **Open on demand.** `panelManager.ensurePanel` (Quick Launch, the welcome card, `ui:activatePanel`, the tutorials)
  opens a panel that has no tab: it gets its tab in its column, its instance if it has none (a panel created late
  catches up on the boot events through `subscribeWithReplay`), and is shown. As on the desktop, a module switched off
  in Modules is refused unless the opener may switch it back on (Quick Launch), and a module never imported is
  imported first (`moduleManager.enableModule`).
- **Close.** With the Mobile Layout panel's **Show close (×) on tabs** on (it is off by default), every tab has a
  **×** (titled "Close <panel>"). Closing hides the panel and takes its tab away; the panel and its module keep
  running, and Quick Launch shows it as "running (no tab)" and opens the same panel again.
- **The Modules checkbox.** Switching a module off destroys its panel (its container's `destroy` runs the panel's own
  teardown) and takes its tab away, as on the desktop; switching it on creates a new one.

### The Saved Arrangement (the Mobile Layout panel)

The **Mobile Layout** panel (`frontend/modules/mobileLayout/`) saves an arrangement in localStorage
(`mobileLayout_arrangement`; pure store `frontend/app/layout/mobileArrangement.js`): 1–6 groups of panel types, in
order, whether the tabs show their ×, and the mini lines' settings (below). One arrangement serves every mode.

- **Where it applies.** On a small preset (`default`, `default+<mode>`) the saved groups replace the preset's columns.
  Tests and automation boot `full` and ignore them; the × option holds on every preset.
- **What it decides.** Grouping and order only. Which panels open at startup is still the small preset's list.
- **A panel it does not list** goes after its `mobileAfter` panel when that one is placed, else at the end of the
  group its declared `moduleInfo.column` names (`declaredGroupIndex`): 1 → the first group, 3 → the last, 2 or none →
  the **middle** group, `floor(n / 2)` (0-based: the right-of-centre group for an even count).
- **A panel it lists that this page lacks** (a mode without it) is skipped and keeps its saved place: registered
  later, it goes back before the first saved-later panel of its group.
- **On a phone** a change applies at once (`applyArrangement`, reached through the store's `onArrangementSaved`; the
  panel imports neither `panelManager.js` nor `mobileLayoutManager.js`). No tab opens or closes
  (but the Playback Bot's, when its line is switched); the panel showing stays shown.
- **On the desktop** the panel edits the saved arrangement only, in this browser's storage, and links to the mobile
  view (`?layout=mobile`, in a new tab).
- **Reset** (after a confirm) removes the saved groups and the mini lines' settings, so the defaults decide again; the ×
  option is kept.
- An unreadable saved value is ignored (the default is used, nothing throws) and left as it is until the next change.

### The Mini Lines (Mana, Checks, Playback Bot)

`frontend/modules/miniPanels/phoneLines.js` draws up to three lines above the panels; the Mobile Layout panel switches
them. They are apart from the desktop's mini row (`miniPanels_state`).

- **Stored** in the same key, as `mini: { mana, checks, bot: { on, group }, ownGroupOnly }`. A null `on` or `group` was
  never set: Mana is on (off where a test or automation boots `full`), the others off; Mana's group is the last, the
  others' the middle one. Save through `updateArrangement(change)`: it keeps every field it is not given.
- **Shown:** the line is on, the world has mana costs or Loop mode (Mana only), and, with `ownGroupOnly`, its group is
  in view (`miniLineInView`; a group without tabs hands its lines to the last group that has some).
- **When it is checked:** the layout manager calls `liveGroupsChanged()` from `updateNavigationButtons`, which every
  change of the groups, the tabs or the group in view goes through.
- **The strip** is put in before the panels' element, which never moves (that would reload a game page). Without a line
  it has no height. When its height changes, the panel showing is told as when the phone is turned.
- **The Playback Bot** is the running panel, lent by the layout manager (`lendPanel`): its tab goes without
  `ui:panelManuallyClosed`. `addPanel` (⤢, Quick Launch, a link) and Modules off take it back and switch the line off.

### Column Navigation

The mobile layout preserves the desktop's column grouping concept. Panels are organized into the same columns defined in `layout-configs/layout_presets.json`:

- The **tab bar** shows tabs only for panels in the **current column**
- **Left/right arrow buttons** switch between columns, skipping a column with no open panel
- Each column remembers its last active panel
- On first load, the **middle column** is shown with its first panel active

### DOM Structure

```
.mobile-layout-container
  .mobile-panel-content          (full viewport, holds all panel instances)
    .mobile-panel-instance       (one per panel, absolutely positioned, display toggled)
  .mobile-bottom-bar             (fixed at bottom)
    .mobile-nav-btn.mobile-nav-left   (column left arrow)
    .mobile-tab-bar              (horizontally scrollable tabs for current column)
      .mobile-tab                (one per open panel in current column)
        .mobile-tab-icon
        .mobile-tab-label
        .mobile-tab-close        (the × that closes the tab; only with "Show close (×) on tabs" on)
    .mobile-nav-btn.mobile-nav-right  (column right arrow)
```

### Mock Container

Since panels expect a Golden Layout container object, the mobile layout manager creates a **mock container** for each panel with:
- `element` - the panel's DOM element
- `width` / `height` - content area dimensions
- `on(event, handler)` - event listener (supports `'destroy'`, fired when the Modules checkbox switches the module off)
- `emit(event)` - event emitter

This allows panel classes to work identically in both layout modes.

### Key Features

- **Single-panel view** - one panel visible at a time
- **Bottom tab bar** - scrollable, with auto-scroll to active tab
- **Column navigation** - left/right arrows to switch panel groups
- **Orientation handling** - listens for `orientationchange` and calls `onResize()` on the active panel
- **Touch-friendly** - all interactive elements meet 44px minimum touch target size

## Responsive CSS Breakpoints

Defined in `frontend/styles/mobile.css`:

| Breakpoint | Condition | Layout |
|------------|-----------|--------|
| Phone | `max-width: 768px` | Mobile layout, 60px bottom bar, single-column grids |
| Phone landscape | `max-width: 768px` + `orientation: landscape` | Mobile layout, 50px bottom bar, smaller tabs |
| Tablet (touch) | `769px - 1024px` + `pointer: coarse` | Mobile layout, 70px bottom bar, larger tabs, 2-column grids |
| Desktop | `> 1024px` or non-touch | Golden Layout, multi-panel dockable interface |

### Touch-Friendly Adjustments (Mobile)

- Buttons and inputs: minimum height 44px, font-size 16px (prevents iOS auto-zoom)
- Checkboxes and radio buttons: minimum 24px
- Grid layouts collapse to single column on phones, 2-column on tablets
- Tablet held sideways (touch, landscape, 769px wide or more, 500px high or more): in Locations and Exits long words break and the boxes of a rule stand closer together, so that no text leaves its card (⚖ the maintainer 2026-12-28)
- Body scroll is disabled (`overflow: hidden; position: fixed`) to prevent scroll conflicts
- Smooth touch scrolling via `-webkit-overflow-scrolling: touch`

## Layout Mode Visibility

The two modes are mutually exclusive via CSS:

```css
/* When mobile is active, hide Golden Layout */
body.mobile-layout-active .lm_goldenlayout {
  display: none !important;
}

/* When desktop is active, hide mobile elements */
body.desktop-layout-active .mobile-layout-container,
body.desktop-layout-active .mobile-tab-bar {
  display: none !important;
}
```

## Architecture Diagram

```
                    layoutManager.js
                    determineLayoutMode()
                          |
              +-----------+-----------+
              |                       |
         Desktop Mode            Mobile Mode
              |                       |
    desktopLayout.js      mobileLayoutManager.js
              |                       |
    Golden Layout instance    MobileLayoutManager
    + PanelManager                    |
              |               Bottom tab bar
    Dockable multi-panel      + column navigation
    drag/drop interface       + single panel view
              |                       |
  layout-configs/             layout-configs/
      layout_presets.json     layout_presets.json
         (panel arrangement)     (column grouping)
```

## Related Documentation

- **[UI and Layout System](./ui-and-layout.md)** - Golden Layout integration and panel component pattern
- **[Creating Modules](./creating-modules.md)** - How to build modules with UI panels
- **[Architecture](../architecture.md)** - Overall system architecture
