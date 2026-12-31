/**
 * Where a walk goes for an entry of the Loops queue: the questions that the maze panel, which makes the walk, and the forecast of its
 * price (`mazeWalkForecast.js`) must answer alike. Each caller brings its own plans, so its own limit of a search too. Pure.
 */
import { exitKeyOf } from '../loops/blockIdentity.js';
import { TILE_WALL, getExitAt, getTile, sharedWorldOwnerAt, step } from './mazeRoomEngine.js';
import { cellOfObstacleEvent } from './mazeObstacleEvents.js';

export const cellOf = (key) => { const [x, y] = key.split(',').map(Number); return { x, y }; };

/** The cell of the place `name`: its item's; an obstacle's event has none, and the walk to its cell opens it. Or null. */
export function cellOfPlace(name, world) {
    for (const [key, at] of world.itemLocationNames ?? []) if (at === name) return cellOf(key);
    return cellOfObstacleEvent(world, name);
}

/** For a `closestUnexplored` search: every cell of the level that is not in its part `region`. */
export const cellsOutside = (world, region) => ({ has: (key) => { const { x, y } = cellOf(key); return sharedWorldOwnerAt(world, x, y) !== region; } });

/**
 * The check that a move into the part `region` of a level is walked towards (⚖ the maintainer 2026-12-27, fa4d7fad): the queue's `next`
 * entry, when it is a location of that part that nobody has checked. Else null.
 */
export const checkBehindMove = (next, region, checked) => (next?.type === 'locationCheck' && next.sourceRegion === region
    && !checked.has(next.locationName) ? next.locationName : null);

/**
 * The beginning of the walk from `state` to the check `name`, up to its first step into the part `region`: that cell and the inputs to it,
 * `{x, y, inputs}`. Null without a whole walk there. The nearest cell of the part can be one from which the check is out of reach, and so
 * can this one by other steps: what the walk pushes or strikes on its way decides (Seedling's Level 67).
 *
 * @param {(target: object) => {inputs: string[], capped?: boolean}|null} plan   the caller's planner from `state`
 */
export function wayTowardsCheck(world, state, region, name, plan, { inventory, clearanceOpts } = {}) {
    const goal = cellOfPlace(name, world), way = goal && plan({ kind: 'tile', x: goal.x, y: goal.y });
    if (!way || way.capped) return null;
    let at = state;
    for (const [i, input] of way.inputs.entries()) {
        const { x, y } = at.player_pos;
        at = step(world, at, input, inventory, clearanceOpts);
        if (!at) return null;
        const to = at.player_pos;
        if ((to.x !== x || to.y !== y) && sharedWorldOwnerAt(world, to.x, to.y) === region) return { x: to.x, y: to.y, inputs: way.inputs.slice(0, i + 1) };
    }
    return null;
}

/**
 * Does the walk `inputs` from `state` step on a location that nobody asked for: not the goal's cell, and not `checked`? It would be paid, so
 * such a walk through several parts of a level isn't taken; the way goes part by part. Any location of the maze counts, an event's too
 * (a lock that opens), and one that a later entry of the queue asks for.
 */
export function stepsOnAnother(world, state, inputs, goal, checked, { inventory, clearanceOpts } = {}) {
    let at = state;
    for (const input of inputs) {
        const { x, y } = at.player_pos;
        at = step(world, at, input, inventory, clearanceOpts);
        if (!at) return false;
        const to = at.player_pos, name = to.x !== x || to.y !== y ? world.itemLocationNames?.get(`${to.x},${to.y}`) : null;
        if (name && !checked.has(name) && !(to.x === goal.x && to.y === goal.y)) return true;
    }
    return false;
}

export const exitsTo = (world, region) => [...world.exits.values()].filter((exit) => exit.targetRegion === region);

/**
 * The exit that a move of the Loops queue names (⚖ the maintainer 2026-12-30, 3b634186: the queue takes that one, and no other), looked up
 * in the whole level, by either of its names. `null`: the entry names none, and the walker chooses; `undefined`: no exit to that region is called so.
 */
export function namedExit(world, { exitUsed, sourceRegion, destinationRegion }) {
    if (!exitUsed) return null;
    const names = [exitUsed, exitKeyOf(sourceRegion, exitUsed)];
    return exitsTo(world, destinationRegion).find((e) => names.includes(e.exitName) || names.includes(e.exit_id));
}

/**
 * Is `exit` shut in by the room's shape: is every side of its tile another exit, a wall or the edge? Then no walk ever reaches it, whatever
 * the player holds. A block or an obstacle is no wall here: it can give way. One tile deep: a closed pocket of floor beside it is not seen.
 */
export const isShutIn = (world, { x, y }) => [[0, -1], [1, 0], [0, 1], [-1, 0]].every(([dx, dy]) => {
    const [nx, ny] = [x + dx, y + dy];
    return nx < 0 || ny < 0 || nx >= world.width || ny >= world.height || getTile(world, nx, ny) === TILE_WALL || getExitAt(world, nx, ny) !== null;
});

/** The exit by which the cheapest of the saved `queues` with this way in left the room, or null. Of equals the first. */
export function cheapestSavedExit(exits, queues, arrivalExitId) {
    let best = null;
    for (const exit of exits) {
        for (const q of queues) {
            if (q.arrivalExitId !== arrivalExitId || !q.departureExitId || q.departureExitId !== exit.exit_id) continue;
            const cost = (q.manaAtEntry ?? 0) - (q.manaMin ?? q.manaAtEntry ?? 0);
            if (cost < (best?.cost ?? Infinity)) best = { exit, cost };
        }
    }
    return best?.exit ?? null;
}

/** Of `[{exit, way}]` the one with the shortest way, or null; `way` null: there is none. Of equals the first. */
export const nearestExit = (ways) => ways.reduce((best, w) => (w.way && w.way.length < (best?.way.length ?? Infinity) ? w : best), null);
