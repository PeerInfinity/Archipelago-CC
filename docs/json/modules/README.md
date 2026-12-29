# Frontend Module Reference

This directory is an index for module documentation. Each module has two levels of documentation:

- **User guides** — written for people using the application. Found in [`../user/modules/`](../user/modules/).
- **Technical references** — written for developers working on the codebase. Found in [`../developer/modules/`](../developer/modules/).

Each entry below links to the available documentation for that module; modules without a dedicated page here carry a one-line description inline (the procedural-generation modules are documented in depth under [`../developer/procgen/`](../developer/procgen/README.md) instead). See the [user guide TODO list](../user/modules/TODO.md) for the status of user-facing documentation.

The `## ` module sections below double as the module categories: each panel module declares one of their names, verbatim, as `moduleInfo.category`, and the Quick Launch panel groups *All panels* by them in this order (`CATEGORY_ORDER`, generated from these headings by `scripts/quicklaunch/generate-docs-index.mjs` and pinned by the vitest — rerun the generator after renaming, adding or reordering a section).

Modules marked *(disabled)* are present in the codebase but not enabled in the default module configuration (`frontend/module-configs/modules.json`); which modules are live depends on the launch mode (`frontend/modes.json`).

---

## Tracker Panels

- [Inventory](./inventory.md)
- [Regions](./regions.md)
- [Locations](./locations.md)
- [Exits](./exits.md)
- [Dungeons](./dungeons.md)
- [Helpers](./helpers.md)
- [Game State Panel](./gameStatePanel.md)
- [Spoiler Checklist](./spoilerChecklist.md)
- [Checks](../user/modules/checksPanel.md) (`checksPanel`) *(disabled)* — the "Checked: …, Reachable: …, Events: …" line as a panel of its own, for the mini row; the line is `commonUI/checksLine.js`, which the Console shows too. Code: `frontend/modules/checksPanel/`.

## Game Mode Panels

- [Menu Panel](./menuPanel.md) (`menuPanel`) — the start region's substrate: one button per exit, a Restart that works outside loop mode, and the *skip the menu* setting.
- [Discovery Panel](./discoveryPanel.md)

## Loop Mode Modules

- **Mana** (`manaPanel`) — the mana bar as one line above the right column, and under it a row of buttons (`manaRow2.js`): the Loops queue's Start/Pause and Step (`loops/queueButtons.js`), the Loops panel, the current room's game, and Auto-open; no panel to open (`miniOnly`: no tab on the phone, not in Quick Launch's *All panels*). Its switch is in the [Quick Launch](../user/modules/quickLaunch.md) panel's Mini panels section. Code: `frontend/modules/manaPanel/`.
- **Loops** (`loops`) — loop mode logic and UI panel. See the [Loops feature guide](../features/loops.md) and [Loops Module States](../developer/reference/loops-module-states.md).
- **Loop Stats** (`loopStats`) — detailed action-queue analysis with mana cost predictions.
- [Loops Cost Debugger](./loopsCostDebugger.md) (`loopsCostDebugger`) — step-through debugger for the loop-cost generation algorithm. See also the [loop-cost engine disambiguation](../developer/procgen/gotchas.md#one-loop-cost-engine-one-store--and-the-debugger-is-its-inspector).

## Non-procgen Games

- **APCalc** (`apcalc`) *(disabled)* — calculator-themed puzzle game for Archipelago (enabled in the apcalc launch mode).
- **APCalc Generator** (`apcalcGenerator`) *(disabled)* — generates APCalc puzzle data with configurable parameters.
- **JtA panel cluster** *(all disabled except `jtaQueueEngine`; superseded for substrate use by `jtaSubstrateWrapper`)*: `jtaQueueEngine` (headless queue execution strategy and predictions), `jtaArchipelago` (bridges JtA game events to AP checks/items). Its three panels are under [Deprecated Panels](#deprecated-panels).
- [Mystery Game](../user/modules/mysteryArchipelago.md) (`mysteryArchipelago`) *(disabled)*: frames the mystery clue game's page (repository `mystery-clue-game`) for a world whose `slot_data.mystery` names its case, and bridges it to Archipelago. A solved question becomes a location check; the papers held and the questions checked go back to the page as whole sets (`mystery:state`). The four `mystery:*` messages are described in `frontend/modules/mysteryArchipelago/mysteryArchipelagoLogic.js`.
- [Proof Queue](./proofQueue.md) *(disabled)*
- [Proof Graph](./proofGraph.md) *(disabled)*
- [Vibe Coding Simulator](./vibeCodingSim.md) *(disabled)*

## Data and Configuration Panels

- [JSON](./json.md)
- [Storage](../user/modules/storagePanel.md) (`storagePanel`) — every key this site keeps in the browser's local storage, with its owner (from each module's `moduleInfo.storage`), kind and size; Clear per row, per section and per declared family; the banner shown when a save does not fit (`app/core/storageQuota.js`). Code: `frontend/modules/storagePanel/`.
- [Presets](./presets.md)
- [Settings](./settings.md)
- **Options Panel** (`optionsPanel`) — general application settings and preferences, including the auto-generated All Settings view.
- [Modules](./modules.md)
- [Quick Launch](../user/modules/quickLaunch.md) (`quickLaunch`) — a button per registered panel (opens it, or brings it forward) and a link per user guide; its catalog is read off the live registry and each module's own `moduleInfo` (`docs` = its guide). Its first section switches the mini panels. Code: `frontend/modules/quickLaunch/`.
- [Concept Library](../user/modules/conceptLibrary.md) (`conceptLibraryPanel`) — the places, characters, things and tasks of the content packs, one entry per thing with every set's version inside, and the source of every text (read from the packs' provenance blocks). It reads the packs when it is first on the screen. Code: `frontend/modules/conceptLibraryPanel/`.
- [Lore](../user/modules/lore.md) (`lorePanel`) — the running world's things that have a text in the pack `lore`: locked as "???" until the player meets them (a region entered, an item received, a piece of information read), then its lore text alone, drawn as a card of the Concept Library. Remembered per world (rules hash and player) in the browser. It listens while its panel is closed. Code: `frontend/modules/lorePanel/`.
- **Mini Panels** (`miniPanels`, no panel) — the mini row above the middle column: moves a panel (the same instance) into a stack of its own there and shows its mini view, fits each mini stack to its content, locked (headerless) or draggable, and remembers the choices. It also places the Mana line above the right column, at every start, and hides it by height only (moving the column in the page would reload a game page in it). Its switches are the Quick Launch panel's Mini panels section. Code: `frontend/modules/miniPanels/` (`miniRow.js` = the layout moves).
- [Tutorial](../user/modules/tutorials.md) (`tutorials`) — step-by-step tutorials shown one step at a time and performed on request (Do it / Play), with an animated cursor and an outline on the next control; starting one splits the panel's column, Merge restores it. The tutorials are data (`content/`), and the user guides they replace are generated from it (`scripts/tutorials/generate-tutorial-docs.mjs`). Code: `frontend/modules/tutorials/`.
- [Editor CodeMirror6](./editorCodeMirror6.md)
- [Editor](./editor.md) *(disabled)*

## Analysis Panels

- [Path Analyzer Panel](./pathAnalyzerPanel.md)
- [Region Graph](./regionGraph.md)
- [Region Map](./regionMap.md)

## Embedding and Windows

- [Iframe Panel](./iframePanel.md)
- [Iframe Manager Panel](./iframeManagerPanel.md)
- [Window Panel](./windowPanel.md)
- [Window Manager Panel](./windowManagerPanel.md)
- **Flash Panel** (`flashPanel`) — embeds a Flash game with an injected Archipelago bridge.
- **SWF Recompiler** (`swfRecompilerPanel`) — recompiles a SWF to WebAssembly in the browser and runs it, driving SWFRecomp-CC's in-browser recompiler (the `swfRecompilerPanel/browser/` submodule) over its walk API. [User guide](../user/modules/swfRecompilerPanel.md).

## Procgen Substrate Panels

Documented in depth in the [procgen developer docs](../developer/procgen/README.md):

- **Maze Room** (`mazeRoom`) — the maze substrate: engine, biomes, hazards, autopather. See [Maze Substrate](../developer/procgen/maze.md).
- **Bounce Demo** (`bounceDemo`) — the Doodle-Jump-style platformer substrate. See [Bounce Substrate](../developer/procgen/bounce.md).
- **Cloudberry Kingdom** (`cloudberryDemo`) — the Cloudberry Kingdom platformer substrate (it replaced the runner substrate, deleted 2026-11-02). See [Cloudberry Substrate](../developer/procgen/cloudberry.md).
- **Flash Substrate** (`flashSubstrate`) — recompiled Flash games as regions. See [Flash Substrate](../developer/procgen/flash.md).
- [Text Adventure](./textAdventure.md) (`textAdventureSubstrateWrapper`) — the enabled iframe-hosted text-adventure path: regions as prose with clickable exits and locations. [User guide](../user/modules/textAdventure.md) · [Text Adventure Substrate](../developer/procgen/text-adventure.md).
- **JtA Substrate Wrapper** (`jtaSubstrateWrapper`) — Journey to Ascension as a zone-based substrate. See [JtA Substrate](../developer/procgen/jta.md).
- **Noiz2sa** (`noiz2saSubstrate`) — the BulletML shoot-'em-up substrate: a region is a segment of a stage. See [Noiz2sa Substrate](../developer/procgen/noiz2sa.md).
- **Idle Loops Substrate Wrapper** (`omsiSubstrateWrapper`) — Idle Loops (omsi-loops) as a loop-mode substrate. See [Omsi Substrate (Idle Loops)](../developer/procgen/omsi.md).

## Procgen Infrastructure Panels

Documented in depth in the [procgen developer docs](../developer/procgen/README.md):

- **Procgen Pipeline** (`procgenPipeline`) — the world-generation panel and its layout drivers. See [Architecture](../developer/procgen/architecture.md) and [The Stepped Pipeline](../developer/procgen/stepped-pipeline.md).
- **Procgen Player** (`procgenPlayer`) — headless coordinator that recognizes a procgen `rules.json` and routes region loads to substrate panels. See [Architecture](../developer/procgen/architecture.md).
- **Maze Procgen Lab** (`mazeProcgenLabPanel`) — hosts one substrate's standalone lab page (the maze `lab.html`) inside the app. See its [README](../../../frontend/modules/procgenLab/README.md).
- **Seedling Procgen Lab** (`seedlingProcgenLabPanel`) — hosts one substrate's standalone lab page (the Seedling `watch.html`) inside the app. See its [README](../../../frontend/modules/procgenLab/README.md).
- **Procgen Labs (shared)** (`procgenLab`) — what the Maze and Seedling Procgen Labs share: their code and the lab sets you save. It has no panel of its own. See its [README](../../../frontend/modules/procgenLab/README.md).
- **Substrate Registry** (`substrateRegistryPanel`) — the live `substrateRegistry` in the running app: every entry and field, the playback-controller and shared item-type answers, and drift against the checked-in registry snapshot; a Matrix mode (features × entries, ✓ / ✗ / number) and a Detail mode (one block per entry).
- [APWorld Editor](./apworldEditor.md) (`apworldEditor`) — the HUB over a rules.json: GUI editing of regions, exits, locations, access rules and items, a schema-derived Document tab over every top-level key, a player selector, and links to every other editor that owns part of the document.
- **Bounce Region Editor** (`bounceRegionEditor`) — edits one bounce region's geometry from the pipeline's Edit ▸ flow. See [The Stepped Pipeline](../developer/procgen/stepped-pipeline.md).
- **Playback Bot** (`playbackBot`) — sphere-log-driven auto-player over substrate playback controllers. See [Playback and Debugging Tools](../developer/procgen/playback-and-debugging.md).
- **Region Marking Tool** (`regionMarkingTool`) *(disabled)* — marks a real game's map into procgen regions and writes the region atlas.
- **Tile Map Analyzer** (`tileMapAnalyzer`) *(disabled)* — analyzes a tile-based Flash game's map data and emits an Archipelago rules.json.

## Developer and Testing Panels

- [Tests](./tests.md)
- [Events](./events.md)
- [Spoiler Test](./spoilerTest.md)

## Core Service Modules

- [State Manager](./stateManager.md)
- [Client](./client.md)
- [Discovery](./discovery.md)
- [GameState](./gameState.md)
- [Sphere State](./sphereState.md)
- [Editor Core](./editorCore.md)
- [IframeAdapter](./iframeAdapter.md)
- [WindowAdapter](./windowAdapter.md)
- [CommonUI](./commonUI.md)
- [Iframe Base](./iframe-base.md)
- [Path Analyzer](./pathAnalyzer.md)
- [Proof Shared](./proofShared.md)
- [Shared](./shared.md)
- [Window Base](./window-base.md)

## Deprecated Panels

Kept in the codebase but deprecated (⚖ 2026-10-11): disabled in every launch mode's module config unless a mode says otherwise, given no tutorial (`frontend/modules/tutorials/content/coverage.js` `NO_TUTORIAL`), and not maintained.

- [Meta Game Panel](./metaGamePanel.md) *(disabled)* — loads a scripted scenario (a MetaGame configuration) and edits its JSON; an early draft of the procgen idea. Its service module is [MetaGame](./metaGame.md).
- [Progress Bar Panel](./progressBarPanel.md) *(disabled)* — hosts the progress bars Meta Game scenarios create. Its service module is [ProgressBar](./progressBar.md).
- **JtA Game Data** (`jtaGameDataPanel`), **JtA Action Queue** (`jtaActionQueue`) and **JtA Cost Debugger** (`jtaCostDebugger`) *(disabled)* — the non-procgen Journey to Ascension panels (view/control JtA game data; queue and execute JtA actions; step-through debugger for JtA cost generation), superseded by `jtaSubstrateWrapper`.
- **Rule Converter** (`ruleConverter`) *(disabled)* — converts between Python code and JSON rule format. Its Quick engine (the JavaScript ports, as you type) is very out of date; its **Exact** engine (2026-10-20) converts a script of `def name(state, player, …)` helper functions to a rules.json `helpers` dict and back with the real exporter analyzer and world_generator, through `helperScript/` below. In-app row: `rule-converter-exact-mode-round-trips` (test-substrates).

## Submodules and Non-Module Directories

These live under `frontend/modules/` but are not frontend modules in the registration sense:

- **`shared/`** — git submodule of cross-module utilities and the procgen primitives ([Shared](./shared.md)); `git log`/`blame`/commits happen inside the submodule.
- **`textAdventureEngine/`** — git submodule holding the Archipelago-naive text-adventure engine. See [Text Adventure Substrate](../developer/procgen/text-adventure.md).
- **`swfRecompilerPanel/browser/`** — git submodule `PeerInfinity/swfrecomp-browser`: the built in-browser recompiler page (one release, from one SWFRecomp-CC commit, named in its `release.json`), which the SWF Recompiler panel drives. `scripts/procgen/check-seedling-source-pin.mjs` row (iv) holds that it names a full SWFRecomp-CC commit (not that it equals the Seedling builds' recompiler, which each build names in `builds.json`: row (iv-r)).
- **`nesRom/engine/`** — git submodule `PeerInfinity/ap-nes-maze-engine`, `branch = release`: the NES maze engine's release (built files only: `engine.nes`, `engine.layout.json`, `release.json` naming the source commit and each file's sha256), which `nesRom/romImage.js` writes a maze world into. See `frontend/modules/nesRom/README.md`.
- **`nesRom/`**, **`nesEmulator/`** — not registered modules: the NES maze ROM converter (pure, browser-safe) and the one adapter over the jsnes emulator (`readMem`/`writeMem`/`setButtons`/`frame`/`saveState`/`loadState`). See `frontend/modules/nesRom/README.md`.
- **`journey-to-ascension/`**, **`jta-randomizer/`** — bundled game builds/forks consumed by their wrapper modules, not modules themselves.
- **`testModule/`** — a minimal dynamically-loaded panel used as a test fixture.
- **`pyodideRuntime/`** — the shared half of running this repo's Python in the page: the pinned Pyodide version, where a repo package is served (`sitePackageBaseUrl`: the repo root locally, a copy staged into the site on Pages), and the worker-side boot + manifest-driven package loader. Used by `apworldBuild/` and `helperScript/`.
- **`apworldBuild/`** — rules.json → `.apworld` with the real `world_generator` under Pyodide; see [APWorld Editor](./apworldEditor.md).
- **`helperScript/`** — Python ⇄ the rules.json `helpers` format with `exporter/script_api.py` under Pyodide: `pythonToHelpers(source)` / `helpersToPython(helpers, {rules, playerId})`, one shared worker. It fetches the exporter SUBSET `helperScriptFiles.json` lists (`scripts/build/helper-script-files.mjs`) and, for Python generation, `world_generator/`. The Rule Converter's Exact engine is its first caller. Node check: `scripts/test/check-helper-script-pyodide.mjs`.
