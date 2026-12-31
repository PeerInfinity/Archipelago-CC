# Loop Recording and Block Modes

How loop mode records what a player does in a region and plays it back: per-block modes (Manual, Record, Playback, Bot) and the Instant toggle, the saved-recording store, the capture contract that decides who records, queue annotations, summary substrates, reset handling and multi-run replay, and the strict action gate.

The code lives in `frontend/modules/loops/`: `loopState.js` (mode resolution, dispatch, the action gate, charging, resets), `loopBlockBuilder.js` (the per-block radios), `savedQueueView.js` (a block's saved queues), `blockIdentity.js`, `savedQueueStore.js`, `blockAnnotations.js` and `loopModeExemptions.js`. The per-entry predicates (`captureShapeOf`, `solverKindOf`, `botHonorsInstant`) are in `frontend/modules/procgenCore/substratePredicates.js`.

## Block modes

A **block** is one region visit in the loops queue: the interior entries between two boundary `regionMove`s. Every block resolves to a mode:

| Mode | Behavior |
|------|----------|
| **Manual** | The queue parks and the player plays the region by hand. Live play drains mana and captures nothing. A `user:regionMove` to the expected next region completes the block; any other exit goes on at the next entry that fits, or leaves the player playing by hand ([a region left by another exit](#a-region-left-by-another-exit)). |
| **Record** | Manual plus capture. On the way out, by whichever exit, the block's queued interior is rewritten to what the player actually did, and fine-grained substrates also save the full recording. With the `autoSwitchToPlaybackAfterRecord` setting (default on) the block then switches to Playback. |
| **Playback** | Replays the block. Coarse substrates run the block's own interior. Fine-grained and summary substrates replay the recording bound to the block; with none bound, the block parks for live play like Manual. |
| **Bot** | A solver plays the block live: the substrate walks to each queued target and the queue parks until it arrives. Needs no recording and costs what live play of the same content costs. A wrong exit is handled as in Manual. |

### Solvers

A **solver** is the per-action agent that drives a substrate to a queued target. A Bot block is the only thing that triggers one. `loopState.regionSolver(region)` resolves which one a region has, from existing declarations:

| Solver | Declared by | How it works | Substrates |
|--------|-------------|--------------|------------|
| `'walkTo'` | `loopSupport.executeVia: 'solver'` | Loops calls the PlaybackController's `walkTo` (its `perform` where it has one) and completes the action on the resulting `user:locationCheck` or `gameState:regionChanged`. An explore engages only a `perform` controller, which shows it; loops completes the explore at once and reveals through its own `loop:exploreCompleted`. | jta, omsi, runner, bounce, noiz2sa, cloudberry, text adventure |
| `'delegation'` | `sharing.mana.loopActionDelegation: true`, and the region has `manaEnabled`, or `loopModeMana` and its panel is there | The substrate panel walks the action tile by tile, charging natively, and publishes `loops:substrateActionCompleted`. | maze |

`walkTo` wins if an entry declares both. The maze uses delegation because its controller's `walkTo` drives the visualizer, not the charging panel engine.

A Bot block whose solver cannot engage (no solver, controller not mounted, or the action type is not in `queueActions`) parks for live play and logs a warning. It never falls through to the generic timer, which would teleport through content the bot was meant to play.

### Instant

**Instant** is a per-block toggle, not a mode. A Playback or Bot block whose substrate declares `loopSupport.instant` drains its replay in one frame instead of animating per tick (the maze waits where a recorded step needs an item it has just taken), and suppresses panel focus-stealing meanwhile. The generic timer path honors it too.

For a Bot block the checkbox appears only where the solver honors it (`loopState.regionBotHonorsInstant`: `instant`, the `walkTo` solver and a fine capture shape), which is jta and omsi. For summary blocks it is hidden: their Playback is always instant. The text adventure's Bot has nothing to skip, because each action lands in one step (`loopSupport.botActsAtOnce`).

### Level blocks

A maze level split into several regions is ONE block of the queue: one mode, one recording, one cost, one XP pool (⚖ the maintainer 2026-12-22, 9cbb9f2b, 6ade309b). `loops/levelBlocks.js` decides which regions those are: the substrate declares `loopSupport.oneBlockPerSharedWorld`, and all parts of a display group (`compositeMap.displayRegionOf`) name the same `shared_world`. A level with one part, a single region named `<level>__<part>`, is such a block too, under the level's name (`isOnePartLevel`). Of the shipped substrates only the maze declares it; the real Seedling game keeps a block per part. A world without such levels has no groups (`NO_LEVELS`), and every key is the region's name as before.

- **Names.** `loopState.levels()` is `{groups, keyOf, poolKeyOf, partsOf, endsBlock, leadsTo, startsIn}`; `loopState.blockNameOf(region)` is the level's name for a part and the region itself otherwise. Block modes, recordings, costs (`CostDataManager.setRegionKeyOf`) and region XP (`gameState.setXpKeyOf`) are all kept under that name. Queue entries, the player's place, the Regions and the Exits panel keep the parts.
- **Inner moves.** A `regionMove` between two parts (`isInnerMove`) stays in its block and costs 0. Made by hand or by a replay it is marked done and the block goes on; if it is the queue's last entry, the queue is finished. A step over a line that the queue did not hold is allowed too, and nothing is added for it. Where the maze charges per tile (`manaEnabled`, `loopModeMana`), the tile stepped onto costs what any tile of the level does.
- **Checks and exits of any part** belong to the block: the player can be in another part when the queue comes to them.
- **On Record**, a visit ends when the player leaves the level. When the queue ends with an inner move, the visit is saved up to that step (see "A queue that ends at a line inside a level", under The Record flow).

### Subregions

A substrate that declares `loopSupport.oneBlockPerDisplayRegion` also has one block per display region, but its parts are separate actions, not one place (⚖ the maintainer 2026-12-23, 94a2d9ae, 25ae679d). Only Action Nodes declares it. What differs from a level:

- **Each part keeps its own cost and its own XP pool.** `levels().poolKeyOf(region)` is the part here, and the level's name for a level; costs and region XP are kept under it. `keyOf` names the block.
- **The block's header shows a level only when its parts share one** (`loopState.getBlockXP(name)`, null here).
- **Generate Costs folds only what shares a pool** (`foldTopology`), so no action loses its price.
- **An entry can end the block.** Such a region is left by an action, not by a `regionMove`: `loopSupport.endsBlock(entry)` names it. The entry belongs to the block it ends, and the next entry of that region begins another one. `loopSupport.leadsTo(entry)` says which region it leads to; only entries of that region fit after it. Without an answer whatever follows fits. The plain move that the queue holds behind it, from the region just left to the one led to, happens in the latter (`levels().startsIn`); with no such entry before it, it does not fit.
- **A queue can begin with any action of the loop start's place.** An empty queue otherwise takes only an entry of the loop start itself; `loopSupport.samePlace(start, region)` names the regions whose own queue actions need no move from there; a move out of one of them is still refused (`loopState.actsFromLoopStart`, asked by `gameState.refuseQueueStart`).

### Resolving a block's mode

- **Block identity.** The mode map is keyed by `(region, instanceNumber)`. `resolveQueueBlocks` is the one resolver both the renderer and the executor use. It exists because a leaving `regionMove`'s own `instanceNumber` names its destination block, while it renders in and runs from its source block. A loop begins with visit 1 of its start, so the first return there is visit 2.
- **Precedence** (`getBlockMode`): an explicit per-block choice, then the legacy `manualRegionStates` (migrated saves), then the `defaultBlockMode` setting.
- **Defaults.** `defaultBlockMode` is `'record'` and accepts `record`, `playback` or `manual`. A `record` default falls back to Manual where the substrate cannot record, and a `manual` default falls back to Playback where it cannot park. Bot is never a default; it is a per-block choice and is offered in the set-all control.
- **Playback is disabled until the block has content**: a bound recording (fine-grained), a bound summary (summary), or a non-empty interior (coarse). The mode row shows the same answer as `● recorded` / `○ not recorded`.
- **Radios follow capabilities.** Record needs `loopSupport.record && loopSupport.playback`; Bot needs a solver; Instant needs `instant`. See [Substrate Registry Reference](./substrate-registry.md#loop-mode).

## Recordings and the saved-queue store

`savedQueueStore.js` keeps recordings in localStorage under `loops:savedQueues:v1`, bucketed by `(rulesHash, substrate, region)`. Each entry (`SavedQueue`) holds the recording `actions`, `arrivalExitId` / `departureExitId`, `leftBy` (the exit's name in the move that left), [`annotations`](#queue-annotations--what-a-recorded-visit-cost), an optional `summary`, mana bookkeeping (`manaAtEntry` / `manaAtExit` / `manaMin`), `locationsChecked` / `itemsPickedUp`, and `recordedAt` / `name`. The field list is the header comment of `savedQueueStore.js`.

The store holds every capture shape. A fine-grained entry carries `actions`; a coarse entry carries annotations only; a summary entry carries `summary`. Two guards keep them apart: `hasPlayableRecording(entry)` requires non-empty `actions`, so neither kind binds to a fine-grained Playback block; `hasSummaryRecording(entry)` is the equivalent for summaries. The panel reads annotations through `loopState.getBlockAnnotations()`, since coarse blocks have annotations but no playable recording.

**An entry with actions is kept until the player deletes it** (⚖ the maintainer 2026-12-25, ef119637, 619abbdd), without a cap. The same actions from the same entrance to the same exit are the same queue: recording them again updates its numbers and makes it the newest. `recordedAt` is its id and never changes. **An entry without actions** (a summary, or annotations alone) is the one result of its [recording tag](#binding-a-recording-to-a-block), and a new one replaces it.

`saveQueue` answers `stored: false` when the browser refuses to store more: the entry then lives until the reload, and the Loops panel says so (`loops:recordingNotStored`).

Maze recordings may carry extra fields (`worldDigest`, `requires`) that loops never reads; the maze checks them before replaying. See [Maze Substrate](./maze.md).

### Binding a recording to a block

A recording is bound to a block by its **recording tag `(arrivalKey, ordinal)`**, which is separate from the mode-map key. `arrivalKey` is the exit the player arrived through (`'entrance'` for the start region); `ordinal` counts blocks with the same `(region, arrivalKey)`. Loops derives the tag on both the save and the lookup side (`assignRecordingTags`, against the procgenPlayer warehouse), so the recorder's own ids cannot drift out of step. Where several regions have an exit of the same id, the document (and so the queue) names it `<region>__<id>` while the room reports `<id>`; `arrivalKeyOf` reads both as one exit.

A summary or a coarse block has one entry. It remembers its own by id (`blockPicks`), so a visit put in before it does not give it another's; without that the entry of its tag counts, and for a summary else the newest from its entrance. A fine-grained block has every queue saved from its entrance (`arrivalKey`; the `ordinal` plays no part), and `loopState.savedQueuesOf(region, instance)` says which one plays:

- **The player's pick** (`blockPicks`, by the queue's id), else **the newest**, by whichever exit it leaves (⚖ the maintainer 2026-12-25, 7c85eb2d, 26868368). A new recording is picked by itself. Picks live as long as the block modes: a new loop keeps them, Save/Load Game too, a reload or another world does not.
- **The plan stays as it is.** The replay leaves as recorded, and from there the queue goes on at the next entry that fits ([a region left by another exit](#a-region-left-by-another-exit)). `unfitEntries` follows the recording's exit, so the entries it passes over are marked beforehand; what is added to the queue still goes by the plan (`queueRoute`).
- **Without one** the block counts as not recorded, and Playback leaves it to the player.

Recordings survive block deletion: a matching block finds them again.

### Picking another queue

A Playback block that has a queue to play shows that queue in place of its rows (`savedQueueView.js`): the way in and out (with the plan's own way out behind it when that is another), the state, what it changes, and opened its actions, drawn by the substrate's `savedQueue.draw` or in `describeAction`'s words. A tap or click on an action writes its box's title under the row (⚖ the maintainer 2026-12-27); a redraw keeps it. A second tap takes it away, a tap on another one replaces it, and it goes when the block plays another recording. The pool's change is shown only where it was measured ([`annotations.mana`](#queue-annotations--what-a-recorded-visit-cost), or for an older maze recording `manaAtEntry` / `manaAtExit`), else as *not measured*; *needs* appears only when the lowest point lies below what the change already says. Compact View still has the rows.

*Change queue…* lists every queue saved from the entrance the plan comes in by, with a filter by exit. **Use** (`useSavedQueue`) picks one, sets the block to Playback and lets the plan leave as that queue does: `setBlockExit` changes the leaving move alone (`gameState.changeMoveAt`), so later entries that no longer fit stay in the queue and fit again when the old exit comes back. If a later visit starts at the new door, the plan goes on from there. ✕ deletes a queue, after a question unless `askBeforeDeletingQueue` is off.

**May not finish** (⚖ the maintainer 2026-12-26, eb0b63e9, 8ce0e1c5; `expectedAmounts.js`). A queue that needs more than the block is expected to begin with stands in a part of its own below the others, with a line for each reason: `needs 95 mana, 60 expected`. The one in the plan keeps its place and has its line there. It is an estimate: **Use** works everywhere, and neither the remembered pick nor the choice of the queue that plays asks for it.

- **Only what is known not to be enough counts.** An unknown amount gives no reason, so a queue above is not promised to finish.
- **One sum:** the mana comes from the queue's analysis (`manaBeforeAction`), so the rows and the list always agree. `analyzeQueue` (shared) asks `loopState.recordedVisits()`: a visit whose recording was measured keeps its listed prices in its own rows, and behind its last row the mana left, the total and the `<` go on from what the recording did (⚖ the maintainer 2026-12-27, 8ce0e1c5). Only the display uses this sum; the Playback Bot decides by listed prices. Loop Stats shows such a visit as one row, with those numbers (`loopStats/statsRows.js`; ⚖ the maintainer 2026-12-27, 6d573d5c).
- **While a loop runs** the open list keeps its reasons, so nothing moves in it. They are made again when the loop has ended, the plan changes or the list is opened again.
- **Mana:** short when *needs* is the expected amount or more, since at 0 the loop is over; never while `noManaDepletionReset` is on. After an Explore without a price the amount is a limit: `less than 60 expected`, and short only when even that is too little.
- **Items:** what each game's bag holds when a loop begins, plus the changes of the recordings before the block, gifts included. After any game room without measured numbers (by hand, by the bot, an older recording, a game that Loops can't count) no item is known, since every game can give items to another. Items counted without their order (no `annotations.mana`) give no reason.
- **A bag when a loop begins** is told by its game: `kept` in `substrate:itemsChanged`. Idle Loops tells an empty one, once.
- **Limit:** the amounts are those of a new loop, the mana a full pool. If a plan is started without one while a game still holds items from before, a queue can stand below although this one run would finish.
- **Limit:** the same Ascension room twice in one plan counts its full price twice. A second playback in the same loop pays nothing, but its numbers stay those of the first (its steps count as missed). So the rows after it can show too little mana, and queues that would finish can stand below; **Use** works.
- **Limit:** the rows behind a recording don't know which checks it takes. So a location can count twice: in the recording's measured change and in the price of a later walk.
- **Limit:** in the first loop after another world was loaded, a game's bag is still expected as it was told in the old one. That is an error only where the game really changed it.
- **Limit:** if some entries of a room were done one by one, the room was then left by a wrong exit, and it is set to Playback in the same loop, its last done entry counts the recording's whole change until the next loop.

## The capture contract: coarse-only vs. fine-grained vs. summary substrates

Substrate actions come in two grades:

- **Queue-grade**: player-meaningful and individually costed — `regionMove`, `locationCheck`, `explore`, `act`, and any future verb of the same weight. `explore` and `act` are named `customAction` entries; each name's row in `shared/procgen/loopCustomActions.js` gives its cost, its completion event and its label (`explore`: the move cost × the explore multiplier, `loop:exploreCompleted` through the dispatcher; `act`: the region's `actions.act`, `loop:actionCompleted` on the event bus). The generic executor dispatches an event per action for interested modules.
- **Sub-queue-grade**: finer than a queue entry, such as the maze's per-tile moves. Many make up one meaningful step and none belongs in the block interior.

From that, each substrate has one of three capture shapes. `captureShapeOf(entry)` (used through `loopState._captureShapeFor()`) answers `'fine'` if the entry supplies `takeLastRecording`, else `'summary'` if it declares `loopSupport.summaryRecording`, else `'coarse'`:

| Shape | Substrates | Capture | Replay | Live-play drain |
|-------|-----------|---------|--------|-----------------|
| **Coarse** | text adventure | Loops buffers the observed actions and writes them into the block interior | The generic executor runs the block's entries | Loops charges each action its `loop_costs` value |
| **Fine-grained** | maze, jta, omsi | The substrate recorder captures the whole visit | The substrate replays it (`replayActions`) | The substrate charges natively: the maze per step (while `livePlayRegion()` names its region, and for every step of a recording it replays), jta and omsi by mirroring the fork's energy or mana into the pool |
| **Summary** | bounce, noiz2sa, cloudberry | Loops records the net result: drain seconds, performed checks, explicitly costed actions, departure exit | Loops applies the result instantly; the game replays nothing | Loops charges a per-second time drain, plus any action cost the data names explicitly |

For fine-grained substrates the block interior is a *projection*: loops filters the capture down to queue-grade entries. All three record in the shared `actionQueue` vocabulary (`{ actionType, actionId, substrate, loops }`, runs of identical entries compressed through `loops`).

A fine-grained recording need not be an action log. omsi's recording is the queue entry's authored plan at the moment of a successful Record exit, and Playback installs that plan and lets the game's own queue run it. See [omsi.md](./omsi.md).

Two rules follow, both preventing ordering bugs:

1. **Never two capture channels for one visit.** Two recorders have no shared clock, so the interleaving ("pull lever, then walk through the door") cannot be reconstructed.
2. **Once a visit contains any fine action, the whole visit replays through the substrate.** Splitting a visit between the generic timer and the bridge breaks ordering.

A new queue-grade verb on a coarse substrate is declared in `loopSupport.queueActions`, costed in `loop_costs` and dispatched by the generic executor. A coarse substrate that gains a sub-queue-grade action becomes fine-grained: it supplies `takeLastRecording` and a full-visit recorder.

### Summary substrates

Bounce, Noiz2sa and Cloudberry play in real time, so their action stream is not worth replaying; the pickups and the exit are the outcome. Their recording is a result:

```
{ actions: [], annotations, departureExitId,
  summary: { durationSeconds, checks: [...], costedActions: [...], playStats? } }
```

`durationSeconds` is required because Playback pricing multiplies it. `playStats` is present when the region's page reported play-clock `stats` (Noiz2sa: `{gameSeconds, score}`; Bounce and Cloudberry: `{gameSeconds}`): the last report of the visit, kept opaque. Loops reads none of it. The block interior is still rewritten to the performed checks for readability, but Playback ignores it.

**The economy is time.** The per-second drain is the region's `timeDrainPerSecond` from the `loop_costs` data (fallback `defaultTimeDrainPerSecond`, then `DEFAULT_TIME_DRAIN_PER_SECOND` = 1), scaled by region XP. The block's rate is the default 1 unless the region's payload names its own (a substrate that prices its regions at generation time — Noiz2sa, [noiz2sa.md](./noiz2sa.md#pricing-n5) — writes `playable_payload.timeDrainPerSecond`, and the cost writer passes it through: [loopsCostDebugger.md](../modules/loopsCostDebugger.md)). It is charged by `_timeDrainTick` for every second the queue is parked for live play on a summary region, so idle, replaying and paused time cost nothing. Per-action costs apply only where the data names one explicitly; the `defaultRegionCost` / `defaultLocationCost` fallbacks never reach a summary action, or every visit would be charged twice.

**Playback prices at replay time**: recorded seconds times the region's current XP-discounted rate, plus the current price of each costed action, so region-XP growth applies to replays. The game does not take part: loops refires the checks and dispatches the departure itself. After the spend it publishes `loops:summaryApplied` `{region, substrate, summary}`.

**Every spend is published.** `_spendMana` — the one spend path of the live drain, a Bot block's drain, a summary Playback's replay price and every live-play charge — publishes `loops:manaSpent` `{region, substrate, mana}` after the deduct, so a substrate whose resources come from the mana spent in its regions earns from one feed whichever mode spent it (Noiz2sa's training since bulletml N5: [noiz2sa.md](./noiz2sa.md#the-bots-training)).

Bounce, Noiz2sa and Cloudberry do not declare `requiresLoopMode`: they have no native "out of resource, restart the run" economy.

### The play clock

Some summary games do not advance on every wall-clock second: Noiz2sa waits for a key before a region starts and pauses on blur or P. A substrate that declares `loopSupport.playClock` lets its page say so, and the drain then charges only time the game actually plays.

- **The report.** The page calls `__swfBridge.setPlayClock(running)` on every change of its own state. `flashSubstrate/bridge.js` relays it to the host as the eventBus event `substrate:playClock` `{region, running}`, stamped with the bridge's active region.
- **Loops keeps the last one.** `loopState.notePlayClock` stores `{region, running}` only when the region's substrate declares `playClock`, so a substrate that never opted in cannot make its time free.
- **The gate.** `_timeDrainTick` skips a second in which the drained region's last report is `running: false`: no mana, and no `_summaryDrainSeconds`, so the recorded duration and Playback's price exclude it. Both branches are gated, live play and the Bot, so a bot-driven page reports through the same call (it drives the same input and the same states) and waiting between goals is free the same way.
- **No report yet = the game is not running.** Nothing is charged or counted before the region's first report, by hand or by the Bot (⚖ the maintainer 2026-12-26, 6139b624). A `gameState:regionChanged` to any other region drops the report, so a later visit is free too until the page reports again. A game that runs on behind another game's region counts only the visit: Seedling's clock starts again at 0 for the next one (`seedlingPlayClock.js`), so a second visit never pays for the first (⚖ the maintainer 2026-12-26, ee95c25d). A version of a game that never reports (Seedling's Flash runtime) says so by the entry's `playClockReports()` returning false; it is charged one second per wall second, also when the player changes to that version inside a room: the old version's report then no longer counts.
- **Game time.** A report may carry `stats` (`setPlayClock(running, stats)`). When `stats.gameSeconds` is present (the visit's game seconds so far) the clock is a game-time clock: a tick charges the whole game seconds played since the last charge, whether the clock runs or not, and counts them into the recorded duration. A page that plays at 2× is charged 2 seconds per wall second, so the same play costs the same at any speed. A report that stops the clock settles at once, before the clear or the exit that follows can end the park, so a visit costs `floor(game seconds)` of what is played while the queue runs. The page's clock may run on while the queue stands still: Start, Resume and Step count from the clock's value then (`_countPlayFromNow`), and a pause first charges what was played up to it (`_chargePlayUpToPause`), so the time before Start, in a pause and after the queue's end is free and is not in a recording's duration (⚖ the maintainer 2026-12-26). The part of a second at a pause or a Step is dropped. Where Loops stops the queue and goes on by itself (`goesOn`: a new loop, an entry taken out or added), the count goes on. A Manual or Record block that waits for the player is time the queue runs. A counter that goes back (the page configured again) starts a new count. Noiz2sa reports game time for its bot's speed setting ([noiz2sa.md](./noiz2sa.md)). Bounce reports its steps / the room's step rate (`bounce.md`). Cloudberry reports physics steps / 60 since the configure, stopped while its exit menu is open or the page is hidden ([cloudberry.md](./cloudberry.md#loop-mode)).
- **The visit's tail.** A clock that the host POLLS (Seedling's, once a wall second) is still running when its visit ends at a region change, so up to a wall second of reported play is not yet charged and up to another wall second is not yet reported: at 4× that is up to 8 game seconds. A substrate whose clock is polled offers `settlePlayClock(region)` on its registry entry. Where a play-clock park ends (a Bot walk completed, stopped or failed; a live park left by a region change), `loopState._settlePlayClockTail` calls it, which reads the clock for the visit still open, and charges the whole game seconds due on the same counter as the ticks, so nothing is charged twice. A page that reports every game second and on every stop (Noiz2sa) offers no hook: its stop report already settles.

The channel is the bridge's existing iframe-to-host eventBus relay (`publishEventBus`, as omsi's `substrate:resourceDelta`). The alternative was a loops public function the panel polls each tick (the shape of `livePlayRegion()`/`botSolverRegion()`, which go the other way); a push keeps the drain synchronous and needs no host-side panel code.

## The Record flow

**Coarse substrates.** While parked on the block, loops observes each gate-allowed `user:locationCheck` and `loop:exploreCompleted` in that region (`observeParkedLiveAction`), charges it, and appends it to `_liveCaptureBuffer`. On a successful exit the buffer becomes the block interior; only annotations go to the store.

**Fine-grained substrates.** The substrate recorder never writes the store. The maze closes the visit while the step onto the exit is still running, and counts that step: telling the exit opens the next visit, and Loops pulls the stash during it. The recorder stashes its finished capture in a pull-once slot exposed as the registry entry's `takeLastRecording()`. Loops empties the slot when a Record block parks, so what it holds later is of this visit. It pulls the stash when the player leaves, and saves it. By whichever exit, it also picks that queue, rewrites the interior and switches to Playback; the plan's way out stays (⚖ the maintainer 2026-12-25, 26868368).

**A queue that ends at a line inside a level.** In a [level block](#level-blocks) the queue may end with the step over a line, where no exit closes the visit. Loops then asks the substrate to close it (the entry's optional `closeVisitHere()`, just before `takeLastRecording()`), and the visit up to that step is saved with `departureExitId: null`, named `auto: <way in>→?`. It is kept beside complete recordings. Played back it ends in the room: with the same queue the step over the line finishes the queue, with a longer one the block is the player's from there (see "A replay that ends before the exit"). When that last step also leads onto an exit, the exit is refused while recording, because the queue is finished, and the player stays before the line. Played back it stops there too, whatever the queue does next: a recording whose `departureExitId` is `null` takes no exit. If the queue goes on by that exit, the player makes the step. A queue that ends with a check behind the line is not finished by the step, so nothing is saved.

**Summary substrates.** Loops observes live play as for a coarse substrate, and also counts the drain seconds and the explicitly costed actions. On the way out, by whichever exit, these become the `summary`, written to the store even if the visit moved no economy (the duration alone is a real recording). The departure is the exit the player actually crossed, falling back to the queued exit.

**Mana-out or a loop reset discards the capture.** Loops clears its buffer and never pulls the stash; the next visit overwrites it.

**Reset, a loaded state and a change of view in the maze.** A Reset, in either view (the NES view's Build ROM is one too), that puts the player back where the visit began starts its recording over, whatever came before. A Reset that puts them anywhere else (they came in by another exit, or are in another part of a level), a **Load state** of the NES view that moves the player or comes after the first step, and a change between the JS and the NES view after the first step end it: nothing of the visit is saved, the block stays on Record, and the Loops panel says so for the rest of the visit and at its end (the controller's `visitCutWhy()` and `notSavedWhy()`). The items and XP the block notes start over with the recording (`startedOver` in `loops:canRecordChanged`). A pickup tile taken before the Reset stays taken until the next loop: the replay collects it, and the block does not count it.

**Left by a panel.** A click on an exit in a panel (Exits, Regions, Region Graph, Region Map, Menu; `isPanelMove` in `loops/loopModeExemptions.js` names their `source` tags) ends a fine-grained recording inside the room. Nothing is saved, the block stays on Record, and the Loops panel says for five seconds *Recording of … not saved: …*, ending in the substrate's `loopSupport.recordingNotSavedWhy` (`loops:recordingNotSaved`). The queue goes on or skips as for any exit. A game's own way out that leaves no recording saves nothing.

The **coarse replacement** (`_applyCoarseReplacement`) rewrites the interior through `clearActionsAt` and `insertLocationCheckAt` / `insertCustomActionAt('explore')`, leaving boundary `regionMove`s alone so instance numbers do not change.

## The Playback flow

**Coarse substrates.** No store lookup. The generic executor runs the block's own interior, dispatching the same events live play produces (`loop:exploreCompleted`, `user:locationCheck`, `user:regionMove`), all with `fromLoop: true`.

**Fine-grained substrates.** Loops looks up the queue to play (`savedQueuesOf`), parks the queue, and calls the substrate controller's `replayActions(actions, { departureExitId, instant, recording })`. `recording` is the whole entry, so a substrate can refuse a stale recording before the first step (the maze does). The parked block advances on the region change that ends the replay, as in Manual. How the exit is taken is the substrate's:

- **The maze** records every step, the one onto the exit included, and the last recorded step leaves the room. A played step onto an open exit takes the player out as a step by hand does, also in the middle of a recording: the wanted exit lets the queue go on, another one goes by the rule below ([a region left by another exit](#a-region-left-by-another-exit)), and the unplayed rest is dropped. The maze ignores the option `departureExitId`; a `recording` whose own `departureExitId` is `null` takes no exit (see "A queue that ends at a line inside a level").
- **JtA and omsi** record the departure apart from the actions, replay the actions, then cross `departureExitId` themselves. JtA does the zone's Travel task before that ([The way out of a zone](./jta.md)).

**A replay that ends before the exit.** The controller calls `onStopped()` once: a step was refused, the player pressed a key or "Stop replay", the recording could not start, or all steps are done and the player is still in the room. For the rest of that visit the block then acts like Manual: `livePlayRegion()` names the region, the unplayed rest of the recording leaves the maze's list, and the wanted exit lets the queue go on. The block's mode stays Playback and is not written, so the next loop plays the recording again. The Loops panel says *The recording of … stopped before the exit. …* with the button **Record next time** (`loopState.stoppedPlayback()`, `loops:playbackStopped`). The button sets the block to Record: this visit is not recorded, the next one is, and the old recording stays until then. A controller whose optional `canRecord()` answers `false` gets the line without the button, and publishes `loops:canRecordChanged` when that changes. (No substrate has one now.)

Loops keeps one object per replay it starts (`_runningReplay`). While it is there the queue plays the room: a click there is refused with *the queue is playing this room*, one in another room with *the queue is playing …*, naming the played room. A second `onStopped`, or one that comes after the block was left, does nothing. A controller that never calls it keeps the block shut until the player leaves or a new loop begins.

**The line about hand play.** `loopState.handPlay()` says how the player plays the parked block: `'manual'`, `'record'`, `'unrecorded'` (the block is on Record, and the controller's `visitCutWhy()` gives a reason or its `canRecord()` answers `false`), or null while a recording plays. The Loops panel shows *Manual region — play … by hand; …*, *Recording … — play it by hand; …* or *Not recording …: … — play it by hand; …* with that reason, and nothing for null. `loops:canRecordChanged` writes the line anew while it stands. A replay that stops brings the Manual line. The line goes when the player leaves the room; when no later entry fits, *No later queue entry fits here. …* takes its place.

**No bound recording.** The block parks and acts like Manual for that visit, with no line. This holds for summary substrates too, and only where the substrate declares `loopSupport.manual`; any other stays shut.

**Start, Resume, Step and a new queue entry leave a parked block alone** (`_beginProcessing`), whichever mode it has and also while its recording plays: the cursor, the mana tally and the replay stay as they are. A Step there ends with the block: the queue pauses once the player, or the recording, has left the room and an entry is left (`_goOnAfter`; ⚖ the maintainer 2026-12-26, in every game). Restart, a depleted pool and a game's own reset give the block up and begin a new loop.

**Pause stops the player** (⚖ the maintainer 2026-12-26; the maze only, so far). A controller with `hold(onStill)` and `release({ over })` is held at a pause: the walk or the recording Loops started there stops after the step under way and is kept. Loops keeps one mark (`_hold`): `getProcessingState()` is `'pausing'` until `onStill()` is called, then `'paused'`; while such a recording plays it is `'running'`. A held Bot walk keeps its `_delegatedAction`, and a held recording has not ended, so it does not call `onStopped`. Resume and Step call `release()`, and it goes on where it stands, with no new loop and no step paid twice. If the block is no longer a Bot's, its entry begins anew. Whatever else ends the visit (Clear Queue, Restart, a new loop, other rules, Loop mode off, the entry taken out) calls `release({ over: true })`. While held, the maze's keys, item buttons, Reset Player and ▶, Step, Stop and Instant do nothing. In the NES view the ROM's step ends first, and the walk keeps the pad. A game without `hold` pauses as before: its walk is stopped, and a recording plays on.

**Summary substrates.** Loops looks up the bound summary and applies it at once (`_handleSummaryApplyEntry`): price it at the current XP level, spend the mana, refire the recorded checks, dispatch the recorded departure, to wherever that exit leads. The mana is spent first, and the apply stops if the park was released, because spending can trigger the depletion reset synchronously and the rest would then advance a block nobody paid for.

**Warning:** every event a replay or the executor emits must carry `fromLoop: true`. It marks the event as queue execution: the action gate lets it through and `gameState` does not treat it as performed play. Without it the gate blocks the queue's own dispatch.

### A replay bigger than one run

On a `requiresLoopMode` substrate a replay often costs more than one mana pool, and it does not survive the loop boundary: the host fires a real loop reset and `fireLoopResetTeleport` (in `resourceChannels`) teleports the player to the loop start, ending the replay. It continues through the **generic queue restart**: the reset moves the cursor to 0, the queue re-drives, routes back to the region, re-enters the Playback block and calls `replayActions` again.

That puts three requirements on every fine-grained substrate:

1. **Installing a replay must be idempotent.** `replayActions` is called again from the top with the same recording each run. It must land in the same state each time, not append or resume a half-consumed script.
2. **The recorded departure is the termination condition.** A replay that cannot resolve its departure must be refused, not started, or it drains the pool forever. (The maze's departure is its last step; a recording that ends in the room calls `onStopped`.) (A departure whose gate is not open yet may park, like Manual.) A timeout teleport is not a substitute: it "completes" a replay that replayed nothing.
3. **The queue needs a route back from the reset target.** The restart re-drives from index 0, so the Playback block must be reachable from where the teleport lands. That routing is the queue's job.

On omsi a loop also ends when its own queue is exhausted; a departure ends only the visit. See [omsi.md](./omsi.md).

## The Bot flow

A Bot block dispatches per action. The solver parks on one action (`_botExecutedAction` for `walkTo`, `_delegatedAction` for delegation); its completion resumes the frame loop, which re-enters the Bot branch for the next action.

**A check that no event tells of** (⚖ the maintainer 2026-12-26, ee95c25d). A game can report an event location straight to the state manager, so no `user:locationCheck` wakes the park. Loops also looks at each `stateManager:snapshotUpdated`: once the snapshot holds the parked entry's location, the entry is finished at its normal price, and the check is not sent again (`_handleBotWake_snapshot`). It does so after the snapshot's other listeners, because the Playback Bot may end the queue on the same news. The check may be somebody else's while the Bot is still on its way: the next Bot walk in the room takes the place of this one, and where none follows (the queue ends, a Step, an entry the player does by hand) Loops calls the controller's `stop()`. A location that is checked before its entry's turn finishes nothing then. When its turn comes the entry is passed over free, with no `loopState:actionCompleted`; a Step goes on past it. The first entry of a queue for a Bot that acts at once (`botActsAtOnce`) is the exception: it is finished at its price.

**The game's panel and a stop without the goal** (⚖ the maintainer 2026-12-26). "Auto-open games" off holds for every block, also one the player plays by hand. Before any block's mode is dispatched, `_opensPanelFor` opens the block's game panel if it is not open (`ensurePanel`, not focused), brings it to the front once it is there (`_bringGameForward`, unless `isFocusLocked`), and the frame goes on; a panel the player closed, or one whose opening was refused, stays closed until it is open again, and a Playback block Loops plays by itself (coarse, or a bound summary) opens nothing. When the solver takes the entry (`_tellBotBegins`) Loops publishes `loopState:newActionStarted` for the status line, and `loops:panelMissing` if the game needs its closed panel (`needsPanel()`, see [the registry](./substrate-registry.md)). A game that reports a play clock and whose clock has counted no time 15 seconds into the block's turn (`gameWaitSeconds`; a pause is not counted), while its tab is behind another (`panelManager.isPanelBehind`), gives `loops:gameWaits` `{region, panel}`, and the same event with `null` when that is over; it is looked at once a second, at each clock report and at a pause (`_watchGameStart`). A walk that ends without its goal while the player is still in its room (`_failBotExecutedAction`, or a delegation answered `completed: false` without a reason) publishes `loops:botStopped` `{region, label}`, with the `cause` its game named, if any, except for a walk the game marks `ended: true`: ended, not failed (the maze's room loaded again under it), or `manaOut: true`: it took the last mana, and its new loop follows in the same turn; the Loops panel's line gives no game reason, because today's are written for developers. A refusal with a reason keeps the `loops:actionRefused` line alone.

A bot is not live play: `livePlayRegion()` returns null while a solver drives, and its events pass the action gate through the `queueExecution` exemption. Solver-driven publishes are deliberately not stamped `fromLoop`, so it stays clear which exemption carries them.

jta and omsi both use `walkTo` with `queueActions: ['regionMove']`, so their bots only handle exit walks. Across a loop reset both do the same: the walk ends, and the queue, back at its first action, gives it again, the same contract as [a replay bigger than one run](#a-replay-bigger-than-one-run). See [jta.md](./jta.md) and [omsi.md](./omsi.md).

Noiz2sa's bot takes both `locationCheck` and `regionMove` targets, each its own run of the region: a location target plays that location's check run (its own check span) to its clear, which checks it while the player stays; an exit target plays the move run (the move span) to its clear and leaves by the target exit, on every visit, a region cleared before included. A hit restarts the run. Its proxy's `walkTo` carries the bot's settings as a second argument, which the flash bridge passes to the page. See [noiz2sa.md](./noiz2sa.md#the-bot).

Cloudberry's bot is the page's own (the computer's recording of the level): a location target respawns at the coin's piece and plays to the coin, which checks it while the player stays; an exit target leaves by the end door, or by the start door for the way back (no item needed). A loop reset stops the walk, and the queue's re-drive configures the region again. See [cloudberry.md](./cloudberry.md#loop-mode).

### Bot economy

A bot costs what live play of the same content costs, by capture shape:

- **Fine-grained (jta, maze, omsi):** nothing is charged on completion. The substrate bills the play natively, so `_completeBotExecutedAction` charges only when the shape is not fine.
- **Summary (bounce, noiz2sa, cloudberry):** priced by time. `_timeDrainTick` charges a bot-driven summary region exactly as it charges a live-play one (the two states are exclusive), and completion costs only what `loop_costs` names explicitly. Both go through `_chargeLiveAction`, so the spend awards region XP like any other.

**Warning:** a solver park runs no frames and does not set `_manualActionEntered`, so neither the frame loop's `_maybeResetForOOM` nor the mana wake notices a depletion. `_timeDrainTick` therefore calls `_maybeResetForOOM()` itself after charging on the bot branch. Any new spend that can fire while a solver drives needs the same check, or the pool runs negative.

## A region left by another exit

⚖ the maintainer 2026-12-25 (4773b4b5, ae1ba0d8): entries that do not fit stay in the queue, marked, and are passed over. When a region is left by a way the queue did not mean, the queue goes on at the next entry that fits. Without one the player plays on by hand. One rule, `loopState._leaveByAnotherWay`, for a block played by hand, a replay, a Bot's walk (the maze's own walk too) and a region the timer runs.

- **An entry fits** when its room is the room the player is in, whichever way they came in (⚖ the maintainer 2026-12-28). One walk through the queue says so (`resolveQueueBlocks`, asked through `loopState.queueBlocks()`): a move that fits changes the place, an entry that does not fit changes nothing. The queue goes on forward only.
- **A recording needs its entrance.** It is looked for from the door the player really came in by (`_noteDoor`). With none from there the queue waits for the player, and says so; while the queue is planned the block says it already, by the planned door (`noRecordingFromHere`).
- **Back in the room that was left by a wrong exit**: while the queue waits off its way, the entry it stood at fits again, since it was never passed (`_stoodAt`).
- **Off the queue** (`_offQueue = { region, after }`): the queue is parked, `livePlayRegion()` answers the player's region where the game can be played by hand, nothing is recorded or ticked off, and every region entered is looked at again. Start, Resume and Step do nothing; Restart or an empty pool begins a new loop at the first entry.
- **In a region the timer runs** only a named exit counts, never the queue's own moves (`fromLoop`), a new loop's (`fromReset`), a `resync`, or a click that plans.
- **The route.** After an entry comes the next one, further down, of the room the player is in then (`nextOnWay`). What stands behind a detour is a visit of its own, with a block and a mode of its own. A route that ends before later entries that do not fit leaves the player off the queue: no *queue complete*, so no Auto-restart. Entries that do not fit and lie before the last one that does change nothing.
- **Edits.** ✕ on a move takes out that move alone (`gameState.removeMoveAt`). The first entry of the visit it led to keeps the way in (`enteredVia`, `sourceInstance`). What is added goes on from where the route ends (`queueStartRule.end`). The cursor and the marks stay with their entries (`_followQueueEdit`), and an edit made while a room is played counts when that room ends. While the queue waits off its way, an edit that makes an entry fit where the player is lets it go on there. A path entry is never changed in place, because the region view freezes the path it is shown; `patchedEntry` replaces it.
- **Told** by `loopState:queueLeftPlan { actualRegion, expectedRegion, reason, goesOnIn }`; `goesOnIn` is null when nothing fits. `unfitEntries()` gives the marks (`skipped`, `doesn't fit`). They are worked out, never saved, and the forecasts leave these entries out (`loopStats/fittingAnalysis.js`); both panels show them grey, and so do the Regions panel, the Region Graph and the Region Map (⚖ the maintainer 2026-12-29, 3a7db6e3). These three read `gameState.getDrawnPath()`: `path` is the way (what was done and what still fits), `grey` the entries that do not fit, `rows` one row per room for the Regions panel, in the order of the Loops blocks (`loops/drawnWay.js`). `loopState:wayDrawnChanged` tells when it changes without an edit.

The Playback Bot keeps its own answer to a panel's click into a planned region the queue did not want: it begins a new loop (⚖ the maintainer 2026-12-22, f53204c9).

## Resets

A loop-reset teleport is not a wrong exit and must never be treated as one (`fromReset`).

### A new loop

⚖ the maintainer 2026-12-21 (0abe1df1, 6dbfdb3c): at every new loop, however it starts, every game starts its own run again. `loops/newLoop.js` holds the one order, and both ways in run it.

1. **Reset.** `gameState.triggerLoopReset()` fills the mana and publishes `gameState:loopReset`, once. Every game resets on it, and a walk under way in a maze ends (the queue's own, a replay, Explore, the bar's, the Playback Bot's). Nobody answers the queue for it: an answer would reach the new loop's queue.
2. **Move.** `user:regionMove` to the loop start with `fromReset`, also when the player already stands there, because that loads its room anew. While Loops sends it to a player who is already there, `loops.isFocusLocked()` is true, so no game's panel comes to the front.
3. **Announce.** `loopState:loopReset {mana, moved}` goes out, once (not with Loop mode off, where a maze can still run out of mana), and what was parked goes on. `moved` says that the move was sent; the Seedling glue then sends none of its own.

| Way in | Runs it through |
|---|---|
| Restart, the Reset at the queue's end, Clear Queue, "Rebuild", Hard Reset, Resume or Step on a finished queue, Auto-restart at the queue's end, Loops' own mana-out | `loopState._resetLoop()` |
| An edit that removes the way here (below) | `loopState._newLoopAfterRemoval()`, then `_resetLoop()` |
| A game's own mana-out or native reset | `resourceChannels.fireLoopResetTeleport()`, then `loops.announceForeignNewLoop` for step 3 |

`resetForNewRules()` is not a new loop: it publishes `loopState:loopReset` with `paused: true` and no `gameState:loopReset`. A listener that must start over in both cases takes `gameState:loopReset`, and `loopState:loopReset` only when `paused` is true.

**A map click while the player plays by hand** (⚖ the maintainer 2026-12-27, 5f658445). In Loop mode a map's route click only writes the queue. While a room waits for the player (`isPlayedByHand`: Manual, Record, a Bot or Playback block that fell back to the player, or any room off the plan; not paused), `loopState.editFromMap` writes all of the click and then starts one new loop, which runs from the first entry; a recording in progress is discarded. A click that writes nothing starts none. With the Playback Bot running, the bot plans its next loop then; without a new loop the queue goes the added way and pays for it: the start room entered again is the bot's own start block (its key is that of the loop's first room, because the start is not counted as a visit), a room the bot did not plan ends its loop as soon as the player enters it, and only another room of its plan, entered again, waits for the player.

**The way here is removed** (⚖ the maintainer 2026-12-27, 78d66532). Any edit of the queue, from any panel, that takes out a move already made in this loop starts a new loop at once. `_followQueueEdit` hears every edit and asks `_wayHereRemoved`: ✕ on a done move, "Trim Path" at an earlier room, a map click whose way begins at the start, and "Use" of a saved queue that leaves a room already left by another exit (`setBlockExit`: the move is changed, not taken out).

- The queue then does what it did: one that ran or waited for the player runs from its first entry; a paused one stays paused; an ended one waits at the start. A Step ends with it, and a recording under way is thrown away.
- No new loop: a done check, a later entry, a move that isn't finished, a move marked done although the player left by another exit (`_movesNotTaken`), Loop mode off, another world (`gameState.reset()` publishes its `gameState:pathUpdated` with `newWorld: true`), Load Game, and the queue's own rebuild.
- In Loop mode `gameState.trimPath` cuts the queue and does not move the player. Cut at a room not reached yet, the player stays. The calculator's Clear is the exception: the calculator is back at its start, so `handleTrimPath` puts the player there.
- **The question first** (⚖ the maintainer 2026-12-27, fc4584eb). A click of the player that would start such a new loop asks before anything changes: ✕ and "Use" in the Loops panel, "Trim Path" in the Regions panel, "Clear", its keys, a listed path and the Region Graph's node C for the calculator. `loopState.askNewLoop(indexes, options, then)`, also a public function of `loops`, asks only when `removesWayHere(indexes)` is true, else it calls `then` at once. The window is the app's own (`loops/askNewLoop.js`, `commonUI/questionWindow.js`; tests replace `dialogs.open`), so the game goes on behind it: `then` gets the entries' indexes as they are at the yes. It closes and nothing is done when the loop changes or one of the entries is gone. While a recording is under way it says that the recording is not saved. `gameState.trimmedBy` and `loopState.movesChangedBy` name the entries. A program does not ask, and neither do Restart, Clear Queue and "Rebuild the Loops queue up to it".
- The Playback Bot plans again, as after Restart.
- A Step on a paused queue whose entry at the cursor was taken out goes on where Resume would (`_standsAtGoneEntry`).

A free pass (a queue that cost nothing) still parks instead of restarting, so Auto-restart starts no new loop there. Starting a queue from its first action is no new loop either: it moves a player who is elsewhere to the start and resets nothing.

### Releasing a park on a reset

`_resetQueueState()` puts the queue back at its first action: progress, parks (`_manualActionEntered`, `_manualRegionName`), the delegated action, an in-flight Record capture (discarded), `_boundReplayCheckedIndex` and `_offQueue`. Clearing `_boundReplayCheckedIndex` matters: left stale, the retry would fall through to the generic executor and cross an exit it never replayed.

In Loops' own new loop the caller decides whether the queue runs. In a game's, the queue goes on by itself after step 3:

| | Bot park | Manual / Record / Playback park |
|---|---|---|
| Set by | `_botExecutedAction` / `_delegatedAction` | `_manualActionEntered` (+ `_manualRegionName`) |
| Frame loop while parked | Dormant: `_animationFrameId` null, `isProcessing` still true | Stopped: the park calls `stopProcessing()`, so `isProcessing` is false |
| Goes on by | `_resumeFrameLoopIfProcessing()` | `resumeProcessing()` |

This does not wait for a region change, because `gameState.setCurrentRegion` publishes `regionChanged` only on an actual change: a block on the start region would never see one. A `loopState:loopReset` listener that calls `stopProcessing()` keeps the queue stopped (the Playback Bot's loop runner). The queue re-drives from index 0 and re-parks wherever the move left the player.

### `autoRestartQueue` governs the resets loops owns

`loopState.autoRestartQueue` is the "Auto-restart when queue complete" checkbox (default off). It decides whether the queue continues after a depletion reset, but only for resets loops owns. Where the queue stops, `loops:manaRanOut` goes out after the new loop is announced, and the Loops panel says so; not for a queue the player had paused before. A maze Bot block pays its own steps: its walk ends (`completed: false`, `manaOut: true`), which stops the queue, and with the flag on the queue goes on after the new loop is announced (`_resetQueueForForeignLoop`; not when paused, as a Step leaves it, nor when a listener of the new loop stops the queue). When a `requiresLoopMode` substrate resets its own game, the reset has already happened; refusing to resume would only leave the queue out of step with a game that has moved on.

| Reset | Reached from | Owner | Flag |
|-------|--------------|-------|------|
| Frame OOM: `_maybeResetForOOM` in `_processFrame` | Loops running generic timer actions | loops | Honoured: continue if on, pause if off |
| Drain-tick OOM: `_maybeResetForOOM` from `_timeDrainTick` | A Bot park on a summary substrate | loops | Honoured |
| Mana wake: `_handleManualWake_mana` → `_resetLoop()` | A Manual/Record live-play park | loops | Resumes if on (not in step mode); if off the queue stays stopped |
| A maze Bot block's last mana: `_stoppedByManaOut`, then `announceForeignNewLoop` | A delegated walk that paid its own steps | loops | Goes on if on (not in step mode); if off the queue stays stopped |
| A game's own new loop: `fireLoopResetTeleport` → `announceForeignNewLoop` | Any park | the substrate | Ignored: always releases and resumes |

**Warning:** automated multi-run walks must set `autoRestartQueue` on. With the flag off, a mana-wake reset leaves the queue stopped with no park, `isPaused` false and `_queueCompleted` false, and only a player pressing Start recovers it. Every wake handler bails on the missing park, and on a gated substrate the closed step gate stops the game from ending a run, so the substrate reset that would resume the queue never fires. See [gotchas.md](./gotchas.md).

## Queue annotations — what a recorded visit cost

Loops is the only economy observer, so it records what each visit cost and yielded, as the entry's `annotations`:

```js
{ mana: { net: 5, min: -10 }, items: { 'jta/Food': { net: -2, min: -6 } }, xp: { net: 137.4 } }
```

- **Values are changes from the visit's start**, so they stay meaningful when the block is replayed from a different inventory. `min` is the lowest point on the way, 0 or less: what the visit needs to begin with.
- **Item keys are namespaced** as `${owningSubstrate}/${itemType}`, so a grant into a substrate and that substrate's own use of the item share a key.
- XP appears only in the tooltip.

**A substrate with recordings of its own actions (maze, JtA, omsi) is counted in order**, by one `VisitMeter` (`loops/visitMeter.js`) that runs in every mode:

- **What it hears.** The mana is the loop's own part of the pool (`gameState.getLoopMana()`, from `gameState:manaChanged`), so mana that an item brings along is no gain. The items come from `crossSubstrate:itemGranted` and from `substrate:itemsChanged` `{substrateId, changes?: {name: {net, lowest}}, wiped?, kept?}`, which a game's bridge sends for what the game did to its own bag. A grant is not in it, since Loops has counted that already; one that is offered to a game's page again (`again`) is not counted again. `wiped`: the bag was emptied first, so what was carried in does not count for this visit. `kept`, `{name: count}`: what the bag will hold when the next loop begins; no change of the visit. A message that sums up several changes carries `lowest`, how far down it went meanwhile (`substrate:resourceDelta` has it too, for the mana). What the pool pays only after the move is counted by `substrate:visitMana` before it; its payment is `uncounted`.
- **When a visit begins.** At the room change, once the old room is paid; at a new loop; where the substrate starts the visit over; and where a recording begins to play. A step between two parts of one level begins none.
- **A playback that reaches its end replaces the numbers** of its entry (`updateNumbers`), whole or not at all (⚖ the maintainer 2026-12-26, eb0b63e9). The entry keeps its id, name and place in the list. Reaching the end means leaving by the recording's own exit, or for a recording without an exit making its last step. Nothing is updated when the playback was stopped, left by another exit or a panel, moved out while Pause held it, cut by a new loop, started over, or when a step could not be made for lack of something (`onStepMissed` of `replayActions`).
- **Entries from before this** have no `mana`. They keep their numbers until they are played to the end.
- **A visit to a room already played in the same loop costs less** (what is paid once is paid), so its `min` can be too low for a first visit.

**The other substrates** (coarse and summary) have no order to count by. A parked Record block runs a `BlockAnnotationTracker`: grants are its gains, and the minimum takes every spend before any gain, `min = min(0, total consumed)`. It can overstate but never understate, and the badges' tooltip says so whenever `annotations.mana` is absent.

`formatAnnotations` (kept apart from the DOM for testing) shows net changes when nonzero and a minimum only when it went below zero, as "needs ≥X at start". A substrate names its items and lists those that may go below zero (no "needs") in its registry entry: `savedQueue.itemNames`, `savedQueue.canOwe`. A discarded recording takes its annotations with it.

The maze also keeps `manaAtEntry` / `manaAtExit` / `manaMin` in its recordings. Its own choice of a way and its costs read those; the Loops panel shows them only for an entry without `annotations.mana`.

## The start gate

A substrate may refuse a queue entry before it starts: `loopSupport.actionGate(action) → {ok, reason, code}`, asked by the generic executor when an entry's progress is 0. A refusal stops the queue at that entry (`stopProcessing`), records `loopState.lastActionRefusal` (`{index, actionName, region, label, reason, code, substrate}`; the loops public function `getLastActionRefusal`) and publishes `loops:actionRefused`, which the Loops panel shows in its state banner. The entry is never skipped: a skipped requirement would silently change the plan. A loop reset or a rules load clears the record. Mana is never part of a gate. ActionNodes is the one substrate that declares a gate ([action-nodes.md](./action-nodes.md#the-runtime)).

## The loop-mode interaction rules

- **Capture happens only in Record**, inserted at the block's position. Manual play has real effects but captures nothing. While loop mode is on, `gameState` does not append performed moves to the path, except for planning sources (`loopModeExemptions.js`).
- **Live play drains mana, in Manual and Record alike**, at the XP-adjusted `loop_costs` value, so recording a block costs what replaying it costs. Actions always perform immediately. Depletion fires the standard loop reset, which discards any capture in progress.
- **The strict action gate.** While loop mode is on, substrate actions are allowed only when the queue is parked for live play on the player's current region. Blocked actions get `loops:clickIgnored` feedback.

### The action gate

`loopState.evaluateActionGate({ kind, regionName, eventName, data })` is the single decision point. It returns `{ allowed, reason }`. It allows, in order:

| Reason | Condition |
|--------|-----------|
| `loopModeOff` | Loop mode is off |
| `fromLoop` | `data.fromLoop === true` (queue execution) |
| `fromReset` | `data.fromReset === true` (reset teleports) |
| `systemEvent` | The event name starts with `system:` |
| `planningSource` | Not in a room the player may not leave yet (below); `data.source` starts with `regionGraph`, `procgenPlayer` or `menuPanel` (`isLoopModePlanningSource`) |
| `queueExecution` | A solver is driving (`_delegatedAction` or `_botExecutedAction`) |
| `syntheticMove` | A move with no `exitName` — a reposition by a test harness or debug tool; every real substrate move carries its exit |
| `noRegion` / `apNative` | No region, or a region with no substrate |
| `substrateNotGated` | The substrate does not declare both `loopSupport.record` and `loopSupport.playback` |
| `parkedLivePlay` | `livePlayRegion()` is this region |

Otherwise it blocks with `queueCompleted`, `emptyQueue`, `paused`, `wrongRegion`, `playingRoom` (the queue runs this room's entry or replays its recording) or `notStarted`.

Before the planning sources it asks the room the player is in: when its registry entry's `wayOutNeeds(region, resetCount)` returns the end of a line, a panel's move (`isPanelMove`) out of it is blocked with `wayOutNeeds`, and the Loops panel says *You can't leave … yet: …*. Only the move is blocked; what the click adds to the queue is added. JtA is the only one that has it.

Where the gate is consulted:

- `user:locationCheck`, `user:exitClicked` and `loop:exploreCompleted` are gated in the loops dispatcher receivers (`loopEvents.js`). Loops sits below discovery and gameState in the dispatcher chain, so blocking there blocks the whole effect.
- `user:regionMove` is gated in procgenPlayer's receiver through the loops public function `gateSubstrateAction`. procgenPlayer receives the move first, so only a check there stops the region switch.
- A click whose event carries `loopQueue` (`append` or `rebuild`, from the clicked panel's "In Loop mode" row, `loops/loopClickActions.js`) goes into the queue, also while the block is parked for live play. Every other click follows the gate: allowed or blocked with feedback. A `loopQueue` click is planning, so a bot or solver at work does not change it. Where the Regions panel draws the queue ("Show All" off) its click also carries `loopBlock: { region, instance }`, and `append` then acts at that block through `loopState.editBlock`, as a click in the Loops panel does.

**Which substrates are gated:** those that declare both `record` and `playback` — maze, text adventure, jta, omsi, bounce, noiz2sa and cloudberry. The flash-family entries (`flash`, `flash_seedling`, `flash_seedling_gen`) use the flash factory's manual-only `loopSupport`: the game's own acts are not gated.

**A click in a panel** (⚖ the maintainer 2026-12-27, 5f658445, 979c1b56, 688475b1) never acts by itself in Loop mode, also not in a room played by hand: the "On click" strip sends nothing for "Go through it now" or "Check it now" and says so (`regionView/clickActions.js`, LOOP MODE). "Add it to the Loops queue" works everywhere. The one exception is an exit whose game says that the move is free (`loopSupport.whyNotWalk`, asked by `loopState.exitIsFree`): Action Nodes, inside one region. ⛔ A game's own event (its door, its check, its restart) does not pass the strip; the gate above judges it. A substrate whose checks are earned by an action declares `loopSupport.queueCheck`; "Add it to the Loops queue" then queues that action. With "Rebuild the Loops queue up to it" or a map's "Restart the path from the start" the game answers first, planned as at the start of a loop, and the queue is cleared only when the action is written (`loopState.queueCheckAsAction`): a click that queues nothing changes nothing.

## `requiresLoopMode` — loop-game substrates

Some substrates are loop games themselves: their native economy restarts from the beginning when a resource runs out, which is exactly the loop-mode reset teleport. They declare `loopSupport.requiresLoopMode` and are not supported outside loop mode; their coupling to the shared pool (energy or mana sync, reset propagation, the reset teleport) is part of the contract. jta and omsi declare it.

`eventCoordinator._handleSetLoopMode` enforces it: a user-initiated loop-mode disable is refused while a loaded world contains such a substrate (found by walking `procgenPlayer.getWarehouse()`). The preset auto-disable carries `auto: true` and is exempt; it only fires for presets without `loop_costs`, which never contain such a substrate. jta can still be played standalone through the separate `?mode=jta` page.

## Gotchas

- **Stash before the regionMove.** A fine-grained recorder must finish its stash before publishing the `user:regionMove`. Both cross the iframe boundary as ordered messages and loops pulls the stash when the move lands; if the move arrives first nothing is saved.
- **`loopState:queueUpdated` must carry `{ queue }`.** `eventCoordinator` passes it to `loopUI._updateRegionsInQueue`, which iterates it; an empty payload throws.
- **While the queue runs, the Loops panel's redraw waits for the player's hand.** A redraw builds every block anew, so it waits while something in the list is pressed (at most 5 s) or a menu there is open (`redrawHold.js`), then draws once. A change of the plan's entries is drawn at once: a drawn button names its entry by its place.
- **A blocked action can leave the substrate's own UI slightly ahead** (the text adventure prints its message first; maze tile moves emit no host events). The host state is authoritative.
- **A fine-grained replay needs its executor module enabled.** jta replays through `jtaQueueEngine`; if that module is not loaded, `getEngine()` returns null and nothing is replayed; in a zone already finished in the loop the exit is still crossed, which looks like success from the queue. Enable such a module in every module config the substrate runs in, and test the replay's effects.
- **The mana wake owns depletion only for live-play parks.** Charging publishes `gameState:manaEmpty` synchronously when the pool is empty (after `gameState:manaChanged`, and never in the middle of a `gameState:regionChanged`), and for a park with `_manualActionEntered` set `_handleManualWake_mana` runs a whole new loop before the charging call returns: the player is at the start and the room is new. Code that spends compares `gameState.loopResetCount` before and after, and drops the rest of the step when it changed. Substrate-side "depleted" checks then read the refilled pool and must not fire a second reset. Solver parks are the exception; see [Bot economy](#bot-economy).

## Related documentation

- [Substrate Registry Reference](./substrate-registry.md) — the `loopSupport` fields and the `takeLastRecording` hook
- [Playback and Debugging Tools](./playback-and-debugging.md) — the PlaybackController contract the replay path uses
- [Maze Substrate](./maze.md) — fine-grained recording, delegation, and recording preconditions
- [JtA Substrate](./jta.md) — fine-grained recording in the shared vocabulary; `requiresLoopMode`
- [Omsi Substrate](./omsi.md) — plan-snapshot recordings, the step gate, multi-run replays
- [Text Adventure Substrate](./text-adventure.md) — the coarse substrate
- [Bounce Substrate](./bounce.md) / [Cloudberry Substrate](./cloudberry.md) / [Noiz2sa Substrate](./noiz2sa.md) — the summary substrates
