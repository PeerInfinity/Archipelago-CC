# Substrate Registry Reference

`frontend/modules/shared/procgen/substrateRegistry.js` connects the pipeline, the runtime player and the substrates: each substrate registers an **entry**, and consumers look entries up by `id` instead of importing substrate modules. This page documents the entry fields, the generated capability matrix, and how to add a substrate.

## Registry mechanics

The registry is a singleton with `register(entry)`, `get(id)`, `has(id)`, `getAll()` and a test-only `clear()`. `register` throws on a missing or duplicate `id`, so callers check `has()` first. It validates only `id` and `sharing`; every other field is a plain declaration that consumers check when they use it, so headless code can read any field without a browser.

Each entry is registered twice, both times behind a `has()` guard: when its `*Library.js` is imported (so `scripts/procgen/` CLIs and tests get a populated registry without panels), and again from the module's `register()` hook in the live app. Headless scripts depend on the first — see [Gotchas](./gotchas.md#substrate-libraries-register-on-import--headless-scripts-depend-on-it).

Entry factories build families of entries: `createFlashSubstrateEntry` (`flashSubstrate/flashSubstrateLibrary.js`) builds one per Flash game, and `createBounceSubstrateEntry` (`bounceDemo/bounceDemoLibrary.js`) builds on it for bounce. The Seedling entries use the Flash factory but render in the flashPanel — see [Flash Substrate](./flash.md#flash_seedling--a-real-games-map-as-procgen-regions).

## Entry contract

Every group after Identity is optional; consumers check for the fields they need when they dispatch. The [capability matrix](#capability-matrix) shows which entry carries which field.

### Identity

| Field | Type | Meaning |
|-------|------|---------|
| `id` | string | Unique substrate id (the matrix column headers). Used in sidecar entries, quota flags and every dispatch. |
| `label` | string | Display name for UI such as the panel-status overlay. |

### Runtime

| Field | Type | Meaning |
|-------|------|---------|
| `panelComponentType` | string | Golden Layout component type of the panel that renders this substrate's regions. |
| `loadRegionEvent` | string | eventBus event the panel subscribes to; procgenPlayer publishes it with the deserialized world when the player enters a region. |
| `exitOnArrival` | `(world, arrivedFrom, region) → {exitName, targetRegion} \| null` (optional) | The exit that a player who arrives there takes at once, without a step (a pit under the landing in the maze). procgenPlayer then sends that move itself (`moveOnArrival`). |
| `iframeId` | string | For iframe-hosted panels: the iframeAdapter id. procgenPlayer re-publishes the region's load event when this iframe announces `appReady`, so a load sent before the bridge subscribed is not lost. |
| `supportedFeatures` | string[] | Shared-library feature ids the substrate can realise (for example `logic_gate`, `nesw_exits`, `arbitrary_ap_locations`). |
| `deserializeWorld` | `(playable_payload) → world` | Builds a region's world for the warehouse. The world's `exits` must be a `Map` keyed by exit name (`procgenPlayer.handleRegionMove` calls `world.exits.has(exitName)`), and a payload's `manaEnabled: true` must be copied onto it (`procgenPlayer.getRegionInfo` reads the world). May throw to refuse a payload. |
| `serializeWorld` | `(world, …) → sidecar payload` | Inverse of `deserializeWorld`, used when writing `preset_sidecars` and at the end of procedural generation. |
| `sidecarFields` | `{ [payloadKey]: descriptor }` | Declares each top-level `playable_payload` key `serializeWorld` writes. Required on every entry with a `deserializeWorld`. |
| `apLocationNamesOf` | `(playable_payload) → string[] \| null` | *(optional)* The payload's AP location names, or `null` if it has none. If absent, the validity report says it did not check them. |
| `apExitNamesOf` | `(playable_payload) → string[] \| null` | *(optional)* The region's complete exit list from the payload. If absent, the exit check is skipped and the report says so. |

**Refused payloads.** A throw from `deserializeWorld` loses one region, not the document: through `procgenCore/deserializeRefusal.js` the warehouse and the composite map skip that region, and the sphere rebuild, which cannot drop a node, refuses the document with `SPHERE_REBUILD_REFUSALS.unreadablePayload`.

**Payload declarations.** `rules.schema.json` treats `playable_payload` as opaque, so the shape is declared on the entry. A descriptor is `{type, required?, enum?, derived?, description, schema?, references?}`; `references: {field, key}` means the value must equal a sibling entry's `payload[field][key]`. The vocabulary is `procgenCore/sidecarFields.js`: `validateSidecarFields` checks a declaration and `sidecarFieldsOf(entry)` merges it with the engine-written envelope (`exits`, `entrance`, `manaEnabled`, `fogEnabled`, in `ENVELOPE_SIDECAR_FIELDS`). An entry may not redeclare an envelope key (`ENVELOPE_REDECLARED`) except to mark it always written (`REQUIRED_ENVELOPE_FIELD`). Like every field except `id` and `sharing`, it is not checked by `register()`.

`scripts/procgen/check-sidecar-fields.mjs` checks every tracked `preset_sidecars` entry against its declaration with `sidecarPayloadErrors`, the same check the APWorld editor's validity report (`apworldEditor/sidecarIssues.js`) uses. Shared helpers include `flashZoneSidecarFields`, `tileGridApLocationNames`, `nameMapValues('ap_locations')` and `envelopeExitNames`.

### Playback

| Field | Type | Meaning |
|-------|------|---------|
| `getPlaybackController` | `() → PlaybackController \| null` | Used by the playback bot and by a Playback block of the loops module. `null` means no panel is mounted and the caller does nothing; an entry without the field has no bot. |
| `standStill` | `(on) → void` (optional) | A game with a clock of its own stands still exactly while it is covered (⚖ the maintainer 2026-12-27). procgenPlayer tells every entry on each `procgen:activeSubstrateChanged`: `true` unless `panelComponentType` is the active one's, so two entries of one panel get the same answer; and again when a page announces `iframe:appReady`. It is told the same answer repeatedly, and must take that. `true`: no step, whatever reaches the game meanwhile, and a pause of the player's own stays the player's. `false`: go on, with no time to catch up; the region's load may come just before it. An entry without the field has nothing that runs by itself, or stops with its region (`jta`, `omsi`: their bridges pause the game when the player leaves). |
| `playbackScope` | string (optional) | The condition the controller walks under, for an entry whose controller works only in some configurations. The capability chart's "The Playback Bot can walk it" cell is then ◐ with this text instead of ✓. `flash_seedling_gen`: `with the Flash Panel's JS runtime`. |

A **PlaybackController** has `play(rateHz?)`, `stop()`, `step()`, `instant()`, `reset()`, `setRate(rateHz)`, `walkTo(target)` with target `{ kind: 'location'|'exit'|'tile', name?, region?, x?, y? }`, and optional `replayActions(actions, { onComplete, onRefused, onStopped, departureExitId, instant, recording })`, which replays a recorded visit and leaves the region at its end: by its last action (the maze), or by crossing `departureExitId` after a recording that holds no departure (JtA, omsi). A controller that cannot play the recording may call `onRefused(reason)`, at once or later: the queue stops with the reason instead of waiting for the player. Optional `hold(onStill)` with `release({ over })` (the maze has them): Loops was paused, and what the game plays for it stands from the next step until Resume; `hold` answers `true` when something is held ([loop-recording.md](./loop-recording.md#the-playback-flow)). Optional `hasGoal(region)` (the maze has it): is a walk under way there; `undefined` for a region the controller doesn't show. A controller whose replay ends with the player still in the region calls `onStopped()`, during the call or later, and not beside `onRefused`: the block is then the player's for that visit, and the Loops gate no longer says that the queue is playing the room ([loop-recording.md](./loop-recording.md#the-playback-flow)). Optional `canRecord()` (none has it now; absent means yes): can a visit be recorded now? Optional `visitCutWhy()` (the maze): why the visit under way will not be kept, in the words of the Loops panel's line *Not recording …: why*; `null` while it will. When either answer changes, the controller's module publishes `loops:canRecordChanged`. Optional `notSavedWhy()`: the same for the visit that has just ended without a recording; Loops then says *Recording of … not saved: why.* Methods return `void` or `Promise<void>`; progress comes back as `user:locationCheck` / `user:regionMove` events. Iframe substrates implement it as a host-side proxy to a bridge in the iframe.

An optional `setInstant(on)` is called by the Playback Bot before each `walkTo`, with `true` when the bot is in Instant mode. It is for a controller whose walk is a request to its game, which must know the pace when the request goes out: the mystery controller asks the page's careful reader for one question, in one burst when `on`. The clock commands (`instant()`, `step()`) only follow the walk. No other controller has it.

The target of an exit that the player named, not the bot's route, carries `only: true`: the maze then takes no other exit to the same place. An optional `wayTo({ kind: 'location', name })` (the maze has it) answers `true` when one `walkTo` can take the player to that location now, also over the lines between several regions of one level. The Playback Bot asks it when the location is in another region than the player, and on `true` sends the location, not the route's next exit. Asking begins nothing. A controller without it is sent the exits. A target of the bot's Discovery source carries `discovery: true`; the maze aims some of those walks differently ([maze.md](./maze.md)). For the same source an optional `wayParts({ kind: 'location', name })` (the maze has it) answers with the regions that one `walkTo` goes through, `[]` while that walk is under way, or `null` without one: the bot takes it only when all of them are found.

An optional `perform(target)` acts on the target at once, where `walkTo` may only queue it for the controller's own clock (the text adventure's bridge does that). It also takes `{ kind: 'explore', region }`. A loops Bot block calls `perform` when the controller has it and never calls `play` or `step`.

`walkTo` may return `false` when the controller cannot take the target; the bot then stops on a named `error:` status instead of waiting. A controller can say why in a `lastRefusal` string, which the bot puts in the status. A controller that accepted a target and only later finds it cannot walk it publishes `playback:walkFailed` (`{ substrate, target, reason }`, `procgenCore/playbackEvents.js`) on the event bus, and the bot shows the same status. It can add `cause`, a fixed key and never a text, for which the Loops panel has a sentence of its own: `'notRunning'` (the game is not started, or its panel is closed) or `'noWay'` (its solver looked and found no way within its limits: it declined, or ran out of its work budget or time). Without one, or with another, Loops says its general sentence. Only the Seedling controller sets it, and not for a player who arrived inside a solid, where only a Restart helps. It can add `noPath: true` (only the maze does): it searched, and there is no way from where the player stands. For an exit the bot wants, the bot then restarts once and walks there from the start, where the world allows a Restart (*Restart as a route step*, playback-and-debugging.md). A controller with something to say about a walk that is still live publishes `playback:walkNote` (`{ substrate, target, note }`, same file). The bot shows the note after its status, and `note: null` clears it. The Seedling controller uses it for the solver mode's *solving…*. A controller whose game stops with its panel (an iframe page: every `PlaybackProxy`) answers `needsPanel()` with `true`; then, while that panel is closed (on the phone: has no instance, which a closed tab keeps), a Loops Bot or Playback block says that it waits for the panel. A controller without it is taken to play on without its tab (the maze), so nothing is said.

### Action labelling

| Field | Type | Meaning |
|-------|------|---------|
| `describeAction` | `(entry) → string` (optional) | How this substrate names one shared `actionQueue` entry (`'move E'`, `'check Chest'`). Recordings store no label, so every surface that shows an entry calls this. If absent, callers use the entry's `label`, then its `actionId`. The caller adds any `×n` suffix. The maze's is `describeMazeAction` in `mazeRoom/mazeKeys.js`. |
| `savedQueue` | `{draw(el, {recording}), itemNames, canOwe}` (each optional) | How a saved queue of this substrate is drawn in the Loops panel: `draw` puts one `.loop-queue-action` element per entry into `el`, with the entry's words as its title. Loops writes that title under the row when the element is tapped. If absent, Loops writes `describeAction`'s words. The maze's is `drawMazeLoopQueue` in `mazeRoom/mazeLoopQueue.js`, omsi's `drawOmsiLoopQueue` in `omsiSubstrateWrapper/omsiLoopQueue.js` (the game's pictures). `itemNames` (`{type: words}`) names items whose id is not a word, and `canOwe` (`[type]`) lists items that may go below zero, which get no "needs" (omsi's reputation). |

### Composite map

The composite map is the grid-of-regions canvas in the Procgen Pipeline panel and the APWorld editor's **Map** tab.

| Field | Type | Meaning |
|-------|------|---------|
| `compositeMap` | object (optional) | Declares that this substrate paints its own cells. If absent, the region is a generic box labelled with the substrate id. |
| `compositeMap.drawRegion` | `(ctx, region, { offX, offY, regionSize, tilePx, colors, source, requestRedraw })` | The painter, called once per placed region with the cell's canvas origin. `source` is the `{rules, playerId}` the grid was rebuilt from (or null); `requestRedraw` is the host's repaint (or null), for a painter whose content loads asynchronously. Kept in its own module (`mazeRoom/mazeCompositeMap.js`, `textAdventureSubstrateWrapper/textAdventureCompositeMap.js`, `flashPanel/seedlingCompositeMap.js`) so the library stays node-importable. |
| `compositeMap.artwork` | boolean (optional) | `true` when the painter draws a picture of the substrate's own content rather than a schematic. The maps' **Substrate art** checkbox (`drawCompositeMap`'s `substrateArt: false`) skips these painters, so their cells get the generic box. `flash_seedling` and `flash_seedling_gen` declare it; maze and text adventure do not, so the checkbox leaves them alone. |
| `compositeMap.locationTiles` | `(region, { rules, playerId }) → [{ location, x, y, kind }]` (optional) | Where each of the region's locations sits, in the substrate's own tiles. `kind` is `'item'` or `'event'`. A pure data hook for the Region Map panel. Seedling reads an item's tile from the payload's atlas (`locations[].tile`), an event's from its rules `obstacle` (pixels ÷ 16, same level only), and a generated room's from its payload's `locations[].cell`. |
| `compositeMap.displayRegionOf` | `(regionName, sidecar) → string` (optional) | The display key a whole-level view groups the region under. Seedling answers the payload's `atlas_region`, so `level_7__r0c3` folds onto `level_7` by data, not by name; a generated room answers its own name. The key need not be a region of the rules: a level split into sub-regions has no `level_N` region. |
| `compositeMap.alwaysBoxed` | `true` (optional) | The Region Graph draws this substrate's display groups (`displayRegionOf`) as labelled boxes in EVERY Sub-regions view, a group of one too when it folds under a key that is not its member; other substrates' groups in the same world follow the setting (`regionGraph/subRegionGroups.js` `boxedGroupsOf`). The box gets no +/− badge and is never saved. ActionNodes declares it (AN-REGIONS-1): its regions are boxes with their node cards inside; a graph without regions forms no group. |
| `compositeMap.layoutGraph` | `({ rules, player, sidecars, displayRegionOf, start, ...hookCtx }) → { nodes, links, start? }` (optional) | The substrate's half of the Region Map layout ([region-layout.md](region-layout.md)): the world's DISPLAY regions as `nodes`, and its connections as `links` `{ from, to, dir?, kind? }` — `dir` one of `N`/`E`/`S`/`W` or null, `kind` `'join'` (default: an edge transition), `'down'`, `'up'` or `'warp'` (a doorway or teleporter: drawn, never joins). `procgenCore/regionLayoutResolve.js` calls it when no stored `grid_cell` places the world and every sidecar's substrate declares the same hook. Seedling folds sub-regions onto their level, reads `kind` off the `exit_id` prefix (`out_stairsdown`/`out_pit` down, `out_stairsup` up; a join that is not an edge transition is `warp`, `seedlingEdgeTransitionOf`) and `dir` from the door's side (`seedlingSetMap.dirOfExit`), given the level sizes of an atlas it holds (`hookCtx.atlases` adds more). |
| `compositeMap.regionExtent` | `(region, { rules, playerId, sidecars, displayRegionOf, ...hookCtx }) → { w, h } \| null` (optional) | How big the region's whole level is, in its own tiles. The Region Map panel sizes its cells by it (cells sized by level, the default) and places the location squares against it; with no answer the cell is a uniform box and its squares go on generic places. Seedling answers a generated room's embedded `record` size, else the payload's atlas region `bounds` (the shipped atlases, plus any `hookCtx.atlases`). |
| `compositeMap.remoteLocationTiles` | `(region, { rules, playerId, sidecars, displayRegionOf }) → [{ location, displayRegion, x, y, kind }]` (optional) | The region's locations whose tile is in ANOTHER display region, with that region's key: the ones `locationTiles` leaves out. Seedling answers the events whose `obstacle.level` is another level, placed in the level that holds the object. A location neither hook places is listed by the Region Map as not on the map. |
| `compositeMap.drawRoute` | `(ctx, region, geom) → 'final' \| 'live' \| null` (optional) | The solver's route for the region's level, drawn over the art `drawRegion` drew, in the same `geom` (the Region Map and the Region Graph's map look call it through `regionMapCellDraw.drawCellRoute`, in exactly `drawCellArt`'s transform, while their "Show solver routes on tiles" toggle is on). Seedling draws the store's final route (solid white) or the solve in flight (white dashes), ◆ at each sword-dash, ✕ at the goal, placed through the bake's own letterbox; nothing before the bake is ready. A painter without it draws no route. |
| `compositeMap.solverRoutes` | `{ want(owner) → release, event }` (optional) | Where a map panel asks for the routes `drawRoute` reads: the store is fed only while some panel wants it, and `event` (Seedling: `seedlingSolve:routesUpdated` `{level, final}`) is published on each change. Seedling: `flashPanel/seedlingSolveRoutes.js`, a read-only tap on the solver's progress notes. |

`drawCompositeMap(canvas, grid, regionSize, { selection, tilePx, colors, registry, substrateArt, source, onCellArtReady })` in `procgenCore/compositeMapRenderer.js` draws empty and stub cells, borders, connections and the selection, and resolves every other cell through `substrateRegistry.get(region.render_hint ?? region.substrate)?.compositeMap?.drawRegion`. `source` reaches every painter as `geom.source`, and `onCellArtReady` as `geom.requestRedraw`. With `substrateArt: false`, a painter declaring `artwork` is skipped for the generic box. The module also exports `resolveExitTilePositions`, `fitTextToWidth`, `canvasPointOf`, `cellAtPoint`, `compositeMapDrawsArtwork`, `substrateArtToggle` (the shared checkbox), `TILE_PX` and `COLORS`.

**The Seedling cell** (`flashPanel/seedlingCompositeMap.js`, region-map step 1) draws the region's level as the JavaScript Seedling renderer draws it. That is the static room at tick 0, baked by `seedlingDemo/seedlingLevelBake.js`, the level-only baker that the maze's Seedling skin also wraps. The level is scaled to fit the cell, keeps its aspect ratio and is centred, and the exit squares are drawn on top.
- **Which level.** One resolver reads the payload only. An atlas region's `level` indexes the slot's map document (`region_atlas[p].map_document`, else `seedling-map.json`). A generated room's `record` is embedded in its payload.
- **Sub-regions.** A sub-region cell (`atlas_sub_region`) draws its whole level, with the tiles outside the sub-region dimmed (`atlases/seedling-subregion-partition.json`). One bake serves every sub-region of a level.
- **The draw is synchronous; the bake is not.** On a cache miss the cell draws the generic box and queues the bake. Bakes run lazily, at most two in flight, each in its own macrotask. When a bake lands, the painter calls `requestRedraw`, coalesced to one call per host callback per animation frame. Without a callback the cell stays generic. A failed bake keeps the generic box and is not retried; `seedlingCompositeMapStats()` names the failures.
- **Measured** (headless, 2026-11-14): `seedling_spiral_room` and `seedling_generated_room` take 1.3–1.4 s from map open to the last redraw on either panel; that includes the first load of the art and the map document. All 266 `seedling_playthrough` regions on a synthetic grid take 115 bakes (one per level, 0 failures) and 6.2 s.

### Loop mode

| Field | Type | Meaning |
|-------|------|---------|
| `loopSupport` | object | Which loops-panel features this substrate's regions get. If absent, none. |
| `loopSupport.queueActions` | string[] | Loop-queue action types that can be authored for a region: `'regionMove'`, `'locationCheck'`, `'explore'`, `'act'`. A named custom action (`explore`, `act`) is priced, completed and labelled by its row in `shared/procgen/loopCustomActions.js`. |
| `loopSupport.manual` | boolean | The region can be played by hand in loop mode. |
| `loopSupport.record` | boolean | The Record block mode is offered (requires `playback`); without it the default block mode falls back to Manual. `record` plus `playback` also turns on the strict loop-mode action gate and the live-play drain. |
| `loopSupport.playback` | boolean | Recorded visits can be replayed: by `replayActions` on fine-grained substrates, or by the loops executor for coarse ones. |
| `loopSupport.instant` | boolean | A Playback or Bot block can run in one burst (the per-block Instant toggle; summary substrates declare it without the toggle). For Bot blocks the toggle shows only when `loopState.regionBotHonorsInstant` holds (`instant`, `executeVia: 'solver'` and fine-grained), so wire the Bot before declaring all three. |
| `loopSupport.summaryRecording` | boolean | Summary capture: Record stores the visit's net result and Playback applies it instantly; regions are priced by time. A real recorder (`takeLastRecording`) wins if both are present. |
| `loopSupport.recordingNotSavedWhy` | string | For a substrate with `takeLastRecording`: how the Loops panel's line *Recording of … not saved: …* ends when a Record block was left by a click in a panel. See "The Record flow" in `loop-recording.md`. |
| `loopSupport.stepPrices` | object (optional) | For rooms that are paid by the step: what the walks of the Loops queue will cost, planned before they are made. `charges(world)`: does this room charge for steps now? `visitPlan({warehouse, region, door, entries, checked, savedQueues, arrivalKey})` → `{world, key, entryKeys, plan}` or null: `plan()` is a generator that stops after every search and returns `{rows, exit}`, one `[{region, location}]` or null per entry, and the exit the last step takes. Equal `key` and `entryKeys`, equal walks. `priceOf({world, region, check})` → `{base, cost}` of one step, `base` without XP. Loops shows these prices and the Playback Bot decides by them (`loops/walkPrices.js`); nothing is charged by them. The maze declares it (`mazeRoom/mazeQueuePrices.js`). |
| `loopSupport.playClock` | boolean | The substrate's page reports whether its own clock runs (`substrate:playClock` {region, running[, stats]}, through `flashSubstrate/bridge.js` `setPlayClock`); a summary region whose last report says stopped is not drained and its seconds are not recorded. A report whose `stats` carry `gameSeconds` is charged per game second played instead, and a summary keeps the last `stats` as `playStats`. Without it, reports are ignored. See [loop-recording.md](./loop-recording.md#the-play-clock). |
| `settlePlayClock` | `(region) → report \| null` (optional; top-level entry field) | For a play clock the host POLLS: report the clock of the visit to `region` now, so Loops can charge the play since the last poll when the park ends (`loopState._settlePlayClockTail`; the Seedling entries' `settleSeedlingPlayClock`). A page that reports on every game second and every stop needs none. See [loop-recording.md](./loop-recording.md#the-play-clock). |
| `playClockReports` | `() → boolean` (optional; top-level entry field) | For an entry with `loopSupport.playClock`: false while the version of the game that is mounted never reports its clock, so Loops charges it by the wall clock. Absent or anything else: Loops charges nothing before the region's first report. A report left by another version is ignored while it says false. Seedling's entries declare it for the Flash runtime (`seedlingPlayClockReports`), Bounce's for its Doodle Jump look. |
| `loopSupport.oneBlockPerSharedWorld` | boolean (optional) | The regions of one `shared_world` are one block of the Loops queue, with one cost and one XP pool. See [Level blocks](./loop-recording.md#level-blocks). |
| `loopSupport.oneBlockPerDisplayRegion` | boolean (optional) | The regions of one display region (`compositeMap.displayRegionOf`) are one block of the Loops queue, each keeping its own cost and its own XP pool. See [Subregions](./loop-recording.md#subregions). |
| `loopSupport.endsBlock` | `(entry) => boolean` (optional) | With `oneBlockPerDisplayRegion`: whether this queue entry leaves its region, so that the next entry there begins another block. |
| `loopSupport.leadsTo` | `(entry) => string \| null` (optional) | With `endsBlock`: a region of the rules that the entry leads to. Only entries of that place fit after it; null or no hook: whatever follows fits. |
| `loopSupport.samePlace` | `(a, b) => boolean` (optional) | Whether an action of region `b` is performed from region `a` with no move. An empty queue then takes an entry of `b` when `a` is the loop start. |
| `loopSupport.whyNotWalk` | `(region) → {code, text} \| null` (optional) | Why a plain, free move to `region` is no way there now: the game has a paid way of its own. A panel's click does not go through such an exit in Loop mode. The entry's `actionGate` refuses the queued move itself. |
| `loopSupport.movesBefore` | `(region, path) → {actionName, params}[]` (optional) | The paid actions that belong in front of a planned move to `region` at the end of the queue `path`. Loops queues them wherever a move is planned: "Add it to the Loops queue", a map's route, the Loops panel's exits. Empty = none. |
| `loopSupport.shortWay` | `(steps) → steps` (optional) | A planned way over the rules' exits, `[{sourceRegion, targetRegion, exitName}]`, as it goes into the Loops queue. Action Nodes takes out the hops through other regions, so that no crossing is paid that the way does not need. |
| `loopSupport.exitMark` | `(world, move, roomOf) → {word, tile?: {x, y}} \| null` (optional) | What the exit is that `move` (`{sourceRegion, destinationRegion, exitUsed}`) names in the live room `world`: a word ("pit", "stairs") and its tile, for the name the player reads, *level_17 (pit r3 c12)*. `roomOf(region)`: another live room, or null. `loops/exitNames.js` makes the name, with row and column only where a block has several of one word to the same place. Null for a step to another part of the same level whose id does not say what it is. Null or no hook: the exit's own name in brackets where its block has several to the same place, else texts keep the words they have. Display only. |
| `loopSupport.exitPassedBy` | `(world, move, warehouse) → boolean` (optional) | Whether everybody who comes into the room goes on at once by another exit (`exitOnArrival`), so that nobody ever takes the one `move` names. Discovery as the Bot's source leaves it out, and a click with Loop mode off goes by the exit that is taken. |
| `loopSupport.exitShut` | `(world, move, warehouse) → string \| null` (optional) | Why nobody can ever walk to that exit, whatever is held; null for every other exit, a locked one too. The Loops panel shows it grey with these words, no click and no route queues it, and the Playback Bot leaves it out (`loops/exitShut.js`). |
| `loopSupport.openedCount` | `() → number` (optional) | How many places the substrate keeps open that no event tells of (a broken rock in the maze). The Playback Bot in Loop mode tries an exit that a walk found no way to again when this, the items or the events have changed. |
| `loopSupport.queueCheck` | `({regionName, locationName}) → {ok, text?}` (optional) | A location click for the Loops queue queues what earns the check, in place of a check entry (Action Nodes: the node's act). |
| `loopSupport.actionGate` | `(action) → {ok, reason?, code?}` (optional) | The START GATE: Loops asks it before the generic executor starts a queue entry of this substrate's region. `ok: false` stops the queue at that entry, records it (`loopState.lastActionRefusal`, the loops public function `getLastActionRefusal`) and publishes `loops:actionRefused` `{label, region, reason, code, …}`; the Loops panel shows it. The entry is never skipped. Mana is no gate's business. A gate that throws refuses, naming the throw. ActionNodes answers for `act` and for a move out of a node not cleared this loop ([action-nodes.md](./action-nodes.md#the-runtime)). |
| `loopSupport.authoredCosts` | boolean (optional) | The substrate AUTHORS its `loop_costs` entries: the cost class `authored` (`loopCostGenerator.classifyRegion`, tested first). A cost pass — the pipeline's `generateLoopCosts`, the Loops panel's Generate Costs — copies the region's entries from the block it is given, verbatim, and never re-prices them. ActionNodes declares it. |
| `loopSupport.strictQueueActions` | boolean (optional) | ENFORCE `queueActions` (ActionNodes AN-1b). Without it the list only hides controls (the Loops block builder draws no explore button for a region whose entry lists no `explore`). With it, a custom action the list does not hold — an explore, however it was queued — is refused at QUEUE time (`gameState.setCustomActionGuard`, installed by the loops module: `addCustomAction` / `insertCustomActionAt` append nothing and record `gameState.lastQueueRefusal`) and by the entry's start gate, code `action-not-offered` (`loops/strictQueueActions.js`). Opt-in: ActionNodes alone declares it ([action-nodes.md](./action-nodes.md#no-explore)); `loops/strictQueueActions.test.js` holds every other entry's explore unrefused. |
| `loopSupport.pool` | `() → {name, unit} \| null` (optional) | The loaded world's NAME for the shared pool (ActionNodes AN-TIME-2: a graph's `pool`, e.g. `{name: 'Time', unit: 'h'}`), or null when the substrate's world is not loaded. The Loops and Resources panels and their texts read it through `resourceChannels/poolName.js` in place of "Mana"; with none, every text is the old one. ActionNodes declares it (action-nodes.md § *Time windows, the clock and knowledge*). |
| `loopSupport.clockLine` | `(mana) → {now, left, leftText, ends} \| null` (optional) | The Resources panel's Time line for a world with a clock: the time now, what is left of the pool, and when the day ends (*Time: 11:00 · 6 h left · the day ends 17:00*); null without a clock. ActionNodes declares it (AN-TIME-2). |
| `loopSupport.placeLine` | `() → {region, text} \| null` (optional) | The Resources panel's place line: the region the player is in, and its words (*You are at the quay.*); null when no world of the substrate is loaded. ActionNodes declares it (AN-REGIONS-1). |
| `loopBot` | `{planLoop(context) → {kind, path, reason, lines, key}}` (optional) | The substrate plans whole loops for the Playback Bot. When every region of the loaded world (but its start regions) belongs to this substrate, the bot's loop runner asks it instead of planning one sphere-log target per loop (`playbackBot/substrateLoopPlanner.js`); `path` is the Loops queue to write, `lines` the reasoning log; `done` ends the run. With `context.continueFrom = {region, mana}` it plans the REST of the running loop (the runner's mid-loop replan when an item arrived, AN-3b). ActionNodes declares it ([action-nodes.md](./action-nodes.md#the-bot-planner), AN-3a). |
| `loopSupport.requiresLoopMode` | boolean | A loop game whose regions only work in loop mode; loops refuses a user loop-mode disable while one is loaded. See [loop-recording.md](./loop-recording.md#requiresloopmode--loop-game-substrates). |
| `loopSupport.executeVia` | `'solver'` (optional) | A Bot-mode block drives the substrate's PlaybackController and waits for the resulting event: its `perform(target)` where the controller has one, else `walkTo`. An `explore` action engages only a `perform` controller, and loops completes it at once. If absent, actions run on the generic timer. |
| `loopSupport.botActsAtOnce` | boolean | Each Bot action lands in one step, so the Bot has nothing for Instant to skip: the chart's "The Bot honours Instant" reads n/a, as it does for summary substrates. Declare it from a measurement (Instant ON and OFF take the same time), not as a way to hide a ✗. |
| `priceRegions` | `({rulesJson, sphereLog, playerId, params, preparePlanner}) → any` (top-level entry field) | Generation-time pricing (bulletml N5; Noiz2sa). When the pipeline builds a LOOP-MODE world, `buildRulesJson` calls the hook of every substrate the slot uses (`procgenPipelineEngine.js` `priceSubstrateRegions`, sorted by id) after the sphere log is embedded and BEFORE `generateLoopCosts`: it rewrites its regions' `playable_payload`s against the planned walk. A payload's `timeDrainPerSecond` is then the region's rate in `loop_costs` (the shared writer's SUMMARY rule; the runtime's Generate Costs reads it through `procgenPlayer.getRegionInfo`). `params` is the procgen params bag's part the entry's `defaultProcgenParams` names (`sphereConfigHooks.js` `pricingParamsOf`). `preparePlanner(planner)` makes a `CostPlanner` with its log loaded plan along [open ways](../modules/loopsCostDebugger.md#open-ways), as the block's own plan does; a hook that plans calls it before planning. A hook that throws leaves its payloads unchanged. See [noiz2sa.md](./noiz2sa.md#pricing-n5). |
| `takeLastRecording` | `() → SavedQueue \| null` (top-level entry field) | Pull and clear the recorder's last visit. Loops pulls it only when a Record block leaves through its expected exit. Its presence marks the substrate fine-grained, so declare it together with `record`/`playback`; otherwise loops treats the substrate as coarse and charges `loop_costs` on top of its own economy. |
| `wayOutNeeds` | `(region, resetCount) → string \| null` (optional; top-level entry field) | What the player has to do in this loop before a click on an exit in a panel may take them out of `region`, as the end of the line *You can't leave … yet: …*; null when nothing. Asked by the action gate. See "The action gate" in `loop-recording.md`. |
| `closeVisitHere` | `() → void` (optional; top-level entry field) | For a substrate with `takeLastRecording` whose level can be several regions in one block: the Loops queue ends with the step over a line inside the level that is being told now, so close the visit there, with no departure. Loops calls it just before it pulls `takeLastRecording`. Without it such a visit is not saved. See "The Record flow" in `loop-recording.md`. |

Loops sorts substrates into three capture categories in one place, `loopState._captureShapeFor`: **fine-grained** (has `takeLastRecording`; actions finer than a queue entry, and it charges its own live play, gated on loops' `livePlayRegion()`), **coarse** (no recorder; the block's queue entries are the recording) and **summary** (`summaryRecording`). Details: [Loop Recording and Block Modes](./loop-recording.md).

### Cross-substrate sharing

The optional `sharing` field declares which resource-channel categories a substrate takes part in; `register()` throws on an unknown category or bad shape. The host side is `frontend/modules/resourceChannels/`: helpers for in-process substrates, a router for iframe channel events (`substrate:resourceDelta`, `substrate:resourceBonus`, `substrate:resourceReset`) that rejects undeclared substrates, and the `crossSubstrate:itemGranted` notification. What a game does to its own items it tells Loops with `substrate:itemsChanged` ([loop-recording.md](./loop-recording.md#queue-annotations--what-a-recorded-visit-cost)).

| Field | Type | Meaning |
|-------|------|---------|
| `sharing.mana` | object (optional) | Takes part in the shared-mana channel (drain, refill, bonus, reset against the loop-mode pool). |
| `sharing.mana.loopActionDelegation` | boolean (optional) | Loops hands action execution and per-step charging for this substrate's `manaEnabled` regions to the substrate's own walker; for `loopModeMana` regions while its panel is there. |
| `sharing.items` | object (optional) | Offers consumables named `<substrateId>/<type>`, listed by exactly one of `types: string[]` or `getTypes(): string[]`; `grantItem` validates against it. |
| `sharing.stats` | object (optional) | Per-loop stats the HOST LEDGER keeps for this substrate (`resourceChannels/resourceLedger.js`): they only go up and reset with the loop. Same `types` / `getTypes` shape as `items`. Not transferable. |
| `sharing.resources` | object (optional) | Per-loop resources the host ledger keeps: they go up or down, never below 0, and reset with the loop. Same shape. A substrate that also lists them under `items` receives cross-substrate grants of them. |

#### Gifts between games

An item for a substrate with an `iframeId` can come while its page isn't there: never opened, or closed again. So the host keeps it until the page confirms it (⚖ the maintainer 2026-12-28).

- `crossSubstrate:itemGranted` goes out at the moment of the pick-up, with a number, `id`. Each time that page comes up (`iframe:appReady`), what it has not confirmed goes out again, in order, with `again: true`.
- The page answers `substrate:itemArrived { id }` once the game has the item, and ignores a number it has had. A bridge that never answers gets every gift again at each start of its page.
- Whoever counts grants ignores `again`, as Loops does.
- A new loop or another world empties the list. A reload of the app loses it. No number comes twice, after a reload of the app either: a game may save them.
- A substrate that runs in the app (no `iframeId`) gets the event once, without a number.

**The ledger.** One `ResourceLedger` (`getResourceLedger()` in `resourceChannelsLibrary.js`), configured by its owner for the loaded world: `getStat`, `getResource`, `snapshot()`, `apply({stats, resources}, {source})` (all or nothing; refuses a stat going down, a resource below 0, an unknown id or a fraction, each by name), `setBoosts` (which item gives what, and how many are held) and `resetRun()` (the loop's own part to 0). Every total is the loop's own part plus copies held × what each gives, read as 0 when below 0. Every change is published as `resourceChannels:ledgerChanged`. The **Resources** panel (`resourcesPanel.js`, component `resourcesPanel`) shows, for each substrate of the loaded world that declares a sharing category, the mana line, the ledger's values when that substrate owns it, and the boosts in effect.

### Editing

| Field | Type | Meaning |
|-------|------|---------|
| `roomEditor` | object | The room editor: open room i of a document and get one saved room back. `kind: 'panel'` carries `open({region \| record, base?, contract?, onSave})`, a panel launcher loaded by dynamic import, and `module`, the app module whose panel it opens (`regionEditors.openRoomEditor` enables it first, so a closed panel is re-created). `kind: 'lab'` carries `page` (the lab page, `maze` or `seedling`, each hosted by its own lab panel) and `arm` (its `?source=` for a set document). Resolved by `getRegionEditor(id)` in `procgenPipeline/regionEditors.js`. |
| `regionRoundTrip` | object | How a document region goes into that editor and back. `open({regionId, payload, region, itemPool, expectedItems})` returns `{session, unedited}`; `save(saved, ctx)` returns `{payload, exits, locations}`; either may be async. `{refused: '<why>'}` declares there is none. Optional `rules` (`procgenCore/roundTripRules.js`): `'authored'` when the payload's rules must equal the document's, `'derived'` (default) when rebuilt from geometry. Optional `looserRules({record, player, region, registry})` returns `{looser: [{kind, name}], undecided}`: the rules of a placed region that promise more than its room allows (the APWorld Editor warns after a save). Resolved by `apworldEditor/regionRoundTrip.js`. |
| `regionEditStatus` | function (optional) | `regionEditStatus(payload)` → `null` for a region nobody edited, else `{flagged, text}`: what an edited region's flag says. The pipeline shows it on the region row, after Save and under ④ Compile, and the APWorld Editor after Save, without naming the substrate. `flash_seedling_gen` declares it (an edited room the generator's oracle no longer certifies is `flagged`). |
| `exitSides` | object (optional) | What else in the payload is keyed by an exit's `side`: `{keys, relabel}`. `relabel(payload, moves)` is pure and applies `moves = [{exitId, from, to}]` together; the editor writes `payload.exits` itself. If absent, exit-side moves are refused. Read through `exitSidesOf` in `procgenCore/exitSides.js` by the APWorld editor and the pipeline's `moveSphereExitSide` / `swapSphereExitSides`. |

`unedited` is the baseline: if saving an untouched region would already change the document, the APWorld editor disables Edit and says why. A `lab` editor exchanges the document with its page over `load`, `navigate` (`?source=<arm>&room=<n>`) and `levelChanged` (a `procgenCore/labRoomEnvelope`); `onSave` fires only on the page's CLOSE of that room. See [When an edited room is saved](./stepped-pipeline.md#when-an-edited-room-is-saved).

For flash zones an exit's `side` keys `params.sidePortals` (`flashSubstrate/bridge.js`), so `flashZoneExitSides` re-keys that map in place and moves `params.backExitSide`, and bounce adds its `BOUNCE_EXIT_SIDES`. Substrates that only label exits by side declare `SIDE_AGNOSTIC_EXIT_SIDES`. The maze declares none: its exits are tiles, so moving one is a geometry edit. `sideMayHoldAnotherExit(entry)` allows a second exit on a side only when `keys` is empty. `sidecarFieldsRegistry.test.js` requires the field on every `'sides'` entry and no `'tiles'` entry.

### Build-time — procedural substrates

Implemented by `maze` (tile-grid helpers in `adapterPrimitives.js`), `text_adventure` (`textAdventureRoom.js`) and `flash_seedling_gen` (`seedlingDemo/seedlingGenRoom.js`, attached by `installSeedlingGenRoom` — see [Flash Substrate](./flash.md#generated-rooms-flash_seedling_gen)).

| Field | Meaning |
|-------|---------|
| `generateRegionCore` | Generate a region's core geometry/world from driver input. |
| `placeFromItems` | Place items and obstacles (the grid-growth placement path). |
| `placeFromRules` | Place gates, items and locations to satisfy the region's access rules. |
| `extractPathsAndObstacles` | Extract the access rules the generated geometry enforces, to check them against the authored ones. |
| `applyContentModules` | Optional post-build pass for content modules (the maze's hazards). |
| `regionBiomeOf` | Optional. `({params, regionId}) → {id} \| null`: the biome of a region whose spec names none, from the world's own setting. The engine calls it in `generateRegionProcedural` (before the room is sized) and `buildSubstrateRegion`, so it names no substrate. The maze answers its `params.mazeBiome`: one biome, or a mix picked by hash of the seed and the region id (content sets GEN-1, `mazeRoom/mazeRegionBiomes.js`; [Maze § Region biomes](./maze.md#region-biomes-randomly-placed-tiles)). |
| `recordedRegionParams` | Optional. The `regionParams` keys of the substrate's own world settings that every driver records in `procgen_metadata[p]` when they are present (`worldContent.recordedContentOf`), and that a rebuilt envelope reads back (`rebuildRegionParams`). The substrate's `buildRegionParams` adds a key only when it is not the default, so a world that sets none records nothing. The maze names `mazeBiome`, `mazeBiomeSeed` and `tileKinds`. |
| `conceptRealisations` | Optional. The substrate's half of the concept library: `{<concept id>: {tier, art?, placements?}}`, which concepts it can realise and how, checked by `assertRealisations`. `placeFromRules` selects a gate's realisation by its rule over the world's offered concepts (`selectRealisation`). See [Concepts](./concepts.md). |
| `featureRealisations` | Optional. The substrate's EDIT half of the feature concepts (`procgenCore/featureConcepts.js`): `{<feature id>: {fields, primitive, linkRole, claimsCells, tool, ops, draw, format, pending, derivation}}`, what an editor needs to author each feature, checked by `assertEditHalf` (`procgenCore/editHalf.js`). Editor-facing only: the planner never reads it. The maze declares it (`mazeFeatureEditHalf.js`). See [Concepts](./concepts.md#features-and-edit-halves). |
| `contentRoles` | Optional. The kinds of content the substrate can show from a content pack, as `{<role>: {accepts: {kinds} or {presents}, needs?: {look?, art?, text?}, why}}`; a pack's concepts fill them. `assertContentRoles` checks it, and `candidatesForRole` lists the pack concepts that fill a role. The text adventure declares `gate` and `item` (a mechanic concept's prose slots) and `place` (a room's name and description). See [Concepts § Content roles](./concepts.md#content-roles). |
| `defaultContentPack` | Optional. The substrate's built-in content pack, by id (a directory under `frontend/packs/`). A world's content stack starts with the default packs of the substrates in its mix, in registry order, and then adds the world's own `params.content` (`effectiveContentStack` in `procgenPipeline/worldContent.js`). See [Concepts § A world's content stack](./concepts.md#a-worlds-content-stack). |
| `fillRules` | Optional. The content-pack fill rules this substrate applies, by id (`procgenCore/fillRules.js`): `fillRulesOf(entry)` reads this list, and the pack resolver refuses by name a rule the table does not hold or lists as not yet built. An entry without it applies none. ActionNodes declares its list here (moved from the fill-rule table's `SUBSTRATE_FILL_RULES` row in AN-1b). See [Concepts § The fill rules](./concepts.md). |
| `documentAssembler` | Optional. `() => Promise<(ctx) => document>`: loads the function that builds this substrate's resolved document from a content pack's layers. The pack resolver (`packStructure/packResolver.js`) calls it; without it the resolver answers `document: null`. It is a loader, so a page fetches no assembler as it starts. |
| `contentDocument({content, mode, params}, io)` | Optional. The document the world's content set (`params.content`) gives this substrate, with the set's own numbers where `params.numbers` names it too, or `null` when the set has nothing for it or the layout takes none. Awaited where the content set is loaded (`worldContent.loadContentDocuments`); the spiral hands it to `pipelineConfigFromParams` as `document`. An entry that declares it refuses a run built without asking. Example: `jta` ([JtA](./jta.md#a-content-set-other-names)). |
| `contentNotes({content, mode, params, count}, io)` | Optional. Sentences the Procgen Pipeline panel shows under the Content set row: where the ticked set has no effect or ends early. `count` is the world's regions of this substrate. |
| `libraryItemsFor(document)` | Optional. `libraryItems` for a world not built yet: the rows under the document its content set gives it, or without one (`null`). The panel's item list reads it (`presetRun.mergedItemLib`). |

### What the player holds on arrival (`held`)

Every region generator may be handed one optional, substrate-agnostic field, `held`: the items the player is expected to hold on FIRST reaching the region being generated, under the world's logic. Its shape is `{ items: {<item>: <count>}, source: 'sphere' | 'arrival-approx', exact, sphere? }`, keyed by the identifier the growth mode deals and gates on.

- **Sphere growth** gives it EXACTLY (`sphereHeldItems`): every item instance of spheres 1..k, where k is the first sphere after which the region is reachable (the least sphere whose cumulative counts meet every entry gate on its path from the root, `gateCounts` included). A wave-k region gated on a sphere-k item holds spheres 1..k; the start holds nothing; a wave-0 filler gated on a sphere-1 item holds sphere 1. `sphere` names k.
- **Grid growth and the shuffled spiral** give the placer's arrival approximation (`heldFromArrivalInventory`: every item placed in an already-built region, counted; its keys are `accumulatedInventory`), with `exact: false`.
- **Top-down** gives none yet. Absent means unknown, and is never faked.

`held` is the sphere sweep's cumulative set at the arrival sphere. It is not a per-player guarantee in either direction: a player may arrive holding only the gate items, or arrive late holding items from later spheres. `exact: true` means "the exact sweep answer". It does not mean a guaranteed inventory, and it is not a lower bound.

Where it arrives (and `introduced`, below, beside it in the plan-less modes): `generateRegionCore(input)` as `input.held`; the zone path's context as `ctx.held`; a spiral content cell's `extractZoneRules(zoneIdx, ctx)` and `instantiateLibraryEntry(entry, ctx)` as `ctx.held`; sphere growth's `instantiateLibraryEntryForSpecs` and `instantiateAtlasEntryForSpecs` as `ctx.held`. It draws no rng and is written into no region, rules.json or sidecar. No substrate acts on it yet: a generator that destructures its input ignores it for free.

### A substrate's own rules (`markAuthoredRule`)

Where the pipeline has its own rule for an extracted location or exit, the engine REPLACES the extracted rule with it, so path-walk pollution never leaks into the world's logic. This happens in three places: sphere growth's composed gate (and its `True_` default for locations), top-down's source rule, and the sphere library tile branch's driver gate. The atlas branch already ANDs, and the shuffled spiral and grid growth keep extracted rules. The APWorld editor's *Library entry* source keeps them too: the region takes the room's own rules.

A rule the substrate itself AUTHORS is not pollution. One example is a generated Seedling room's key gate: `Has(<key>)` on the location behind its lock. The substrate MARKS that part with `markAuthoredRule(entry, rule)` (`procgenCore/authoredRule.js`) on the entry `extractPathsAndObstacles` returns, and the engine's override sites write `And(<pipeline rule>, <authored rule>)` instead (`keepAuthoredRule`; a `True_` pipeline rule counts as none, so the authored rule stands alone). Where the pipeline has no rule, the extracted rule stays as it is. An unmarked entry behaves exactly as before.

The mark is a non-enumerable, symbol-keyed property, so it never reaches rules.json, a `structuredClone`, a spread or a deep-equality check. It is read only on the object the substrate returned, between extraction and the override. Only `flash_seedling_gen` marks a rule today (its key gate), so no shipped world moves.

### Build-time — item introduction

A substrate may put an item of its own into a region. For example, a lock and the key that opens it, where the key is the substrate's item and not one the growth mode dealt. It declares this with `itemIntroduction`, read only through `procgenCore/itemIntroduction.js`:

| Field | Meaning |
|-------|---------|
| `itemIntroduction.introducibleItems(params)` | The items a region of this substrate built under `params` (the world's region params) can introduce, in preference order. `[]` means none under these params. Introducing item K means the region holds a location of its own carrying K, and every location the pipeline rules `Has(K)` stands behind what K opens. |
| `itemIntroduction.replayableItems()` | Optional. Every item the substrate can introduce under any params. A spec that already carries a request for one of them is replayed even when the regenerate's params would not have asked for it. Absent: `introducibleItems(params)`. |
| `itemIntroduction.exhaustedRefusal(regionId, items)` | Optional. The substrate's sentence for a region that would need an item when every listed one is already in the world. Absent: `introducible-items-exhausted`. |

**The request.** The realiser hands `generateRegionCore` an optional `input.introduce = { items: {K: 1} }`, and `{ items: {} }` when requests are on and the region is asked for nothing. It is derived from the spec (`introductionRequestOf`): one location holds a replayable item K, and another location's rule requires K. So a regenerate that passes a region's own document locations (the APWorld editor's `buildDocumentRegionSpec`) replays the first generation's request with nothing recomputed. A substrate without the declaration gets no `introduce`, and its input is unchanged.

**Sphere growth requests, and refuses what it did not request.** An unplanned key moves every later sphere, and the plan is sphere growth's oracle (one key-gate room, seeds 1–3, measured: `sphere count mismatch: computed 4, planned 3`). So the planner's pre-pass, `procgenPipeline/sphereIntroductions.js`, decides each declaring node's item before any region is drawn. It runs rng-free, after ②c and before ③. See [Sphere Growth](./sphere-growth.md). A built region that holds a declared item it was not asked for is refused by name: `unrequested-introduction`. Non-declared fixed items, such as a chest door's filler, are not affected. Grid growth, the shuffled spiral and top-down make no requests.

**The plan-less modes hand `introduced` instead.** Grid growth, the shuffled spiral and top-down make no requests. Each of their region generators is handed one more optional field beside `held`: `introduced = { items: {<item>: <count>}, source: 'run', exact: true }`, frozen (`introducedFromGrid`). It holds the items standing at the locations of every OTHER region built so far in this run, and leaves out the region being (re)generated. It is exact in every mode, because it is a fact of the run and not a logic estimate. A generator that introduces an item of its own picks one in neither `held` nor `introduced`, so two regions never introduce the same one. The proof is by induction: each draw avoids every item standing elsewhere, and a later draw sees it. It arrives where `held` does: `input.introduced`, `ctx.introduced` on the zone path, and on a spiral content cell's `extractZoneRules` and `instantiateLibraryEntry`. Top-down gets it too, although it has no `held`. Absent means unknown. It draws no rng and is never serialised. Sphere growth is NOT handed it. Its planner requests what a region introduces, and its `held` already counts each requested item (`spheres[w].introduced`), so a second colour source could only disagree with the plan, and the plan is the oracle.

**Regenerate replays, it never recomputes.** A region's record of its introduction is the region itself: the location holding K, and the location ruled `Has(K)`. A regenerate from a document derives the request from those (`introductionRequestOf`), so the region keeps its item, its location name and its rule. A top-down re-roll or substrate edit replays the recording (config + seed + edits) from a fresh ①. Each region therefore sees exactly the regions placed before it, and a re-roll of one region leaves every other region's introduction where it was, unless the re-rolled region gains or loses its own (named limit). A region whose introduced item guards no location carries no `Has(K)` in its document, so an editor regenerate does not replay it (named limit). This happens with a spiral or grid room dealt no item.

**The introductions report.** `procgen_metadata["<p>"].introductions = { requested, placed, notPlaced: {<reason>: <count>} }`. It is the SLOT's, like the rest of that block. `requested` counts the regions configured to introduce an item: their substrate's `introducibleItems(params)` is non-empty. `placed` counts the ones that hold an item they introduced; the driver's own items, such as a top-down source's same-named item, never count. `notPlaced` holds the rest, by reason. Each driver leaves a note on the regions it builds (`markRegionIntroduction`, under a symbol key, so JSON and `structuredClone` never see it), and `buildRulesJson` folds them (`introductionReport`). The field is ABSENT, never empty, when no region was configured, so every other world's metadata is unchanged. The reason names are declared once, in `INTRODUCTION_NOT_PLACED_REASONS`:

- `last-wave-of-plan` (sphere growth): the region is in the plan's last wave, so no later sphere can hold what its item opens.
- `batch-boundary` (batched sphere growth): the region is in its batch's last wave, and the next wave was not wired when it was decided.
- `no-host` (sphere growth): the next wave exists, and none of its regions holds a dealt item to move behind the lock.
- `filler-region` (sphere growth): a filler region. The planner asks no filler for an item, because it is not on the progression path.
- `not-drawn` (the plan-less modes): nothing was requested, and the region's own draw placed none.

`flash_seedling_gen` declares it: its key gate's five key items ([Flash Substrate](./flash.md#declarations-g9)). In the plan-less modes a generated room's key gate takes the least colour in neither `held` nor `introduced`. An explicit `keygate;type=N` whose key already stands elsewhere is refused (`keygate-colour-shared`), and so is a sixth key-gate room (`keygate-colours-exhausted`). `keygate-colour-not-allocated` stays only for a room handed neither a request nor `introduced`.

### Build-time — goal containers

A substrate may let a region's GOAL take a container other than its default. For example, a generated Seedling room asked for a goal chest makes its location 0 the chest instead of the torch pickup. It reports what happened by declaring `goalContainer`, read only through `procgenCore/goalContainer.js`:

- `goalContainer.noteOf(payload)`: one region's note, read off its SERIALISED sidecar payload (the bytes the world ships, after every re-roll). `null` means the region was not configured for a goal container. `{placed: true}` means it got one. `{placed: false, reason}` means it kept its default goal, and `reason` is a name the substrate declares once, or one from `GOAL_CONTAINER_NOT_PLACED_REASONS`.

**The goal-containers report.** `procgen_metadata["<p>"].goalContainers = { requested, placed, notPlaced: {<reason>: <count>} }`, the shape of the introductions report above. `buildRulesJson` folds the notes of the slot's own sidecars (`goalContainerReportOfSidecars`). It is the SLOT's, like the rest of that block. The field is ABSENT, never empty, when no region was configured, so every other world's metadata is unchanged. The one reason `procgenCore/goalContainer.js` names is `no-ap-location`: the container stands as the region's goal, but the region holds no AP location to be it (a spiral room dealt no item).

`flash_seedling_gen` declares it ([Flash Substrate](./flash.md#declarations-g9)). Its other reasons are the generator's own goal-chest refusals: `the-goal-chest-has-no-stance-pocket` and `the-goal-chest-pocket-is-not-legal`.

### Build-time — content sources (zone-based substrates)

A **content source** supplies existing region content by ordinal: its Nth planned cell becomes its Nth entry. The shuffled-spiral driver resolves one per cell through `resolveSpiralContentSource` in `procgenPipelineEngine.js`, and content slots draw no rng ([byte-identity](./stepped-pipeline.md)). The pool items a content cell holds were dealt to it up front by the spiral's [item layer](./stepped-pipeline.md#the-item-layer). The content sources are the zone games (`jta`, `bounce`, `omsi`) and `flash_seedling`, whose entries are real atlas rooms ([Flash Substrate](./flash.md#as-a-content-source-in-the-pipeline)).

| Field | Meaning |
|-------|---------|
| `zoneCount` | Pool size. `arrangeShuffledSpiral` allocates no more regions than this, and the APWorld editor's *Zone N* source (`apworldEditor/regionContent.js`) offers `0..zoneCount-1`. |
| `extractZoneRules(zoneIdx, ctx)` | Instantiate one entry: locations, per-side exit rules, obstacle defs and `playable_payload` fragment. In a spiral, `ctx.itemsToPlace` holds the pool items the item layer dealt this cell (the goal, `Victory`, among them on the goal cell), and the region must hold every one of them or the spiral refuses it by name. `ctx.goalOwned` says the engine places the world's goal, so the entry must not place a victory item of its own. |
| `spiralItemCapacity(ordinal)` | How many pool items the source's `ordinal`th region can hold (the engine caps it at `maxItemsPerRegion`; `Infinity` = as many as it is dealt). A source without it holds none, so it never receives the goal: bounce, `flash_seedling` and omsi are the ruled known gaps. jta answers its perk-free tasks (none with zone locations off); noiz2sa grows a location per item. |
| `fillerItem` | The item a location of this substrate holds when the engine takes a victory item off it (the spiral keeps ONE goal: a known-gap substrate's own victory becomes filler when the goal was placed elsewhere). Absent: the engine's slot filler, `Region Library Filler`. |
| `getSpiralContent()` | The installed content document, for the stepped pipeline's content step; `null` when none is installed. |
| `applyPipelineConfig(cfg)` | Install this source's pipeline config (called via `applySubstrateConfig`); `applyPipelineConfig({})` restores defaults. See [The Stepped Pipeline](./stepped-pipeline.md#spiral-mode--four-steps). |
| `pipelineConfigKeys` | The keys `applyPipelineConfig` reads, as a frozen array. Tested in `procgenCore/substrateConfigRecord.test.js`. |
| `pipelineConfigFromParams({params, quota, document})` | A panel-bag knob turned into this source's `growthParams.substrateConfig[id]` entry, merged by `presetRun.buildSpiralRun` for a quota substrate with no entry yet; `null` adds no key. `quota` is the substrate's region count; `document` is what `contentDocument` answered, absent when it answered none. `flash_seedling`'s `seedlingAtlasId` ([Flash Substrate](./flash.md#the-atlas-knob-and-the-swim-census)); jta's zone-location settings ([JtA](./jta.md#ap-locations-and-the-balance-solve)). |
| `recordablePipelineConfig()` | The part of the installed config a document should record (defaults included). `buildRulesJson` writes it to `procgen_metadata[<player>].substrate_configs[id]` for each declarer that realised a region. |
| `zoneConfigFromSlot({entries, locations, blocks, fetched})` | Read back the config one player slot's zones were built with, without installing it: `{ok, cfg, assumed, zoneCount, host}`, optionally `zoneNames` and `unplaceable`. The editor verifies `assumed` by re-extracting every zone. Returns `{ok: false, needs: [path]}` when served files are needed (`resolveZoneFetches` fetches them). A `recorded` config wins over read-back. |
| `zoneOfPayload(payload, cfg)` | The zone a region's payload plays, or `null`; the editor refuses a zone already in use. |
| `zoneSourceLabel` | The editor's name for this zone source. If absent, *Zone N*. |
| `regionSourceDefault` | `'zone'`: the editor's Region generation form opens on the zone source even though the entry also realises a spec (jta: its own zone keeps its perks, while Generate builds a sphere-style zone). Absent: the form opens on Generate unless the target has no realiser. |
| `onContentEdit(doc)` | Restamp a hand-edited content document (hash, id suffix, validation); idempotent. A changed id clears downstream steps. See [The Stepped Pipeline](./stepped-pipeline.md#spiral-mode--four-steps). |
| `rulesJsonBlocks()` | `rules.json` blocks this substrate's runtime reads, merged by `buildRulesJson` (and the APWorld Editor's initialise op) for substrates that realised a region, each under the slot (`{"<p>": block}`, rules F2). A key already present is refused, so one world cannot realise both Seedling entries (both write `flash_panel`). |
| `entranceShuffle` | `{atlasIds, loadHooks()}`: the atlases this substrate's ENTRANCE SHUFFLE runs over (ER E4b), and a loader for its hooks — `pool({atlasId})` → `{atlas}`, `classify(atlas)` → `{doorways, target_group_lookup, pinned, outOfScope}` (every doorway the shuffle may move, by a stated rule; a doorway no rule classifies is a refusal), `compile(atlas, {moved})` → `{rules}` (the substrate's own producer over the shuffled doc) and optional `checks(rules, ctx)` → reasons to reject a layout. `procgenPipeline/entranceShuffleSteps.js` (the `entranceShuffle` mode) resolves them with `entranceShuffleHooksFor(atlasId)` and never names a substrate. Seedling's `flash_seedling` declares the playthrough atlas; its hooks (`scripts/procgen/seedlingEntranceShuffleHooks.mjs`) are NODE-ONLY, so the mode runs headless (`runPresetHeadless`, `scripts/procgen/entrance-step.js`). |
| `restartWarp` | Declared when this substrate's runtime answers the Menu panel's Restart by warping the player to the start region (`procgenCore/restartWarp.js`'s `RESTART_WARP`). If any substrate that realised a region declares it, `buildRulesJson` writes `exporter[p].return_to_menu: true`: returning to the menu is always possible. It is a flag, never an edge (no region gets an exit into `Menu`). `region-atlas-compile.mjs` and the playthrough generator ask the same declaration. Position-aware readers honour it: `scripts/procgen/census-soft-locks.mjs` lists Restart-only regions as a diagnostic, the route survey may Restart, and the client's route planners (the Playback Bot, the region graph's one-step move) begin a route with a RESTART step when no walk exists (`procgenCore/restartRoute.js`). Seedling's two entries declare it; the maze's does not. One world of maze rooms has the flag all the same, because its producer asks for it: `seedling_playthrough_maze` (`maze.md`, "Restart from the Menu panel"). |
| `victoryItem` | Declares that a world with this substrate in its quota has a goal even when the scenario pool has no `is_victory` item. In the shuffled spiral and sphere growth the goal is always the one item `Victory` (`procgenCore/goalItem.js`); grid growth still completes on this item. |

A source that feeds a *document* into the pipeline (jta's dataset) declares `emitsSpiralContent: true` and names its config field with `spiralContentConfigKey` (default `datasetDoc`). Only jta is truly pre-built (indices into one game build); bounce generates its zones and stores them by value.

### Build-time — region geometry

| Field | Type | Meaning |
|-------|------|---------|
| `regionGeometry` | `'tiles'` \| `'sides'` (optional) | `'tiles'` (the default): each exit stands on a tile, so the engine writes `exits[].x/y`, `exits_placed[].tile_position` and `extracted_rules.exits[].position`. `'sides'`: exits are only sides, and the engine writes none of those and no `entrance` tile. Declare it on the entry, never as a factory default. |

`procgenCore/regionGeometry.js` holds `REGION_GEOMETRY`, `DEFAULT_REGION_GEOMETRY` and `geometryOf(entry)`, the only reader; unknown values are refused. When a tile region mirrors a sides-only neighbour's exit, the engine uses `perimeterMidpoint(side, regionSize)`, so maze regions do not change. omsi reaches the engine only through `assembleZoneRegion`; the sphere and top-down drivers refuse substrates without `generateRegionCore` or `generateZoneForSpecs`. A substrate with `generateZoneForSpecs` and no `generateRegionCore` (bounce, cloudberry, jta, noiz2sa) is built through the zone path, which gives every exit its own side, so such a room has at most four exits (`ZONE_PATH_EXIT_CEILING`). The top-down driver refuses a region with more by name before it builds anything (`zoneExitCeilingRefusal`). A `'sides'` geometry alone sets no such limit: `text_adventure` is `'sides'` but is built through its own `generateRegionCore`, which this limit does not cover.

### Build-time — generation cost

| Field | Type | Meaning |
|-------|------|---------|
| `generationCost` | `'light'` \| `'heavy'` (optional) | `'heavy'` means seconds per region, so the CI row `procgenPipeline/presetDefs.generate.slow.test.js` skips presets that use the substrate and requires the skipped set to equal `PRESETS_SKIPPED_AS_HEAVY`. Default `'light'`. Read by `procgenPipeline/presetRun.js` (`substrateGenerationCost`, `heavySubstrateIds`). |

`cloudberry` declares `'heavy'`: a game page boots, then a generator search per level (the deleted runner substrate declared it too). `flash_seedling_gen` declares `'light'` explicitly, with its measurements beside it: a room is one generator draw plus re-rolls, 0.1–1.5 s at 10×10, and its committed presets build in 0.3–0.7 s.

### Build-time — location capacity

| Field | Type | Meaning |
|-------|------|---------|
| `locationCapacity` | `{kind: 'unbounded'}` \| `{kind: 'tiles', capacityAt(size, params, demand)}` (optional) | How many locations a room of this substrate holds. `'unbounded'`: any number at any size (`text_adventure` lists its locations). `'tiles'`: `capacityAt` returns `{locations, gated}` for a room of `size`, or `null` where the floor is not a function of the size. The answer may also carry `ceiling: {locations, why}`, the most locations a room holds at any size. `demand` carries the room's `exits` and `biome`. |

The vocabulary is `procgenCore/locationCapacity.js`. `locationDemandOf(spec)` counts what a realiser spec asks for: locations that take a tile (one with an item or a rule that is not `True_`; an item-less `True_` location puts nothing on its tile and can share one), how many of those are gated, and the exits. `sizeForLocations(entry, start, params, demand)` returns the first size on the realiser's grow ladder (`start`, then `+REGION_GROW_STEP` per axis) whose capacity holds the demand. It returns `null` when the entry declares nothing or cannot answer. `generateRegionProcedural` starts a room at that size instead of re-rolling four times and growing a step per attempt. It never goes below the size asked for, and it keeps the retry-then-grow as a fallback. The spec field `sizeFromCapacity: false` builds at the size asked for. `topDownRoomSizes(layout)` gives the same size per placed region from the layout alone; the APWorld editor's Initialise preview prints it.

A capacity is a hint: a room above it still builds, because it grows. A **ceiling** is the exception. It is a budget of the game's that no size lifts, so a room past it cannot build at all. `locationDemandOf` also counts `listed`, every distinct location, because a budget spent per location is spent by an item-less one too. The ceiling bounds `listed`. `exceedsCeiling(entry, size, params, demand)` returns the ceiling a room exceeds, else `null`. `sizeForLocations` returns `null` past it, and callers refuse by name before any build:

- `generateRegionProcedural` throws `locationCeilingRefusal`'s sentence before the core runs.
- `topDownRoomSizes` reports `ceiling` per room, `planInitialise` collects them as `overCeiling`, and the Initialise preview refuses (`initialiseCeilingRefusal`). The form draws no Generate.

Without the ceiling, a capacity that stops growing met the ladder's plateau guard and answered the same `null` as an undeclared entry. The refusal then came only after the build.

The maze declares `mazeCapacityAt` (`mazeRoom/mazeLocationCapacity.js`). In an open room (the classic biome with `maxIterations: 0`, as top-down and the hub realise, or a room with no exit) every tile but the entrance and the exits is floor: `width × height − 1 − exits`. At most the site-percolation share `1 − 0.592746` of that floor may be gated, because a gate on a location's tile is a wall to the placer's reach. A walled room answers `null`. `mazeRoom/mazeLocationCapacity.test.js` holds the floor to what the placer lands. `apworldEditor/locationCapacity.slow.test.js` holds the gated share to the realiser's own growth over every committed classic slot: 11,422 of 11,442 rooms exact, the rest within −1 … +2 grow steps. `flash_seedling_gen` declares `genRoomCapacityAt` (`seedlingDemo/seedlingGenCapacity.js`). Its capacity is the smaller of two bounds. The floor is the interior less the start and the doors, G8's `roomCanHold` count, which growth lifts. The ceiling is the level's 30 persistence tags (`Game.tagsPerLevel`): one per location's pickup, which no size lifts. `gated` equals `locations`, because a Seedling location's rule is logic only and takes no floor. See [flash.md § Declarations](flash.md#declarations-g9).

### Build-time — region library entries (capture / instantiate / validate)

A **region library** stores a generated region as an entry and re-instantiates it into a later world. Implementations are in `mazeLibraryEntry.js`, `bounceLibraryEntry.js` and `cloudberryLibrary.js`; the atlas pool is `procgenPipeline/regionAtlasPool.js`.

| Field | Meaning |
|-------|---------|
| `captureLibraryEntry(region, meta)` | Turn a region into an entry. The maze stores geometry only (`carried_rules: null`); bounce and cloudberry store their rules verbatim (`carried_rules`). |
| `librarySaveLeavesOut(region)` | What `captureLibraryEntry` leaves out of this live region, in plain words, `[]` for nothing. "Save to library ▸" adds it to its line (`procgenPipeline/libraryEntryLoss.leftOutSentence`). The maze's is `mazeRoom/mazeSavedRoom.js`. |
| `instantiateLibraryEntry(entry, ctx)` | Rebuild a region from an entry for a slot, drawing no rng. |
| `instantiateLibraryEntryForSpecs(entry, ctx)` | Requirement-aware variant, used by sphere placement (`buildSphereLibraryRegion`) and the APWorld editor's *Library entry* source (`apworldEditor/regionRegenerate.js`): relabels openings onto the slot's sides and reassigns items. A zone substrate returns what each exit needs as `exitPaths` or `exitRules`, by side; the editor refuses an entry that leaves one unsaid. |
| `libraryEntryRefusal(entry, ctx)` | Why `instantiateLibraryEntryForSpecs` would refuse this entry for `ctx`, or `null`. The editor's picker disables such entries, and the engine's sphere library source does not pick them; there `ctx` also carries `entranceSide`, `entryGate`, `exitPlans` and `slot` (what the plan says the player holds, `procgenPipeline/librarySlotFit.js`), and the answer is one of that file's `SLOT_MISS` (`{stage, reason}`) instead of a sentence. Maze, bounce and Cloudberry check there that the player can get back out, reach the node's items and go on to every child. |
| `libraryEntryLoss(entry)` | What a placed copy of this entry would lose in a finished world, whatever the place, or `null`: `{parts, unnamed, handRules}` (plain words, fields without a plain word, and whether its hand rules would go unused). Sphere growth, the shuffled spiral and the editor don't use such an entry and say why in the sentence of `procgenPipeline/libraryEntryLoss.js`. The maze writes and reads the room back to find out (`mazeRoom/mazeLostParts.js`); a substrate without the field is asked nothing. |
| `regionLoss(region)` | The same question for a live region of the world, which goes into the file as it is: the same answer, or `null`. The pipeline's Compile stops on it (`procgenPipelineEngine.regionLossRefusal`, three rooms by name, then a count), and "Save to library ▸" refuses. The maze's is `mazeRoom/mazeWorldLoss.js`. |
| `tilePacksOf(payload)` | The packs of the special tiles in a room's payload, `[]` when none. The world's file names those it doesn't name anyway, for their pictures only (`procgen_metadata[p].tilePacks`, `concepts.md`). |
| `validateLibraryEntry(entry)` | Refuse an entry this substrate cannot instantiate. |
| `instantiateAtlasEntryForSpecs(entry, ctx)` | Instantiate a region-atlas entry (a piece of a real map): rules come with the entry, surplus exits are pruned, locations keep their names. |
| `lockExit(world, exit_id, rule)` | Put `rule` as a lock on an exit's cell of a placed library or atlas room. Sphere growth calls it for every exit the plan charges for (`lockPlannedExits`), top-down for the exits back ([locks and ways back](./stepped-pipeline.md#locks-and-ways-back)). Without it the rule stands in the world's file only. Returns the lock, or `null` when the cell has it already or holds a thing that stays. |
| `addFreeRow(world)` | Add one row of free floor under a placed room; every cell there was stays. Top-down calls it for a room cut in parts by its locks. Returns a function that takes the row away again. |
| `hazardsBlock(world)` | Do the room's moving hazards keep someone who comes in from an exit or a place they could walk to without them? Top-down asks it before it adds a way back to a room with hazards. A condition the hazard law can't read counts as an item that is there or not; a lock on an exit's own cell is not asked about, because nobody walks on over an exit. Over 10 items it answers `false`. |

`regionLibraryValidator.js` keeps its own `LIBRARY_V1_SUBSTRATES` list because it runs with nothing registered; `procgenCore/sidecarFieldsRegistry.test.js` checks it against the registry.

### Build-time — driver-facing adapter hooks (bounce, cloudberry, jta, noiz2sa, and the maze's panel subset)

Optional hooks the sphere-growth driver and the Procgen Pipeline panel read, so the engine never names a substrate. Semantics are documented at the consumers, `procgenPipelineEngine.js` and `sphereConfigHooks.js`.

- **Zone generation:** `generateZoneForSpecs` / `generateZoneForSpecsGen`, `buildZoneSpecs`, `gateableItems` (`null` means every item). The zone path calls the generator as `(zoneSpecs, {ordinal, entrance, held?})` (`held`: see *What the player holds on arrival* above). `ordinal` is which of the substrate's zones the region is: sphere growth's `sphereZoneOrdinal`, top-down's running count, or the APWorld editor's own or first free zone. A source whose regions are content reads it (jta's zones, noiz2sa's spans). `entrance` is `{side, requirement, counts}` for the region's way back and entry gate, or `null`; cloudberry reads it because its way back is a door of its own. A `…Gen` generator may yield an event carrying `await` (a promise). The asynchronous drivers wait on it before resuming (`yieldedWait`), and a synchronous drain does not. This is how cloudberry waits for its game page's generator ([Cloudberry](./cloudberry.md#build-time-generation-sphere-growth)). A substrate whose runtime does not enforce exit rules expresses the tree's gates as logic-only locks (`procgenCore/logicExitLocks.js`: jta, noiz2sa).
- **Own content only:** `ownContentOnly: true` on an entry whose zone generator realises only a region that IS the entry's installed content, and refuses any other spec by name. `regionRealiserKind` then answers `null`, so sphere growth, the APWorld editor's Initialise targets and a per-region override do not offer the entry, and `pipelineLayoutsOf` lists only top-down, where a caller names the region (`realisesOwnContent` in `procgenCore/substratePredicates.js`). `mystery` declares it ([Mystery Substrate](./mystery.md)).
- **Gate vetoes and hints:** `canHostExitGates`, `canHostExitGatesBraid`, `exitGateVeto`, `backPortalGated`, `hostsSurplusExitsNatively`, `gateHostingHint`.
- **Region contract:** `buildRegionContract`, used by the panel's Edit flow.
- **Panel parameters:** `defaultProcgenParams`, `prepareSphereGrowth`, `buildRegionParams`, `renderProcgenParams`; for a selected region library, `buildLibraryRegionParams` and `renderLibraryProcgenParams`. `procgenParamsFromPayload(payload)` recovers the params an existing payload records.
- **A finished world opened again** (all optional, for a substrate without `extractPathsAndObstacles`; [Sphere-Driven Growth](./sphere-growth.md#rooms-without-a-floor-to-read)): `roomSettingsIn` names where the substrate's settings live in the config (`'regionParams'` or `'procgenParams'`), and compile then records them. `openedFrom({blocks})` answers `{params}` the file's own blocks give, or `{keepBlocks: true}` to write those blocks back as they are. `openedRoomRefusals` holds sentences for what such a world can't do (`append`, `reRoll`, `previousSphere`, `handOver`). `appendNeeds()` answers what is missing before a sphere can be appended, or `null`.
- **Placement vocabulary:** `driftItems` (items a driver may put on a surplus exit) and `libraryItems` (merged by the pipeline's `mergedItemLib`).

| slot | kind | declared by | consumer |
|---|---|---|---|
| `startingInventory` | data | bounce | `{needs: [{anyOf: [item…], reason}]}`: items a world needs at the start. Read by `startingInventoryNeeds` (`procgenCore/startingInventory.js`) for the APWorld editor's Starting inventory block. |

`renderRegionGenerationForm({substrateId, params, onChange, generic, seed})` in `procgenCore/regionGenerationForm.js` draws a region's settings for both the pipeline's Parameters section and the APWorld editor: generic rows (`REGION_GENERATION_FIELDS`), then the entry's `renderProcgenParams`. The editor starts from `bagFromPayload`.

## Capability matrix

Generated by `scripts/procgen/generate-procgen-reference.mjs`: one column per registered entry, one row per field an entry carries. Do not edit it by hand; check that it is current with:

```
node scripts/procgen/generate-procgen-reference.mjs --check
```

Rows are grouped by the [Entry contract](#entry-contract) heading that documents each field, so renaming a heading changes the table. The [reference page](https://peerinfinity.github.io/Archipelago-CC/modules/procgenDocs/reference.html#section-registry) shows full values.

In the running app, the **Substrate Registry** panel (`frontend/modules/substrateRegistryPanel/`) shows the live registry for the current mode and its drift from this snapshot, formatted by the same code (`frontend/modules/procgenDocs/registryShape.js`). It has three modes and opens in **Plain**, which draws the capability statements of `frontend/modules/procgenCore/substrateCapabilities.js` — one table per group, each cell ✓, ✗, ◐ (partly) or n/a with its degree, filled from the running app where a statement declares a live answer (a `getTypes()` item list). Those statements are the ones the user-facing chart [What each substrate can do](../../features/procgen-substrates.md) is generated from, so Plain is that page read against this app's registry. **Matrix** (one row per field, ✓/✗/a number per entry) and **Detail** (one block per entry, with the live `getPlaybackController()` answer) are one click away. Its Matrix **Columns** controls (▲ ▼, **Registry order**) set the user's substrate order — the setting `moduleSettings.substrateRegistryPanel.substrateOrder`, applied by `frontend/modules/procgenCore/substrateOrder.js` (`inSubstrateOrder`) to every list a person reads (the pipeline's pickers, the hub's Initialise select and room-editor links, the sidecar `substrate` picker, the panel itself); `getAll()` stays in id order for everything else.

<!-- GENERATED:substrate-capability-matrix BEGIN — by scripts/procgen/generate-procgen-reference.mjs; do not edit; regenerate -->

**11 registered entries · 161 fields · 17 groups · 0 findings.** One column per entry the registry returns, one row per field an entry CARRIES — `substrateRegistry.getAll()` for the columns and `Object.keys(entry)` for the rows, so a field a substrate grows appears here without anybody editing a table.

Column order: `getAll()` returns the entries ordered by id, so the columns are the same in every boot and in the Substrate Registry panel; the order the generator imports the libraries in (the table at the end of this region) does not move them.

Cell values: a cell in the markdown region is SHORT: a function is `fn`, a boolean is yes/no, an array of at most 3 short values is the list and any longer one is its count, an object is its key set or its key count. The reference page prints the full value.

Groups are this document's own § headings, matched to a field by the section that documents it.

**Identity**

| Field | `action_nodes` | `bounce` | `cloudberry` | `flash_seedling` | `flash_seedling_gen` | `jta` | `maze` | `mystery` | `noiz2sa` | `omsi` | `text_adventure` |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `id` | action_nodes | bounce | cloudberry | flash_seedling | flash_seedling_gen | jta | maze | mystery | noiz2sa | omsi | text_adventure |
| `label` | Action Nodes | Bounce Demo | Cloudberry Kingdom | Seedling (region atlas) | Seedling (generated room) | JtA | Maze | Mystery case | Noiz2sa | Idle Loops | Text Adventure |

**Runtime**

| Field | `action_nodes` | `bounce` | `cloudberry` | `flash_seedling` | `flash_seedling_gen` | `jta` | `maze` | `mystery` | `noiz2sa` | `omsi` | `text_adventure` |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `apExitNamesOf` | fn | fn | fn | — | fn | fn | fn | fn | fn | fn | fn |
| `apLocationNamesOf` | fn | fn | fn | — | fn | fn | fn | fn | fn | fn | fn |
| `deserializeWorld` | fn | fn | fn | fn | fn | fn | fn | fn | fn | fn | fn |
| `exitOnArrival` | — | — | — | — | — | — | fn | — | — | — | — |
| `iframeId` | — | bounceDemo | cloudberryDemo | — | — | jtaSubstrateWrapper | — | mystery | noiz2saSubstrate | omsiSubstrateWrapper | textAdventureSubstrateWrapper |
| `loadRegionEvent` | actionNodes:loadRegion | bounce:loadRegion | cloudberry:loadRegion | flashSeedling:loadRegion | flashSeedling:loadRegion | jta:loadRegion | maze:loadRegion | mystery:loadRegion | noiz2sa:loadRegion | omsi:loadRegion | textAdventure:loadRegion |
| `panelComponentType` | actionNodesPanel | bounceDemoPanel | cloudberryDemoPanel | flashPanel | flashPanel | jtaSubstrateWrapperPanel | mazeRoomPanel | mysteryPanel | noiz2saSubstratePanel | omsiSubstrateWrapperPanel | textAdventureSubstrateWrapperPanel |
| `serializeWorld` | fn | fn | fn | fn | fn | fn | fn | fn | fn | fn | fn |
| `sharing` | {items, mana, resources, stats} | — | — | — | — | {items, mana} | {mana} | — | — | {items, mana} | {mana} |
| `sidecarFields` | 20 keys | 7 keys | 7 keys | 7 keys | 14 keys | 5 keys | 34 keys | 9 keys | 11 keys | 9 keys | 6 keys |
| `supportedFeatures` | [] | arbitrary_ap_locations, bounce_abilities | arbitrary_ap_locations, cloudberry_items | arbitrary_ap_locations | arbitrary_ap_locations, seedling_items | 2 items | 7 items | arbitrary_ap_locations | arbitrary_ap_locations | 2 items | 6 items |

**Playback**

| Field | `action_nodes` | `bounce` | `cloudberry` | `flash_seedling` | `flash_seedling_gen` | `jta` | `maze` | `mystery` | `noiz2sa` | `omsi` | `text_adventure` |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `getPlaybackController` | — | fn | fn | fn | fn | fn | fn | fn | fn | fn | fn |
| `playbackScope` | — | — | — | 54 chars | 54 chars | — | — | — | — | — | — |
| `standStill` | — | fn | fn | fn | fn | — | fn | — | fn | — | — |

**Action labelling**

| Field | `action_nodes` | `bounce` | `cloudberry` | `flash_seedling` | `flash_seedling_gen` | `jta` | `maze` | `mystery` | `noiz2sa` | `omsi` | `text_adventure` |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `describeAction` | — | — | — | — | — | fn | fn | — | — | fn | — |
| `savedQueue` | — | — | — | — | — | — | {draw} | — | — | {canOwe, draw, itemNames} | — |

**Composite map**

| Field | `action_nodes` | `bounce` | `cloudberry` | `flash_seedling` | `flash_seedling_gen` | `jta` | `maze` | `mystery` | `noiz2sa` | `omsi` | `text_adventure` |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `compositeMap` | {alwaysBoxed, displayRegionOf} | — | — | 9 keys | 9 keys | — | 5 keys | — | — | — | {drawRegion} |
| `compositeMap.alwaysBoxed` | yes | — | — | — | — | — | — | — | — | — | — |
| `compositeMap.artwork` | — | — | — | yes | yes | — | — | — | — | — | — |
| `compositeMap.displayRegionOf` | fn | — | — | fn | fn | — | fn | — | — | — | — |
| `compositeMap.drawRegion` | — | — | — | fn | fn | — | fn | — | — | — | fn |
| `compositeMap.drawRoute` | — | — | — | fn | fn | — | — | — | — | — | — |
| `compositeMap.layoutGraph` | — | — | — | fn | fn | — | fn | — | — | — | — |
| `compositeMap.locationTiles` | — | — | — | fn | fn | — | fn | — | — | — | — |
| `compositeMap.regionExtent` | — | — | — | fn | fn | — | fn | — | — | — | — |
| `compositeMap.remoteLocationTiles` | — | — | — | fn | fn | — | — | — | — | — | — |
| `compositeMap.solverRoutes` | — | — | — | {event, tap, want} | {event, tap, want} | — | — | — | — | — | — |

**Loop mode**

| Field | `action_nodes` | `bounce` | `cloudberry` | `flash_seedling` | `flash_seedling_gen` | `jta` | `maze` | `mystery` | `noiz2sa` | `omsi` | `text_adventure` |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `closeVisitHere` | — | — | — | — | — | — | fn | — | — | — | — |
| `loopBot` | {onStop, owesAnswer, planLoop} | — | — | — | — | — | — | — | — | — | — |
| `loopSupport` | 16 keys | 8 keys | 8 keys | 5 keys | 5 keys | 8 keys | 12 keys | 7 keys | 8 keys | 8 keys | 7 keys |
| `loopSupport.actionGate` | fn | — | — | — | — | — | — | — | — | — | — |
| `loopSupport.authoredCosts` | yes | — | — | — | — | — | — | — | — | — | — |
| `loopSupport.botActsAtOnce` | — | — | — | — | — | — | — | yes | — | — | yes |
| `loopSupport.clockLine` | fn | — | — | — | — | — | — | — | — | — | — |
| `loopSupport.endsBlock` | fn | — | — | — | — | — | — | — | — | — | — |
| `loopSupport.executeVia` | — | solver | solver | solver | solver | solver | — | solver | solver | solver | solver |
| `loopSupport.exitMark` | — | — | — | fn | fn | — | fn | — | — | — | — |
| `loopSupport.exitPassedBy` | — | — | — | — | — | — | fn | — | — | — | — |
| `loopSupport.exitShut` | — | — | — | — | — | — | fn | — | — | — | — |
| `loopSupport.instant` | — | yes | yes | — | — | yes | yes | yes | yes | yes | yes |
| `loopSupport.leadsTo` | fn | — | — | — | — | — | — | — | — | — | — |
| `loopSupport.manual` | no | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| `loopSupport.movesBefore` | fn | — | — | — | — | — | — | — | — | — | — |
| `loopSupport.oneBlockPerDisplayRegion` | yes | — | — | — | — | — | — | — | — | — | — |
| `loopSupport.oneBlockPerSharedWorld` | — | — | — | — | — | — | yes | — | — | — | — |
| `loopSupport.openedCount` | — | — | — | — | — | — | fn | — | — | — | — |
| `loopSupport.placeLine` | fn | — | — | — | — | — | — | — | — | — | — |
| `loopSupport.playClock` | — | yes | yes | yes | yes | — | — | — | yes | — | — |
| `loopSupport.playback` | — | yes | yes | — | — | yes | yes | yes | yes | yes | yes |
| `loopSupport.pool` | fn | — | — | — | — | — | — | — | — | — | — |
| `loopSupport.queueActions` | regionMove, act, wait | regionMove, locationCheck | regionMove, locationCheck | regionMove, locationCheck | regionMove, locationCheck | regionMove | regionMove, locationCheck, explore | regionMove, locationCheck | regionMove, locationCheck | regionMove | regionMove, locationCheck, explore |
| `loopSupport.queueCheck` | fn | — | — | — | — | — | — | — | — | — | — |
| `loopSupport.record` | — | yes | yes | — | — | yes | yes | yes | yes | yes | yes |
| `loopSupport.recordingNotSavedWhy` | — | — | — | — | — | you left by a panel, not inside the game | you left without walking through its door | — | — | you left by a panel, not inside the game | — |
| `loopSupport.requiresLoopMode` | — | — | — | — | — | yes | — | — | — | yes | — |
| `loopSupport.samePlace` | fn | — | — | — | — | — | — | — | — | — | — |
| `loopSupport.shortWay` | fn | — | — | — | — | — | — | — | — | — | — |
| `loopSupport.stepPrices` | — | — | — | — | — | — | {charges, priceOf, visitPlan} | — | — | — | — |
| `loopSupport.strictQueueActions` | yes | — | — | — | — | — | — | — | — | — | — |
| `loopSupport.summaryRecording` | — | yes | yes | — | — | — | — | — | yes | — | — |
| `loopSupport.whyNotWalk` | fn | — | — | — | — | — | — | — | — | — | — |
| `playClockReports` | — | fn | — | fn | fn | — | — | — | — | — | — |
| `priceRegions` | — | — | — | — | — | — | — | — | fn | — | — |
| `settlePlayClock` | — | — | — | fn | fn | — | — | — | — | — | — |
| `takeLastRecording` | — | — | — | — | — | fn | fn | — | — | fn | — |
| `wayOutNeeds` | — | — | — | — | — | fn | — | — | — | — | — |

**Cross-substrate sharing**

| Field | `action_nodes` | `bounce` | `cloudberry` | `flash_seedling` | `flash_seedling_gen` | `jta` | `maze` | `mystery` | `noiz2sa` | `omsi` | `text_adventure` |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `sharing.items` | {getTypes} | — | — | — | — | {getTypes} | — | — | — | {types} | — |
| `sharing.mana` | {} | — | — | — | — | {} | {loopActionDelegation} | — | — | {} | {} |
| `sharing.mana.loopActionDelegation` | — | — | — | — | — | — | yes | — | — | — | — |
| `sharing.resources` | {getTypes} | — | — | — | — | — | — | — | — | — | — |
| `sharing.stats` | {getTypes} | — | — | — | — | — | — | — | — | — | — |

**Editing**

| Field | `action_nodes` | `bounce` | `cloudberry` | `flash_seedling` | `flash_seedling_gen` | `jta` | `maze` | `mystery` | `noiz2sa` | `omsi` | `text_adventure` |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `exitSides` | {keys, relabel} | {keys, relabel} | {keys, relabel} | {keys, relabel} | {keys, relabel} | {keys, relabel} | — | {keys, relabel} | {keys, relabel} | {keys, relabel} | {keys, relabel} |
| `regionEditStatus` | — | — | — | — | fn | — | — | — | — | — | — |
| `regionRoundTrip` | — | {open, save} | — | {refused} | {open, save} | — | 5 keys | — | — | — | {open, rules, save} |
| `roomEditor` | — | {kind, module, open} | — | {arm, kind, page} | {arm, kind, page} | — | {arm, kind, page} | — | — | — | — |

**Build-time — procedural substrates**

| Field | `action_nodes` | `bounce` | `cloudberry` | `flash_seedling` | `flash_seedling_gen` | `jta` | `maze` | `mystery` | `noiz2sa` | `omsi` | `text_adventure` |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `applyContentModules` | — | — | — | — | — | — | fn | — | — | — | — |
| `conceptRealisations` | — | — | — | — | — | — | {guardian, swim, sword, water} | — | — | — | {guardian, swim, sword, water} |
| `contentDocument` | — | — | — | — | — | fn | — | — | — | — | — |
| `contentNotes` | — | — | — | — | — | fn | — | — | — | — | — |
| `contentRoles` | — | — | — | — | — | — | {character, gate, info, item, object} | — | — | — | {character, gate, info, item, object, place} |
| `defaultContentPack` | — | — | — | — | — | — | maze | — | — | — | text-adventure |
| `documentAssembler` | fn | — | — | — | — | fn | — | — | — | — | — |
| `extractPathsAndObstacles` | — | — | — | — | fn | — | fn | — | — | — | fn |
| `featureRealisations` | — | — | — | — | — | — | 17 keys | — | — | — | — |
| `fillRules` | 10 items | — | — | — | — | — | — | — | — | — | — |
| `generateRegionCore` | — | — | — | — | fn | — | fn | — | — | — | fn |
| `libraryItemsFor` | — | — | — | — | — | fn | — | — | — | — | — |
| `placeFromItems` | — | — | — | — | fn | — | fn | — | — | — | fn |
| `placeFromRules` | — | — | — | — | fn | — | fn | — | — | — | fn |
| `recordedRegionParams` | — | — | — | — | — | — | 4 items | — | — | — | — |
| `regionBiomeOf` | — | — | — | — | — | — | fn | — | — | — | — |

**Build-time — item introduction**

| Field | `action_nodes` | `bounce` | `cloudberry` | `flash_seedling` | `flash_seedling_gen` | `jta` | `maze` | `mystery` | `noiz2sa` | `omsi` | `text_adventure` |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `itemIntroduction` | — | — | — | — | 3 keys | — | — | — | — | — | — |
| `itemIntroduction.exhaustedRefusal` | — | — | — | — | fn | — | — | — | — | — | — |
| `itemIntroduction.introducibleItems` | — | — | — | — | fn | — | — | — | — | — | — |
| `itemIntroduction.replayableItems` | — | — | — | — | fn | — | — | — | — | — | — |

**Build-time — goal containers**

| Field | `action_nodes` | `bounce` | `cloudberry` | `flash_seedling` | `flash_seedling_gen` | `jta` | `maze` | `mystery` | `noiz2sa` | `omsi` | `text_adventure` |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `goalContainer` | — | — | — | — | {noteOf} | — | — | — | — | — | — |
| `goalContainer.noteOf` | — | — | — | — | fn | — | — | — | — | — | — |

**Build-time — content sources (zone-based substrates)**

| Field | `action_nodes` | `bounce` | `cloudberry` | `flash_seedling` | `flash_seedling_gen` | `jta` | `maze` | `mystery` | `noiz2sa` | `omsi` | `text_adventure` |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `applyPipelineConfig` | — | — | — | fn | — | fn | — | fn | — | fn | — |
| `emitsSpiralContent` | — | — | — | — | — | yes | — | — | — | — | — |
| `entranceShuffle` | — | — | — | {atlasIds, loadHooks} | — | — | — | — | — | — | — |
| `extractZoneRules` | — | fn | — | fn | — | fn | — | fn | fn | fn | — |
| `fillerItem` | — | — | — | — | — | — | — | — | Noiz2sa Star | — | — |
| `getSpiralContent` | — | — | — | — | — | fn | — | — | — | — | — |
| `onContentEdit` | — | — | — | — | — | fn | — | — | — | — | — |
| `pipelineConfigFromParams` | — | — | — | fn | — | fn | — | — | — | — | — |
| `pipelineConfigKeys` | — | — | — | atlasDoc, atlasId | — | 8 items | — | caseDoc, caseWorld, lock | — | 5 items | — |
| `recordablePipelineConfig` | — | — | — | — | — | fn | — | fn | — | fn | — |
| `regionSourceDefault` | — | — | — | — | — | zone | — | — | — | — | — |
| `restartWarp` | — | — | — | {cite, label, target} | {cite, label, target} | — | — | — | — | — | — |
| `rulesJsonBlocks` | — | — | — | fn | fn | — | — | — | — | — | — |
| `spiralContentConfigKey` | — | — | — | — | — | datasetDoc | — | — | — | — | — |
| `spiralItemCapacity` | — | — | — | — | — | fn | — | fn | fn | — | — |
| `victoryItem` | — | Victory | Victory | — | — | Victory | — | — | Victory | Victory | — |
| `zoneConfigFromSlot` | — | — | — | fn | — | fn | — | — | — | — | — |
| `zoneCount` | — | 5 | — | 4 | — | 30 | — | 0 | 3 | 1 | — |
| `zoneOfPayload` | — | — | — | fn | — | fn | — | — | — | — | — |
| `zoneSourceLabel` | — | — | — | Atlas room | — | — | — | — | Noiz2sa segment | — | — |

**Build-time — region geometry**

| Field | `action_nodes` | `bounce` | `cloudberry` | `flash_seedling` | `flash_seedling_gen` | `jta` | `maze` | `mystery` | `noiz2sa` | `omsi` | `text_adventure` |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `regionGeometry` | sides | sides | sides | sides | sides | sides | — | sides | sides | sides | sides |

**Build-time — generation cost**

| Field | `action_nodes` | `bounce` | `cloudberry` | `flash_seedling` | `flash_seedling_gen` | `jta` | `maze` | `mystery` | `noiz2sa` | `omsi` | `text_adventure` |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `generationCost` | — | — | heavy | — | light | — | — | — | — | — | — |

**Build-time — location capacity**

| Field | `action_nodes` | `bounce` | `cloudberry` | `flash_seedling` | `flash_seedling_gen` | `jta` | `maze` | `mystery` | `noiz2sa` | `omsi` | `text_adventure` |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `locationCapacity` | — | — | — | — | {capacityAt, kind} | — | {capacityAt, kind} | — | — | — | {kind} |

**Build-time — region library entries (capture / instantiate / validate)**

| Field | `action_nodes` | `bounce` | `cloudberry` | `flash_seedling` | `flash_seedling_gen` | `jta` | `maze` | `mystery` | `noiz2sa` | `omsi` | `text_adventure` |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `addFreeRow` | — | — | — | — | — | — | fn | — | — | — | — |
| `captureLibraryEntry` | — | fn | fn | — | — | — | fn | — | — | — | — |
| `hazardsBlock` | — | — | — | — | — | — | fn | — | — | — | — |
| `instantiateAtlasEntryForSpecs` | — | — | — | — | — | — | fn | — | — | — | — |
| `instantiateLibraryEntry` | — | fn | fn | — | — | — | fn | — | — | — | — |
| `instantiateLibraryEntryForSpecs` | — | fn | fn | — | — | — | fn | — | — | — | — |
| `libraryEntryLoss` | — | — | — | — | — | — | fn | — | — | — | — |
| `libraryEntryRefusal` | — | fn | fn | — | — | — | fn | — | — | — | — |
| `librarySaveLeavesOut` | — | — | — | — | — | — | fn | — | — | — | — |
| `lockExit` | — | — | — | — | — | — | fn | — | — | — | — |
| `regionLoss` | — | — | — | — | — | — | fn | — | — | — | — |
| `tilePacksOf` | — | — | — | — | — | — | fn | — | — | — | — |
| `validateLibraryEntry` | — | fn | fn | — | — | — | fn | — | — | — | — |

**Build-time — driver-facing adapter hooks (bounce, cloudberry, jta, noiz2sa, and the maze's panel subset)**

| Field | `action_nodes` | `bounce` | `cloudberry` | `flash_seedling` | `flash_seedling_gen` | `jta` | `maze` | `mystery` | `noiz2sa` | `omsi` | `text_adventure` |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `appendNeeds` | — | — | fn | — | — | — | — | — | — | — | — |
| `backPortalGated` | — | fn | fn | fn | fn | — | — | — | — | — | — |
| `buildLibraryRegionParams` | — | — | — | — | — | — | fn | — | — | — | — |
| `buildRegionContract` | — | fn | — | — | — | — | — | — | — | — | — |
| `buildRegionParams` | — | fn | fn | fn | fn | — | fn | — | — | — | — |
| `buildZoneSpecs` | — | fn | fn | fn | — | — | — | — | — | — | — |
| `canHostExitGates` | — | fn | fn | fn | fn | — | — | — | — | — | — |
| `canHostExitGatesBraid` | — | fn | — | — | — | — | — | — | — | — | — |
| `defaultProcgenParams` | — | 10 keys | 26 keys | — | 7 keys | 4 keys | 5 keys | — | {noiz2saFinalSpan, noiz2saVictorySkill} | — | — |
| `driftItems` | — | Left arrow, Right arrow | — | — | — | — | — | — | — | — | — |
| `exitGateVeto` | — | fn | fn | fn | fn | — | — | — | — | — | — |
| `gateHostingHint` | — | fn | fn | — | — | — | — | — | — | — | — |
| `gateableItems` | — | `null` | 11 items | — | — | — | — | — | — | — | — |
| `generateZoneForSpecs` | — | fn | fn | fn | — | fn | — | fn | fn | — | — |
| `generateZoneForSpecsGen` | — | fn | fn | — | — | — | — | — | — | — | — |
| `hostsSurplusExitsNatively` | — | fn | fn | — | — | — | — | — | — | — | — |
| `libraryItems` | — | 7 keys | 13 keys | — | 3 keys | 48 keys | — | {} | {Noiz2sa Star, Victory} | {Victory} | — |
| `openedFrom` | — | — | — | fn | — | — | — | — | — | — | — |
| `openedRoomRefusals` | — | — | — | {append, handOver, previousSphere, reRoll} | — | — | — | — | — | — | — |
| `ownContentOnly` | — | — | — | — | — | — | — | yes | — | — | — |
| `prepareSphereGrowth` | — | fn | — | fn | — | — | — | — | — | — | — |
| `procgenParamsFromPayload` | — | fn | fn | — | fn | — | — | — | — | — | — |
| `renderLibraryProcgenParams` | — | — | — | — | — | — | fn | — | — | — | — |
| `renderProcgenParams` | — | fn | fn | fn | fn | fn | fn | — | fn | — | — |
| `roomSettingsIn` | — | regionParams | regionParams | — | — | — | — | — | procgenParams | — | — |
| `startingInventory` | — | {needs} | — | — | — | — | — | — | — | — | — |

**Which library registered which entry** — entries self-register on library import, and this is the order the generator imports them in.

| Library | Registers | Loads headless |
|---|---|---|
| `frontend/modules/mazeRoom/mazeRoomLibrary.js` | `maze` | yes |
| `frontend/modules/bounceDemo/bounceDemoLibrary.js` | `bounce` | yes |
| `frontend/modules/cloudberryDemo/cloudberryLibrary.js` | `cloudberry` | yes |
| `frontend/modules/textAdventureSubstrateWrapper/textAdventureSubstrateWrapperLibrary.js` | `text_adventure` | yes |
| `frontend/modules/flashPanel/flashSeedlingLibrary.js` | `flash_seedling` | yes |
| `frontend/modules/flashPanel/flashSeedlingGenBuild.js` | `flash_seedling_gen` | yes |
| `frontend/modules/jtaSubstrateWrapper/jtaSubstrateWrapperLibrary.js` | `jta` | yes |
| `frontend/modules/omsiSubstrateWrapper/omsiSubstrateWrapperLibrary.js` | `omsi` | yes |
| `frontend/modules/noiz2saSubstrate/noiz2saSubstrateLibrary.js` | `noiz2sa` | yes |
| `frontend/modules/actionNodes/actionNodesLibrary.js` | `action_nodes` | yes |
| `frontend/modules/mysteryArchipelago/mysterySubstrateLibrary.js` | `mystery` | yes |

<!-- GENERATED:substrate-capability-matrix END -->

### Hand-kept annotations

What the declarations mean, which the generated table cannot show.

| Substrate | What the declarations mean |
|---|---|
| `maze` | The playback controller is the live panel's own. Fine-grained, with its own per-tile live-play drain. Bot mode works by delegation, not `walkTo`. |
| `bounce` | The playback controller is a host-side proxy (`bounce:playbackControl`) to an in-game bot that plays real physics. Summary capture. |
| `cloudberry` | Like bounce, but the level is the Cloudberry game page's own and so is its bot; the time is game time (`playClock`). Generation is heavy (the page's generator); spiral worlds take it from a library only ([Cloudberry Substrate](./cloudberry.md)). |
| `text_adventure` | The playback controller is a host proxy to an iframe bridge (`textAdventureSubstrateWrapper:control`). Coarse capture. |
| `flash` | No `getPlaybackController`, so the Playback Bot cannot walk a Flash region; a per-game entry that gains a bot declares its own (`flash_seedling_gen` does). |
| `flash_seedling` | No bot. Host-side glue turns the game's level changes into region moves ([Flash Substrate](./flash.md#flash_seedling--a-real-games-map-as-procgen-regions)). `zoneCount` counts placeable rooms (with at least one wired door), not all atlas regions. |
| `flash_seedling_gen` | Like `flash_seedling`, but its rooms are built by the Seedling generator; `flashSeedlingGenBuild.js` installs the generator hooks ([Flash Substrate](./flash.md#generated-rooms-flash_seedling_gen)). Its playback controller walks only on the Flash Panel's JS runtime (`playbackScope`) and refuses by name on any other ([Flash Substrate](./flash.md#the-playback-bot-on-the-js-runtime)). |
| `jta` | Fine-grained; the Bot honours Instant. Zones are indices into one game build, so it cannot go into a region library. |
| `omsi` | Fine-grained; the recording is the region's authored plan. Bot mode uses the omsi fork's planner; Instant runs the same ticks without waiting. `zoneCount` is the region-split or town count. |
| `noiz2sa` | Summary capture like bounce and cloudberry, on flashSubstrate's iframe panel and bridge; no Bot yet, so no playback controller. `zoneCount` is its fixed zone table ([Noiz2sa Substrate](./noiz2sa.md)). |
| `action_nodes` | Compiled, not generated: `actionNodes/actionGraphCompiler.js` writes its regions from a graph document, so it declares no realiser hook. Slice AN-1 registers the data half only; loop mode, sharing and the Bot arrive in slices 2 and 3 ([ActionNodes Substrate](./action-nodes.md)). |

## Adding a substrate

The minimum steps; the matrix above shows which optional groups existing entries declare.

1. **Write the entry** in a `<module>Library.js`, as `export const substrateRegistryEntry = Object.freeze({...})`: identity, `panelComponentType`, `loadRegionEvent`, `supportedFeatures`, `deserializeWorld`/`serializeWorld` (exits as a `Map`), `sidecarFields` (`check-sidecar-fields.mjs` fails the entries of a substrate that declares none), `apLocationNamesOf`/`apExitNamesOf` if the payload carries AP names, and any optional groups that apply. At the bottom of the file, register it behind a guard: `if (!substrateRegistry.has(substrateRegistryEntry.id)) substrateRegistry.register(substrateRegistryEntry);`.
2. **Register from the module** as well: the same guarded call in the module `index.js`'s `register()` hook.
3. **Wire the panel**: `registrationApi.registerPanelComponent(...)` for `panelComponentType`, and subscribe the panel to `loadRegionEvent` (see the [Module System](../guides/module-system.md) guide).
4. **Enable the module** in `frontend/module-configs/modules.json`, and in any other module config that should include it (`frontend/modes.json` maps launch modes to config files).
5. **Add the library to the headless list**: `SUBSTRATE_LIBRARIES` in `frontend/modules/procgenCore/substrateLibraries.js`. The matrix generator, the regenerate worker and the pipeline drivers all read it (`substrateLibraries.test.js` fails a file that calls `register(` and that no listed library reaches). Then regenerate, and `node scripts/procgen/list-substrates.js` shows the new entry and the layouts it fits.
6. If the substrate takes part in generation, implement the build-time group that fits: the procedural hooks for grown geometry, or the content-source group (`zoneCount` + `extractZoneRules`) for a fixed ordered pool. Then:
   - If exits are only sides, declare `regionGeometry: REGION_GEOMETRY.SIDES` on the entry itself, not as a factory default.
   - If the payload keys anything by exit side (a portal map, an arrow), declare `exitSides`; if nothing but the exit's own `side` is keyed by it, declare `SIDE_AGNOSTIC_EXIT_SIDES`. Without either, the APWorld editor and the pipeline cannot move an exit to another side.
   - If a region takes seconds to generate, declare `generationCost: 'heavy'` so CI skips its presets.
7. If regions should be playable in loop mode or by the playback bot, declare `loopSupport` and implement `getPlaybackController`.
8. If the substrate shares resources across substrates (loop-mode mana, cross-game items), declare `sharing` and use the `resourceChannels` helpers.

## Related documentation

- [Architecture](./architecture.md) — where the registry sits in the overall flow
- [Module System](../guides/module-system.md) — module registration and panels
- [Loop Recording and Block Modes](./loop-recording.md) — block modes, recording flows and the capture categories
- [Loops feature](../../features/loops.md) — what `loopSupport` enables from the user side
