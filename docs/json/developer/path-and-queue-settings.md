# Path and Queue Settings Ownership

This document clarifies which modules own which path and queue-related settings. Multiple modules interact with the player's path through the game world, and their settings serve distinct purposes.

## Settings by Category

### 1. Path Data Model (owned by `gameState`)

These settings affect how path entries are constructed and stored. They are the source of truth for path structure.

| Setting | Type | Default | Purpose |
|---------|------|---------|---------|
| `allowLoops` | boolean | `true` | Whether backward navigation creates loops or trims the path |
| `startRegions` | string[] | `['Menu']` | Starting regions; affects initial path and default trim target |
| `currentRegion` | string | `'Menu'` | Player's current position |
| `path` | array | (initial regionMove) | Ordered sequence of regionMove, locationCheck, and customAction entries |
| `regionInstanceCounts` | Map | (derived) | How many times each region appears in path |

**Access:** Use `gameState` public functions directly (e.g., `centralRegistry.getPublicFunction('gameState', 'setAllowLoops')`).

### 2. Queue Execution Behavior (owned by `loops/loopState`)

These settings control how the action queue is processed during loop execution. They do not affect path structure.

| Setting | Type | Default | Purpose |
|---------|------|---------|---------|
| `gameSpeed` | number | `10` | Action processing speed multiplier |
| `autoRestartQueue` | boolean | `false` | Restart queue automatically on completion |
| `isPaused` | boolean | `true` | Whether queue processing is paused |
| `repeatExploreStates` | Map | `{}` | Per-region flags for repeating explore actions |
| `instantMode` | boolean | `false` | Test mode: actions complete in one frame |
| `noManaDepletionReset` | boolean | `false` | Test mode: no loop reset on mana depletion |

**Persisted settings** (via `settingsManager`):
- `moduleSettings.loops.defaultSpeed`
- `moduleSettings.loops.autoRestart`
- `moduleSettings.loops.loopModeEnabled`

### 3. Queue Progress Tracking (owned by `loops/actionQueueManager`)

These are runtime tracking data, not user-configurable settings.

| Data | Type | Purpose |
|------|------|---------|
| `actionProgress` | Map (pathIndex -> 0-100) | Completion percentage per action |
| `actionCompleted` | Set of pathIndices | Which actions are finished |

### 4. UI Interaction Preferences (owned by `regionGraph`)

These control what happens when the user clicks on graph nodes. They are graph-specific interaction modes, not path settings.

| Setting | Type | Default | Purpose |
|---------|------|---------|---------|
| `clickActions` | object | `{ enabled: true, region: { 'path.route': { from: 'pathEnd' }, 'path.checkAll': false, 'regions.open': true }, location: { 'path.check': 'now' } }` | What a click runs, edited by the panel's "On click" strip (`regionView/clickActionsUI.js`). `enabled` is the master switch. `path.route` is `{ from: 'pathEnd' \| 'start' }` (extend the path, restart it from the start; always all the way) or `false`. A stored value that is none of these is read as the default (`routeOf`). `path.check` is `'now'` \| `'bot'` (send the Playback Bot) \| `'addToPath'` \| `false`. Other panels' ids (`regions.open`, …) are kept even when their panel is not loaded. Model: `frontend/modules/regionView/README.md` § Click actions |

`clickActions` replaced six of the old click keys (CA-S2): `addToPath` → `path.route.from = 'pathEnd'`; else `overwritePath` → `'start'`; else `movePlayerDirectly` → `'pathEnd'` too (a move without a way is gone); `showRegionInPanel` → `regions.open`; `checkAllLocationsInRegion` → `path.checkAll`; `addLocationsToPath` → `path.check: 'addToPath'`. The old "move one step" option (`movePlayerOneStep`) is removed and ignored. On first load with no stored `clickActions`, the panel migrates the old keys once and saves the result. Old keys already in a user's storage are left there, unread.

- **CA-S3** removed six of the old keys from the settings presets and has no reader for them: the Region Map now has its own `moduleSettings.regionMap.clickActions` (same shape, its own "On click" strip), whose first run copies the Region Graph's `clickActions` (§ the Region Map, `docs/json/developer/modules/regionMap.md`).
- **CA-S4** retired the last old key, `addLocationsToPath`: the schema entry, the five presets that named it, and CA-S2's mirror (a Region Graph strip save no longer writes it). A stored `addLocationsToPath` is left in place, orphaned (read only by the one-time migration, as the other six are). No old key is written.
- CA-S4 also added the panel-owned actions (`flash.teleport`, `flash.teleportLocation`, `discovery.discover`, `regions.scrollTo`, `regionGraph.centre`, `regionMap.centre`). Each panel's strip writes their first values into its `clickActions` once (`frontend/modules/regionView/README.md` § The panel-owned actions).
- PANEL-CLICKS-1: the Locations and Exits panels have their own `moduleSettings.locations.clickActions` (default `{ enabled: true, location: { 'path.check': 'now' } }`) and `moduleSettings.exits.clickActions` (default `{ enabled: true, exit: { 'path.takeExit': 'now' } }`), read and written by `regionView/panelClickStrip.js`. `'bot'` in either sends the Playback Bot.
- PANEL-CLICKS-2: the Regions panel has its own `moduleSettings.regions.clickActions` (default `{ enabled: true, location: { 'path.check': 'now' } }`) and no longer reads the Region Graph's. The Loops setting `moduleSettings.loops.clickToQueue` is gone: each panel's own `clickActions` holds `loops.queueLocation` / `loops.queueExit` (`'append'`, `'rebuild'` or `false`), used only while loop mode is on. Values stored under the old key are ignored.

### 5. Path Display Preferences (owned by `regions`)

These control how the path is rendered in the Regions panel. They do not modify the path itself.

| Setting | Type | Default | Purpose |
|---------|------|---------|---------|
| `showAll` | boolean | `false` | Show all regions (ignores path) |
| `showPaths` | boolean | `true` | Show full path vs. only the last region |

## Data Flow

```
gameState (path data model)
    │
    ├──► eventBus: gameState:pathUpdated
    │       │
    │       ├──► regionGraph (filters to regionMoves for visualization)
    │       │
    │       └──► regions (filters to regionMoves for panel display)
    │
    └──► loops/actionQueueManager (maps path to action objects + progress)
            │
            └──► loops/loopState (processes queue with execution settings)
```

## Shared Utilities

Path filtering logic (e.g., extracting only `regionMove` entries) is provided by `frontend/modules/shared/pathUtils.js` to avoid duplication across consumer modules.
