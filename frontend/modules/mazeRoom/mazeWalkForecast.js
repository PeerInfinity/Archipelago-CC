/**
 * THE WALKS OF A LEVEL VISIT, PLANNED BEFOREHAND (⚖ the maintainer 2026-12-26, "Price every walk by its steps"): which steps the entries
 * of the Loops queue will make in one visit to a room, and the location each step arrives on. The walks are planned with the
 * walker's own planner and made with the engine's own steps, on a state of their own: the room on screen is not touched and nothing is told.
 *
 * It knows no prices (`mazeStepCharge.stepPrice` has them) and does not say which location is still open or already paid: that is
 * the reader's question.
 *
 * NOT PLANNED, `null`: an Explore, whose way depends on what it uncovers; an entry with no walk to its goal with what is held now, or
 * none found within `WHOLE_WALK_STATES`; every entry after one of these, because nobody knows where the player stands then; a room
 * with moving hazards, which stand elsewhere at every turn (no committed world has one that charges by the step).
 */
import {
    WHOLE_WALK_STATES, findPath, planOffAndOn, plansByStates, stateWalkPlanner, stepsToInputs,
} from './mazeAutopather.js';
import { mazeSpawn } from './mazeArrival.js';
import { createState, getExitAt, sharedWorldCrossing, sharedWorldOwnerAt, step } from './mazeRoomEngine.js';
import { cellOfObstacleEvent } from './mazeObstacleEvents.js';
import { openCells, placesOpened, rememberedCells, rememberedNames, withRememberedNames } from './mazeObstacleMemory.js';

const cellOf = (key) => { const [x, y] = key.split(',').map(Number); return { x, y }; };

/**
 * @typedef {{region: string, location: string|null}} ForecastStep  `region`: where the step is paid, for a crossing the one it arrives
 *   in; `location`: the name of the location whose cell the step arrives on
 * @typedef {Object} ForecastVisit
 * @property {object} world       the room's world
 * @property {string} region      the region the visit begins in
 * @property {object|null} arrivedFrom   as `mazeSpawn` takes it; null at the start of a loop
 * @property {Array<object>} entries     the visit's queue entries, in order
 * @property {Map<string, number>} inventory   what is held now
 * @property {(rule: object) => boolean} evaluateRule   for this world, over what is held now
 * @property {Iterable<string>} [checked]   the locations checked by then
 * @property {(place: string) => boolean} [remembers]   the obstacle memory's `has`
 * @property {(exits: object[]) => object|null} [preferredExit]   of several exits to one region, the one the walker prefers to the nearest
 */

/**
 * `rows`: the steps of each entry, in order; `null` for one that can't be planned. `exit`: the exit the last step took, or null. The next
 * level begins behind that one, and it need not be the one the entry names: of several to one region the walker takes the nearest.
 * A generator that stops after every search, so that the caller can let the page run in between; its return value is the answer.
 *
 * @param {ForecastVisit} visit
 * @returns {Generator<void, {rows: Array<ForecastStep[]|null>, exit: object|null}, void>}
 */
export function* forecastVisit({ world, region, arrivedFrom, entries, inventory, evaluateRule, checked = [], remembers = () => false,
    preferredExit = () => null }) {
    const out = entries.map(() => null);
    if (!world || world.hazards?.length > 0) return { rows: out, exit: null };

    let here = region;
    let state = openCells(createState(world), rememberedCells(world, region, remembers));
    const { spawnAt } = mazeSpawn(world, arrivedFrom, region);
    if (spawnAt) state.player_pos = { ...spawnAt };
    const made = new Set(checked);
    let left = null; // the exit the last step took
    const chests = rememberedNames(world, region, remembers);
    const clearanceOpts = { evaluateRule: withRememberedNames(evaluateRule, chests) };
    const byStates = plansByStates(world);

    /** The planner from here: `(target) => {inputs, length, end} | null`. One for several goals: some rooms are then searched once. */
    const planner = (more = {}) => {
        const opts = { ...more, inventory, obstacleLib: world.obstacleLib, clearanceOpts, excludeOtherExits: true };
        if (byStates) {
            const plan = stateWalkPlanner(world, state, { ...opts, cap: WHOLE_WALK_STATES });
            return (target) => { const way = plan(target); return way?.capped ? null : way; };
        }
        return (target) => {
            const way = findPath(world, state.player_pos, target, opts);
            return way && { inputs: stepsToInputs(way.steps), length: way.length };
        };
    };
    const isHere = ({ x, y }) => x === state.player_pos.x && y === state.player_pos.y;

    /** The inputs to `goal`; for an exit the player stands on, one step off it and one back on. */
    function* wayTo(goal, isExit) {
        if (isHere(goal)) return isExit ? planOffAndOn(world, state, { inventory, clearanceOpts, checked: made, region: here }) : [];
        const way = planner()({ kind: 'tile', x: goal.x, y: goal.y });
        yield;
        return way?.inputs ?? null;
    }

    /** The inputs out to `destination`, by the exit the walker takes: the only one, the preferred one, or the nearest (`mazeRoomUI._pickBestExit`). */
    function* wayOut(destination) {
        const exits = [...world.exits.values()].filter((e) => e.targetRegion === destination);
        const known = exits.length > 1 ? preferredExit(exits) : exits[0];
        if (known || exits.length === 0) return known ? yield* wayTo(known, true) : null;
        const plan = planner();
        let best = null;
        for (const exit of exits) {
            const way = plan({ kind: 'tile', x: exit.x, y: exit.y });
            yield;
            if (way && (!best || way.length < best.way.length)) best = { exit, way };
        }
        if (!best) return null;
        return isHere(best.exit) ? yield* wayTo(best.exit, true) : best.way.inputs;
    }

    function* inputsOf(entry) {
        if (entry.type === 'locationCheck') {
            const at = [...(world.itemLocationNames ?? [])].find(([, name]) => name === entry.locationName)?.[0];
            const goal = at ? cellOf(at) : cellOfObstacleEvent(world, entry.locationName);
            return goal && (yield* wayTo(goal, false));
        }
        if (entry.type !== 'regionMove') return null;
        const to = entry.destinationRegion;
        if (to === left?.targetRegion) return []; // the step into this part was onto an exit there, which is taken
        if (!world.sharedWorld?.regions.includes(to)) return yield* wayOut(to);
        if (here === to) return [];
        // into another part of the level: its nearest cell
        const elsewhere = { has: (key) => { const { x, y } = cellOf(key); return sharedWorldOwnerAt(world, x, y) !== to; } };
        const way = planner({ seenTiles: elsewhere })({ kind: 'closestUnexplored' });
        yield;
        return way?.inputs ?? null;
    }

    /** Make the steps on the forecast's own state, up to one onto an exit, which leaves the room; null when the engine refuses one. */
    function walk(inputs) {
        const steps = [];
        if (inputs.length > 0) left = null;
        for (const input of inputs) {
            const next = step(world, state, input, inventory, clearanceOpts);
            if (!next) return null;
            const { x, y } = next.player_pos;
            const moved = !isHere({ x, y });
            const location = !moved ? null : world.itemLocationNames?.get(`${x},${y}`) ?? null;
            const opened = new Set(placesOpened(world, here, state, next));
            for (const name of rememberedNames(world, here, (place) => opened.has(place))) chests.add(name);
            here = sharedWorldCrossing(world, here, x, y)?.targetRegion ?? here;
            state = next;
            if (location) made.add(location);
            steps.push({ region: here, location });
            left = moved ? getExitAt(world, x, y) : null;
            if (left?.targetRegion) break;
        }
        return steps;
    }

    for (const [i, entry] of entries.entries()) {
        const inputs = yield* inputsOf(entry);
        out[i] = inputs && walk(inputs);
        if (!out[i]) return { rows: out, exit: null };
    }
    return { rows: out, exit: left };
}
