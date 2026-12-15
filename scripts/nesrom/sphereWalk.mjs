/**
 * sphereWalk.mjs — the plan for a sphere-order walk (nes-maze-rom S3b, plan §5 leg (a)).
 *
 * `sphereOrder(rules)` = every location the sphere log names, in sphere order, each with
 * the item AP placed there (this player's own items only; the walk grants those).
 * `planLeg(rooms, at, locationName, inventory)` = the inputs that walk from `at` to that
 * location's cell, room by room: a breadth-first search over (room, arrival cell) nodes
 * whose edges are `findPath` legs (`mazeAutopather`, with the inventory and
 * `excludeOtherExits`) to an exit tile, landing where `exitArrival` (resolveMazeArrival)
 * says; the last leg is `findPath` to `{kind: 'location'}`. Every leg is planned by the
 * maze's own planner over the maze's own worlds; nothing here reads the packed bytes.
 */
import { findPath, stepsToInputs } from '../../frontend/modules/mazeRoom/mazeAutopather.js';
import { exitArrival, INPUT_OF, worldOfRegion } from './jsReference.mjs';
import { sharedWorldOwnerAt } from '../../frontend/modules/mazeRoom/mazeRoomEngine.js';

/** `[{ location, item, sphere }]` in sphere-log order (spheres with no location are skipped). */
export function sphereOrder(rules, player = '1') {
    const out = [];
    const itemAt = new Map();
    for (const r of Object.values(rules.regions?.[player] ?? {})) {
        for (const l of r.locations ?? []) {
            const own = l.item?.player === undefined || String(l.item.player) === String(player);
            itemAt.set(l.name, own ? l.item?.name ?? null : null);
        }
    }
    for (const e of rules.sphere_log ?? []) {
        if (e.type !== 'state_update') continue;
        for (const name of e.player_data?.[player]?.sphere_locations ?? []) {
            out.push({ location: name, item: itemAt.get(name) ?? null, sphere: e.sphere_index });
        }
    }
    return out;
}

const key = (a) => `${a.room}@${a.x},${a.y}`;

/**
 * Inputs (packedStepper numbers) from `at` = {room, x, y} to the cell of `locationName`.
 * Returns `{ inputs, rooms }` or null when no route exists with this inventory.
 */
export function planLeg(rooms, at, locationName, inventory, carrier = null) {
    const opts = { inventory, excludeOtherExits: true };
    const parent = new Map([[key(at), null]]);
    const queue = [at];
    for (let head = 0; head < queue.length; head++) {
        const node = queue[head];
        const world = worldOfRegion(rooms, carrier, node.room); // S9: a shared world's region walks its carrier's world
        const here = { x: node.x, y: node.y };
        const toLoc = findPath(world, here, { kind: 'location', locationName }, opts);
        if (toLoc) {
            const legs = [stepsToInputs(toLoc.steps)];
            const path = [node.room];
            for (let k = key(node); parent.get(k); k = parent.get(k).from) {
                legs.push(parent.get(k).inputs);
                path.push(parent.get(k).fromRoom);
            }
            legs.reverse();
            path.reverse();
            return { inputs: legs.flat().map((d) => INPUT_OF[d]), rooms: path };
        }
        for (const [exitId, e] of world.exits) {
            if (e.x === node.x && e.y === node.y) continue; // standing on it: no step, no crossing
            const p = findPath(world, here, { kind: 'exit', exitId }, opts);
            if (!p || p.length === 0) continue;
            // S9: in a shared world the exit tile belongs to the region owning its cell (the walk crosses into it first)
            const from = world.sharedWorld ? (sharedWorldOwnerAt(world, e.x, e.y) ?? node.room) : node.room;
            const a = exitArrival(rooms, from, e, carrier);
            const k = key(a);
            if (parent.has(k)) continue;
            parent.set(k, { from: key(node), fromRoom: node.room, inputs: stepsToInputs(p.steps) });
            queue.push({ room: a.room, x: a.x, y: a.y });
        }
    }
    return null;
}
