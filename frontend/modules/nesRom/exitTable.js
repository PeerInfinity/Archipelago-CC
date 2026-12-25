/**
 * nesRom/exitTable — the exits and entrances of a maze world, by name
 * (plan §2 "Exit and entrance tables", spec §3 and §6.2).
 *
 * EXIT = one exit tile of one room. Its name is `<room>/<exitName>`: the AP
 * exit name qualified by its room, because rules.json exit names are only
 * unique within a region (procgen_maze names `exit_0`, `exit_1`, `region_2_2`
 * in several rooms; MEASURED on AP_1–3). `ap_name` keeps the bare name, the maze payload's (`apExitOf`).
 *
 * ENTRANCE = (room, arrival cell). Where an exit lands is `resolveMazeArrival`'s
 * answer (REUSED, never re-derived), asked exactly as procgenPlayer asks it:
 * `{ exit_id: source.targetExitId ?? source.exitName, source_region }`. `null`
 * means the target room's own `entrance`. Two exits landing on the same cell
 * share one entrance. The start entrance is `Menu → GameStart`'s room at its
 * `entrance` cell, the cell `createState` puts the player on.
 * ⛓ S18 (⚖ the maintainer 2026-12-20 4d84b897, "Follow the player"): every region also has the entrance the maze panel
 * uses for a move that names no exit (`ownEntrance`), so the host can put the player where that view does.
 * How many: an id is 16 bits and an entry 4 bytes, so the data slot is full long before the ids are; a world over it is
 * refused by its size (`romImage`), never cut.
 *
 * Every exit's `vanilla_entrance` is the entrance its own target resolves to:
 * the ROM's no-host table (spec §8).
 *
 * ⛓ S9 (shared level worlds): where an exit lands is the maze panel's own answer, `mazeSpawn(world, arrivedFrom,
 * region)` with procgenPlayer's `arrivedFromFor` (an exit's `arrivalTile`, the source world's regions, the region
 * being entered: a shared world's member lands on its own sub-region's cell). `rooms` holds each world once under its
 * carrier; `carrier` maps a member region to it. A shared world's exit tile belongs to the member whose AP exits name
 * it; an AP exit between two members of one world (a `shared_world.links` entry) has no tile: it is a CROSSING, made
 * by walking onto a cell the other member owns (packWorld's owner map), not an exit.
 */
import { mazeSpawn } from '../mazeRoom/mazeArrival.js';
import { arrivedFromFor } from '../procgenPlayer/procgenPlayerEngine.js';
import { sharedWorldOwnerAt } from '../mazeRoom/mazeRoomEngine.js';
import { WorldRefusal } from './worldRefusal.js';

/** The entrance name for a room cell. */
export function entranceName(room, x, y) {
    return `${room}@${x},${y}`;
}

/** The exit name for a room's exit. */
export function exitName(room, apExitName) {
    return `${room}/${apExitName}`;
}

/** The room `Menu → GameStart` leads to. */
export function startRoom(regions) {
    const menu = regions?.Menu;
    const start = (menu?.exits ?? []).find((e) => e.name === 'GameStart') ?? menu?.exits?.[0];
    if (!start?.connected_region) throw new WorldRefusal('no Menu → GameStart exit');
    return start.connected_region;
}

/** Where a move into `region` that names no exit lands: the maze panel's `mazeSpawn` with no arrival. `{ x, y }`. */
export function ownEntrance(world, region) {
    return mazeSpawn(world, null, region).spawnAt ?? world.entrance;
}

/**
 * Where an exit of region `room` (its tile `exitEntry`) lands: the maze panel's `mazeSpawn` over procgenPlayer's
 * `arrivedFromFor`, as play asks it. `{ x, y }`.
 */
export function exitLanding(rooms, carrier, room, exitEntry) {
    const c = (r) => carrier?.get(r) ?? r;
    const target = exitEntry.targetRegion;
    const into = rooms.get(c(target));
    const warehouse = { get: (r) => (rooms.has(c(r)) ? { world: rooms.get(c(r)) } : undefined) };
    const arrivedFrom = arrivedFromFor(warehouse, { exitName: exitEntry.exitName ?? exitEntry.exit_id, sourceRegion: room });
    const { spawnAt } = mazeSpawn(into, arrivedFrom, target);
    return spawnAt ?? into.entrance;
}

/**
 * The AP exit of `region` that an exit tile named `name` (the maze payload's name) leading to `target` is, or null.
 * ⛓ S12: the world generator renames a name that several exits carry to `<source region>__<name>`
 * (world_generator/extractors.py `built_exit_name`) and leaves the payload's as it was. The bare name wins when the
 * region has it; the renamed one counts only when it leads where the tile leads. The name asked of and published to the
 * app stays the payload's, as the maze panel's does. The ONE place that looks an AP exit up by a tile's name.
 */
export function apExitOf(regions, region, name, target) {
    const list = regions?.[region]?.exits ?? [];
    return list.find((e) => e.name === name)
        ?? list.find((e) => e.name === `${region}__${name}` && e.connected_region === target) ?? null;
}

/** The region whose AP exits name the tile's exit: `room` itself, or (a shared world) the member that has it. */
function exitSource(world, room, regions, apName, target) {
    const members = world.sharedWorld?.regions ?? [room];
    const named = members.map((m) => [m, apExitOf(regions, m, apName, target)]).filter(([, x]) => x);
    const bare = named.filter(([, x]) => x.name === apName); // the bare name wins over another member's renamed one
    const found = (bare.length ? bare : named).map(([m]) => m);
    if (found.length !== 1) throw new WorldRefusal(`exit tile ${apName} in ${room} is named by ${found.length} AP regions (${found.join(', ') || 'none'})`);
    return found[0];
}

/**
 * @param {Map<string, object>} rooms   world name (a shared world's carrier) → deserialized maze world
 * @param {object} regions               rules.json `regions[player]`
 * @param {Map<string, string>} [carrier] region → the world name it plays in (readMazeRules; absent = every region its own)
 * @param {Map<string, object>} [outside] region → sidecar of the rooms of another kind (readMazeRules)
 * @returns {{ exits: [{name, ap_name, region, x, y, target, entrance, outside?}], entrances: [{name, region, x, y}], start: string, startsOutside: boolean }}
 */
export function buildExitTable(rooms, regions, carrier = null, outside = new Map()) {
    const c = (r) => carrier?.get(r) ?? r;
    const entrances = new Map();
    const addEntrance = (room, x, y) => {
        const name = entranceName(room, x, y);
        if (!entrances.has(name)) entrances.set(name, { name, region: room, x, y });
        return name;
    };
    let s = startRoom(regions);
    // A mixed world may start in a room of another kind. The ROM needs a start of its own, so it has the first maze room's;
    // the app keeps the console waiting (`startsOutside`) until the player walks into one.
    const startsOutside = !rooms.has(c(s)) && outside.has(s) && rooms.size > 0;
    if (startsOutside) s = [...rooms.keys()][0];
    const startWorld = rooms.get(c(s));
    if (!startWorld) throw new WorldRefusal(`start region ${s} is not a maze room`);
    // the panel's first load: mazeSpawn with no arrival (a shared world's member starts on its own entrance)
    const startCell = ownEntrance(startWorld, s);
    const start = addEntrance(s, startCell.x, startCell.y);

    const exits = [];
    for (const [room, world] of rooms) {
        const members = world.sharedWorld?.regions ?? [room];
        const tiles = new Set();
        for (const e of world.exits.values()) {
            const ap = e.exitName ?? e.exit_id;
            const src = world.sharedWorld ? exitSource(world, room, regions, ap, e.targetRegion) : room;
            const target = e.targetRegion;
            const into = rooms.get(c(target));
            const out = !into && outside.has(target);
            if (!into && !out) throw new WorldRefusal(`exit ${exitName(src, ap)} leads ${target ? `to ${target}, not a maze room` : 'nowhere'}`);
            const apExit = apExitOf(regions, src, ap, target);
            if (!apExit) throw new WorldRefusal(`exit tile ${exitName(src, ap)} has no AP exit in region ${src}`);
            if (apExit.connected_region !== target) {
                throw new WorldRefusal(`exit ${exitName(src, ap)} tile leads to ${target}, AP exit to ${apExit.connected_region}`);
            }
            if (world.sharedWorld) {
                const owner = sharedWorldOwnerAt(world, e.x, e.y);
                if (owner !== null && owner !== src) throw new WorldRefusal(`exit ${exitName(src, ap)} sits on a cell ${owner} owns`);
            }
            tiles.add(`${src}|${apExit.name}`);
            // into a room of another kind: the app parks the console. Entrance 0: with no app the exit does nothing
            if (out) { exits.push({ name: exitName(src, ap), ap_name: ap, region: src, x: e.x, y: e.y, target, outside: true, entrance: null }); continue; }
            const cell = exitLanding(rooms, carrier, src, e);
            exits.push({ name: exitName(src, ap), ap_name: ap, region: src, x: e.x, y: e.y, target,
                entrance: addEntrance(target, cell.x, cell.y) });
        }
        for (const m of members) {
            const own = ownEntrance(world, m);
            addEntrance(m, own.x, own.y);
            for (const x of regions?.[m]?.exits ?? []) {
                if (tiles.has(`${m}|${x.name}`)) continue;
                // a link between two members of one shared world is a crossing (no tile)
                if (world.sharedWorld && members.includes(x.connected_region)) continue;
                throw new WorldRefusal(`AP exit ${exitName(m, x.name)} has no exit tile`);
            }
        }
    }
    // the ways in from the rooms of another kind: where the panel puts the player, so that ARRIVE can name the cell
    for (const [from, sidecar] of outside) {
        const list = sidecar?.playable_payload?.exits;
        const back = new Map((Array.isArray(list) ? list : []).map((x) => [x.exitName ?? x.exit_id, x]));
        const warehouse = { get: (r) => (r === from ? { world: { exits: back } } : undefined) };
        for (const x of regions?.[from]?.exits ?? []) {
            const into = rooms.get(c(x.connected_region));
            if (!into) continue;
            const cell = mazeSpawn(into, arrivedFromFor(warehouse, { exitName: x.name, sourceRegion: from }), x.connected_region).spawnAt ?? into.entrance;
            addEntrance(x.connected_region, cell.x, cell.y);
        }
    }
    return { exits, entrances: [...entrances.values()], start, startsOutside };
}
