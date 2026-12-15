# Archipelago JSON Tools

Also called *Archipelago JSON Export Tools* (the older name), *Archipelago-CC* (the repository; CC = Claude Code), *JSON Web Client* (the browser app) and *JSONExport* (the stable branch); see the [Glossary](./docs/GLOSSARY.md).

A set of tools for working with Archipelago multiworld logic in JSON format.

An **[exporter](./exporter/README.md)** runs during Archipelago multiworld generation and saves the multiworld's full logic to a `rules.json` file. A **[frontend web page](./frontend/README.md)** holds a suite of tools that use this data: it connects to an Archipelago server as a logic-aware tracker, and it is the game client for several games in this repository. Its **[APWorld Editor](./docs/json/user/modules/apworldEditor.md)** edits a world's regions, exits, locations, access rules and items, and builds a working Python `.apworld` from any `rules.json`, directly in the browser. The logic can also travel in a room's slot data, so the tracker works on a vanilla Archipelago room with no exported files: the frontend builds the rules itself for MetaMath, DepGraph and APCalc, this project's generated `*_worldgen` worlds carry theirs, and for any other game the host can install the optional **[Upstream Rules Add-on](./docs/json/features/upstream-rules-addon.md)**.

The frontend also **generates** worlds. A collection of games act as procedural-generation **[substrates](./docs/json/features/procgen-substrates.md)**. In the **[Procgen Pipeline](./docs/json/user/modules/procgenPipeline.md)** panel you choose the settings for a whole world; in its Sphere Growth mode the pipeline builds the contents of each region with that substrate's own procedural generation, then assembles the regions into a complete world with valid Archipelago progression logic. The pipeline hands the world to the APWorld Editor, which exports it as a `.apworld`. Several substrates can be combined in one world, so an exit in a maze region can lead to the entrance of a platformer region. Editors let you change a region's contents and the connections between regions by hand. These tools also work from the command line. Some substrates share stats and resources directly, without each update going through an Archipelago server.

**[Loop mode](./docs/json/features/loops.md)** plays any of these worlds as an incremental game in the style of Idle Loops: player actions spend a pool of mana, the game restarts when it runs out, and XP and some other resources carry over between runs. Most substrates support Loop mode and have a **[Playback Bot](./docs/json/user/modules/playbackBot.md)** that plays a region or the whole world; [the capability chart](./docs/json/features/procgen-substrates.md) says which. Seedling and Bounce each have a JS version and a Flash version. The bot plays the JS version, and tests confirm it matches the Flash version: for [Seedling](./frontend/modules/seedlingDemo/tapeRunner.test.js), bit for bit against observation streams recorded from the real game; for [Bounce](./frontend/modules/bounceDemo/physics.test.js), against per-tick traces measured on the real Doodle Jump. Maze has only a JS version. Combined with Loop mode, the bot turns a substrate into an incremental game, or a fully idle one.

**AI disclosure:** The code and documentation in this repository are predominantly AI-generated, written with [Claude Code](https://claude.ai/code) (the "CC" in Archipelago-CC stands for Claude Code; see [How this project is developed](#how-this-project-is-developed)). This applies to the Archipelago-CC project's own work; bundled upstream projects (see Credits) remain the work of their original authors.

> LLMs did all the work. I just provided the prompts and did some testing.
> — PeerInfinity

**Live Demos:** [Development Version](https://peerinfinity.github.io/Archipelago-CC/) (includes procedural generation) | [Stable Version](https://peerinfinity.github.io/Archipelago/) (an older snapshot: tracking only)

**Start Here:** [New to Archipelago](./docs/json/intro/introduction-to-archipelago.md) | [For Players](./docs/json/intro/for-players.md) | [For World Builders](./docs/json/intro/for-world-builders.md) | [For Developers](./docs/json/intro/for-developers.md)

**Guided Tour:** [Read it](./docs/json/user/guided-tour.md), or [start it inside the app](https://peerinfinity.github.io/Archipelago-CC/?game=procgen_maze&seed=1&tutorial=guided-tour), where the Tutorial panel can do each step for you

## Procedural Generation

Substrates include a grid maze, a text adventure, a Doodle-Jump-style platformer, levels of the platformer *Cloudberry Kingdom* made by its own level generator, a run of scenes from the Noiz2sa shoot-'em-up, rooms of *Seedling*, a Flash game recompiled to run in the browser, and, in Loop mode, zones of the idle games *Journey to Ascension* and *Idle Loops*. Bounce's item gates are derived from the game's physics and verified by its generator, which keeps a level only when every pickup and exit derives exactly the items the plan asks for ([Bounce](./docs/json/developer/procgen/bounce.md)), so there, if the logic says you need an item to reach an exit, that is true in play. In Cloudberry Kingdom the game's own level generator verifies each platform-item gate under that level's own hero: it keeps a piece only when the computer's recorded run of it passes holding exactly the piece's items and fails with any one new item taken away. Jetpack and Double Jump gates are authored locks, not physics ([Cloudberry](./docs/json/developer/procgen/cloudberry.md)). Seedling's rules are composed from its map, and rules derived from its tiles replace them only where that derivation is exact ([derived-rule table](./docs/json/developer/procgen/seedling-derived-rules.md)).

The primary driver, **sphere growth**, plans the item-progression spheres first and then grows a world guaranteed to realise them; the plan doubles as a verification oracle. Other modes lay worlds out as a shuffled spiral, or start from an existing game's `rules.json` and realise each of its regions as a generated room. Generated worlds compile to the same `rules.json` format as exported games, so they play in the browser, track, and run through real Archipelago multiworld generation.

**From the command line:** the pipeline also runs headless in Node, so external tools can script it. The scripts in [`scripts/procgen/`](./scripts/procgen/README.md) generate a world from command-line options and write a standard `rules.json`; the same options and seed always produce the same file. They also accept a `--config` file, report documented exit codes and a JSON status summary, and the same drivers can be called from JavaScript; see [Scripting the pipeline drivers](./scripts/procgen/README.md#scripting-the-pipeline-drivers).

See [Procedural Generation](./docs/json/features/procgen.md) for the feature, [What each substrate can do](./docs/json/features/procgen-substrates.md) for the capability chart, and the [procgen developer documentation](./docs/json/developer/procgen/README.md) for the architecture.

## The Exporter and the Tracker

The exporter reads the Python AST for the multiworld data from an Archipelago seed generation, including the full logic of all access rules and Python helper functions, and writes it to JSON. By default it converts everything to [Rule Builder](https://github.com/ArchipelagoMW/Archipelago/pull/5048) format. Some games are fully supported without any custom code. Others require a custom exporter that may need updating for future world versions. The frontend needs no per-game code: each game's logic comes from the exported rules alone. **Game Compatibility:** [Test Results](./docs/json/developer/test-results/test-results-fuzz-summary.md)

The JavaScript frontend reads this JSON, connects to an Archipelago server, and provides logic-aware tracking. The region graph displays all regions and locations, color coded by accessibility and check status. Its **discovery mode** works especially well with entrance shuffle: open the Region Graph and click on nodes as you discover them, and the graph shows only the regions you've discovered, highlighting when they contain newly accessible locations.

**[Universal Tracker enhancements](./docs/json/features/universal-tracker.md):** a modified [Universal Tracker](https://github.com/FarisTheAncient/Archipelago) uses the JSON data. It uses Rule Builder to convert the data back into a Python APWorld with the seed's settings baked in, so UT's `/explain` feature works even on games that didn't implement explain support. A pickle-based exporter with a matching UT mode loads the serialized multiworld directly, and a **hybrid mode** selects the best UT variant for each game based on the fuzz test results. All three of the new trackers fully support every ALttP setting combination — including inverted mode, glitches, and entrance shuffle — with 0 failures across 10,000 seeds.

## Other Worlds and Modes

**[MetaMath](./worlds/metamath/docs/README.md)** — Turns any MetaMath theorem into a playable Archipelago world. Each proof step is a location, each proven statement is an item. The frontend includes modules that act as a MetaMath client. [Demo](https://peerinfinity.github.io/Archipelago-CC/?mode=metamath)

**[DepGraph](./docs/json/features/depgraph.md)** — Turns any directed acyclic graph into a playable world. Supports JSON, DOT, and CSV graph formats. Bundled examples include tech trees, skill trees, and recipe chains. Includes a tool to convert a to-do list into a dependency graph. [Demo](https://peerinfinity.github.io/Archipelago-CC/?mode=depgraph)

**[Loops](./docs/json/features/loops.md)** — Turns any Archipelago game into an incremental game inspired by Idle Loops. Queue actions to move between regions, explore, and check locations, spending mana on each action. Spending mana in a region earns XP that reduces action costs in that region. Obtaining items boosts max mana. When mana runs out, the loop resets — but XP and checked locations persist. A cost generation algorithm guarantees at least one path through the game without grinding. [Demo](https://peerinfinity.github.io/Archipelago-CC/?mode=loops)

**Text Adventure** — Play through any Archipelago world as a text adventure. Originally built for testing, but works as a standalone interface for any game. [Demo](https://peerinfinity.github.io/Archipelago-CC/?mode=textadventure)

**Full Feature List:** [Features Overview](./docs/json/features/README.md)

## Installation

You can clone the whole repository, or use the **[installer APWorld](https://github.com/PeerInfinity/Archipelago-CC/raw/main/apworlds/json_tools_installer.apworld)**, which adds an installer tool to the Archipelago Launcher menu. Use it to select which components to download and install into your Archipelago directory. The exporter runs automatically during seed generation via runtime hooks, so the installer path needs no edits to Archipelago's own files. It can install from the stable snapshot or from this development repository.

The installer also has an optional patch to world init files, so the generator and exporter can run without requiring any ROM files. This repository itself does change some upstream files; [Repository Changes](./docs/json/developer/diffs/repository-changes.md) lists them.

To skip the install, drop [`upstream_rules_addon.apworld`](./apworlds/upstream_rules_addon.apworld) into the `custom_worlds/` folder of a vanilla Archipelago (0.6.8 or later): every room you generate then carries its rules in slot data ([Upstream Rules Add-on](./docs/json/features/upstream-rules-addon.md)).

For a detailed walkthrough, see the [User Quick Start Guide](./docs/json/user/quick-start.md). For tips and FAQs, see [Tips and Tricks](./docs/json/user/tips-and-tricks.md). To develop, start with [Getting Started for Developers](./docs/json/developer/getting-started.md).

## Documentation

- **[Start Here](./docs/json/intro/README.md)** — the four introductions: new to Archipelago, players, world builders, developers
- **[Guided Tour](./docs/json/user/guided-tour.md)** — the highlights in ten minutes, directly in the live demo
- **[Documentation Portal](./docs/json/README.md)** — the main documentation index
- **[Features Overview](./docs/json/features/README.md)** — all major features with links to detailed docs
- **[User Overview](./docs/json/user/overview.md)** — what this project does and how to use it
- **[Procedural Generation](./docs/json/developer/procgen/README.md)** — the procgen pipeline, substrates, and playback tooling
- **[Developer Getting Started](./docs/json/developer/getting-started.md)** and **[System Architecture](./docs/json/developer/architecture.md)**
- **[Glossary](./docs/GLOSSARY.md)** — the project's several names, its jargon, and the shorthand used in plans and commit messages
- **[Contributing](./CONTRIBUTING.md)** — how changes land, the submodules, and the paths outside the repository

## About This Repository

This is the active development repository for the Archipelago JSON Tools project, configured for development with [Claude Code](https://claude.ai/code).

### Related Repositories

How they relate: `ArchipelagoMW/Archipelago` (upstream) → `PeerInfinity/Archipelago-CC` (this repository, where development happens) → `PeerInfinity/Archipelago`, branch `JSONExport` (the stable snapshot: older, copied from this repository from time to time, no git history).

- **[PeerInfinity/Archipelago](https://github.com/PeerInfinity/Archipelago)** (JSONExport branch) - Stable snapshot, periodically updated with current files (no git history). An older option: it is behind this repository.
- **[ArchipelagoMW/Archipelago](https://github.com/ArchipelagoMW/Archipelago)** - The main upstream Archipelago project.

### Repository Notes

- Code is maintained in the `main` branch
- This repository is configured for Claude Code development (session branches are preserved)
- The `frontend` directory is deployed to GitHub Pages automatically
- **Note:** The commit history contains large files. See "Contributing" below for implications.

### Contributing

**To contribute to this project:** Clone or fork normally, and read [CONTRIBUTING.md](./CONTRIBUTING.md). The large file history will increase clone size but won't affect your work.

**To contribute to upstream Archipelago or maintain your own clean fork:** Do not fork this repository directly. Instead:

1. Fork the [main ArchipelagoMW repository](https://github.com/ArchipelagoMW/Archipelago)
2. Copy the new directories (see [Repository Changes](./docs/json/developer/diffs/repository-changes.md))
3. Apply the diff files (see [Diff Files](./docs/json/developer/diffs/README.md))

This approach ensures your fork maintains a clean relationship with the upstream Archipelago project.

## How this project is developed

Archipelago-CC is developed with [Claude Code](https://claude.ai/code) sessions, directed by the maintainer. The
sessions write almost all of the code, tests and documentation, and make the commits; the maintainer is the commit
author and takes responsibility for them.

- **How work lands on `main`.** Each piece of work is a *slice*: one session on its own branch, in its own git
  worktree. A planning session reads the slice's report, and a landing session merges the finished slices into a
  train branch, runs the CI gates at the merged commit, and pushes `main` only when they pass. There are no pull
  requests; AI sessions land work on `main` directly.
- **What the maintainer reviews, plainly.** The maintainer sets the goals, makes the rulings that the plans
  record, and reads the slices' reports, but has read very little of the code line by line. Treat any file here as
  unreviewed by a person unless a doc says otherwise.
- **Most testing is automated.** The checks are the JavaScript unit tests (vitest), the in-browser test runner driven
  by Playwright, the spoiler tests that replay each game's sphere log, and the Python tests, all in CI. Those tests are
  also what the sessions worked towards, so passing them says less about cases they do not cover. Manual testing
  has been mostly in the procgen substrates and Seedling.
- **Is `main` stable?** Every push to `main` has passed its CI gates, and the [Development demo](https://peerinfinity.github.io/Archipelago-CC/)
  deploys from it. It is still a development line, which changes several times a day, and it is not a release. For a
  fixed snapshot, use the stable repository ([PeerInfinity/Archipelago](https://github.com/PeerInfinity/Archipelago)),
  which is older.

The sessions are why the root has a [`CLAUDE.md`](./CLAUDE.md): it is the agents' manual (workflow rules, test
commands, traps). It is written for the agents, so much of it is session workflow rather than project documentation.
This README and the [documentation portal](./docs/json/README.md) are the docs for people, and
[`CONTRIBUTING.md`](./CONTRIBUTING.md) is for contributors. The shorthand used in plans and commit messages is decoded
in the [glossary](./docs/GLOSSARY.md).

## Credits

Licences and terms for everything below that is not MIT are in [NOTICE.md](NOTICE.md).

### Archipelago and its community

- Based on the original [Archipelago](https://github.com/ArchipelagoMW/Archipelago) multiworld system.
- Uses [Rule Builder](https://github.com/ArchipelagoMW/Archipelago/pull/5048) by drtchops
- Universal Tracker based on [FarisTheAncient/Archipelago](https://github.com/FarisTheAncient/Archipelago)
- Fuzzer based on [Archipelago-fuzzer](https://github.com/Eijebong/Archipelago-fuzzer) by Eijebong
- APWorld Manager from [silasary/Archipelago](https://github.com/silasary/Archipelago)
- APWorld Index from [silasary/apworlds](https://github.com/silasary/apworlds)
- Web client interface derived from [ArchipIDLE](https://github.com/LegendaryLinux/archipidle-client).
- Uses [archipelago.js](https://github.com/ThePhar/archipelago.js) by Zach Parks (MIT)

### Embedded games and their licences

- APWorld and Iframe integration of [Journey to Ascension](https://github.com/meneth/journey-to-ascension/) by Meneth (used with permission, non-commercial; see [NOTICE.md](NOTICE.md))
- The Idle Loops substrate runs [Idle Loops](https://github.com/StopSign/stopsign.github.io) by StopSign, via the [omsi-loops](https://github.com/dmchurch/omsi-loops) fork (no single licence covers it; see [NOTICE.md](NOTICE.md))
- [Seedling](https://github.com/PeerInfinity/Seedling) by Connor Ullmann, music and sound effects by Rekcahdam (released into the public domain), built with the FlashPunk library and the Ogmo Editor
- The Noiz2sa substrate plays Kenta Cho's Noiz2sa (BSD) with a JavaScript port of shinichiro.h's libBulletML (BSD), via [bulletml-dodge](https://github.com/PeerInfinity/bulletml-dodge)
- The Cloudberry substrate plays [Cloudberry Kingdom](https://github.com/PwneeStudios/Cloudberry-Kingdom) by Pwnee Studios (no licence; nothing of it is committed here), through a build you make yourself and drop on its panel ([cloudberry-kingdom-fna-revival](https://github.com/PeerInfinity/cloudberry-kingdom-fna-revival)'s `scripts/build_wasm_zip.sh`, branch `browser`; a fork of fera89's [FNA revival](https://github.com/fera89/cloudberry-kingdom-fna-revival), MIT); see [NOTICE.md](NOTICE.md)
- [Cavernous II](https://github.com/Nucaranlaeg/Nucaranlaeg.github.io/tree/master/incremental/CavernousII) by Sam Benner, via the [cavernous-ii](https://github.com/PeerInfinity/cavernous-ii) fork (BSD-style, with a clause on commercial use; see [NOTICE.md](NOTICE.md))
- The mystery substrate plays [mystery-clue-game](https://github.com/PeerInfinity/mystery-clue-game) (MIT), this project's own; its two full cases are Arthur Conan Doyle's stories (public domain)
- Loop mode inspired by games like [Idle Loops](https://github.com/dmchurch/omsi-loops/), Increlution, and Stuck In Time.

### Tools and libraries

- Uses [Golden Layout](https://github.com/golden-layout/golden-layout) for panel management.
- Uses [CodeMirror](https://github.com/codemirror/dev)
- Uses [Cytoscape.js](https://github.com/cytoscape/cytoscape.js) for graph visualization, with the [fCoSE](https://github.com/iVis-at-Bilkent/cytoscape.js-fcose) layout and [edgehandles](https://github.com/cytoscape/cytoscape.js-edgehandles) extensions
- Uses [jQuery](https://jquery.com/), [JSZip](https://stuk.github.io/jszip/) and [marked](https://github.com/markedjs/marked)
- Uses [metamath-py](https://pypi.org/project/metamath-py/) for the MetaMath apworld
- Flash games recompiled to WebAssembly with SWFRecomp and SWFModernRuntime by LittleCube (MIT), via the [SWFRecomp-CC](https://github.com/PeerInfinity/SWFRecomp-CC) fork; the in-browser recompiler's bundled libraries are listed in [swfrecomp-browser](https://github.com/PeerInfinity/swfrecomp-browser)
- Optional Flash playback through [Ruffle](https://ruffle.rs/), loaded from a CDN
- NES maze ROMs: the engine is [ap-nes-maze-engine](https://github.com/PeerInfinity/ap-nes-maze-engine) (MIT, this project's own), built with [llvm-mos](https://llvm-mos.org) (Apache-2.0 with LLVM exceptions); they run in [jsnes](https://github.com/bfirsh/jsnes) by Ben Firshman (Apache-2.0)
