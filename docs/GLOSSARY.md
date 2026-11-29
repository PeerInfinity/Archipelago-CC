# Glossary

The words this repository uses that a newcomer will not know, and the shorthand that plans, commit messages and
session notes use. Archipelago's own terms (multiworld, slot, seed, location, item, spoiler log, `.apworld`) are
explained in [Introduction to Archipelago](./json/intro/introduction-to-archipelago.md).

## The project's names

**CC** stands for **Claude Code**, the AI coding tool the project is developed with (see the README's
[How this project is developed](../README.md#how-this-project-is-developed)). It is in the repository's name and in
the top-level `CC/` directory, which holds the Claude Code sessions' scripts, plans and reports.

**One project, also called:** *Archipelago JSON Export Tools* (the README title) = *Archipelago-CC* (this
repository) = *JSON Web Client* and *Archipelago JSON Tool* (the browser app: the first is the tab title, the second
the heading on its page) = *JSONExport* (the branch of `PeerInfinity/Archipelago` that holds the older stable
snapshot).

| Name | What it is |
|---|---|
| Archipelago JSON Export Tools | The project as a whole: the exporter, the web frontend and the procgen tools |
| Archipelago-CC | This repository, `PeerInfinity/Archipelago-CC`, where the project is developed. A fork of `ArchipelagoMW/Archipelago` |
| JSON Web Client, Archipelago JSON Tool | The browser app in `frontend/`. The development version is served from this repository's GitHub Pages site |
| JSONExport, the stable snapshot | The `JSONExport` branch of `PeerInfinity/Archipelago`: an older copy of this repository, with no git history, and its own Pages site |
| upstream | `ArchipelagoMW/Archipelago`, the main Archipelago project |

## Features

| Term | Meaning |
|---|---|
| `rules.json` | The file the exporter writes during seed generation: a multiworld's regions, locations, items and access rules, as JSON. The frontend reads it. Schema: `frontend/schema/rules.schema.json` |
| sphere log | The `_sphere_log.jsonl` file written next to `rules.json`: which locations become reachable in each sphere. The spoiler tests replay it |
| sphere | Archipelago's spoiler-log term: sphere *s* holds the locations that become reachable once every item from the earlier spheres is collected |
| exporter | The Python code in `exporter/` that writes `rules.json` ([README](../exporter/README.md)) |
| Rule Builder | Upstream's declarative access-rule format ([ArchipelagoMW #5048](https://github.com/ArchipelagoMW/Archipelago/pull/5048)); the exporter converts rules to it by default ([README](../rule_builder/README.md)) |
| UT | Universal Tracker. Its modes here: *original*, *worldgen* (rebuilds the world from `rules.json` with Rule Builder), *pickle* and *hybrid* ([Universal Tracker](./json/features/universal-tracker.md)) |
| worldgen | Two meanings. (1) The [world generator](../world_generator/README.md), which turns a `rules.json` into a Python world package; such worlds carry a `_worldgen` suffix (`worlds/alttp_worldgen/`). (2) The UT mode of the same name, above |
| procgen | Procedural generation of whole Archipelago worlds in the browser ([Procedural Generation](./json/features/procgen.md)) |
| substrate | A game whose own level generation builds the inside of a region in a procgen world: a maze, a platformer, Seedling rooms and so on ([What each substrate can do](./json/features/procgen-substrates.md)) |
| Sphere Growth | The main procgen driver: it plans which items belong to which sphere first, then grows a world that realises that plan ([Sphere-Driven Growth](./json/developer/procgen/sphere-growth.md)) |
| region atlas | The description of how a game's map is split into Archipelago regions (for Seedling, one region per room), which the pipeline compiles into a `rules.json` |
| Loop mode | Plays a world as an incremental game in the style of Idle Loops: actions spend mana, and the run restarts when it runs out ([Loops](./json/features/loops.md)) |
| Playback Bot | The bot that plays a region or a whole world ([Playback Bot](./json/user/modules/playbackBot.md)) |
| preset | A committed seed under `frontend/presets/<game>/AP_<seed id>/` (its `rules.json` and sphere log) that the app and the tests load |
| minimal-spoilers, full-spoilers | The two `host.yaml` presets set by `scripts/setup/update_host_settings.py`. The committed presets were generated under minimal-spoilers |

## Development shorthand

These are from the session workflow in [`CLAUDE.md`](../CLAUDE.md) and [`CONTRIBUTING.md`](../CONTRIBUTING.md).

| Term | Meaning |
|---|---|
| session | One Claude Code agent run. A *planning* session plans and slots work, a *slice* session does one piece of it, and a *landing* session merges finished work onto `main` |
| slice | One bounded piece of work, done by one session on its own branch in its own git worktree (`scripts/dev/new-worktree.sh`) |
| packet | A slice's final report to its planner: the branch tip, the files changed, the CI runs and their results |
| train, `train:` | A landing branch (`js-land/…`) that merges several finished slices so they are gated together. The `train: <slice> <sha>` commits on `main` are those merges |
| gate, gate battery | A check that has to pass before work lands (a CI workflow, a test, a docs checker); the battery is the set a slice owes |
| JSUT, TT | CI workflow nicknames: *JavaScript Unit Tests* (`unittests_frontend.yml`) and *Test Templates* (`test-templates.yml`, the spoiler and frontend regression tests) |
| pin | A test that holds a value or a generated file fixed, so a change to it fails until it is regenerated on purpose |
| re-record (a pin) | Regenerating what a pin holds, after a deliberate change. "A pins re-record, not a pointer move" means the change needs that, not just a submodule bump |
| gitlink, pointer bump | The commit a submodule is pinned at in this repository, and a commit that moves it |
| box lock | `~/.cache/seedling-box/lock.json`: a lock that heavy local runs take (`npm test` takes it before Playwright starts), so two sessions do not drive the same machine at once |
| ⚖, ruling | A decision the maintainer made, quoted with its date. Rulings are not re-argued by later sessions |
