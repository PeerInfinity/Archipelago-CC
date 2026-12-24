# Procgen Gotchas and Disambiguations

Short entries for the things most likely to mislead someone working in the procgen code: each names the misreading, states the fact, and points at the file or doc that owns it.

## Pipeline and generation

### "Braid" is not a pipeline driver

The pipeline's Mode toggle offers four drivers: grid growth, sphere growth, shuffled spiral and top-down (`frontend/modules/procgenPipeline/procgenPipelineUI.js`). "Braid" is a bounce level-generation regime inside `frontend/modules/bounceDemo/generator.js`: the 2-wide branching-path geometry bounce uses for its zones, with Regime 1 (movement arrows free) and Regime 2 (abilities gated as items). Braid code runs inside a driver's realisation of a bounce region, never as a layout mode of its own.

### Byte-identity is a load-bearing invariant

The stepped pipeline must reproduce the one-shot drivers' output byte for byte, so any added, removed or reordered `rng()` draw in generation code breaks it silently. The contract and its checks live in [The byte-identity contract](./stepped-pipeline.md#the-byte-identity-contract).

### Generation budgets count ticks, not wall-clock time

A Seedling solve is bounded only by properties of the candidate (`maxTicksPerTarget`, and the dash planner's internal expansion cap), so a level generated on a busy machine is the level a quiet machine produces. `assertBudget` in `frontend/modules/seedlingDemo/procgenOracle.js` refuses a budget that carries `wallClockMs` rather than ignoring it. Tests that measure elapsed time still depend on machine load, so check load before trusting a timing-only red. Background: [`CC/docs/plans/procgen-deterministic-budget.md`](../../../../CC/docs/plans/procgen-deterministic-budget.md).

### "The `empty` pairs are unchanged" is a gate only for a change that spends no draw

The Seedling seed→level pair dumps (`scripts/procgen/dump-seedling-kind-pairs.mjs`) answer one question: did this change move a draw? Anything that changes the template roster or the draw order moves every kind's pairs, `empty` included, because `rng.pick` lands elsewhere. Decide first whether your change spends a draw. If it does, prove the part you believe is inert with a control run in a worktree at the base commit, or by counting draws (`model.roomDraws` in `procgenSeedling.js`), not by comparing tiles. See [Seedling Real-Game Bot](./seedling-bot.md).

### A payload-shape mover and a behaviour mover are indistinguishable in an md5

A moved artifact hash says something changed, not what kind of thing. Adding a field that reaches a printed payload (for example `certification.geometry`) moves the hash of rows whose generated tiles did not change at all. Before calling an md5 move a behaviour change, diff the rows against a worktree at the base commit and read what differs.

### A schema default is a spelling rule, not a construction rule

`CHAMBERS_PARAM.default` in `frontend/modules/procgenCore/skeletonKinds.js` decides which parameters a URL spells out, not what gets built: `carveSkeleton` adds the chamber post-processor only when the value is off its default, so moving the default changes the URL spelling and leaves the maze byte-identical. The construction knob for Seedling is `SEEDLING_PARAM_DEFAULTS` (`chambers: 1`), applied by `seedlingSkeletonSpec` in `procgenSeedling.js` before normalisation. Because `winding` and `winding;chambers=0` normalise to the same object, the URL reader hands the resolver the string as typed, and the writer spells the parameter explicitly.

### A component flood cannot see a one-way mechanic, and it lies optimistically

A flood fill (`componentsOf` in `scripts/procgen/seedlingRouteGraph.mjs`) treats adjacency as symmetric, so every directed mechanic is invisible to it and the error is always permissive: the graph promises a route the walk cannot take. Seedling examples are a waterfall you cannot climb without the feather, and a lock whose opening button is only on one side.

- List the mechanics that move or resist the player and ask which are directed.
- Model a directed mechanic as a refusal on the step, never on the cell: a waterfall is crossed downward all the time. See `climbsArmedWaterfall` in `frontend/modules/seedlingDemo/botDriverV2.js`.
- Check with a directed flood (the same BFS with the edge predicate) against the undirected one.
- Two one-way branches can be mutually exclusive; sweep each opener alone and all together before reporting a route.

### Entry gates: every reader honours them (fixed by content sets PASS-3)

The maze engine's one-way primitive, `entry_gates` (`{x, y, dir, gate}`; `gate: null` means no entry that way), used to be honoured by `step`, `whyBlocked` and `bfsSolver` only. The generic extractor (`ghostStep`, `minimalObstacleSets`) and the autopather's `_bfsToGoal` ignored it, so a `null`-gated exit was extracted as reachable with no rule while the engine refused the walk (measured by content sets PASS-D). **Fixed in PASS-3 part 0**:
- `ghostStep` and `floorReachableSet` refuse a `null` gate as they refuse a wall;
- `obstaclesAlongPath` and `minimalObstacleSets` charge a gated entry (a gate id) like an obstacle on that directed step;
- the autopather's walkability check reads the move's gate.

Pinned by `mazeRoom/mazeEntryGatesExtract.test.js`: PASS-D's corridor, and every single and pair of `null` gates on an open room (the extractor, `step`'s BFS and the autopather agree per target).

- The fix moved `engineMd5`. The derived-rule table was regenerated with no verdict moved, and no preset byte moved. The generic extractor's own re-derivation of four `seedling_playthrough_maze` regions (`level_12__r0c19`, `level_19__r1c1`, `level_68__r1c1`, `level_99__r2c4`) became stricter, because it now charges their gated entries (⚖ the user, 2026-11-19: "Yes, please continue"). Their shipped rules come from the table, and the hub keeps them frozen.
- Still not reading entry gates, on purpose: `mazeGeometry`'s `longestShortestPath`, a geometric metric baked into payloads (reading gates there would move preset bytes), and the visualizer's blocked-step log text.

### A minimal-set search over an item lattice assumes monotonicity, and the learning walk cannot check it

The maze certifier's lattice walks (`deriveLevelWorldLogic.js`) take for granted that holding more items never loses a target: the rank walk's superset skip, the top-point skip, the latch sandwich, and above 4,096 points the learning walk (`learnLattice.js`), which decides a whole down-set from one negative point. The learner gives NO signal when the premise breaks: over all 236 non-monotone predicates on 3 items it refused none and answered all (session tile-l12-level-world). So the guard is static: `assertMonotoneWorld` refuses any rule node other than Has / And / Or and any trap armed by an axis item before the first search. A new rule kind or an item that ARMS something is refused there by name; do not route around the refusal, price the mechanic first. An event target's own event is the one admitted exception, learned on the axis without it.

### Generating a procgen world in-page can time out every iframe

`arrangeShuffledSpiral` and `buildRulesJson` (`procgenPipelineEngine.js`) run synchronously on the main thread, and expensive substrates' level generators can block it for minutes. The iframe adapter then declares every substrate bridge dead on heartbeat timeout, and an unrelated test fails. Cheap substrates are fine (`taswBlockModeTests.js` builds a spiral in-page); for an expensive one load a committed preset and generate only the piece you need, as `cloudberryLoopModeTests.js` does with `cloudberry_sphere_worldgen` and `generateLoopCosts`.

### A maze exit tile is a dead end to the generator

In play, stepping onto a maze exit tile is the crossing (`detectStepEvents` fires `exit_cross`), so no walk can pass over one exit on its way to another target. The generator's floods used to pass over them, and about one maze room in eleven over the shipped presets was carved with a target reachable only across another exit; the Maze demo preset's room deadlocked the Playback Bot that way. `floorReachableSet`, the placer's reachable set and the rule extraction in `frontend/modules/mazeRoom/mazeRoomEngine.js` now reach an exit tile and stop there (`isDeadEndExit`). One consequence: an open room's declared location capacity (`mazeLocationCapacity.js`) is an upper bound, short by any corner whose two neighbours are both exits.

## Substrates and runtime

### bounceDemo shares flashSubstrate's code, not its identity

`bounceDemo` has no panel class of its own: its entry is built by `createFlashSubstrateEntry(...)` and its panel comes from `flashSubstrate`'s panel factory and bridge. It registers its own routing identity, though: component type `bounceDemoPanel`, load event `bounce:loadRegion`, iframe id `bounceDemo` (`frontend/modules/bounceDemo/bounceDemoLibrary.js`). Bounce region loads never configure the flash panel's bridge, and host activation brings the bounce panel forward.

### Substrate libraries register on import — headless scripts depend on it

Each substrate library that owns a registry entry ends with the same guarded block:

```js
if (!substrateRegistry.has(substrateRegistryEntry.id)) {
    substrateRegistry.register(substrateRegistryEntry);
}
```

The libraries are `mazeRoomLibrary.js`, `bounceDemoLibrary.js`, `cloudberryLibrary.js`, `textAdventureSubstrateWrapperLibrary.js`, `jtaSubstrateWrapperLibrary.js`, `omsiSubstrateWrapperLibrary.js`, `noiz2saSubstrateLibrary.js`, `flashSeedlingLibrary.js` and `flashSeedlingGenLibrary.js` (`flashSubstrateLibrary.js` holds only the factory and registers nothing); `rg -a -l "substrateRegistry.register\(substrateRegistryEntry\)" frontend/modules` lists them with their `index.js` twins. The app registers from each module's `register()`, but headless scripts (`scripts/procgen/*.js`, `scripts/utils/generate-topdown-preset.js`) and engine tests never run `register()`: they get substrates only by importing the libraries.

**Warning:** a substrate that is not registered is not an error. The pipeline skips regions that ask for it, so a script writes a world missing that substrate and exits 0. When you change such an import, assert the registry holds the id afterwards, and check the entry's shape, not just its presence.

### A probe can connect before the client is ready, and `waitForFunction(async …)` does not wait

A programmatic connect (`window.__apSpike.connect`, or the registry's `client.connect`) made before the client module's `initialize()` used to fail silently. RoomInfo was published to no event bus, Connect was never sent, and the socket stayed open and logged out. Such a connect is now refused: it prints a console error and throws `ClientNotReadyError`. Players are not affected, because the connect form and `?autoConnect=true` both run after initialisation.

The probes hit this because of a Playwright trap. `page.waitForFunction(async () => …)` resolves on its first poll, because the predicate returns a Promise and Playwright counts any Promise as truthy. A plain arrow that returns a Promise (`() => import(…).then(…)`) has the same problem. On a quiet box the boot happened to finish inside the probes' fixed settle; on a loaded box it did not.

**Fix:** wait with `waitForClientReady(page)` from `scripts/procgen/clientReady.js`, which polls the synchronous `window.__apSpike.isReady()` and fails with a clear message on timeout. For other waits, use its `waitForSyncFunction(page, predicate, arg, options)`: it refuses an async predicate and fails the wait if a predicate returns a Promise. A "never connected" result from a probe that used the async wait is suspect; a run that did connect is fine. The Client module's technical reference has the details, under "Connecting from a script".

### procgenPlayer has no panel

`frontend/modules/procgenPlayer/` recognises a procgen `rules.json` and routes every region transition at play time, but never appears in the layout. It is a headless coordinator: it builds the region warehouse from `preset_sidecars` and publishes each substrate's `loadRegion` event. If play-time routing misbehaves, look here before the substrate panels.

### Which substrates are live depends on the launch mode

`frontend/modes.json` maps each launch mode to a module config in `frontend/module-configs/` (`modules.json`, `modules-nograph.json`, `modules-flash.json`, …), and each enables a different module set; the spoiler-test configs omit the substrate runtimes entirely. When a substrate "is not registered", check which mode the app was launched with before debugging the registry.

### A substrate's replay can depend on a module the config disables

jta's Playback runs its recording through the `jtaQueueEngine` executor (`getEngine()` in `frontend/modules/jtaSubstrateWrapper/index.js`). In a config where that module is disabled, the replay falls back to crossing the recorded exit, which looks from the queue like a working replay. Enable a delegated-to module in every config its substrate runs in, and have replay tests assert the recorded actions were performed, not only that the region changed.

### In managed mode JtA never advances its own zone

The host owns zone transitions, so the fork's `onFullyFinishTask` fires the travel callback and never calls `advanceZone()`; engine code that waits for the zone to change by itself loops forever. `setAutomationEndZone` does not confine a headless driver to a zone range either. The full list is in [Managed-mode zone invariants](./jta.md#managed-mode-zone-invariants).

### A frozen substrate cannot generate the reset that unfreezes it

When the host is the only reset authority, a bridge must never pin a resource in a way that hides the condition the host uses to decide a reset is due. JtA's energy latch is the worked case: see [The energy-reset latch](./jta.md#the-energy-reset-latch).

### `shared/` is a git submodule

`frontend/modules/shared/` (the substrate registry, rng and procgen primitives) is one of eight git submodules; `.gitmodules` lists them all. `git log` and `git blame` from the outer repo do not see submodule commits, so run git inside the submodule directory. A change there is committed inside the submodule, then the outer repo's pointer is bumped in a separate commit.

## Loop mode

### One loop-cost engine, one store — and the debugger is its inspector

Five files deal with loop-mode costs, and only one of them is the model:

| File | Role |
|---|---|
| `frontend/modules/shared/procgen/loopCostPlanner.js` | The model. Pure and headless: simulates a playthrough over the sphere log, prices each region just in time from the mana left when the walk reaches it, prices explore at `DEFAULT_EXPLORE_MULTIPLIER` × the region's cost, then fills defaults for regions the log never reached. Reads a topology (`topologyFromRulesJson`), never a state manager. |
| `frontend/modules/shared/procgen/loopCostGenerator.js` | The block producer (`generateLoopCosts`). Builds the topology, plans, and applies write-by-class. The pipeline calls it at compile time. |
| `frontend/modules/loopsCostDebugger/costPlanner.js` | Driver and inspector. `CostPlanner` extends the shared planner and supplies the state manager, the player id (via `sphereState`) and each region's substrate (via `procgenPlayer.getRegionInfo`). The Loops panel's Generate Costs and the auto-generate on entering loop mode run it, and it stamps the same block the pipeline embeds. |
| `frontend/modules/procgenCore/openWays.js` | Which ways a plan may take: only exits open with what is held by then. Every caller above plans through it ([Open ways](../modules/loopsCostDebugger.md#open-ways)). |
| `frontend/modules/loops/costDataManager.js` | The runtime store the block is loaded into and the loop simulation reads from. A loaded block is also the loop-mode switch. |

`scripts/procgen/check-loop-costs-one-model.mjs` asserts that the pipeline and runtime produce byte-equal blocks over real documents; it is a differential, so it stays green if both sides are wrong the same way. `loopCostGenerator.test.js` pins the numbers.

The simulation prices every region as if it were coarse; what reaches the block depends on the region's class, decided by `classifyRegion` from the substrate's registry entry:

| Class | Substrates | What the block holds |
|---|---|---|
| coarse | no substrate, text adventure, maze | `{moveCost, xpEffect}` plus its locations' costs |
| summary | bounce, noiz2sa, cloudberry (`loopSupport.summaryRecording`) | `{timeDrainPerSecond, xpEffect}` only; a per-action cost would be charged on top of the time drain |
| native | jta, omsi | nothing; their resource-channel router charges the pool with no region attached |

**Note:** maze is coarse even though it has a recorder and declares `sharing.mana`, because it sets `sharing.mana.loopActionDelegation` and hands the loop action back to the host (`mazeStepCharge.stepPrice` divides the region's `moveCost` by `longestShortestPath`). Text adventure also declares `sharing.mana` but has no recorder. The start region's move is free by rule (`START_REGION_MOVE_COST` in `loopCostDefaults.js`), and `loopState._calculateActionCost` applies that rule itself, whatever the block says.

### A bare `triggerLoopReset()` is only the first third of a new loop

`gameState.triggerLoopReset()` fills the mana and resets the games. It moves nobody, and a parked queue does not go on. A whole new loop is `loopState.restartFromStart()` / `clearQueue()`, or `resourceChannels.fireLoopResetTeleport()` for a game; see [A new loop](./loop-recording.md#a-new-loop). Automated multi-run walks also need `autoRestartQueue` on: [`autoRestartQueue` governs the resets loops owns](./loop-recording.md#autorestartqueue-governs-the-resets-loops-owns).

## Level sets and room editors

### Re-validating a document that is being edited reads a correct session as broken

`validateLevelSet` (`frontend/modules/seedlingDemo/levelSetValidator.js`) refuses a set whose identity stamp and content disagree, and that is true of every set mid-edit, because the stamp is applied once, at download. Validate a document when it arrives; after that the op list is the authority until the next stamp.

### Two `set_id`s can describe the same 116 rooms, and only one is the save stamp's

The vanilla Seedling rooms exist as two level sets with the same rooms by value and different ids:

| Set | Rooms are | Id | Used by |
|---|---|---|---|
| `fixtures/seedling-vanilla-set.json` | `embed` paths into the SWF | `seedling-vanilla-<hash>` | `VanillaSet.SET_ID` in the AS3, every save stamp, the `?source=edit&level=N` atlas base |
| `levelSetExporter.vanillaRecordSet` | JSON `record`s | `seedling-vanilla-record-<hash>` | the set editor; `provenance.derived_from` names the embed id |

They are not interchangeable. `stampLevelSetIdentity` rebuilds `<base>-<hash>` around the same base on every re-stamp, so the different bases are what keep a derived set from ever claiming to be the one save files name.

### A level set carries JSON records, and OEL exists only inside a chunk

A room's `source` is exactly one of `record`, `xml` or `embed`. The exporter writes `record` (`{width, height, layers, entities}`, what `parseOelLevel` returns and `recordToOel` accepts), and `planLevelSetChunks` renders each to `{xml}` for delivery because the AS3 receiver reads `room.source.xml` (`vendor/seedling/src/LevelSet.as`). So a set with an `xml` room is legacy, a chunk with a `record` room will not load, and the chunk size bound is measured after rendering. `xml` is still accepted everywhere and no edit converts a room's kind. Do not route legacy `xml` text through `parseOelLevel`: those rooms are reduced OEL with no geometry, which is why `indexOfRoom` keeps a lenient reader for the text kinds.

### Seedling edit ops and what they address

- A paste accumulates bodies: Seedling's `remove` takes one entity per op, so a paste onto an occupied cell leaves both sets of bodies. The read → write → read fixed point holds for the whole cell only where it was empty.
- `remove` and `attrs` address the last body in the cell. `remove` also takes a `which` in-cell ordinal (`entityIndicesAt` in `watchEdit.js`); `attrs` does not. A caller using an ordinal must read the record once and build the op from that same read, or the ordinal can name a different body.
- Every op path sorts `attrs` keys, so a saved vanilla room is value-identical but byte-different from the shipped `.oel` in any entity an op touched. Compare cell descriptors with `editCore.canonicalJson`, never a bare `JSON.stringify`.

### Set-editor op invariants

Each of these is enforced by name; a new op or page should follow the same rules.

- `set-access-rule` refuses a target that gates nothing (the arrival end of a `one_way` connection) using `setEditorCore.gateabilityOf`, the same function that marks offered targets. `set-overlay` writes whole room entries unchecked, so `inertRulesOf` still reports inert rules.
- A set whose atlas cannot be derived throws `SeedlingSetDeriveRefusal` from `deriveAtlasOf` (`seedlingSetAdapter.js`), so ops and readouts see the same refusal class; a `TypeError` still escapes as a defect.
- `disconnect` refuses while a marked location names the exit entity (matched on coordinates) and points at `unmark-location`.
- `createEmptyAtlas` (`regionMarkingTool/atlasSession.js`) requires `game`; there is no default substrate.
- `createSetOverlay` takes `locationNameScope` (`'set'` by default). Seedling declares `'room'` because its derivation prefixes the room into each location name; the maze emits names verbatim and keeps set-wide uniqueness.
- Session results carry the adapter's refusal class as `reason` only when the adapter gave one; the core never invents it.
- The set editor's download handlers call `pressScope` first, nulling the readout family and advancing `__editorSetBundlePresses` / `__editorSetRulesPresses`. Drivers wait for the counter to reach `n + 1`, never for a key to exist.

### A class table's `as3: null` answers construction, never reach

`levelWorld.ENTITY_CLASSES` marks the Seedling room-flag tags `as3: null`: they are flags `loadlevel` reads, not entities the model builds. That does not mean the JS model ignores them. `<control>`'s `fallthrough` is read by `Player.checkFallingInPit`, so it changes the world. To ask whether the model sees a flag, build the room with and without it and compare. Likewise ask `ENTITY_CLASSES`, not the generator's palette, whether a type is buildable: the palette places a handful of types, the class table transcribes almost everything `vendor/seedling/Shrum.oep` declares.

### A free edge is a logic obligation, not a door — so authoring locations raises the count

`setEditorCore.freeEdgesOf(rules)` counts every compiled edge whose `access_rule` is `True_` or absent, locations as well as exits, because an ungated collectible is a logic obligation too (`frontend/modules/flashPanel/atlases/README.md`). Authoring an overlay therefore raises the count: each lifted location adds an obligation until something gates it. A rising count after authoring is expected, not a regression.

### `level_58` is unreachable over the room data alone

No entity in the vanilla rooms targets region `level_58` (`Dungeon5_DeadBoss`); the game reaches it through the manifest's `named_rooms.tentacle_beast_mouth`, the door the tentacle beast's death creates in L57. `deriveAtlas` takes an optional `deps.namedRooms` and derives that arrival from the entry's trigger element, at the trigger's position plus the entry's `exitOffset` when it has one. `make-seedling-playthrough-rules.mjs` passes only the death exits of the arenas in `seedlingPlaythroughOverlay.DEATH_EXIT_ARENAS` (today L57's mouth), so the playthrough reaches `level_58`, and every connection into or out of L57 costs the tentacle kill. The rest of the manifest (the Moonrock's, the Oracle's and the Watcher's warps) stays out of the playthrough; the set editor reads all of it.

Leaving `level_58` the other way is gated too. Its `teleporter@80,16` to L46 carries tag 1, so it is shut until the Yeti's dialogue ends (`Teleporter.as:86`, `NPCs/Yeti.as:41-49`). The rules carry that as the game_state event `flag:L58:1` at the Yeti's island (`level_58__r3c3`), through the same `CROSS_ROOM_PREREQUISITES` rule as the Watcher's talk. Unlike the Watcher, the Yeti talks only on the talk key.

### A location is charged its own sealed cell, never the way to it

`make-seedling-playthrough-rules.mjs` charges a door or a location only the conditions of the cell its body must occupy. That applies when the physics model has no place for the player's box on the tile, so the solid has to be gone first. The analyzer marks that case `sealedIn`, and the generator ANDs the cell's conditions onto the row. L19's Boss Key 0 lies inside the ShieldBoss's 48x48 body, so it costs the Sword. L113's two exits into the Seed room lie inside the FinalDoor, so they cost all sixteen seals.

The solids that count are the transcription's own item-gated rows, the kill-locks the census decided, and the overlay rows marked `solidBody`. A `solidBody` row is a body the game makes solid (its type is in `Mobile.solids`) that only an item removes: the ShieldBoss, the FinalDoor and Karlore. A row that only prices a puzzle is never marked.

The cost of the WAY to a location is not charged. L89's Feather lies on water between two waterfalls. Its binding carries Swim + Feather (climbing the south fall), but the arrivals from L90 and L91 come down the north fall on Swim alone. Charging one approach's conjunction is the `--charge-crossings` defect that sealed the map, so such a location is counted in `permissiveBindings` instead.

What every way pays IS charged to a door, when a direction gate prices it. Besides one component's `conditionSets`, the analyzer's binding carries `necessary`: the conditions shared by every way onto the tile, from every component and from every landing the caller names (`arrivalTiles`). Charging those is never stricter than the game. A departure is charged the ones that one of its grid's direction gates (`cell.dirs`) prices. L89's teleporter to L91 stands atop a two-tile waterfall, and its only way in is up the fall, so it costs the Feather (`probe-seedling-l89-waterfall.mjs`). L91's door back stands on a fall too, but it is reached going down, so it stays free. The water is necessary as well, but the landing gates already charge it on every way in, so it is not charged again.

### An all-water level is analysed with its entry gate as floor

The analyzer's components are dry cells. A level whose exits and locations all stand on water reaches none of them ("binds to NO walkable component"), so it used to ship as one region, and its waterfalls were never priced. L52 is three pools split by waterfalls, and a waterfall is one-way down without the Feather (`Player.as:1557`). As one region, the bottom pool reached the L55 door, and Boss Key 3 behind it, on Swim alone.

`make-seedling-playthrough-rules.mjs`'s `gridFor` now checks two things on the base grid: no binding of the level reaches a dry component, and every binding's own cell carries the same gate set. When both hold, the cells gated by exactly that set become floor. That gate is already charged on every way in, because a landing on water drowns without Swim. Every other cell keeps its kind, so a waterfall stays directional and the analyzer prices it per direction: a fall is free and a climb costs the Feather. Today this admits L50 (one pool, so nothing moves) and L52 (three pools). L57 is all water too, but the tentacle beast's manual cell is one of its bindings, so it is left as it was. The decision is made inside `gridFor`, so the partition, the maze and the census read the grid the atlas was analysed on.

### A maze room session opened from a set lives inside the set arm's lifetime

On the maze lab page, a room opened from a region library draws on the same `#canvas` the `edit` arm uses, but switching `#source` to `edit` would retire the set arm and discard the library session. The room session is mounted under the set arm's lifetime instead. `canvasWorld()` in `mazeLabView.js` is the one answer to which world is on the canvas; the ladder's overlays (area graph, element gadget, solve plan) do not draw over a library room; and the room gets its own palette from the entry's `itemLib` / `obstacleLib`. See [Maze substrate](./maze.md).

### The Seedling maze rules are deliberately stricter than the game on 7 Rule K rows

A weaponless player can walk them past the LavaRunners in the game, but the rules still charge the kill arm: the no-weapon D* term that would drop it is OFF by default (⚖ the maintainer 2026-12-08: costly accuracy goes behind a flag). `SEEDLING_RULE_K_DSTAR=on` (or `--rule-k-dstar`) turns it on, and an ON build differs from every committed artifact by design. A nightly check builds it ON. The rows, the witness, the cost and the check are in the Rule K bullet of `maze.md`.

## Formats and files

### A gunzip keyed on a name or a header double-decodes a file that was never gzipped

GitHub Pages serves presets with `content-encoding: gzip`, and the browser has already decoded the body before our code sees it, so the header is true of a plain-JSON body. `gunzipIfNeeded` (`frontend/modules/presets/documentBundle.js`) sniffs the `1f 8b` magic bytes and nothing else, which makes it safe to run twice. No committed preset is gzipped; `deriveSphereLogPath` (`frontend/modules/spoilerTest/fileLoader.js`) strips a trailing `.gz` before looking for `_rules.json` anyway.

### `json.dumps(indent=0)` is not minified

`JSON.stringify(obj, null, 0)` is minified; Python's `json.dumps(obj, indent=0)` still writes a newline per element. `exporter/exporter.py` maps 0 to `separators=(',', ':')` and writes non-ASCII unescaped, so `_dump_with_compact_sidecar_tiles` matches its JS twin `stringifyRulesJson` (`frontend/modules/shared/rulesJsonBuilder.js`). `test/test_rules_json_writer_agreement.py` pins that agreement. Committed presets are data, not byte-pinned: they are regenerated only on demand by `.github/workflows/generate-presets.yml`. The trailing newline belongs to the write site: the node scripts append one, `Generate.py` does not.

### A bundle holds four documents and nothing derived

A `.zip` bundle's members are the four documents `rules`, `level-set`, `overlay` and `region-atlas`. `readBundle` refuses a `.chunks.json` by name (it is delivery, and a half-delivered set would look whole), carries `.ap-invalidation.json` as a named extra because `apMappingInvalidation` derives it, and refuses two members of one kind.

### A region library's exit knows its side, and the atlas does not take its word for it

A maze region-library exit carries a tile and a `side`. `atlasOps.addExit` derives the side from the tile (`deriveEdgeSide`), and `mazeAtlasDerivation` refuses an entry whose stated `side` disagrees, naming both. An exit's `kind` is the closed enum `edge | teleporter` in `frontend/schema/region-atlas.schema.json`; the maze's crossings are `edge` exits.

There are two maze serializers, and the wrong one fails silently:

| Pair | Purpose | AP names |
|---|---|---|
| `serializeMazeLevel` / `deserializeMazeLevel` (`mazeRoom/procgenMaze.js`) | the lab's level channel: CLI output, lab download and load | none |
| `serializeMazeWorld` (`mazeRoom/mazeSerializer.js`) / `deserializeMazeWorld` (`mazeRoom/mazeRoomEngine.js`) | region-library payloads | baked in |

A lab payload passes through `deserializeMazeWorld` without complaint but loses each exit's `side` and mints an edit on an unedited room. `mazeSetAdapter.closeRoomSession` owns the choice so no page makes it.

### `recordToOel` is not byte-identical to Ogmo's own output

Round trips of the shipped `.oel` rooms are asserted by value. Three known byte differences remain: this writer ends with a newline and Ogmo does not; tiles painted outside the level rectangle are dropped (and counted in `tiles_outside_level`), as the game's loader drops them; and a raw `>` inside an attribute value is escaped as `&gt;`.

## Related documentation

- [Architecture](./architecture.md)
- [Substrate Registry Reference](./substrate-registry.md)
- [The Stepped Pipeline](./stepped-pipeline.md)
- [Loop Recording and Block Modes](./loop-recording.md)
- [JtA Substrate](./jta.md)
- [Maze substrate](./maze.md)
