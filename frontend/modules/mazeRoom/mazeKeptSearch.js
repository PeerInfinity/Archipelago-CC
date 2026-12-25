/**
 * mazeRoom/mazeKeptSearch — **ONE SEARCH FOR THE SAME ROOM** (⚖ the maintainer 2026-12-25, "Make CLOSE faster in rooms with
 * pushable blocks").
 *
 * In a room with blocks, buttons or strike items `extractPathsAndObstacles` tries every way to push them, about a second for
 * two blocks. One CLOSE asked for the same room up to four times: the lab's CLOSE and its `replace-room`, then the panel's
 * save and its readout. The last results are kept here, so the same room is searched once per page.
 *
 * ⛔ THE LAB'S PAGE AND THE APP EACH HAVE THEIR OWN COPY of this file: the app never uses what the lab's page found.
 * ⛔ WHAT IS SEARCHED IS WHAT THE KEY SAYS. The search never gets the caller's world but a bare copy (`searchedWorld`), and
 *   the key is that copy written out in full. So a result can't depend on anything the key leaves out, and an edit made in
 *   place changes the key. A world that can't be written out is searched every time.
 * ⛔ A refusal is kept too, and is the same sentence each time.
 */

import { extractPathsAndObstacles, hasItemActions } from './mazeRoomEngine.js';

/** Names, and what the lab's tools and the engine note on a world for themselves: no search reads them. */
const NOT_SEARCHED = Object.freeze(['itemLib', 'itemLocationNames', 'longestShortestPath', '_exitsByPos', '_cut']);
const EXIT_NAMES = Object.freeze(['exitName', 'targetRegion', 'targetExitId', 'isBackExit', 'isTeleporter']);

/** How many rooms are kept: the one that is edited and the one it was before. */
const MOST_KEPT = 4;
/** key → `{extracted}` or `{refusal}`, the oldest first. */
const kept = new Map();

const without = (o, names) => Object.fromEntries(Object.entries(o).filter(([k]) => !names.includes(k)));
/** Where blocks and buttons stand, whichever was placed first. The engine reads both by their cells: the same positions, the same count. */
const sorted = (map) => new Map([...map ?? []].sort(([a], [b]) => (a < b ? -1 : 1)));

/** The room without names. New Maps also, because the engine keeps notes of its own by the Map, and an edit in place can outdate them. */
function searchedWorld(world) {
    return {
        ...without(world, NOT_SEARCHED),
        exits: new Map([...world.exits].map(([k, exit]) => [k, without(exit, EXIT_NAMES)])),
        items: new Map([...world.items.keys()].map((cell) => [cell, null])),
        obstacles: new Map(world.obstacles),
        blocks: sorted(world.blocks),
        buttons: sorted(world.buttons),
    };
}

/** `v` written out in full, in the order it is in. Throws on what has no such text (a function, an object with a class of its own). */
function textOf(v) {
    if (v === null || typeof v === 'boolean' || typeof v === 'string' || Number.isFinite(v)) return JSON.stringify(v);
    if (v === undefined) return 'undefined';
    if (Array.isArray(v) || ArrayBuffer.isView(v)) return `${v.constructor.name}[${Array.from(v, textOf).join()}]`;
    if (v instanceof Map) return `Map[${Array.from(v, ([k, x]) => `${textOf(k)}:${textOf(x)}`).join()}]`;
    if (v instanceof Set) return `Set[${Array.from(v, textOf).join()}]`;
    if (typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v))) {
        return `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}:${textOf(x)}`).join()}}`;
    }
    throw new TypeError(`no text for ${typeof v}`);
}

function keyOf(bare) {
    try {
        return textOf(Object.entries(bare).sort(([a], [b]) => (a < b ? -1 : 1)));
    } catch {
        return null;
    }
}

function search(bare) {
    try {
        return { extracted: extractPathsAndObstacles(bare) };
    } catch (e) {
        if (e.constructor !== Error) throw e; // a fault, not the engine's refusal
        return { refusal: e.message };
    }
}

/** `extractPathsAndObstacles(world, opts)`, its answer or its refusal. The answer is the caller's own to write into. */
export function keptExtraction(world, opts = {}) {
    if (!(world.blocks?.size || world.buttons?.size || hasItemActions(world))) return extractPathsAndObstacles(world, opts);
    const bare = searchedWorld(world);
    const key = keyOf(bare);
    const hit = key === null ? undefined : kept.get(key);
    const found = hit ?? search(bare);
    if (key !== null) {
        kept.delete(key);
        kept.set(key, found);
        if (kept.size > MOST_KEPT) kept.delete(kept.keys().next().value);
    }
    if (found.refusal !== undefined) throw new Error(found.refusal);
    const { region_id: _none, ...own } = structuredClone(found.extracted);
    const exits = [...world.exits.values()];
    const items = [...world.items.values()];
    own.exits.forEach((exit, i) => { exit.target_region = exits[i].targetRegion ?? null; });
    own.locations.forEach((location, i) => { Object.assign(location, { id: `${items[i]}_pickup`, item: items[i] }); });
    return { region_id: opts.regionId ?? 'maze_room', ...own };
}
