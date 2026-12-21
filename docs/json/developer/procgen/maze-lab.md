# The Maze Lab Page

The maze lab page (`frontend/modules/mazeRoom/lab.html`) is a standalone static page that generates, edits, solves and hand-drives maze levels from URL parameters alone, and edits region libraries and worlds. It is the maze's counterpart of Seedling's `seedlingDemo/watch.html`, and it also runs inside the frontend in a Golden Layout panel.

The page needs no frontend and no eventBus. What it shares with `watch.html` lives in `frontend/modules/procgenCore/` (`urlParams.js`, `labView.js`, `paletteRoster.js`, `pageLifetime.js`, `setEditorView.js`). The engine, procgen binding, area graph and elements it exercises are described in [Maze Substrate](./maze.md).

## Running it

```
python -m http.server 8000        # from the repo root
http://localhost:8000/frontend/modules/mazeRoom/lab.html?seed=3&count=4&run=1
```

| File (`mazeRoom/`) | Role |
|---|---|
| `lab.html` | The page |
| `mazeLab.js` | Headless half: URL reader/writer (`readLabParams` / `writeLabParams`), the modes' logic, the payload |
| `mazeLabView.js` | DOM half |
| `mazeLabWalk.js` | The manual mode's walk session |
| `mazeSetLab.js` | The set mode's maze bindings (no DOM) |
| `mazeLabBridge.js` | The in-frame bridge, loaded only when hosted |
| `mazeEditAdapter.js` | The maze as an `editCore` adapter |

## The edit session

Edits go through `mazeEditAdapter.js`, which describes the maze in the terms the shared edit core asks for (see [Architecture](./architecture.md)). That gives the maze a base-plus-ops identity, grouped strokes, rectangle copy/paste and flood fill. The ops are the editor's `EDIT_OPS`, applied with `mazeRoomEditor.applyEditOp`; equality is `procgenMaze.worldsEqual`.

`mazeLab.openEditSession` opens a session on the page state; `projectSession` is the one writer of `record`, `edits` and `certified` back onto the state; `certifyInto` is the one bridge from the oracle's verdict. A state carries `baseRecord` (what the ladder, a directive or a load produced), and `record` is the fold of the edits over it.

**There is no world stack.** Undo is the fold over a shorter edit list, so undoing gives a level byte-identical to one that never had the edit. A drag, a paste and a flood are each one grouped entry and one undo; `editCore.describeOps` prints the count, e.g. `1 manual edit(s) (1 group of 3)`.

**Warning:** a pasted `setButton` keeps its resolved index and the engine allows duplicates, so a copied gadget gives two cells the same door; and a paste that carries the entrance moves it. The page counts both in a clip and says so before the paste lands.

A loaded payload is taken as it stands: it is its own base with no edit list, since its `level` already has the edits applied.

### An edit that would make a room the lab can't open again

Such an edit is refused when it is made, in the `edit` mode and in a set's open room alike (⚖ the maintainer 2026-12-20). `mazePressRefusal.js` is the maze adapter's `pressRefusal` ([Editing core](./editing-core.md)): after a finished press it asks the loader of the place the room belongs to about the room's own save: the single-room page's (`deserializeMazeLevel`), or a set's (`deserializeMazeWorldWithKinds`, which also opens a room with no exit yet). Only a new failure refuses: a room that already did not load takes every press, so it can be repaired. The status line says one of five sentences, in this order when a press has several causes. A cause is named only when this press made it.

| Cause | Sentence |
|---|---|
| Arrow traps and traps that pull in one room | An arrow trap can't be in the same room as a trap that pulls you in. |
| The trap's own tile became a wall | The trap at (6,12) pulls you in, so its tile can't become a wall. |
| An exit on a tile it pulls from | The trap at (6,12) pulls you in from this tile, so it can't be an exit. |
| Two traps take one step, onto a floor tile | Two traps would pull you in from the same step onto (5,2). |
| Anything else the loader refuses (its reason goes to the browser console) | The lab could not open this room again after this edit, so the edit was refused. |

For a paste, fill, move or stroke the sentence ends with "Nothing was changed."; the group is judged by the room it ends in, so a broken step in its middle is allowed. Undo, redo, `?gen=` and opening `edit` on a state with edits replay without asking (`createEditSession`'s `edits`), so an old list such as "arrow trap placed, then erased" still opens.

**Known limit.** ATTEMPT, in the `generate` mode, adds a template to the room on screen without going through the session, so it is not checked. In a loaded room with a trap that pulls it can put a wall on the trap's tile and report the template as KEPT; that room does not load again.

Tests: `mazePressRefusal.test.js` (the sentences, replay, and a seeded walk of the lab's own presses) and `procgenCore/editCorePressRefusal.test.js`.

### What LOAD accepts

`mazeLab.levelOfPayload` decides which object in a loaded document is the level, by its shape:

| Document | The level |
|---|---|
| A lab payload (the save box, a download) | its `level` object |
| A `rules.json` preset sidecar, `{substrate: "maze", playable_payload}` (a Seedling-converted room, for example) | its `playable_payload`. A sidecar of another substrate is refused by name. |
| A sidecar's bare `playable_payload`, or a `generate-maze-level --json` level | the document itself. A converted room's `level` field is its Seedling level number, not a level object. |
| A sidecar with no room, `{substrate: "maze", shared_world: "<level world>"}` | none: it is a region of a shared level world, and the refusal names the world whose sidecar carries the room. |

A converted room keeps the entity fields only the engine reads (arrow traps, entry gates, block sinks, block kinds, pulls, pulsers). When a payload carries any of them, `procgenMaze.deserializeMazeLevel` reads them through the engine's own `deserializeMazeWorld`; a payload with none takes the old path unchanged. The save writes them back through `serializeMazeEntities`, so save → load → save is a fixed point for every room of `seedling_playthrough_maze` (`mazeConvertedLoad.test.js`). `obstacleLib` entries ride through as they are. The room draws with its traps, and its wires are drawn over it (see The link wires, below).

### Opening a preset room

`lab.html?source=edit&preset=<preset id>&region=<region name>` opens one room of a committed preset. `mazeLabPreset.openPresetRegion` fetches `presets/preset_files.json`, then the preset's rules file, picks `preset_sidecars[player][region]` and hands it to `loadPayload`, so the room arrives as LOAD would give it (traps included). The same route is in the save/load area: type a preset and a region and press **Open**.

- `?preset=` is a key of `preset_files.json`. A preset with several folders is named `<id>/<folder>`. The folder's rules file is its one `*_rules.json`; a per-player `_P<n>_rules.json` slice is not it.
- `?region=` is a region of exactly one player's `preset_sidecars`. A region with a room (`playable_payload`) opens that room.
- A region with no room of its own (`{substrate: "maze", shared_world: "<level world>"}`) opens the one room whose `playable_payload.shared_world.regions` lists it, and the status line names the region, its world and the room. In `seedling_playthrough_maze` every one of those regions is listed by exactly one room.
- Refused by name on the status line, with no level drawn: a preset or folder the index does not have, a folder without exactly one rules file, a preset with no `preset_sidecars`, an unknown region, a region in two players' sidecars, a sidecar of another substrate, a room-less region listed by no room or by several, and a fetch that fails (naming the document).

The lab names no preset: everything is read off the two documents (`mazeConvertedLink.test.js`; `check-maze-lab` CLAIM 24).

The Seedling editor builds these links for the room it holds (*The maze lab link* in the Seedling editor page); nothing in the lab changes for them.

**Back to the Seedling editor.** A room opened this way that was converted from a Seedling level shows, under the identity line, **open level N in the Seedling editor ↗**: a new-tab link to `seedlingDemo/watch.html?source=edit&level=N`, the Seedling editor's own launch URL. `mazeRoom/mazeSeedlingLink.js` decides it from the room's own documents and names no preset: the room's `playable_payload.level` is an integer, and its preset's `region_atlas[player].map_document` is the map the Seedling editor reads. The rules are the ones the link already fetched, so the link costs no request.

- A room-less region opens its shared world's room, so the link names that room's level (the whole level), and the note says so.
- A level split across several maze rooms (level 94 has 2 in `seedling_playthrough_maze`; level 0 has 6 in `seedling_atlas_maze`): every one links to the same level, and the note says how many share it.
- An edited room still links, to the ORIGINAL level; the note says the maze edits are not carried over.
- The page's own save box, copied from a room that links and pasted into LOAD, links to the same level. For such a room the save box carries `converted_from: {map_document, level, edits}`: the map its preset's rules declared, the level, and the maze edits made before the copy. LOAD keeps the block, and the same map test decides. Edits keep the block; a directive or a ladder step makes a new base, and the block is dropped with it.
- A pasted bare sidecar (copied out of a `rules.json`) carries its level number but nothing that names its map, so it shows the reason instead of a link. So does a hand-edited `converted_from` that names another map. A malformed block is ignored. There is no fallback to the default map: a paste that does not name its map never links. A generated maze, a SET-arm room and every preset room without an integer `level` show nothing, and their save boxes have no `converted_from`.

All 126 converted rooms link (116 in `seedling_playthrough_maze`, 10 in `seedling_atlas_maze`), and every level they name is a level of the Seedling map (`mazeSeedlingLink.test.js`; `check-maze-lab` CLAIM 26).

### The wall maze

The Generate panel's **WALL MAZE** line, and `?wallmaze=`, run the stand-alone wall generator that the Maze Room panel's Generator section used to run (the lab is its only UI now): `mazeRoomEngine.generateMaze` with that section's arguments (biome, seed, width, height, and the two `random_walls` budgets `maxIterations` and `stallLimit`, listed once in `mazeLab.WALL_MAZE_KNOBS`; an empty box is the generator's default). The room is the one that section's Generate built, with its gate, key and corner entrance and exit. It arrives through `loadPayload` and opens in EDIT, UNCERTIFIED until SOLVE. The identity line carries the generator's stats line (`wallMazeStatsLine`, in the words the panel's stats line used), and the save box carries a `wall_maze` block (the recipe and the stats) that LOAD keeps; a payload with edits loads without it.

**`?wallmaze=` is not `?skeleton=`.** Both take the same biome ids, but `?skeleton=` is the room the constructive ladder starts from (`carveSkeleton`: the goal is drawn from the room stream, with no gate and no budgets, and the ladder builds on it), while `?wallmaze=` is the whole wall generator and no ladder runs. The same seed and id give two different rooms. There is no `?gen=` for a wall maze: the URL is its reproduction (`mazeLab.test.js`; `check-maze-lab` CLAIM 27).

### The link wires

In the `edit` mode (and on a room opened in the set mode) the editor overlay draws the room's token wires: an arrow from each presser to each responder of the same token. `mazeRoom/mazeLinks.js` reads them from the room, using the token fields and nothing else:

| Role | Entity | Field |
|---|---|---|
| Presser | a button (a latching button when its entry has `latch`) | `buttonLib[id].holds` |
| Presser | a rope or light pole | `obstacleLib[id].activates` |
| Responder | a door | a one-item `clear_set` naming the token, or a `clear_rule` that is exactly `Has(token)` |
| Responder | an arrow trap | `trapLib[id].active` |
| Responder | a pulser | `pulsers[].token` |

A token is a group only when a presser, a trap or a pulser names it. A rope or pole is its own presser and responder, so it gets no arrow to itself. A dangling member has a highlighted X over its cell, labelled with its token: a presser whose token drives nothing in this room, or a responder nothing in this room presses. The line under the canvas counts the groups and names every dangling token. The **links** checkbox beside it (on by default, like the Seedling editor's) hides the wires. It writes nothing: the edit list and the save box are the same with the wires on or off.

The overlay does not draw these, because they are rules, not wires:

- block ↔ button: any block on any button presses it;
- key ↔ door: a key opens every door of its colour;
- cross-room events: a press in one room that opens something in another is an AP event item, not a wire.

Only the Seedling-converted preset `seedling_playthrough_maze` has wires: 33 groups with 76 members over its 116 rooms, and 13 of those groups are dangling. Their tokens drive things the maze has no counterpart for. Generated and hand-made mazes have none, and their line says so. A room-less region opens its whole level world's room, so the overlay shows the wiring of every region in that world (`mazeLinks.test.js`; `check-maze-lab` CLAIM 25).

### The edit tools

The `edit` mode's tool buttons are the view's command table, in its order. FILL, CLEAR and MOVE are the shared rectangle tools (see [Editing core](./editing-core.md)); the maze lab names them in `mazeRoom/mazeEditTools.js`.

| Tool | Key | What it does on the maze |
|---|---|---|
| BRUSH | `b` | Applies the palette entry to the clicked cell; a drag is one grouped edit. |
| RECT (copy) | `r` | Two clicks copy a rectangle to the clip. A copy is not an edit. |
| PASTE | `p` | Writes the clip at the clicked cell as one group. The two checkboxes paste only the tiles or only the entities. |
| FLOOD | `f` | Repaints the clicked cell's 4-connected component with the palette's tile (floor or wall). |
| FILL a rectangle | `l` | Two clicks paint the rectangle with the palette's tile (floor or wall), as one group. Any other palette entry refuses: entities are placed one cell at a time with the brush. |
| CLEAR a rectangle | `x` | Two clicks empty the rectangle, as one group. The CLEAR select picks everything, `tile` only or `entity` only. A cleared entity is removed with `clearEntity`; a cleared tile is a wall turned to floor, since every maze cell has a tile. The entrance stays: there must always be one. A rectangle with nothing to clear refuses. |
| MOVE the selection | `m` | One click moves the RECT selection there as one group: the source is cleared and the clip pasted (with the paste checkboxes). The entrance moves with a selection that holds it. A second move of the same selection, or a move onto its own source, refuses. |
| Escape | `Escape` | Clears the armed tool. |

`Ctrl/Cmd+Z` undoes and `Ctrl/Cmd+Shift+Z` or `Ctrl/Cmd+Y` redoes; FILL, CLEAR and MOVE are each one undo. Each tool is refused as a whole by the maze's own rules: a wall over an occupied cell, a wall or an item on an exit, a wall on the entrance. The status line gives the refusal.

The maze lab has no REPLACE paste mode. The maze's paste already empties a cell's entities before writing the clip's, and always writes the tile, so a REPLACE paste would give the same world as an ADD paste.

## The five modes

`?source=` switches modes in place. Each switch starts a new page lifetime (`procgenCore/pageLifetime.js`), so the mode being left drops its listeners. The values are `mazeLab.SOURCES`; an unknown value refuses and lists them.

| Mode | What it does |
|---|---|
| `generate` (default) | Runs the procgen loop. STEP places one template and re-solves; RUN-ALL runs to the target or saturation. The pane shows every attempt's outcome (`KEPT` / `REVERTED` / `NO_ANCHOR` / `ILLEGAL_PLACEMENT`) and the oracle's refusal verbatim. Unticking a template family restricts the roster; ATTEMPT on a row runs one directed attempt. |
| `edit` | The editor palette (floor, wall, entrance, item, obstacle, block, flag, erase), the exit, entry-gate, strike, button, door, lock, arrow trap, pulser and block-sink tools (F3 to F6, below), plus brush, rectangle copy, paste, flood, fill, clear and move from `procgenCore/editorView.js`; see [The edit tools](#the-edit-tools). Every edit lands on a clone. |
| `solve` | `mazeOracle` on the world on screen: `SOLVED` / `REFUSED` / `BUDGET_EXHAUSTED` with the reason. The plan can be stepped. |
| `manual` | Drive the player by keyboard; see [The manual arm](#the-manual-arm-sourcemanual). |
| `set` | Edit a region library or a world; see [The set arm](#the-set-arm-sourceset). |

`generate` is the default (unlike `watch.html`) because a maze solve takes milliseconds. A step-*k* level is exactly `generate-maze-level.mjs --seed=S --count=k`, because it is the same call.

## Identity and certification

The URL carries a run somebody could type, not manual edits. An edited level's identity is its **payload** (`?gen=`, the save box, or download/upload), and the identity line says so:

```
seed 3 · maze-v1 · 11x11 · step 4, then 2 manual edit(s)  ·  palette: maze-v1 …
UNCERTIFIED — nothing has solved the world now on screen  ·
⚠ the URL is NOT a reproduction after edits — the PAYLOAD is
```

**Editing never bypasses the oracle.** Any edit that changes the world drops certification until SOLVE gives a new verdict. An edit that was refused or changed nothing is not counted: `applyEdit` compares the serialized worlds. A loaded payload is uncertified whatever the file claims.

`certified` is a tri-state shared with Seedling: `null` means nobody has asked, `true` / `false` are the oracle's answer, and `false` comes only from a refused solve.

## The URL grammar

The per-parameter table for both lab pages (reader, writer, default, and whether the writer writes or deletes each at its default) is generated from the code on **[the reference page](https://peerinfinity.github.io/Archipelago-CC/modules/procgenDocs/reference.html#section-url)** (`frontend/modules/procgenDocs/reference.html`, data `procgenDocs/generated/urlGrammar.js`, by [`generate-procgen-reference.mjs`](../../../../scripts/procgen/generate-procgen-reference.mjs)). Do not copy it here. The general rule: absent means the default, and the writer deletes a parameter at its default and rewrites the rest in place.

**A URL names launch parameters; the payload carries construction.** `?directed=` is retired and refuses by name. `?gen=` and the host's `procgenLab:load` replay the ladder, then `payload.directives`, then `payload.edits`, through the same functions a button press uses (`applyDirective`, `applyEditOp`). An edit is a closed op (`{op: 'setTile' | 'setEntrance' | 'setItem' | 'setObstacle' | 'setBlock' | 'setButton' | 'setFlag' | 'clearEntity', x, y, id?, index?, tile?}`) with every allocated index resolved, so an edited payload reproduces exactly.

What the maze-specific parameters are for:

| Parameter | Purpose |
|---|---|
| `?width=` / `?height=` | Room size (default `MAZE_DEFAULTS`, 11×11). Small rooms are how the REVERTED and SATURATED panes are reached: `?width=5&height=5&count=12&run=1`. |
| `?expansions=` | The BFS node cap; not `?tickbudget=`, which is Seedling's tick budget. `?expansions=1` reaches `BUDGET_EXHAUSTED` on purpose. |
| `?biome=` | The pass-2 palette (`maze-v1`), not a wall backend. |
| `?skeleton=<kind>[;k=v]` | Skeleton kind and knobs ([Kind parameters](./maze.md#kind-parameters)); absent means `empty`. Changing it resets the ladder. `?seed=3&count=3&skeleton=winding&run=1` |
| `?areas=` / `?require=` | Area graph and require directive ([The area graph](./maze.md#the-area-graph)). `?seed=1&width=15&height=15&skeleton=rooms&areas=1&require=K0&count=2&run=1`; `?areas=1&require=K1` shows a refusal. |
| `?elements=` | The pass-1 element ([The first element](./maze.md#the-first-element)). Its writer keeps a named parameter even at its default, since named and drawn parameters are different runs. `?seed=2&width=15&height=15&skeleton=rooms&areas=1&elements=guard;len=2;turns=1&count=2&run=1` |
| `?library=` / `?world=` | Open a region library or a world bundle in the set mode. |
| `?room=<n>` | Open room *n* of the held library (navigation, not a load); copied forward so a reload re-opens it. |
| `?preset=<id>&region=<name>` | Open one room of a committed preset (see *Opening a preset room* above). Both or neither, and never with `?gen=`. Kept on the bar while that room is on screen, so a reload re-opens it; deleted once a press or a LOAD replaces it. |
| `?wallmaze=<biome>[;maxIterations=N][;stallLimit=N]` | Open a wall maze (see *The wall maze* below), with `?seed=`/`?width=`/`?height=`. Never with `?gen=` or `?preset=`. Kept on the bar while that room is on screen; deleted once a press or a LOAD replaces it. `?wallmaze=rooms&seed=3&width=16&height=12` |

## `drawWorld`'s `view` contract

The canvas draw is `drawWorld(ctx, world, view)` in `mazeRoom/mazeRoomRender.js`, shared by the panel and the page. **`view` is the whole input**: every field in `VIEW_FIELDS` is required and `assertView` refuses a missing one by name rather than defaulting it. `null` means "I have no such thing".

| Field | Meaning; what `null` means |
|---|---|
| `tilePx` | Tile side in canvas pixels; the caller sizes the canvas |
| `playerPos` | `{x,y}`, or `null` for no player |
| `inventory` | `Set`; decides whether a door reads cleared and (outside playback) whether an item is still shown |
| `isPlayback` | Playback tracks pickups per location, dev flow by inventory |
| `checkedLocations` | `Set`; playback's per-location pickups |
| `ruleEvaluator` | `(rule) => boolean`, or `null` for the library's local evaluator |
| `fogEnabled` | boolean |
| `isTileVisible` | `(x,y) => boolean`, used only with fog |
| `seenTiles` | `Set` of `"x,y"`, or `null` for full blackout |
| `isExitVisible` / `isLocationVisible` | Discovery filters (playback only) |
| `isConsumableCollected` | `(x,y) => boolean`, or `null` when nothing tracks them |
| `tileArt` | `{art, images}` from a world's content stack: the things `mazeTileArt.MAZE_ART_KEYS` keys are drawn from the pack, the rest as with `null`. Ignored under `seedlingSkin`. See [Tile art from a content pack](./maze.md#tile-art-from-a-content-pack-mazetileartjs) |

`plainView({tilePx})` turns every filter off. `mazeRoomRender.test.js` runs in node without a canvas, so it compares an ordered draw-op log recorded by `drawOpRecorder.js`, which throws on any member it does not model.

## Plan stepping and the element overlay

`mazeLab.planFrames(state, solved)` replays the oracle's plan through the engine's `step` and returns one frame per position (player cell, `turn`, `state.blocks`, and the entry that produced it). ⏮ / ◀ STEP / STEP ▶ / ▶ PLAY, a scrub slider and the input strip walk the frames; a HUD prints `frame i/n · turn · player · inventory · blocks · input`, and the readout publishes the same frame (`shownFrame()`). Scrub, strip and play rate are view settings, not in the URL.

`planFrames` is `framesForActions(state, solved.plan.map(moveEntry))`. `framesForActions` takes shared `actionQueue` entries, expands `loops`, starts from `procgenMaze.startStateFor` (the oracle's start state) and steps through `mazeQueueExecutor.executeMazeEntry`, the executor the panel uses — so an oracle plan and a hand walk are the same array with a different `author`. A walk that does not replay returns `null`, except that an entry stamped `params.refused` counts as a completion and repeats the previous frame.

`?elements=` draws the gadget with `mazeElementOverlay.drawElementOverlay(ctx, model.elements, {tilePx, layer, blocks})`, after `drawWorld` and the area overlay. It is separate from `drawWorld` because the block moves: the frame's `state.blocks` is passed in, so the block visibly reaches its button and the button fills. It draws the site outline, the connector tunnel, block, button, guard door, flag and port stubs, with ids named once in the legend. A refused element prints the reason and still shows the carved level; `guard;len=2;turns=1` at 15×15 is the friendliest demo.

The edit palette's block and flag write the library entries the mechanism needs, with ids from `procgenCore/elements.guardIdsFor` / `flagIdFor`, so a hand-built gadget matches a generated one. The Maze Room panel's Edit mode also has the older button brush, which registers its `door_A{n}`; the lab's palettes have the Button tool instead (F5, below).

## The area-graph overlay

`mazeAreaOverlay.drawAreaOverlay(ctx, model.areas, {tilePx, layer})` draws the graph after `drawWorld`. It is a separate overlay because the graph belongs to the generator's model, which the panel does not have. LAYER ▶ steps through cumulative layers:

| Layer | Adds |
|---|---|
| `off` | Nothing |
| `partition` | Each area shaded; synthetic entrance/goal areas outlined dashed |
| `locks` | Shading by key level, borders on door cells, `graphify` edges dashed between centroids |
| `keys` | Key cells ringed, solution path through the centroids |
| `all` | Everything |

The layer is a view setting and does not reset the ladder; changing `?areas=` or `?require=` does. Symbols are named once in the legend. A refused graph prints the reason and shows the carved level; a refused directive shows no level and no payload. At 11×11 with two keys most seeds refuse.

## The manual arm (`?source=manual`)

Arrows or WASD move and SPACE waits. **One key press is one shared `actionQueue` entry** (`mazeKeys.KEY_MAP`), appended to a live `ActionQueue` and executed at once by `executeMazeEntry`. The engine is turn-based, so there is no pacer or held-key state. Keys are bound on `window` under the mode's lifetime and call `preventDefault` only on bound keys while a session is started.

`mazeLabWalk.createWalkSession(state)` holds the non-DOM logic: it starts from `startStateFor`, pushes one `mazeLab.frameOf` per entry into the frame list the SOLVE controls read, and asks the oracle's own `goalPred` whether the walk arrived.

**A walk is a loops recording**: the loops `SavedQueue` envelope plus an additive `lab` block.

```json
{ "substrate": "maze", "format": "actionQueue/1", "regionName": null,
  "arrivalExitId": "entrance", "departureExitId": "goal",
  "actions": [{"actionType":"move","actionId":"S","substrate":"maze","loops":3}],
  "locationsChecked": [], "itemsPickedUp": [],
  "manaAtEntry": 0, "manaAtExit": 0, "manaMin": 0, "name": "lab: entrance→goal",
  "lab": { "generator": "frontend/modules/mazeRoom/lab.html",
           "payload": { "…the level's own labPayload…": true },
           "author": "hand", "reachedGoal": true, "refused": 1 } }
```

So a lab walk and a region visit are the same kind of document; SOLVE writes it with `author: "oracle"`.

- **A refused press is kept**, marked `params: {refused: true}`, because it still passes a turn for hazards. Its sentence is the engine's [`whyBlocked`](./maze.md#whyblocked--why-the-engine-refused-in-one-place).
- **LOAD** validates each action (`validateEntry`), loads the level (`loadPayload`, uncertified), checks the recording's preconditions, then replays with `framesForActions`. A walk the level will not take refuses at the turn index — *"input 1 (move (S)) is illegal on this level — move S blocked: wall at (1,1)"* — and nothing partial is drawn.
- **STOP** folds the walk into the envelope and replays it to check the round trip. There is no undo (`ActionQueue.removeAt` refuses the done region); RESTART re-opens the session. Switching modes keeps a stopped walk in its box and loses an unstopped one.
- **A hand walk that reaches the goal is a witness, not a certification**: the identity line says so and `certified` is unchanged. If the oracle refused the level and a hand walk still reaches the goal, the page prints `⛔ SEAM: …` in red.

### Recording preconditions

Every maze recording, the lab's and the panel's, may carry two top-level fields stamped by `mazeQueueExecutor.stampRecordingPreconditions` and checked before step 0 by `refuseReplayPreconditions`:

| Field | Content | On mismatch |
|---|---|---|
| `worldDigest` | `mazeWorldDigest`: 8-hex `fnv1a32` of the serialized level | Refuses: made on a different level. For a lab walk, that means `lab.payload.level` was edited after recording, and the message says so. |
| `requires` | Item ids the walk needed to pass obstacles (`deriveRequires`), minus those it picked up | Refuses naming every missing id. Button tokens are excluded; a recording crossing a `rule`-typed gate carries no `requires`. |

Both are optional; without them the replay's own step refusal is the safety net. See [Loop Recording and Block Modes](./loop-recording.md) for the panel's side.

## The set arm (`?source=set`)

The set mode edits a **region library** — a positionally addressed list of interchangeable maze rooms — through `procgenCore/setEditorView.mountSetEditor`, the same mount `watch.html` uses for Seedling. The strip, CONNECT gesture, rooms table, forms, rule box, REPORT and downloads are shared; this page supplies the maze bindings (`mazeSetLab.js` over `mazeSetAdapter.js`).

A library is pasted into the mode's own box, uploaded (`.json`, or a `.zip` bundle), picked from the served index (packs whose `substrates` include `maze`), or fetched with `?library=<url>`.

- **The load box is `#labSetText`.** The level save box `#labText` is rewritten on every render and would overwrite a pasted library.
- **A fetch failure is fatal; a content failure is not.** A failed `?library=` fetch refuses by name; a validation failure (`validateRegionLibrary`) is shown in the load box and the page keeps working.
- **A room opens inside this mode**, not by switching to `edit` (see [Gotchas](./gotchas.md)). Closing it folds its edits into one `replace-room` op (`closeRoomSession`). A close that is refused says why on the status line (lab-maze-small-fixes; before, the sentence reached the browser console only): the room stays open with its edits and its undo, nothing is filed or sent to the host, and the whole error is in the console. The words are `mazeRoom/mazeCloseRefusal.js`'s, one sentence per reason. The catch is in the shared mount (`setEditorView`), so the Seedling set arm shows its own close's sentence too.
- **Interior exits.** A library entry lists its EDGE sides in `exit_sides` and counts its interior exits (`side: null`) in `interior_exits`, written only when there is one. `exit_sides` may be empty when `interior_exits` is set; an entry needs at least one exit of either kind, and only a tile (procedural) substrate may declare interior exits. `validateTileGridLibraryEntry` holds both fields to the payload, and both are derived (`set-room-field` refuses them). A Seedling-derived room opens **view-only** (F2's key, `mazeDerivedCopy.viewOnlyKindOf`; an editable copy of one is editable): the status line says so — *"… is derived from Seedling level N: the lab opens it VIEW-ONLY (edit the level in the Seedling editor, or press 'Make an editable copy')"*, or for a capture that names no level, that it can be copied only from its preset — and every edit, `set-room-field` and changed `replace-room` is refused by name with that sentence. An unedited close is a no-op, and overlay wiring to and from the room is allowed. On any room, `replace-room` refuses an edit that turns an edge exit into an interior one, or the reverse; a NEW interior exit is the Exit tool's (below). The generator's library sources skip such entries (no entry with interior exits fits a requested side set). Such a room — a Seedling-derived room, an editable copy of one, or a room with authored interior exits — does not export (⚖ the maintainer, "Refuse by name"; the sentence corrected at F2, ⚖ the maintainer Q3; the authored-room clause added at F3): the lab cannot yet derive rules for interior exits, so a rules file would be looser than the room. The REPORT's compile row names the room, `rules.json`, the bundle and the world downloads (all-maze too) are refused, and the writer's version is a won't-play draft, until interior-exit export lands. Every other set exports exactly as before.
- **Authored interior exits and entry gates (F3).** Beside the palette, in their own box (the browser rows enumerate the palette box), the lab has two tools (`mazeLabFeatureTools.js`), in the EDIT arm and in the set arm's open room. **Exit (interior)**: click an empty floor cell to place a new interior exit (`side: null`, the next free `exit_N`); click an interior exit to select it; with one selected, click an empty floor cell to move it (its `exit_id` is kept, so the set's links follow it); **Delete exit** deletes the selected one, except a room's only exit, which is refused: *"This is the room's only exit, so it can't be deleted. To move it, select it and click an empty floor tile."* Edge exits are not placed, moved, deleted or changed by any tool. **Entry gate**: a direction (*entering this cell moving* N/E/S/W) and a gate (one of the room's obstacle ids, or **one-way (no entry)** = `gate: null`); a click sets that cell's gate for the direction, and a click on a cell holding exactly that gate removes it. The tools build the editor's ops `setExit`, `clearExit`, `setEntryGate` and `clearEntryGate` (`mazeRoomEditor.EDIT_OPS`, 13), so undo, replay and every refusal are the editor's, each by name. After an exit or gate op the status line adds D3's exit-pocket sentence (⚠) when the edited room has a pocket; saves and play keep D3's own gate. An exit's target is the set's `connect` link (the arrival is the target room's linked exit); an EDIT-arm room has no targets until it is in a set. A room whose deleted exit is still linked is refused at its close, and the sentence names both ways out: undo the deletion, or **DISCONNECT the selected exit** with the room still open. The capture keeps an authored entry gate on a room without interior exits (`mazeLabCapture.authoredEntryGates`; before F3 it was dropped and the room exported looser), and a set's close marks an editable room that gains interior exits `maze_native: true` (`mazeDerivedCopy.NATIVE_MARKER`), so it stays editable instead of opening view-only; the mark gates editability only and no export, derivation or generation path reads it. Such a room is refused at export like any room with interior exits, and is never a generation candidate.
- **Breakable rocks, light poles, ropes, strike items and block kinds (F4; ⚖ the maintainer 3e17f274).** Five more tools in the same box (`mazeLabStrikeTools.js`), one armed at a time with F3's, with a form that follows the armed tool.
  - **Placing.** **Breakable rock**, **Light pole** and **Rope** need a strike item first: one the room already strikes with, one of its items, or a name typed through *Other item…*, and a key (Z, X, C, V or automatic). A click places one; with Rope, the next click on a neighbouring tile makes the same rope longer. A pole or rope sends a new signal, or one a trap or door of the room already waits for (a pulser's is not offered: the engine refuses a pulser lit by a rope or pole).
  - **Selecting.** A click on a placed one selects it. The form then edits its strike item and key for everything in the room that uses that strike, and the status line names them all.
  - **More than one strike item.** With a rock, pole or rope selected, **Add strike item** gives it one more, chosen in the empty row below its own, and **Remove strike item** beside an item takes that one away with its stances (not the last one). Either item then opens it.
  - **Strike stance.** With a rock or pole selected, a click on a tile says *the player strikes from here, facing that way*; the same click again removes it. `Strike item` picks which of the thing's items the stance is for (the first by default), and the arrows are that item's; with the other strike tools they are all of them. Stances are drawn as arrows while a strike tool is armed. With none left, it can be struck from any side.
  - **Block kind.** *Pushed by walking* or *Pushed by a strike*. The first kind in a room turns its plain blocks into walked ones, the plain Block brush then places walked ones, and they turn back when the last other kind goes.
  - **Erase** also removes the thing's own record, and its strike item when nothing else in the room uses it. Adding a feature and erasing it leaves the payload byte-equal. A copy gets a record and a signal of its own (its stances move with it); a move keeps both. What the lab makes carries no `event`, so it resets on each visit; a copy of a loaded one keeps the names it has.
  - **The code.** `mazeStrikeFeatures.js` holds the ops (`STRIKE_OPS`), every line and refusal (`STRIKE_TEXTS`) and `strikeFeatureProblem`, the check for what the engine's loader accepts silently (no strike item, a strike without an item name, a record under a tile it does not cover). It runs after each op and when a room closes. ⛔ An op replaces the shared libraries, never writes into them: `cloneWorld` shares them by reference, and the engine caches per library object.
  - **The export.** A strike item, a block or a button makes a room *priced* (the engine's item search); the status line warns when that can make the rules stricter (a gated entry gate) and when a press adds a reason to refuse the export. A rope or pole that carries a name (`event` or `opened_by`) may be open on arrival: if that arms a `while_active` trap or a pulser the room refuses (`carriedEventArms`), because its rules would be looser; a name the rules never ask for makes it stricter (`carriesUncredited`); otherwise it derives exactly. `MAZE_EXPORT_DERIVATION_VERSION` is 2 for this.
  - **A trap or pulser the player can set off (`tile-carried-arms`; ⚖ the maintainer 2026-12-16).** The same holds whatever carries the signal in: an item, a key, a strike item, or the event of an obstacle, a latching button or a one-sided lock, in this room or (an item) in any other room of the set. `carriedSignalNames` lists those names; with one, a `while_active` arrow trap or a pulser refuses (the table's `carried` condition), because the rules cannot say "and not holding X". A trap that a signal silences (`unless_active`) is never refused for this, nor is a signal only a press in the room makes. A room judged alone cannot see the other rooms' items, so it may say nothing where the whole export refuses. `MAZE_EXPORT_DERIVATION_VERSION` is 3 and `HAND_RULE_VERIFIER_VERSION` 2: the hand-rule check tries the same names, and a stamp is not trusted when another room's item adds one.
  - **A block that could be knocked through an opened door (`tile-forced-push`; ⚖ the maintainer 2026-12-16).** A strike and a pulse move a block only when the next cell is open, so an item that opens that cell can make a needed strike push the block away, and the exit is lost by holding more. `mazeForcedPush.knockedBlocks` finds such blocks without a search, and the table's `knocked` condition refuses `block_kind` for them. It errs stricter: doors count as open and other blocks are ignored. Two things are not counted: a strike that does nothing else (the player leaves it out), and a room's only block when all it can do is stand in the door (no pulser, no arrow trap, no button it could reach, and a door only items open). An event's name counts only when the set places an item of that name, because a maze-set export writes no event items. The lab's warning names each block by its starting tile. `MAZE_EXPORT_DERIVATION_VERSION` is 4 and `HAND_RULE_VERIFIER_VERSION` 3: the hand-rule check tries the items that open the door. Tests: `mazeForcedPush.test.js`.
  - Tests: `mazeStrikeFeatures.test.js` (ops, refusals, undo, copies, play), `mazeLabStrikeTools.test.js` (tools, texts, lines), `mazeStrikeDerivation.test.js` (the rules against the engine by explicit item lists, which `census()` cannot do for a name that is also a signal), and the in-app row `maze-lab-strike-rock`.
- **Buttons, doors, one-sided locks, arrow traps and pulsers (F5; ⚖ the maintainer 1f216e17, 51dff996, 2026-12-17; 4efacdbf, 2026-12-19).** Five more tools in the same box (`mazeLabMechanismTools.js`), one armed at a time with the others.
  - **Button.** *Held down* sends its signal while the player or a block is on it; *Stays down* keeps sending it until the player leaves the room. `Signal` is a new one, or one something in the room already uses. A click on a placed button selects it, and the form then changes that button. While something waits for its signal and nothing else sends it, the signal cannot be changed: erase the button and place it again. It replaces the older Button brush in the lab's two palettes; that op still replays, and rooms made with it open as before.
  - **Door.** Opens while the chosen signal is on: a button's, a rope's or pole's, or a one-sided lock's. It cannot be placed while nothing in the room sends one.
  - **One-sided lock.** Opens with an item, from one side, and then stays open from every side until the player leaves the room. It is two library records (`lock_N`, `lock_N_side`) and three entry gates, one for each other way in, written next to a wall too. Those gates are the lock's: the Entry gate tool neither offers nor changes them.
  - **Arrow trap.** Fires while the chosen signal is on, or unless it is. `Arrows fly` (N, E, S, W) gives its first lane: from the trap's own tile when that is open, else from the next one, up to the first wall. A click on a placed trap selects it; then a click on an open tile adds it to the lane or takes it out (the trap's own tile too), and `Arrows fly` draws the lane anew. A lane keeps at least one tile. Traps that share a library record get one of their own before a change (`trapLib` is split), so the others stay as they are.
  - **Pulser.** Stands on a wall and reaches open tiles, at first the ones beside it; with it selected, a click on an open tile adds or removes it. It listens only to a button that is held down or to a one-sided lock: never to a button that stays down, nor to a rope or light pole, whichever of the two is placed, changed or pasted last (the engine's loader refuses such a room). No tile may be in reach of two pulsers, and no pulse may push a block onto another tile in reach, or towards the tile another pulse pushes to. The wall under a pulser cannot be opened before the pulser is erased.
  - **A wall painted over a lane or reach tile** is allowed, and leaves the tile in the list: nothing is hit there, and opening the wall brings it back.
  - **Each visit starts afresh.** What these tools make carries no event of the game: a button's `latch` is empty, and a lock's name is marked `local`. A copy of a loaded one keeps the names it has.
  - **Erase** takes the thing's own records, and a lock's entry gates. Whatever listened to it stays, and the status line names it. A pasted button or lock gets records and a signal of its own, a pasted trap a record of its own with the same signal; a moved one keeps them. A trap whose sender is gone can still be changed.
  - **The code.** `mazeMechanisms.js` holds the ops (`MECHANISM_OPS`), the texts (`MECHANISM_TEXTS`) and `mechanismProblems`, the check for what the engine's loader accepts silently. A room is saved unless it has a problem it did not have when it was opened. ⛔ An op replaces the shared libraries and the gate map, never writes into them.
  - **The export.** A trap that fires while a lock is open, or a pulser that listens to one, refuses when an item opens that lock, directly or through another lock (`lockArmsSignal`): standing beside the lock with the item opens it, so the rules would promise a way that is shut. It reads the links and not the player's route, so it errs stricter. A lock's private name never reaches a rule (`rulesWithoutLocalNames`), its own entry gates add no note (`isOwnLockGate`), and old button and guard-door records that nothing in the room uses are not judged (`unusedGuardRecords`). The same names are tried by the hand-rule check (`lockOpeningNames`, through `carriedClosingNames`). In a room with no button, block or strike item, a pulser that listens to any one-sided lock refuses, also one that opens with nothing (`pulserWaitsForLock`): the rules there do not see the pulser. `MAZE_EXPORT_DERIVATION_VERSION` is 6 and `HAND_RULE_VERIFIER_VERSION` 4 for this.
  - **Generated worlds.** A room with a button, a lock, an arrow trap or a pulser is not placed in one, because the finished file would lose those parts (`mazeLostParts.js`). ⛔ Whoever makes the file keep them owes the export's own check (`exportVerdictsOf`) at placement first.
  - Tests: `mazeMechanisms.test.js` (ops, refusals, undo, copies, play), `mazeLabMechanismTools.test.js` (tools, texts, lines), `mazeMechanismExport.test.js` (rules against the engine), `mazeTrapsPulsers.test.js` (both of these tools, end to end), `mazeMechanismVisit.test.js` (each visit, and Reset Player, on the Maze Room panel), `mazeUnusedRecords.test.js`, `mazeMechanismPlacement.test.js`, and the in-app rows `maze-lab-mechanism-tools` and `maze-lab-trap-pulser-tools`.
- **Places where blocks sink (F6; ⚖ the maintainer 2817a95a, 2026-12-20).** One more tool in the same box, *Place where blocks sink* (`mazeLabHazardTools.js`; op `toggleSink`, `mazeHazardFeatures.js`). A click makes a tile such a place, a second click takes it back. A block pushed there is gone until the player leaves the room or resets it; one placed there later stays until it is pushed away.
  - **Where.** On floor, on a wall and under a door. Not on an exit, the entrance, an item, a button, a block or a trap. The tile keeps what it is for the player: a wall stays a wall.
  - **Erase** takes the thing on the tile first and the place with the next press (also in the Maze Room panel's editor). Copy, paste and move carry it. Clear empties the tile at once.
  - **The marker.** A dark blue square with a light blue edge and an arrow down (`mazeRoomRender.drawBlockSink`). The plain view draws it on every such tile: in the Maze Room panel, on the maps that show several rooms and on both lab pages. With Seedling graphics on nothing is added, because the level's own drawing shows water, lava or a pit there. Something standing on the tile hides the marker: a block wholly, an item, a pulser or the player for the most part, a button or an arrow trap in part. In the panel the fog hides it on tiles not seen yet. A content pack can replace it ([Tile art from a content pack](./maze.md#tile-art-from-a-content-pack-mazetileartjs)).
  - **The export** works out the rules with the block and the place together, as the engine plays them. `MAZE_EXPORT_DERIVATION_VERSION` did not move: no room exports anything new.
  - **How such a room gets into the game.** Through the APWorld Editor: *Edit ▸* on a maze region opens its room here; after the close, *Apply* (or a download that is loaded again) plays the changed world, with the region's rules worked out from the edited room. No other way today: this page's own `rules.json` holds a room's size, walls and entrance and no block or sink, a library room that holds one is refused by name in a generated world, a room opened by the pipeline's *Edit ▸* can't be closed with one added, and no button calls the loaded room's own door (below).
  - Tests: `mazeHazardFeatures.test.js` (op, refusals, undo, copies, the export against the engine, the marker), `mazeLoadedRoomDoor.test.js` (played on the panel, and the changed world's rules), `mazeMechanismPlacement.test.js` and `procgenPipeline/libraryEntryLoss.test.js` (generated worlds), and the in-app row `maze-lab-sink-tool`.
- **Traps that pull you in (F6; ⚖ the maintainer 2817a95a, 2026-12-20, questions 2 and 3 (a)).** One more tool in the same box, *Trap that pulls you in* (`mazeLabHazardTools.js`; ops `setPull` and `togglePull`, `mazeHazardFeatures.js`). Choose the item first in *Pulls you in with*: the trap works while the player has it. A click on an open tile places the trap and selects it. A selected trap's item can be changed in the same field, and a click on a tile adds it to the trap or takes it out (*Click a tile to add it to the trap, or to take it out.*). A click on another trap selects that one.
  - **The first tiles** (`pullReachFrom`). Every open floor tile within 2.5 tiles whose straight line to the trap crosses no wall, except an exit or another trap's tile: 20 in the open, as many as the Seedling trap in the open has. Walls block the reach when the trap is placed. Tiles added later by hand may be anywhere on the grid, also beyond a wall.
  - **Refused**, with the status line's sentence: no item chosen; the item is the name of a signal in the room; the trap on a wall or a tile it pulls from on a wall; an exit as a tile it pulls from; a tile that already belongs to another trap; a trap with no tile left (its last tile can't be taken out); the trap on a tile that already holds something, as for the other tools. An arrow trap and a trap that pulls can't be in one room: that is the press check's sentence, above. ⛔ An op replaces the trap's lists and the obstacle library, never writes into them.
  - **A wall painted over a tile it pulls from** is allowed, and the tile stays in the list; the trap's own tile can't become a wall, and a tile it pulls from can't become an exit ([An edit that would make a room the lab can't open again](#an-edit-that-would-make-a-room-the-lab-cant-open-again)).
  - **Erase** takes the trap and its record (`releasePull`), unless another trap, an obstacle or a one-way step names the record; the status line says *Erased trap that pulls you in at (x,y).* **Copy, paste and move** carry it: one trap per tile, so a paste or move onto a trap's tile replaces that trap (and takes its record unless another trap names it), and a flood stops at one. A pasted trap gets a record of its own, a moved one keeps it. A pasted trap keeps the tiles it pulls from, moved with it, except an exit or another trap's tile. Like the other tools, it carries no event of the game and never drops the room's `shared_world`.
  - **Known limit** (design-25 P3). If a block stands on the trap's tile, the player is pulled onto the same tile and can walk off again, and a pull can carry the player past a block that can't be pushed. The lab's walk and the engine's step agree there (a row in `mazePullTool.test.js`).
  - **Playing such a room in the Maze Room panel** works by hand and by the walker, which plans with the pulls. Two known limits. A recorded walk doesn't name a trap's item in what it requires (`deriveRequires` reads the gates the walk goes through, not the traps that move it): a replay without the item stops partway. And after moves made by hand, the next automatic walk starts from the walker's own old cell, with or without traps in the room.
  - **The export** refuses a room with such a trap unless the trap has a hand rule (*Hand rules*, below): REPORT names `lava_pull` with *being pulled in can leave the player stuck, and the exported rules cannot work that out. Give the trap a hand rule*. With a hand rule the check marks it verified, unverified or looser. ⚠ A hand rule marked **looser** still reaches the exported rules (⚖ the maintainer 9696ab76 Q2 (b)): the rules can then promise an exit that being pulled in takes away. The badge, the report's note and the download's warning say so; nothing else stops it.
  - **A trap can't be the only way between two parts of a room's floor: such a room isn't exported, not even with a hand rule.** The REPORT's red line is the older floor-split sentence (`floor splits into more than one component`), because the room's floor is checked before any hand rule is read.
  - **Through the APWorld Editor.** *Edit ▸* on a maze region opens the room here, and the close is accepted with or without a hand rule. The region's rules are then worked out from the edited room by the engine alone (`mazeRegionRoundTrip`): the hand rule is kept in the room but not used. Measured on `region_1_0` of `procgen_maze` AP_1: with the trap off the only way to an exit, the exit's rule is `True_` in all five cases (no hand rule, verified, unverified, looser), which is looser than the engine with the trap's item, and the editor's check after the save warns and names the exit; with the trap as the only way to the exit, it is `False_`, stricter. Where the check can't list the room's items (24 of 60 placed rooms sampled, all of them `procgen_topdown`), the editor says that the rules could not be checked. ⚠ It stays silent about a trap that leaves the player stuck while every exit can still be reached by walking round it.
  - **Generated worlds.** A room with such a trap is not placed in one (`mazeLostParts.js`): sphere and spiral growth refuse it by name, and a room opened by the pipeline's *Edit ▸* can't be closed with one added.
  - Tests: `mazePullTool.test.js` (ops, the first tiles, refusals, undo, copies, Erase, the preset rooms, the floor split, the block on the trap's tile), `mazePressRefusal.test.js`, `mazeMechanismPlacement.test.js`, `procgenPipeline/libraryEntryLoss.test.js` and `procgenPipeline/pipelineEditLostParts.test.js` (generated worlds and the pipeline), and the in-app rows `maze-lab-pull-tool` and `maze-lab-pull-tool-rules-not-checked`.
- **A derived room keeps, and draws, every feature (F2).** For a room with interior exits the capture (`mazeLabCapture.captureSerialize`) also writes the level world's fields the plain serializer drops: the engine's entities (`serializeMazeEntities`: blocks, buttons, the whole `action_lib`, traps, entry gates, block sinks, pulls, pulsers), `shared_world`, and `level` / `tile_size` / `origin`. Each is byte-equal to the room's payload, except pull `passes`, which the engine holds as a set (3 rooms reorder). A room without interior exits gets none of `shared_world`, `level`, `tile_size` or `origin`, only its own blocks, buttons, button actions and traps (next item). Every surface opens such a room through this capture: the set arm, the door, and the APWorld hub's and pipeline's Edit ▸ (`mazeRegionRoundTrip`'s `depsFor`). The set arm's canvas adds a lab-only pass, `mazeLabFeatureDraw.drawLabFeatures`, for the features `drawWorld` has no art for: an entry gate is a bar on its entry edge, and a shared world a dashed outline where cell ownership changes. `FEATURE_DRAW` answers for every C0 realisation (a draw or a named reason; its test holds the two lists equal). `window.__mazeLab.set.openRoomFeatures` reads `{cells, drawn, viewOnly}` for the open room. **The derivation does not see these fields.** `mazeAtlasDerivation`'s `deriveAtlasOf`, `deriveExportAtlasOf` and `rulesJsonOf` read `mazeDerivedCopy.derivationViewOf(record)`, which hands a view-only room's F2 capture back as the pre-F2 capture wrote it. Any other payload (a raw sidecar payload included) is read as is. So the REPORT's atlas, the rule targets and every export are what they were. The one byte that moves is the library document's stamped id, because the document now carries the features.
- **A room's blocks, buttons, button actions and traps are kept (lab-maze-capture-complete; ⚖ the maintainer 02b836f8, b397e2bd).** On a room without interior exits the capture also writes `blocks`, `block_lib`, `buttons`, `buttonLib`, `action_lib`, `traps`, `trapLib`, `block_sinks`, `pulls` and `pulsers` (`mazeLabCapture.roomEntityFields`, `ROOM_ENTITY_FIELDS`), each only when the world holds it and nothing above wrote it. Before, every close and every Lab sets save dropped them, so a block or button placed with the BRUSH was lost, and an authored room could export looser than itself (a spear block gone from a corridor: `Has Spear` became `True_`; an always-armed arrow trap gone: a refused room exported `True_`). The fields come from the CAPTURED world through the engine's emitter (`serializeMazeEntities`), so an edit wins over the room's original, and `action_lib` is the room's whole table. A payload already in the engine's spelling comes back byte-equal (every committed one); a hand-written one comes back in that spelling (blocks and buttons row-major, an empty `{}` omitted, a trap's missing `label` filled with its id), with the same content and the same export. No committed room without interior exits carries any of them, so no committed capture or export moves. A block without a kind in a room with a `block_lib` is refused at close by name, as on a derived room, instead of being dropped; since F4 no tool makes one (below). Entry gates stay F3's (`authoredEntryGates`, above), and `shared_world` and `level` are still written only for a room with interior exits.
- **An exit's landing tile is kept (lab-maze-capture-complete; ⚖ the maintainer b773b462).** The plain serializer does not write an exit's `arrivalTile` (where the game lands that crossing in its target; the tile-arrival fix kept `serializeMazeWorld`'s bytes), so every capture used to drop it: 326 exits on the 119 derived rooms that carry one, lost from every Lab sets save. On every room the capture now adds it to each written exit from the CAPTURED world, as the exit's last key (`mazeLabCapture.carryArrivalTiles`), byte-equal to the room's own. An exit the payload already spells with one is left as it is.
- **View-only, and the editable copy (F2).** `mazeDerivedCopy.viewOnlyKindOf(entry)` says why a room is view-only: `derived` (its payload carries an integer `level`), `interior` (interior exits, and not an editable copy), or null. An **editable copy** is an entry whose payload has no `level` and which carries `converted_from` at ENTRY level. A `level` always wins: a copy marker on a derived payload does not make it editable. `derivedRoomCopyOf(payload, {regionId})` makes the copy. It takes the lab's capture, drops `level` / `atlas_region` / `atlas_sub_region` / `tile_size` / `origin` into `converted_from` (`{map_document?, level, edits: 0, region, …}`, provenance only, which no rules, export or derivation path reads), and refuses rather than drops: every exit, item cell and other field must survive, and the copy must be its own capture's fixed point. All 126 committed derived rooms copy this way. A copy edits with today's tools, its `converted_from` rides every close (`replaceRoom` carries it), its export is still refused by the interior-exit sentence until interior-exit export lands (F7 does not lift it), and the generator never picks it (no entry with interior exits fits a side set). `region-library.schema.json` lists `converted_from` as an optional entry field.
- **The banner and "Make an editable copy" (F2; ⚖ the maintainer Q1, Q2, Q4).** Over an open set-arm room (not under a world), `mazeDerivedCopy.derivedBannerOf` draws a banner: a derived room says *"Seedling level N (room '…'): derived from the Seedling game, VIEW-ONLY. Change it in the Seedling editor, or make an editable maze copy."* with *open level N in the Seedling editor ↗* and **Make an editable copy**; a copy says *"Editable maze copy of Seedling level N (room '…'). The Seedling level is not changed by edits here."* with the link only. The link is `seedlingOriginOf`'s: from the map the host declared, or a copy's `converted_from`, else its stated reason. The press (`editableCopyPress`) makes the copy from the room's ORIGINAL payload: the one the host sent beside the document (`procgenLab:load`'s optional `original`, `{region_id, playable_payload, map_document?}`, which `mazeRegionRoundTrip.open` puts on the session for a view-only room only, so the APWorld editor's and the pipeline's Edit ▸ and the Maze Room panel's door all send it), which must be this room's (same id and level, and its capture is the held entry); or the held payload when it is the room itself (a pasted sidecar). A document holding only the lab's capture (a Lab sets draft) refuses: *"… Open the room from its preset (APWorld editor → Edit ▸) and copy it there. Nothing was copied."*; an unfaithful copy refuses naming the fields. The copy is filed as a NEW one-room Lab set, *"<room> (editable copy)"*, by a fresh library engine on a null lineage, in a short-lived library worker of its own (`mazeLabCopyFiling.js`) (two presses are two lineages; a won't-play draft, since its export is refused), and the status line says *"Filed an editable copy in Lab sets as '…': open it from Recent sets."* Hosted, the held document and its session are untouched; standalone, the arm then opens the copy. The original is runtime only: never in the record, a filed set or a download. `window.__mazeLab.set` reads `derivedBanner`, `heldOriginal` (its id) and `copy` (the last press).
- **ADD ROOM** mints `blankMazeRoomPayload({width, height})` (`mazeSetAdapter.js`): a doorless all-floor room, so the REPORT refuses the `rules.json` export until a connect gives it a door. `createWorld` refuses a dimension below 2 by name, and that message reaches the mode's note.
- **A room with a feature exports with the engine's own rules, or is refused by name.** `mazeGridFor` (`mazeAtlasDerivation.js`) projects a room onto wall-or-open, which drops every lock, gate, rock, button, block, trap, pull and hazard. So a room that carries one is not exported through the projection alone: `deriveExportAtlasOf` calls the engine's analysis (`extractPathsAndObstacles` → `compileRegion`, with the room's merged obstacle library) and puts its rule on each exit and marked location, ANDed with the overlay's rule (the overlay can only tighten). The rule is taken from the entrance and from every cell a link lands the player on (both ends of a two-way link, the `to` end of a one-way link), so a room entered through a back door is never looser for that arrival. Which features may export is the derivation table (`mazeRoom/mazeDerivationStatus.js`, read through `mazeFeaturesOf`): `derives` exports, `stricter` exports with a note in the report (`derived_rule_stricter`), and every other verdict refuses. A library obstacle no feature claims refuses unless it is a plain key door. The REPORT and the export use the same atlas, so the lab door's atlas check holds.
  - **Still refused, by name** (the whole set, never a partial file): an arrow trap in a room the engine prices by path, every lava pull, a moving hazard, a counted rule in a priced room, a held door with no presser, a rope or pole with no item action, `shared_world`, a tile value other than floor/wall, and a placed tile kind whose pass is not in the grid. REPORT's compile row reads `the room "<id>" cannot be exported: it carries <feature> (<count> — <context> room: <verdict> — <why>), …`; `rules.json`, the bundle and *Open in APWorld Editor* stay disabled. The engine's own refusal is quoted the same way, as `analysis`.
  - **Where it runs, and no clock (`lab-maze-export-worker`; ⚖ the maintainer da13fd05, 49d38b7b, 5ba9428d, f452a2bf).** On the page the analysis runs in ONE warm module worker (`mazeExportWorker.js`, driven by `mazeExportDerivations.js`), never on the page's thread: every change of the set starts a run, and REPORT, the doors, the rule targets and the hand badges all read its result from an in-memory cache keyed `d<MAZE_EXPORT_DERIVATION_VERSION>.h<HAND_RULE_VERIFIER_VERSION>.<engine md5>:<fnv1a32 of the canonical record>` (the worker computes the key from its own imports; a hit also needs the full canonical bytes to match; no storage key). `setEditorCore.reportOver` stays synchronous: a REPORT before the result arrives prints a warning row, *"Working out the export's rules in the background. This report updates by itself when they are ready."*, and the rules doors say *"The export's rules are still being worked out. Wait for the report to update, or press Cancel."* (the substrate's error carries its own `reportWhy`). While it runs, **Cancel** shows beside REPORT and a progress line under the report reads *"Room {r} of {R} ({room}): {step}. {t} s so far."* (steps *finding its rules from start {s} of {S}*, *checking hazards*, *checking hand rules, {i} of {I}*; the counts come from the derivation's `onProgress` listener, which is output-only, and the seconds from the page). When the run settles, a REPORT that showed the pending row runs again by itself (the report box only: no focus or scroll moves). Cancel terminates the worker: nothing is cached, REPORT says *"Stopped: the export's rules were not worked out, so there is no rules.json yet. Press REPORT to start again."* once, and the next REPORT starts again. A worker that fails says *"The background check failed: {error}. Press REPORT to try again."* There is **no time limit** anywhere: `deriveExportAtlas` takes only `ignoreStamps` and `onProgress` and refuses any other option by name, so the export no longer depends on the machine's speed. Every run is finite by the engine's counted bounds (12 block-world items, 200,000 states a search, the hand check's axis bounds). A priced room that a link enters is analysed from every arrival like any other room ((b′) was lifted; it newly exported 0 committed rooms, since every committed priced room refuses earlier, by `shared_world`, `rule_gate` or interior exits, a guard row in `mazeExportDerivedRules.test.js`). Elsewhere (the CLIs, vitest, the library worker's version save) the same function runs in place. F2's editable copy is filed through a short-lived library worker of its own (`mazeLabCopyFiling.js`), so nothing derives on the page.
  - **Unchanged.** A room with no feature exports exactly as before (it is not re-analysed). `deriveAtlasOf` does not refuse, so exit rules and the target picker keep working on a refused set. A world (the all-maze projection, a world's save) still refuses any room with a feature. Tests: `mazeRoom/mazeExportDerivedRules.test.js`, `mazeRoom/mazeExportRefusal.test.js` and, over every committed maze payload, `mazeExportDerived.slow.test.js`.
- **Hand rules (F7, `lab-maze-hand-rules`; ⚖ the maintainer 60423bc0, 9696ab76, 3ee37669).** A lock, trap or pull the export refuses (an arrow trap in a path room, a lava pull, a counted rule in a priced room) can carry a rule typed by hand. The **Hand rule** tool (`mazeHandRuleTool.js`, beside the F3 tools, set arm only) covers every record of the feature at the clicked cell and opens the shared rule-tree editor (`apworldEditor/ruleTreeEditor.js`, with `{ruleTypes}` limited to `HAND_RULE_KINDS`: Has, HasAll, HasAny, And, Or, True_, False_ — `Not` is refused, S9). A new rule starts as `False_`. The rules live in the room's payload as `hand_rules: [{id, at, opens_from, covers, rule, checked?}]`, and the entry counts them in `hand_rules`. A Seedling-derived room (`level`) cannot carry them (S6); an editable copy can.
  - **How the export uses them** (`mazeHandRule.js`, wired in `mazeAtlasDerivation.deriveExportAtlas`). A feature is covered only when EVERY record of it in the room is covered. Covered records are removed and a token gate `Has(__hand_rule__:<id>)` stands at the rule's cell (one-sided with `opens_from`). The engine analyses that projection, and each token is replaced by the hand rule. No token reaches a file. A rule on a feature that now derives is **not used** (derived replaces hand; S4/S5).
  - **The check.** It runs the native oracle (`mazeHazardRule.hazardReachCells`, `{graph: true}`) over every inventory of the room's item axis (≤ 10 items, ≤ 1,024 inventories, ≤ 200,000 states): every name the engine reads off what the player carries (`askedItems`: each lock, entry gate and pull gate in the room, built-in doors included, and each strike item), and every item the hand rules and the exported rules name. It starts from the entrance and from where PLAY spawns each linked arrival (`mazeArrival.mazeSpawn`). **Verified**: never looser and no stranding. **Looser**: a witness: an inventory where an exported rule holds and the room does not reach the target (S7b), or a stranding (S10). **Unverified**: a bound (axis, inventories, states), a gate whose rule the check cannot read, or an arrival with no known landing (S8/S14). There is no time limit: the badges read the export worker's run.
  - **Stranding, and its model limit.** An exit is taken only by a move onto it (play's `detectStepEvents`). A state that takes ANY exit continues at its start in a FRESH room, as play reloads a region (`createState` on every load). Reset Player is no move, so a state that can take no exit at all (a block pushed shut) strands. ⚠ "Continues at the start" is AP's model (a region once reached stays reachable), not a fact of the room: a one-way exit out still counts as a way back. A dead end beyond an exit is the neighbouring room's own check, and a neighbour whose rules are unverified carries its own markers.
  - **Whose stranding is it?** (⚖ the maintainer c0e00b94) A hand rule is charged only with a stranding its covered records cause. `STRANDING_QUESTIONS` asks in order, and the first charge counts: (1) the room without the covered records holds the exit and does not lose it; (2) after some step the real room has lost the exit, and the same step from the same state leaves it open in the room without them. Both compare with the room without the covered records, not with the rule's tile shut, and ask only about an exit the exported rules promise at that inventory (⚖ the maintainer 2026-12-20), and count leaving by any exit of the room as coming back in. If a search passes the state limit, the answer is unverified. ⚠ These searches count too, so a very large room can come out unverified (over 200,000 states) where the check before version 5 said verified: an editable copy of level 16's r1c1 does. ⚠ Only exits are asked about: a player who can no longer reach a location is not looked for.
  - **⚖ the maintainer 9696ab76 Q2 (b): a PROVEN-LOOSER hand rule still reaches the exported AP rules.** This is an exception the maintainer made for hand rules only; the standing "stricter, never looser" ruling holds everywhere else. Unverified and looser rules both export, marked and tracked in three places: the lab's badge and **Hand rules** list (S13/S16), the report's `maze_notes` (kinds `hand_rule_unverified` / `hand_rule_looser` / `hand_rule_unused`), and `rules.json` `provenance[slot].hand_rules` (`[{room, id, verdict, reason?, source}]`, opaque: nothing at play or generation reads it). A download with any of them shows S15.
  - **Full check** (⚖ Q5 (a)). The list's button, the worker (`mazeHandRuleWorker.js`), and `scripts/procgen/verify-hand-rules.mjs` (the nightly's `hand-rules` job runs `--fixtures`) run the SAME export path with stamps ignored (the export has no time limit either; the button's hint reads *"Full check re-checks every hand rule from scratch, ignoring saved results, in the background."*). The lab writes the verdict back as a stamp, `checked: {key, verdict, reason?, detail, target?, items?, exit?}`: all that the report's note says of it, so the note of a saved result is the fresh check's. The key is `v<HAND_RULE_VERIFIER_VERSION>:<engine md5>:<hash of the room without stamps>`, and the export trusts a stamp only under the current key. ⚠ A stamp is not a signature: anyone who edits the JSON can forge one. A stamp says that the lab checked this exact room, not that nobody else touched the file.
  - Fixtures: `mazeHandRule.fixtures.js`, and `mazeHandRuleSound.fixtures.js` (rooms the check once got wrong, with their controls). Tests: `mazeHandRule.test.js` (the real loader, every verdict, the capture, the stamps, play's spawn, exit firing and reset, S15, and real source mutants), `mazeHandRuleTool.test.js`, `scripts/procgen/verifyHandRules.test.js`, and the in-app row `maze-lab-hand-rule-trap`. The export worker: `mazeExportDerivations.test.js` (the worker's answer byte-equal to the export's, the key, collision and stale-key mutants, Cancel, failure, progress) and the in-app row `maze-lab-export-worker` (the heavy room: pending, Cancel, the finished report by itself).
- **After an edit, the doors carry the edited library.** If the library changes after REPORT, `rules.json` and the bundle run REPORT again on the current library before handing anything over (Procgen Editing Core, § The set editor). Until then, the note under the REPORT rows says they describe the earlier library.

**The map.** The overview can show the library as a 2D map instead of the strip: tick **map view** (`#editSetMapView`), or open with `?setView=map`. The strip is the default here, because RECT/PASTE addresses a range of room indices and a world session has no map. The provider is `mazeRoom/mazeSetMap.js`, over the layout shared with the Seedling editor (`procgenCore/setMapLayout.js`), so the gestures and rules are the Seedling map's (The Seedling Editor, § The map).

- **Which way a door leads.** A maze exit names its `side` and sits on that edge (every exit of the committed pack and of the generated maze presets). Its target is an overlay link, two-way unless `one_way`. An exit with `side: null` is an **interior exit** (a teleporter, door or seam; every exit of a Seedling-derived room): it leads in no direction, and no side is inferred for it, from its tile or from its arrival. Its links draw undirected, and the census does not count them `directed`. Only an exit with no `side` field at all takes the edge its tile is on, then the side of its arrival in the target, reversed (an interior arrival gives none).
- **The layout** walks the links breadth-first from `overlay.start` (entry 0 if absent), placing each room one cell from the room that reached it on the door's side. Rooms no link reaches form groups to the right, so a library with no overlay lays out as a row.
- **Stability.** Nothing about the map is stored. A `connect`, a `disconnect` or their undo moves no room while the rooms stay the same (count, ids, names and sizes); a renumbering re-derives the layout, as does RE-LAYOUT.
- **On the map**, CONNECT (`c`) can pick the source exit by clicking its door tick, and DISCONNECT (`d`) previews first: a maze `disconnect` removes the whole link, both directions, and renumbers nothing. Every refusal is the adapter's own sentence.
- **Unreachable rooms.** After REPORT, each room holding a region REPORT names unreachable is hatched and outlined in red, with a legend line under the map (`#editSetMapUnreachable`), as in the Seedling editor. Both providers use the same function (`procgenCore/setMapUnreachable.js`), which joins a region to its room through the report's own derived atlas (`map_ref`, the entry index). The marks are drawn only while the library is the one REPORT ran over: any edit or undo clears them until REPORT runs again.
- **Pan and zoom.** Drag to pan; `+` / `-` zoom about the middle, Ctrl+wheel zooms at the pointer (the plain wheel scrolls the page), `0` or **fit** shows every room both ways, and **centre on start** (`#editSetCentreStart`) puts the start room in the middle. The map opens exactly as before; the camera takes over at the first gesture. The demo pack's map is smaller than its panel, so from then on the view is the panel's room (its width, and its CSS `max-height`), and FIT zooms in to fill it. It is the Seedling map's camera (The Seedling Editor, § The map, "The camera"), and `window.__mazeLab.set.map` carries the same `camera`, `viewport` and `start`. Browser row: section 8 of `scripts/procgen/check-maze-world-map.mjs` (the small-set claims run on the demo pack).

### Editing a world (`?world=<bundle>.zip`)

A **world** is a bundle of a Seedling level set, a region library and the `world.json` naming them (see [Architecture](./architecture.md)). The set mode opens it as one composite session over both parts' rooms; `lab.html` is the world editor's page.

- `?world=` names a `.zip`. A bare `world.json` holds no rooms and refuses by name, listing the parts it names.
- A world and a library are alternatives: loading one drops the other. Each part passes its own validator, and the world binds them by `doc_id`, never by position.
- Every cell shows its substrate (`readCell().substrate`). Maze cells are drawn with `makeDrawRoomStill`; Seedling cells get a card, because this page does not import Seedling's painter.
- A maze room opens on this page's canvas; a Seedling room opens in `watch.html`'s edit mode in a frame. Only one room session at a time; the strip refuses a second by name.
- A cross-part door is authored from the derived exit ids; `one_way` starts unset and must be chosen.
- A world opens on the strip, even with `?setView=map`. The map toggle is disabled and `#labSetMapWhy` says why: the map reads one substrate's doors, and a world's rooms are two substrates plus the world's own crossings.
- The download is the four documents in one bundle (`world_id` minted at the press), plus an all-maze `rules.json` projection, since a mixed world does not play in the app yet.

### Saving to the library

The set arm saves the library or world it holds into the browser's document library by itself, with the Seedling lab's writer (`seedlingDemo/watchLibrary.js`, loaded with the maze profile in `mazeLibrary.js`). The save points, the rolling draft, the status line (`#editLibraryStatus`), "Leave site?", the one `persist()` request and `?libraryDb=` work exactly as in [Seedling editor § Saving to the library](./seedling-editor.md#saving-to-the-library). A fresh page restores nothing. What differs:

- **What a version holds** (`mazeLibraryMembers.js`). A library: `set` (the stamped region library), `overlay`, `rules`, `atlas`. A world: `set` (the world), one member per part named by its bundle kind (`region-library`, `level-set`), `rules`, `atlas`. These are the bundle's members, built with the mount's own download, REPORT and `atlasAtDoor` over the record at the save point. A save point whose document does not validate, or that compiles no rules, saves a draft marked won't-play with the reason. When the compile refused a room it cannot express, the reason is the compile row's sentence, naming the room and the feature (the Seedling lab's drafts keep their own reason).
- **Storage full.** The status line says "NOT saved — storage full", but the maze lab shows no storage banner. The banner's modules live under `frontend/app/`, and this page's import graph, including what it loads on demand, holds none of them (`check-maze-lab.mjs`). So the writer imports no banner itself; the Seedling page passes its own in the profile (`banner`).
- **Where the work runs.** `mazeLibraryWorker.js` over `mazeLibraryEngine.js`, created at the first save. Both workers share the message loop and the save queue in `seedlingDemo/labLibraryEngine.js`; the maze worker imports none of Seedling's member code.
- **The atlas id.** The set arm's compile and `atlasAtDoor` are the maze lab's door (`mazeSetLab.mazeLabAtlasDoor`, the same `labAtlasDoor` the Seedling lab uses). Every door of the arm (rules.json, the bundle, *Open in APWorld Editor*, a library version) names `maze-lab-<8 hex>`: `stampAtlasIdentity` over the atlas, with `tile_space.map_source` set to a hash over the rooms. Two versions of a set therefore never share an atlas id, even when only a tile moved and the derived regions are the same. Until B4 the id was the library's name (or the world's id). A world's all-maze `rules.json` goes through the same door, so it names `maze-lab-<8 hex>` too. Its id differs from the flash-default `rules.json`'s for the same world, because the projection strips each region's `substrate` and so compiles a different atlas. Both carry the same rooms hash in `tile_space.map_source`.
- **Recent sets** (`#labSetRecent`, in the LOAD box) lists the library and opens a version by fingerprint through this arm's own doors: a world through the bundle door (its parts beside it), a library with its overlay. It continues that version's lineage.
- **In the app.** The Presets panel's **Lab sets** lists maze versions beside Seedling ones; Load takes the bundle intake, so the app plays that version's rooms and the Region Map names its atlas. A maze version shows no room count there (the count reads a level set's `rooms`).

Tests: `mazeRoom/mazeLibraryMembers.test.js` (members on both arms, save points, the draft, won't-play, the lineage over a reload, storage full, the stamp, the census of the derivations' callers, the atlas cache bound) and the in-app rows `maze-lab-sets-two-versions` and `maze-lab-set-gated-room-derived` (a set holding one key door: REPORT compiles, the downloaded `rules.json` carries the door's gate, the save is a version; the same cell as a path-mode arrow trap: REPORT refuses by name, `rules.json` is disabled, the save is a won't-play draft).

## Hosted in the frontend

The page also opens inside the frontend in the Maze Procgen Lab panel (`mazeProcgenLabPanel`, shared code in `frontend/modules/procgenLab/`), unchanged. The panel mounts

```
./modules/mazeRoom/lab.html?iframeId=procgenLab-maze-1&hostOrigin=<host origin>
```

and talks to it over the `iframeAdapter` bridge. A host navigate keeps the page's own `iframeId`, `hostOrigin` and `libraryDb`. The vocabulary is defined once in `procgenCore/labProtocol.js` (`LAB_EVENTS`, field lists in `LAB_PAYLOAD_FIELDS`, one `assert*` per event) for both lab pages. Every payload carries `substrate` and `iframeId`.

| Event | Direction | Extra fields |
|---|---|---|
| `procgenLab:load` | host → page | `payload`; optional `opening` (`{id, room}`): the host waits for that room's CLOSE |
| `procgenLab:navigate` | host → page | `search` |
| `procgenLab:requestState` | host → page | — |
| `procgenLab:release` | host → page | `opening` (the id): the host no longer waits for it |
| `procgenLab:ready` | page → host | `url` |
| `procgenLab:stateChanged` | page → host | `url`, `source`, `seed`, `step`, `identity`, `certified`, `edits`, `directives`, `opening` (`{id, state}` or `null`) |
| `procgenLab:levelChanged` | page → host | `payload` |
| `procgenLab:selectTile` | page → host | `tx`, `ty` |
| `procgenLab:openInApworldEditor` | page → host | `rules`, `source` |

**A room another panel opened.** Only this page's CLOSE of that room saves it; every other way it ends saves nothing, and the panel says so (the states are in [The Stepped Pipeline](./stepped-pipeline.md#when-an-edited-room-is-saved)). While a panel waits for the room, the page's own load buttons load nothing and say *"Nothing was loaded: "<name>" is still open for another panel. CLOSE the room first; its edits go back there."*

`selectTile` fires on a canvas click in every mode. `openInApworldEditor` sends the set mode's compiled `rules.json` and the region atlas it was compiled from (`atlases`; the editing core describes the field); the panel puts the atlas in the host atlas cache and forwards the rules as `apworldEditor:loadRules` plus `ui:activatePanel`. The Region Map gains from it only where it has an atlas reader: in a WORLD, the Seedling rooms get their real extents. Maze rooms are drawn as generic boxes with or without it, so a SET-arm hand-over shows the same map as before. Its button is hidden when the page is standalone. See [the APWorld editor](../../modules/apworldEditor.md#the-links-tab).

The in-page half, `mazeLabBridge.js`, is imported dynamically only when `?iframeId=` is present (`check-procgen-lab-hosting.mjs` checks a standalone load never fetches it). `window.__mazeLab.loaded` is true when the state came from a payload.

### A loaded world's current room (the Maze Room panel's door)

`mazeRoom/mazeLoadedRoomDoor.js` exports `openLoadedRoomInLab(panel)`. ⚠ No button of the app calls it yet. It opens the room the Maze Room panel is playing, a room of a loaded world, in this page's set arm, and on CLOSE it hands the edited room back to the panel. It uses the same door as the pipeline's Edit ▸ (`procgenLab/labRoomEditor.js`, the registry entry's `roomEditor` page and arm). The document is the maze's own round trip (`mazeRegionRoundTrip.open`): a one-entry region library named `<region> (from the Maze Room panel)`, room 0. A shared-world alias opens the room that carries its world.

- **What a close changes.** The same things the panel's own editor changes. The saved payload is deserialized with the registry's `deserializeWorld` and adopted in place on the world the door opened. That is the procgenPlayer warehouse's object, so the edit lasts for the session and every alias of a shared world sees it. Player, fog and inventory are untouched, and the rules readout and Verifier refresh. The round trip's derived exits and locations are dropped, so the world's rules, the state manager and every file stay as they were. An unedited close changes nothing. The panel's two hooks are `loadedRoomForLab()` and `adoptRoomFromLab(world, next)`.
- **Three corrections.** The door puts the saved payload back in the room's own form wherever the edit did not decide: the room's own `longestShortestPath` (loop-mode mana per tile, which the panel's editor never recomputes either), no empty `itemLib` the room did not carry, and the room's own key order. `mazeRegionRoundTrip` itself is unchanged.
- **The lab's capture.** The door opens the room through `mazeLabCapture.js`'s deps (`mazeRegionRoundTrip.open(ctx, {captureDeps})`), and this page's set arm closes through the same pair (`MAZE_CAPTURE_DEPS`). On every room today's `serializeMazeWorld` + `extractPathsAndObstacles` accept, they return exactly what those do. On the two kinds of room those refused, they differ:
  - A strike obstacle whose `struck_from` names an item action. The capture carries the world's whole `action_lib` (through the engine's own `serializeMazeEntities`), so the captured room still holds the actions its rocks and poles name.
  - A room the block-world search cannot price, because a rule obstacle needs `n×` an item (`countedRequirements`, derived from the extractor's own refusal condition). The capture takes names only (no path, no `access_rule`), and the door saves the payload alone (`mazeRegionRoundTrip.savePayload`), deriving nothing. The page's status line says the room's access is not analysed. The hub's `open`/`save`, the instantiate and atlas extractors and the panel's Verifier still refuse such a room with the engine's sentence.
- **Refusals.** Before opening, the door runs the hosted page's own load check on its document (`labLoadRefusal`: `validateRegionLibrary` with the registry's capability check), then open → this page's no-edit close → save. A room the page would not load, or that does not come back byte-equal, is refused with a sentence; the caller always hears why. Over the committed presets (38, 1,192 maze payloads) it opens all 1,192 and refuses none.
- **Seedling-derived rooms open view-only.** The 126 Seedling-derived rooms (116 `seedling_playthrough_maze`, 10 `seedling_atlas_maze`) have only interior exits, so their document declares `exit_sides: []` and `interior_exits` (see The set arm). The page opens them view-only (F2: with the banner and *Make an editable copy*, the original sent beside the document), and the round trip's save hands back the ORIGINAL payload, verbatim, for an unedited close (`mazeRegionRoundTrip`'s view-only save), never a re-serialisation of the capture. A save that carries an edit is refused by name. The page's writer files no version of them.
- **The library.** This page's writer files the close as it does at every lab door. A lone room derives no atlas, so the close is a won't-play draft under the document's name. It is a record in the document library's IndexedDB database, not a stored key.

Tests: `mazeRoom/mazeLoadedRoomDoor.test.js` (the panel's real hooks, a fake page on the page transport, the lab's own `closeRoomSession`, and the real validator on the door's document), `mazeLabCapture.test.js` (the capture deps, the hub's round trip they must not move, and the kept blocks, buttons, actions, traps and landing tiles with their export), `mazeLoadedRoomDoor.slow.test.js` (every committed maze payload) and the in-app rows `maze-loaded-room-lab-door` (a procgen room, edited) and `maze-loaded-room-lab-door-counted-room` (a Seedling room, opened view-only; an edit refused by name). F2: `mazeDerivedCopy.test.js` (the press, the sentences and the banners by exact text) and the in-app `maze-lab-derived-room-editable-copy` (APWorld editor → Edit ▸ → the banner → two copies filed as new Lab sets).

### Does a placed room fit its rules?

The APWorld Editor asks this after every Edit ▸ save of a maze room
([what it shows](../../modules/apworldEditor.md#the-warnings-after-the-save)). `mazeRoom/mazeRoomPromises.js`
answers it (`looserRulesOf`, declared as `looserRules` on `mazeRegionRoundTrip`): which exits and checks have a rule
that promises more than the room allows?

- **The doors.** The entrance, and every crossing that lands in the room from a region the player reaches without
  crossing this room. Where a crossing lands is play's own answer (`arrivedFromFor`, `mazeSpawn`), from a room of any
  substrate.
- **The player** holds a set of the room's items that makes the rule true, and every other item of the world that is
  theirs. A set nobody can hold does not count. A world rule nothing can decide (a game's own helper) counts as open
  when the question is whether the player can come in; the answer names the first one it needed (`assumed`).
- **The room** is searched with the engine's own step (`mazeHazardRule.hazardReachCells`: waiting, moving hazards).
  Where more items can only open more of the room, a rule is asked with its smallest item sets; elsewhere (an item sets
  a trap or a pulser off, or a trap pulls whoever holds its item) with every set of the hand-rule check's axis.
- **A hand rule** in the room is not read: the question is about the rule the world ends up with.
- **Undecided** is an answer of its own, with its reason; the editor then says that the rules could not be checked,
  unless it names a rule that promises too much: a condition it cannot read decides the case, an item axis
  past the hand-rule check's bounds, or a search over its state limit.

Known limits, both silent: a player who crosses the room, comes back by its far door and finds it reset; and a trap that
pulls the player into a dead end beside the way, when every exit can be reached without stepping there. An item that
sets a trap or a pulser off in a room whose items can't all be listed is undecided.
The warning is also given where a player could
not get stuck, for example because they always hold the missing item by then: the rules are still too loose
there.

Tests: `mazeRoom/mazeRoomPromises.test.js` (among them every wall and red door of a small room against the engine's own
search), `apworldEditor/saveCheck.test.js`, `apworldEditor/saveCheckPanel.test.js`, and the in-app row
`apworld-edit-room-warns-after-the-save`.

## The browser row

```
node scripts/procgen/check-maze-lab.mjs
node scripts/procgen/check-maze-lab.mjs --host=http://localhost:8000
```

It starts its own static server (`serveRepoRoot`) unless `--host=` is given, and never skips. It checks that the import graph has no `node:` or bare specifiers, the page loads without console errors, the browser reproduces node's level and trace byte for byte, STEP and restriction reach the loop, a click edit shows UNCERTIFIED, SOLVE re-certifies while a sealed entrance is REFUSED with the oracle's text, the payload round-trips, and the URL is a fixed point whose values match numbers the check states itself. It also drives the manual and set modes, and checks that `?wallmaze=` and the WALL MAZE press build the room `generateMaze` builds in node (CLAIM 27).

## Related documentation

- [Maze Substrate](./maze.md)
- [Loop Recording and Block Modes](./loop-recording.md)
- [Architecture](./architecture.md)
- [Flash Substrate](./flash.md) — Seedling's lab page and room hosting
