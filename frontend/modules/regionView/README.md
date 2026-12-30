# regionView — the shared region view model and actions

A library, not a panel (no `index.js`, no `moduleInfo`). It holds what a region view **knows** and what it **does**,
with no renderer in it, so the Region Graph (Cytoscape) and the Region Map (step 3b, canvas) give the same answers.
Report: `CC/docs/region-map/step2-view-model.md`.

| File | What | Who uses it |
|------|------|-------------|
| `regionViewModel.js` | Pure functions of (snapshot, staticData, discovery context): `isRegionReachable`, `locationState`, `locationCounts`, `regionInteriorState`, `regionColorState`, `exitState`, `regionDiscovery` / `locationDiscovery` / `exitDiscovery` (the ONE hide/placeholder decision), `displayGroupsOf` + `aggregateCounts` / `aggregateVisibility` | Region Graph (`graphDataManager.js`), `regionViewState.js`; `isRegionReachable` also replaces the inline region-reachability tests in Exits (`exitUI.js`), Regions (`regions/index.js`, `navigationManager.js`, `regionBlockBuilder.js`) and `commonUI.js`'s region and location links (region-view-dedup, `CC/docs/region-map/dedup.md`) |
| `regionViewState.js` | `createRegionViewState(handles)`: subscribes to the Region Graph's triggers, recomputes at most once per animation frame, `get()` a frozen view, `subscribe`, `refresh`, `dispose` | Region Map (step 3b). The Region Graph keeps its own wiring |
| `regionActions.js` | The ⛓ restart step, path edits (add, overwrite; always all the way), location checks (single, bulk), select/show publishes. Explicit handles in, a result out (`{ ok: false, reason: 'no-path' }`). The one-step moves and option left in CA-S3 with their last caller | `clickActions.js`; Region Graph (`navigationManager.js`, `graphInteractionManager.js`); Region Map (`regionMap/regionMapClickActions.js`) |
| `clickActions.js` | The click-action registry: which named actions a click on a region or a location RUNS, per panel. `registerClickAction` / `unregisterClickAction` / `listClickActions` / `getClickAction` / `onClickActionsChanged`, `runClickActions`, the built-in path actions, `routeStatusText` / `clickStatusOf`, `migrateRegionGraphClickKeys` / `defaultClickActions` | Region Graph (CA-S2: `graphInteractionManager.js`); Region Map (CA-S3: `regionMap/regionMapClickActions.js`); the panel-owned actions (CA-S4: Regions, Flash, Discovery, the two centre actions; see below); apcalc and vibeCodingSim (the generic event) |
| `clickActionsUI.js` | The shared "On click" strip: `mountClickActionsStrip({ panelId, container, getSettings, saveSettings })`. Renders the registry generically, edits a panel's `clickActions` | Region Graph (CA-S2); Region Map (CA-S3) |
| `panelClickStrip.js` | The "On click" strip of a LIST panel (PANEL-CLICKS-1): its stored `moduleSettings.<panel>.clickActions`, the strip at the top of the panel, the run of one click. `mountPanelClickStrip({ panelId, host, eventBus })` → `{ strip, ready, getSettings, run, destroy }`, `listClickActionsSchemaEntry(panelId)` | Locations, Exits |
| `goToPicker.js` | The "Go to a region / location" picker's wiring, one copy for both maps: `pickerSelectors(prefix)`, `fillList(list, names)` (sorted `<option>`s), `setupGoToPicker({ root, selectors, lists, regions, locations, goRegion, goLocation })` → `{ refresh, say }` (refresh on open and on a box's focus; a trimmed, non-blank name goes to `goRegion` / `goLocation`). Each panel keeps its own markup, lists, actions and status wording | Region Graph (`regionGraph/nodePicker.js`, `rg-pick*`); Region Map (`regionMap/regionMapPicker.js`, `region-map-pick*`) |

## Rules

- **Nothing here imports Cytoscape, the DOM, a panel or a singleton.** Every collaborator is an argument (the
  discovery context's `discovery`, an action's `h.dispatcher`, …). `clickActionsUI.js` is the one DOM builder: it
  builds through its `doc` argument (the page's `document` by default), so the tests mount it on a fake.
  `panelClickStrip.js` sits above both and defaults to the app's settings manager; the tests hand it theirs.
- **Reachability comes from the snapshot.** `regionColorState` is the colour a view SHOWS (an accessibility filter or
  discovery can turn it off); `isRegionReachable` is raw. The Region Graph's location nodes follow the former — the
  equivalence run showed that switching them to raw reachability changes what they show.
- **Display keys are not rules regions.** `displayGroupsOf` folds sub-regions by each substrate's
  `compositeMap.displayRegionOf` (Seedling: `level_N__rRcC` → `level_N`). A key is never a move target and never
  looked up in `staticData.regions`; act on a group's members.
- **Dispatcher senders are per module.** An action dispatches through the dispatcher it is handed, so it goes out
  under the caller's module id. A panel registers its own `user:regionMove` / `user:locationCheck` senders (and its
  event-bus publishers) in `register()`, and picks its own `source` / `originator` strings. ⚠ `loops/loopModeExemptions.js`
  treats every `source` starting with `regionGraph`, `regionMap` or `regionView-path` as a planning click. A panel
  that routes its clicks through `clickActions.js` needs no prefix of its own (below); one that dispatches moves
  itself must add its prefix there if its clicks should be exempt the same way.
- **Remount = dispose.** A panel that remounts calls `dispose()` on its old view state.

## Click actions (`clickActions.js`)

What a click on a map panel, the Locations panel or the Exits panel DOES is a list of named **actions**, owned by panels, and a per-panel settings object
saying which of them a click runs. It replaces the Region Graph's seven "On Region Node Click" checkboxes.

**An action** is `{ id, owner, label, target: 'region'|'location'|'exit', kind: 'toggle'|'choice', choices?, order?, run(h,
ctx), summary?, choiceLabels?, initial?, offeredTo?, choiceOffered?, choiceLoaded? }`.

- The id is namespaced by its owner (`path.route`, `regions.open`, `flash.teleport`). A duplicate id throws, naming
  the owner that holds it.
- `run` gets the panel's handles and `{ panelId, target, regionName, locationName?, discovery?, settings, value }`,
  and returns the `regionActions` result shape.
- **Run order** (R8): `order` = `ORDER.path` (100), then `ORDER.check` (200), then panel actions (`ORDER.panel`,
  300, the default). Equal orders run in registration order. `ORDER.select` (50, CA-S4) runs BEFORE the path: the
  panel actions that replaced a `regionGraph:nodeSelected` listener (Flash's region teleport, Discovery's discover),
  which ran before any action because the Graph published that event first (the event itself was retired in CA-S5).
- `initial(panelId)` (CA-S4): the value the action has in a panel whose settings do not name it (`effectiveValue`).
  The strip writes it ONCE (`withInitialValues`, the strip's `seed()`), after which the stored value decides.
- `offeredTo(panelId)` (CA-S4): `false` hides the action from that panel's strip and clicks (a panel never offers to
  centre itself).
- `summary` (a string, or `(value) => string`) is the action's word in the strip's collapsed line (default: `label`);
  `choiceLabels` (`{ value: text }`) labels a choice's values in the strip. Both are optional and display-only.
- `choiceOffered(value, panelId)` (PANEL-CLICKS-1): `false` leaves one value of a choice out of that panel's menu (no
  "Add the check to the path" in Locations). `choiceLoaded(value)`: `false` while what the value needs is not on this
  page; the strip then offers it only where it is already chosen, as "(not loaded)".
- `onClickActionsChanged(listener)` tells a listener after every register / unregister (a plain listener list, no
  event bus); the strip re-renders on it.

**The built-ins** (owner `path`) call `regionActions.js` only:

| Id | Target | Kind | Values |
|---|---|---|---|
| `path.route` | region | choice | `{ from: 'pathEnd'\|'start' }` (always all the way), or `false` |
| `path.checkAll` | region | toggle | check every accessible, unchecked location there |
| `path.check` | location | choice | `'now'` (one `user:locationCheck`), `'bot'` (below) or `'addToPath'` (the parent region's `path.route`, then a path check; not in Locations; in Regions the check alone) |
| `path.takeExit` | exit | choice | `'now'` (the panel's own `h.takeExitNow`) or `'bot'` |

**"Send the bot"** (`'bot'`, ⚖ the maintainer 488d067e: a panel's click settings are its own). The action ASKS the
Playback Bot (`getBotSender()`, registered by `playbackBot/index.js` with `setBotSender`) and publishes nothing: no
check or exit event is ever taken from another module. With no sender a click answers `bot-not-loaded`. A strip whose
setting sends the bot shows the sender's `status()` as its second line, `Bot: …`.

- Their moves go out under `source: 'regionView-path-<panelId>'` (`pathSourceFor`), which loop mode classifies as
  planning. A panel-owned play action keeps its own source and stays gated.
- `locationChecksAllowed` (discovery's `disableLocationCheckUI`) blocks `path.checkAll` and `path.check`. It does not
  block `path.route`.
- `h.checkNow(ctx)` (optional): the panel's own immediate check, in place of the maps' (Locations: its pending card).
- Extra handles beyond `regionActions`': `h.originators = { check, bulkCheck }` (the panel's originator strings),
  and `h.beforePathExecute()` (optional; passed as the path edits' `beforeExecute`).
- ⚖ There is no "one step" (user, 2026-11-17T23:00:54Z: *"I think I want to entirely remove the "move player one
  step" option"*). A route goes all the way. A stored route that still carries a
  `distance` (none existed outside tests when this was ruled) is read without it.
- ⚖ No move without a way (the maintainer, 2026-12-30): "Move the player there" (`from: 'player'`) is gone, and an empty
  path is extended from where the player is, by a way. A stored route that is no choice is read as the default (`routeOf`).

**Settings** live per panel (`moduleSettings.<panel>.clickActions`; the schema entry comes with each panel's
adoption — the Region Graph's in CA-S2, default `defaultClickActions()`):

```js
{ enabled: true,                                    // the master switch: false → a click runs nothing
  region:   { 'path.route': { from: 'pathEnd' }, 'path.checkAll': false, 'regions.open': true },
  location: { 'path.check': 'now' } }
```

`runClickActions(panelId, target, ctx, settings, h)` runs every enabled action in run order and returns
`{ ran, results: [{ id, owner, result }], skipped: [{ id, reason: 'unregistered' }] }`. An enabled id whose panel has
registered nothing is skipped and reported. It is never removed from the settings: `runClickActions` does not write
them.

**Migration** (`migrateRegionGraphClickKeys(old7)`, pure; a missing or non-boolean key takes its default):

| Today's keys | `clickActions` |
|---|---|
| `addToPath` | `path.route.from = 'pathEnd'` (wins over everything below) |
| else `overwritePath` | `from = 'start'` |
| else `movePlayerDirectly` | `from = 'pathEnd'` |
| none of those three | `path.route = false` |
| `movePlayerOneStep` | ignored (⚖ removed): the answer is the one the same keys give with it false |
| `showRegionInPanel` | `regions.open` (the Regions panel's action; it registers it itself) |
| `checkAllLocationsInRegion` | `path.checkAll` |
| `addLocationsToPath` | `path.check = 'addToPath'`, else `'now'` |

`defaultClickActions()` is the migration of the seven old defaults: route from the path end, and open the Regions
panel. `clickActions.equivalence.test.js` drives the Region Graph's handlers from BEFORE CA-S2 (kept verbatim in
`legacyRegionGraphClicks.testkit.js`) against its adopted ones for every combination with `movePlayerOneStep` false,
on a region and a location click: the same `regionActions` calls, with the same arguments. Only the `source` differs
(and the order between the play and Regions-panel channels, R8). The rows with `movePlayerOneStep` true are classified
there: they are what the removal changes.

## The panel-owned actions (CA-S4, design §4.2)

Each is registered by its owner's module (a panel that is not loaded registers nothing) and starts per panel
(`initial`); `PANEL_ACTION_IDS` names them, and the Region Map's first-run copy of the Graph's config leaves them out
(`withoutPerPanelInitials`) so each panel seeds its own.

| Id | Owner (file) | Target | Order | Graph starts | Map starts | Run |
|---|---|---|---|---|---|---|
| `regions.open` | Regions (`regions/regionsClickActions.js`, CA-S2) | region | panel | migrated (`showRegionInPanel`) | the Graph's, copied | Show All off when the route edits the path, then `ui:activatePanel` + `ui:navigateToRegion` |
| `regions.scrollTo` | Regions (same file) | location | panel | off | off | `ui:activatePanel` + `ui:navigateToLocation` |
| `flash.teleport` | Flash (`flashPanel/flashClickActions.js`) | region | select | off | off | `_teleportToRegion` |
| `flash.teleportLocation` | Flash (same file) | location | panel | off | off | `_teleportToLocation` |
| `discovery.discover` | Discovery (`discovery/discoveryClickActions.js`) | region | select | on (today's listener) | off | `handleRegionClicked`: discovers only with `enableDiscoveryMode` AND `clickDiscoversRegion` (loop mode: off) |
| `regionGraph.centre` | Region Graph (`regionGraph/regionGraphCentreAction.js`) | region | panel | not offered | off | animate every Graph onto the node; a Graph whose tab is hidden centres when shown (`pendingCentreOn`, G4) |
| `regionMap.centre` | Region Map (`regionMap/regionMapClickActions.js`) | region | panel | off | not offered | `RegionMapUI.centreOnRegion`; a hidden Map centres once it has a size (`_pendingCentre`, G4) |

Flash's actions are registered while its game can teleport (`gameConfig.teleport`) and unregistered on teardown.
⚖ user 2026-11-20T16:29:00Z, *"Per-map option (Recommended)"*: a click teleports only through the clicked panel's own option. PANEL-CLICKS-2 took the
Flash panel's box away: no other panel's check teleports.

**"In Loop mode"** (PANEL-CLICKS-2, ⚖ the maintainer 2026-12-20, 6cbdbfed): the Loops module registers
`loops.queueLocation` (location) and `loops.queueExit` (exit), `loops/loopClickActions.js`, shown while Loop mode is on.
A choice other than "Same as above" takes the place of `path.check` / `path.takeExit` for that click: the panel's own
event goes out with `loopQueue: 'append' | 'rebuild'`, and only `loops/loopEvents.js` reads that field. No other sender
sets it, so a game's own check never goes into the queue.

The descriptor fields it uses, open to any panel's action: `shown()` (`false`: not listed, not run, not in the line),
`replaces` (the id it stands in for while it is on), `offLabel` (the words of the "off" choice) and
`confirmChoice(value)` (a question asked when the value is chosen; "no" keeps the old choice).

**Switched off in Loop mode** (⚖ the maintainer 2026-12-27, 5f658445, 979c1b56): `offNow(value, ctx)` answers why
a value does nothing now, or null. The strip shows the value grey; a click by it runs nothing and the clicked panel says the
answer (`refusal` in the result). The stored choice is kept. The Loops module gives the
answers (`setLoopRules`); without it nothing is off.

**The generic click events** (`REGION_CLICKED` / `LOCATION_CLICKED`, design §4.3): `regionView:regionClicked`
`{ panelId, regionName }` and `regionView:locationClicked` `{ panelId, regionName, locationName }`, published by both
map panels (the Region Map since CA-S3, the Region Graph since CA-S4) on every click, before the actions. apcalc and
vibeCodingSim listen to `regionView:regionClicked` FILTERED to `panelId === 'regionGraph'` (`isClickFromPanel`): they
hear what they heard before (⚖ user 2026-11-20, session 84c8ab35: *"Region Graph only"*). They are the ONLY click
events the maps publish: CA-S5 retired `regionGraph:nodeSelected` and `regionMap:nodeSelected` (and
`regionActions.publishNodeSelected`), which nothing in the app heard any more.

## The "On click" strip (`clickActionsUI.js`)

`mountClickActionsStrip({ panelId, container, getSettings, saveSettings, doc? })` → `{ element, render, seed,
setExpanded, isExpanded, destroy }`. The host keeps its `clickActions` in memory (`getSettings()` is synchronous) and stores what
`saveSettings(next)` hands it (always a new object). It knows no panel and no action by name:

- **Collapsed:** one line — `On click: extend path · Regions — location: check` — and the ⏸ master switch
  (`enabled`; `▶` resumes). Paused, the line reads `On click: ⏸ paused`.
- **Targets:** `targets` (default Region and Location) names the lists a panel shows; with one, the line has no prefix.
- **`ask`** (default `confirm`): puts an action's `confirmChoice` question.
- **Expanded:** one list per target from `listClickActions(target)`. A `toggle` is a checkbox. A
  `choice` is a select whose first option is "off" (`false`): `choices` as an array is one select (the value is the
  choice), as `{ field: [values] }` one select per field (the value is `{ field: value }`, only the declared fields).
- **Unknown ids are kept.** An enabled id with no registered action (its panel is not loaded) shows greyed out,
  `<id>: <value> (not loaded)`; an edit elsewhere never drops it.
- It re-renders on `onClickActionsChanged`; the host calls `render()` when its settings change from outside.
- **Per panel (CA-S4):** it lists only the actions offered to `panelId`, each by its effective value (`initial` for one
  the settings do not name). `seed()` writes those initial values once, as `saveSettings(next, { seeded: true })`; the
  host calls it after its own load lands, and from then on a registration seeds the new action. A seeded save keeps a
  session override session-only (`hasOverride`), so an in-app row's own click settings are not cleared.

## Tests

`regionViewModel.test.js`, `regionViewState.test.js`, `clickActions.test.js`, `clickActions.equivalence.test.js`,
`panelClickStrip.test.js` (Locations, Exits and Regions, over the real panels' handlers), `panelClickActions.test.js` and `panelClickActions.equivalence.test.js` (CA-S4: the panel-owned actions, and base vs tip
with the four old listeners kept verbatim in `legacyNodeSelectedListeners.testkit.js`),
`reachabilityCopies.equivalence.test.js` (region-view-dedup: each replaced inline reachability test, kept verbatim in
`legacyReachabilityCopies.testkit.js`, against `isRegionReachable`), `clickActionsUI.test.js` (the strip, on `procgenCore/fakeEditorDom.testkit.js`), `regionActions.test.js` (it carries
`regionGraph/navigationManager.restart.test.js`'s restart cases too), and `regionGraph/regionGraphDispatch.test.js`
(the Region Graph's adopted handlers still dispatch through its own `moduleDispatcher`, with its originators).
In-app equivalence: `node scripts/dev/region-graph-class-snapshot.mjs --port=<port> --out=<dir>`, then `diff -r`
against `CC/docs/region-map/step2-dumps/before/`.
