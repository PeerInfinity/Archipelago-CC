/**
 * Plays a finished maze-only world the way the app does, and says whether the goal can be taken.
 * The rules are not trusted: the search walks every room with the maze's own `step`, and crosses
 * rooms through the player's own warehouse, `arrivedFromFor` and `mazeSpawn`. From the rules it
 * takes one thing the app takes too: a location they call unreachable with the items held is
 * refused (`checkLocation`). "Reset Player" is never pressed. Every room is fresh on each entry.
 */
import { buildWarehouse, arrivedFromFor } from '../procgenPlayer/procgenPlayerEngine.js';
import { mazeSpawn } from '../mazeRoom/mazeArrival.js';
import {
    createState, step, getExitAt, isFloor, mazeVisitedKey, worldInputs, INPUT_WAIT,
} from '../mazeRoom/mazeRoomEngine.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import '../mazeRoom/mazeRoomLibrary.js';

const P = '1';
const MAX_STATES = 200000;
const passes = (x, held) => evaluateRuleAgainstInventory(x.access_rule ?? { rule: 'True_' }, held);

/** The locations the rules call reachable with exactly `held`. */
function openLocations(regions, start, held) {
    const seen = new Set([start]);
    const open = new Set();
    for (const name of seen) {
        for (const l of regions[name]?.locations ?? []) if (passes(l, held)) open.add(l.name);
        for (const e of regions[name]?.exits ?? []) if (regions[e.connected_region] && passes(e, held)) seen.add(e.connected_region);
    }
    return open;
}

/**
 * @returns {{goal: boolean, inWall: string[]}} `inWall`: every crossing played that lands on a wall tile
 */
export function playMazeWorld(rulesJson) {
    const regions = rulesJson.regions[P];
    const goalItem = rulesJson.game_info[P].completion_condition.item;
    const start = rulesJson.start_regions?.[P]?.default?.[0] ?? 'Menu';
    const warehouse = buildWarehouse(rulesJson, P, substrateRegistry);
    const itemOf = new Map();
    const at = new Map();
    for (const [name, r] of Object.entries(regions)) {
        const here = new Map();
        for (const it of rulesJson.preset_sidecars[P][name]?.playable_payload.items ?? []) {
            const loc = (r.locations ?? []).find((l) => [it.locationName, it.id, it.location].includes(l.name));
            if (!loc) continue;
            here.set(`${it.x},${it.y}`, loc.name);
            itemOf.set(loc.name, loc.item?.name ?? null);
        }
        at.set(name, here);
    }
    const heldBy = (got) => new Set([...got].map((l) => itemOf.get(l)).filter(Boolean));
    const opened = new Map();
    const open = (got) => {
        const held = heldBy(got);
        const k = [...held].sort().join();
        if (!opened.has(k)) opened.set(k, openLocations(regions, start, held));
        return opened.get(k);
    };
    const inWall = new Set();
    const visits = new Set();
    const queue = [];
    const enter = (name, cell, got) => {
        const k = `${name}|${cell.x},${cell.y}|${[...got].sort().join(';')}`;
        if (visits.has(k)) return;
        visits.add(k);
        queue.push([name, cell, got]);
    };
    for (const name of warehouse.has(start) ? [start] : regions[start].exits.map((e) => e.connected_region)) {
        enter(name, warehouse.get(name).world.entrance, new Set());
    }
    let goal = false;
    for (const [name, cell, carried] of queue) {
        const world = { ...warehouse.get(name).world, items: new Map(), entrance: cell };
        const take = (s, got) => {
            const loc = at.get(name).get(`${s.player_pos.x},${s.player_pos.y}`);
            if (!loc || got.has(loc) || !open(got).has(loc)) return got;
            if (itemOf.get(loc) === goalItem) goal = true;
            return new Set(got).add(loc);
        };
        const s0 = createState(world);
        const got0 = take(s0, carried);
        s0.inventory = heldBy(got0);
        const inputs = [...new Set([...worldInputs(world), INPUT_WAIT])];
        const keyOf = (s, got) => `${mazeVisitedKey(s)}|${[...got].sort().join(';')}`;
        const seen = new Set([keyOf(s0, got0)]);
        const walk = [[s0, got0]];
        for (const [s, got] of walk) {
            const exit = walk[0][0] === s ? null : getExitAt(world, s.player_pos.x, s.player_pos.y);
            if (exit !== null) {
                const to = exit.targetRegion && warehouse.get(exit.targetRegion)?.world;
                if (to) {
                    const from = arrivedFromFor(warehouse, { sourceRegion: name, targetRegion: exit.targetRegion, exitName: exit.exitName });
                    const spawn = mazeSpawn(to, from, exit.targetRegion).spawnAt ?? to.entrance;
                    if (!isFloor(to, spawn.x, spawn.y)) inWall.add(`${name} -> ${exit.targetRegion} at ${spawn.x},${spawn.y}`);
                    enter(exit.targetRegion, { x: spawn.x, y: spawn.y }, got);
                }
                continue;
            }
            for (const input of inputs) {
                const next = step(world, s, input);
                if (!next) continue;
                const nextGot = take(next, got);
                if (nextGot !== got) next.inventory = heldBy(nextGot);
                const onExit = getExitAt(world, next.player_pos.x, next.player_pos.y) !== null;
                const k = keyOf(next, nextGot) + (onExit ? '!' : '');
                if (seen.has(k)) continue;
                seen.add(k);
                if (seen.size > MAX_STATES) throw new Error(`playMazeWorld: ${name} has more than ${MAX_STATES} states`);
                walk.push([next, nextGot]);
            }
        }
    }
    return { goal, inWall: [...inWall] };
}
