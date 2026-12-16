/**
 * The maze's OBSTACLE MEMORY: rocks and chests the original game saves once opened, but that carry no AP event.
 *
 * An obstacle with an event (`mazeObstacleEvents.js`) stays open because the state manager holds the event. These have
 * none, so this list holds them: a web-page list, never an AP location or item. The server, the tracker and the item
 * list do not see it.
 *
 * The preset marks them with `memory: true` on an `obstacleLib` entry (`make-seedling-playthrough-maze.mjs`):
 * - on a STRUCK obstacle (a rock): the cell stays broken;
 * - on a SIDE GATE of a chest's cell (`entry_gates`), a rule gate that asks for a name nobody else knows: once the
 *   player has stepped onto the cell, the name counts as held and the cell can be entered from every side.
 * Only that preset has marks; `withoutMemory` drops them from every room copied out of it.
 *
 * A PLACE is `<level key>|<x>,<y>`: the shared level world's key, or the region's name for a room of its own. Rocks that
 * share one library entry are therefore told apart by their cells.
 */

import { worldIdentity } from '../client/core/roomRulesIdentity.js';
import { digestOf } from '../client/core/seedlessRoom.js';

const DIRS = Object.freeze(['N', 'E', 'S', 'W']);

export const placeOf = (world, regionId, cell) => `${world?.sharedWorld?.key ?? regionId}|${cell}`;

/** The name a marked side gate on `cell` asks for, or null. */
function chestNameAt(world, cell) {
    for (const dir of DIRS) {
        const entry = world.obstacleLib?.[world.entryGates?.get(`${cell},${dir}`)];
        if (entry?.memory === true) return entry.clear_rule?.args?.item_name ?? null;
    }
    return null;
}

/**
 * The places the ACCEPTED step `before -> after` opened: a marked obstacle newly broken, or a move onto a marked chest's
 * cell. A refused step has no `after` and opens nothing.
 * @returns {string[]}
 */
export function placesOpened(world, regionId, before, after) {
    if (!world?.obstacles || !before || !after) return [];
    const out = [];
    for (const cell of after.broken ?? []) {
        if ((before.broken ?? []).includes(cell)) continue;
        if (world.obstacleLib?.[world.obstacles.get(cell)]?.memory === true) out.push(placeOf(world, regionId, cell));
    }
    const from = before.player_pos;
    const to = after.player_pos;
    if (from && to && (from.x !== to.x || from.y !== to.y)) {
        const cell = `${to.x},${to.y}`;
        if (chestNameAt(world, cell) !== null) out.push(placeOf(world, regionId, cell));
    }
    return out;
}

/** The marked cells of `world` whose obstacle is remembered as struck open, sorted. */
export function rememberedCells(world, regionId, has) {
    const out = [];
    for (const [cell, id] of world?.obstacles ?? []) {
        const entry = world.obstacleLib?.[id];
        if (entry?.memory === true && entry.struck_by && has(placeOf(world, regionId, cell))) out.push(cell);
    }
    return out.sort();
}

/** The names of the remembered chests of `world`: what its marked side gates ask for. */
export function rememberedNames(world, regionId, has) {
    const out = new Set();
    for (const at of world?.entryGates?.keys() ?? []) {
        const cell = at.slice(0, at.lastIndexOf(','));
        const name = chestNameAt(world, cell);
        if (name !== null && has(placeOf(world, regionId, cell))) out.add(name);
    }
    return out;
}

/** `state` (a fresh `createState`) with `cells` already broken. The same object, changed. */
export function openCells(state, cells) {
    if (cells.length > 0 && Array.isArray(state?.broken)) state.broken = [...new Set([...state.broken, ...cells])].sort();
    return state;
}

/**
 * A rule evaluator that also answers the chests' own names. Such a gate is always one `Has` of one name, so nothing else
 * is asked differently. `names` is read at each call: a chest opened during the visit counts at once.
 */
export function withRememberedNames(evaluate, names) {
    return (rule) => (rule?.rule === 'Has' && names.has(rule.args?.item_name)) || evaluate(rule);
}

/** Is this library entry a chest's side gate? It stands on no cell, so no editor list offers it. */
export const isChestGate = (entry) => entry?.memory === true && !entry.struck_by;

/**
 * `world` as it is for a player who has not opened its chests: every marked side gate whose name is not in `names` is no
 * entry at all, as on an unmarked side. For a walk planned without an inventory (which passes every gate), and for the
 * sentence a refused step shows. The same object when no side is shut that way.
 */
export function withShutSides(world, names) {
    const shut = (gate) => isChestGate(world.obstacleLib?.[gate]) && !names.has(world.obstacleLib[gate].clear_rule?.args?.item_name);
    if (![...(world?.entryGates?.values() ?? [])].some(shut)) return world;
    return { ...world, entryGates: new Map([...world.entryGates].map(([at, gate]) => [at, shut(gate) ? null : gate])) };
}

/**
 * A room payload without any mark: a marked rock is an ordinary one, and a marked side gate is gone (the side is shut, as
 * before it was marked). Returns the payload itself when it has none; never changes its argument.
 */
export function withoutMemory(payload) {
    const lib = payload?.obstacleLib;
    if (!lib || !Object.values(lib).some((entry) => entry?.memory !== undefined)) return payload;
    const out = structuredClone(payload);
    const gates = new Set();
    for (const [id, entry] of Object.entries(out.obstacleLib)) {
        if (entry?.memory === undefined) continue;
        if (entry.struck_by) { delete entry.memory; continue; }
        gates.add(id);
        delete out.obstacleLib[id];
    }
    for (const gate of out.entry_gates ?? []) if (gates.has(gate.gate)) gate.gate = null;
    return out;
}

/**
 * What tells one loaded world from another in a SAVED list: its graph (`worldIdentity`), its seed and its placements.
 * Null when the document has no such world.
 */
export function savedWorldId(doc, player) {
    const id = worldIdentity(doc, player);
    if (!id) return null;
    const regions = doc.regions[String(player)];
    const placed = Object.values(regions).flatMap((r) => r?.locations ?? []).map((l) => [l?.name ?? null, l?.item?.name ?? null, l?.item?.player ?? null]);
    return digestOf([String(player), doc.seed_name ?? null, id.game, id.atlasId, id.items, [...id.regions].sort(([a], [b]) => (a < b ? -1 : 1)), placed]);
}

/**
 * The list. Its life follows the obstacle events' (`flashPanel/seedlingRegionGlue.js`, RE1): other rules or another slot
 * forget it; the SAME rules loaded again empty it, and it comes back when the events are applied again (`restore`).
 * Two files loaded the same way carry one source name (the JSON panel's is always 'json'), so the world is compared too.
 */
export function createObstacleMemory() {
    let rules = null;      // { identity, doc, player } of the loaded rules
    let open = new Set();  // in force now
    let record = new Set(); // everything opened under these rules, for `restore`
    let held = null;       // a saved list that arrived before any rules
    const load = (data) => {
        const world = savedWorldId(rules.doc, rules.player);
        if (world === null || data.world !== world) return false;
        open = new Set(data.open.filter((place) => typeof place === 'string'));
        record = new Set(open);
        return true;
    };
    return {
        has: (place) => open.has(place),
        list: () => [...open].sort(),
        add(places) {
            for (const place of places) { open.add(place); record.add(place); }
        },
        /** `stateManager:rawJsonDataLoaded`. */
        noteRules(payload) {
            const player = String(payload?.selectedPlayerInfo?.playerId ?? '1');
            const identity = `${payload?.source ?? ''}|${player}`;
            const doc = payload?.rawJsonData ?? null;
            if (record.size > 0 && (identity !== rules?.identity
                || savedWorldId(doc, player) !== savedWorldId(rules.doc, rules.player))) record = new Set();
            open = new Set();
            rules = { identity, doc, player };
            const early = held;
            held = null;
            if (early) load(early);
        },
        /** The events of these rules were just applied again (a reconnect, a reload under a running game). */
        restore() {
            open = new Set([...open, ...record]);
        },
        save: () => ({ world: rules ? savedWorldId(rules.doc, rules.player) : null, open: [...open].sort() }),
        /**
         * A saved list REPLACES what is open. One for another world is ignored. Before any rules (a start from saved data)
         * it waits for the first ones.
         * @returns {boolean} whether it is in force now
         */
        load(data) {
            if (!data || typeof data !== 'object' || !Array.isArray(data.open)) return false;
            if (!rules) { held = data; return false; }
            return load(data);
        },
    };
}

/** The app's one list, shared by every view of the maze. */
export const mazeObstacleMemory = createObstacleMemory();
