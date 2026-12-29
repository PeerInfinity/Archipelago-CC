# User Guide TODO

User-friendly guides still to be written. See the corresponding technical reference in [developer/modules/](../../developer/modules/) for each.

## Done

- [JSON Panel](./json.md)
- [Editor Panel](./editor.md) (covers both textarea and CodeMirror 6 editors)
- [Dungeons](./dungeons.md) — Dungeon bosses and defeat rules
- [Discovery Panel](./discoveryPanel.md) — Discovery mode settings and discovered items
- [Events Inspector](./events.md) — Debug panel for event bus inspection
- [Exits](./exits.md) — Region exits and accessibility status
- [Helpers](./helpers.md) — Game helper functions with live evaluation
- [Inventory](./inventory.md) — Player item inventory
- [Locations](./locations.md) — Game locations and accessibility status
- [MetaGame Panel](./metaGamePanel.md) — Loading and managing MetaGame configurations
- [Modules](./modules.md) — Viewing and managing loaded frontend modules
- [Path Analyzer Panel](./pathAnalyzerPanel.md) — Path analysis tool
- [Game State Panel](./gameStatePanel.md) — Player's current state (e.g. current region)
- [Presets](./presets.md) — Loading pre-configured game files
- [Progress Bar Panel](./progressBarPanel.md) — Progress bar UI host panel
- [Region Graph](./regionGraph.md) — Interactive region connectivity visualization
- [Region Map](./regionMap.md) — The world as a flat map of its rendered levels, with location squares
- [Regions](./regions.md) — Game world organized by regions
- [Settings](./settings.md) — Application settings
- [Spoiler Checklist](./spoilerChecklist.md) — Sphere log progression checklist
- [Spoiler Test](./spoilerTest.md) — Game logic validation against spoiler log
- [Text Adventure](./textAdventure.md) — Text-based game world interface
- [Iframe Panel](./iframePanel.md) — Generic iframe host panel
- [Iframe Manager Panel](./iframeManagerPanel.md) — Loading content into iframe panels
- [Window Panel](./windowPanel.md) — Status display for a connected browser window
- [Window Manager Panel](./windowManagerPanel.md) — Opening and managing separate windows
- [Proof Queue](./proofQueue.md) — Table-based proof interface for MetaMath games
- [Proof Graph](./proofGraph.md) — Visual graph of proof dependencies for MetaMath games
- [Procgen Pipeline](./procgenPipeline.md) — Generating a procgen world and loading it to play
- [Playback Bot](./playbackBot.md) — Letting the bot play a world's sphere log
- [APWorld Editor](./apworldEditor.md) — Editing a world's rules and building a .apworld
- [Maze Room](./mazeRoom.md) — Playing a generated world's maze regions
- [Loops](./loops.md) — Running a world in Loop mode: the queue, mana and experience
- [Loop Stats](./loopStats.md) — Each queued action's cost and the mana left, this loop and the last
- [Bounce Demo](./bounceDemo.md) — Playing a generated world's bounce regions
- [Noiz2sa](./noiz2sa.md) — Playing a generated world's Noiz2sa regions, and training its bot
- [Bounce Region Editor](./bounceRegionEditor.md) — Editing a generated bounce zone's platforms and seeing the rules they make
- [Maze and Seedling Procgen Labs](./procgenLab.md) — The maze and Seedling room labs inside the app
- [Substrate Registry](./substrateRegistry.md) — Every kind of region a world can be built from, and what each can do
- [Concept Library](./conceptLibrary.md) — The places, characters, things and tasks of the content sets, and where each text comes from
- [Lore](./lore.md) — Short texts about the things in the world you are playing, unlocked by meeting them
- [Flash Panel](./flashPanel.md) — Playing Seedling as part of an Archipelago world

## Core Service Modules

These are the modules the [module index](../../modules/README.md) lists under *Core Service Modules* (its eleven categories; every panel module above belongs to one of the others).

Background modules that power the UI panels — useful for users who want to understand what's happening behind the scenes:

- [ ] stateManager.md — Game state, logic evaluation, and accessibility
- [ ] client.md — WebSocket connection to the Archipelago server
- [ ] discovery.md — Discovered state tracking for Archipelago Loops
- [ ] sphereState.md — Sphere log data and progression tracking
- [ ] metaGame.md — Scripted/tutorial experience orchestration

Lower priority — shared utilities, primarily useful to developers:

- [ ] commonUI.md
- [ ] editorCore.md
- [ ] iframe-base.md
- [ ] iframeAdapter.md
- [ ] pathAnalyzer.md
- [ ] gameState.md
- [ ] progressBar.md
- [ ] shared.md
- [ ] window-base.md
- [ ] windowAdapter.md
