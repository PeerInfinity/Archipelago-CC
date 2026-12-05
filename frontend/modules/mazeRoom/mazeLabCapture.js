/**
 * mazeRoom/mazeLabCapture — **THE MAZE LAB'S CAPTURE DEPS** (slice lab-maze-refused-rooms-fix, ⚖ Robert 2026-12-04:
 * "Fix the 13 in the lab first").
 *
 * The lab copies a room in and out through `captureTileGridLibraryEntry` / `closeRoomSession`, which take a
 * `{serialize, extract, substrate}` triple. Today's triple is `serializeMazeWorld` + `extractPathsAndObstacles`. These two
 * are the same functions, each with ONE extra branch that runs ONLY on an input today's triple refuses — so every room
 * the lab could open before opens byte-for-byte as before (MEASURED over the committed corpus, the door's slow row).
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
 * ⛔ IMPORTS: engine + serializer only (both outside this file's slice; called, never edited).
 */

import { extractPathsAndObstacles, hasItemActions, serializeMazeEntities } from './mazeRoomEngine.js';
import { serializeMazeWorld } from './mazeSerializer.js';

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

/** ⛓ (1) The capture's extractor: today's, or names only where today's refuses a count. */
export function captureExtract(world, opts = {}) {
    return countedRequirements(world).length > 0
        ? namesOnlyExtraction(world, opts)
        : extractPathsAndObstacles(world, opts);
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

/** ⛓ (2) The capture's serializer: today's, plus the world's `action_lib` where a carried `struck_from` names one. */
export function captureSerialize(world, extracted, ...rest) {
    const payload = serializeMazeWorld(world, extracted, ...rest);
    if (hasItemActions(world) && struckFromActions(payload.obstacleLib).size > 0) {
        payload[ACTION_LIB] = serializeMazeEntities(world)[ACTION_LIB];
    }
    return payload;
}

/** ⛓ The maze lab's capture triple. */
export const LAB_CAPTURE_DEPS = Object.freeze({
    serialize: captureSerialize,
    extract: captureExtract,
    substrate: 'maze',
});
