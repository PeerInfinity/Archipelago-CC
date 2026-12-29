/**
 * packConcepts — **THE CHARACTERS, PLACES, OBJECTS AND INFORMATION A CONTENT SET
 * OFFERS** (⛓ CONTENT SETS C1, ⚖ the user 2026-11-10: Q1, Q2).
 *
 * The `concepts` layer of a content-pack stack (`contentPacks/contentPacks.js`),
 * merged per key (a later pack wins), answering:
 *
 *   · `has(key)` / `keys()`    — which pack concepts does the stack carry?
 *   · `get(key)`               — the winning entry, with the pack it came from;
 *   · `ofKind(kind)`           — every key of one kind;
 *   · `presenting(mechanicId)` — the entry that re-presents a MECHANIC concept.
 *
 * ⛔ A PACK CONCEPT HAS NO EFFECT ON REACHABILITY. Mechanic concepts (`sword`,
 * `guardian`, …) live in `procgenCore/concepts.js` and carry logic; a pack
 * concept carries presentation only: a name, a description, a `look` (colour +
 * symbol, so a theme is complete with no image at all), an art-library key and
 * text-library keys. `presents` names a mechanic concept the entry re-presents;
 * it is an OPAQUE id here — this module never imports `procgenCore`, and the
 * cross-check against the concept table belongs to the roles contract.
 *
 * ⛔ REFUSAL BY NAME. A malformed manifest throws a `ContentPackError` naming
 * the pack, the key and the field; nothing is half-loaded.
 *
 * Pure and DOM-free: it takes a LOADED stack (`loadPackStack`'s result), as
 * `createArtLibrary` does.
 */
import { ContentPackError, KEY_PATTERN, mergeKeyed } from '../contentPacks/contentPacks.js';

/**
 * The pack-concept kinds (Q2). This module OWNS the list: the roles contract
 * imports it. `info` is a piece of information (a clue).
 *
 * ⛓ CONTENT SETS PL-1 (S6, Z.1; ⚖ the user 2026-11-15): `task`, `stat`,
 * `resource` and `boon` join the four. They are the kinds of the `structure`
 * layer (`packStructure/`), so a pack concept that NAMES a task (presents a
 * structure entry) has kind `task`. `object` stays for scenery; something
 * counted is a `resource`; a `boon` is something kept.
 *
 * ⛓ PASS-1: `terrain` — a tile kind whose passability a `structure` terrain entry
 * declares (it presents that entry; `STRUCTURE_KINDS`).
 *
 * ⛓ HAZ-1: `hazard` — a moving hazard whose shape and lengths a `structure` hazard entry declares (it presents that
 * entry).
 */
export const PACK_CONCEPT_KINDS = Object.freeze(['character', 'place', 'object', 'info', 'task', 'stat', 'resource', 'boon', 'terrain', 'hazard']);

/**
 * The kinds a structure entry may have (`packStructure` re-uses this list): the four of S6, and `place`.
 *
 * ⛓ CONTENT SETS PASS-1 (declared passability; ⚖ the user 2026-11-18: "Pack declares, world copies"): `terrain`, a
 * TILE KIND's passability (`pass`, one of `TERRAIN_PASSES`). It is LOGIC, so it lives here in `structure` and never on
 * the concept row (Z.1): a tile-kind concept of kind `terrain` PRESENTS a terrain entry, and a concept that presents
 * none is `walkable`.
 *
 * ⛓ CONTENT SETS HAZ-1 (⚖ the maintainer 2026-12-05, Q1 "Hazard kinds in a pack"): `hazard`, a MOVING hazard's shape and
 * lengths (`packStructure`'s `hazard` entry). Its own kind, never a terrain pass (design-11): a terrain is static and
 * `step` reads it; a hazard moves and `step` never reads it.
 */
export const STRUCTURE_KINDS = Object.freeze(['task', 'stat', 'resource', 'boon', 'place', 'terrain', 'hazard']);

/**
 * ⛓ PASS-1 — **THE PASSABILITY VALUES A TERRAIN ENTRY MAY DECLARE**, a closed list that grows ONE VALUE PER SLICE
 * (⚖ the user 2026-11-18: "One per slice"): `needs` (PASS-2) and `one-way` (PASS-3) join it, each with its lowering
 * into a maze primitive and its reachability pin. This module OWNS the names (as it owns `PACK_TILE_BASES`); the
 * structure parser refuses any other, and the maze payload's `tileKinds[].pass` enum is this list.
 *   · `walkable` — enter and leave freely (the default: TILE-3's "placed kinds are walkable");
 *   · `blocked`  — never entered: the editor lowers it to a wall under the kind;
 *   · `needs`    — (⛓ PASS-2) entered only while the inventory holds what a MECHANIC concept (`needs: "swim"`, a bare
 *                  `procgenCore/concepts.js` id, never an AP item name: Q8) realises as; the editor lowers it to a rule
 *                  obstacle on the kind's floor cell;
 *   · `one-way`  — (⛓ PASS-3) entered only by a move in one of `dirs` (`TERRAIN_DIRS`, the MOVE's direction: `["E"]`
 *                  is entered moving east, i.e. from the west); leaving is free. The editor lowers it to the engine's
 *                  `entry_gates`, `gate: null` for every other direction.
 */
export const TERRAIN_PASSES = Object.freeze(['walkable', 'blocked', 'needs', 'one-way']);

/** ⛓ PASS-3 — the pass whose terrain entry names the directions a move may ENTER the cell in. */
export const ONE_WAY_PASS = 'one-way';

/** ⛓ PASS-3 — the move directions a `one-way` entry's `dirs` names (the maze engine's inputs, in its order). */
export const TERRAIN_DIRS = Object.freeze(['N', 'S', 'E', 'W']);

/** ⛓ PASS-2 — the pass whose terrain entry names a mechanic concept (`needs`). */
export const NEEDS_PASS = 'needs';

/** ⛓ PASS-1 — the value of a tile kind that presents no terrain entry, and the one a world never writes. */
export const DEFAULT_TERRAIN_PASS = 'walkable';

/**
 * The fields an entry may carry; any other is refused. `src` names the entry's
 * provenance source when it differs from the manifest's default
 * (`contentPacks/provenance.js`, ⛓ PL-1).
 *
 * `about` names the thing an entry only says something ABOUT (lore): a mechanic concept's id, or another pack concept's
 * key. Unlike `presents` it answers nothing in a stack, so it never replaces the thing's own words. This module checks its
 * form; whether the thing exists is asked where all packs are read (`conceptLibraryPanel/conceptLibrary.js`).
 */
export const PACK_CONCEPT_FIELDS = Object.freeze(['kind', 'name', 'description', 'look', 'art', 'base', 'text', 'presents', 'about', 'src']);

/**
 * ⛓ CONTENT SETS TILE-2 — **THE TILE BASES A CONCEPT MAY DECLARE** (`base`, beside
 * its `art` key). A base says what a tile kind IS when nothing draws it as itself:
 * the maze's fallback chain (`mazeRoom/mazeTileArt.drawMazeTile`) draws the base's
 * one default draw when the theme has no art for the kind. The set is CLOSED, and
 * this module OWNS the names (as it owns `PACK_CONCEPT_KINDS`):
 * `mazeTileArt.MAZE_TILE_BASES` holds one draw per name and refuses at load to
 * drift from this list. A row with no `base` is valid; a kind with neither art nor
 * a base is drawn as the placeholder, never a throw.
 */
export const PACK_TILE_BASES = Object.freeze(['floor', 'wall', 'marker', 'character']);

/**
 * ⛓ PL-1 — `presents` takes TWO forms (Z.1). A BARE id (`guardian`) names a
 * mechanic concept in `procgenCore/concepts.js`, as before. A NAMESPACED id
 * (`omsi:task/pick-locks`) names a STRUCTURE entry: `<pack>:<kind>/<slug>`,
 * whose kind is one of `STRUCTURE_KINDS` and the presenting concept's own kind.
 * The one-presenter-per-pack rule and latest-pack-wins hold for both.
 */
export const STRUCTURE_ID_PATTERN = new RegExp(`^([a-z][a-z0-9-]*):(${STRUCTURE_KINDS.join('|')})\\/([a-z0-9][a-z0-9-]*)$`);

/** True when a `presents` value is the namespaced (structure) form. */
export const presentsStructure = (presents) => typeof presents === 'string' && presents.includes(':');

const LOOK_FIELDS = Object.freeze(['color', 'symbol']);
const MANIFEST_FIELDS = Object.freeze(['schema_version', 'concepts', 'provenance', '_comment']);
const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

const fail = (message) => { throw new ContentPackError(`pack concepts: ${message}`); };
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.length > 0;

/** Validate one pack's concepts manifest; refuses by name. Returns it. */
export function parseConceptsManifest(json, packId) {
    const where = `pack "${packId}" concepts manifest`;
    if (!isObject(json) || json.schema_version !== 1) fail(`${where}: schema_version ${JSON.stringify(json?.schema_version)} (this reader reads 1)`);
    for (const field of Object.keys(json)) {
        if (!MANIFEST_FIELDS.includes(field)) fail(`${where}: unknown field "${field}" (${MANIFEST_FIELDS.join(', ')})`);
    }
    const concepts = json.concepts ?? {};
    if (!isObject(concepts)) fail(`${where}: concepts is not an object`);
    for (const [key, entry] of Object.entries(concepts)) {
        const at = `${where}: concept "${key}"`;
        if (!KEY_PATTERN.test(key)) fail(`${at}: the key is not namespaced (<namespace>:<path>)`);
        if (!isObject(entry)) fail(`${at}: the entry is not an object`);
        for (const field of Object.keys(entry)) {
            if (!PACK_CONCEPT_FIELDS.includes(field)) fail(`${at}: unknown field "${field}" (${PACK_CONCEPT_FIELDS.join(', ')})`);
        }
        if (!PACK_CONCEPT_KINDS.includes(entry.kind)) fail(`${at}: kind ${JSON.stringify(entry.kind)} is not one of ${PACK_CONCEPT_KINDS.join(', ')}`);
        if (!isText(entry.name)) fail(`${at}: name is missing`);
        if ('description' in entry && !isText(entry.description)) fail(`${at}: description must be a non-empty string`);
        if ('look' in entry) {
            const look = entry.look;
            if (!isObject(look)) fail(`${at}: look must be { color, symbol }`);
            for (const field of Object.keys(look)) {
                if (!LOOK_FIELDS.includes(field)) fail(`${at}: look has unknown field "${field}" (${LOOK_FIELDS.join(', ')})`);
            }
            if (typeof look.color !== 'string' || !COLOR_PATTERN.test(look.color)) fail(`${at}: look.color ${JSON.stringify(look.color)} is not #rrggbb`);
            if (!isText(look.symbol)) fail(`${at}: look.symbol must be a non-empty string`);
        }
        if ('art' in entry && (typeof entry.art !== 'string' || !KEY_PATTERN.test(entry.art))) {
            fail(`${at}: art ${JSON.stringify(entry.art)} is not a namespaced art-library key`);
        }
        if ('base' in entry && !PACK_TILE_BASES.includes(entry.base)) {
            fail(`${at}: base ${JSON.stringify(entry.base)} is not one of ${PACK_TILE_BASES.join(', ')}`);
        }
        if ('text' in entry) {
            if (!isObject(entry.text)) fail(`${at}: text must be { <slot>: <text-library key> }`);
            for (const [slot, ref] of Object.entries(entry.text)) {
                if (!slot) fail(`${at}: text has an empty slot name`);
                if (typeof ref !== 'string' || !KEY_PATTERN.test(ref)) fail(`${at}: text.${slot} ${JSON.stringify(ref)} is not a namespaced text-library key`);
            }
        }
        if ('presents' in entry && !isText(entry.presents)) fail(`${at}: presents must be a non-empty mechanic concept id`);
        if ('presents' in entry && presentsStructure(entry.presents)) {
            const m = STRUCTURE_ID_PATTERN.exec(entry.presents);
            if (!m) fail(`${at}: presents ${JSON.stringify(entry.presents)} is not a structure id (<pack>:<kind>/<slug>, kind one of ${STRUCTURE_KINDS.join(', ')})`);
            if (m[2] !== entry.kind) fail(`${at}: presents the ${m[2]} "${entry.presents}", but its own kind is ${entry.kind} (a concept that presents a ${m[2]} has kind ${m[2]})`);
        }
        if ('about' in entry) {
            if (!isText(entry.about) || (entry.about.includes(':') && !KEY_PATTERN.test(entry.about))) {
                fail(`${at}: about ${JSON.stringify(entry.about)} is neither a mechanic concept id nor a pack concept's key`);
            }
            if ('presents' in entry) fail(`${at}: has both presents and about (it is the thing, or it says something about it)`);
        }
        if ('src' in entry && !isText(entry.src)) fail(`${at}: src must be a provenance source id`);
    }
    return json;
}

const freezeEntry = (key, pack, value) => Object.freeze({
    key,
    pack,
    ...value,
    ...(value.look ? { look: Object.freeze({ ...value.look }) } : {}),
    ...(value.text ? { text: Object.freeze({ ...value.text }) } : {}),
});

/**
 * Build the reader from a loaded stack (`loadPackStack`'s result, or any list
 * of `{ id, layers: { concepts } }`). Packs without a concepts layer are skipped.
 */
export function createPackConcepts(stack) {
    const manifests = new Map();
    for (const loaded of stack) {
        if (loaded.layers?.concepts) manifests.set(loaded.id, parseConceptsManifest(loaded.layers.concepts, loaded.id));
    }
    const merged = mergeKeyed(stack.filter((l) => manifests.has(l.id)), (l) => manifests.get(l.id).concepts);
    const entries = new Map([...merged].map(([key, { value, pack }]) => [key, freezeEntry(key, pack, value)]));
    const rank = new Map(stack.map((l, i) => [l.id, i]));

    // mechanic id → the winning entry: the LAST pack in the stack that presents it. Two winning entries of ONE pack
    // presenting the same id would make that pack's answer ambiguous: refused by name.
    const byPack = new Map();   // `${pack}\0${mechanicId}` → entry
    const presenters = new Map();
    for (const entry of entries.values()) {
        if (!entry.presents) continue;
        const slot = `${entry.pack}\0${entry.presents}`;
        const twin = byPack.get(slot);
        if (twin) fail(`pack "${entry.pack}" concepts manifest: concepts "${twin.key}" and "${entry.key}" both present "${entry.presents}"`);
        byPack.set(slot, entry);
        const prev = presenters.get(entry.presents);
        if (!prev || rank.get(entry.pack) > rank.get(prev.pack)) presenters.set(entry.presents, entry);
    }

    return Object.freeze({
        has: (key) => entries.has(key),
        /** Every key, in stack order then declaration order (an overridden key keeps its first position). */
        keys: () => [...entries.keys()],
        /** `{ key, pack, kind, name, … }` (frozen), or null. */
        get: (key) => entries.get(key) ?? null,
        /** The keys of one kind, in `keys()` order. An unknown kind is refused by name. */
        ofKind(kind) {
            if (!PACK_CONCEPT_KINDS.includes(kind)) fail(`ofKind(${JSON.stringify(kind)}): not one of ${PACK_CONCEPT_KINDS.join(', ')}`);
            return [...entries.values()].filter((e) => e.kind === kind).map((e) => e.key);
        },
        /** The entry of the LAST pack in the stack that presents mechanic concept `mechanicId`, or null. */
        presenting: (mechanicId) => presenters.get(mechanicId) ?? null,
    });
}
