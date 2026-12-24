/**
 * mazeRoom/mazeRegionRoundTrip — **THE MAZE'S OWN DOCUMENT ⇄ ROOM-EDITOR
 * ROUND TRIP**, declared on the registry entry beside `roomEditor`
 * (APWORLD EDITOR HUB slice H4b; plan §5's H4b row, §17).
 *
 * ── ⛓⛓⛓ WHY THIS IS A DECLARATION AND NOT AN IMPORT ──────────────────
 *
 * The hub's `apworldEditor/regionRoundTrip.js` opens a region's room from a
 * rules.json document and folds the save back as ONE `replace-region-sidecar`.
 * Everything in that sentence is substrate-INDEPENDENT except two facts:
 *
 *   1. what document this substrate's room editor wants handed IN, and
 *   2. how to read its save back into `{payload, exits, locations}`.
 *
 * ⛔ Those two are the SUBSTRATE'S, and the user's standing rule is *"I don't
 * want to hardcode support for … specific substrates"* (⚖ 2026-09-04, the
 * ruling that produced H3's `compositeMap.drawRegion`). So the hub resolves
 * `substrateRegistry.get(id)?.regionRoundTrip` exactly as the composite map
 * resolves `compositeMap.drawRegion`, and this file is the maze's declarer —
 * carrying its own imports (the engine, the serializer, the library capture
 * path, the compiler) so the hub imports NO substrate module.
 *
 * ── ⛔⛔ THE CAPTURE PATH IS LOSSY FOR A SIDECAR PAYLOAD, AND THAT IS THE
 *        WHOLE REASON THIS FILE IS MORE THAN TWO LINES ──────────────────
 *
 * The maze's room editor is `lab.html?source=set`, whose document is a REGION
 * LIBRARY — interchangeable CONTENT, deliberately stripped of the instance
 * identity a placed region has. MEASURED on the H4a fixture
 * (`multiworld/AP_05594871498841892311`, slot 1, `region_1_0`):
 *
 *     sidecar exits   targetRegion "region_2_0" · targetExitId "region_1_0" · isBackExit true
 *     capture exits   targetRegion null         · targetExitId null         · isBackExit false
 *     sidecar items   {id:"key_red", locationName:"region_1_0__key_red_pickup__5_5"}
 *     capture items   {id:"slot_0",  locationName:null}
 *     sidecar keys    … fogEnabled: true          capture keys  (fogEnabled ABSENT)
 *
 * ⇒ writing the library's payload straight back into the document would delete
 * every connection line on the hub's map, every baked AP location name the
 * substrate panel publishes `user:locationCheck` from, and the fog flag. It
 * would also be GREEN under any test that only checked the room's tiles.
 *
 * ⛓ **THE CURE IS A RE-STAMP, KEYED ON GEOMETRY.** `save` takes the edited
 * payload and puts the ORIGINAL's instance identity back:
 *   · exits, by `exit_id` — the capture keeps the id, the side and the tile;
 *   · items, by TILE POSITION — the capture renames the ids (`slot_0`…) and
 *     re-sorts them, so position is the only key that survives it;
 *   · any key the lab was never given (`fieldsGiven`; `fogEnabled` in every
 *     committed room), appended in the original's own order. A key it was
 *     given and left out was erased, and stays out.
 * A thing the edit ADDED has no original to be re-stamped from; it comes back
 * with no name and the hub refuses it BY NAME, because a new AP location in a
 * FILLED document needs an id and a pool entry that a geometry editor cannot
 * mint.
 *
 * ⛓ **AND THE RULES ARE RE-DERIVED, NEVER CARRIED.** `maze` is a PROCEDURAL
 * library substrate (`regionLibraryValidator.LIBRARY_V1_SUBSTRATES`), whose
 * whole contract is that geometry is re-derivable: deserialize →
 * `extractPathsAndObstacles` → `compileRegion`, the same three calls
 * `compileRegionGraph` makes for a freshly grown region, with the payload's own
 * `obstacleLib` merged over the defaults exactly as the pipeline merges it
 * (`procgenPipelineEngine.js:2280-2285`). ⇒ the hub's re-derivation and the
 * pipeline's original agree by CONSTRUCTION rather than by resemblance, which
 * is what makes an unedited round trip a byte-for-byte no-op.
 */

import { DEFAULT_OBSTACLES } from '../shared/procgen/library.js';
import { compileRegion } from '../shared/procgen/pathsAndObstaclesCompiler.js';
import { stampLibraryIdentity } from '../procgenPipeline/regionLibraryValidator.js';
import { captureTileGridLibraryEntry, interiorExitCount } from './mazeLibraryEntry.js';
import { LAB_CAPTURE_DEPS, namesOnlyExtraction } from './mazeLabCapture.js';
import { COPY_PRESS, viewOnlyKindOf } from './mazeDerivedCopy.js';
import { extractPathsAndObstacles } from './mazeRoomEngine.js';
import { serializeMazeWorld } from './mazeSerializer.js';
import { reseatThings, savedThingsSerializer } from './mazeThings.js';
import { heldToPlay } from './mazePlayStart.js';
import { looserRulesOf } from './mazeRoomPromises.js';
import { ONE_WAY_PASS, TILE_KINDS_FIELD, deserializeMazeWorldWithKinds } from './mazeTileKinds.js';

/** ⛓ The three deps the capture path takes — the maze's own, in one place. */
const CAPTURE_DEPS = Object.freeze({
    serialize: savedThingsSerializer(serializeMazeWorld),
    extract: extractPathsAndObstacles,
    substrate: 'maze',
});

/**
 * ⛓⛓ F2 lab-maze-derived-view-copy (⚖ js-35 Q1, 2026-12-07) — **THE TRIPLE A CALLER THAT NAMES NONE GETS.** A room
 * with INTERIOR exits (today exactly the 126 Seedling-derived rooms) opens through the lab's triple
 * (`mazeLabCapture.LAB_CAPTURE_DEPS`), which keeps its level-world fields, so the lab DRAWS them on every surface (the
 * hub's Edit ▸ and the pipeline's included) and the 3 counted rooms open VIEW-ONLY rather than being refused here; their
 * `save()` still derives and still refuses them by the engine's sentence. ⛔ Every other room keeps `CAPTURE_DEPS`,
 * byte for byte (js-32's "the hub's round trip is unmoved", narrowed to its subject). A caller that names a triple
 * (the Maze Room panel's door) gets that one.
 */
const depsFor = (payload, captureDeps) => captureDeps
    ?? (interiorExitCount(payload?.exits) > 0 ? LAB_CAPTURE_DEPS : CAPTURE_DEPS);

/**
 * ⛓ The exit fields GEOMETRY owns — the tile the exit sits on and which wall it
 * is in. Everything else on an exit is instance identity or an annotation the
 * document's own writer put there, and comes back from the document.
 */
const EXIT_GEOMETRY = Object.freeze(['exit_id', 'x', 'y', 'side']);

/**
 * ⛓ The exit fields the LIBRARY MINTS on capture (nulled targets, a `false`
 * back-exit flag). ⛔ Suppressed when the document's own exit does not carry
 * them: MEASURED, the ten `seedling_atlas_maze` rooms are written by the atlas
 * derivation and carry `atlas_exit_id` and NO `isBackExit`, so a round trip
 * that kept capture's minted fields and dropped the atlas's own would rewrite
 * an exit nobody edited.
 */
const EXIT_MINTED = Object.freeze([
    'exitName', 'targetRegion', 'targetExitId', 'isBackExit', 'isTeleporter',
]);

/** ⛓ The item fields the LIBRARY renames away. `x`/`y` are the KEY, not identity. */
const ITEM_IDENTITY = Object.freeze(['id', 'locationName']);

const tileKey = (o) => `${o?.x},${o?.y}`;

/**
 * ⛓ The obstacle library a maze region compiles under — the payload's own
 * per-instance entries (`logic_gate`, the coloured doors a grow drew) over the
 * shared defaults. ⛔ The same merge `compileRegionGraph` does, so a rule
 * derived here is the rule the pipeline would have emitted.
 */
const obstacleLibOf = (payload) => (payload?.obstacleLib
    ? { ...DEFAULT_OBSTACLES, ...payload.obstacleLib }
    : DEFAULT_OBSTACLES);

/** ⛓ The one-room document again, when rooms were added or moved in the lab (`labRoomEditor`'s `oneRoom`): `save` reads the first. */
const oneRoom = (record, room) => ({ ...record, library: { ...record.library, entries: [record.library.entries[room]] } });

/**
 * ⛓⛓ **THE DOCUMENT THE MAZE LAB'S SET ARM WANTS: A ONE-ENTRY REGION
 * LIBRARY.** `labRoomEditor` hands the page whatever `open` returns as
 * `record` and then navigates to `?source=set&room=<room>`; the page SNIFFS
 * that document through `classifyDocument`, so it has to BE a region library
 * (`library_id` + an `entries` array), not the `{library, overlay}` session
 * record the page builds around it.
 *
 * ⛔ The entry is built by `captureTileGridLibraryEntry` and not assembled
 * here: `region_size`, `exit_sides`, `location_slots` and the
 * `carried_rules: null` contract all come from the ONE writer of a payload
 * from a world, and a second assembly would drift the day capture's does.
 */
function open({ regionId, payload, mapDocument = null }, { captureDeps = null } = {}) {
    // ⛓ CONTENT SETS TILE-3 — with its placed tile kinds, so the room the lab opens shows (and can edit) them.
    const world = deserializeMazeWorldWithKinds(payload);
    // ⛓ lab-maze-refused-rooms-fix (⚖ js-32 2026-12-04) — `captureDeps` is the CALLER's: the Maze Room panel's door
    //   passes the lab's (`mazeLabCapture.LAB_CAPTURE_DEPS`); the hub passes nothing and keeps today's triple, so the
    //   APWorld editor still refuses a room the engine refuses, with the engine's sentence.
    const entry = captureTileGridLibraryEntry(
        { region_id: regionId, playable_payload: world },
        { entry_id: regionId, name: regionId },
        depsFor(payload, captureDeps),
    );
    const library = stampLibraryIdentity({
        schema_version: 1,
        library_id: `hub-${regionId}`,
        name: `${regionId} (from the APWorld editor)`,
        description: 'One region, opened from a rules.json document by the APWorld editor. '
            + 'Saving returns the room to the document it came from.',
        entries: [entry],
    }, `hub-${regionId}`);
    return {
        // ⛓ Spread into `roomEditor.open()` beside `onSave` — `labRoomEditor`'s
        //   own two words for "this document, that room".
        session: { record: library, room: 0, oneRoom, ...originalBeside(entry, regionId, payload, mapDocument) },
        /**
         * ⛓⛓ **WHAT THE SAVE WOULD CARRY FOR A SESSION NOBODY TOUCHED** — the
         * hub's BASELINE (`apworldEditor/regionRoundTrip.js`). The maze SET
         * arm's record is `{library, overlay}` (`mazeSetAdapter.setRecord`), so
         * an untouched close hands back the library it was given.
         *
         * ⛔ The overlay is `{}` and never read: `save` below takes the payload
         * out of `library.entries[0]` and nothing else, because an overlay is
         * the LIBRARY's own inter-room wiring and this document's wiring is its
         * rules.json exits.
         */
        unedited: { library, overlay: {} },
    };
}

/**
 * ⛓⛓ F2 lab-maze-derived-view-copy — **A VIEW-ONLY ROOM'S ORIGINAL TRAVELS BESIDE ITS DOCUMENT** (⚖ the maintainer Q2 "New Lab
 * set, say where", 2026-12-07; ⚖ js-35 (a)–(f)). The lab can copy a derived room only from the room ITSELF (D13-4), and
 * the document it is handed holds the lab's capture. So for a view-only room — and only for one — the session carries
 * `original` (`labProtocol`'s optional `load.original`): `{region_id, playable_payload, map_document?}`. Every host that
 * spreads the session into the lab door (the APWorld editor's Edit ▸, the pipeline's room edit, the Maze Room panel's
 * door) sends it; the page never files it. Every other room: no key at all, so its load is byte-identical. The payload
 * is a deep copy, never the document's own object.
 * `map_document` is the map the host's rules declare (`ctx.mapDocument`), when it names one.
 */
function originalBeside(entry, regionId, payload, mapDocument) {
    if (viewOnlyKindOf(entry) === null) return {};
    return {
        original: {
            region_id: regionId,
            // ⛔ A DEEP COPY (⚖ js-35 (1)): `payload` is the host document's OWN object, and a same-window path (an
            //   in-process panel, a test stub) would otherwise let the lab hold — and could let it write — the document
            playable_payload: structuredClone(payload),
            ...(typeof mapDocument === 'string' && mapDocument !== '' ? { map_document: mapDocument } : {}),
        },
    };
}

/**
 * ⛓ F2 lab-maze-derived-view-copy (§ 5.4 #4, ⚖ the maintainer Q1 2026-12-07) — why the room is view-only, in the words of
 * `mazeDerivedCopy.viewOnlySentence`: F1's "until F2" clause is gone, and a room that names no Seedling level keeps an
 * interior-exit wording.
 */
function viewOnlyWhy(payload) {
    if (Number.isInteger(payload?.level)) {
        return `is derived from Seedling level ${payload.level}: the lab opens it VIEW-ONLY (edit the level in the `
            + `Seedling editor, or press '${COPY_PRESS}')`;
    }
    return 'has interior exits (teleporters / doors / seams) and names no Seedling level: the lab opens it VIEW-ONLY';
}

/**
 * ⛓⛓ F1 lab-maze-interior-exits — **A VIEW-ONLY ROOM SAVES AS ITSELF** (⚖ design-13 STOP B, condition b1).
 *
 * A room with interior exits (teleporters / doors / seams: today the 126 Seedling-derived rooms) opens VIEW-ONLY
 * (`mazeSetAdapter.viewOnlyRefusal`); F2's "Make an editable copy" files a NEW Lab set and never reaches this save. Before
 * F2 its capture DROPPED fields the room carries (`shared_world`, `entry_gates`,
 * `traps`, `buttons`, `blocks`, `block_sinks`, `level`, …), so re-serialising the capture is not the room. ⇒ The save of
 * an untouched close is the ORIGINAL payload, verbatim (a copy); a save whose entry is not one of the room's own
 * capture (under the opener's triple, `ctx.captureDeps`) carries an edit, and is REFUSED by name. Every other room: `null`,
 * and the save is today's, byte for byte.
 * @returns {null|{payload: object, world: object}}
 */
function viewOnlySave(saved, { regionId, payload, captureDeps = null }) {
    if (interiorExitCount(payload?.exits) === 0) return null;
    const entry = saved?.library?.entries?.[0];
    const bytes = (o) => JSON.stringify(o);
    // ⛓ the capture the OPENER used, resolved exactly as `open` resolved it (`depsFor`): the caller's triple when it
    //   names one (the Maze Room panel's door passes the lab's), else — F2 — the lab's for a room with interior exits
    //   (every view-only room reaches here with them) and the hub's own `CAPTURE_DEPS` for every other room.
    let own;
    try {
        own = bytes(open({ regionId, payload }, { captureDeps: depsFor(payload, captureDeps) }).session.record.entries[0])
            === bytes(entry);
    } catch (e) {
        // ⛔ the room's own capture refuses it (a counted room under the hub's triple): say THAT, by its sentence —
        //   never "carries an edit", which the save may not
        throw new Error(`mazeRegionRoundTrip: "${regionId}" ${viewOnlyWhy(payload)}, and its save cannot be shown to `
            + `be unedited because the room's own capture refuses it — ${e.message} — so it is REFUSED; nothing was changed.`);
    }
    if (!own) {
        throw new Error(`mazeRegionRoundTrip: "${regionId}" ${viewOnlyWhy(payload)}. The save carries an edit, so it `
            + 'is REFUSED; nothing was changed.');
    }
    const kept = JSON.parse(bytes(payload));
    return { payload: kept, world: deserializeMazeWorldWithKinds(kept) };
}

/**
 * ⛓⛓ **THE SAVE.** `saved` is the SET arm's own record — `{library, overlay}`
 * — and room 0's payload is what the reader edited. The overlay is IGNORED and
 * that is deliberate: an overlay is the LIBRARY's own inter-room wiring, and
 * this document's wiring is the rules.json's exits, which this door may not
 * move (only `access_rule` travels).
 */
function savePayload(saved, { regionId, payload, captureDeps }) {
    const edited = saved?.library?.entries?.[0]?.payload;
    if (!edited || typeof edited !== 'object' || Array.isArray(edited)) {
        throw new Error('mazeRegionRoundTrip: the maze lab\'s save carried no room payload '
            + `(\`library.entries[0].payload\`) for "${regionId}" — got `
            + `${JSON.stringify(saved && Object.keys(saved))}.`);
    }
    const kept = viewOnlySave(saved, { regionId, payload, ...(captureDeps ? { captureDeps } : {}) });
    if (kept) return kept;
    // ⛓ CONTENT SETS S2 — the region's `things`, which the lab keeps and moves off what is built (`mazeLabThings.js`).
    //   `reseatThings` gives each the cell a finished file would: its own while that is free floor (none where no cell is
    //   free). An unedited save moves nothing.
    refuseTileKindOnThing(edited, regionId);
    const next = reseatThings(restamp(edited, payload, fieldsGiven(payload, { regionId, captureDeps })), regionId);
    // ⛓ CONTENT SETS PASS-2 — the save carries the placed kinds' baked copies, and a needs kind's derived gate is
    //   checked by name here (`mazeTileKinds.withTileKinds`: on its cell, a rule obstacle, the concept's rule) before
    //   anything is derived from the payload. The kinds themselves change nothing the extractor reads.
    const world = deserializeMazeWorldWithKinds(next);
    return { payload: next, world };
}

/**
 * ⛓⛓ **THE SAVE** = `savePayload` + the derivation, unchanged (lab-maze-refused-rooms-fix split the payload half out,
 * ⚖ js-32 2026-12-04: same bytes for every caller). The Maze Room panel's door calls `savePayload` alone ONLY for a room
 * whose access the block-world search cannot count (`mazeLabCapture.countedRequirements`): the door drops `exits` /
 * `locations` anyway, and the payload half derives nothing, so nothing stale can ride along.
 */
function save(saved, ctx) {
    const { regionId } = ctx;
    const { payload: next, world } = savePayload(saved, ctx);
    const extracted = heldToPlay(world, extractPathsAndObstacles(world, { regionId }));
    const compiled = compileRegion(extracted, { obstacleLib: obstacleLibOf(next) });
    /**
     * ⛓⛓⛓ **THE PAYLOAD NAMES ITS OWN AP LOCATIONS, AND THAT IS WHAT MAKES A
     * TOP-DOWN REGION EDITABLE AT ALL.** `serializeMazeWorld` bakes
     * `items[].locationName` from `extractedRules.locations[].global_name ??
     * makeLocationName(...)` (`mazeSerializer.js:49-55`) — so for a region
     * grown by the maze pipeline the baked name IS what the naming convention
     * would reconstruct, and for a `procgen_topdown` region it is the SOURCE
     * GAME's name (`Inside Yellow Castle`), which no convention can.
     *
     * ⛔ Answering with it rather than leaving the hub to guess is the same
     * thing bounce does with `ap_locations`, and it is not a shortcut: an item
     * the reader MOVED or ADDED has no baked name (the re-stamp fills only the
     * tiles the document already had one on), so it comes back nameless and the
     * hub refuses it BY NAME instead of renaming somebody's AP location.
     */
    const nameByTile = new Map(
        (next.items ?? []).filter((it) => it.locationName).map((it) => [tileKey(it), it.locationName]),
    );
    const locations = compiled.locations.map((l) => {
        const name = l.position ? nameByTile.get(tileKey(l.position)) : null;
        return name ? { ...l, name } : l;
    });
    return { payload: next, exits: compiled.exits, locations };
}

/**
 * ⛓⛓⛓ **PUT THE INSTANCE IDENTITY BACK.** See the header for the measurement
 * this exists for. ⛔ It re-stamps only what it can MATCH: an exit whose
 * `exit_id` the original does not carry, or an item on a tile the original had
 * none on, is left exactly as the editor produced it — nameless — so the hub
 * refuses it by name rather than this file inventing an AP identity.
 */
export function restamp(edited, original, given) {
    const exitsById = new Map((original?.exits ?? []).map((e) => [e.exit_id, e]));
    const itemsByTile = new Map((original?.items ?? []).map((it) => [tileKey(it), it]));
    const next = {
        ...edited,
        exits: (edited.exits ?? []).map((ex) => {
            const was = exitsById.get(ex.exit_id);
            if (!was) return ex;
            // ⛓ THE DOCUMENT'S OWN FIELDS, IN ITS OWN ORDER, with geometry from
            //   the edit — and an edited field the document lacks only when the
            //   library did not mint it.
            const out = {};
            for (const [k, v] of Object.entries(was)) {
                out[k] = EXIT_GEOMETRY.includes(k) && k in ex ? ex[k] : v;
            }
            for (const [k, v] of Object.entries(ex)) {
                if (!(k in was) && !EXIT_MINTED.includes(k)) out[k] = v;
            }
            return out;
        }),
        items: restampItems(edited.items ?? [], original?.items ?? [], itemsByTile),
    };
    // ⛓⛓ ERASED STAYS ERASED (⚖ the maintainer 2026-12-24): a field the lab was given and left out was erased, so it stays
    //   out. A field it was never given (`fogEnabled`, `manaEnabled`, one nobody knows) comes back from the document.
    const gatesMerged = ownsGates(original, edited);
    for (const [k, v] of Object.entries(original ?? {})) {
        if (!(k in next) && !(given.has(k) && !NEVER_ERASED.includes(k)) && !(k === ENTRY_GATES && gatesMerged)) next[k] = v;
    }
    // ⛓⛓ CONTENT SETS PASS-3 — ENTRY GATES, MERGED. The plain capture (`serializeMazeWorld`) writes a world's `entry_gates`
    //   only when a placed one-way kind owns some, and then ALL of them. So a lab that was given the document's gates has
    //   decided them all. One that was not (the document has no one-way kind, and the edit places the first) saves only the
    //   gates it knows: the document's stay, and the edit's are laid over them. Where no one-way kind is involved on either
    //   side, the rule above holds.
    if (gatesMerged) {
        const theirs = given.has(ENTRY_GATES) ? [] : (original?.[ENTRY_GATES] ?? []).filter((g) => !oneWayCells(original).has(tileKey(g)));
        const mine = edited[ENTRY_GATES] ?? [];
        const slot = (g) => `${g.x},${g.y},${g.dir}`;
        const mineSlots = new Set(mine.map(slot));
        const merged = [...theirs.filter((g) => !mineSlots.has(slot(g))), ...mine];
        delete next[ENTRY_GATES];
        if (merged.length) next[ENTRY_GATES] = merged;
    }
    return next;
}

const ENTRY_GATES = 'entry_gates';
/**
 * Fields nothing in the lab erases, so one missing from the save was not erased: which region of a level owns each cell (a
 * room without exits inside is captured without it); and where the room is entered and its Loop mode pickups, which another
 * room pasted over this one in the lab's list of rooms brings itself or not at all.
 */
const NEVER_ERASED = Object.freeze(['shared_world', 'arrival', 'consumableTiles', 'manaTiles']);

/**
 * ⛓ The fields the lab was given of a room: what the capture of the door that opened it writes. The keys don't depend on
 * the paths, so names are enough. When the capture refuses the room nothing counts as given, and everything comes back.
 */
export function fieldsGiven(payload, { regionId, captureDeps = null }) {
    try {
        const world = deserializeMazeWorldWithKinds(payload);
        return new Set(Object.keys(depsFor(payload, captureDeps).serialize(world, namesOnlyExtraction(world, { regionId }))));
    } catch (e) {
        console.warn(`mazeRegionRoundTrip: what the lab was given of "${regionId}" can't be worked out, so nothing counts as erased — ${e.message}`);
        return new Set();
    }
}
/** ⛓ PASS-3 — the cells of a payload's placed one-way kinds. */
const oneWayCells = (payload) => new Set((payload?.[TILE_KINDS_FIELD] ?? []).filter((k) => k.pass === ONE_WAY_PASS).map(tileKey));
/** ⛓ PASS-3 — is a placed one-way kind involved on either side of the save? */
const ownsGates = (original, edited) => oneWayCells(original).size > 0 || oneWayCells(edited).size > 0;

/**
 * ⛓ CONTENT SETS TILE-3 — **A PLACED KIND MAY NOT COVER A THING.** The lab moves a thing off a kind placed on its cell, so
 * one is left there only in a room without a free cell; the save says so by name, rather than `reseatThings` silently
 * dropping it.
 */
function refuseTileKindOnThing(edited, regionId) {
    const things = new Map((edited?.things ?? []).map((t) => [tileKey(t), t]));
    for (const k of edited?.[TILE_KINDS_FIELD] ?? []) {
        const t = things.get(tileKey(k));
        if (t) {
            throw new Error(`mazeRegionRoundTrip: "${regionId}" places the tile kind "${k.kind}" on (${k.x},${k.y}), `
                + `where the region's thing "${t.name ?? t.id}" stands: a tile kind goes on an empty floor cell. `
                + 'Place it elsewhere.');
        }
    }
}

/**
 * ⛓⛓ **AND THE SLOT ORDER IS THE DOCUMENT'S WHEN NOTHING MOVED.** MEASURED:
 * `captureTileGridLibraryEntry` re-sorts a room's location slots
 * top-to-bottom/left-to-right (`byPosition`, its deterministic slot order),
 * and a serialized region's items are in the order the GROW placed them. Over
 * the 1,046 committed maze payloads that reorder alone accounted for **272**
 * of the 282 payloads an unedited round trip did not reproduce byte for byte.
 *
 * ⛔ It is only restored when the save moved NO slot — same tiles, same count.
 * The moment the reader adds, deletes or moves one, the original's order says
 * nothing about the new set and the library's own order is what ships.
 */
function restampItems(edited, original, itemsByTile) {
    const out = edited.map((it) => {
        const was = itemsByTile.get(tileKey(it));
        if (!was) return it;
        const next = { ...it };
        for (const f of ITEM_IDENTITY) if (f in was) next[f] = was[f];
        return next;
    });
    if (out.length !== original.length) return out;
    const order = new Map(original.map((it, i) => [tileKey(it), i]));
    if (!out.every((it) => order.has(tileKey(it)))) return out;
    return [...out].sort((a, b) => order.get(tileKey(a)) - order.get(tileKey(b)));
}

/**
 * ⛓ The declaration the registry entry carries. ⛔ DATA, like `roomEditor`. `checksDestination`: the lab asks, before it
 * closes a room, what the place the room goes to would lose of it, so the host says which place that is. `looserRules`:
 * which rules of a placed region promise more than its room allows (`mazeRoomPromises.looserRulesOf`).
 */
export const mazeRegionRoundTrip = Object.freeze({ open, save, savePayload, checksDestination: true, looserRules: looserRulesOf });

export default mazeRegionRoundTrip;
