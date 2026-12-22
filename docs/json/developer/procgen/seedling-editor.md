# The Seedling Editor

How Seedling rooms and level sets are edited: the room op vocabulary and its adapter, the set session that edits a whole level set with its overlay, the world session that joins several set documents, and the EDIT arm of `seedlingDemo/watch.html` that puts them on a page.

These editors are built on the substrate-free machinery in [Procgen Editing Core](./editing-core.md) — the edit core, the editor view, the set-editor mount and the overlay shape. How a Seedling room is played as a pipeline region is in [Flash Substrate](./flash.md).

## The Seedling editor's data model (`seedlingDemo/`)

`watchEdit.js` is the room op vocabulary (`EDIT_OPS`) and `seedlingEditAdapter.js` wraps it as an edit-core adapter. Ops address cells, never list indices, because the edit list is the edit's identity and travels in a payload people read.

| Op | Takes |
|---|---|
| `paint` | `{tx, ty, layer?, terrain \| column}` — either of the game's two tile layers; on `tiles`, any tileset column, not only the generator's four terrain names |
| `place` | `{tx, ty, type, attrs, nodes?}` |
| `attrs` | `{tx, ty, attrs, which?}` — the last entity in the cell, or the `which`th; attributes are replaced, not merged |
| `remove` | `{tx, ty, which?}` — the last entity in the cell, or the `which`th (0-based, in `entities` order) |
| `nodes` | `{tx, ty, nodes, which?}` — replaces that entity's `<node>` children; an empty list removes the field |
| `resize` | `{width, height, anchor}` — the one op about the room rather than a cell |
| `erase` | `{tx, ty, layer?}` — takes the tile off one layer (`tiles` when absent); refused when there is no tile there |

`which` is omitted when it was not given, on all three ops, so an edit list recorded before it existed reads the same. `erase` is what lets a clear, a replace paste of an untiled cell and a move's cut leave a cell with no tile; `paint` can only write a column.

**The entity vocabulary is derived from the game's project file.** `scripts/procgen/extract-seedling-ogmo-schema.py` reads `Shrum.oep` (the Ogmo project file the game's rooms were authored with) into `seedlingDemo/fixtures/seedling-ogmo-schema.json`: the entity declarations with their typed values, defaults and ranges, the two tilesets and the three layers. Its `--check` is byte identity, and `provenance.oep_sha256` tells a changed source apart from a changed script.

The schema, the level source, the vanilla set's `set_id` and the OEL parser are all **injected**, never imported, and each is refused by name when needed but missing. A `node:fs` import anywhere in a page's module graph would break the page, and no module under `frontend/` imports from `scripts/`.

Ogmo does not always write every declared attribute: some shipped entities omit values that have declared defaults. Filling them in is an explicit option (`fillDefaults`), not a property of the format.

**Bases.** The payload's `base` is a `{kind, …}` tag (`BASE_KINDS`):

| Kind | Resolves to |
|---|---|
| `atlas` | a vanilla room from the atlas; refused unless the tag's `set_id` is the vanilla set's content hash |
| `oel` | a pasted OEL document, through the injected parser |
| `set-room` | one room of an injected level set, possibly a live set session (below); an `embed`-sourced room is refused |
| `generate` | always refused by name — the GENERATE arm owns that identity |

**Clearing a cell.** The adapter declares the edit core's optional `clearOps(record, tx, ty, {fields, incoming})`: the ops that empty a cell's tile (`erase`), cliffside (`erase` on `cliffsides`) and bodies (one bare `remove` per body, so each takes the body that is last at that moment). `writeOps` cannot do this because it sees a descriptor, never the record. A tile the incoming descriptor is about to overwrite is not erased first.

**Known limits.** The ADD paste (the default) still does not clear the destination, so pasting onto an occupied cell adds to it; the REPLACE paste is the one that empties the cell first. Every op path writes attributes in sorted order, so editing a vanilla cell reorders that entity's attributes in the saved OEL: the values are unchanged but the bytes differ.

## The Seedling SET session (`seedlingDemo/seedlingSetAdapter.js`)

A room session edits one room. A level set is a different document with different edits — adding, removing and reordering rooms, linking exits, marking locations — so it has its own adapter and session (`createSetSession`, `createSeedlingSetAdapter`).

### Room sources

A level-set room carries exactly one `source` kind:

| Kind | What it is |
|---|---|
| `record` | a JSON level record, `{width, height, layers, entities}` — what `parseOelLevel` returns and `recordToOel` accepts. The exporter writes this. |
| `xml` | OEL text inline; accepted because committed generated sets carry it |
| `embed` | a path into the game SWF's `[Embed]` table; cannot be opened on a page. The committed vanilla manifest uses it. |

**OEL is rendered only at the delivery boundary.** `planLevelSetChunks` turns every `record` room into `{xml}` before sizing and packing chunks, because the game's loader reads `room.source.xml` as text. The size bound is therefore measured on what is actually delivered.

**Two readers.** `roomRecordOf(room, {parseOel, xmlByRoomId?})` is the one way to get a room's record. `indexOfRoom(room)` is the one way to get its cross-reference index (`{size, exits, fallthroughs, buttonRooms, finalBosses, tags, tsets, moonrocks, triggers}`): it uses `indexRoom` on records and the lenient `parseRoomXml` on text, because reduced legacy OEL (with no `<width>`) does not parse as a full record. Tests check that the two give the same index over the vanilla rooms.

**An edit never converts a kind.** An `xml` room is retargeted as text (`retargetRoomXml`, byte-preserving) and a `record` room through its entities (`retargetRoomRecord`); a mixed set edits each room in its own kind. Converting on touch would rewrite rooms nobody edited and change the set's content hash.

### The record, and the derived atlas

The session record is `{set, overlay}`. The region atlas is **derived** from the rooms (`seedlingAtlasDerivation.deriveAtlas`, called through `deriveAtlasOf(record, deps)`), not stored: a region per room, boundary exits read off the `teleporter`/`stairsup`/`stairsdown` entities (`LINK_TAGS`) and pit fallthroughs, and one-way connections between them. Only three things are authored, in the overlay: locations (with their `vanilla_item`), access rules the analyzer cannot derive, and names. No op keeps the atlas in step and no undo unwinds it; a `rules.json` is `compileRegionAtlas` of the derived atlas.

The overlay (`seedlingSetOverlay.js`, built on `procgenCore/setOverlay.js`) is `{schema_version, overlay_id?, rooms: {[i]: {name?, locations?, rules?}}, neverEnter?, regions?}`, keyed by room index. It is pure data: `overlayToDeriveInput` builds the derivation's location guard from it on every derivation, because an op payload cannot hold a function. Rule targets are `exit:<exit_id>` or `loc:<name>`. Exit ids are the derivation's own (`out_<type>_<x>_<y>`, `in_L<from>_<x>_<y>`, and the pit spellings). `regions` lives in the overlay because the level-set schema allows no extra top-level fields.

**Rooms are a one-row grid.** `bounds` is `{w: rooms.length, h: 1}`; row 1 is refused. A room's position is its id, so a second axis would address nothing. (The page's 2D MAP of a set is a view of this grid, not a second axis: see "The map" below.) This also makes `rectCopy`/`rectPasteOps` copy rooms between sets with no extra code. A paste past the end is refused (`writeOps` cannot see where the end is); grow a set with `add-room`. The cell descriptor is `{room: {name, source, music, music_override_exempt?, snow_gradient?}, overlay}`, with no `id`.

### Set ops (`SET_OP_KINDS`)

| Op | Shape | Refuses when |
|---|---|---|
| `add-room` | `{record \| xml, name?, music?, at?}` — the payload's kind is the new room's kind | neither payload or both; the document does not parse or has no size; `at` outside `0..rooms.length`; an exit names a room the new set will not have |
| `remove-room` | `{room, retarget?}` | it would empty the set; a transition targets the room and `retarget` does not say where it goes, or a `buttonroom` in another room works there (the refusal lists them) |
| `reorder` | `{order}` — `rooms_new[i] = rooms_old[order[i]]` | `order` is not a permutation |
| `connect` | `{from: [room, exit], to: [room, exit], one_way?, arrival?}` | an exit ordinal the room lacks; a self-join; a non-integer arrival |
| `disconnect` | `{room, exitIndex}` | no such exit; the exit element has children; the overlay has marked that exit's entity as a location (use `unmark-location` first) |
| `set-field` | `{path, value}` over `SET_FIELDS` (`name`, `description`, `start`, `menu_rooms`, `named_rooms`) | an undeclared path; a value naming a missing room; an empty `menu_rooms`; a `named_rooms` key outside the six allowed |
| `set-room-field` | `{room, field, value}` over `ROOM_FIELDS` (`name`, `music`, `music_override_exempt`, `snow_gradient`) | `id` or `source`; a music index outside `-1..13`; a wrong type |
| `set-access-rule` | `{room, target, rule, path?}` | a target key without a prefix; an unknown exit id or location name; an endpoint that gates nothing (`gateabilityOf`); a rule that fails `ruleSchemaErrors` |
| `mark-location` / `unmark-location` | `{room, entity: {type, x, y}, name, vanilla_item}` / `{room, name}` | an empty `name` or `vanilla_item`; the name already used in that room; no such entity at exactly those pixels; the name is not marked |
| `replace-room` | `{room, record \| xml}` | neither payload or both; the document does not parse; it has a transition outside the set |
| `set-overlay` | `{room, overlay}` | the overlay validator refuses the shape |
| `set-overlay-field` | `{path, value}` over `OVERLAY_FIELDS` (`neverEnter`, `regions`); `value: null` deletes the key | any other path. A `regions` write recomputes the sign on every transition in the set |

**A renumbering keeps every reference right.** `add-room`, `remove-room` and `reorder` rewrite everything that names a room by number: exits (`to`), pits (`<control fallthrough>`), buttons that work in another room (`<buttonroom room>`; -1 means its own room and stays), the manifest's room fields and the overlay's keys.

Notes on the ops:

- **`reorder` is one atomic op**, not a group, so the edit list shows one reorder. It rewrites every `@to` and `@fallthrough`, `rooms[].id`, `start`, `menu_rooms` and `named_rooms`, and re-keys the overlay's rooms, `neverEnter` and `regions`. Each rewritten transition's sign is recomputed with `signForTransition`, because the sign belongs to the transition's destination region.
- **`connect` is two-way by default**, and the arrival is the destination room's return door. The game handles this without looping because the portal under the arriving player is already latched on the first frame.
- **`disconnect` deletes the exit element.** The format has no inert door: an empty or missing `@to` reads as "no exit" to the validators but still warps the player to room 0 in the game. Later exit ordinals shift down by one. It refuses when a location is marked on that exact entity (compared by pixel coordinates), since the overlay would otherwise name an entity that no longer exists.
- **Location names are unique per room**, because the derived AP name is prefixed with the level (`Level NNN - <name>`).

**Refusal classes.** `apply` catches `SeedlingSetAdapterError`, `SeedlingSetOverlayError`, `LevelSetExitError` and `SeedlingSetDeriveRefusal`, and rethrows everything else so a real defect (a `TypeError`) is not mistaken for a declined edit. `SeedlingSetDeriveRefusal` covers a set that cannot be derived as it stands — a collectible no door reaches, a room with no level number, a `neverEnter` fact that contradicts the doors. It is applied inside `deriveAtlasOf`, which the REPORT and room rows also call, so every reader sees the same class.

**Gateability.** `setEditorCore.gateabilityOf(atlas, regionId, exitId)` says whether a rule on an endpoint can take effect: an endpoint gates if it is a connection's `from`, or the `to` of a two-way connection. The REPORT's `inertRulesOf`, the rule-target list and `set-access-rule` all use it. Every Seedling connection is one-way, so arrival (`in_*`) exits never gate. `set-overlay` writes a whole entry without asking, which is why `inertRulesOf` still reports inert rules.

**The link index.** `linksIndexOf(record)` walks the set once and buckets every inbound link by destination; `whatLinksHere(record, room)` answers from it in a stable order (rooms by index, exits before fallthroughs). The cache is a `WeakMap` keyed on the frozen record, so an edited set (a new object) misses automatically. `linkScanBoundOf(cost, budgetMs)` decides whether the "links here" column is affordable.

### Stamping, and room sessions inside the set

The session's identity is `payload() = {base, edits, certified}`; nothing in it is a hash. `stampLevelSetIdentity` is called once per download, in `downloadSet`, on the folded set. `downloadSet` validates first and refuses a set with errors. `provenance` is copied, never shared, so stamping a download does not stamp the session's own set. The derived atlas is never stamped. Cross-room rules such as room-name uniqueness belong to `validateLevelSet`, not to an op.

`setSessionRoomSource(session)` lets a room session resolve its room from the set session's current fold, checking the tag's `set_id`. `closeRoomSession(setSession, roomSession, room)` commits one `replace-room`, so any number of room edits become one set edit and one undo.

### The vanilla rooms

The committed `fixtures/seedling-vanilla-set.json` has 116 `embed`-sourced rooms, which a page cannot open. `levelSetExporter.vanillaRecordSet(embedSet, mapDoc)` builds a `record`-sourced version from that manifest and `flashPanel/atlases/seedling-map.json` (whose level records are the shape a set room carries), using `buildLevelSet`. Its callers are the export CLI's `--vanilla` flag and the page's `#editLoadVanilla` button; the result is not committed. By default it applies the delivered set's record patches (`seedlingSetPatches.SEEDLING_SET_PATCHES`, the set the randomizer hands the game); `{patches: []}` builds the game's own rooms instead. **The editor opens the game's rooms**: `#editLoadVanilla` calls `watchSetEditor.editorVanillaSet`, which is `vanillaRecordSet` with `{patches: []}`, and the editor's node rows and gates call the same function. An author edits the game, and the delivery's patches are applied downstream to whatever set the author makes. The two copies differ only in the rooms the patch table names. One of those patches removes L0's `moonrock`, which is the trigger for the `moonrock_target` arrival, so the game's map has one more `named_rooms` link (L0 → L2) than the delivered map. `check-seedling-editor-e3.mjs` pins the page's download to `editorVanillaSet` by digest. Rooms are joined **by path** (the record's `path` against the room's `source.embed`), never by index, so the join stays correct if either extractor's order changes. `provenance.invented` coming back empty confirms no field was guessed.

The two sets have different ids by design. The committed set keeps `seedling-vanilla-<hash>`, which the game's save stamps and the page's `atlas` base check. The derived set uses the base `seedling-vanilla-record` and records the other in `provenance.derived_from`.

**`named_rooms` arrivals are connections.** Some rooms are reached only through a manifest entry that the game dereferences from inside a trigger entity, not through an `@to` (for example `level_58` is reached only via `named_rooms.tentacle_beast_mouth`). `levelSetValidator.NAMED_ROOMS` records, per entry, which OEL element triggers it; `namedRoomArrivals` derives a connection from every room holding that trigger element to the entry's arrival position, with the entry key in the arrival id. `watcher_text` is not a warp and derives nothing. A warp whose source is a `neverEnter` room is not made.

This derivation runs only on the editor path: `deriveAtlasOf` passes `record.set.named_rooms`, while `make-seedling-playthrough-rules.mjs` calls `deriveAtlas` without it, so the committed `flashPanel/atlases/seedling-playthrough.json` is unchanged.

**The vanilla overlay.** `scripts/procgen/make-seedling-vanilla-overlay.mjs` lifts from the committed playthrough atlas everything the overlay can express and writes `seedlingDemo/fixtures/seedling-vanilla-overlay.json`. Every location and rule is built by applying a `mark-location` or `set-access-rule` op through the real adapter, so the fixture always loads. It uses `entityForLedgerRow` to find which entity a location row means. It prints, by category, what it cannot express (sub-region graphs, internal exits, per-region annotations and so on). It writes no `neverEnter` or `regions`: those decisions belong to `make-seedling-playthrough-rules.mjs`. A test derives the fixture through `deriveAtlasOf` and checks its location names match the playthrough atlas's.

**End to end on a generated set.** `buildLevelSet({link: true})` → set session → `add-room` → `connect` → `reorder` → `mark-location` → `set-access-rule` → `deriveAtlasOf` → `validateRegionAtlas` (with schema) → `compileRegionAtlas` → `rulesJsonSchemaErrors` empty → the compile report's unwired exits agree with `reachabilityOf` → `reachableRegions` covers every region with an open evaluator and drops the gated one when the evaluator refuses the rule's item → undo back to the base.

### A generated room from a world

A `flash_seedling_gen` region opens on the EDIT arm from the pipeline's Edit ▸ and the APWorld Editor's, through `seedlingDemo/seedlingGenRegionRoundTrip.js` (the entry's `regionRoundTrip`, loaded by dynamic import so the registry entry stays light).

- **What the page is handed.** A one-room `record` level set holding the room as it plays: the sidecar keeps the bare generated record, so `open` adds the `apitem`s and the door `teleporter`s the way `assembleGeneratedSeedlingSet` does (every door leads back into the room, at its own arrival).
- **What a save may change.** Tiles, and every entity except the doors and AP items. A save that moves, removes or adds a door or an AP item, or resizes the room, is refused with a sentence: those cells belong to the world (a neighbour's door lands on a door's `entrance_spawn`; a location's tag is its AP identity). Entities are compared with their attribute values as strings, because `buildLevelSet` writes every OEL attribute as a string.
- **Rules.** An edit moves no rule. A generated room's rules come from the world (`extractGenRules` copies them), and the pipeline keeps the exit fields its serializer does not write (a grown exit's `isBackExit`, from which Compile composes the back exit's gate).
- **Certification.** A changed room is re-checked by `seedlingGenRoom.certifyGenRoom`: the generator's own oracle, under the model of the room's own draw (`redrawGenRoom`, which reproduces the draw from the payload's seed, size and knobs), with every door as a wall, once for the goal cell and once for each other location (given a pickup there). The verdict is stamped on `generation.edited` (`{certified: true}` or `{certified: false, failures}`). A room that fails is saved and flagged, never refused; the entry's `regionEditStatus` turns the stamp into the flag the pipeline and the APWorld Editor show. An unedited save returns the payload byte for byte.
- **While the room is open, and after.** The page holds the host's document so that a remount re-opens the room. While the handed-over room is open, the page's LOAD doors (the box, a file, LOAD the VANILLA 116) refuse and say to close the handed-over room first, because the host takes the next close as the room's save. Closing or discarding the room releases the held document: the host already has the record, and each Edit ▸ sends its document again. The lab is the reader's again, and a later SOURCE switch keeps its set as it keeps any other (*A person's work is kept*, below): the live session, never the held document, because `validateLevelSet` refuses an edited set that reuses its id. The feature check `seedling-load-vanilla-after-handover` walks both halves.
- **The Source drop-down follows.** A host navigate sets the page's Source and side drop-downs to the arm it mounts (`showSourceFor`, the helper the boot uses too), so after Edit ▸ Source reads EDIT and re-picking it does not remount. The same feature check asserts it right after the handover.
- **Real-game rooms** (`flash_seedling`) do not open from a world. They are read-only there: their access rules come from the committed playthrough atlas, not from their layout, and a change to one goes in as a reviewed `SEEDLING_SET_PATCHES` row.

Tests: `seedlingGenRegionRoundTrip.test.js` (every committed generated room through the APWorld Editor's door; the refusals; certification; an edited room assembled into its world's set and solved on the JS runtime), `procgenPipeline/pipelineRoomEdit.test.js` (every generated room of the sphere presets round-tripped unedited recompiles byte-identically), and the in-app row `procgen-pipeline-seedling-gen-edit-round-trip` (the real page).

## The WORLD — one session over several set documents (`procgenCore/world*.js`)

A world is a set session whose rooms are not all one substrate. **The bundle is the world**: its members are a `level-set`, a `region-library`, and a `world` document holding the manifest, both parts' overlays and the links between them. The overlays live inside the `world` document because a bundle has exactly one entry per kind. A `world` document is recognised by shape: a `parts` object plus a `links` array.

**Three modules, all substrate-free.** `worldDocument.js` (the shape, its refusals and re-keying helpers), `worldDerivation.js` (the merge) and `worldSetAdapter.js` (the composite session) take each part's adapter, readers and record converters as parameters. The part kinds are `WORLD_PART_KINDS` (`level-set`, `region-library`).

**Region ids are namespaced `<part>.<region_id>`** (`namespacedRegionId`). A dot never appears in a committed region id and cannot form the `__` sub-region separator, so splitting on the first dot recovers the pair; a part id may not contain one. Each part's atlas comes from its own derivation; the merge renames regions with `atlasOps`' `rename-region` and concatenates, keeping each region object (`map_ref`, `substrate`, exits, key order) verbatim. The merged atlas passes the normal `validateRegionAtlas`.

- `tile_space.map_document` names the world, so the validator's map-resolution pass is not available for a world atlas; each part resolved its own before the merge.
- `tile_space.tile_size` is the start part's; a disagreement is reported as a note.

**A world link displaces a part-internal connection.** A generated Seedling set has no spare exit, so linking one to the maze would otherwise be impossible. The part's own connection on that exit is unwired first and the displacement is reported by name. A connection an earlier world link made is not displaced; `atlasOps.connect` refuses the second link instead.

**The composite grid** is the parts' rooms concatenated: `bounds` is `{w: Σ widths, h: 1}`, a global index resolves to `(part, local)`, and room ops are forwarded to the owning part with the index re-based and the part's refusal prefixed. `add-room` and `reorder` are addressed by part name (`PART_ADDRESSED_OP_KINDS`), because a reorder cannot cross parts. `set-field` writes the world's `name`/`description` (`WORLD_FIELDS`), or a part's when one is named. The session stores the world-level op, never the re-based one, so replay on undo addresses the right part.

**A cross-part link is a different op shape.** A part's own `connect` takes an array pair; a world link is `connect {from: {part, room, exit}, to: {…}, one_way}` with objects naming derived atlas exit ids. `one_way` is required, since Seedling and maze defaults disagree.

**The cell descriptor gains `part` and `substrate`**, both read-only. `writeOps` strips them, and `apply` checks a cross-part paste.

**`compileRegionAtlas` accepts injected sidecar builders**: `options.sidecarBuilders` is merged over the built-in rows, and the refusal's list of buildable substrates is derived from the merged table.

### The world editor page

The world editor is the maze lab's SET arm: `mazeRoom/lab.html?source=set&world=<bundle>.zip`. A bare `world.json` is refused, because a world names its parts and holds no rooms. Each part is validated by its own validator (`validateLevelSet`, `validateRegionLibrary`), then bound to the world by `doc_id`. The strip shows both parts' rooms, each badged with its substrate (read from `readCell().substrate`). A maze cell is drawn by the maze painter; a Seedling cell is drawn as a card, because `lab.html` does not import Seedling's painter.

A room opens in its own substrate's editor: a maze room on `lab.html`'s canvas, a Seedling room in `watch.html`'s EDIT arm in an iframe on the page (the page and arm come from the registry entry's `roomEditor`). Opening rooms of two substrates at once is refused. The page names which session an undo will reach.

Cross-part links are authored from derived exit ids, and any displacement is previewed before the press by asking the merge. The download is one bundle with one stamp (`world_id` minted at the press): the world, both parts, each part's companion, and the compiled `rules.json` and atlas. Beside it is an **all-maze `rules.json`** (`worldRulesJsonOf` with a `projectRegions` hook that strips each region's `substrate` so the maze row compiles everything), because a mixed world does not yet play in the app.

**End to end on a mixed world.** Two generated Seedling rooms and two entries of `frontend/region-libraries/demo-maze-pack.json` → a world with a maze-internal link and one Seedling→maze link → `deriveWorldAtlas` → `validateRegionAtlas` clean → `compileRegionAtlas` → `rulesJsonSchemaErrors` empty → `report.substrates` = `{flash_seedling: 2, maze: 2}` → every region reachable from the Seedling start → `buildWarehouse` holds four regions across two load events → undo back to the base. Removing the crossing makes the two maze regions unreachable, which the REPORT names and the export refuses.

## The Seedling editor on the page (`watch.html`)

`?source=edit` is the page's EDIT arm, beside REPLAY, SOLVE, MANUAL and GENERATE. It must be asked for by name; `?level=N` alone never opens the editor.

**One edit panel, two hosts.** `#editPanel`, mounted by `seedlingDemo/watchEditor.js` over `procgenCore/editorView.js`, is shown in both the EDIT and GENERATE arms. In EDIT the host is an `editCore.createEditSession`, so `base` + edits is the whole identity. In GENERATE the host is a session-shaped object over the generation ladder's state, folding through `watchEdit.editState`, so GENERATE payloads and `?gen=` replays are unchanged. GENERATE's click-to-anchor template gesture is a page tool of the same view.

**Launching, loading and saving.** `?source=edit&level=N` opens an `atlas` base, checked against the vanilla set's `set_id`. The LOAD box recognises a payload, a raw OEL or a level set by shape; a `generate` base is refused ("open it from GENERATE"). Downloads are the payload, the room as OEL and the whole set with the edited room replaced; the page never writes to `fixtures/`. ▶ load in wasm ships the room as a one-room set with an empty input tape, for keyboard play. "Open in editor" in GENERATE hands the record and its `base` tag across in memory.

### The palette

- **Entity types** come from the whole `.oep` schema: a `<datalist>` grouped by the project file's folders, with a `<select>` to narrow suggestions. The type field stays free text, so an undeclared type can still be placed (and is then refused by `buildLevelWorld` if the model cannot build it). The attribute form is generated from the declaration's values and ranges and writes the JSON box, which remains the single source of the op. Empty means omitted.
- **The default place type** is `watchEditor.DEFAULT_PLACE_TYPE`, checked at import against the first body the generator palette places.
- **Tiles** are addressed by column: every column of `tiles` and every pixelmask of `cliffsides`, behind a layer `<select>`. The generator's four terrain names stay as the first group and keep their own op spelling (`{terrain:'ground'}` and `{column:0}` fold to the same record but are different ops). Columns are grouped by `tileSemantics(type).kind`. Each option shows a colour swatch in the canvas's colour for that tile type. Hovering a cell prints what `readCell` returns, with each body's in-cell ordinal.
- **The tile-art palette** (`#genEditTileArt`) is a grid of one chip per column, drawn from the same sheets the room is drawn with: `watchArt.paletteTileFrame(art, layer, column)` picks the frame through the renderer's own `TILE_ART` rule for an isolated tile (autotile mask 0, an animation's first frame), and a `cliffsides` column draws `seedling:scenery/cliffside` frame = column. Clicking a chip sets the terrain `<select>`, which stays the one value the op is built from. A column whose sheet is missing, or not yet decoded, or the "Seedling art" toggle being off, shows that column's swatch (`data-fallback`). The swatches were chosen when no tileset image was served (the art was only inside the recompiled `.wasm`); the lab's content-pack art (`graphics.seedling`) removed that reason, and a `<select>` option still cannot hold an image, which is why the art is a grid beside it.
- **The body picker** (`#genEditWhich`) says which body of a cell `attrs` and `remove` address. Its default is "the LAST", which writes the bare op. Clicking a cell that holds several bodies in either mode lists them there; pick one and click that cell again to add `which`.
- **Types the JS model cannot build.** `levelWorld.ENTITY_CLASSES` covers a subset of the declared types. A room holding another type still accepts the edit; the readout names the types, and ▶ load in wasm is the certifier.

**Room flags.** `lightalpha`, `daynight`, `snow`, `blur`, `blur2`, `droplet` and `<control>` are entities in the OEL but level properties in the game. Their form uses the existing ops (a presence flag is `place`/`remove`, an attribute flag adds `attrs`), and its roster is `seedlingSemantics.LEVEL_PROPERTY_TAGS`. A new flag is placed at the origin, where the shipped rooms put theirs. Where a flag shares its cell with another entity and is not the last one, both ops address it through `which` (the form passes it only then, so a last-body flag's op is unchanged). Only `<control>`'s `fallthrough` changes the JS model (pits); the page names the wasm as the only certifier of the others.

**The gestures.** All of them are tools of the one editor view, so one is armed at a time and Escape disarms it. Each lands as one group, so one undo takes it back.

| Gesture | Key | What it does |
|---|---|---|
| BRUSH | `b` | paints, places, edits attrs or removes at each cell of a click or drag, per the brush mode |
| RECT (copy) | `r` | two clicks: the corners of the rectangle copied to the clipboard |
| PASTE | `p` | one click: the clipboard's top-left lands there, as ADD or REPLACE (`#genEditPasteMode`), filtered by field (`#genEditPasteOnly`) |
| FLOOD | `f` | one click: the 4-connected cells that look like it are repainted with the brush's target |
| FILL a rectangle | `l` | two clicks: every cell of the rectangle gets the brush's target (a PAINT column or a PLACE body) |
| CLEAR a rectangle | `x` | two clicks: every cell of the rectangle is emptied of everything, or of one field (`#genEditClearWhat`) |
| MOVE the selection | `m` | one click: the RECT selection is cut from where it was copied and pasted there (ADD or REPLACE, same filter); overlapping moves read the destination after the cut. A selection can be moved once; RECT again to move again |
| LINK a group | `k` | first click picks an entity and highlights its partners; the next click moves it into that partner's group. Shift-click gives the two a new group of their own (one edit); Shift-click the picked entity to detach it alone; click it again to drop the pick |
| NODE a rope end | `n` | first click picks a rope; the next click puts its end in that column, on the rope's own row |
| (clear the tool) | `Escape` | disarms whatever is armed |
| UNDO | `Ctrl/Cmd+Z` | the fold over a shorter list |
| REDO | `Ctrl/Cmd+Shift+Z`, `Ctrl/Cmd+Y` | re-applies the last undone edit; any new edit clears the redo list |

REDO lives in the shared edit core (`session.redo()`, `redoCount()`); the redo list is not part of the payload. A page that registers no `redo` command keeps the old keys: `Ctrl/Cmd+Shift+Z` still reaches its undo, and `Ctrl/Cmd+Y` stays unbound. The maze lab's EDIT arm registers one (`#labRedo`). GENERATE's host keeps its own redo list, valid only on the state the last undo left; a STEP, a directive or a load voids it. FILL, CLEAR, MOVE and the paste mode are the editor view's shared tools, which this panel names (Procgen Editing Core, *Shared tools, opt-in*); FILL, CLEAR and MOVE are built by the core's `rectFillOps`, `rectClearOps` and `rectMoveOps`, and the REPLACE paste by `rectReplaceOps`; the last three need the adapter's `clearOps` and refuse by name without it. Removals go through the same ops as always, so every rule that refuses a removal refuses a clear, a replace or a move the same way (an empty cell's `remove`, and a generated room's save refusing a moved door or AP item).

### Entity links

`seedlingDemo/entityLinks.js` reads what a room's entities are wired to, builds the edits and names the problems. It adds no op: a group is edited by `attrs` and a rope's end by `nodes`, so a link edit is an ordinary entry in the edit list. The overlay is drawn through `editorView`'s `shapes()`, with `#genEditShowLinks` to hide it; the shared core draws nothing of its own for it.

| Link | What the game reads | In the editor |
|---|---|---|
| Group (`tset`) | The `Activators` classes share a number; a publisher (`button`, `buttonroom`, `rope`) reaches every other one with the same `t`. A missing attribute is group 0 | Drawn publisher → responder; rewired with LINK |
| Sentinel group (`tset < 0`) | A meaning of its own to the class: on a lock "opens when the room has no enemies", on a crusher "always armed" | Not a wire. Not drawn; refused as a partner |
| Forced group | `shieldlock`, `shieldlocknorm` and `bosslock` take theirs from the constructor | Refused by name |
| Cross-room `buttonroom` (`room` is not -1) | Its `tset` is a persistence flag of that level, not a group of this room | Named in the readout; edit it with ATTRS |
| Implicit publisher | A `wand` pickup and a dying `finalboss` publish group 0 | Drawn and counted as a partner; not editable |
| Rope end (`<node>`) | `rope` alone declares nodes (Ogmo limit 1). The loader keeps the last node and passes only its `x` | Drawn; moved with NODE |

The door links (`to`, `fallthrough`) belong to the set editor's `connect` and are not part of this.

No moving platforms exist in this game, so a rope's end is the only path to edit. Removing a rope's node is not offered, because the game cannot load a rope without one, and there is nothing to reorder with one node.

**What a save refuses.** Only what the game cannot load: a rope with no node, on which the level loader dies, or reuses an earlier rope's end. AS3's `var pt` is function-scoped (`Game.as` ~2419–2427), so a nodeless rope after a noded one in the same room takes that rope's end `x`; with no earlier rope it dies on a null point. The OEL download, ▶ load, closing a room into a set and a generated room's save all refuse it with the same sentence. The payload download still works, since a payload is unfinished work and not something the game reads.

**What only warns**, in `#genEditLinkIssues`, because the room loads and plays:

| Issue | Meaning |
|---|---|
| `group-no-publisher` | Responders nothing in this room activates, which is also what a removed button leaves behind. Some shipped rooms are like this, so it cannot be a refusal |
| `group-no-responder` | A publisher wired to nothing |
| `publisher-sentinel-group` | A publisher in a negative group |
| `rope-many-nodes`, `rope-node-left`, `rope-node-row` | Extra nodes are ignored; an end left of the pulley gives a negative collider; a node's `y` is ignored |
| `tset-unread`, `tset-not-an-integer` | A `tset` on a type that never reads it; a value the game reads as 0 |

**SOLVE and links.** A link edit makes a new record, so the room is uncertified until SOLVE is pressed again, as for any edit. The readout says by name which wires SOLVE cannot see: it asks the model's own `groupResponders` for each responder and reports any that is missing (`rocklock`, `lightpole`, `fallrocklarge`, a grouped `crusher`), and it names cross-room buttons and implicit publishers.

**Groups that freeze the game** (`seedlingDemo/groupFreeze.js`). Two pass-through publishers in one group (two buttons, a button and a rope, or either with a flip-0 `buttonroom`) hand each value back and forth forever. The game throws `Maximum call stack size exceeded` once and runs no later frame. The model's census of such groups is `levelWorld.presserRecursionGroups`. `groupFreeze` only calls it and holds no rule of its own; its test is `trueLoops` ("can this group ever freeze the game").

- **The group menu** (`#genEditGroup`) appears when the typed type takes a group (the schema declares `tset` on it and its constructor does not fix it). "New group" is first and is written into the attrs box when the type changes. After it comes each group the room holds, labelled by its contents. A choice that would freeze is marked ⛔. The menu writes the attrs box's `tset`, and the box stays the one value the op is built from.
- **One chokepoint.** `mountWatchEditor` hands `editorView` a host wrapped by `guardHost`. Every op folds through the adapter, and the room is built before and after. An op that creates a freezing group, or adds a member to one, is refused by name (`reason: 'PresserFreeze'`). That covers every route: PLACE, LINK (join and Shift), NODE, ATTRS and the attribute form, paste (ADD and REPLACE), MOVE, FILL, CLEAR, FLOOD, the room-flags form, resize, and a room opened from a set. The menu's mark is the same function's answer, so the two cannot disagree. UNDO and REDO are the host's own commands and are never refused.
- **A room that already freezes** (a loaded set, an old draft, a `?edit=` payload) loads as it was. `#genEditLinkIssues` warns about it by group, and an edit that leaves every freezing group no bigger is allowed.
- **Abstains** when the next room does not build (a rope with no node yet): the builder's own refusal stands. The rope's NODE edit is then the one judged.

**SOLVE in EDIT.** SOLVE certifies the room on screen through the oracle GENERATE uses (`editSolve.solveEditedRoom` → `procgenSeedling.seedlingOracle`, whose `solve` is `procgenOracle.solve` under the record's own pins). `certifyGenRoom` does not fit: it re-draws a generated room's model from its seed and knobs, which a hand-edited room does not have. The two things the oracle needs that a room with no ladder does not carry are inputs on the page:

- **the goal** (`#editSolveGoal`), one of the room's own (`editSolveGoals`): each pickup, AP item or chest, then each exit. An exit that leads to another level is listed and refused by name, because the oracle's level source is this one record. A room with no goal refuses by name (`NO_GOAL_REFUSAL`).
- **the inventory** (`#editSolveItems`), seam item flags as JSON; `{}` means none, and the verdict names what it was solved under.

The boot is the spawn the still frame drew the player at. A SOLVED verdict stamps `setCertified(true)`, and ▶ load ships the room as a one-room set with the certification tape and the model's expected end state, through the same builder GENERATE's ship uses; any other verdict stamps `false` and shows the oracle's text. An edit makes a new record, so a later edit leaves the room uncertified until SOLVE is pressed again. `window.__editorEdit.solve` reports the last solve and whether it is about the room on screen.

**Resize.** Width, height and anchor build one `resize` op. `resizeWarnings` previews what would be lost, without blocking; a crop that would drop a tile or entity is refused by the op and the refusal is printed verbatim.

### The maze lab link

**find this room in the MAZE LAB** (`#editMazeFind`, in the identity section of the EDIT arm) looks up the open room's converted maze room and shows a link that opens it in the maze lab in a new tab (`mazeRoom/lab.html?source=edit&preset=<id>&region=<region>`, the maze lab's own preset link), so the two views can be compared side by side. Nothing is fetched until the button is pressed; the first press reads `presets/preset_files.json` and the Seedling presets' rules files (about 2 MB), and after that the link follows the room through edits and newly opened rooms. `seedlingDemo/seedlingMazeLink.js` does the finding; it names no preset and no level:

- **Which vanilla level the room is** is decided by content: the room's base record (as opened, before this session's edits) has the same `width`, `height`, `layers` and `entities` as one level of the map document, or as one level of the randomizer's delivered (patched) set. This covers an atlas base, a room of a loaded vanilla set (whose records carry no level number) and a pasted OEL of a vanilla room.
- **Which maze rooms convert it**: every preset folder in the index with `has_procgen_data` for the map document's `game`; in its rules, every player whose `region_atlas.map_document` is the map this page reads; every `substrate: "maze"` sidecar whose `playable_payload.level` is that level. Each is checked through `mazeLabPreset.resolvePresetRegion`, so an offered link is one the maze lab opens. When a level has several maze rooms, a list offers them all, the preset that converts the most levels first.
- **An edited room** links to its unedited original, and the note says how many edits the maze lab will not show. A level that the delivered set patches names the patches.
- **No link**, with the reason on the line, for a generated room, a room that matches no vanilla level by content, and a level that no preset converts (level 81, which no door reaches).

The reverse link is on the maze lab page: a converted room opened there by preset link (or a paste of the maze lab's own save box from one) shows **open level N in the Seedling editor ↗**, which opens `watch.html?source=edit&level=N` (*Opening a preset room* in the maze lab page).

Tests: `seedlingMazeLink.test.js` and `check-seedling-editor-e1.mjs` claim 10.

### The set editor on this page

A level set loaded in the LOAD box, or `#editLoadVanilla` (which derives the vanilla rooms as a `record` set from the map extract and manifest the page already holds, fetching nothing), opens a set session through `seedlingDemo/watchSetEditor.js`, the Seedling binding of `mountSetEditor` ([Procgen Editing Core](./editing-core.md#the-set-editor)). The room adapter's `levelSetSource` is `setSessionRoomSource(session)`. An overlay pasted into the box is recognised by shape: its `rooms` is an object keyed by index, where a set's is an array.

- **The overview** is one canvas that shows either the MAP (below; the default) or the STRIP. `#editSetMapView` toggles it and `?setView=strip` opens on the strip.
- **The strip** shows one cell per room, matching the adapter's one-row grid. Exits are drawn as arcs above it, one line per pair of rooms; a two-way door is one line with two heads. The selected room's incoming links are highlighted. Thumbnails are drawn by the page's `previewLevel` into an offscreen canvas with its readouts turned off. It is kept because RECT/PASTE between sets addresses a range of room INDICES, which reads as a contiguous run only here.
- **Linking** is a two-click page tool: click the source room, then the target, and one `connect` lands. The return door is chosen by ordinal; a target without that exit is refused with its real count.
- **Two sessions, one undo key.** The overview (map or strip) binds its keys to its canvas, the room editor to the document, and a stopper keeps one keypress from reaching both. The identity line says which session an undo will hit. An open room keeps its edits when the set around it changes ([below](#a-room-stays-open-when-the-set-around-it-changes)). Download is refused while a room session holds unsaved edits.
- **Forms** are derived: the manifest form from `SET_FIELDS`, `named_rooms` keys and arrival positions from `levelSetValidator.NAMED_ROOMS`, the music range from the game's song list. Rule targets are recomputed when the record or selection changes (an op, an undo, a selection), never per keystroke. Arrival (`in_*`) exits are marked as gating nothing.
- **REPORT** runs `rulesJsonOf(session, deps, {compileRegionAtlas})` and lists: `validateLevelSet`, `validateRegionAtlas` with schema, unwired exits by room and ordinal, every free edge (read from the compiled rules, whose `access_rule` is what the world will do), every authored rule that reaches no compiled edge, unreachable regions by name, and the overlay's location count against the compiled one. The `rules.json` download is disabled, with its reason shown, while the graph does not close, the set is invalid or a rule is inert; the set and overlay downloads stay available. A room with no door at all is dropped by the derivation, so what the reachability check catches is an island of two or more rooms linked only to each other. On the map, the rooms holding those unreachable regions are then hatched in red (below).
- **Downloads.** `downloadSet(session)` validates, stamps once and returns the set, the stamped overlay and the `apMappingInvalidation` companion. `rules.json` is written with `stringifyRulesJson`. ▶ load in wasm ships the whole set through `validatedChunks`, booting at the manifest's `start`.
- **After an edit, the doors carry the edited set.** If the set changes after REPORT, `rules.json`, the bundle and *Open in APWorld Editor* run REPORT again on the current set before handing anything over (Procgen Editing Core, § The set editor). The bundle's rules and `region-atlas` member therefore name the edited set's own `seedling-lab-<8 hex>`, not the id from the earlier REPORT. Until a door or REPORT runs, the note under the REPORT rows says they describe the earlier set.
- **What a set is when it leaves the page.** `seedlingDemo/watchSetIdentity.js` holds three facts, and the page and its checks read them from that one file:
  - **The game is Seedling.** The set adapter's `deps.atlas` is `{game: SEEDLING_ATLAS_GAME, mapDocument: 'watch.html set editor'}`. `SEEDLING_ATLAS_GAME` (`'seedling'`) lives in `seedlingAtlasDerivation.js`, and the maze lab re-exports it. Every room therefore compiles as `flash_seedling`, the substrate the player's registry knows. The map document stays a label: it names no file the player can fetch.
  - **Each set has its own fingerprint.** REPORT compiles a stamped copy of the derived atlas. First, `tile_space.map_source` is set to `level-set-rooms-<hash>`, a hash of the rooms the compile was given. The atlas alone does not see a room's tiles or its plain entities, so without this step two sets differing by one tile got one id. Then `stampAtlasIdentity(copy, 'seedling-lab')` stamps it. The id is `seedling-lab-<8 hex>`; `region_atlas[p].atlas_id` and every sidecar's `atlas_ref` carry it. The `seedling-lab` base keeps every lab id distinct from the served ids (`flashPanel/atlases/atlas_files.json`). The player treats an id it does not serve as a custom set. The report's own atlas stays unstamped. The bundle's `region-atlas` member is the stamped copy (`atlasAtDoor`), so the app's Presets panel puts it in the host atlas cache under the id the rules name. The Region Map then draws the set as Seedling, with real room sizes and squares.
  - ***Open in APWorld Editor* carries the same atlas.** The hand-over sends the stamped copy beside the rules (`atlases`), and the Seedling lab panel puts it in the host atlas cache before the APWorld Editor's Apply loads the rules. So a set opened through that door gets the same map as its bundle: the Region Map uses the hook layout, every room has its real size and every square sits on its tile. Rows: `check-procgen-lab-hosting.mjs` claim 13 (the frame really sends it) and `region-map-lab-apworld-door-seedling-set`.
  - ***Open in APWorld Editor* carries the level set too, so the set plays.** The hand-over also sends the set's own level-set document (`levelSets`): the `level-set` member of the same download the bundle writes, sent only when its content hash and `set_id` are the ones the handed rules name (`region_atlas[p].level_set`). The Seedling lab panel checks it again before keeping it: it computes the hash itself and never trusts a hash the document claims about itself. A set that passes goes into the host's level-set cache (`putLevelSets`, as the bundle door does) before the rules go over. After Apply, the Flash panel plays that set's rooms on both runtimes, and Edit ▸ opens a room of it back in the lab. A hand-over that carries no set (an older page), or one whose set does not hash to the rules' content hash, is refused by name in the panel's note and nothing is kept. The rules still go over, and the Flash panel says *"This set can't be played yet"*. The original rooms are never played under these rules, and neither is a different version of the set. Right after the bundle door with the same set, Apply starts no new game: the running game already plays that set. Rows: `check-procgen-lab-hosting.mjs` claim 14, `seedling-{js,wasm}-runtime-lab-apworld-door-set-plays-held-rooms` (with Edit ▸ on js), `seedling-{js,wasm}-runtime-lab-apworld-door-set-starts-no-game` (no set, and a tampered set) and `seedling-js-runtime-lab-apworld-door-after-bundle-measured`.
  - **A playing set is never pushed out, and versions sit side by side** (document library B5). The app keeps sets by set id AND fingerprint (`procgenCore/levelSetCache.js`), so an edited version handed over beside an earlier one does not replace it: rules naming the earlier version still play the earlier rooms. It keeps at most 4 sets that nothing is playing; a 5th, from either door, drops the oldest of those, and the lab panel's note names it (id and fingerprint). The set a running game plays is HELD by that game and never dropped, however many sets follow, so its Edit ▸ and a re-load of its rules keep working. A set the app does not hold is read from the document library by its fingerprint, when the library has it ([The app reads the library](./editing-core.md#the-app-reads-the-library)). Pinned in `procgenLabPanel.test.js` ("(J2 retired)", "(J6 retired)") and measured in-app by `seedling-js-runtime-lab-library-running-version-held` and its wasm twin.
  - **The rules carry the set and its atlas, so one rules.json plays** (SC). Every door's rules hold the stamped set (`region_atlas[p].level_set_document`) and the stamped atlas (`atlas_document`) beside their references, and the player checks each against its reference before using it. A rules.json loaded alone, with no bundle and no library, plays the set's own rooms. Procgen Editing Core, § The rules carry the set and its atlas, has the details. The door rows above that hand over a set or rely on the library use rules with those two fields removed (`referenceOnlyRules`), which is what a rules.json written before SC is.
  - **Nothing pretends to play.** The compile runs with `flashPanel: false`, so the rules carry no `flash_panel` block. The Flash panel starts no game for them; it reports "no game configured" on both runtimes. The player cannot deliver a lab set's own rooms yet.
- **Lifetimes.** Each LOAD remounts the panel on its own lifetime, so an old mount's listeners never act on a new session.

### The map

The map (`seedlingDemo/seedlingSetMap.js`, handed to the shared mount as `overviewMap`) is a 2D layout of the set **derived from its exits**. The layout, stability rule and drawing are shared with the maze lab's map (`procgenCore/setMapLayout.js`); this file holds Seedling's half, which way a door leads. The game stores no room position (a room is an id), so nothing about the map is stored: not in the set, its OEL or the overlay. A set always renders as derived, and every click is still answered as a room index.

**Opening it.** In the app: the **Seedling Procgen Lab** tab, Source **EDIT**, **LOAD the VANILLA 116 as `xml`**; the map is the overview of the set section below (standalone: `watch.html?source=edit&level=1`, the same button). The Tutorials panel's feature check *Seedling lab: open the level-set map* (`tutorials/content/checks/seedlingSetMap.js`, walk row `feature-check-seedling-set-map`) walks those clicks and selects one room on the map, finding its cell on the page's map at run time.

**Which way a door leads.** A door within 20% of an edge of its room leads through that edge; an interior door takes the side its arrival lands on in the target, reversed; anything else (most stairs, pits, `named_rooms` arrivals) has no direction. Over the vanilla 116 most doors lead through their own edge, and most teleporters leave one edge and arrive at the opposite edge of the target, which is what makes a direction honest.

**The layout.** Breadth-first from the manifest's `start` room: a room reached through a directed door goes one cell that way, or to the nearest free cell on that side; a room reached without a direction takes the nearest free cell; rooms no link reaches start a new group to the right. A uniform grid cannot honour every door (a hub room has several on one side), so the layout aims for the right side rather than adjacency; a unit row pins that the directions place more links on their side than a direction-blind layout does.

**Stability.** The layout is a function of the exit graph alone, so an edit that changes no door moves nothing. While the rooms stay the same rooms (count, names and sizes), a `connect`, a `disconnect` or their undo moves **no** room: the new link is drawn where it falls. A renumbering (`add-room`, `remove-room`, `reorder`) re-derives the layout, and RE-LAYOUT (`#editSetMapRelayout`) asks for it at any time.

**What it draws.** Each room's still (the strip's thumbnail, letterboxed) in its own cell. Doors are one line per pair of rooms, two heads for two-way; pits and `named_rooms` arrivals are separate lines, marked `pit` and `★` (the key is spelled out when highlighted). The selected room's links in and out are highlighted, and its doors are ticked with their ordinals.

**Unreachable rooms.** After REPORT, each room holding a region REPORT names unreachable is hatched and outlined in red, with a legend line under the map (`#editSetMapUnreachable`). A region is joined to its room through the report's own derived atlas (`map_ref`, `procgenCore/setMapUnreachable.js`, re-exported by `seedlingDemo/seedlingSetMapUnreachable.js`); a room where only some of its regions are unreachable gets a dashed outline instead. The marks are only drawn while the set is the one REPORT ran over: any edit or undo clears them, and the legend says to run REPORT again. Nothing is marked before the first REPORT. The maze lab's map marks them the same way (Maze Lab, § The set arm).

**Gestures on the map** (the room editor's table above holds the rest):

| Gesture | Key | What it does |
|---|---|---|
| SELECT | click (nothing armed) | selects the room; its links in and out are highlighted |
| OPEN | double-click | opens the room in the room editor, as the rooms table's OPEN does |
| CONNECT | `c` | the source room, optionally a door tick on it (picks that exit), then the target: one `connect`, with the return door from `#editSetTargetExit` |
| DISCONNECT | `d` | first click on a link picks the door it means (the room at the nearer end; the exit list chooses among several) and says what the op will do, the ordinal shift included (`#editSetMapNote`); a second click on the same link applies one `disconnect`. A pit or a `named_rooms` arrival is refused by name |
| PAN | drag (press, move 4 px or more, release) | moves the map with the pointer; a drag is never read as a click |
| ZOOM | `+` / `=`, `-` (or the − / + buttons) | zooms about the middle of the view |
| ZOOM AT THE POINTER | Ctrl+wheel (a trackpad pinch) | zooms keeping the point under the pointer where it is. The plain wheel still scrolls the page |
| FIT | `0` or **fit** | every room inside the view, both ways |
| CENTRE ON START | **centre on start** (`#editSetCentreStart`) | puts the manifest's start room in the middle of the view, at the same zoom |
| (clear the tool) | `Escape` | disarms CONNECT or DISCONNECT and drops a picked link |
| UNDO / REDO | `Ctrl/Cmd+Z` with the map focused | the SET session's undo |

Every refusal is the adapter's own sentence (self-join, a return ordinal the target lacks, an exit with children, a door a location is marked on). Tests: `seedlingEditorE3.test.js`, the `overviewMap` rows of `procgenCore/setEditorView.test.js`, and the browser row `scripts/procgen/check-seedling-editor-e3.mjs`.

**The camera.** The map opens exactly as it did before it had a camera: the canvas is the whole map at zoom 1 and the panel's scroll bars move it. The first pan, zoom, FIT or CENTRE ON START switches to the camera (`procgenCore/setMapCamera.js` over `procgenCore/mapCamera.js`, the Region Map panel's camera): the canvas becomes the camera's view, and from then on the camera pans and zooms. Where the map is bigger than its panel the view is the part of the panel that was showing. Where the map is smaller (a small set) the view takes the room the panel can give: the panel's width, and the panel's CSS `max-height` (640 px on both labs, the height a large set's map already gets), so zooming in and FIT have room to grow into, and FIT on a small set zooms IN. Nothing jumps at the switch: a drag or a Ctrl+wheel keeps every point of the map on the same screen pixel (the canvas only grows right and down), and `+` / `-` put the middle of what was showing at the middle of the new view before they zoom. Resizing the page while the camera is on gives the view the panel's new width and keeps the map point at its top-left corner. Every click is read through the camera, so select, OPEN, CONNECT, the door ticks and DISCONNECT pick what is drawn under the pointer at any pan or zoom. Toggling to the strip and back opens the map at the start view again. The readout `__editorEdit.set.map` gives `camera` (`x`, `y`: the map point at the middle of the canvas; `zoom`; `engaged`), `viewport` and `start`; its `zoom`, `frame` and `cells` are as drawn. Tests: `procgenCore/setMapCamera.test.js`, the camera rows of `procgenCore/setEditorView.test.js`, and section 8 of `check-seedling-editor-e3.mjs` (`scripts/procgen/setMapCameraClaims.js`, the same claims the maze lab runs; its small-set claims run on a small Seedling set).

**Control ids.** `genEdit*` is a control both arms mount; `edit*` is a control only the EDIT arm has (inside `#editOnly`). `scripts/procgen/check-seedling-editor-arm.mjs` checks this over the live DOM.

**The OEL round trip.** Over all shipped rooms, `record → recordToOel → parseOelLevel → record` is a value fixed point, and parsing each disk `.oel` reproduces the committed atlas record. The writer's bytes are not identical to Ogmo's: it adds a trailing newline, the extract drops tiles outside the room rectangle, and it escapes a raw `>` inside an attribute value.

### Saving to the library

The set editor saves into the browser's document library by itself ([Procgen Editing Core](./editing-core.md#the-document-library)). Nothing is restored when the page loads: a fresh page opens with no set, as before, and the library is read only when *Recent sets…* is pressed.

- **When it saves.** The mount's `onSetChange({why})` reaches `seedlingDemo/watchLibrary.js`. A room CLOSE (`room-close`), a REPORT (`report`), any of the three downloads (`download`) and *Open in APWorld Editor* (`handover`) each save a numbered version. An edit (`op`) saves the tab's rolling draft 750 ms after the last edit (`DRAFT_DEBOUNCE_MS`); a save point cancels a pending draft, because the version holds those edits. A selection (`select`) and the rooms table's OPEN (`room`) save nothing. The rules are `watchLibraryCore.js`'s.
- **What a version holds.** The bundle's members at that moment: the set and overlay from `downloadSet(session)`, and the rules and atlas from `reportOf` and `atlasAtDoor`, the functions the doors call, recomputed over the record at the save point (never an earlier REPORT). So a version's set has the bundle's `level-set` fingerprint and the one the handed rules name. A draft holds the set and overlay, stamped but not validated. A save point that finds the set invalid, or that cannot compile rules, saves a draft marked won't-play with the reason, and no version (`watchLibraryMembers.js`).
- **Where the work runs.** The saving runs in one module worker per page (`watchLibraryWorker.js`, over `watchLibraryEngine.js`), created at the first save. The page only copies the record into the message: about 10 ms on the vanilla 116, against about 400 ms of report, stamping and hashing in the worker. The writer's modules are loaded by a dynamic `import()` at the first save, so a page that never saves fetches nothing new.
- **Lineage.** The first save of a session starts a lineage; every later save uses it, with `parent` set to the last numbered version. A set loaded from the box, a file, the vanilla button or a host starts a new lineage. A set opened from *Recent sets* continues its own, with `parent` set to the opened version. If the lineage was cleared in the Storage panel, the next save starts a new one, once, and the status says so.
- **The status line** (`#editLibraryStatus`) says "Saved: version N of <label>", "Draft saved", "Draft saved (won't play: <why>)", "NOT saved — storage full", "NOT saved — <why>" or "Not saved — library unavailable (<why>)". A full storage also raises the app's storage banner in the lab's own document. The session and every download are untouched when a save fails.
- **Recent sets.** *Recent sets…* (`#editLoadRecent`) lists each lineage with its newest version and its drafts (marked DRAFT, and won't-play with the reason). Open reads the set and overlay by fingerprint and loads them through `takeLevelSet`, the LOAD box's own door. A read that is not `held` is shown by name. With no library database yet it says "nothing saved yet" and creates none.
- **Hiding and closing the tab.** A pending draft is written at once when the page is hidden (`visibilitychange`) and on `pagehide`. Switching tabs or minimising is safe: the write finishes while the page stays alive. Closing the tab or navigating away within about a second of the last edit can lose that last draft (measured: an immediate close never completes the write); the previous save stays.
- **"Leave site?"** (⚖ the maintainer, "Warn only if unsaved"). While something is unsaved — a draft waiting out its 750 ms, or a save on its way to the library — the page arms the browser's own leave warning (`window.onbeforeunload`, `createLeaveGuard` in `watchLibraryCore.js`), and it disarms it the moment the save lands. A tab with nothing unsaved has no handler at all, so it leaves without a question. Browsers show the box only on a page the person has clicked or typed in; the in-app checks press buttons from code, so no box appears there and nothing waits on one (measured: `seedling-lab-library-leave-warning-navigation`). `__labLibrary.leaveArmed` reads the state.
- **In the app.** The app's Presets panel lists the same library under **Lab sets**: every saved set, newest first, with all its versions and drafts. Load on a version loads it as a downloaded bundle is loaded (its rules, level set and region atlas, each read by fingerprint), so the Flash panel plays that version and the Region Map draws its atlas. A draft is listed, marked, with Load disabled (no rules).
- **Play it after Edit ▸** (document library B7). When the lab closes a room that the Flash panel's **Edit ▸** handed over, the panel says *"Edit ▸ the lab closed room N of <set>: saved as version 1 of "<name>" —"* with a **Play it** button. It finds that version by CONTENT: the edited set's hash through the lab's own stamp (`stampedSetOf`) against the set member of a `room-close` version saved since the hand-over (`procgenCore/labCloseVersion.js`), reading the library a few times over about 16 s, because the lab's writer files the version a moment after the close. Each Edit ▸ is a new set in the lab, so its close is version 1 of a NEW entry in the Lab sets list, not a new version of the set being played. **Play it** loads that version exactly as the Lab sets Load does (`presets.loadLabVersion`); nothing swaps without the press. When it cannot offer it, the line says why and shows no button: the library is unavailable, the lab saved only a draft that won't play, no version arrived in time, or another load replaced the game. Rows: `flashPanelEditPlayIt.test.js`, `labCloseVersion.test.js`, and the in-app `seedling-js-runtime-lab-edit-play-it`.
- **Edit ▸ of a Lab sets version continues its lineage** (F3, lab-edit-version-lineage; ⚖ the maintainer 2026-12-03). When the game plays a version loaded from Presets ▸ Lab sets (or by Play it), Edit ▸ asks `presets.labOriginOf` and the hand-over carries `library: {lineageId, parent}` BESIDE the set (labProtocol's optional `procgenLab:load` field; never inside the document, whose hash is pinned). The lab checks it in its own library before using it (`watchLibrary.checkHandedLineage` → `watchLibraryCore.handedLineageVerdict`: the entry is held, in that lineage, numbered, and its set member has the handed set's hash; the database name is read without fixing it). It then starts its writer on that lineage, so the close is version N+1 (parent = the version that was playing) and the offer says *"saved as version 2 of …"*. Otherwise the close is a new entry, as before, and the lab's status line says why (*"Edits here save as a NEW lab set — …"*). A lineage cleared after the check still re-mints once (B2). Any other load (a preset, the original game, a bundle, even one with the same content) starts a new entry; the Flash panel's log says *"… as a new lab set (<why>)"*. Rows: `labSetsSection.test.js`, `flashPanelEditPlayIt.test.js`, `watchLibraryCore.test.js`, `labRoomEditor.test.js`, `procgenLabPanel.test.js`, `labProtocol.test.js`, and the in-app `seedling-js-runtime-lab-edit-version-lineage`. `procgenLab:load` has a second optional field, `original` (F2): a view-only maze room's original, beside the document, for the maze lab's *Make an editable copy* (see `maze-lab.md`).
- **Which database.** `?libraryDb=<name>` names it (every test does). A page under automation (`navigator.webdriver`) without the parameter uses a name of its own per page load, so automated runs never write the app's library. Otherwise it is `archipelago-cc-document-library`.
- **Keeping the library** (⚖ the maintainer, "Ask once, at first save"). At the first save that lands, the page asks the browser once to keep this site's storage for sure (`navigator.storage.persist()`, `createPersistOnce` in `watchLibraryCore.js`), unless it already does. **Firefox shows its one-time permission prompt then**; Chromium answers by itself from how much the site is used, without a prompt (under the test driver it answers "not granted", measured). The answer is the line under the status (`#editLibraryPersist`) and `__labLibrary.persist`. A refusal or an error changes nothing else: the save stands, and a best-effort library can still be cleared by the browser when space runs low, so a download stays the backup.

Tests: `seedlingDemo/watchLibraryCore.test.js` (also the leave warning both ways and the single `persist()` call), the browser row `scripts/procgen/check-seedling-lab-library.mjs` (save points, reload, Recent sets, won't-play, storage full, two tabs, a cleared lineage, a hidden page), and the in-app row `seedling-lab-library-leave-warning-navigation`.

### A person's work is kept

⚖ The maintainer 2026-12-21. `seedlingDemo/watchKeepWork.js` answers, for everything that would replace what the page holds, whether it goes on, asks or is refused, and holds the sentences. The page asks it (`keepWork`) before anything changes: the menu, the address, the held document, the library.

| what arrives | a room open with edits | a level with edits (not opened from the set), in EDIT or GENERATE | a changed set |
|---|---|---|---|
| the SOURCE or SIDE menu | refused | asks; GENERATE's level goes along to SOLVE and MANUAL without a question | kept, and back in EDIT |
| a room of the set, opened | refused by the set's note, also when it is the open room itself | asks | kept |
| STEP, RUN-ALL, RESET, CLEAR in GENERATE | can't happen | asks | kept |
| Edit ▸ of another panel | refused | refused | refused while it isn't saved |
| a set by the lab panel's SEND | refused | refused | refused while it isn't saved |
| an overlay by SEND | refused | refused | refused until its edits are undone |
| a level by SEND | refused | refused | kept |
| a set or an overlay in the LOAD box, a file, Recent sets, the vanilla button | refused | goes on, the level stays | a set replaces it; an overlay is refused by the set's note |
| a level in the LOAD box | refused | asks | kept |

- **The set is kept while another view is up** (`keptSet` in `watchViewer.js`): its session with its undo, its overlay, the unsaved mark and the library entry, with no room open. The other views never show it. A panel's document whose room is still open is a different thing, and has its own holder (`hostSetDocument`).
- **What counts as an edit.** A room's edits are those not yet written by CLOSE; undone, they don't count. A level's edits don't count once it is downloaded, as at the level box. A room of a set that came through the LOAD box counts as a level, because there is no open room to CLOSE it into.
- **A level pasted over a room without edits** ends that room, so CLOSE can't write the level into the set.
- **A room that is over takes no edit.** CLOSE leaves the room on the screen and puts the tool down; a later stroke, UNDO or REDO is refused. The same holds for a room that ended in another way (removed, or another set loaded over it), with a sentence of its own; it holds too when the REMOVE is undone, until OPEN is pressed. A room that was closed first keeps the sentence of CLOSE. `roomOver` in `watchViewer.js` says which (`refusingWhenOver`); a room from the LOAD box is a level and takes edits. ⛔ The refusal sits on the EDIT session's own adapter, as the `pressRefusal` that `editCore` asks for every finished press. A level or room file loaded over such a room brings its own edits, which are no presses: `openBase` lifts the refusal while it replays them, and puts it back when the load fails.
- **A generated level's edits** are unsaved until "Download level JSON + trace" holds them, or while the level differs from the one `?gen=` or a SEND brought in. A changed set beside it is named first. The question at STEP, RUN-ALL and RESET comes after the form was checked and before anything is taken from it.
- **The first saves wait for the library's writer** (`writeEarlySaves`), each with the set and the library entry it was made for, so a set changed in the page's first moment is under *Recent sets* even when another one was loaded at once, or EDIT was left at once (`writeLateSaves`: a writer of no view writes them, and the next EDIT goes on in the same entry).
- **After "Open in editor"** the edits made in GENERATE are part of the level, and EDIT still counts them as unsaved, unless they were downloaded there. Only "Download the ROOM as OEL" keeps such a level's edits, also those made in EDIT; UNDO doesn't take GENERATE's back. SEND and Edit ▸ are refused with a sentence that names that button.
- **A generated level's file says the step it was made at** (`step` in the payload), and a load stops there. A file without it runs to the form's target, as before.
- ⚠ Known limits: the OEL download is refused for a rope without its end node. SOLVE and MANUAL show GENERATE's edited level, but back in GENERATE its edits are gone. A pasted OEL without a level number is called "Level 0" in the questions.

Tests: `seedlingDemo/watchKeepWork.test.js` (every case and sentence), `seedlingDemo/watchEarlySaves.test.js`, and the in-app rows `seedling-lab-keeps-work`, `seedling-lab-keeps-rooms`, `seedling-lab-keeps-generated`, `seedling-lab-closed-room-loads-edits`, `seedling-lab-keeps-made-in-edit`, `seedling-lab-made-level-loads-again` and `seedling-lab-saves-after-edit-is-left`.

### A room stays open when the set around it changes

In both labs (⚖ the maintainer 2026-12-21). ADD, REMOVE, ▲, ▼ and their UNDO leave an open room open, with its edits, its undo and its redo. `followRoom` (`procgenCore/setRoomFollow.js`) keeps it:

- **Its number is asked for, not told.** The room is known by its token (`roomBookOf`), and every reader asks `now()` first, which looks at the set's record. No way of changing the set can be forgotten.
- **The room numbers inside it are always those of now**, in the set's room and in the person's own edits. A room that is gone gets a number past the end of the list, one of its own, and its real number back when an UNDO brings the room back. What the person copied (RECT) is renumbered too, so PASTE and MOVE can't name another room. A number typed into the PLACE form stays as typed.
- **Its own REMOVE** leaves it on the screen under its name, as "(no longer in this set)". With edits, opening another room, loading, leaving through SOURCE and downloading are refused; the text says that undoing set changes keeps the edits and that CLOSE drops them (`setRoomTexts.js`, `labOpeningTexts.js`). A room whose ADD was undone can't come back, and the text says that instead.
- **A refusal on the set's note line that names the open room follows its number** (`noteOnOpenRoom` in `setEditorView.js`): NOT DOWNLOADED, NOT BUNDLED, and in the Seedling lab the one for opening a room. The maze lab says that last one on the status line, where the next change of the set writes its own sentence.
- **CLOSE** writes the room at its number of now. What leads to a room that is gone is left out, one sentence each.
- **A door changed in the set meanwhile** (`mergeRoomDoors` in `seedlingSetAdapter.js`): a door the room's edits left alone is the set's of now, also when it was disconnected there. One they moved, changed, deleted or made is the room's. A door is found by its kind and place. If the set had connected a door that is the room's, the other room's door still leads here, and the lab says so.
- **Over another SOURCE.** A panel's document that was changed here has the stamp of before. `takeLevelSet` checks it as a stamped copy, because the page itself changed it (`savedHash` beside the held document); every document from outside is checked by its own stamp.

There is no REDO of set changes in either lab. Tests: `mazeRoom/setRoomFollow.test.js`, `procgenCore/setEditorView.test.js`, and one in-app row per lab, `seedling-lab-open-room-stays` and `maze-lab-open-room-stays`.

## Related documentation

- [Procgen Editing Core](./editing-core.md) — the edit core, editor view, set-editor mount and overlay shape
- [Flash Substrate](./flash.md) — Seedling rooms as pipeline regions
- [Seedling Real-Game Bot](./seedling-bot.md) — the bot, the tape and the level generator
- [Architecture](./architecture.md) — where editing sits in the overall flow
