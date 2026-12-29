# JtA Substrate

The JtA substrate (`frontend/modules/jtaSubstrateWrapper/`, id `jta`) runs the Journey to Ascension fork, an incremental game in the `frontend/modules/journey-to-ascension/` submodule, in a same-origin iframe as a loop-mode substrate. One AP region is one JtA zone, and the game's energy is mirrored into the host's shared mana pool.

## Zone-based mapping

jta is the reference zone-based substrate: one AP region = one JtA zone. It has no procedural build-time hooks. Instead its registry entry exposes `zoneCount` and `extractZoneRules(zoneIdx)`. Layout drivers that arrange ordered zones (the shuffled-spiral driver) allocate at most `zoneCount` regions to jta, and `extractZoneRules` supplies each zone's payload, which always starts with `{ jtaZone: zoneIdx }`.

**In sphere growth** (and top-down) a jta region is built to its node's specs by `generateZoneForSpecs(zoneSpecs, {ordinal})`; the Nth jta node takes zone N. ⚖ The user, 2026-10-11: such a zone exposes ONLY its planned locations (each spec's item on one task: the goal on Travel, the others Mandatory first), and its perks stay native game rewards (no perk item, no perk-count rule, no grant suppression). The tree's exit gates are logic-only locks: the bridge does not enforce an exit's rule, so leaving early is out of logic. A world needing more zones than the source has is refused by name.

`zoneCount` is a getter over the active source document: the loaded dataset's `zones.length`, or the vanilla fixture's (`datasets/vanilla.json`, exposed by `vanillaDataset.js`). The fixture is regenerated from the submodule build by `frontend/modules/jtaSubstrateWrapper/export-vanilla-dataset.mjs`, so there is no hand-kept zone count. As a backstop, the fork's `loadZone` refuses a bad index with a warning.

Other entry fields worth knowing:

| Field | Value | Why |
|---|---|---|
| `iframeId` | `'jtaSubstrateWrapper'` | procgenPlayer re-sends the active region's `jta:loadRegion` after an iframe or page reload |
| `victoryItem` | `'Victory'` | the goal item when the scenario pool supplies none |
| `regionGeometry` | `REGION_GEOMETRY.SIDES` | an exit is a side, not a tile; the pipeline writes no `x`/`y` for it |
| `deserializeWorld` / `serializeWorld` | array ⇄ `Map` | procgenPlayer's region-transition lookup needs `exits` as a `Map` keyed by exit name |

`jta:loadRegion` tells the bridge which zone to load. The player works the zone's tasks, and a region transition is dispatched when a Travel task or an injected exit-choice task completes. Exit-choice task ids are `10000 + zone × 100 + exitIndex` (`SYNTHETIC_TASK_ID_BASE` in `bridge.js`), so they are stable across visits and reloads, and a player's automation priorities on them keep working.

**The way out of a zone** (⚖ the maintainer 2026-12-27). The first exit from a zone in a loop needs its Travel task. That opens the exits for the rest of the loop and locks the zone's other tasks until the loop restarts.

- **The lock** is the game's own `loadZone(zone, { completed: true })`, which a second visit uses too, so skipped tasks look finished. It runs only when a task is unfinished: a zone loaded that way earns no "zone fully completed" (Unified Theory of Magic), and one the player did finish must keep it.
- **A panel's exit** is refused until then (in Loop mode no panel sends one): the entry's `wayOutNeeds(region, resetCount)` tells [the action gate](./loop-recording.md#the-action-gate) what is missing. The bridge publishes `jta:zoneFinished` with the loop's number; a new loop or world makes it void.
- **Not refused:** the queue's moves, resets and the Playback Bot, which walks inside the game.

## Host-side mana brokering

On `iframe:appReady` the host module pushes the pool and reset count to the in-iframe bridge. After that, energy and mana are mirrored through the generic resource-channel events handled by the `resourceChannels` router. The bridge publishes `substrate:resourceDelta` (`{ substrateId: 'jta', resource: 'mana', amount }`, negative for drains) and pushes external pool changes back into the game's energy. It tells its own echoed deltas apart from external changes by predicting the pool value. Each change also says which loop it belongs to, by the rule of [Idle Loops](./omsi.md#which-loop-pays), so one that comes late is not charged to the next loop. When a run ends in the game (the latch below), nothing more is spent until the app's reset. It reads the energy every 50 ms, and once more in `_crossExit`, before a playback's `user:regionMove`, so that what an item used as a recording's last step gives reaches the pool before the move (⚖ the maintainer 2026-12-26). That last reading only mirrors the change, and leaves out a drain that would empty the pool. Leaving by hand has no such reading.

**Items.** The game writes every item change with `set` on one Map of counts. `itemsWatch.js` wraps that Map in the page, and the bridge tells Loops, in order, what the game did to its bag (`substrate:itemsChanged`), at each poll and before a move. A grant from another game is left out, since Loops counts it already. The game makes a new Map when it loads, so the watch follows it. The bridge also tells what the bag will hold when the next loop begins (`kept`), by the game's own `calcItemsKeptOnEnergyReset`: whenever that changes, and after a grant also while the room is closed.

`maxMana` is the loop's starting mana, not a cap; gains can push the pool above it. With the `energyBonusSync` host setting on (default off), the game keeps its own `max_energy` and reports its starting bonus as `substrate:resourceBonus`.

Resets propagate both ways:

- **Game → host.** A game-initiated run end (energy-reset overlay, `auto_continue_energy_reset`, threshold End Run, prestige) publishes `substrate:resourceReset` with the last-synced `hostResetCount`. The router answers with a loop reset unless one already fired for the same depletion. The fork fires its energy-reset callback on both `doEnergyReset` and `doPrestige`.
- **Host → game.** A host loop reset runs `doEnergyReset` in the game immediately while a jta region is active, or on the next `jta:loadRegion` otherwise (catch-up by reset count). An item another game gives in between runs the owed reset first, so that it isn't emptied out at the entry; if that entry loads another dataset, whose saved state has had neither, both are done again there (⚖ the maintainer 2026-12-27, b37e1c0e). The bridge confirms a gift ([gifts](./substrate-registry.md#gifts-between-games)) when the room is played with it: at once inside, at the entry when it came from outside. The game saves first, so the gift is there again after the panel was closed or another content was played. While a gift waits in the bag of a closed room, its number is kept in the run (`host_gifts`): if the game saves meanwhile, a page that comes up again doesn't put it in twice.
- **While the page is away.** A gift is reset with the loop like the game's own items (⚖ the maintainer 2026-12-28), so each saved run gets the resets it owes when it is loaded. The bridge keeps, for each content, the loop its saved run is in, and raises that number only once the game has saved. It tells the host module (`jta:savedLoop`), which hands the numbers back in `initialState` when the page comes up. A run that has no number, because its content was not played since the world was loaded, begins as being in the app's loop when the page comes up, and as the content before it at a change of content. So a bag saved in another world, or before the app was reloaded, stays until the next loop.

### The energy-reset latch

The fork sets `is_in_energy_reset` when a run ends, `updateGamestate()` does nothing while it is set, and only `doAnyReset()` clears it. In managed mode that happens only through the bridge's catch-up, which runs only when the host's reset count advances. So the host is the only reset authority, and a latched game can produce no drain to tell it the run ended.

The bridge handles this in two ways:

- **`_syncEnergyFromPool()` declines while the latch is set.** It writes nothing, and the declined value is dropped; the pin after the reset carries the refilled pool. Writing energy into a latched game would deadlock both sides.
- **The poll reports the latch** as `substrate:resourceReset` (`_reportRunEndIfLatched`), once per latch, after the drain mirroring. This covers a latched game with mana still in the pool, and threshold End Run, which latches with energy left over. The bridge never runs `doEnergyReset` for this itself; the host fires the reset and its catch-up clears the latch.

`_breakLatchedEnergyReset` is a fallback: energy above zero with the latch set for `LATCHED_RESET_BREAK_POLLS` polls means something wrote energy while latched, and the bridge completes the reset with a warning. Covered in-app by `jta-latched-run-end-not-masked-by-pin`.

## Clock and persistence

The host owns the clock: the game loop is paused from boot and runs only while the player is in a jta region.

Managed sessions save to their own localStorage slot (the fork's `getSaveLocation()`): `incrementalGameSave_substrate`, or `incrementalGameSave_substrate__<dataset_id>` when a dataset is loaded. Progress and automation settings survive reloads, and standalone saves on the same origin are never touched. Injected exit tasks are excluded from saves and re-injected on region entry.

### A content set: other names

The content set `street-musician` (`frontend/packs/street-musician/`, ticked in the Procgen Pipeline panel or `--param content=street-musician` for `spiral-step`) gives a new world of at most 15 zones other names for its zones, tasks, skills, perks, items and upgrades. The numbers stay the original's unless the world also takes the set's own (below). `jtaContentSet.js` makes the document: the pack `jta` with the set's words on top, cut after the place the set's `pack.json` names in `ends_after`, stamped `street-musician-<hash>`. The world carries it as `jta_dataset`, like any dataset world, so its save slot and its balance are its own. A 16th JtA region is refused.

- **Its own numbers.** The set's `numbers` layer holds six: the experience three skills need, and the energy of three meals. A world takes them when it names the set under `numbers` too: the box *with its own numbers* beside the set's, or `--param numbers=street-musician`. In the document only these six values change, with its id and hash, so such a world has a save of its own. The balance works the task costs out from the document, so they move as well. The numbers without the names are refused by name (`assertWorldNumbers`).
- Only the shuffled spiral with zone locations takes a document from the pipeline. In any other world the set has no effect, and the panel says so.
- A word entry replaces the original's whole entry, so the set names the `jta` pack's text id for every text it keeps. One perk has no tooltip on purpose: the game writes that text itself, with live values.
- The document stays installed in the library after a build. The config's `datasetFromSet` marks it, and sphere growth, top-down and the next world's zone count ignore a marked one. `setJtaDataset` (the import by hand) never marks, so an imported file counts everywhere, also one that came from a set.
- In a world with a document the bridge gives `grantPerk` the perk's number, looked up by name in that document. A perk that arrives before the first zone of the world is entered is granted at the entry.

Coverage: `jtaContentSet.test.js`, `perkBeforeEntry.test.js`, and the in-app row `jta-content-set-world`.

### A normal world after one with its own content

`loadGameData` swaps the game's tables in place and has no way back. So the bridge remembers the tables when the page comes up (`normalContent.js`) and puts them back when a world without `jta_dataset` is entered after one that had it; the game then goes on with the run of its normal save (⚖ the maintainer 2026-12-28). A normal world after a normal one changes nothing.

Only content that the bridge itself loaded for a world is taken back. A dataset the player imported by hand stays, except one identical to what the world had loaded: the two can't be told apart. It also doesn't stay when a world with its own content is played after it: that content replaces it, and the next normal world has the normal content.

## Playback / bot execution

The registry entry's PlaybackController is the shared `PlaybackProxy` on the `jta:playbackControl` channel; the bridge executes the calls:

| Call | Fork action |
|---|---|
| `play` / `stop` | resume / pause the game clock |
| `step` | `stepTick` |
| `instant(on)` | `setInstantMode(on)` (Bot path) |
| `startInstantPump` / `stopInstantPump` | fast `stepTick` batches (Playback path) |
| `reset` | `doEnergyReset`, which cascades to a loop reset |
| `walkTo({kind:'exit', name})` | designate the exit; see below |
| `walkTo({kind:'location', name})` | play the zone until that location is checked; see below |

`walkTo` only designates the exit. The game's own automation engine (the mods, thresholds and priorities the player configures on the JtA page) completes the zone, and the exit is taken when the zone's Travel task completes; on an already-completed zone the exit is taken directly. The host setting `jtaSubstrateWrapper.playbackAutomation` picks the policy:

- `activate` (default): the bridge switches automation on for the walk (`_armWalkAutomation`) and sets **Skip on Block**, and restores both afterwards. Under the game's default Pause on Block, one blocked task (a Boss too strong for the energy, an uncosted task) stops the automation, and an idle zone spends no energy, so the loop would never end. It fills the zone's priorities if the player set none, and otherwise slots in any task unlocked since (a Boss's hidden follow-up), keeping the player's order (`ensureZoneAutomationPriorities` in the fork). Without that, nothing adds an unlocked task unless the player has Auto-Prioritize and the Amulet, and the automation never runs a task its list lacks.
- `respect`: zone completion is left to the player's own automation settings. With the all-off defaults the walk waits forever.

A walk also resumes the game clock. Loops `stop`s the previous walk at every loop reset, which pauses the clock, and a walk in the region already loaded gets no `jta:loadRegion` to resume it (a new loop loads its start region again, a second walk in the same loop does not). And a walk first gives its zone back its tasks when the zone was loaded completed under a mark that has since been cleared (`_refreshStaleCompletedZone`). procgenPlayer sends a new world's `jta:loadRegion` before `stateManager:rulesLoaded`, so that load still reads the old world's completed regions, and a same-named region the old world completed comes up with every task done.

A location walk targets one of the loaded zone's AP locations (a zone task). The same automation plays the zone, in its own order, and the walk ends when the target is checked. Checks of other tasks land on the way. A completed Travel task leaves the zone as usual, even when the target is still unchecked. The bridge does not hold the zone: JtA spends energy only while a task runs, so a held zone whose target the automation never runs would never end its loop. A walk to a location of a zone already completed this loop waits for the loop reset, which brings the zone's tasks back. A reset that reloads the region plays the walk then; one that lands elsewhere ends it, like any walk.

The bridge refuses a walk it cannot play through `playback:walkFailed`, which the Playback Bot shows as an error, rather than leaving the bot waiting. It refuses a location of another zone, an exit the region does not have, and any other target kind. A walk has no give-up rule: one that never reaches its target keeps going until the player stops it. Covered in-app by `jta-bot-walkto-location`.

**Walks that span resets.** Playing a zone with fresh skills often costs more than one pool, so a walk usually spans several loop resets. Skills persist, so each attempt is cheaper. The queue carries it across: every new loop stops the walk and loads the start region anew, then the queue goes on from its first action and gives the walk again, as for every solver ([A new loop](./loop-recording.md#a-new-loop)). The bridge itself keeps `_pendingWalkExit` only over a reload of the same region within a loop. The loops side is in [The Bot flow](./loop-recording.md#the-bot-flow).

**Catch-up resets run before the completion read.** `loadRegion` applies pending catch-up resets before it reads `_completedThisLoop`. A reset really un-plays the zone, and `loadZone(zone, {completed: true})` marks every task done for free, so reading first would give back a zone the reset took away. The `gameState:loopReset` subscriber bumps `_hostResetCount` and clears `_completedThisLoop` together; `loadRegion` logs a warning if a pending reset ever meets a still-marked region, which would mean someone split those two lines.

## Block modes: Record, Playback, Instant, Bot

jta supports every loops block mode. The contract is in [Loop Recording and Block Modes](./loop-recording.md); this section covers only what is jta-specific. How jta and omsi differ is summarised in [Differences from jta](./omsi.md#differences-from-jta).

- **Record.** The recorder is the fork's performed-actions log, `getCurrentRunActions()`, with `zone_id` on each entry. The bridge marks the log length at `jta:loadRegion` and slices from the mark at exit, dropping the last entry, which is always the departing move (`applyFinishTaskRepEffects` records the rep before `onFullyFinishTask` dispatches the move). The slice is published as `jta:visitRecording` before the departing `user:regionMove`, as the [stash-before-regionMove rule](./loop-recording.md#gotchas) requires.
- **Recording vocabulary.** The payload is converted at capture time to the shared `actionQueue` vocabulary (task → `clickTask` with `loops` = reps, item → `useItem` with `loops` = count) and handed to loops through `takeLastRecording`.
- **Playback.** The script runs through the `jtaQueueEngine` executor, then the bridge's `crossExit(exitName, playId)` crosses the recorded exit by name (injected exit tasks get fresh ids each visit). In a zone not yet finished in this loop it does the Travel task first and pays for it, whether or not the recording has it; in a finished one it goes straight out, and only the recorded items are used. If a required task was missed, Travel is not available: the bridge publishes `jta:playbackStopped` with that `playId` and the replay's `onStopped` is called. If Travel takes the last energy, the new loop comes instead of the exit. **Warning:** `jtaQueueEngine` must be enabled in the module config wherever jta runs; without it, Playback replays nothing, and stops in a zone whose required tasks are not done.
- **Playback Instant** drives `stepTick` in fast batches on top of the running game loop (`startInstantPump` / `stopInstantPump`), not `setInstantMode`. `setInstantMode` ignores `GAMESTATE.repeat_tasks` and finishes every remaining rep of a task. A recording made with **Don't Repeat Tasks** on holds partial rep-runs, which `setInstantMode` would replay as more than was recorded. When every task in the recording ran to its full rep count, the two mechanisms give the same result.
- **Bot** hands the queued `regionMove` to `controller.walkTo` ([above](#playback--bot-execution)). The fork's energy drain is mirrored into the pool, and loops adds no completion charge.
- **Bot Instant** uses `setInstantMode`, set both ways before each walk because the mode is sticky in the fork. A Bot plays the live game with no recording to stay faithful to, and the native economy still charges for every rep.
- **Strict action gate.** Declaring `record` and `playback` puts jta under the strict action gate: substrate actions only count while the queue is parked on a matching Manual, Record or Bot block. The bridge's `_dispatchRegionMove` carries no `fromLoop`, so a walk-driven crossing passes on the `queueExecution` exemption while the Bot park holds it open.
- **`requiresLoopMode: true`.** The fork's native reset to zone 0 is the loop-mode teleport once zones are host regions, so energy sync and reset propagation are always on. See [`requiresLoopMode`](./loop-recording.md#requiresloopmode--loop-game-substrates).

In-app coverage: `jta-bot-walkto-exit` (the full Bot path), `jta-record-playback-crosses-zone-boundary` (Record then Playback) and `jta-synthetic-exit-task-id-stability` (exit ids across re-entry, and that a re-entry after a reset loads the zone un-completed), all in `frontend/modules/tests/testCases/jtaSubstrateWrapperTests.js`.

## Play notes

**Automation can stop in under-levelled zones.** Free travel lets the player enter zones far ahead of their skills; a Boss costing more than `current energy × disparity limit` counts as blocked, and the game's default **Pause on Block** stops automation there. Switch the automation panel to **Skip on Block** to skip what cannot run.

## Managed-mode zone invariants

The host owns zone transitions, so in managed mode the fork never calls `advanceZone()`: `onFullyFinishTask` fires the travel callback and stops, and the host answers with a `user:regionMove`. Any engine code that assumes the zone changes by itself is a bug in managed mode. These invariants hold even when the player reaches zones out of order (free travel, spiral layouts, backtracking):

- **`GAMESTATE.tasks` is always the loaded zone's task list.** Every completion path (the automation queue, `doMasteryOfTimeTaskCompletion`, `skipCurrentZoneIfFree`) works on that array, so a completion callback always refers to the loaded zone and the bridge's per-region `ap_locations` map is enough to resolve it.
- **`skipCurrentZoneIfFree()` does not assume the zone advances.** It free-completes a zone whose tasks are all single-tick and returns whether the zone actually changed. In managed mode it completes the current zone (items, perks and AP checks all awarded) and stops, leaving the host to move the player; otherwise `skipFreeZones()` would loop forever inside `doEnergyReset()`. Guarded by `scripts/procgen/check-jta-managed-zone-skip.mjs`.
- **Mastery of Time awards everything.** Skipped tasks go through `doAllTaskRepsForFree` → `progressTask` → `applyFinishTaskRepEffects` (item) → `onFullyFinishTask` (perk, `unlocks_task`, completion callback), so skipping loses nothing.
- **`loadZone` is safe out of order.** `highest_zone` is raised with a `max`, and the "fully completed" credit for the zone being left is guarded on `prevZone > highest_zone_fully_completed`, so revisiting an earlier zone neither lowers progress nor double-credits.
- **Out-of-order zones cannot strand a hidden task.** Every `unlocks_task` chain in the fork is within one zone. The hidden tasks with no in-game unlocker are the SeeBeyondTheVeil-gated ones, which the randomizer excludes: the source document's `prestige.sbtv_unlock_task_ids` (vanilla: 17, 28, 88, 158 and zone 19's 209; `sbtvGatedTaskIds` in `jtaSubstrateWrapperLibrary.js`).
- **`setAutomationEndZone` does not confine automation.** It switches automation off permanently once `(zone + 1) >= automation_end`, checked in `advanceZone`, in `loadZone` and when the setter is called. Do not use it to bound a headless driver to a zone range.
- **`doEnergyReset()` returns the fork to zone 0** even if the host has the player in a later region. A check reported for a zone the bridge is not mapping is dropped, but task reps reset every run, so the callback fires again the next time that zone loads, and the bridge's dedupe set only records checks it dispatched.

## AP locations and the balance solve

Every zone task is an AP location when the zone locations are on (`emitZoneLocations`; `extractZoneRules` emits them), checked the first time the task fully completes. Perk tasks carry perk items, the others a do-nothing `JtA Filler`, and the goal zone's Travel task one `Victory`. Access rules are loose counts (`HasFromListUnique`: zone Z needs Z perks) that shape the sphere order. The in-zone gates are left to the zone's automation: Mandatory before Travel, a Boss before the hidden task it unlocks, and the Boss energy limit. So is the one cross-zone item gate: Cast the Ring into the Fire (zone 21) uses the Magic Ring from zone 16's Boss. Items survive energy resets and the count is monotone in the zone, so the maker always comes first (pinned by `jtaZoneLocationsPanel.test.js`). Grants are AP-authoritative: per-zone `task_patches` suppress each perk task's own grant (`perk → Count`), and the bridge grants perks from received AP items.

**From the Procgen Pipeline panel** the zone locations are on by default. The JtA subsection of Parameters (`jtaProcgenParams.js`) has four settings: **Zone locations** (off builds the location-less zones), **Free zones**, **Starting perks** (the access rules' `freeZones` / `startingPerks`) and **Shuffle perks** (a perk shuffle seeded by the world seed). The registry's `pipelineConfigFromParams` turns them into `substrateConfig.jta`; the goal zone is the last jta zone, since the spiral gives the Nth jta region zone N.
- **The Victory.** In a shuffled spiral the engine owns the world's one goal, `Victory`: its item layer puts it on the last region that can hold an item. A jta zone dealt it puts it on its own Travel task (the check for leaving the zone), and `ctx.goalOwned` silences the goal zone's own Victory. The panel installs `goalVictory` off. A world written straight from jta zones (the committed jta test presets) keeps the goal zone's own Victory (`goalVictory`, default on).
- **Scenario items.** With the zone locations on, a jta zone holds as many pool items as it has perk-free tasks (`spiralItemCapacity`, capped at `maxItemsPerRegion`), dealt by the spiral's item layer. It puts them on filler tasks: the goal on Travel, the others Mandatory first, then Travel, Normal and Boss. Automation always finishes the Mandatory tasks and Travel, but may never reach a deep Normal task (below). Their paired obstacles stay in the pool, since a jta zone has no doors.
- Scripts and committed presets install their config directly (`applyPipelineConfig`), where the defaults are unchanged: locations off unless asked for, and the Victory on whenever a goal zone is set.

**Raw-value economy.** Generated datasets default to `economy.value_mode: "raw"`: absolute `raw_cost` / `raw_xp` per task and `raw_drain` per zone, so difficulty does not follow zone position. A dataset's id includes a content hash; after a hand edit run `datasetValidator.js --restamp`, or the stale id poisons the solve cache and save slot, both keyed by `dataset_id`.

**Post-fill balance.** AP fill moves items around, so costs are balanced in the app after fill by the `jtaBalance` module (design: [`CC/docs/plans/jta-balance-pass-plan.md`](../../../../CC/docs/plans/jta-balance-pass-plan.md)). On `stateManager:rulesLoaded` for a jta world it runs a forward walk in a Web Worker against the fork's build, with a stubbed `localStorage` so the player's save is untouched:

1. The sphere log's buckets, plus a seeded shuffle inside each bucket with playability repair (unlockers before what they unlock, item producers before consumers, Mandatory before Travel, Travel before deeper zones), give a total order over tasks.
2. Each task's `cost_multiplier` is solved at its first start with `estimateResetsToComplete`. Perk milestones target a constant `resetsPerStep` (`DEFAULT_RESETS_PER_STEP` in `balancePass.js`); other tasks target a small fraction of the energy available at that point.
3. The patches are cached in `localStorage` by seed (plus the dataset id, and a hash of the world's jta locations when the world has no `seed_name`, as a panel-built world or a Pass-A test preset has none; `balanceCacheKey` in `hostGlue.js`) and merged into each region's `world.task_patches`, which the bridge applies on region load.

The fork hooks behind this are `setCostedTaskIds` (uncosted tasks cannot run and are skipped by free-completion paths) and `setTaskFirstStartCallback` (runs before the first tick reads the cost). Guards: `scripts/procgen/check-jta-balance-pass.mjs` and `scripts/procgen/check-jta-cost-hooks.mjs`.

**Perk tasks keep their perk category.** Grant suppression sets a perk task's `perk` to `Count`, and the fork's two categorisers (`getThresholdCategory`, `autoFillCategory`) only treat a task as a perk task if `perk != Count` and the perk is not yet held. Without an override, those tasks fall into the threshold `other` category, which perk tasks fail by design, and the balance walk stalls. `setPerkCategoryTaskIds` forces the perk category for the tasks the host names, even when the perk is already held. The forced set is defined once in `perkOrigin.js` as native perk tasks plus perk holders (tasks whose own location holds a perk item after fill). The bridge, the balance pass (`hostGlue.extractPerkHolderTaskIds`) and `CC/scripts/jta-stats/make-ap-config.mjs` all derive it from there. In free play the override mainly makes the first perks arrive much earlier.

**The `other` category can strand filler.** For perk-less tasks the threshold level metric worsens as skills rise, so a low-XP task can be skipped at any cost. The balance pass reports these as `unengaged` and prices them at its highest cost. The Best-Task fallback usually completes them, but only once the zone runs out of other work, so a few deep filler tasks may never complete. The emergent gate therefore checks progression (Victory and every perk-holding task) and reports total coverage for information; in a multiworld a stranded filler location could hold another player's progression item. Setting `threshold_other_metric` to `RESETS` removes the stranding.

## Prestige and perk grants

`doPrestige()` clears every perk, and a Prestige task (Touch the Divine, id 153) sits inside the default zone range, so vanilla runs can auto-prestige. With AP-authoritative grants, each AP item arrives once, so the bridge has to re-grant:

- A perk found on the player's **own** location behaves like the vanilla perk: it resets on prestige and is granted again whenever the task holding it completes. The AP location stays checked.
- A perk found in **another player's** world has no task to re-run, so the bridge grants it when the item arrives and again after each prestige.

`grantPerk` is idempotent and `setTaskCompletionCallback` fires on every full completion, so the own-world case is simply "grant on every completion". Prestige is detected by comparing `getFullState().prestigeCount` across the energy-reset callback.

**Own versus foreign.** The inventory snapshot has no origin, so `perkOrigin.js` recovers it from placements: an item is own-world if it sits on one of our locations and belongs to us. The player check matters because two JtA slots in one multiworld both have an item called "Attunement".

The placements come from `staticData.locationItems`, which is post-fill, not from the region sidecar, which is written at world-generation time before AP's fill runs. AP's `ReceivedItems` is not usable either, because the frontend normally runs without an AP server.

Coverage: `jta-prestige-perk-regrant` on the `jta_prestige_test` preset, which puts one perk in `start_inventory` to stand in for a foreign item and reaches a real prestige through task 153 (cost patched to 0).

## Emergent verification

The balance pass measures its milestone gaps inside the same walk that assigns the costs, so the out-of-sample check lives in the stats harness: `CC/scripts/jta-stats/sweep-ap-seeds.mjs` generates a post-fill world per seed, solves it, and plays it under free automation, checking location coverage first and pacing second. Results: `CC/scripts/jta-stats/results/SUMMARY.md`. The in-app counterpart is `jta-randomized-balanced-progression` (`jtaBalanceTests.js`).

The sweep drives `CC/scripts/jta-stats/driver.mjs`, not `bridge.js`, so it guards the model; only the in-app tests exercise the real bridge. A seed can fail the pass's in-sample convergence bar and still play to full coverage, and a `thresholdFloored` task is a fragility marker, not an unreachable one.

## Capabilities

`supportedFeatures: ['region_topology_from_source', 'arbitrary_ap_locations']`. `loopSupport`: `queueActions: ['regionMove']`, `manual`, `record`, `playback`, `instant`, `requiresLoopMode`, `executeVia: 'solver'`. `sharing`: the mana channel plus the non-artifact items of the loaded world's dataset and of an installed one (an import by hand), else the vanilla ones; the loaded world is read at each call. Full contract: [Substrate Registry Reference](./substrate-registry.md).

## Related documentation

- [Loop Recording and Block Modes](./loop-recording.md) · [Omsi Substrate](./omsi.md) · [Substrate Registry Reference](./substrate-registry.md) · [Architecture](./architecture.md) · [Gotchas](./gotchas.md)
