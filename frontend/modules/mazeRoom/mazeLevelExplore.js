/**
 * WHERE AN EXPLORE GOES NEXT, in a level planned over the engine's states (`plansByStates`): the nearest floor cell of the whole level that
 * nobody has seen, never an exit; when none is left, the nearest cell beside an exit not seen yet, which shows it (⚖ the maintainer
 * 2026-12-22, and 2026-12-30, 8c2c707a: one Explore for a whole level). Pure.
 *
 * ONE SEARCH, up to the states that this kind of room allows, and its walk is handed over: whoever makes it or shows it searches no more.
 * A shorter first limit and going part by part were tried: rooms that need a few thousand states more took longer than before.
 */
import { getExitAt, hasItemActions, isFloor } from './mazeRoomEngine.js';
import { PULL_PLAN_STATES, planToStep, plannerInputs } from './mazeAutopather.js';

/** How many states the search looks at: the limit that this kind of room has without one of its own (`planItemActions`, `stateWalkPlanner`). */
export const exploreCap = (world) => (hasItemActions(world) ? 200000 : PULL_PLAN_STATES);

const keyOf = (x, y) => `${x},${y}`;
const SIDES = [[0, -1], [0, 1], [-1, 0], [1, 0]];

/**
 * @param {object} at
 * @param {object} at.world
 * @param {object} at.state     where the player stands, with all that is opened and moved
 * @param {{has: (cell: string) => boolean}} at.seen
 * @param {{inventory?: Map<string, number>, clearanceOpts?: object}} at.opts   as `step` takes them
 * @param {number} [at.cap]     the states looked at
 * @returns {{x: number, y: number, inputs: string[]}|{gaveUp: true}|null}   null: nothing is left to see; `gaveUp`: the search was too long to tell
 */
export function exploreNext({ world, state, seen, opts, cap = exploreCap(world) }) {
    const beside = new Set([...world.exits.values()].filter((e) => !seen.has(keyOf(e.x, e.y))).flatMap((e) => SIDES.map(([dx, dy]) => keyOf(e.x + dx, e.y + dy))));
    const isUnseen = ({ x, y }) => !seen.has(keyOf(x, y)) && !getExitAt(world, x, y);
    // From beside an exit that still isn't seen, going beside one shows nothing: that Explore would never end.
    if (beside.has(keyOf(state.player_pos.x, state.player_pos.y))) beside.clear();
    const isBesideExit = ({ x, y }) => beside.has(keyOf(x, y)) && !getExitAt(world, x, y);
    const wants = (x, y) => isFloor(world, x, y) && (isUnseen({ x, y }) || isBesideExit({ x, y }));
    if (!world.tiles.some((_, i) => wants(i % world.width, Math.floor(i / world.width)))) return null; // no search needed

    const onto = (is) => (_before, { player_pos }) => is(player_pos);
    const way = planToStep(world, state, onto(isUnseen), { ...opts, cap, inputs: plannerInputs(world), else: onto(isBesideExit) }); // the order of every other walk: a block pushed the other way shuts off other cells
    if (way?.capped) return { gaveUp: true };
    return way && { x: way.end.x, y: way.end.y, inputs: way.inputs };
}
