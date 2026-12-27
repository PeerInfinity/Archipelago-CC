/**
 * Where a walk goes for an entry of the Loops queue: the questions that the maze panel, which makes the walk, and the forecast of its
 * price (`mazeWalkForecast.js`) must answer alike. Each caller brings its own plans, so its own limit of a search too. Pure.
 */
import { sharedWorldOwnerAt } from './mazeRoomEngine.js';
import { cellOfObstacleEvent } from './mazeObstacleEvents.js';

export const cellOf = (key) => { const [x, y] = key.split(',').map(Number); return { x, y }; };

/** The cell of the place `name`: its item's; an obstacle's event has none, and the walk to its cell opens it. Or null. */
export function cellOfPlace(name, world) {
    for (const [key, at] of world.itemLocationNames ?? []) if (at === name) return cellOf(key);
    return cellOfObstacleEvent(world, name);
}

/** For a `closestUnexplored` search: every cell of the level that is not in its part `region`. */
export const cellsOutside = (world, region) => ({ has: (key) => { const { x, y } = cellOf(key); return sharedWorldOwnerAt(world, x, y) !== region; } });

export const exitsTo = (world, region) => [...world.exits.values()].filter((exit) => exit.targetRegion === region);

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
