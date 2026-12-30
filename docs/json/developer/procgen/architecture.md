# Procedural Generation Architecture

The orientation document for the procedural-generation ("procgen") system: how a world is generated and compiled to `rules.json`, how a single region's level is built, what the substrates are, and how a generated world is played back and round-tripped through Python. Read this first; the other procgen documents go deeper on individual pieces.

## What procgen is in this fork

The frontend can generate complete multi-region game worlds — regions, entrances, locations, items, access rules, and the playable content of each region — and compile them to a standard `rules.json`, the same format exported from real Archipelago games. Because the output is ordinary `rules.json` plus a few extra top-level keys, a generated world goes through the whole existing toolchain: it can be played in the frontend, turned into a Python world package by `world_generator`, run through `Generate.py` for real item distribution, and exported again.

The playable content of each region comes from a **substrate**: a pluggable per-region game engine such as a maze, a vertical platformer or a text adventure. One generated world can mix substrates, so one region can be a maze and the next a platformer level.

## The pieces and the data flow

```
BUILD TIME
  Procgen Pipeline panel  ──or──  headless CLI (scripts/procgen/)
        │ a layout driver builds the region graph and assigns
        │ each region a substrate
        ▼
  substrate registry  (frontend/modules/shared/procgen/substrateRegistry.js)
        │ dispatch by substrate id — the pipeline never imports
        │ substrate modules directly
        ▼
  per-region substrate generators  (maze, bounce, text adventure, …)
        │ each region gets a playable payload + verified access rules
        ▼
  rules.json  (+ preset_sidecars, procgen_metadata, loop_costs)

PLAY TIME
  procgenPlayer builds a "warehouse" of deserialized regions
        │ publishes <substrate>:loadRegion as the player moves
        ▼
  substrate panels render/run the current region
        ├── playback bot drives scripted walkthroughs
        └── loops module runs loop mode (when loop_costs is present)

PYTHON ROUND-TRIP
  rules.json → world_generator → worlds/<game>_worldgen/ → Generate.py
             → exporter → a fresh rules.json that is still procgen-playable
```

Three properties hold this together:

- **One output format.** Every driver ends in `buildRulesJson` (`frontend/modules/procgenPipeline/procgenPipelineEngine.js`), which writes a standard `rules.json` that every existing consumer (tracker, region graph, world generator) understands.
- **Dispatch by id.** Build-time generation and runtime playback both go through the substrate registry, so substrates and the pipeline stay decoupled.
- **Determinism.** The same `(seed, parameters)` reproduces the same world byte for byte. All random draws come from one seeded rng stream (`frontend/modules/shared/rng.js`), which is what makes the stepped pipeline and the verification tooling possible.

## Level generation: two passes over one loop core

The layout drivers build the *world*: regions, entrances, items and rules. What fills a **single region** is a second, smaller pipeline. It is shared by the two substrates that have a lab page (Seedling's `seedlingDemo/watch.html` and the maze's `mazeRoom/lab.html`) and runs over one substrate-neutral loop core, `frontend/modules/procgenCore/levelGenerator.js`. Substrate detail lives in [Maze Substrate](./maze.md) and [Seedling Real-Game Bot](./seedling-bot.md).

Three companion resources:

- [The reference page](https://peerinfinity.github.io/Archipelago-CC/modules/procgenDocs/reference.html) holds every table this pipeline's vocabulary needs — the URL parameters of both lab pages, the biomes, templates and their parameter domains, the element heads, the skeleton kinds and the refusal names. It is generated from the code by `scripts/procgen/generate-procgen-reference.mjs`, so do not copy those tables into a document.
- [The glossary](https://peerinfinity.github.io/Archipelago-CC/modules/procgenDocs/glossary.html) defines every term used here in a special sense (`site`, `element`, `demand`, `cut`, `area`, `vestibule`, `certification`, …). Its data is `frontend/modules/procgenDocs/glossary.js`.
- [The demo catalogue](https://peerinfinity.github.io/Archipelago-CC/modules/procgenDocs/demos.html) links a live demonstration of each feature; see [Demonstrations](./demos.md).

A level is generated in two passes. **Pass 1** constructs what the level is *about* and certifies it with the substrate's solver. **Pass 2** decorates what pass 1 left, one candidate at a time, keeping or reverting each. Open space is pass 1's job: a pass-2 template that needs space proposes only where pass 1 made some, and reports `NO_ANCHOR` elsewhere.

### Pass 1 — the skeleton, in draw order

Seedling's model is `seedlingDemo/procgenSeedling.js`; the maze's is `mazeRoom/procgenMaze.js`. Both draw from one room-construction rng stream, in this order:

1. **The goal** — the stream's first draw, at Manhattan distance of at least `GOAL_MIN_FROM_START` (3) from the start. That distance guarantees a door element is never refused because of the goal's position alone.
2. **The element head** — which pass-1 constructor this level gets. When none is asked for, Seedling's `defaultElementsFor(items)` supplies the biome default: a choice among `guard` (with `len` drawn from `2|3|4`), `blockpocket` and `chamber`, plus every head the biome's boot lets certify. The sword adds `killgate`, `arena;w=2;h=3`, `rockgate`, `shortcut`, `roam` and `corridorbody`; the shield adds `shieldgate`; the conch adds `watergate` and `watershortcut`; the feather adds `waterfallgate` (swim U8, ⚖ Q13; `procgenSeedling.BIOME_DEFAULT_FOLD`). A `+` list is a choice (one `rng.pick`); `key=v1|v2` draws one value; a single value is fixed and spends no draw. `ELEMENT_TABLE.<head>.needs` (`procgenCore/elementSpec.js`) refuses a head whose item the biome does not grant, without spending a solve.
3. **Pre-carve elements** — built before the connector, inside a rectangle reserved for them. The pre-carve heads are `guard` (the reverse-pull block gadget, `procgenCore/elements/reversePullBlock.js`), `chamber`, `arena` and `roam` (the roaming enemy: the chamber's blob with bodies in it and no lock, `procgenCore/elements/roam.js`; opt-in, and its level certifies against a textless goal; it declares `through`, so Seedling opens and joins both of its mouths and refuses it where the blob is not a cut of the route). Each element module declares its `phase`.
4. **The carve** — the connector: maze algorithms reused as corridor and chamber carvers, one per skeleton kind (`procgenCore/skeletonKinds.js`: `empty`, `classic`, `corridor`, `winding`, `branchy`, `bushy`, `loopy`, `open`, `rooms`, with knobs such as `chambers` and `prune`). The carve's answer inside a reserved element rectangle is discarded.
5. **On-connector elements** — built after the carve, with a read-only view of the room (`floorAt`, `mainPath`, `isCut`, `connectedWith`). They write sparsely: a door cuts an existing area rather than making one. The on-connector heads are `killgate`, `blockpocket`, `rockgate`, `shortcut`, `shieldgate`, `watergate`, `watershortcut`, `waterfallgate` and `corridorbody`. The two water heads realise their door as a single water tile, and `waterfallgate` as a single waterfall tile entered from below; none of the three has an entity. `corridorbody` (sword-gated; in the sword biomes' default draw, never a `require` head) is the rock gate's cut with a lock-less spinner on the door cell: nothing opens, the level certifies against the textless goal as `roam`'s does, and a position the solver cannot cross is refused by name. An element may declare a `demand` — cells that must stay floor or wall — so later steps cannot undo what it relies on.
6. **The area partition and area graph** — `procgenCore/areaPartition.js` marks a floor cell *wide* when it belongs to an all-floor 2×2 square; an *area* is a connected blob of wide cells. `procgenCore/areaGraph.js` (a JavaScript port of MetaZelda's lock-and-key logic) then places keys and locks between areas. It is asked for with `--areas=` / `?areas=` through `procgenCore/areaSpec.js`. On Seedling the goal gets a small vestibule so no lock lands on its doorstep. Detail: [Maze Substrate](./maze.md).
7. **Composites** (no draw) — the element's ring is re-walled, its entry joined to the connector by the shortest tunnel, its exit sealed, and its flag and lock placed.
8. **Certification** — the substrate's own solver runs once against the skeleton, before pass 2. A failed certification drops the element with a named refusal; nothing ships uncertified. With `--require=<item>` / `?require=`, the element head is derived from `ELEMENT_TABLE.needs` and the result is graded by `seedlingDemo/procgenRequirements.js` (`STRONG`, `BOUND-DEPENDENT`, `WEAK`, `INERT`, `NOT-ESTABLISHED`).

### Pass 2 — the keep-or-revert loop, site-typed

`procgenCore/levelGenerator.js` picks a template, instantiates its parameters, offers anchors, refuses illegal ones by name, solves, and keeps or reverts; it stops at the obstacle target or when nothing more fits.

- **Sites.** `procgenCore/sites.js` derives site classes from the skeleton once per model (`SITE_CLASSES`: `main`, `bend`, `branch`, `tip`, `chamber`, `corridor`, plus the default `any`). A template row declares one `site:`. A site only shapes where candidates are proposed; it never decides legality.
- **A door is a cut.** One flood-based rule for every door kind: with the row's cells painted and its `doorCells` walled, the goal must be unreachable from the start, and every `clearer` cell must still be reachable from the start.
- **Templates may carve**, within bounds: a `ground` write is legal only on untouched skeleton terrain, the carved cells must form one dead-end blob, and the start-to-goal path may not get shorter.
- **The template roster is decoration.** Door construction lives in the pass-1 elements; the pass-2 templates add walls, water and pits.

### The ledger, the step-through and the instruments

As it builds, the model records a **generation ledger** (`seedlingDemo/procgenLedger.js`): one row per phase, with a sentence and the phase's intermediate results as *paintables* (the door rule's floods, the area floods, the candidate funnel, the certification route). Recording draws nothing from the rng, so it cannot change the level. Each lab page rebuilds phase *k* from the rows and draws it; selecting a row's text line draws its intermediate result.

Both lab pages drive every generation parameter from a form as well as from the URL: seed, biome, skeleton kind and knobs, loop bounds, room size, area-graph keys, `require`, and the element head with its parameters. Changing a control resets the step-through to step 0, because all of these are fixed before pass 2 runs. Seedling's element control has an extra `(biome default)` state, because its default is the biome's spec while the maze's default is `none`.

Headless equivalents live in `scripts/procgen/`: `generate-seedling-level.mjs` and `generate-maze-level.mjs` (`--elements=`, `--areas=`, `--require=`, `--skeleton=`), `sweep-yield-table.mjs` for yield tables, and `check-procgen-demos.mjs`, which loads every demo-catalogue link and checks its claim. The full list is generated:

<!-- GENERATED:procgen-instruments BEGIN — by scripts/procgen/generate-procgen-reference.mjs; do not edit; regenerate -->

**594 instruments** live in `scripts/procgen/`, by prefix: `probe-` 233 (179 browser) · `check-` 108 (68 browser) · `plan-` 96 (1 browser) · `census-` 25 · `make-` 12 (1 browser) · `measure-` 8 (1 browser) · no prefix 8 · `sweep-` 8 · `solve-` 7 · `dump-` 6 · `extract-` 6 · `seedling-` 6 · `ci-` 5 · `generate-` 5 · `recon-` 5 · `region-` 5 · `profile-` 3 · `record-` 3 · `witness-` 3 · `action-` 2 · `attribute-` 2 · `audit-` 2 · `build-` 2 · `derive-` 2 · `export-` 2 (1 browser) · `replay-` 2 · `report-` 2 · `run-` 2 · `survey-` 2 · `ask-` 1 · `batch-` 1 · `can-` 1 · `compare-` 1 · `find-` 1 · `harvest-` 1 · `inventory-` 1 · `lint-` 1 · `migrate-` 1 · `mine-` 1 · `play-` 1 (1 browser) · `prove-` 1 · `reach-` 1 · `refresh-` 1 · `regen-` 1 · `rerecord-` 1 · `shot-` 1 (1 browser) · `show-` 1 · `stamp-` 1 · `standing-` 1 · `verify-` 1 · `walk-` 1.

253 of them drive a real browser; 526 accept at least one `--flag` OF THEIR OWN; 311 are cited by one of these documents; and 0 open with no comment at all.

Each also accepts what a module it IMPORTS parses: `--help` (591, in `argvHelp.js`) · `--wait-for-box` (257, in `boxLock.js`) · `--charge-crossings` (4, in `make-seedling-playthrough-rules.mjs`) · `--no-directional-locks` (4, in `make-seedling-playthrough-rules.mjs`) · `--rule-k-dstar` (4, in `make-seedling-playthrough-rules.mjs`) · `--check` (3, in `make-seedling-playthrough-rules.mjs`) · `--quiet` (3, in `make-seedling-playthrough-rules.mjs`) · `--blocks` (2, in `seedling-divergence-legs.mjs`) · `--carry-line-only` (2, in `seedling-divergence-legs.mjs`) · `--carry-route-flags` (2, in `seedling-divergence-legs.mjs`) · `--certify` (2, in `sweep-seedling-apworld-shuffle.mjs`) · `--check` (2, in `plan-seedling-watcher-witness.mjs`) · `--first` (2, in `sweep-seedling-apworld-shuffle.mjs`) · `--ids` (2, in `seedling-divergence-legs.mjs`) · `--keys` (2, in `seedling-divergence-legs.mjs`) · `--presets` (2, in `seedling-divergence-legs.mjs`) · `--shards` (2, in `sweep-seedling-apworld-shuffle.mjs`) · `--stage-edge-events` (2, in `seedling-divergence-legs.mjs`) · `--base` (1, in `fetch-cloudberry-site.mjs`) · `--check` (1, in `action-nodes-compile.mjs`) · `--check` (1, in `extract-seedling-masks.mjs`) · `--check` (1, in `fetch-cloudberry-site.mjs`) · `--check` (1, in `make-seedling-playthrough-maze.mjs`) · `--check` (1, in `plan-seedling-l12doors-witness.mjs`) · `--child` (1, in `witness-seedling-profile.mjs`) · `--clear-arm` (1, in `probe-seedling-encounter-latch.mjs`) · `--dry` (1, in `plan-seedling-l12keyline-witness.mjs`) · `--dump` (1, in `probe-seedling-l12-bosslock.mjs`) · `--dump` (1, in `probe-seedling-wandchaserkill.mjs`) · `--entities` (1, in `seedlingProfileLoader.mjs`) · `--exists` (1, in `action-nodes-compile.mjs`) · `--fill-attempts` (1, in `action-nodes-compile.mjs`) · `--force` (1, in `fetch-cloudberry-site.mjs`) · `--game` (1, in `check-concept-trial-play.mjs`) · `--help` (1, in `fetch-cloudberry-site.mjs`) · `--host` (1, in `play-seedling-maze-whole-game.mjs`) · `--host` (1, in `probe-seedling-l12-bosslock.mjs`) · `--items-from` (1, in `play-seedling-maze-whole-game.mjs`) · `--link` (1, in `fetch-cloudberry-site.mjs`) · `--list-defaulted` (1, in `seedlingProfileLoader.mjs`) · `--no-model` (1, in `probe-seedling-l12-bosslock.mjs`) · `--only` (1, in `rehearsalTree.js`) · `--out` (1, in `action-nodes-compile.mjs`) · `--out` (1, in `extract-seedling-masks.mjs`) · `--out` (1, in `fetch-cloudberry-site.mjs`) · `--out` (1, in `sweep-seedling-apworld-shuffle.mjs`) · `--plan` (1, in `probe-seedling-drill-mixed.mjs`) · `--print-engine-closure` (1, in `seedlingDerivedRuleTable.js`) · `--profile` (1, in `seedlingProfileLoader.mjs`) · `--quiet` (1, in `make-seedling-playthrough-maze.mjs`) · `--record` (1, in `rehearsalTree.js`) · `--repeat` (1, in `probe-seedling-l12-bosslock.mjs`) · `--result-dir` (1, in `play-seedling-maze-whole-game.mjs`) · `--result-note` (1, in `play-seedling-maze-whole-game.mjs`) · `--rules` (1, in `play-seedling-maze-whole-game.mjs`) · `--seed` (1, in `action-nodes-compile.mjs`) · `--seeds` (1, in `sweep-seedling-apworld-shuffle.mjs`) · `--segments` (1, in `producerSegments.js`) · `--source` (1, in `extract-seedling-masks.mjs`) · `--source` (1, in `make-seedling-playthrough-maze.mjs`) · `--tapes` (1, in `witness-seedling-profile.mjs`) · `--ticks` (1, in `probe-seedling-encounter-latch.mjs`) · `--tier` (1, in `witness-seedling-profile.mjs`) · `--walk-report` (1, in `rehearsalTree.js`) · `--zip` (1, in `fetch-cloudberry-site.mjs`). Those are listed per row with the parse site named, so the table says what a file ACCEPTS without losing where the parse lives.

One row each — the one-liner from the file's own docblock, the flags it reads out of `argv`, whether it needs a browser, and which document cites it — is on the [reference page](https://peerinfinity.github.io/Archipelago-CC/modules/procgenDocs/reference.html#section-instruments), which can filter them.

<!-- GENERATED:procgen-instruments END -->

**Note:** two different step-throughs share the word. The [stepped pipeline](#the-stepped-pipeline) steps the *world* drivers and can be edited between steps. The ledger's phase list steps a *single level's* construction and is a read-only replay. They do not interact.

## The four layout drivers

The Procgen Pipeline panel's Mode control (`frontend/modules/procgenPipeline/procgenPipelineUI.js`) selects one of four drivers, all in `procgenPipelineEngine.js`:

| Mode | Engine entry | What it does |
|------|-------------|--------------|
| **Sphere growth** | `growSpheres` | The primary driver. Plans the sphere structure first (which items unlock which sphere, `spherePlanner.js`), then grows the world wave by wave to match. After compilation the actual item spheres are checked against the plan. See [Sphere-Driven Growth](./sphere-growth.md). |
| **Top-down** | `topDownFromRulesJson` | Realises an existing `rules.json` (for example one exported from a real game) as a playable procgen world: each source region gets a grid cell and a substrate, keeping the source's region graph and access rules. |
| **Shuffled spiral** | `arrangeShuffledSpiral` | Lays zones out in a spiral from the centre. This is the driver for content sources, whose regions are a fixed set of pre-authored zones rather than grown geometry. |
| **Grid growth** | `growMaze` | Grows a grid of rooms from a scenario pool. Kept alongside sphere growth (not deprecated). |

Substrates take part in two ways:

- **Procedural substrates** (such as the maze) generate region geometry on demand through build-time hooks on their registry entry, and draw from the rng stream.
- **Content sources** expose a fixed pool of zones (`zoneCount`) and build a region descriptor per zone with `extractZoneRules`, drawing no rng. The shuffled-spiral driver picks one content source per planned cell through `resolveSpiralContentSource`. A data-backed region library joins the same way. The contract is in [Substrate Registry Reference](./substrate-registry.md#build-time--content-sources-zone-based-substrates).

A world has one goal item, `Victory` (`procgenCore/goalItem.js`, ⚖ the user 2026-10-11): the scenario's victory item is the switch, and a quota'd substrate that declares a `victoryItem` gives the world a goal too. The shuffled spiral and sphere growth place `Victory` and complete on it; a world with no goal keeps a constant-true completion. The spiral pins it to its last region that can hold an item ([the item layer](./stepped-pipeline.md#the-item-layer)), sphere growth to its final sphere.

A top-down world carries its source's goal instead (⚖ the maintainer 2026-12-08): when the source completes on an `item_check` and the compiled world holds as many copies of that item as the goal asks for, the world completes on it, with the same number (`sourceGoalOf` in `procgenPipelineEngine.js`). Adventure and APCalc layouts complete on their `Victory`, ALttP layouts on `Triforce` at Ganon; no `Victory` is added. A goal item the layout did not place often enough, or a source goal that is not an `item_check`, keeps constant-true.

**Top-down details.** The source's declared start is treated as a hub when it has exits and no locations (`isVirtualStart`): it is stripped, and the layout is rooted at its exits' targets. A start with locations is placed like any other region. More than one declared start is refused (`TOPDOWN_START_REFUSALS`). Substrate library items the source neither defines nor starts with are granted as starting items (`grantedLibraryItems` in `topDownSteps.js`). The compile defines any item a rule names but no location holds, copying its definition from the source without adding it to the pool; names the source does not define either are listed in `ruleItemWarnings`.

## The stepped pipeline

All three non-deprecated drivers — sphere growth, top-down and shuffled spiral — can also run as a sequence of discrete, editable steps. The state between steps is a serialisable **envelope**, so intermediate results can be inspected and hand-edited in the panel or as JSON files between CLI runs (`scripts/procgen/sphere-step.js`, `topdown-step.js`, `spiral-step.js`).

| Driver | Steps | Module |
|---|---|---|
| Sphere growth | `plan → allocate → topology → items → regions → compile` | `procgenPipeline/sphereSteps.js` |
| Top-down | `layout → realise → finalize → compile` | `procgenPipeline/topDownSteps.js` |
| Shuffled spiral | `arrange → content → regions → compile` | `procgenPipeline/spiralSteps.js` |

At default settings the stepped run is byte-identical to the one-call driver. That contract, the per-step detail, hand-edit replay and the per-region editors are in [The Stepped Pipeline](./stepped-pipeline.md).

## rules.json extensions

A procgen-compiled `rules.json` is a standard rules file plus extra top-level keys. Three carry the world itself:

| Key | Purpose |
|-----|---------|
| `preset_sidecars` | Per player, per region: the **playable payload** — the serialised substrate world for that region (tile grids, platform geometry, prose templates, …) with its substrate id alongside. The substrate is chosen per region, so one world can carry several. This key is also how the runtime recognises a procgen world. |
| `procgen_metadata` | Per player (`{"<p>": block}`): generation metadata — source counts, the sphere tree, and enough structure to rebuild a stepped-pipeline envelope from a compiled file (`rebuildEnvelopeFromRulesJson`). A slot has an entry only when a producer wrote one. |
| `loop_costs` | Per player (`{"<p>": block}`): per-action mana costs for loop mode. A slot's entry turns loop mode on for that slot's world. Inside a block, `regions` maps a region name to a cost **object** (`moveCost`, `timeDrainPerSecond`, `xpEffect`), while `locations` maps a location name straight to a **number**. |

Five more appear in committed presets. The first three are per player too (`{"<p>": block}`, rules F2, 2026-10-05), so a second Seedling slot names its own atlas and wiring, and a `_P<n>` slice carries only its own. The runtime loader refuses a document-level block of any of the three by name (`initialization.js` `RETIRED_TOP_LEVEL_KEYS`):

| Key | Producer | Purpose |
|-----|----------|---------|
| `region_atlas` | `procgenPipeline/regionAtlasCompiler.js`; a substrate's `rulesJsonBlocks()` (via `buildRulesJson` or the APWorld Editor's initialise op, both under the slot) | Per player: which atlas the slot's graph was compiled from (`atlas_id`, `game`, optional `map_document`). The id ends in the atlas content hash, so a changed atlas visibly invalidates a stale preset. |
| `flash_panel` | `regionAtlasCompiler.js` (`FLASH_PANEL_WIRING`) and the exporter's Seedling handler (`exporter/games/unofficial/seedling.py`), both from `procgenPipeline/flashPanelWiring.json`; `tileMapAnalyzer/rulesExporter.js`, and the same substrate blocks | Per player: wiring that boots the recompiled original game (`config`, `wasm` or `swf`). The flash panel reads the loaded slot's block. |
| `provenance` | `regionAtlasCompiler.js`, from `options.provenance` | Per player, opaque: whatever the producing generator wants to record about its inputs. No rules.json is identity-stamped. |
| `preset_label` | `exporter/exporter.py` (`export_game_rules`' per-player loop), from each slot world's `preset_label` attribute | Per player (`{"<p>": label}`, rules F3, 2026-10-10): the slot's short label on its preset button. `preset_files.json` carries it as the slot's `games[i].label`; a one-slot folder's button shows it, a multi-slot folder's shows none. `is_vanilla` / `is_canonical` are per-player maps the same way. |
| `playerId` | `exporter/exporter.py` | The slot id of a player-specific export; absent from the combined multiworld document. |

The compile also states the slot's `assume_bidirectional_exits` — every back-exit inherits its forward exit's rule (a top-down world's further [ways back](./stepped-pipeline.md#locks-and-ways-back) carry their own) — but NOT as a top-level key: it lives in the slot's `exporter["<p>"]` block, where the AP exporter writes it too (rules F1, 2026-10-03). The strict schema rejects a top-level copy and the runtime loader refuses one by name; absent from the slot, the runtime auto-detects. A world_generator world carries the value back to its export as a class attribute.

All of these are declared in `frontend/schema/rules.schema.json`, with sidecar entries typed by `$defs/presetSidecarEntry` (`substrate` required; `playable_payload` opaque because it belongs to the substrate). The top level is strict (`additionalProperties: false`), so a producer that adds an undeclared top-level key fails schema validation.

Everything else — regions, exits, locations, items, access rules — is ordinary `rules.json`, so non-procgen consumers need no special handling.

## Runtime: playing a generated world

**procgenPlayer** (`frontend/modules/procgenPlayer/`) is a headless coordinator. It has no panel, but it is what makes a procgen `rules.json` playable:

1. On rules load it checks for `preset_sidecars[playerId]`. If there is none, it does nothing.
2. Otherwise it builds a **warehouse** (`procgenPlayerEngine.js`): for each sidecar entry it looks up the substrate in the registry and calls the entry's `deserializeWorld(playable_payload)`. A maze room's cells first get the items AP placed there, in a copy (`procgenCore/placedMazeItems.js`, which every view that plays or draws the loaded world uses); the loaded document keeps the rooms' own items.
3. As the player moves between regions it publishes the owning substrate's load event (`maze:loadRegion`, `flashSeedling:loadRegion`, …) with the deserialised world. The substrate's panel subscribes and renders the region.

**The start hop.** When the declared start region is called `Menu`, has exactly one exit and the *skip the menu* setting is on (`moduleSettings.menuPanel.skipMenu`, default `true`, owned by the [Menu panel](../../modules/menuPanel.md)), the player is moved straight to that exit's target. `menuPanelEngine.skipsStart` is the one rule; procgenPlayer publishes the hop for worlds it claims and the Menu panel for all others, so exactly one publisher acts per load. A start with several exits is a choice and is never skipped. Loop-mode resets return to the same place the load did.

Two systems sit on top:

- **Playback bot** (`frontend/modules/playbackBot/`) walks a recorded sphere log through the world. For each region it gets the substrate's `getPlaybackController()` from the registry and drives it directly, so each substrate implements its own "walk to X". See [Playback and Debugging](./playback-and-debugging.md).
- **Loop mode** (`frontend/modules/loops/`) is the idle-game layer: action queues, mana budgets, XP. It turns on when the loaded slot has a `loop_costs` entry. What each region offers in loop mode is declared by its substrate entry's `loopSupport`. See [Loop Recording and Block Modes](./loop-recording.md).

## Substrates at a glance

The registry has nine entries:

| id | Module | Load event | Notes |
|----|--------|-----------|-------|
| `maze` | `mazeRoom` | `maze:loadRegion` | Grid-room maze with biomes, hazards and an autopather. |
| `bounce` | `bounceDemo` | `bounce:loadRegion` | Vertical platformer with a physics-verified generator; reuses `flashSubstrate`'s panel code under its own identity. |
| `text_adventure` | `textAdventureSubstrateWrapper` | `textAdventure:loadRegion` | Iframe-hosted text adventure. |
| `cloudberry` | `cloudberryDemo` | `cloudberry:loadRegion` | Cloudberry Kingdom levels generated by the game's own generator ([cloudberry.md](./cloudberry.md)); like bounce, built on `flashSubstrate`. It replaced the runner substrate (deleted 2026-11-02). |
| `jta` | `jtaSubstrateWrapper` | `jta:loadRegion` | Journey to Ascension as a zone-based substrate. |
| `omsi` | `omsiSubstrateWrapper` | `omsi:loadRegion` | Idle Loops (the `omsi-loops` fork) as a loop-game substrate; requires loop mode. |
| `flash_seedling` | `flashPanel` | `flashSeedling:loadRegion` | A real room of the Seedling atlas as a pipeline region. |
| `flash_seedling_gen` | `flashPanel` | `flashSeedling:loadRegion` | A room built by the Seedling generator to the pipeline's spec. |
| `noiz2sa` | `noiz2saSubstrate` | `noiz2sa:loadRegion` | Noiz2sa, the BulletML shooter, as a substrate ([noiz2sa.md](./noiz2sa.md)). |

There is no generic `flash` entry (⚖ the user, 2026-10-18: it "isn't really a substrate"). `flashSubstrate/` keeps the `createFlashSubstrateEntry` factory and the iframe machinery that the Seedling, bounce, Noiz2sa and Cloudberry entries are built on; see [Flash Substrate](./flash.md).

The entry contract and the generated capability matrix are in [Substrate Registry Reference](./substrate-registry.md#capability-matrix). `shared/` is a git submodule, so `git log` and `git blame` on the registry must run inside it.

Which substrates are live depends on the launch mode: `frontend/modes.json` maps modes to `frontend/module-configs/modules*.json` variants, each enabling a different module set.

## The Python round-trip

A procgen `rules.json` goes through the standard toolchain with its extra keys preserved:

1. `python -m world_generator <rules.json>` creates a world package under `worlds/` and writes the extra keys to package files: `_worldgen_sidecars.json`, `_worldgen_procgen_metadata.json`, `_worldgen_loop_costs.json`, `_worldgen_flash_panel.json`, `_worldgen_region_atlas.json`, `_worldgen_discovery_mode.json` and `_worldgen_action_nodes.json` (`world_generator/generator.py`).
2. `python Generate.py` runs normal Archipelago generation for that world.
3. The exporter's base handler (`exporter/games/base/handler.py`, `preprocess_world_data` → `_inject_worldgen_*`) puts those files back as top-level keys of the new `rules.json`.

The result has real multiworld item distribution and still plays as a procgen world.

The package also ships `_worldgen_rules.json`, the source document with the built world's identity and no placement (an event location keeps its fixed event item; the source search's own fill, `procgen_metadata.action_logic.placements` and `.a6`, is removed here and from `_worldgen_procgen_metadata.json`). The world sends it in slot_data as `worldgen_rules`, within the per-player cap `rules_in_slot_data_max_kb` (default 1024 KB), so a client with no local copy of the rules can still play the room. The exporter does not copy it into the export. `world_generator/README.md` describes the envelope and the cap.

A world package is one slot's world, so each package file holds one block: the generator writes the source's entry for that player (and no file if there is none), and the handler merges each package's block under its exporting player, `export_data[KEY][str(player)]`. All three keys are in the exporter's `PLAYER_SPECIFIC_KEYS`, so a per-player (`_P<n>`) export carries only its own slot's entry. `test/test_export_player_slicing.py` checks this against a committed fixture.

**The handler re-injects a file because the package ships it, not because of the package's name.** A world_generator package need not carry the `_worldgen` module suffix: `worlds/seedling_playthrough` has none. Until 2026-10-14 the re-injection was gated on that suffix (`is_worldgen_world`), so this package's `_worldgen_sidecars.json` was skipped without a warning and its seed-1 export shipped `preset_sidecars: {}`. Every reader is a no-op when its file is absent, so an upstream world's export does not change. `is_worldgen_world` still gates the Rules.py helper preservation. `test/test_loop_costs_export_roundtrip.py` covers both halves: a package without the suffix is re-injected, and a package that ships no file is unchanged.

**The page blocks.** `flash_panel` (which game page the flash panel boots) and `region_atlas` (the atlas id and map document that the Seedling page and bot anchor on) are carried the same way. Without them, a Generate.py export of a Seedling world cannot drive the wasm game. `discovery_mode` (the world's Discovery-mode choice, `{"enabled": bool}`, written by the Procgen Pipeline's *Discovery mode* select) rides with them, and a slot without one writes no file. `action_nodes` (the slot's Action Nodes world: the block its runtime loads) rides with them too; without it a generated mystery case has its rules but no board to play. `test/test_action_nodes_roundtrip.py` covers it. The source's `provenance` is not carried, because it describes how the source document was made. `frontend/modules/flashPanel/seedlingPlaythroughExportLoad.test.js` checks the result on `seedling_playthrough`: the seed-1 export loads exactly as `AP_1` does (the same delivered set, placement table and bot map).

**The upstream Seedling world produces its block too (2026-10-15).** `worlds/seedling` is the unmodified upstream world, so it ships no package file. Its `flash_panel` comes from a fork-owned export handler instead: `exporter/games/unofficial/seedling.py` writes the slot's block from `frontend/modules/procgenPipeline/flashPanelWiring.json`, the same file `regionAtlasCompiler.js` compiles from. The handler is registered by the module name `seedling`, so no other world's export changes. The seed-1 `seedling` preset is therefore a plain `Generate.py` output; its block is no longer typed by hand. `seedling_playthrough`'s `_worldgen_flash_panel.json` stays a generated copy of `AP_1`'s block, because world_generator is game-agnostic. `scripts/procgen/check-worldgen-package-sidecars.mjs` holds every copy equal to the wiring file. It covers every Seedling `flash_panel` in a preset or a package file, and every package's page-block files against its presets.

**Package freshness.** A package under `worlds/` is generator output, so it goes stale when the generator changes and nobody regenerates it. Two alttp packages lagged `_worldgen_extra_attributes` for months. `scripts/data/worldgen-package-recipes.json` names each committed package's recipe: source rules.json, game name and canonical seed. The command is `scripts/lib/worldgen_recipe.py`'s, the same one `scripts/test/test-world-generator.py` runs. `test/test_worldgen_package_freshness.py` regenerates every package into a temp dir on push and fails on any differing file (`scripts/test/check-worldgen-package-freshness.py` is the CLI).

**The four-player fixture.** `frontend/presets/multiworld/AP_05594871498841892311/` (seed 4) is the round trip for four slots across two games: two `Procgen Maze WorldGen` (`worlds/procgen_maze_worldgen`) and two `Bounce Demo WorldGen` (`worlds/bounce_worldgen`). It is the committed document whose `preset_sidecars` carry more than one slot. The bounce package ships no metadata file, so slots 3 and 4 carry no `procgen_metadata`.

**Warning:** the preset folder is chosen by seed id alone, so a multi-game generation at seeds 1–3 overwrites the committed multiworld presets. Pick a free seed.

## Editing

Level and document editing are documented separately:

- [Procgen Editing Core](./editing-core.md) — the substrate-free edit core and editor view, the adapter contract, the `procgenCore/` rules.json and atlas toolkit, the op vocabularies, and the set-editor mount.
- [The Seedling Editor](./seedling-editor.md) — the Seedling room and level-set editors, the world editor over several set documents, and the `watch.html` EDIT arm.

## Bundles

The single `rules.json` is canonical and always loadable. A **bundle** is an optional ZIP whose members are documents this repo already writes, with no manifest (the documents describe themselves). The kinds are `BUNDLE_KINDS` in `frontend/modules/presets/documentBundle.js`:

| Kind | What it is | How it is recognised |
|------|------------|----------------------|
| `rules` | a `rules.json` | `schema_version` is 3 and `regions` is an object |
| `level-set` | a Seedling level set | `rooms` is an **array** (position is the id) |
| `overlay` | a set's rule/location overlay | an `overlay_id`, or `rooms` keyed **by index** |
| `region-atlas` | a region atlas | an `atlas_id` and `regions[].region_id` |
| `region-library` | a region library | a `library_id` and an `entries` array |
| `world` | several set documents, their overlays and the crossings between them | a `parts` object and a `links` array; an optional `part_order` says which part comes first, else the order of the keys |

`classifyDocument` is the one classifier: the Seedling page's LOAD box (`sniffLoadBox` in `watchViewer.js`) delegates to it, and the kind comes from the document, never from the entry name. `writeBundle` is deterministic: fixed entry order by kind, a fixed mtime (`BUNDLE_MTIME`), and the rules member written through `stringifyRulesJson`.

Two members of one kind are refused, since the bundle would not say which one is meant. A `.chunks.json` member is refused because chunking is a delivery format, not an authored document. An unrecognised member is listed in `notes` rather than silently dropped.

Bundles are written by `#editDownloadBundle` on `watch.html` and by `export-seedling-level-set.mjs --bundle`, and read by `#editLoadFile` (which sniffs the first two bytes: `50 4b` for zip, `1f 8b` for gzip) and by the main app's preset file input, which loads the `rules` member.

JSZip is injected rather than imported: `frontend/libs/jszip/jszip.min.js` is a vendored UMD script, which a page loads with `loadJSZipBrowser` and node evaluates with `scripts/procgen/loadJSZipNode.mjs`. `createRequire` cannot load it because the root `package.json` is `"type": "module"`.

## Minify, and gzip

`stringifyRulesJson(doc, {indent})` takes an indent, set in one place per side:

- **Frontend** — the `rulesJson.indent` setting (declared in `documentBundle.js`, registered by `app/core/coreSettingsSchemas.js`). `watch.html`'s `#editMinify` box sets it for that page.
- **Python** — `json_tools.rules_json_indent`, read by `exporter.py`'s writer.

The default is 2, the indentation of the committed presets. `test/test_rules_json_writer_agreement.py` checks that the JavaScript and Python writers produce the same bytes for every committed preset.

**Note:** Python's `json.dumps(obj, indent=0)` is not minified — it still emits a newline before every element — while JavaScript's `JSON.stringify(obj, null, 0)` is. The exporter maps 0 to `separators=(',', ':')` so both writers agree on what "minify" means.

**Gzip** is a loader feature. `gunzipIfNeeded` sniffs the `1f 8b` magic bytes, never the file name or a `content-encoding` header, because the browser has already decoded a wire-gzipped response. It uses the native `DecompressionStream`. No committed preset is gzipped: GitHub Pages already compresses on the wire, so this exists only for `.json.gz` files someone else provides.

## Determinism and verification

- **Seeded rng everywhere.** All generation randomness comes from `createRng(seed)` (`frontend/modules/shared/rng.js`, mulberry32 with `getState`/`setState` for step-boundary snapshots).
- **The sphere plan is an oracle.** In sphere-growth mode, the compile step recomputes the item spheres of the built world and compares them to the plan; the CLI exits non-zero on a mismatch.
- **Headless CLI.** Everything the panel does can run in Node under `scripts/procgen/`: dump scripts per driver, per-step drivers and byte-identity checks. See [scripts/procgen/README.md](../../../../scripts/procgen/README.md).
- **In-app round trip.** `scripts/procgen/check-bounce-embed.mjs` drives a generated bounce world through the real frontend with Playwright, from first check to victory.

## Related documentation

- [Procgen Editing Core](./editing-core.md) · [The Seedling Editor](./seedling-editor.md)
- [Loops feature](../../features/loops.md) — loop mode from the user side
- [Module System](../guides/module-system.md) — how frontend modules register
- [World Generator](../guides/world-generator.md) — JSON → Python world conversion
- [Headless procgen scripts](../../../../scripts/procgen/README.md) — CLI reference
