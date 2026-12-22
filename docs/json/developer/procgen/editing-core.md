# Procgen Editing Core

The substrate-free editing machinery in `frontend/modules/procgenCore/`: the edit core and editor view that every level editor is built on, the adapter contract a substrate implements, the shared toolkit for `rules.json` and region-atlas documents, and the set editor that edits a whole collection of rooms.

Everything described here is pure JavaScript with no substrate import. A test (`procgenCore/bindingContract.test.js`) reads the `procgenCore/` directory and fails if any module in it imports from `seedlingDemo/`, `mazeRoom/` or `flashPanel/`, so a new module is under that rule as soon as it exists. Substrate knowledge always arrives as a parameter. The Seedling side of these editors is in [The Seedling Editor](./seedling-editor.md).

## The edit core (`procgenCore/editCore.js`)

The edit core knows nothing about any substrate. The caller supplies an **adapter**, a plain object; the core registers none and imports none.

| Member | Contract |
|---|---|
| `name` | What a refusal calls the substrate. |
| `apply(record, op)` | Apply one atomic op and return `{ok, op, description, record?, reason?}`. The returned `op` is the resolved one, with any random parameter already drawn. `ok: false` is a refusal with a sentence. The input record is never mutated. `reason` is optional and names a refusal class (not a sentence) so a page can branch on it; the core never invents one. |
| `equal(a, b)` | Record equality — the "did anything change" test. |
| `bounds(record)` | `{w, h}`, the cell grid. |
| `readCell(record, x, y)` | A closed, comparable cell descriptor. |
| `writeOps(descriptor, x, y)` | The atomic ops that make a cell match the descriptor — the inverse of `readCell`, emitting ops only for fields the descriptor has. |
| `bases` (optional) | `{kind: (tag) => record}` — how a payload's `base` tag becomes a record. Absent means the page resolves it. |
| `clearOps` (optional) | `(record, tx, ty, {fields, incoming}) => op[]` — the ops that empty the named descriptor fields of one cell (`fields: null` for all), skipping what `incoming` is about to overwrite. Needed by clear, replace paste and move. |
| `pressRefusal(before, after, op)` (optional) | Asked by `session.apply` about a FINISHED press (a group once, as a whole): `null`, or `{reason, description}` to refuse it, with nothing taken. It may change none of the three. Anything else, or a throw, fails by the adapter's name. `applyOne`, `foldEdits`, undo and redo never ask, so a group may pass through a step it would refuse and a recorded list always replays. Only the maze room's adapter declares one ([The Maze Lab Page](./maze-lab.md)). |

`assertAdapter` checks this shape. `assertAdapterBehaviour(adapter, {record, op, refused, cell, other})` checks the eight behaviours the functions below rely on: positive integer bounds, `apply` follows its contract, `apply` does not mutate its input, `equal` is true of a record against itself and false after a real op, a refusal carries a sentence, `writeOps` returns an array, and `readCell` → `writeOps` → `readCell` reproduces the descriptor **at a different cell** (on the same cell, a `writeOps` that returns nothing would pass), and a declared `pressRefusal` answers its contract and changes nothing it is handed. It ships from the core so the next adapter author can run it.

`resolveBase(adapter, tag)` routes a `{kind, …}` tag to the adapter's `bases`; the core never interprets the tag itself. A kind the adapter does not offer, and an adapter with no `bases`, are refused with different sentences.

### The functions

| Function | What it does |
|---|---|
| `foldEdits(adapter, base, ops)` | base → ops in order → `{record, applied, steps, dropped}`. The one reconstruction. `steps` carries each applied op with the adapter's sentence, so a page's readout needs no second pass. |
| `createEditSession(adapter, baseRecord, {base, certified, edits})` | `apply`, `undo`, `redo`, `redoCount`, `ops`, `record`, `certified`, `setCertified`, `payload`. `payload()` is `{base, edits, certified}`, where `base` is an opaque tag. `redo` re-applies the last undone op through `applyOne`; a new applied edit clears the redo list, a refused op or a no-op does not, and the list is never part of the payload. `edits` are ops the level already has: the session opens on their fold (the one undo uses), without `pressRefusal`. |
| `group(label, ops)` | A stroke, fill or paste: applied all-or-nothing, one entry in the op list, one undo. Nested groups are refused. |
| `rectCopy` / `rectPasteOps` | Copy a rectangle of descriptors; paste it back as one group, clipped to the destination. `only: '<field>'` filters to one descriptor field (`tilesOnly` and `entitiesOnly` are aliases, `FILTER_ALIASES`); a field the descriptor lacks is refused. |
| `floodOps` | Repaint the 4-connected component of cells whose descriptor matches the seed's, as one group (using `gridFlood.reachableFrom`). |
| `rectFillOps` | Write one descriptor into every cell of a rectangle, as one group. |
| `rectClearOps` / `rectReplaceOps` / `rectMoveOps` | Empty a rectangle (all fields or the named ones); paste a clip so each landed cell ends up holding exactly the clip's kept fields; cut a rectangle and paste it elsewhere as one group, reading the destination after the cut. All three need the adapter's optional `clearOps` and refuse by name without it. |
| `describeOps(ops)` | The readout line, for example `3 edit(s) (1 group of 12)`. |

### Two rules

1. **Identity is `base` + `ops`.** Undo is the fold over a shorter list — never an inverse op or a stack of records — so a level reached by undoing is byte-identical to one that never had the undone edit.
2. **A no-op is not an edit.** "Did this change anything" is asked of the record through the adapter's `equal`, never of the op. A click that paints a cell with the tile it already has leaves the edit count and the certification alone.

The core never judges whether an edit is legal for the game. Editing is free; certification is the guard. Every refusal in the core is about the shape of an op or an adapter.

`editCore.test.js` tests the core against a toy adapter defined in the test file and imports nothing from any substrate, so the core cannot quietly depend on one.

### Adapters

| Adapter | Document | Cell space |
|---|---|---|
| `mazeRoom/mazeEditAdapter.js` | a maze room (wraps `mazeRoomEditor.applyEditOp`) | yes |
| `seedlingDemo/seedlingEditAdapter.js` | a Seedling room (wraps `watchEdit`) | yes |
| `seedlingDemo/seedlingSetAdapter.js`, `mazeRoom/mazeSetAdapter.js`, `procgenCore/worldSetAdapter.js` | a set of rooms (one-row grid) | yes |
| `regionMarkingTool/atlasEditAdapter.js` | a region atlas | yes (per level) |
| `bounceRegionEditor/bounceEditAdapter.js` | a bounce level | no |
| `apworldEditor/rulesEditAdapter.js` | a `rules.json` | no |

**Cell-less adapters.** `bounds`, `readCell` and `writeOps` are the cell-space trio (`CELL_SPACE_MEMBERS`). A document that is not a grid of cells — a bounce level places platforms at fractional pixel positions, and a `rules.json` has no canvas — declares all three absent. `hasCellSpace` requires all three or none; a partial trio is refused as a mis-typed adapter. For a cell-less adapter, `rectCopy`, `rectPasteOps`, `floodOps`, `descriptorFieldsOf` and `mountEditorView` refuse by name, and `assertAdapterBehaviour` skips the three cell-space checks (listed in `CELL_SPACE_LAWS`) only when the caller passes `say`, so the skip is always reported.

**Key order is content for documents.** The three document adapters (atlas, bounce level, rules document) use `procgenCore/deepEqualKeyOrder.js` as `equal`. It is deliberately not `canonicalJson`, which sorts keys and is right for cell descriptors. A document's key order is part of its committed bytes, so a sorting `equal` would report a key-order-only op as a no-op while the saved bytes changed. The walk checks `a === b` first at every depth, which is cheap because every op module here is copy-on-write.

## The editor view (`procgenCore/editorView.js`)

`mountEditorView` is the DOM half of the edit core and the one place on a page that decides what a press on the canvas does. It imports only `editCore.js`. It owns four things:

1. **The canvas tool — one `armed` value.** `brush`, `rect`, `paste`, `flood` (`TOOLS`), a page tool, or nothing; `Escape` clears it. A **page tool** is `{id, label, key, at(cell)}`, for gestures the page brings (Seedling's click-to-anchor template placement, the set editor's two-click link).
2. **A stroke is one group.** A drag paints every cell it visits, once each and in order, and records one `group`, so one undo removes the whole stroke. The click the browser fires after release is swallowed.
3. **The command table is the one writer of the key map.** The page supplies `{id, label, key, run}` rows; the view adds the four tools and `Escape`. Two rows claiming one key are refused. `Ctrl/Cmd+Z` resolves to the page's own `undo` row, and `Ctrl/Cmd+Shift+Z` and `Ctrl/Cmd+Y` to its `redo` row (`REDO_COMMAND_ID`) when it has one; a page without one keeps `Ctrl/Cmd+Shift+Z` on undo. A page option `replace: true` makes PASTE use `rectReplaceOps`, and `clipOrigin` says where the clip was copied from.
4. **The selection overlay.** The page draws the substrate; the view draws, on its own element, the rectangle being copied and the paste anchor. Hover stays the page's. A page may add shapes through an optional `shapes()`, drawn after the view's own.

**Shared tools, opt-in.** FILL (`l`), CLEAR (`x`) and MOVE (`m`) (`EDIT_TOOLS`), with the paste-mode control, live in the view but are mounted only when a page names them: a string id in `tools`, among the page's own tool objects and in the page's order. A page that names none gets the four tools and nothing else. FILL and CLEAR are two-click rectangles (`rectFillOps` with the page's `floodTarget()`, `rectClearOps`), and a pending first corner belongs to the tool that set it: switching to any other tool, FILL↔CLEAR and Escape included, drops it and stops drawing its mark, while re-arming the same tool keeps it; MOVE spends the RECT selection at one click (`rectMoveOps`, with the paste options) and refuses a second move of the same selection. Each lands as one group. The page's inputs come through `editTools`: `fillRefusal` (FILL's sentence when there is no target), `isRefusal(e)` (a page error class reported as a refusal rather than rethrown), `clearWhat` (a `<select>` the view fills with the descriptor's fields, refilled by `refreshEditTools()`) and `pasteMode` (a `<select>` filled with `PASTE_MODES`; at `replace`, PASTE and MOVE carry `replace: true`). The handle reports `pasteMode` and `clipSpent`. The tools' own marks (the first corner, the MOVE source outline) are drawn after the page's shapes. The Seedling edit panel names all three. The maze lab's EDIT arm names all three too, with a CLEAR select and no paste-mode control; see [The edit tools](./maze-lab.md#the-edit-tools).

Shapes are in cell space with fractions allowed (the centre of cell 3 is `{x: 3.5}`). The kinds are `rect`, `paste` and `polyline` (`SHAPE_KINDS`); `arrow` and `arrowBack` are flags on a polyline, and a head is drawn along the last segment. `assertShape` validates a shape and refuses an unknown kind by name.

Everything substrate-specific is injected and refused by name if missing: `cellAt` (canvas geometry), `brushOp` (the palette as an op template), `floodTarget`, `pasteOptions`, `clipWarnings` (printed before a paste lands) and `say`. `brushOp` returns an op, `null` (nothing armed) or `{refused}` (the palette cannot build an op, with the reason).

The returned handle has `repaint()`, which asks `shapes()` again and repaints the overlay without touching the armed tool or firing `onChange`. A host that resizes the target canvas after mounting calls it.

The view is mounted on the maze lab page's EDIT arm, on `watch.html`'s edit panel, and on the set editor's room strip. Each mount has its own lifetime, so a remount never leaves an old listener attached.

## The rules.json and atlas toolkit (`procgenCore/`)

Shared modules for the documents every substrate uses:

| Module | What it provides |
|---|---|
| `contentIdentity.js` | `stableStringify`, `fnv`, `computeContentHash(doc, {idKey})`, `stampIdentity(doc, {idKey, defaultBase, baseId})` — content-hash ids for atlases, libraries, pools, level sets and datasets. |
| `rulesGraph.js` | `regionsOf`, `startRegionsOf`, `walkRulesGraph`, `walkRuleTrees`, `walkRuleTree`, `ruleTreeSlots`, `reachableRegions` — walkers over a `rules.json` region graph and its rule trees. |
| `ruleItemNames.js` | `itemNamesInDocument` and friends — every item name a document's rules reference. |
| `apIdNamespaces.js` | The register of every Archipelago id base in use, with provenance, plus `allocateIdsBySortedName`. |
| `jsonSchemaCheck.js` | A draft-07 evaluator over the keywords this repo's schemas use: `schemaErrors`, `ruleSchemaErrors`, `rulesJsonSchemaErrors`, `atlasSchemaErrors`. `jsonSchemaFiles.js` is the node-only loader. |
| `atlasOps.js` | `applyAtlasOp(atlas, op)` over `ATLAS_OP_KINDS`, pure and copy-on-write; also `deriveEdgeSide` and `unwiredExits`. |
| `ruleTreeOps.js` | `getRuleAt`, `replaceRuleAt`, `removeRuleAt`, `wrapRuleAt`, `ruleTreePaths` — path-addressed rule-tree edits, copy-on-write. |
| `deepEqualKeyOrder.js` | Deep equality in which key order counts (see above). |
| `setEditorCore.js` | The set editor's substrate-free calculations: `roomRowsOf`, `moveOrder` and the renumbering mappings, `openRoomAfterChange`, the `OVERVIEW` strip layout and `exitArrowShapes`, `gateabilityOf`, `inertRulesOf`, `freeEdgesOf`, `reportOver`. |
| `setOverlay.js` | `createSetOverlay(spec)` — the shape of a set's authored overlay — and `applyOverlayRules(atlas, byRoom)`. |
| `setEditorView.js` | `mountSetEditor(opts)` — the set editor's DOM (see below). |
| `setMapLayout.js` | The set MAP's substrate-free half: `canonicalLayout`, the sticky rule, `frameOf`, `mapLinkShapes`, door ticks and picking, behind `createSetMapProvider(reader)`. A substrate's reader says which links a set has and which way each door leads (`seedlingDemo/seedlingSetMap.js`, `mazeRoom/mazeSetMap.js`). |
| `mapCamera.js` | **Pure, imports nothing.** The 2D camera `{x, y, zoom}` (the WORLD point at the viewport's centre, screen px per world px): `worldToScreen`, `screenToWorld`, `viewRect`, `zoomAround` (keeps a screen point fixed), `panBy`, `fitCamera` (both axes), `centreOn`, `easeCamera`, `MIN_ZOOM`/`MAX_ZOOM`/`clampZoom`. Used by the Region Map panel (`regionMap/`) and, through `setMapCamera.js`, by the set map. |
| `setMapCamera.js` | **Pure.** The set map's camera over a provider's frame: `homeView` (the identity over a canvas the frame's size — the opening view, drawn with no transform), `engagedView` (after the first gesture: per axis, the panel's visible window where the frame is bigger than the panel, else the room the panel gives — its width, and the `max-height` the mount passes as `roomHeight`; `anchor` `'pixels'` keeps every on-screen point on its pixel, `'centre'` puts the window's centre at the view's centre), `resizeView` (a resized panel, the top-left kept), `transformOf`, `rectToScreen`, `zoomAt` / `zoomAtCentre`, `panScreen`, `fitFrame` (every room, both axes), `centreOnRect`, `DRAG_THRESHOLD_PX`. |
| `worldDocument.js`, `worldDerivation.js`, `worldSetAdapter.js` | A world: one session over several set documents. See [The Seedling Editor](./seedling-editor.md#the-world--one-session-over-several-set-documents-procgencoreworldjs). |
| `labRoomEnvelope.js` | The envelope a lab page sends to its host while a set session is open. |
| `labOpening.js` | One room opened by another panel and how it ended: the opening's id, its states, and the page's keeper. See [When an edited room is saved](./stepped-pipeline.md#when-an-edited-room-is-saved). |
| `documentLibrary.js`, `documentLibraryMemory.js`, `documentLibraryIdb.js` | The shared document library: versions of whole document packages, read only by fingerprint. See below. |

### Content identity

Committed documents carry ids built by one algorithm: a sorted-key recursive stringify, FNV-1a/32 over UTF-16 code units, computed over the document minus `provenance` and minus its own id key, written as eight lowercase hex digits appended to a base id. Save files keyed on a `set_id`, presets naming an `atlas_id` and the byte-identity checks under `scripts/procgen/` all depend on it, so changing any part moves them all. `contentIdentity.test.js` recomputes the ids of the committed documents. Other hashes in the repo (`shared/rulesHash.js`, the JtA `paramsHash`, omsi's hash, seed derivations) are separate and not part of this family.

### The document library

`documentLibrary.js` keeps versions of whole document packages (a set with its overlay, atlas and rules, or any other group of documents) in one browser database, `archipelago-cc-document-library`, shared by every page of the app. The Storage panel lists and clears it (below). The Seedling lab is its first writer ([Seedling editor](./seedling-editor.md#saving-to-the-library)) and the Flash panel its first reader ([below](#the-app-reads-the-library)); the other writers and readers come in later slices. Its browser checks are the in-app rows `document-library-idb`, `storage-panel-document-library-row` and `storage-panel-document-library-other-tab-hold`.

- **The files.** `documentLibrary.js` is pure and imports only `contentIdentity.js`. Its storage backend is injected: `documentLibraryMemory.js` (in memory, with IndexedDB's transaction behaviour: one transaction at a time, all or nothing, values copied in and out) for tests, and `documentLibraryIdb.js`, the only app module that opens an IndexedDB database. The database opens on the first call, not when the module loads. When there is no `indexedDB`, the open fails, or the database has a newer schema, every call answers `unavailable`.
- **A version** (an *entry*) belongs to a *lineage*, a family id the library mints the first time a family is saved. Saved versions are numbered 1, 2, 3… per lineage, and the number is taken inside the save's transaction, so two tabs never get the same one. A *draft* has no number: there is one rolling draft per tab per lineage, and the tab's next draft or its next numbered version replaces it. A version is saved because of a save point (`room-close`, `report`, `download`, `handover`); a draft is saved because of `draft`. A set that fails validation may be saved only as a draft, with `wont_play` set to the reason, and every read reports that mark.
- **Documents are stored by content.** Each member is `{role, idKey, doc}`. The library makes the canonical string itself (`stableStringify` of the document minus `provenance` and its id key, the same input as `computeContentHash`), so a stored row's key is always the hash of its own bytes. Versions that share an unchanged document store it once. A member that carries its own canonical string or any other field, and a body that does not survive a JSON round trip, are refused by name (`LibraryWriteError`, codes in `WRITE_REFUSAL`). A document whose `provenance.content_hash` disagrees with its content is stored with that field replaced by the computed hash, and the save's `notes` name the old and new values. It is not refused, because a lab session's set keeps its base's stamp through every edit and is re-stamped only at download.
- **There is no read without a fingerprint.** `get({idKey, docId, contentHash})` needs all three. A missing one throws `LibraryReadError` (codes in `READ_REFUSAL`). The library recomputes the hash of the stored bytes on every read. The answers are `held` (the document, and the entries that name it), `absent`, `mismatch` (other hashes are held under that id, listed), `corrupt` (the stored bytes no longer match their key, never served) and `unavailable`. `getEntry`, `entriesOf` and `lineages` list metadata only.
- **Holds and cleanup.** `hold(entryId, {kind, tab_id})` marks a version as in use. A `game` or `world` hold stays live while `heartbeat` is called within 10 minutes (`HOLD_STALE_MS`). The window is long because a browser throttles the timers of a hidden tab, so a game left playing in the background heartbeats late. The holder heartbeats every 10 s while visible, and again on `visibilitychange` and `pageshow`. A `pin` lasts until `release`. Cleanup runs inside every save for that lineage, and `cleanup({now})` runs it for all lineages. It keeps the last 10 numbered versions of each lineage, its head, and every version with a live hold. It deletes the rest, then any document no remaining version names. It also deletes a draft older than 7 days (`DRAFT_MAX_AGE_MS`) that has no live hold, since a tab closed without a save point leaves its draft behind. It never deletes a numbered version for its age, never deletes a lineage, and never deletes anything to make room. A write the browser refuses (a full quota) answers `failed` and writes nothing.
- **Listing and clearing.** `inventory()` lists each lineage with its version and draft counts, its distinct body bytes, and its live holds from any tab (the holds store is read, not the page's memory). `deleteLineage(lineageId)` deletes a lineage with all its entries and every document no remaining entry names. It is refused by name (`{status: 'refused', why: 'held', heldBy}`) while any of its entries has a live hold. `deleteDrafts({lineageId?})` deletes every draft that nothing holds and names the ones it kept. Each is one readwrite transaction that re-reads the holds, and the browser's state is an answer (`unavailable`, `failed`), never a throw.
- **The Storage panel** draws the library under *Your data*. It is declared as `{ idb: 'archipelago-cc-document-library', … }` in the `procgenLab` module's `moduleInfo.storage` (the module the two lab panels share; it has no panel), once for every writer. The panel reaches the library by a document-relative dynamic `import()`, so the library stays out of `dist/bundle.js`. Each draw runs `cleanup` first, but only when the database already exists, so the panel never creates it. A writer whose save answers `failed` calls `reportLibraryWriteFailure` (`app/core/storageQuota.js`), which raises the storage banner for a full quota.


### The app reads the library

The app keeps the level sets it was handed in `procgenCore/levelSetCache.js`, a synchronous FRONT keyed by `(set_id, content_hash)`; the document library is the store of record behind it (document library B5).
- **The key.** `get(setId, contentHash)` needs both: without a hash it throws `LevelSetCacheReadError` (`read-missing-content-hash`). It answers `held`, `absent`, or `mismatch` with the other hashes held under that id (`held_hashes`); a mismatched body is never served. Two versions of one set are two entries.
- **The bound.** At most 4 entries that nothing holds (`LEVEL_SET_CACHE_LIMIT`), FIFO by last put. `hold(ref)` / `release(ref)` (counted) keep an entry out of the bound, so a running game's set is never evicted. `put` returns what it evicted.
- **A miss is filled from the library.** `levelSetReference.ensureHeld(cache, ref, {library})`: a front hit answers at once; a miss reads `library.get({idKey: 'set_id', docId, contentHash})` (the library recomputes the fingerprint from its stored bytes), checks the id and hash, and puts the body in the front. Any other answer is passed on by name (`absent`, `mismatch`, `corrupt`, `unavailable`) and nothing is put, so the player shows its own named refusal. It never falls back to another version of the id.
- **Where it runs.** The Flash panel calls it before each of its reads of the front: `_customSetRefusal` (the question every Seedling start asks first), Edit ▸, and the randomizer load (`seedlingRandomizerWiring.loadSeedlingRandomizer`, before its `heldLevelSetOf`). That load re-checks after the read that it is still the panel's (the same adapter, the same mount key) and otherwise stops by name (`stale`). The read is outside the delivery step's no-await window. The JS runtime and the wasm page never read the front: they are handed the rooms.
- **Holds.** A game holds the version it plays from the moment its rooms are chosen (`flashPanelUI._setHeldSetEdit`, `procgenCore/levelSetLibrary.js` `createLevelSetHolder`): in the front, and, when the library has that document, in the library too (`hold(entry, {kind: 'game', tab_id, what})`), so cleanup and the Storage panel's Clear leave it alone. The holder heartbeats every 10 s and on `visibilitychange` and `pageshow`, releases on `pagehide` (holding again on a `pageshow` from the back/forward cache) and when the next load or the panel's close ends the game, and holds again when a heartbeat answers `gone`. A set the library does not have (a bundle's, door A's) is held in the front only.
- **No swap.** Nothing in the app listens for saves: a new version saved in a lab changes nothing in a running game. Its rooms change only when a new load is started.
- **Which database.** The library's own rule (`documentLibrary.libraryDbNameOf`, shared with the lab writer): `?libraryDb=` on the page, else a per-page-load name under automation, else `archipelago-cc-document-library`. A test row points the app at its own database with `levelSetLibrarySource.dbName` and puts it back to `null`. A browser that never saved a set answers `absent` and no database is made.
- **The app's list (B6).** The Presets panel's *Lab sets* section lists the library's lineages and every version, newest first, drafts marked (`procgenCore/labSetList.js`, pure and game-neutral; `presets/labSetsSection.js`, imported at the section's first open). Load reads each member of a version by fingerprint and hands them to the bundle door's own intake (`presetUI.intakeBundleMembers`), so a version loads exactly as its downloaded bundle would. Any member not `held` is named and nothing is put; a won't-play or rules-less entry is listed with Load disabled. Load is a press: a version loaded while a game runs is started the way a bundle file loaded then is.
- **Boot weight.** `levelSetLibrary.js` imports nothing statically; the library's modules are fetched document-relative on the first miss, so `dist/bundle.js` carries none of them.

Tests: `procgenCore/levelSetCache.test.js`, `procgenCore/levelSetLibrary.test.js`, `flashPanel/seedlingLibraryFill.test.js`, and the in-app rows `seedling-js-runtime-lab-library-plays-saved-version`, `seedling-js-runtime-lab-library-running-version-held` and their wasm twins; for the list, `procgenCore/labSetList.test.js`, `presets/labSetsSection.test.js` and `seedling-{js,wasm}-runtime-lab-sets-list-loads-version`.

### The rules carry the set and its atlas

A lab-made rules.json carries what it needs to play, so the file alone plays (SC; ⚖ the maintainer 2026-11-29, "Self-contained lab Seedling", then "include it in the play slice"). Each slot the lab writes has, beside its references:
- **`region_atlas[p].level_set_document`** — the stamped level set itself. `level_set = {set_id, content_hash}` is unchanged and is its check. `levelSetReference.levelSetSlotFieldsOf(set)` writes both.
- **`region_atlas[p].atlas_document`** — the stamped region atlas the rules were compiled from (the bundle's `region-atlas` member). `atlas_id` is its check.
- **The writer.** The lab compile (`seedlingDemo/watchSetIdentity.js` `labSlotFieldsOf`) writes all three fields, so every door that takes the compile's rules carries them: the rules.json download, the bundle's `rules` member, the library's numbered version and *Open in APWorld Editor*. The Python round trip (world_generator → Generate.py) keeps them: the slot's `region_atlas` block is carried whole (`test/test_lab_carried_documents_roundtrip.py`).
- **The set's reader** is `levelSetReference.js`. `levelSetRefOf` attaches the slot's own copy to the reference (that slot only), and both readers judge it FIRST (`carriedLevelSetVerdict`): `ensureHeld` before the front and the library, and `heldLevelSetOf` for a caller with no library. A copy whose `set_id` and RECOMPUTED content hash (`levelSetContentHash`, the writer's own function) are the reference's is put into the front (source `rules`). Anything else (malformed, another set, edited after its stamp) answers `refused` with a named `why`; nothing is put, and the front and the library are not asked in its place. A refused copy stays refused even when the front already holds the stamped set. `heldLevelSetOf`'s `ref` is always the plain `{set_id, content_hash}`. There is no memo: a vanilla-size body hashes in ~35 ms, about six times per load, never per frame.
- **The atlas's reader** is `procgenCore/carriedAtlas.js` `carriedAtlasOf(rules, player)` → `{atlas, why}` (`embedded`, `no-slot`, `no-id`, `no-document`, `id-mismatch`, `stamp-mismatch`). It is pure and game-neutral: the document is used only when its `atlas_id` is the slot's and re-stamping it with `contentIdentity.stampIdentity` (the recipe `stampAtlasIdentity` uses, under the id's own base) gives the same id. It never reads or writes a cache. The player's atlas arm (`seedlingRandomizerWiring.loadSeedlingRandomizer`) asks the host's atlas cache first and this only on a miss, and names a refused copy in its refusal. There is no memo (~8 ms per verify, once per load).
- **What a person sees.** One lab rules.json, loaded with nothing else (no bundle, no library), plays the lab set on both runtimes. The Flash panel's log says "the rules' own copy filled level set …". The Region Map (and the Region Graph's map look) draws every room at its real shape too: on a cache miss `atlasCache.hookCtxFor` serves the rules' own atlas through `carriedAtlasOf` (SC2; cache first, never filed).
- **Old files.** Rules that carry only the references take the path above unchanged: the front, then the library, then the player's named refusal. The test helper `procgenCore/levelSetReference.testkit.js` `referenceOnlyRules` makes one on purpose.
- **Size.** A vanilla-116 set adds ~0.53 MB canonical and its atlas ~0.12 MB. The default indent-2 rules.json goes from 0.57 MB to about 6 MB, and MINIFY gives about 0.88 MB. A library version stores the set twice, once as its `set` member and once inside its `rules` member.

Tests: `procgenCore/levelSetCarried.test.js`, `procgenCore/carriedAtlas.test.js`, `flashPanel/seedlingCarriedRules.test.js`, `seedlingDemo/watchSetIdentity.test.js`, and the in-app rows `seedling-{js,wasm}-runtime-lab-rules-alone-plays` and `region-map-lab-rules-alone-seedling-set`.
### Walking a rules.json

`startRegionsOf` accepts both shapes of `start_regions` — the object form `{"1": {default: […], available: […]}}` used by committed files, and the array form `{"1": […]}` found in test fixtures — and returns `{default, available}`.

A rule tree's sub-rules sit where `ruleTreeSlots` says: `children[i]`, then every rule node under `args` (`args.<key>`, `args.<key>[i]`, a helper call's positional `args[i]`), then `kwargs`. A slot is recognised by shape (a plain object with a string `rule`), never by rule kind; an array or a typed `{type: …}` value is data.

`reachableRegions` takes the rule evaluator as a parameter, because the repo has several rule interpreters and the toolkit commits to none. With no evaluator every edge is open, and the answer is purely structural.

### The id register

`apIdNamespaces.js` records every id base already used in committed data; nothing in it may move. Each row names where the literal lives and what breaks if it changes. A census sweeps the tree for id-base literals and for the `ap_id_offset` fields in per-game configs, and fails on any value the table does not declare. Item ids and location ids are separate Archipelago id spaces, so an item base equal to a location base is not a collision.

### Schema checking

The repo ships no JSON-Schema library for JavaScript; `jsonSchemaCheck.js` covers the keywords `rules.schema.json` and `region-atlas.schema.json` use. An unknown assertion keyword throws by name, so the checker never reports "valid" for something it did not understand. Every entry point takes the parsed schema as a parameter, because `procgenCore/` is loaded by browser pages and a `node:fs` import would break them; `jsonSchemaFiles.js` does the disk read in node. `validateRegionAtlas` runs the structural pass first when given a schema, so a malformed document is reported as a shape error rather than a cascade of reference errors.

Tests run the schemas over every committed atlas in `flashPanel/atlases/` and every committed preset `rules.json`. The atlas connection item is closed (`additionalProperties: false`), so declaring a field such as `vanilla_layout.connections[].one_way` actually constrains it.

## Op vocabularies

Every document editor here uses pure ops: take a document and an op, return a new document, never mutate the input, and share structure along untouched branches. Copy-on-write is what lets an editor hold, log and undo an edit, and it keeps builds that apply many ops (such as the Seedling playthrough atlas) from cloning the whole document per op.

**Key order is preserved exactly:** an overwritten key keeps its position, a new key is appended, and a dropped key is deleted rather than set to `undefined`. Atlases are byte-checked, and key order is part of those bytes.

### Atlas ops (`atlasOps.js`)

The kinds are `ATLAS_OP_KINDS`: region, exit, internal-exit, location and sub-region add/remove/set ops, `connect`/`disconnect`/`unwire`, `rename-region`, the inspector field setters (`set-game`, `set-name`, `set-region-name`, `set-rules-source`, `set-exit-rule`, `set-location-item`), and `apply-analysis`.

- `rename-region` refuses an id that is already used. The Archipelago projection allocates ids by name, so two regions with one id would silently merge.
- `connect` enforces that each endpoint is used at most once, and accepts `one_way`.
- `apply-analysis` is one op carrying the analyzer's proposal as plain JSON (`applyRegionAnalysis` merges analyzer rows with hand-authored ones), so accepting a region split replays deterministically and can be undone.
- `set-exit-rule` takes `null` to clear and refuses an omitted `access_rule`, because `undefined` does not survive a JSON round trip.

**The atlas adapter** (`regionMarkingTool/atlasEditAdapter.js`) makes the region marking tool an edit session, so it has undo; `AtlasSession` wraps `createEditSession`. Its cell descriptor is `{region, exit, entrance, location}` (ids, not objects). A tile carries no sub-region — membership is recomputed by the analyzer — so a location's `sub_region` rides inside the location. Region bounds are local to a level, so the adapter needs a `levelView()` answering `{level, width, height}`; a session opened without one (every headless caller) refuses the cell-space members by name. `writeOps` can write a tile's location (`add-location`) and entrance (`set-entrance-tile`); membership of `exit_tiles` has no op.

### Rule-tree ops (`ruleTreeOps.js`)

A path step is a child index or a named slot from `ruleTreeSlots`; `ruleTreePaths` lists the same slots `walkRuleTree` visits. A named slot can be replaced but not removed.

### rules.json ops (`apworldEditor/rulesDocOps.js`)

The APWorld editor is an edit session too, so it has undo. Its `rulesDoc` is a getter over `session.record()`. The vocabulary is `RULES_OP_KINDS` (`applyRulesDocOp`), and `rulesEditAdapter` is the cell-less `{name, apply, equal}`.

- **Refusals come from the validator.** An op that could break a reference (`delete-region`, `delete-item`) runs `validateRules` over the document it would produce and quotes the first new error. Each has a `…Ops(doc, name)` builder whose list the caller wraps in one `group`.
- **Renames are single ops** that cascade to every reference.
- **Reload is a session boundary; Clear is an op.** A document arriving from outside (the app's publish, the marking tool's hand-off, Reload) starts a new session. Clear is undoable. Apply publishes `session.record()` without resetting the session.
- **An op's payload is copied on entry.** `set-rule-tree`, `set-completion-condition` and `set-item-field` carry JSON that the caller (the rule-tree editor) may keep editing in place. `applyRulesDocOp` copies the op first and returns the copy as the resolved op, so the record and the edit list never alias the caller's object.

## The set editor

A **set** is a collection of rooms edited as one document: a Seedling level set, or a maze region library. The set session's record is `{set, overlay}` (or `{library, overlay}`), and the region atlas is derived from it on demand rather than stored. The Seedling set adapter and its ops are described in [The Seedling Editor](./seedling-editor.md#the-seedling-set-session-seedlingdemoseedlingsetadapterjs).

`mountSetEditor` (`procgenCore/setEditorView.js`) is the set editor's DOM: the room strip and its thumbnail cache, the two-click link gesture, the rooms table, the manifest and room forms, the rule box, the REPORT and the downloads. It is mounted by two pages over the same `edit*` element ids: `watch.html`'s SET arm (bound by `seedlingDemo/watchSetEditor.js`) and `mazeRoom/lab.html?source=set` (bound by `mazeRoom/mazeSetLab.js`).

### Mount parameters

Every substrate-specific input is a named parameter, checked by name at mount so a missing one fails immediately rather than several renders later. The page also passes `compileRegionAtlas` and `validateRegionAtlas`, which the mount does not import itself.

| Parameter | What it is |
|---|---|
| `adapterFns` | `ADAPTER_FNS`: `readSetCell`, `exitsOfRoom`, `whatLinksHere`, `bounds`, `validateForDownload`, `deriveAtlasOf`, `rulesJsonOf`, `closeRoomSession`, `download`. |
| `document` | `{kind, noun, validator, idOf, docOf}` — what the REPORT calls the document and which half of the record it is. |
| `ruleKeys` | `{exit, location}` — the overlay's rule-key builders, so the `exit:` / `loc:` prefixes are never typed as literals. |
| `forms` | `{manifestRows(), roomRows()}` — the set-level and room-level form fields. |
| `exits` | `{valueOf, labelOf, addressOf, targetOptions, disconnectOp}` — a Seedling exit is addressed by ordinal, a maze exit by `exit_id`. |
| `locations` | `{options(cell), emptyWhy, targetOf(value)}` — a Seedling location is an entity at exact pixels; a maze location is an `items[]` index. |
| `drawRoomStill(canvas, cell, index)`, `stillKey(cell)` | The page draws its own substrate; the mount only blits. The key says when a thumbnail is stale. |
| `linkBound(record)` | `{ok, why}` — whether the link scan is affordable, said out loud either way. |
| `isRefusal`, `rulesSchema`, `addRoomOp(at)` | The substrate's refusal classes, the parsed `rules.schema.json`, and a builder for the `add-room` op (called inside a `try`, because building it can refuse). |
| `sourceKind(cell)` | Where a room's contents live (`record`, `xml` or `embed`). The mount records the `embed` answers as it paints and exposes them as `badges()`. |
| `overviewMap`, `overviewMapOn` | Optional. A map provider (`setMapLayout.createSetMapProvider`) draws the set as a 2D map on the strip's canvas, with select, open, CONNECT, DISCONNECT, drag to pan, zoom (`+`/`-` about the middle, Ctrl+wheel at the pointer), FIT and CENTRE ON START (`#editSetCentreStart`) on it — through `setMapCamera.js`, and the opening view is the pre-camera picture; `overviewMapOn` says whether the map or the strip shows at mount. Without a provider the strip is unchanged. |

**Downloads.** `adapterFns.download` returns `{members: [{kind, doc, name, label, readout}], report, apMappingWhy?}`, and the mount writes one file and one readout per member. Download readouts are scoped to the press: the handler clears its readouts and increments `__editorSetBundlePresses` / `__editorSetRulesPresses` before any check, so a test can wait on a counter that changes and tell a refused press from an earlier success. The bundle button refuses a member whose `kind` is not in `documentBundle.BUNDLE_KINDS`, quoting the list, rather than dropping it. The bundle's `region-atlas` member is `atlasAtDoor(report.atlas, report.rules)`, a mount option whose default returns the atlas unchanged. A page whose compile stamps a copy of the atlas (the Seedling watch page) passes a hook that returns that stamped copy, so the member's `atlas_id` is the one `rules.region_atlas[p]` names. A throw from the hook refuses the bundle, with its message as the reason.

**The doors use the set as it is now.** The three hand-over doors (`rules.json`, *Open in APWorld Editor* and the bundle's `rules` and `region-atlas` members) use the last REPORT only while the session's record is still the one that REPORT ran over. Every op makes a new record, so an edit, a CLOSE, an undo, a paste or a newly loaded set all count as changes; the unreachable marks on the map use the same test. After a change, a door runs REPORT again on the current set before handing anything over, and refuses by name if that new REPORT refuses. Until then, the REPORT rows stay on screen and the note under them says they describe the earlier set (`STALE_REPORT_NOTE`). The `rules.json` button is enabled, with a title saying that a press runs REPORT first (`STALE_DOOR_TITLE`). With no change since REPORT, every door hands over that REPORT's own documents, exactly as before.

### Change notifications

`onSetChange({why})` is called after the mount's own render on every path, so a page can publish what it reads from the mount as well as from the session. `why` is one of `SET_CHANGE_WHY`: `op` (an applied op or undo, or the follow-up a renumbering sends), `report`, `close`, `select` (only when the selection moves), `room` (the rooms table's OPEN), `download` and `handoff` (the *Open in APWorld Editor* press).

Two controls belong to the page on both pages: it fills the room `<select>` (the mount only sets its value) and enables the set controls. `#editRoomClose` belongs to the mount, which disables it whenever no room is open.

### Overlays (`setOverlay.js`)

Every set substrate's overlay is `rooms` keyed by room index, each room carrying `{name?, locations[], rules{}}`, with rules keyed `exit:<exit_id>` or `loc:<name>`. The prefixes make an exit id and a location name impossible to confuse. `createSetOverlay` takes as parameters the two things that differ per substrate:

| | A location's address | Extra top-level fields | Location-name uniqueness |
|---|---|---|---|
| Seedling | `entity: {type, x, y}` — an OEL element, in pixels | `neverEnter`, `regions` | `'room'` — the derived AP name is prefixed with the level |
| Maze | `item: <index>` into the entry's `payload.items[]` | `links[]`, `start` | `'set'` — the derived name is the authored name |

A binding that declares no `locationFields` is refused. `locationNameScope` defaults to the stricter `'set'`, and an unknown value is refused. The scope matters because `regionAtlasCompiler` allocates AP location ids from the derived name alone, so what an author may repeat depends on whether the derivation prefixes the room into it.

### The maze's derived atlas (`mazeRoom/mazeAtlasDerivation.js`)

A maze set is a region library (`frontend/region-libraries/*.json`). A library entry's exits carry `targetRegion: null` and its `carried_rules` is `null` by contract (`regionLibraryValidator.js`), because entries are interchangeable content that `stitchGrid` wires at instantiation. So the derived atlas takes `region_id` from the entry id, `map_ref` from the entry index, bounds from the payload size, boundary exits from `payload.exits[]` (with their `exit_id`), and locations from the items the overlay has marked. **Connections come from the overlay's `links[]`**, because no maze room carries one.

- A boundary exit is an `edge`, and its `side` is derived by `atlasOps.deriveEdgeSide`; the payload's own `side` is a cross-check that refuses an entry whose metadata disagrees with its tiles.
- `one_way` defaults to `false`, the opposite of Seedling, because a maze crossing is walked both ways. The arrival side of a one-way connection gates nothing (`regionAtlasCompiler` records it as `arrivalOnly`); a two-way arrival does.
- There is no `subgraph`. A maze room is one connected floor by construction, so the derivation floods the payload from its entrance and refuses a split floor by name.
- `mazeGridFor` supplies the grid `compileRegionAtlas`'s maze arm needs; a maze payload's tiles are the grid.

### Opening a room from the app

Both lab pages run inside the app in an iframe of their own lab panel (`mazeProcgenLabPanel`, `seedlingProcgenLabPanel`; the shared code is `frontend/modules/procgenLab/`), which also serves as a room-editor host over the `procgenLab:` messages: a document goes in over `procgenLab:load` (each page classifies it with the classifier it already has — `documentBundle.classifyDocument` on the maze page, `sniffLoadBox` on Seedling's), one room is opened over `procgenLab:navigate` with `?source=<arm>&room=<n>`, and the folded document comes back over `procgenLab:levelChanged` as a `procgenCore/labRoomEnvelope`. The host's `onSave` fires only when the page reports the host's own opening as `closed`, which only the CLOSE button does (see [When an edited room is saved](./stepped-pipeline.md#when-an-edited-room-is-saved)). Which substrates open this way is the registry's `roomEditor` declaration; the resolver is `procgenPipeline/regionEditors.js` (see *Region editors* in [The Stepped Pipeline](./stepped-pipeline.md)).

The reverse direction is `procgenLab:openInApworldEditor`, carrying `{substrate, iframeId, rules, source, atlases, levelSets}` — the document the page's REPORT compiled, the region atlas it was compiled from, and the level set(s) its rules name. `atlases` is `[atlasAtDoor(rep.atlas, rep.rules)]`, the same atlas the bundle's `region-atlas` member carries, so its id is the one `rules.region_atlas[p].atlas_id` names. It is `[]` when the report has no atlas or `atlasAtDoor` refuses; the rules go over either way. It is one of the protocol's two optional fields (`LAB_OPTIONAL_PAYLOAD_FIELDS`): a payload without it is read as `[]`. The lab panel checks each atlas (the bundle door's region-atlas shape test, and `labAtlasRefusal`: some player of the rules must name its id). It puts the ones that pass in the host's `procgenCore/atlasCache` through `putAtlases`, then forwards the rules as `apworldEditor:loadRules` followed by `ui:activatePanel`. A refused atlas is named in the panel's note and is never cached. The button is hidden when the page runs standalone. The bounce region editor is a panel in the same app, so it publishes `apworldEditor:selectRegion {region, player?}` instead ([APWorld editor](../../modules/apworldEditor.md#the-links-tab)).

`levelSets` is the other optional field (absent is read as `[]`). When the handed rules name a level set (`region_atlas[p].level_set = {set_id, content_hash}`), the mount takes the `level-set` member(s) of the same `adapterFns.download(session)` the bundle writes and keeps the ones `labLevelSetVerdicts` accepts; when they name none, it sends `[]` and asks the download for nothing, so the maze lab's door is unchanged. The lab panel runs the same `labLevelSetVerdicts` again with the host's own hash (`levelSetReference.levelSetContentHash`). A set passes only when its computed content hash and its `set_id` are the ones some player of the rules names, and the hash the document declares about itself is never read. Each player is checked on its own. Two good documents under one `set_id` with different hashes are both refused (`labLevelSetVerdicts`; the rule dates from when the cache held one set per id). Sets that pass go into `procgenCore/levelSetCache` (`fileLevelSets`) before `apworldEditor:loadRules`; a refused set is named in the note and never kept. The cache is keyed by `(set_id, content_hash)`, so an edited version handed over sits beside the earlier one, and the earlier rules still read the earlier body. It bounds only the sets nothing holds, at 4: a 5th drops the oldest of those, and the note names it by id and hash. A running game holds its set, so it is never dropped ([The app reads the library](#the-app-reads-the-library)).

## Related documentation

- [The Seedling Editor](./seedling-editor.md) — the Seedling room, set and world editors
- [Architecture](./architecture.md) — where editing sits in the overall flow
- [The Stepped Pipeline](./stepped-pipeline.md) — the pipeline's per-region editors
- [Maze Substrate](./maze.md) — the maze lab page
- [Substrate Registry Reference](./substrate-registry.md) — the `roomEditor` declaration
