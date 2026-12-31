# Loops Mode

**[Live demo](https://peerinfinity.github.io/Archipelago-CC/?mode=loops)**

Loops is an incremental/idle game mode layered on top of the Archipelago tracker. Instead of checking locations directly, you queue actions and watch them execute automatically, spending mana on each action. When mana runs out, the loop resets and you start again — but with XP earned from previous loops reducing future costs.

Inspired by idle games like [Idle Loops](https://stopsign.github.io/idleLoops/), [Stuck in Time](https://store.steampowered.com/app/1681110/Stuck_In_Time/), and [Increlution](https://store.steampowered.com/app/1593350/Increlution/).

## How It Works

### Core Loop

1. You start each loop in the world's start region (usually Menu) with full mana — the [Menu panel](../modules/menuPanel.md) shows the menu, and its Restart is how you return there outside loop mode
2. Queue actions: move to regions, explore undiscovered areas, check locations
3. Actions execute automatically, each consuming mana based on its cost
4. When mana runs out, a new loop starts: mana refills, you are back at the start, the queue restarts, and every game in the world starts its own run again
5. Checked locations and earned XP persist across loops

### Action Types

| Action | Description | Base Cost |
|--------|-------------|-----------|
| **Move to Region** | Navigate to an adjacent region | Region's move cost (from cost data, or `DEFAULT_REGION_COST` = 50) |
| **Move OUT OF THE MENU** | The Menu hop — leaving a start region called `Menu` | `START_REGION_MOVE_COST` = **0**, free BY RULE |
| **Explore Region** | Discover locations and exits in a region | `DEFAULT_EXPLORE_MULTIPLIER` (2) × the region's move cost |
| **Check Location** | Check a location for items | Per-location cost (from cost data, or `DEFAULT_LOCATION_COST` = 10) |

⚖ **The menu row is a RULE, not a price** (user ruling 2026-09-06,
model (A): *"advancing from the Menu costs no mana"*). It wins over both of the
other paths: over what a loaded `loop_costs` block says for the menu, and
over the no-data fallback below. That is what retires the 50 the twelve
hand-written EMPTY blocks were billing for the first move out of Menu — with no
preset change, because the presets were never the thing that was wrong.

⚖ **Only a start called `Menu` is free to leave** (the maintainer, 2026-12-30). A world that begins in a place of its
own (The Witness's `Entry`) pays there as anywhere: the block's price, or the default. *Generate Costs* prices such a
start before the first way that leaves it, as it prices every region of a way. The one test is `isMenuRegion`
(`shared/procgen/menuRegion.js`); the four readers ask it through `loopState.leavesFree`.

The rule has THREE writers and FOUR readers, and every one of them names
`START_REGION_MOVE_COST`, so the panel cannot show a price the queue does not
charge:

| | site | what it is |
|---|---|---|
| writes | `loopCostPlanner.js` `SimulatedState` | the simulation's own budget |
| writes | `loopCostGenerator.js` `writeCostsByClass` | the `moveCost` stamped into the emitted block |
| writes | `loopUI._handleAcceptDefaults` | the menu's 0 in the default block |
| reads | `loopState._calculateActionCost` | the one that CHARGES |
| reads | `shared/queueAnalysis.getBaseCost` | the Loops and Loop Stats panels' queue analysis |
| reads | `loopUI._estimateActionCost` | the current-action display and the per-entry cost badge |
| reads | `loopBlockBuilder._exitMoveCost` | the region block's per-exit cost label |

⛔ It is a `regionMove` rule ONLY. An **explore** in a start region is priced as
ever (the block builder hides Explore for start regions, so the corpus has no
such action), and so is a **location check**. It does not reach the SUMMARY branch either: a summary substrate is
priced by time and states its own costs explicitly.

⚖ **Every number in this table is an EXPORTED CONSTANT, not a literal** (user
ruling 2026-09-06: *"I want the code to use exported constants, not hardcoded
numbers"*). They are declared once, in
`frontend/modules/shared/procgen/loopCostGenerator.js`, and re-exported through
`loops/costDataManager.js` for the runtime's readers. Before that ruling the
store's location fallback was **100** and the generator's was 10; the two are
now one value, and **10 is the one that survived**.

Actions are animated in real time. Each action's duration is proportional to its mana cost — expensive actions take longer. The formula is: `time = (cost * 5) / gameSpeed` seconds.

### Mana

Mana is the core resource that limits what you can accomplish in a single loop.

- **Base mana**: 100
- **Mana per item**: Each inventory item adds 10 to your max mana
- **Max mana formula**: `100 + (itemCount * 10)`, plus any bonus a substrate in the world adds
- Mana is consumed continuously as actions execute (not all at once)
- When mana hits 0, a new loop starts
- On reset, mana refills to its current maximum

As you check locations and receive items, your max mana grows, letting you do more per loop.

### XP and Leveling

Each region tracks its own XP. Every mana point spent on an action in a region grants 1 XP to that region. A maze level split into several regions counts as one: one cost, one XP pool, one block in the queue, and a queued move between its parts costs 0; where the maze charges mana per tile, the step itself costs what any step in the level does (see [Level blocks](../developer/procgen/loop-recording.md#level-blocks)).

**XP thresholds:**

| Level | XP to Next Level | Total XP | Cost Reduction |
|-------|------------------|----------|----------------|
| 0 → 1 | 100 | 100 | 5% |
| 1 → 2 | 120 | 220 | 10% |
| 2 → 3 | 140 | 360 | 15% |
| 3 → 4 | 160 | 520 | 20% |
| N → N+1 | 100 + N×20 | 10N² + 90N | N×5% |

**Cost reduction formula**: `finalCost = baseCost / (1 + level * 0.05)`

At level 10, actions cost half their base price. At level 20, they cost a third. This means early loops are about exploration and discovery, while later loops become efficient as XP accumulates.

### Progression Strategy

- **Queue optimization**: Design efficient action sequences that check the most locations per loop
- **Mana management**: Balance exploration (expensive) with exploitation (cheaper with XP)
- **Region ordering**: Visit cheaper regions first to save mana for expensive areas deeper in the path
- **Explore vs. check**: Exploring costs 2x move cost but unlocks locations. Once discovered, check individual locations for their specific costs.

## How to Play

### Starting Loops Mode

Load the mode via URL parameter:
```
?mode=loops
```

Or select "Loops" from the mode selector in the frontend.

**Important**: The parameter must be `loops` (plural). `?mode=loop` does not work.

### Building a Queue

In the Loops panel itself, a click on an exit in a block changes where that block leaves to. A click on a location, or **Explore Region**, adds to that block, before its way out. If the queue has already been through the block, the app asks first, because a new loop starts then (`loopState.editBlock`). The [Region Graph](../user/modules/regionGraph.md) always appends in loop mode. A map's route click, and an exit button of the [Menu panel](../modules/menuPanel.md), write the queue and move nobody (`regionView/regionActions.js`); while the player plays by hand it starts a new loop (`loopState.editFromMap`).

A click on a location or an exit in the Locations, Exits and Regions panels, and on a location in the two maps, follows the clicked panel's own "On click" strip (`moduleSettings.<panel>.clickActions`). While loop mode is on, the strip has the row **In Loop mode** (`loops.queueLocation` / `loops.queueExit`): **Same as above** (the default) — the click does what it does outside loop mode, under the strict rule; **Add it to the Loops queue** (`append`) — it adds the one action to the end of the queue, if the queue ends in that region; **Rebuild the Loops queue up to it** (`rebuild`) — it replaces the queue with a path to the target:

- **Click a location** → Pathfinding calculates the route from Menu to the location's region, queues all the intermediate region moves, then queues the location check (or an explore action if the location is undiscovered)
- **Click an exit** → Queues region moves along the path to the exit's source region, then moves through the exit (or queues an explore if the exit is undiscovered)

With *Rebuild*, each click replaces the current queue with a fresh path to the clicked target. While the queue is parked for live play in a region, such a click goes into the queue too; nothing in a panel acts at once in loop mode. A game's own checks, the Spoiler Checklist and the proof panels never go into the queue.

**Routes start at the start region** — `findDiscoveredPath` sources every route from
`startRegions[0]`, usually the menu, which the [Menu panel](../modules/menuPanel.md) owns.
Pressing one of its exit buttons adds the way there to the end of the queue, as a
map's route click does; the player goes when the queue runs. With the panel's *Skip the menu* setting on (the
default) that first hop is taken automatically at load, exactly as
`procgenPlayer` has always done for a procgen world.

### Controls

| Control | Function |
|---------|----------|
| **Start** | Take the player to the start region and process the action queue from its first action. When the queue stopped at a later entry (or Step took it there) and the player is in that entry's room, Start goes on with that entry instead: no new loop, no mana filled up, nothing already done played or paid again |
| **Pause** | Stop processing mid-queue (resume from same point). In a maze the player stops at the next step, whether the Bot walks or a recording plays; keys and Reset Player do nothing until Resume |
| **Step** | Run the next queued action, then pause. In a room played by a recording or by hand: until the room is left |
| **Resume** | Continue from where you paused, as Start does |
| **Restart** | Start a new loop (refill mana, back to the start region) and run the queue from the beginning |
| **Speed slider** | Adjust game speed (0.5x to 1000x, default 100x; the number box beside it takes 0.1x to 1000x) |
| **Instant mode** | Global: timer actions complete in one frame (disables speed slider). Same outcome as normal speed, only faster: an action the pool cannot pay for drains what is left into region XP, does not complete, and the loop resets. Distinct from the per-block **Instant** checkbox described under [Block Modes](#playing-a-substrate-region-block-modes) |
| **Auto-restart** | Keep the queue running: at its end a new loop starts and it runs again, and a loop reset does not stop it. Applies to resets **loops itself causes** — running the pool dry, also by the steps of a Bot block in a maze. **Step** still stops there. A reset the underlying game causes (Journey to Ascension, Idle Loops) always continues, because the game has already restarted and stopping would only strand the queue behind it |
| **Auto-resume** | Automatically resume processing when new actions are added after queue completion |
| **Auto-remove** | Remove completed location checks and fully-explored explore actions from the queue |
| **Clear queue** | Remove all queued actions and start a new loop (refill mana, back to the start region) |
| **Clear explores** | Remove only explore actions from the queue |

### Where the queue begins

In Loop mode an empty queue ends at the **loop start** (below), wherever the player stands: one rule, `gameState.getLastRegionInPath()`. Every
add that would begin the queue in another region is refused in one place (`gameState.refuseQueueStart`), and the Loops panel's banner names the
click (`loops:clickIgnored`). A map's "Extend the path from its end" writes the whole way from the start, Action Nodes plans from it, and Start
(or Step on a queue that hasn't run) takes the player there first; Resume moves nobody. Outside Loop mode none of this applies.

### What a new loop does

**Restart**, **Clear queue**, **Hard Reset**, running a finished queue again, **Auto-restart** at the queue's end and
running out of mana all start a new loop, and they all do the same: the mana is full, collected mana and consumable tiles
in a maze are there again, games with a run of their own (Journey to Ascension, Idle Loops) start it again, a walk under
way ends, and the start region is loaded anew, also when you already stand there. Then `loopState:loopReset` goes out.
The order is in [Loop Recording: A new loop](../developer/procgen/loop-recording.md#a-new-loop).

### Where a reset puts you

Every new loop teleports the player to the **loop start** — where
the LOAD put the player — by ONE rule (`LoopState._resolveLoopStartRegion`, public
as `loops.getLoopStartRegion`; the mana-out leg asks it rather than keeping a
copy):

- a plain world: the declared start (`startRegions[0]`);
- a procgen world whose declared start is **skipped** — the *Skip the menu*
  setting is on AND the start is called `Menu` AND has exactly one exit (`menuPanelEngine.skipsStart`,
  the rule the load's hop reads) — procgenPlayer's resolved start, the first
  placed region, because that is where the player began;
- otherwise (a start with several exits, e.g. an initialised `mm3`'s menu of 13
  stages, or skip off) the **declared start**, where the menu lists every exit —
  the same place the menu panel's Restart returns to.

Until APWORLD SUBSTRATE CHANGE S3 the resets preferred the resolved start
outright, so a multi-exit world's reset landed on its first placed stage.

### Processing States

The queue cycles through these states:

| State | Meaning | Button |
|-------|---------|--------|
| **idle** | Queue not started or empty | Start |
| **running** | Actively processing actions | Pause |
| **pausing** | Paused, and the player in the maze has not ended their step yet | Pausing… (grey) |
| **paused** | User paused mid-queue | Resume |
| **completed** | Queue ran to the end | Restart |
| **waiting** | Queue completed, auto-resume on, waiting for new actions | — |

### Repeat Explore

Explore actions can be set to repeat. When a repeating explore action completes, a new explore action is automatically added to the same block, before its way out. This is useful for grinding XP in a region without manually re-queuing: where an Explore costs mana, it goes on until the mana is out, also when everything there is found.

It ends when an Explore has nothing left to do: one that cost no mana and found nothing is the last, and the tick goes off. That happens in a maze whose steps cost mana once everything in reach has been seen. The explores already done stay in the queue.

## Playing a Substrate Region: Block Modes

Everything above describes a queue of *tracker* actions — moves, explores, location checks — executed by a timer. When a region is backed by a **substrate** (an actual game: a maze, a text adventure, Journey to Ascension, Idle Loops, a runner or bounce level), the queue can hand that region over to you, to a recording, or to the game's own automation.

The unit of that choice is a **block**: one visit to one region, i.e. the run of queued entries between the move that brings you in and the move that takes you out. Visit the same region twice and you get two blocks, each with its own settings. A block of a substrate region carries a row of **Mode** radios in its expanded details:

| Mode | What happens when the queue reaches the block |
|------|-----------------------------------------------|
| **Manual** | The queue **parks** and hands you the controls. You play the region yourself; your actions cost mana as you perform them. Leaving through the exit the queue expected resumes the queue at the next block. Any other exit skips to the next entry that fits; if none does, you play on by hand. |
| **Record** | Manual, plus the visit is remembered. When you leave, by whichever exit, the block's contents are rewritten to what you actually did, and (by default) the block flips itself to Playback so the next loop replays it. |
| **Playback** | The saved recording is replayed for you. Depending on the game this is a faithful re-enactment of your inputs, or an instant application of the visit's net result. |
| **Bot** | The game's own automation plays the block. Available only for regions whose game can drive itself to a queued target. |

When a block's turn comes and its game's panel is not open, Loops opens it and the block goes on once it is there; the
game then comes in front of Loops as for a panel that was already open (not with **Auto-open games** off). A panel
you closed yourself stays closed: the line under the mana bar then says that the queue waits for it ("The queue waits for
the … panel, which is closed. Open it in Quick Launch, then press Restart (under Controls).", or, for a room you play by
hand, "Open the … panel in Quick Launch to play it."). A game that plays on without its tab (a maze) is not waited for. On the
phone a closed tab keeps its panel, so nothing is said there either: the games tried there (the maze, Bounce, Noiz2sa and
Journey to Ascension) play on with their tab closed. A Bot entry that ends without its goal says so in the same line
("The queue stopped: the Bot could not finish … Perhaps something there is still closed. Press Start to try again.");
the games' own reasons are written for developers, so the line does not give them. In a Seedling room the middle sentence
is another when the game is not running yet, or when the Bot found no way ("It found no way. You may need an item first. …").
When the mana runs out and the queue stops, the line says that instead: "The mana ran out, so a new loop started. Press
Start to go on." (or Resume, as the button is called then). While the Bot plays, the status line
names the entry without a mana cost or bar: the game spends its own.

**Record is the default**, which gives loop mode its intended rhythm: the first time you reach a region you play it by hand, and every loop after that replays it while you push on to the next one.

### What each mode costs

All four cost the same. A region visit is priced by what happens in it, not by who performed it — playing a block by hand, recording it, replaying the recording, and letting the Bot do it all charge the same mana and earn the same XP. There is no cheaper way to do the same content, and no penalty for automating it.

An action's price is fixed when it starts, at the region's level at that moment, at every speed. The XP the action earns as it runs can level the region up, but that makes the *next* action cheaper, not the rest of this one.

### Instant

**Instant** is a separate checkbox next to the radios, not a fifth mode. It applies to Playback and Bot blocks: instead of animating, the block resolves in a single frame.

Three things to know:

- **It is per-block.** You choose which visits you watch and which ones just happen.
- **It is a fast-forward, not a skip.** Instant changes how long you watch a block, not what the block does. The game underneath still runs — in Idle Loops, for instance, Instant runs exactly the same ticks in the same order and simply stops waiting between them, so the result is identical to having sat through it. And it is never the cheap route: a block costs the same mana and earns the same XP whether you watch it or not (see [What each mode costs](#what-each-mode-costs)).
- **It is offered wherever it can mechanically exist** — the idle games included. On **Playback** you get the box in the maze, the text adventure, Journey to Ascension and Idle Loops. On **Bot** you get it wherever the automation itself honours it, which today means Journey to Ascension and Idle Loops. Where the box is missing it is missing for a reason you would agree with: the runner and bounce levels leave it out because their playback is *already* instantaneous — there would be nothing to switch off — and a game with no fast-forward to offer gets no box rather than a dead one.

Idle games get the box too, and that is a deliberate choice rather than an oversight. Waiting really is part of how an idle game plays — the pacing is a cost you are meant to feel, which is why paced play stays the default and why **Record** starts every new block. But that argument is about the region you are *currently* playing. Once a region is solved and you are only re-walking it on the way to the frontier, the waiting has stopped being a decision and become a toll. Instant is how you stop paying it — one block at a time, on your own judgement.

### The normal way to play

The pattern the mode system is built around:

> **Every region Instant except the frontier — and live play at the frontier.**

Regions you have already solved are set to Playback + Instant, so a loop spends almost no real time replaying them. The one region you are actually working on stays Manual or Record, and that is where you spend the loop. As the frontier advances, yesterday's frontier becomes another instant replay.

That is also why loops are expected to be *short* in wall-clock time and *long* in queue: the queue grows with everything you have solved, but only the tail of it is played at human speed.

### Recordings

Recordings persist. They are stored per world, per region, and per *arrival* — which exit you came in through — so a region you enter two different ways keeps separate recordings for each. A split maze level has one recording for the whole visit.

- Every recording is kept until you delete it. The newest one from the same entrance is used, and "Change queue…" picks another. If it leaves by another exit than planned, the queue goes on at the next entry of the room it leads to. If no recording starts from the entrance you come in by, the queue waits for you to play the room. The same actions again only update the numbers. A room without a list of actions (Bounce, for example) still keeps only its last result.
- Recordings **survive deleting the block**. Rebuild a matching visit later and its recording comes back automatically.
- A per-block indicator (`● recorded` / `○ not recorded`) says whether one exists, and the **Playback** radio stays disabled until the block has something to play — so the mode you can pick is always a mode that will work.

### Why the game sometimes ignores your clicks

While loop mode is on, playing a substrate is only allowed **when the queue is parked on that region and is in Manual, Record, or a Bot block that fell back to live play**. Click into a game at any other time — the queue not started, paused, finished, empty, or parked somewhere else — and the action is refused with a `loops:clickIgnored` notice rather than silently taken.

This is deliberate. Loop mode's whole economy rests on every action being charged and, where relevant, captured; an action performed outside a parked block would be free, unrecorded, and out of order. The rule of thumb: **if you want to play, make the queue park you there.**

What is never blocked: the queue's own execution, the teleport that follows a loop reset, and the tracker's planning clicks (which author the queue rather than play the game).

### Loop games inside loop mode

Some substrates — Journey to Ascension and Idle Loops today — are *already* loop games: their own economy resets you to the start when a resource runs out. For those, a native reset **is** a loop-mode reset, and the two are wired together rather than kept apart. Consequences worth expecting:

- Loop mode **cannot be turned off** while such a world is loaded. It is not an optional layer there; it is the game's own structure.
- A recording, or a Bot walk, **routinely spans several loops**. One pool of mana is often not enough for one region visit, so the reset teleports you back and the queue re-drives from the start and returns. That is the intended behaviour, not a failure.
- **An Idle Loops room stays as you left it until the next loop**, and what you carry goes along from room to room. Each visit in the queue has its own action list. See [Idle Loops rooms](../user/modules/loops.md#idle-loops-rooms).

For the full mechanics, see the developer page [Loop Recording and Block Modes](../developer/procgen/loop-recording.md).

## Cost Data System

The mana cost for each region move and location check can be customized per game via cost data files.

### Where cost data lives

Cost data reaches the runtime store (`loops/costDataManager.js`) as a
**`loop_costs` block embedded in the world's `rules.json`** — per player
(`loop_costs: {"<p>": block}`, APWORLD SUBSTRATE CHANGE P1a): `tryLoadEmbedded(rulesPath,
playerId)` fetches the rules document and applies the LOADED slot's
`rulesDoc.loop_costs[playerId]` (the in-memory path, `files:jsonLoaded`, reads
`loop_costs[selectedPlayerId]` the same way). A slot's block being present is
also the loop-mode switch: `isLoaded()` non-null ⇒ loop mode on; a document with
no entry for the loaded slot runs with loop mode off.

Two other doors exist for hand-supplied data: `loadFromURL(url)` and
`loadFromFile(file)` (the panel's file picker).

⚠ There is **no** standalone `AP_{seed_id}_costs.json` sidecar next to a preset
any more — the loader for that path had no callers and was deleted 2026-09-06.
(The tracked `frontend/presets/jta*/…_costs.json` files belong to Journey to
Ascension's *own* cost system, read by `jtaGameDataPanelUI.js`, not by this one.)

Format of the block:
```json
{
  "version": "1.0",
  "generatedFrom": "AP_14089154938208861744_sphere_log.jsonl",
  "generatedAt": "2025-01-15T10:30:00Z",
  "regions": {
    "Menu": { "moveCost": 0 },
    "Light World": { "moveCost": 12 },
    "Kakariko": { "moveCost": 8 }
  },
  "locations": {
    "Kakariko - Bug Kid": 15,
    "Eastern Palace - Big Chest": 45
  },
  "defaultRegionCost": 50,
  "defaultLocationCost": 10
}
```

### Who generates it

**One engine**, `shared/procgen/loopCostPlanner.js`, driven from two places:

| Caller | Runs | Writes |
|---|---|---|
| `shared/procgen/loopCostGenerator.js` (pure, headless) | the **procgen pipeline**, at compile time (`procgenPipelineEngine.js`, when `enableLoopMode && embedSphereLog`) | the `loop_costs` block into the generated `rules.json` |
| `loopsCostDebugger/costPlanner.js` | the **runtime**: the Loops panel's Generate Costs button, and the auto-generate on entering loop mode | straight into the store |

Both build a *topology* — regions, locations, exits, adjacency and each region's
substrate — and hand it to the same model, so **they produce the same block for
the same world**. `scripts/procgen/check-loop-costs-one-model.mjs` asserts that
over six documents.

The model simulates a playthrough, one action queue per planned step. Start at
the start region with max mana; for each location in sphere order, path to it
through exits that are open with what is held by then ([Open ways](../developer/modules/loopsCostDebugger.md#open-ways)),
pricing each region on the way at what is left of the budget when the walk
reaches it, split across the regions still ahead; explore the region until the
budget runs out; then, in a fresh loop, price the location at what remains and
check it. Items received raise max mana for later loops. Finally, any region the
log never reached takes its highest costed neighbour's cost, and any unvisited
location its region's cost × the explore multiplier. The effect is what the
ruling asked for: costs scale with what the player can afford by the time they
get there.

**A region's substrate decides whether the block speaks for it at all** —
coarse regions (and maze) get full numbers, summary regions (bounce, Noiz2sa, Cloudberry) get
a time-drain rate and nothing else, and substrates with their own mana economy
(jta, omsi) get no entries. See
[one loop-cost engine, one store](../developer/procgen/gotchas.md#one-loop-cost-engine-one-store--and-the-debugger-is-its-inspector).

⚖ Two engines were retired getting here. A "live" generator
(`loops/costGenerator.js`) that played the sphere log through the running loop
engine had no callers and was deleted 2026-09-06. The pure generator's own
model — a flat max-mana/2 split across the path — was deleted with the
unification: over the same document it and the planner agreed only on the start
region and the first priced region.

### Fallback Costs

When no cost data is loaded, the exported defaults apply
(`loopState._calculateActionCost`'s no-data branch):

| Action | Default Cost | Constant |
|--------|-------------|---|
| Region move | 50 | `DEFAULT_REGION_COST` |
| Region move OUT OF A START REGION | 0 | `START_REGION_MOVE_COST` |
| Explore | 50 | `DEFAULT_REGION_COST` |
| Location check | 10 | `DEFAULT_LOCATION_COST` |

⚠ Explore is **not** `DEFAULT_EXPLORE_MULTIPLIER × DEFAULT_REGION_COST` on this
path. The no-data branch has always priced an explore at a plain region move
(this page claimed "100 (2×50)" until 2026-09-06 and the code never did that);
the multiplier applies only when a block IS loaded, where explore reads the
region's own `moveCost`. Named, not changed.

⛔ **THE DISPLAY COPY DISAGREED WITH THIS TABLE UNTIL 2026-09-07.**
`shared/queueAnalysis.js`'s `BASE_COSTS` — what the Loops and Loop Stats panels
render a queued action's cost from when no block is loaded — typed
`locationCheck: 100` while the runtime charged 10. Measured: the panel showed
100 for a check the queue then billed 10, a 10× disagreement that survived L2
because L2 moved the CHARGING copy and the display copy typed its own number.
Both tables now read the same exported constants (⚖ user 2026-09-07), and a
parity row asserts the display equals the charge for all three action types.

## Loop Stats Panel

The Loop Stats panel appears in the left column and displays a detailed cost analysis for every action in the queue. A room that plays a measured saved queue is one row with what the queue really cost (⚖ the maintainer 2026-12-27).

### Layout

- **Two-column table**: Previous loop data vs. current loop data
- **Expandable rows**: Click to expand an action's row for cost breakdown details
- **Tabs**: Mana Costs (active), Inventory (placeholder for future)

### Display Options

- **Show remaining mana** (default: on) — predicted mana after each action
- **Show mana cost** (default: off) — the mana cost of each action

When both are on, entries display as "cost / remaining".

### Cost Breakdown (Expanded View)

Each action row expands to show:

| Field | Description |
|-------|-------------|
| Base cost | Raw mana cost from cost data |
| Level discount | Reduction from region XP level |
| Final cost | Actual mana charged |
| Remaining | Predicted mana left after the action (red when below 0) |

### Color Coding

In the Loops panel, each queued action's remaining mana is color-coded:
- **Green** (`loop-mana-good`): > 50% mana remaining
- **Yellow** (`loop-mana-warn`): 10–50% mana remaining
- **Red** (`loop-mana-low`): < 10% mana remaining
- **Red** (`loop-mana-insufficient`): mana goes negative (action won't complete)

In Loop Stats, a row is drawn red when the mana runs out before or during it, has a blue edge while it runs, and is faded once completed.

### Previous vs. Current

When a loop resets, the analysis from its start is archived as the "previous" loop. Prev is shown only for the same action, in the same room, at the same place in the queue. This lets you compare how XP gains from the previous loop reduced costs in the current one.

## Cost Debugger

The Cost Debugger (`loopsCostDebugger` module) provides developer tools for inspecting, editing, and generating cost data. It includes a cost planner for designing balanced mana economies for new games.

## Settings

### Persisted Settings

Settings that survive across sessions (stored in localStorage):

| Setting | Default | Description |
|---------|---------|-------------|
| `defaultSpeed` | 100 | Game speed multiplier |
| `autoRestart` | false | Auto-restart loop on mana depletion |
| `loopModeEnabled` | false | Enter loop mode at start-up |
| `autoResumeOnNewAction` | false | Resume a finished queue when an action is added |
| `autoRemoveCompleted` | false | Drop completed actions from the queue |
| `instantMode` | false | Complete actions in one frame |
| `autoOpenGames` | true | Entering a room brings its game to the front; the button *Auto-open* under the Mana line is the same setting |
| `defaultBlockMode` | `record` | The mode a new block starts in |
| `autoSwitchToPlaybackAfterRecord` | true | Switch a block to Playback after recording it |
| `askBeforeDeletingQueue` | true | Ask before deleting a saved queue |

### Settings File

Loop mode can be pre-enabled via `frontend/settings/settings-loops.json`:
```json
{
  "moduleSettings": {
    "loops": {
      "loopModeEnabled": true
    }
  }
}
```

### Test Mode Flags

For testing and cost generation, two special flags bypass normal behavior:

| Flag | Effect |
|------|--------|
| `instantMode` | Actions complete in one animation frame |
| `noManaDepletionReset` | Mana can go negative without triggering a loop reset |

## Integration with Other Systems

### Discovery System

Loops mode integrates tightly with the discovery system:
- Only discovered regions and exits can be used for pathfinding
- Exploring a region triggers discovery events, revealing locations and exits
- A level split into several regions is known as one: any discovered part makes its other parts and the exits between them known (`discovery/knownByLevel.js`; worked out, never saved)
- The explore action publishes `loop:exploreCompleted` through the dispatcher chain
- **Loop mode turns Discovery mode on** for as long as it is on: eight `moduleSettings.discovery.*` settings are forced as session-only overrides (never saved), and leaving loop mode clears them. The discovery module owns the values and the one serialised writer (`frontend/modules/discovery/worldDiscoveryMode.js`); the loops event coordinator calls its `syncDiscoveryOverrides` public function on every loop-mode change.
- **A world can choose its own Discovery mode** through its per-player `discovery_mode` block (the Procgen Pipeline's *Discovery mode* select, `--discovery-mode` on the drivers). Without the block, loop mode alone decides, as above. With `enabled: false`, Discovery mode is off even in loop mode and every region, location and exit counts as discovered, so pathfinding reaches all of them. With `enabled: true`, loop mode behaves as without the block, and outside loop mode the world is walk-to-reveal. The [Discovery panel guide](../user/modules/discoveryPanel.md) has the table.

### GameState Path

The action queue is built on top of GameState's path system:
- Region moves, location checks, and explore actions are stored as GameState path entries
- The `ActionQueueManager` maps path entries to loop action objects with progress/completion tracking
- Queue modifications (add, remove, clear) delegate to GameState's API
- Removing a move keeps what comes after it. Entries that no longer fit stay in the queue, grey, and are skipped (see [loop recording](../developer/procgen/loop-recording.md#a-region-left-by-another-exit))

### Region Graph

Loops mode is designed to integrate with the region graph visualization (planned features include displaying nodes as pie charts showing mana costs as fractions of total mana).

## Architecture

### Module Structure

The loops system is split across three frontend modules:

**`frontend/modules/loops/`** — Core loop mechanics:

| File | Purpose |
|------|---------|
| `loopState.js` | Core game state: mana, XP, action processing, loop reset |
| `loopUI.js` | Main UI controller, panel rendering, event coordination |
| `loopRenderer.js` | Rendering orchestration, separating render logic from state |
| `loopBlockBuilder.js` | Region block DOM construction, mana cost coloring |
| `actionQueueManager.js` | Maps GameState path to action objects, tracks progress |
| `costDataManager.js` | Loads and caches per-region/per-location cost data |
| `eventCoordinator.js` | Centralizes event subscriptions and routing |
| `loopEvents.js` | Event handlers for location clicks, exit clicks, mode changes |
| `displaySettingsManager.js` | Persisted UI display preferences |
| `expansionStateManager.js` | Tracks which region blocks are expanded/collapsed |
| `xpFormulas.js` | XP calculation formulas (level thresholds, cost reduction) |
| `loopStateSingleton.js` | Singleton export for cross-module access |
| `loop.css` | Styling for the loop panel and region blocks |

**`frontend/modules/loopStats/`** — Statistics panel:

| File | Purpose |
|------|---------|
| `loopStatsUI.js` | Statistics panel UI with two-column prev/current layout |
| `statsRows.js` | Which rows the panel has: headings, entries, saved queues, entries passed over |
| `queueAnalyzer.js` | Queue analysis with prev/current comparison and caching |
| `loopStats.css` | Statistics panel styling |

**`frontend/modules/loopsCostDebugger/`** — Developer tools:

| File | Purpose |
|------|---------|
| `costDebuggerUI.js` | Cost inspection and editing UI |
| `costPlanner.js` | Planning tool for designing cost economies |
| `costDebugger.css` | Cost debugger styling |

**`frontend/modules/shared/`** — Shared utilities:

| File | Purpose |
|------|---------|
| `queueAnalysis.js` | Cost calculation, queue analysis, time prediction, mana color coding |
| `pathfinder.js` | Pathfinding for route calculation from current region to target |

### Event Flow

The loops module uses a dispatcher-based event system:

1. **User clicks location/exit** → Event captured by `loopEvents.js`
2. **Pathfinding** → Route calculated from Menu to target
3. **Queue built** → Region moves and action dispatched via GameState API
4. **Processing** → `loopState._processFrame()` runs via `requestAnimationFrame`
5. **Mana consumed** → Continuous deduction proportional to progress
6. **XP awarded** → 1 XP per mana spent, applied to the action's source region
7. **Action completes** → Effects applied via dispatcher (`loop:exploreCompleted`, `user:locationCheck`)
8. **Mana depleted** → Loop resets or pauses depending on auto-restart setting

### Key Events

| Event | Published By | Description |
|-------|-------------|-------------|
| `gameState:manaChanged` | GameState | Mana value updated |
| `gameState:xpChanged` | GameState | Region XP changed |
| `loopState:queueUpdated` | LoopState | Action queue modified |
| `loopState:progressUpdated` | LoopState | Frame-by-frame progress tick |
| `loopState:actionCompleted` | LoopState | Single action finished |
| `loopState:queueCompleted` | LoopState | All actions in queue finished |
| `gameState:manaEmpty` | GameState | The mana is at 0, said after `gameState:manaChanged` |
| `gameState:loopReset` | GameState | A new loop begins: mana refilled, every game resets |
| `loopState:loopReset` | LoopState | The new loop is ready: `moved` when the player was sent to the start; `paused: true` for new rules, which are no new loop |
| `loopState:pauseStateChanged` | LoopState | Processing state transition |
| `loopState:speedChanged` | LoopState | Game speed adjusted |
| `gameState:loopModeChanged` | GameState | Loop mode toggled on/off |
| `costDataManager:loaded` | CostDataManager | Cost data loaded or generated |

## Testing

### Test Modes

| URL Parameter | Description |
|---------------|-------------|
| `?mode=loops` | Normal Loops mode |
| `?mode=test-loops-only` | Loops with only Loops-specific tests |

### Test Cases

The test suite (`frontend/modules/tests/testCases/loopsPanelTests.js`) covers:

1. **Initial Menu not processed** — Starting region isn't treated as an action
2. **Real actions processed** — the [Menu panel](../modules/menuPanel.md)'s Restart, then one of its exit buttons pressed *in loop mode*, puts a `regionMove` in the path and moves nobody; a location check queued behind it, and the queue processes both
3. **Mana consumption** — the Start/Pause labels driven over one seeded action, asserting mana actually moves (`gameState:manaChanged.current` below the starting value)
4. **XP awarding** — XP gained matches mana spent
5. **Level up mechanics** — XP thresholds and cost reduction verified
6. **Speed adjustment** — Game speed affects processing rate
7. **Pause/resume** — Processing pauses and resumes correctly
8. **Auto-restart** — Queue restarts when mana depletes with auto-restart on
9. **Enter/exit loop mode** — Mode activation and deactivation

### Unit Tests

- `xpFormulas.test.js` — Tests for XP calculation formulas
- `queueAnalyzer.test.js` — Tests for queue analysis and cost calculations
- `loopStatsUI.test.js` — Tests for the rows of the Loop Stats panel

## Current Status

The core systems are implemented and working: mana, XP, action queues, loop reset, cost calculations, cost generation, the Loop Stats panel with cost predictions, and the per-block mode system described above (Manual / Record / Playback / Bot, the Instant toggle, persistent recordings and the strict action gate) — built in the M1–M6 arc (2026-07-21/24) and extended by the omsi arcs D1/D2 (2026-07-25) and the Instant-policy pass (2026-07-25/26).

**Settled (2026-07-25/26):** **Instant** is a normal player-facing control, offered in every game where it can mechanically exist — idle games included. It is not a testing-only capability and not a per-game privilege. The earlier worry, that fast-forwarding an idle game removes a cost the game is built around, turned out to be an argument about the *frontier* rather than about the feature: it is why paced play stays the default and why Record starts every block, not a reason to withhold the checkbox from regions you have already solved. Idle Loops was the last gap and closed on 2026-07-25 (arcs D1/D2 plus the Instant-policy pass), on Playback and on Bot.

The availability described under [Instant](#instant) is therefore the settled shape, not a snapshot. What can still move is the set of games that *can* offer it — a substrate gains the box by implementing a fast-forward, not by being granted permission.

### Planned Features

- Missing item cost penalties (double cost if required item not collected in the current loop)
- Region graph visualization enhancements (pie chart nodes showing mana fractions, animated player movement)
- Global XP affecting game speed
- Server-side loop data persistence
- Inventory tab in the Loop Stats panel

## Further Reading

- [Loops Planning Document](../../../CC/docs/plans/partial/loops-planning-document.md)
- [Loop Stats Panel UI](../../../CC/docs/plans/completed/loops-panel-ui-upgrade.md)
- [Loops Testing Options Report](../../../CC/docs/plans/completed/loops-testing-options-report.md)
