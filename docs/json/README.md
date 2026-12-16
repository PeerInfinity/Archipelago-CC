# Archipelago JSON Tools - Documentation

This is the documentation for the Archipelago JSON Tools and its web client, for both users of the application and developers who want to contribute or understand its architecture.

This project is a fork of the main Archipelago project that focuses on three areas:

1.  **Procedural generation**: a pipeline that generates complete, playable randomizer worlds in the browser, with each region drawn by a pluggable *substrate*: a maze, a text adventure, a platformer, a run of shoot-'em-up scenes, or a room of a recompiled Flash game.
2.  **Export**: a Python-based system that writes a game's logic (location access rules, region connections, item data) to a standardized JSON format, the same `rules.json` that generated worlds compile to.
3.  **The web client**: a modular, feature-rich client that loads this JSON to play, track and visualize a world, with logic-aware tracking, accessibility analysis, and other tools.

**Try the Live Demo:** the **[Development Version](https://peerinfinity.github.io/Archipelago-CC/)** (includes procedural generation) or the **[Stable Version](https://peerinfinity.github.io/Archipelago/)** (an older snapshot: tracking only)

For the main project overview and credits, please see the [README.md at the project root](../../README.md).

## Start Here

One introduction per reader, each saying what the project offers you and what to read next: **[Introduction to Archipelago](./intro/introduction-to-archipelago.md)** (new to Archipelago and randomizers) · **[For Players](./intro/for-players.md)** · **[For World Builders](./intro/for-world-builders.md)** · **[For Developers](./intro/for-developers.md)**.

## Features

For an overview of all major features in this project, see the **[Features Index](./features/README.md)**. Highlights include:

**Procedural Generation:**
- [Procgen Pipeline](./features/procgen.md) — Generate complete playable worlds in the browser, compiled to standard `rules.json`
- [What each substrate can do](./features/procgen-substrates.md) — The substrate capability chart, generated from the code
- [Procgen developer documentation](./developer/procgen/README.md) — Architecture, substrates, and playback tooling

**Core Tools:**
- [JSON Exporter](../../exporter/README.md) — Export multiworld game logic to JSON
- [Web Frontend & Tracker](../../frontend/README.md) — Browser-based tracker with region graph, discovery mode, and reachability analysis
- [JSON Tools Installer](../../worlds/json_tools_installer/README.md) — One-click APWorld installer for vanilla Archipelago
- [Skip Required Files](./features/skip-required-files.md) — Generate seeds without ROM files
- [Spoiler Export Hook](./features/spoiler-export-hook.md) — Optional apworld: a room carries its own sphere order, so Loop mode works with no spoiler file
- [Upstream Rules Add-on](./features/upstream-rules-addon.md) — Optional apworld for hosts: every slot of a room carries its rules, so the web client plays upstream games with no preset file

**World Generation & Tracking:**
- [World Generator](../../world_generator/README.md) — Convert JSON rules back into functional Python worlds
- [Universal Tracker Enhancements](./features/universal-tracker.md) — Three tracking modes with hybrid auto-selection
- [Rule Builder Extensions](../../rule_builder/README.md) — 15 new rule types, AST format, explain support
- [Fuzzer Improvements](./features/fuzzer.md) — Reproducible fuzzing for cross-game validation

**New Games & Modes:**
- [MetaMath](../../worlds/metamath/docs/README.md) — Mathematical proofs as playable Archipelago worlds
- [DepGraph](./features/depgraph.md) — Any dependency graph as an Archipelago world
- [Loops](./features/loops.md) — Incremental/idle game mode on top of the tracker

## Documentation Sections

This documentation is organized into the following main sections:

### 1. User Guides

This section is for anyone who wants to use the JSON Web Client to play or track their Archipelago games. These guides cover the application's features from a user's perspective.

- **[Guided Tour](./user/guided-tour.md)**: See the highlights in ten minutes, directly in the live demo — nothing to install. Or [start it inside the app](https://peerinfinity.github.io/Archipelago-CC/?game=procgen_maze&seed=1&tutorial=guided-tour), where the Tutorial panel can do each step for you.
- **[Overview: What Is This?](./user/overview.md)**: Learn what this project does, see game compatibility, and understand how to use the tracker.
- **[Quick Start Guide](./user/quick-start.md)**: A fast-paced introduction to getting the client running.
- **[Standard Client Guide](./user/standard-client.md)**: A detailed guide on using the client for tracking, checking accessibility, and connecting to a multiworld server.
- **[Play a Mystery Case in a Multiworld](./user/mystery-multiworld.md)**: Generate, host and play The Fire at the Custom House alongside other players' games.
- **[Tips & Tricks](./user/tips-and-tricks.md)**: A collection of useful notes, console commands, and frequently asked questions.

### 2. Developer Documentation

This section is for developers who want to understand, modify, or contribute to the project. It covers the project's architecture, development setup, and core concepts. See the **[Developer Documentation Index](./developer/README.md)** for a complete overview.

- **[Getting Started for Developers](./developer/getting-started.md)**: Your first stop for setting up a local development environment.
- **[System Architecture](./developer/architecture.md)**: A high-level overview of the modular frontend and Python backend systems.
- **[Developer Guides](./developer/guides/README.md)**: In-depth guides on specific architectural components like the State Manager, Module System, and Event System.
- **[Reference](./developer/reference/README.md)**: Detailed reference material, such as the Logging System guide.
- **[Diffs from Upstream](./developer/diffs/README.md)**: Line-by-line changes from the upstream Archipelago repository.
- **[Upstream Bugs](./upstream-bugs/README.md)**: Bugs found in the upstream Archipelago codebase during testing. None has been reported upstream; each page says whether the bug is still live there.
- **[Test Results](./developer/test-results/)**: Automated test results for all game templates:
  - [Test Results Summary](./developer/test-results/test-results-summary.md): Combined overview of all test types
  - [Minimal Spoiler Test Results](./developer/test-results/test-results-spoilers-minimal.md): Tests with advancement items only
  - [Full Spoiler Test Results](./developer/test-results/test-results-spoilers-full.md): Tests with all locations
  - [Multiclient Test Results](./developer/test-results/test-results-multiclient.md): Tests in multiclient mode

### 3. Playable Games

Documentation for the playable games and game modes included in this project. Each game has its own documentation covering how to play, mechanics, and configuration.

- **[Games Index](./games/README.md)**: An overview and index of all playable games.

### 4. Module Reference

This section provides detailed, auto-generated, or manually written documentation for each individual frontend module. It is an essential technical reference for understanding the specific responsibilities and interactions of each component in the application.

- **[Module Index](./modules/README.md)**: An overview and index of all documented frontend modules.

### The Quick Launch Help group

The web client's [Quick Launch panel](./user/modules/quickLaunch.md) lists documentation in its Help group, one sub-group per section. A directory here joins that group when its `README.md` carries one marker line, `<!-- quick-launch-help: order=<int> audience=<user|developer|panel> -->`: the section is titled by the README's `# ` heading and ordered by `order`; `audience=user` sections are always shown, `developer` ones only with the panel's *Show developer docs* setting, and `panel` ones never (the per-panel guides, which each panel's row already links). Its `.md` files are listed, and each unmarked sub-directory becomes a sub-group (a single row when it holds one page). A directory without sub-directories can instead be sub-grouped by its README: when the README lists its own pages as bullets under `## ` headings (the bullet's first link pointing at a `.md` in the same directory), each such heading becomes a sub-group, in README order, holding its pages in bullet order; pages the README does not list come last, under *Unlisted*; a heading that lists none of the directory's pages (a *See Also* of `../` links) is not a sub-group, and a README without such headings leaves the section flat. A README that does this in a directory that also has sub-directories makes the generator fail, naming it. No page has to move. After adding or changing a marker, or a page in a marked directory, run `node scripts/quicklaunch/generate-docs-index.mjs`; a malformed marker makes it fail, naming the file.

### 5. Source-Level Documentation

READMEs in the source directories provide quick-start guides for each major component:

| Component | README | Description |
|-----------|--------|-------------|
| Frontend | [frontend/README.md](../../frontend/README.md) | Web client overview, directory structure, development setup |
| Exporter | [exporter/README.md](../../exporter/README.md) | Python rule export pipeline, game handlers, analyzer |
| World Generator | [world_generator/README.md](../../world_generator/README.md) | JSON to Python world conversion |
| Rule Builder | [rule_builder/README.md](../../rule_builder/README.md) | Declarative rule definition system |
| Archipelago Games Sheet | [docs/json/archipelago-games-sheet/README.md](./archipelago-games-sheet/README.md) | Community game compatibility data |
