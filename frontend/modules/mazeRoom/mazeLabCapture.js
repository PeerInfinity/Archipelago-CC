/**
 * mazeRoom/mazeLabCapture — **THE MAZE LAB'S CAPTURE DEPS** (slice lab-maze-refused-rooms-fix, ⚖ the maintainer 2026-12-04:
 * "Fix the 13 in the lab first").
 *
 * The lab copies a room in and out through `captureTileGridLibraryEntry` / `closeRoomSession`, which take a
 * `{serialize, extract, substrate}` triple. Today's triple is `serializeMazeWorld` + `extractPathsAndObstacles`. These two
 * are the same functions with extra branches: on an input today's triple refuses, and (S5 maze-panel-edit-in-lab) names
 * only on a Seedling level's room, which is view-only. Every room the lab could open before opens byte-for-byte as before
 * (MEASURED over the committed corpus, the door's slow row).
 *
 * ── ⛓⛓ (1) `captureExtract` — NAMES ONLY WHERE THE SEARCH CANNOT COUNT ─────────────────────────────────
 * The block-world search (`mazeRoomEngine.blockWorldAccessRules`, run on a room with blocks, buttons or item actions)
 * holds a SET inventory and refuses BY NAME a rule obstacle that needs `n× item` (n > 1): Seedling's Dark Shield gates
 * (`Has('Progressive Shield', count: 2)`). The capture reads the extraction for NAMES only — `serializeMazeWorld` takes
 * each location's and exit's name from it, and the capture then nulls / overwrites them. So for such a room the capture
 * takes a names-only extraction: no path, no `access_rule`, nothing that could be read as a requirement. The room's own
 * `obstacleLib` (the counted rule) travels byte-intact.
 *   ⛔ DERIVED from the extractor's own refusal condition, never a list of rooms (⚖ rules-15: a Rule K rebuild may add
 *      counted terms to more rooms). Pinned: `countedRequirements` is non-empty exactly where the extractor refuses.
 *   ⛔ NEVER a rule-deriving path: the hub's `save`, `mazeRoomLibrary`'s instantiate / atlas extractor and the panel's
 *      Verifier still call the engine and refuse these rooms with its sentence (⚖ design-11 condition 1).
 *
 * ── ⛓⛓ (2) `captureSerialize` — THE ACTION ROWS A STRIKE OBSTACLE NAMES ──────────────────────────────
 * `serializeMazeWorld` writes a room's per-instance `obstacleLib` but none of a shared level world's fields
 * (`action_lib`, `blocks`, …: `mazeSerializer.js`'s header). A rock / pole whose `struck_from` names `fire` / `spear`
 * then names an action the captured payload no longer holds, and `deserializeMazeWorld`'s `checkStruckFrom` refuses it
 * — correctly (⚖ design-11 condition 2: the check stays). So when a carried `struck_from` names an action, the capture
 * carries the world's WHOLE `action_lib`, through the engine's own emitter (`serializeMazeEntities`). Whole, not the
 * named rows: `mazeRegionRoundTrip`'s re-stamp takes the edited payload's key over the document's, and a subset would
 * come back as a diff.
 *
 * ⛔ IMPORTS: the engine, the serializers and the things' own file, never a page.
 */

import { hasItemActions, serializeMazeEntities } from './mazeRoomEngine.js';
import { keptExtraction } from './mazeKeptSearch.js';
import { serializeMazeWorld } from './mazeSerializer.js';
import { interiorExitCount } from './mazeLibraryEntry.js';
import { savedThingsSerializer } from './mazeThings.js';

const ACTION_LIB = 'action_lib';

/** Every `Has` with `count > 1` a rule names, in tree order. */
function countedHas(rule, out) {
    if (!rule || typeof rule !== 'object') return out;
    if (rule.rule === 'Has' && (rule.args?.count ?? 1) > 1) {
        out.push({ item: rule.args.item_name, count: rule.args.count });
    }
    for (const child of rule.children ?? []) countedHas(child, out);
    return out;
}

/**
 * ⛓ The counted requirements the block-world search cannot price — the engine's own condition: the search runs on a
 * room with blocks, buttons or item actions (`extractPathsAndObstacles`), and it refuses a placed rule obstacle whose
 * `clear_rule` names a `Has` with `count > 1` (`clearRuleItems`).
 * @returns {{obstacleId: string, item: string, count: number}[]} empty for every room the extractor accepts
 */
export function countedRequirements(world) {
    if (!(world?.blocks?.size || world?.buttons?.size || hasItemActions(world))) return [];
    const lib = world.obstacleLib ?? {};
    const out = [];
    for (const obstacleId of new Set(world.obstacles?.values() ?? [])) {
        const entry = lib[obstacleId];
        if (!entry || (entry.clear_set_type ?? 'combo_list') !== 'rule') continue;
        for (const c of countedHas(entry.clear_rule, [])) out.push({ obstacleId, ...c });
    }
    return out;
}

/** ⛓ The sentence the lab (and the door's `note`) says for such a room. `null` when there is none. */
export function countedRequirementsNote(world) {
    const counted = countedRequirements(world);
    if (counted.length === 0) return null;
    const what = counted.map((c) => `'${c.obstacleId}' needs ${c.count}× '${c.item}'`).join('; ');
    return `⚠ This room's access is not analysed in the Maze Lab: ${what}, which the lab's block-world search cannot `
        + 'count. Its requirements travel unchanged.';
}

/**
 * ⛓ The NAMES an extraction gives — exactly the fields `serializeMazeWorld` reads, no paths and no `access_rule`.
 * Pinned equal to `extractPathsAndObstacles` minus its derived fields on every committed room the extractor accepts.
 */
export function namesOnlyExtraction(world, opts = {}) {
    const regionId = opts.regionId ?? 'maze_room';
    const exits = [];
    for (const exit of world.exits.values()) {
        exits.push({ id: exit.exit_id, position: { x: exit.x, y: exit.y }, target_region: exit.targetRegion ?? null });
    }
    const locations = [];
    for (const [key, itemId] of world.items) {
        const [x, y] = key.split(',').map(Number);
        locations.push({ id: `${itemId}_pickup`, position: { x, y }, item: itemId });
    }
    return { region_id: regionId, entrance: { x: world.entrance.x, y: world.entrance.y }, exits, locations };
}

/**
 * ⛓ Is this WORLD a Seedling level's room, which every lab only shows? `world.atlas` is the engine's reading of the
 * payload's `level`, the field `mazeDerivedCopy.isDerivedPayload` asks. Asked of the world here because the capture gets
 * no payload, and because `mazeDerivedCopy.js` imports this file (importing it back would be a cycle). The two agree on
 * every committed room (`mazeLoadedRoomDoor.slow`). ⛔ An editable copy has no `level`, so it is never one.
 */
export const isDerivedWorld = (world) => Number.isInteger(world?.atlas?.level);

/**
 * ⛓ (1) The capture's extractor: today's, or names only where today's refuses a count, or where the room is a Seedling
 * level's (`isDerivedWorld`): nobody can edit it, its save is the original payload, and a press worked its paths out several
 * times over (52 s in all for the slowest room). The bytes captured are the same: the serializer reads names only.
 */
export function captureExtract(world, opts = {}) {
    return isDerivedWorld(world) || countedRequirements(world).length > 0
        ? namesOnlyExtraction(world, opts)
        : keptExtraction(world, opts);
}

/** The actions the serialized `obstacleLib` names in a `struck_from`. */
function struckFromActions(obstacleLib) {
    const ids = new Set();
    for (const entry of Object.values(obstacleLib ?? {})) {
        if (entry?.struck_from && typeof entry.struck_from === 'object') {
            for (const id of Object.keys(entry.struck_from)) ids.add(id);
        }
    }
    return ids;
}

/**
 * ⛓⛓ (3) F2 lab-maze-derived-view-copy — **A ROOM WITH INTERIOR EXITS KEEPS ITS FEATURES** (⚖ the maintainer R5 "derived rooms
 * stay derived … Make an editable copy"; ⚖ js-35 Q1/Q4, design-13 D13-4, 2026-12-07).
 *
 * `serializeMazeWorld` writes none of a level world's fields, so the capture of a Seedling-derived room dropped its
 * shared_world, entry gates, traps, buttons, blocks, block sinks, pulls, … — the lab could not DRAW them, and a copy's
 * edit-close (which re-captures the world) would lose them. For a room with interior exits (today exactly the 126
 * Seedling-derived rooms and their editable copies) the capture also writes, each only when the world has it:
 *   · the engine's own emitter, `serializeMazeEntities` (blocks, block_lib, buttons, buttonLib, action_lib, traps,
 *     trapLib, entry_gates, block_sinks, pulls, pulsers);
 *   · `shared_world`, re-emitted from the engine's checked `world.sharedWorld`;
 *   · `level` / `tile_size` / `origin`, from `world.atlas` (the engine's drawing provenance; present only on a derived
 *     room — a copy has no `level`, so it has none).
 * MEASURED over the committed corpus: byte-equal to the payload on all 126 derived rooms for every field written, except
 * 3 rooms' pull `passes`, which the engine holds as a Set and emits in canonical order (⚖ design-13 Q2: set-equal).
 * ⛔ GATED ON INTERIOR EXITS: every other room captures exactly as before, byte for byte
 * (`mazeLoadedRoomDoor.slow`'s `captureMoves` sweep).
 * ⚠ `action_lib`: the engine's emitter writes the world's WHOLE `action_lib` whenever the world has item actions, so on
 * a room with interior exits it is written even where no `struck_from` names an action ((2) wrote it only then); where
 * (2) already wrote it, the value is the same whole table. `mazeRegionRoundTrip` opens every
 * room through this capture, so the APWorld hub's and the pipeline's open of a derived room carry it too: a byte change on that
 * surface for every derived room with item actions, beyond "features drawn" (pinned on level_62).
 */
export function levelWorldFields(world) {
    if (interiorExitCount(world.exits?.values?.() ?? []) === 0) return null;
    const sw = world.sharedWorld;
    const at = world.atlas;
    return {
        ...serializeMazeEntities(world),
        ...(sw ? {
            shared_world: { key: sw.key, regions: sw.regions, rows: sw.rows, entrances: sw.entrances, links: sw.links },
        } : {}),
        ...(at ? {
            level: at.level,
            ...(at.tileSize != null ? { tile_size: at.tileSize } : {}),
            ...(at.origin ? { origin: { x: at.origin.x, y: at.origin.y } } : {}),
        } : {}),
    };
}

/**
 * ⛓ (2) The capture's serializer BEFORE F2: today's, plus the world's `action_lib` where a carried `struck_from` names
 * one. Kept as its own function so the corpus pins on (1)/(2) (`mazeLoadedRoomDoor.slow`'s `captureMoves`,
 * `gainsActionLib`) keep their exact subject, and (3) is pinned on its own.
 */
export function captureSerializeCore(world, extracted, ...rest) {
    const payload = serializeMazeWorld(world, extracted, ...rest);
    if (hasItemActions(world) && struckFromActions(payload.obstacleLib).size > 0) {
        payload[ACTION_LIB] = serializeMazeEntities(world)[ACTION_LIB];
    }
    return payload;
}

/**
 * ⛓⛓ (4) F3 lab-maze-exits-entry-gates — **AN AUTHORED ENTRY GATE IS KEPT** (⚖ js-37 / lab-16, Phase 0 § 2.1). A room
 * without interior exits wrote no `entry_gates` unless its placed tile kinds own them (`serializeMazeWorld`, PASS-3), so a
 * gate the lab's Entry gate tool placed was DROPPED at close, and the room exported LOOSER (`True_` where the same payload
 * from a file exports the gate's rule). Written in the engine's own spelling (`serializeMazeEntities`), only when the
 * world holds a gate and nothing above wrote the field: no committed room without interior exits holds one except the
 * five tile-kind rooms the serializer already writes, so every committed capture is byte-identical
 * (`mazeLoadedRoomDoor.slow`'s `captureMoves`).
 */
export function authoredEntryGates(world, payload) {
    if (payload.entry_gates !== undefined || !(world.entryGates?.size > 0)) return null;
    return serializeMazeEntities(world).entry_gates ?? null;
}

/**
 * ⛓⛓ (5) lab-maze-capture-complete — **A ROOM'S BLOCKS, BUTTONS, BUTTON ACTIONS AND TRAPS ARE KEPT** (⚖ the maintainer 02b836f8
 * "Capture fix first"; traps, sinks, pulls and pulsers folded in by ⚖ the maintainer b397e2bd "Yes, in this slice"). A room
 * without interior exits wrote none of `blocks`, `block_lib`, `buttons`, `buttonLib`, `action_lib`, `traps`, `trapLib`,
 * `block_sinks`, `pulls`, `pulsers` ((2) wrote `action_lib` only where a carried `struck_from` names an action), so every
 * capture of such a room — each edit-close, each Lab sets save — DROPPED them, and the room could export LOOSER than
 * itself (a spear block gone from a corridor: `Has Spear` became `True_`; an always-armed arrow trap gone: a refused
 * crossing became `True_`). Each is written from the CAPTURED world, in the engine's own spelling
 * (`serializeMazeEntities`, the emitter (3) uses), only when the world holds it and nothing above wrote the field:
 *   · from the WORLD, never a stale original — the lab's BRUSH and CLEAR place and erase blocks and buttons today;
 *   · `action_lib` is the world's WHOLE table, which IS the payload's own (`checkActionLib` copies it verbatim); where
 *     (2) already wrote it, that is the same table and nothing is written twice.
 * MEASURED: no committed room without interior exits carries any of these, so every committed capture is
 * byte-identical (`mazeLoadedRoomDoor.slow`'s `captureMoves`). ⛔ These only: `shared_world` and `level` stay (3)'s, on
 * a room with interior exits; `entry_gates` stays (4)'s.
 */
export const ROOM_ENTITY_FIELDS = Object.freeze([
    'blocks', 'block_lib', 'buttons', 'buttonLib', 'action_lib', 'traps', 'trapLib', 'block_sinks', 'pulls', 'pulsers',
]);

/** ⛓ (5) The fields above the world holds and the payload lacks, in the emitter's order. `null` when there are none. */
export function roomEntityFields(world, payload) {
    const emitted = serializeMazeEntities(world);
    const out = {};
    for (const key of ROOM_ENTITY_FIELDS) {
        if (payload[key] === undefined && emitted[key] !== undefined) out[key] = emitted[key];
    }
    return Object.keys(out).length > 0 ? out : null;
}

/**
 * ⛓⛓ (6) lab-maze-capture-complete — **AN EXIT'S LANDING TILE IS KEPT** (⚖ the maintainer b773b462 "Yes, keep landing tiles").
 * The engine reads an exit's `arrivalTile` (tile-arrival-fix: where the GAME lands that crossing in its target) into the
 * world, but the plain serializer does not write it back (the arrival fix kept `serializeMazeWorld`'s bytes), so every
 * capture DROPPED it: 326 exits on 119 committed rooms, all with interior exits. Each written exit whose world exit holds
 * one gets it, from the CAPTURED world, as the last key (where every committed payload has it); an exit the payload
 * already spells with one is left as it is. Returns how many exits gained one.
 */
export function carryArrivalTiles(world, payload) {
    let carried = 0;
    for (const out of payload.exits ?? []) {
        const tile = world.exits?.get?.(out.exit_id)?.arrivalTile;
        if (!tile || out.arrivalTile !== undefined) continue;
        out.arrivalTile = { x: tile.x, y: tile.y };
        carried++;
    }
    return carried;
}

/**
 * ⛓ The capture's serializer: (2), plus (3) a room with interior exits' level-world fields, else (5) its blocks, buttons,
 * button actions and traps and (4) its authored gates; then (6) every exit's landing tile; then (8) the
 * characters, objects and notes (⚖ the maintainer 2026-12-22: nothing vanishes), as they stand.
 */
export const captureSerialize = savedThingsSerializer(capturedRoom);

function capturedRoom(world, extracted, ...rest) {
    const payload = captureSerializeCore(world, extracted, ...rest);
    const levelWorld = levelWorldFields(world);
    if (levelWorld) {
        Object.assign(payload, levelWorld);
    } else {
        const entities = roomEntityFields(world, payload);
        if (entities) Object.assign(payload, entities);
        const gates = authoredEntryGates(world, payload);
        if (gates) payload.entry_gates = gates;
    }
    carryArrivalTiles(world, payload);
    return payload;
}

/**
 * ⛓⛓ (7) lab-maze-hand-rules F7 — **A ROOM'S HAND RULES ARE KEPT** (⚖ the maintainer R8; 9696ab76). `hand_rules` is the SET
 * entry's data, not the world's: `deserializeMazeWorld` (the engine closure, read-only) never reads it, so every capture
 * from a world would DROP it. The two places a lab room's payload is re-captured carry it back from the payload they
 * replace, byte-equal, as the payload's LAST key, and the entry counts it (`hand_rules`, written only when > 0, like
 * F1's `interior_exits`): `mazeSetAdapter.entryFromPayload` (from the payload it was handed) and
 * `mazeSetAdapter.closeRoomSession` (from the entry the room session edits). A payload without hand rules is untouched.
 */
export function carryHandRules(from, payload) {
    const rules = from?.hand_rules;
    if (!Array.isArray(rules) || rules.length === 0) return payload;
    return { ...payload, hand_rules: structuredClone(rules) };
}

/** ⛓ The entry-level count of (7): an entry whose payload carries hand rules says how many. */
export function withHandRuleCount(entry) {
    const n = Array.isArray(entry?.payload?.hand_rules) ? entry.payload.hand_rules.length : 0;
    return n > 0 ? { ...entry, hand_rules: n } : entry;
}

/** ⛓ The maze lab's capture triple. */
export const LAB_CAPTURE_DEPS = Object.freeze({
    serialize: captureSerialize,
    extract: captureExtract,
    substrate: 'maze',
});
