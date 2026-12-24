/**
 * nesRom/rememberedPlaces: the maze page's OBSTACLE MEMORY (`mazeRoom/mazeObstacleMemory.js`) in the ROM (nes-maze-rom S14;
 * ⚖ the maintainer 2026-12-19): the rocks and chests that stay open between visits and have no AP event.
 *
 * Each marked place gets a name nobody else knows, `remembered: <place>`, and is then played as an obstacle with an event
 * is (S11): a manifest location with no cell (`opens: 'memory'`, with its `place`), and an event item that holds it open.
 * Neither is an AP location or item: a host gives them to the page's list (`nesMazeSession.js`) and to nothing else.
 *   a ROCK    opens by its item too, and its breaking reports the place (a rope or a pole: as its own `event`, S20). Cells that share a library entry are split.
 *   a CHEST   reports when it is stepped onto (`world.chestPlaces`, cell → name; no obstacle, so no look), and its marked
 *             side gates ask for the place's item.
 * A ROM with no host gives itself the item, so it remembers until it is switched off, as with events.
 */
import { obstacleEventsOpened } from '../mazeRoom/mazeObstacleEvents.js';
import { placeOf } from '../mazeRoom/mazeObstacleMemory.js';
import { deserializeMazeWorld } from '../mazeRoom/mazeRoomEngine.js';
import { WorldRefusal } from './worldRefusal.js';

export const PLACE_PREFIX = 'remembered: ';
export const placeName = (place) => `${PLACE_PREFIX}${place}`;

const has = (name) => ({ rule: 'Has', args: { item_name: name } });

/** The entry, open with `name` too. */
function openedBy(entry, name) {
    return entry.clear_set_type === 'rule'
        ? { clear_rule: entry.clear_rule ? { rule: 'Or', children: [entry.clear_rule, has(name)] } : has(name) }
        : { clear_set: [...(entry.clear_set ?? []), [name]] };
}

/**
 * The maze world of `region`'s payload, its marks turned into named places. A world with marks gains `places` (their
 * names, a Set) and `chestPlaces`; one without is `deserializeMazeWorld`'s, untouched.
 */
export function readRoomWithPlaces(payload, region) {
    if (!Object.values(payload?.obstacleLib ?? {}).some((e) => e?.memory === true)) return deserializeMazeWorld(payload);
    const key = deserializeMazeWorld(payload);
    const nameAt = (cell) => placeName(placeOf(key, region, cell));
    const p = structuredClone(payload);
    const marked = (id) => p.obstacleLib[id]?.memory === true;
    const added = {};
    const places = new Set();
    const chestPlaces = new Map();
    const add = (id, entry) => { added[id] = { ...entry, id }; delete added[id].memory; return id; };
    for (const o of p.obstacles ?? []) {
        const entry = p.obstacleLib[o.id];
        if (!marked(o.id) || !entry.struck_by) continue;
        if (entry.events?.length || entry.event || entry.opened_by) throw new WorldRefusal(`room ${region} obstacle ${o.id} is remembered and has an event`);
        const cell = entry.at ?? `${o.x},${o.y}`; // where the maze records it broken
        const name = nameAt(cell);
        places.add(name);
        o.id = add(`${o.id}~remembered ${cell}`, { ...entry, ...openedBy(entry, name), ...(entry.activates ? { event: name } : { events: [{ name }] }) });
    }
    for (const g of p.entry_gates ?? []) {
        if (!marked(g.gate)) continue;
        const cell = `${g.x},${g.y}`;
        const name = nameAt(cell);
        places.add(name);
        chestPlaces.set(cell, name);
        g.gate = add(`remembered side ${cell}`, { ...p.obstacleLib[g.gate], clear_rule: has(name) });
    }
    for (const id of Object.keys(p.obstacleLib)) if (marked(id)) delete p.obstacleLib[id];
    Object.assign(p.obstacleLib, added);
    return Object.assign(deserializeMazeWorld(p), { places, chestPlaces });
}

/** What the ACCEPTED step `before -> after` opened in a world read here: the events, and the chest stepped onto. */
export function stepOpens(world, before, after) {
    const out = obstacleEventsOpened(world, before, after);
    const from = before.player_pos, to = after.player_pos;
    const chest = world.chestPlaces?.get(`${to.x},${to.y}`);
    if (chest && (from.x !== to.x || from.y !== to.y)) out.push(chest);
    return out;
}
