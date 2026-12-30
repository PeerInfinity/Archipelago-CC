/**
 * WHERE AN EXPLORE GOES NEXT, in a level planned over the engine's states (`plansByStates`): the nearest floor cell of the whole level that
 * nobody has seen, never an exit; when none is left, the nearest cell beside an exit not seen yet, which shows it (⚖ the maintainer
 * 2026-12-22, and 2026-12-30, 8c2c707a: one Explore for a whole level). Pure.
 *
 * A LONG SEARCH holds up the page. So a search first looks at `EXPLORE_STATES` states. Past that the Explore goes part by part: its own
 * part, then the next part on the way to one with something unseen, each a short search. A search that gave up says nothing about what is
 * left: only when no part has anything more to show is the whole level searched to its end, once, and that answer is the last word.
 */
import { getExitAt, hasItemActions, isFloor, sharedWorldOwnerAt } from './mazeRoomEngine.js';
import { PULL_PLAN_STATES, planToStep } from './mazeAutopather.js';
import { partsOnTheWay } from './mazeLevelLegs.js';

/**
 * How many states an Explore's first search looks at, and each of those inside one part, before it goes on part by part.
 */
export const EXPLORE_STATES = 5000;

/** The states of the last search, the limit that this kind of room has without one of its own (`planItemActions`, `stateWalkPlanner`). */
export const exploreCap = (world) => (hasItemActions(world) ? 200000 : PULL_PLAN_STATES);

const keyOf = (x, y) => `${x},${y}`;
const SIDES = [[0, -1], [0, 1], [-1, 0], [1, 0]];

/**
 * @param {object} at
 * @param {object} at.world
 * @param {object} at.state     where the player stands, with all that is opened and moved
 * @param {{has: (cell: string) => boolean}} at.seen
 * @param {{inventory?: Map<string, number>, clearanceOpts?: object}} at.opts   as `step` takes them
 * @param {number} at.limit     the states a first search looks at
 * @param {number} at.cap       those of the last one
 * @param {{parts: string[], exitsOf: (part: string) => object[], holds: (rule: object) => boolean}|null} [at.level]   as `partsOnTheWay` takes it; null for a room of one part
 * @param {Set<string>} [at.been]   the parts this Explore has walked into for what is unseen there, since it last saw something new; added to here
 * @returns {{x: number, y: number, inputs: string[]}|{gaveUp: true}|null}   null: nothing is left to see; `gaveUp`: the last search was too long to tell
 */
export function exploreNext({ world, state, seen, opts, limit, cap, level = null, been = new Set() }) {
    const beside = new Set([...world.exits.values()].filter((e) => !seen.has(keyOf(e.x, e.y))).flatMap((e) => SIDES.map(([dx, dy]) => keyOf(e.x + dx, e.y + dy))));
    const unseen = ({ x, y }) => !seen.has(keyOf(x, y)) && !getExitAt(world, x, y);
    const besideExit = ({ x, y }) => beside.has(keyOf(x, y)) && !getExitAt(world, x, y);
    const moved = (a, b) => a.player_pos.x !== b.player_pos.x || a.player_pos.y !== b.player_pos.y;
    const partAt = ({ x, y }) => sharedWorldOwnerAt(world, x, y);
    /** The walk to the nearest cell worth seeing: `{inputs, end}`, null when there is none, `{capped: true}` when the search gave up. */
    const search = (max, allow = null) => {
        let shows = besideExit(state.player_pos) && !unseen(state.player_pos); // a cell beside an exit was met: only then a second search
        const planned = planToStep(world, state, (a, b) => {
            if (!moved(a, b) || (allow && !allow(b.player_pos))) return false;
            if (unseen(b.player_pos)) return true;
            shows ||= besideExit(b.player_pos);
            return false;
        }, { ...opts, cap: max, allow });
        if (planned || !shows) return planned;
        return planToStep(world, state, (a, b) => moved(a, b) && (!allow || allow(b.player_pos)) && besideExit(b.player_pos), { ...opts, cap: max, allow });
    };
    const target = (way) => ({ x: way.end.x, y: way.end.y, inputs: way.inputs });

    const left = new Set(); // the parts with something worth seeing, in reach or not
    let any = false;
    for (let y = 0; y < world.height; y += 1) for (let x = 0; x < world.width; x += 1) {
        if (isFloor(world, x, y) && (unseen({ x, y }) || besideExit({ x, y }))) { any = true; left.add(partAt({ x, y })); }
    }
    if (!any) return null; // no search needed

    const first = search(Math.min(limit, cap));
    if (!first?.capped) return first && target(first);
    const here = level && partAt(state.player_pos);
    if (here && level.parts.includes(here)) {
        const only = (p) => partAt(p) === here;
        const own = search(limit, only);
        if (own && !own.capped) return target(own);
        const ways = level.parts.filter((part) => part !== here && left.has(part) && !been.has(part)).map((part) => partsOnTheWay(here, part, level)).filter(Boolean);
        for (const way of ways.sort((a, b) => a.length - b.length)) {
            const next = way[0];
            const leg = planToStep(world, state, (a, b) => moved(a, b) && partAt(b.player_pos) === next && !getExitAt(world, b.player_pos.x, b.player_pos.y),
                { ...opts, cap: limit, allow: only });
            if (way.length === 1 || !leg || leg.capped) been.add(way.at(-1));
            if (leg && !leg.capped) return target(leg);
        }
    }
    const last = limit < cap ? search(cap) : first;
    return last?.capped ? { gaveUp: true } : last && target(last);
}
