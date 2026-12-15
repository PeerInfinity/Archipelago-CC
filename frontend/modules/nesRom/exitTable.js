/**
 * nesRom/exitTable — the exits and entrances of a maze world, by name
 * (plan §2 "Exit and entrance tables", spec §3 and §6.2).
 *
 * EXIT = one exit tile of one room. Its name is `<room>/<exitName>`: the AP
 * exit name qualified by its room, because rules.json exit names are only
 * unique within a region (procgen_maze names `exit_0`, `exit_1`, `region_2_2`
 * in several rooms; MEASURED on AP_1–3). `ap_name` keeps the bare AP name.
 *
 * ENTRANCE = (room, arrival cell). Where an exit lands is `resolveMazeArrival`'s
 * answer (REUSED, never re-derived), asked exactly as procgenPlayer asks it:
 * `{ exit_id: source.targetExitId ?? source.exitName, source_region }`. `null`
 * means the target room's own `entrance`. Two exits landing on the same cell
 * share one entrance. The start entrance is `Menu → GameStart`'s room at its
 * `entrance` cell, the cell `createState` puts the player on.
 *
 * Every exit's `vanilla_entrance` is the entrance its own target resolves to:
 * the ROM's no-host table (spec §8).
 */
import { resolveMazeArrival } from '../mazeRoom/mazeArrival.js';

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
    if (!start?.connected_region) throw new Error('nesRom exitTable: no Menu → GameStart exit');
    return start.connected_region;
}

/**
 * @param {Map<string, object>} rooms   room name → deserialized maze world
 * @param {object} regions               rules.json `regions[player]`
 * @returns {{ exits: [{name, ap_name, region, x, y, target, entrance}], entrances: [{name, region, x, y}], start: string }}
 */
export function buildExitTable(rooms, regions) {
    const entrances = new Map();
    const addEntrance = (room, x, y) => {
        const name = entranceName(room, x, y);
        if (!entrances.has(name)) entrances.set(name, { name, region: room, x, y });
        return name;
    };
    const s = startRoom(regions);
    const startWorld = rooms.get(s);
    if (!startWorld) throw new Error(`nesRom exitTable: start region ${s} is not a maze room`);
    const start = addEntrance(s, startWorld.entrance.x, startWorld.entrance.y);

    const exits = [];
    for (const [room, world] of rooms) {
        const apExits = new Map((regions?.[room]?.exits ?? []).map((e) => [e.name, e]));
        for (const e of world.exits.values()) {
            const ap = e.exitName ?? e.exit_id;
            const target = e.targetRegion;
            const into = rooms.get(target);
            if (!into) throw new Error(`nesRom exitTable: exit ${exitName(room, ap)} leads to ${target}, not a maze room`);
            const apExit = apExits.get(ap);
            if (!apExit) throw new Error(`nesRom exitTable: exit tile ${exitName(room, ap)} has no AP exit in region ${room}`);
            if (apExit.connected_region !== target) {
                throw new Error(`nesRom exitTable: exit ${exitName(room, ap)} tile leads to ${target}, AP exit to ${apExit.connected_region}`);
            }
            const arrival = resolveMazeArrival(into, { exit_id: e.targetExitId ?? ap, source_region: room });
            const cell = arrival ?? into.entrance;
            exits.push({ name: exitName(room, ap), ap_name: ap, region: room, x: e.x, y: e.y, target,
                entrance: addEntrance(target, cell.x, cell.y) });
        }
        for (const name of apExits.keys()) {
            if (![...world.exits.values()].some((e) => (e.exitName ?? e.exit_id) === name)) {
                throw new Error(`nesRom exitTable: AP exit ${exitName(room, name)} has no exit tile`);
            }
        }
    }
    return { exits, entrances: [...entrances.values()], start };
}
