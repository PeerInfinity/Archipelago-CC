# Playback Bot: the Discovery target source

Slice `bot-discovery-mode`, 2026-11-30. The bot can now play a world in **discovery mode, using only what it has found**:
no spoiler log, no sphere log, no item placements.

⚖ The user's rulings:
- **2026-11-30T02:26:21Z**: "…only uses the information it currently has available. … if there is a location check
  available within the discovered area that it can find a path to reach, then its first priority is collecting
  available location checks. If there are no location checks available in the discovered area, then its next priority
  is taking a reachable exit it hasn't taken yet, causing the newly entered region and its contents to become
  discovered. The first game I want to use this mode with is Seedling…"
- **2026-11-30T02:39:23Z**: the bot may read **the logic, not the placements**: what each discovered location and exit
  needs, and its own inventory. It never reads which item is at a location, the spoiler or the sphere log. **A simple
  world first, then Seedling.**

## What the user sees

The Playback Bot panel's **Check next** select has a third choice, **Discovery: only what it has found**
([01](discovery-mode-shots/01-bot-panel-discovery-source.png)). With it chosen:

- **Play / Step / Instant** play the world from what is discovered. The status line names each goal, for example
  `discovery: check "Catacombs" in Overworld (0 hops)` or
  `discovery: take untaken exit "BlackCastlePort" in Overworld → ???`. The Target line shows the goal. An exit whose
  destination the bot has not seen reads `???`, as in the Regions panel.
- The run ends by itself with `finished — nothing reachable left in the discovered area: 25 locations checked,
  10 regions found` ([04](discovery-mode-shots/04-at-the-end.png)).
- **What the user has to switch on.** Discovery mode, *and* the two Discovery settings
  **"Auto-discover locations"** (`autoDiscoverLocations`) and **"Auto-discover exits"** (`autoDiscoverExits`). With
  those two on, entering a region reveals its locations and exits (the "walk-to-reveal" bundle a world with
  `discovery_mode.enabled` gets automatically). Their defaults are OFF. With them off, entering a region reveals
  nothing in it, and the bot can check nothing past the start region. While either is off, the panel shows one plain
  line naming the setting ([02](discovery-mode-shots/02-settings-hint.png)). The stop status names it too.
- **With discovery mode off**, the choice is greyed out. If it is the saved choice, Play refuses with
  `discovery mode is off: the discovery source plays only what discovery mode reveals (it never falls back to the
  sphere log) — turn Discovery mode on`. **In Loop mode** it refuses too, and points at the sphere source.
- The source changes no setting itself.

## The rule (`frontend/modules/playbackBot/discoveryPlanner.js`, pure)

Each time the bot needs a target:

1. **A location.** Among discovered, unchecked locations whose access rule holds on the bot's current inventory, and
   whose region the bot can reach: the nearest. "Nearest" means fewest region transitions, breadth-first from the
   bot's region over known exits. Ties go to search order, then to the location's rules.json order.
2. **An untaken exit.** Otherwise, among discovered exits whose rule holds and that the bot has **not taken** this run:
   - an exit whose destination the bot does **not** know comes first (that is what discovers a region);
   - then the nearest;
   - then search order, then rules.json order.
3. **Stop**, with the counts: `nothing reachable left in the discovered area: N locations checked, M regions found`.

**No peeking** (the planner's GO, edit 1). A route crosses an exit only when the bot knows where it leads: either it
took that exit, or the UI shows the destination (the Regions panel's rule: the exit is discovered and its destination
region is discovered). An exit with an unknown destination can only be the *final* hop of an exit goal. The view hands
it to the planner with `to: null`, so the planner cannot read it even by mistake. This is pinned by a topology where
the shortest route would cross an unknown exit (`discoveryPlanner.test.js`).

**What it reads:**
- the discovery state;
- each discovered location's and exit's `access_rule`, through `evaluateRule` on the bot's own snapshot;
- the snapshot's checked locations (event locations are checked by name; their item is never read).

This rules.json format has no region-level entrance rules: an exit's rule is the whole requirement. The source never
calls the sphere state, the PathFinder or `_ensureQueueBuilt`, and it never reads a location's `item`.

**The return shape**, for the next slice (`bot-plan-path`), which will publish the hop list as the bot's planned path:
- `{kind:'location', regionName, locationName, cost, hops}`
- `{kind:'exit', regionName, exitName, to, toKnown, cost, hops}`
- `{kind:'stop', checked, regionsFound, reason}`

`hops` is loopDriver's `LoopHop[]` (`{from, to, exit}`) from the bot's region, built with `loopDriver.findRoute`. An
exit goal's list ends with the exit itself (its `to` is `null` when unknown). The bot exposes the latest plan as
`getDiscoveryPlan()` and the run's goals as `getDiscoveryGoals()`.

**Taken exits** live on the `PlaybackBotUI` instance (`_takenExits`: region + exit → the region it led to). An exit
counts as taken when a move through it lands while the discovery source is chosen. `reset()` clears them, and a new
world resets the bot (`playbackBotPanel`'s rawJsonDataLoaded handler). After a stop, Play keeps them: nothing new to
do unless an item arrived.

## The counts

**Adventure seed 1** (`AP_14089154938208861744`; 10 regions, 25 locations), direct play:

| run | checks | regions | goals | spoiler reads |
|---|---|---|---|---|
| headless (`discoverySource.test.js`) | 25/25 | 10/10 | 35 (incl. stop) | 0 (sphere log, PathFinder, rules.json, every `location.item` poisoned) |
| in-app ES modules (`playback-bot-discovery-adventure`, 3.4 s) | 25/25 | 10/10 | 34 | 0 bot reads of `getSphereData` |
| in-app bundled (9.2 s) | 25/25 | 10/10 | 34 | 0 |

The headless set equals the logic's own fixed point: from the start inventory, everything reachable, grown as the
checked items arrive. Six exits the bot skipped (their rule did not hold yet) opened later, once an item found
mid-run arrived: Overworld's three castle ports and CreditsWall, BlackCastleVaultEntrance, CreditsToFarSide. In the app
the player starts in Overworld (gameState takes GameStart itself), and the event location Chalice Home is collected by
the state manager once its rule holds. That is why the app has one goal fewer.

Headless goal sequence:
1. exit GameStart (Menu) → ???
2. the ten Overworld checks, in rules.json order
3. exit BlackCastlePort → ???
4. Dungeon0, Dungeon1, Black Castle Foyer, Slay Rhindle
5. Slay Yorgle (Overworld, opened by an item)
6. exit CreditsWall → ???
7. Credits Left Side
8. exit BlackCastleVaultEntrance → ???
9. Dungeon Vault
10. exit WhiteCastlePort → ???
11. RedMaze0, RedMaze1
12. exit WhiteCastleSecretPassage → ???
13. Red Maze Vault, Slay Grundle
14. exit WhiteCastlePeekPassage → ???
15. Red Maze Vault Entrance
16. exit YellowCastlePort → ???
17. Inside Yellow Castle
18. exit CreditsToFarSide → ???
19. Credits Right Side
20. Chalice Home
21. stop (25/10)

**Seedling** (`seedling_atlas`, JS runtime; row `seedling-js-runtime-bot-discovery-first-goals`; ES 21.2 s, bundled
29.3 s). It needed **wiring only**: no substrate or flashPanel change. A level crossing publishes the same
`user:regionMove` → `gameState:regionChanged` that discovery listens to. Under walk-to-reveal it reveals **the region
with all its locations and exits**:

| region | revealed | locations | exits |
|---|---|---|---|
| `starting_house` | yes | 1/1 | 1/1 |
| `owls_nest_entrance` | yes | 0/0 | 2/2 |
| `dungeon1_room1__r0c4` | yes | 0/0 | 2/2 |

The controller's existing `walkTo {kind:'exit'|'location'}` walked every goal. The first five goals:
1. exit `overworld_start__r8c0 -> starting_house` → ???
2. check `Starting House - Chest`
3. exit `overworld_start__r8c0 -> owls_nest_entrance` → ???
4. exit `owls_nest_entrance -> dungeon1_room1__r0c4` → ???
5. exit `dungeon1_room1__r0c4 -> owls_nest_entrance` → known (the way back; the room's other exit's rule did not hold)

There was no `error:` status.

## Pins and gates

- **Byte-identity pin** (js-25's review addition 1): `sharedRoutingPin.test.js` is frozen **from base 1e1d62594e**
  before any code change. It covers `loopDriver.findRoute` (every Adventure region pair, plus a tie-heavy graph),
  `nextTask` / `planNextLoop` over a scripted growing discovery, the `sphere` source's whole direct-play run, and the
  `reachable` source's timer calls. Five mutants all turned it red: exit order, `keep` ignored, explore hops dropped,
  timer re-begin, and the wrong route step. It is green at the tip, so Loop mode and the sphere and reachable sources
  are unchanged.
- **Planner tests** (`discoveryPlanner.test.js`, 13), each on a hand-built topology:
  - a location first;
  - a location that needs an item is skipped;
  - an undiscovered location is never a goal;
  - undiscovered-first exit ranking;
  - an exit that needs an item, skipped until the item arrives;
  - no peeking;
  - the stop state and its hint;
  - determinism.
- **Whole-run tests** (`discoverySource.test.js`, 6): the poisoned run, determinism over two runs, the first goal and
  its plan, discovery off, auto-discover off, and reset.
- **CI at the gated SHA `58a0a41f04`** (= the merge with origin/main, which was still the base `1e1d62594e`):
  - **JSUT** run 46346882012: success, 1504 files / 31064 tests, 0 failed (base: 1501 / 31044), so **+3 files /
    +20 tests, 0 failed**.
  - **unittests** run 46346881859: success.
  - **TT**:
    - run 46346897909: all 9 jobs green. playback-bot 232.1 s, fast 331.1 s, seedling-js **347.6 s**.
    - re-sample run 46349629328: all 9 green. playback-bot 231.0 s, fast 347.6 / 340.3 s, seedling-js **330.0 s**.
  - **Manual, bundled boot**:
    - seedling-js run 46346903086: green, the new row 18.0 s.
    - playback-bot run 46346900538: the new row passed (0.9 s), but `playback-bot-loop-mode-jta` and
      `-jta-start` failed. **Not this slice's**: that bundled leg had never been dispatched before, and the same row
      fails the same way bundled with this slice's files checked out at base (local control, identical status and
      missing locations).
  - **Headroom** (main's median of its last 3 TT runs: playback-bot 228.5 s, fast 334.2 s, seedling-js 310.5 s):
    - playback-bot: +3.6 / +2.5 s.
    - seedling-js: the first sample read +37.1 s. Per row, the new Seedling row is 18.6 s and no other row moved
      more than 3.5 s. The one re-sample reads **+19.5 s (55 %)**, under the +20 s / 70 % stop.
- No solverBot, hammer, fidelity, generator or `tileStep` file is touched, so no train-tier run. Engine closure ∩ diff
  = ∅, and engineMd5 `6c8cd75145bdf58d2eed7d7cc9e6b512` (42 files) is unchanged: no closure file is in the diff.

## Follow-ups

- **`bot-plan-path`**: publish `getDiscoveryPlan().hops` as the bot's planned path. The shape is ready.
- **An `explore` goal, if one is ruled for outside Loop mode** (the maintainer is undecided, 2026-11-30, between this and the
  walk-to-reveal settings). It slots in between steps 1 and 2 of `planDiscoveryGoal` with no reshaping:
  `{kind:'explore', regionName, cost, hops, reason}`, for the nearest reached region whose contents are not all
  revealed and that offers an explore action.
  - The view would gain two callbacks: `hasHidden(region)` (loopDriver's `LoopView` has the same name) and
    `canExplore(region)`.
  - The bot would publish it in `_publishNextDiscoveryGoal` beside the location branch.
  - `_noteDiscoveryGoal` would gain the kind.
  - The other goal kinds, the hop shape and the stop do not change.
- A whole Seedling discovery run, not just the first goals: it plays at the room solver's speed.
- The panel's empty-state overlay ("No sphere log loaded") still hides the bot when a world has no sphere log and no
  timer is wired, although the discovery source needs no sphere log.
- After a stop the bot keeps its taken exits. A "start a fresh exploration" button would be Reset, which also clears
  the log.
