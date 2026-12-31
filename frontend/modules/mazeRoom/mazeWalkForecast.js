/**
 * THE WALKS OF A LEVEL VISIT, PLANNED BEFOREHAND (⚖ the maintainer 2026-12-26, "Price every walk by its steps"): which steps the entries
 * of the Loops queue will make in one visit to a room, and the location each step arrives on. The walks are planned with the
 * walker's own planner and made with the engine's own steps, on a state of their own: the room on screen is not touched and nothing is told.
 *
 * It knows no prices (`mazeStepCharge.stepPrice` has them) and does not say which location is still open or already paid: that is
 * the reader's question.
 *
 * NOT PLANNED, `null`: an Explore, whose way depends on what it uncovers; an entry with no walk to its goal with what is held now, or
 * none found within `WHOLE_WALK_STATES` (`NAMED_EXIT_PRICE_STATES` for a named one of several exits); every entry after one of these, because nobody knows where the player stands then; a room
 * with moving hazards, which stand elsewhere at every turn (no committed world has one that charges by the step).
 */
import {
    NAMED_EXIT_PRICE_STATES, WHOLE_WALK_STATES, findPath, planOffAndOn, plansByStates, stateWalkPlannerInSlices, stepsToInputs, waysToExitsInSlices,
} from './mazeAutopather.js';
import { mazeSpawn } from './mazeArrival.js';
import { levelTrip, partsOnTheWay } from './mazeLevelLegs.js';
import { exitTakenOnLanding } from './mazePitLanding.js';
import { createState, getExitAt, sharedWorldCrossing, step } from './mazeRoomEngine.js';
import { openCells, placesOpened, rememberedCells, rememberedNames, withRememberedNames } from './mazeObstacleMemory.js';
import { cellOfPlace, cellsOutside, checkBehindMove, exitsTo, isShutIn, namedExit, nearestExit, stepsOnAnother, wayTowardsCheck } from './mazeWalkGoals.js';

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
 * @property {(part: string) => Array<{to: string, rule?: object}>} [exitsOf]   the exits by the rules, for the way through the parts of the level
 * @property {(exits: object[]) => object|null} [preferredExit]   of several exits to one region, the one the walker prefers to the nearest
 */

/**
 * `rows`: the steps of each entry, in order; `null` for one that can't be planned. `exit`: the exit the last step took, or null. The next
 * level begins behind that one. An entry that names no exit has the nearest of several to one region.
 * `end`: the cell the last step ends on.
 * A generator that stops after every search, and within a long one, so that the caller can let the page run in between; its return value is the answer.
 * It yields `true` within a search, which a caller with no page to wait for can finish at once.
 *
 * @param {ForecastVisit} visit
 * @returns {Generator<true|void, {rows: Array<ForecastStep[]|null>, exit: object|null, end: {x: number, y: number}|null}, void>}
 */
export function* forecastVisit({ world, region, arrivedFrom, entries, inventory, evaluateRule, checked = [], remembers = () => false,
    preferredExit = () => null, exitsOf = () => [] }) {
    const out = entries.map(() => null);
    if (!world || world.hazards?.length > 0) return { rows: out, exit: null, end: null };

    let here = region;
    let state = openCells(createState(world), rememberedCells(world, region, remembers));
    const { spawnAt } = mazeSpawn(world, arrivedFrom, region);
    if (spawnAt) state.player_pos = { ...spawnAt };
    const made = new Set(checked);
    let left = exitTakenOnLanding(world, state.player_pos); // the exit the last step took, or the pit the player landed on
    const chests = rememberedNames(world, region, remembers);
    const clearanceOpts = { evaluateRule: withRememberedNames(evaluateRule, chests) };
    const byStates = plansByStates(world);

    const planOpts = (more = {}) => ({ ...more, inventory, obstacleLib: world.obstacleLib, clearanceOpts, excludeOtherExits: true, ...(byStates ? { cap: more.cap ?? WHOLE_WALK_STATES } : {}) });
    /** The planner from here: `(target) =>` a generator of `{inputs, length, end} | null`. One for several goals: some rooms are then searched once. */
    const planner = (more = {}) => {
        const opts = planOpts(more);
        if (byStates) {
            const plan = stateWalkPlannerInSlices(world, state, opts);
            return function* byStatesFrom(target) { const way = yield* plan(target); return way?.capped ? null : way; };
        }
        return function* byCells(target) {
            const way = findPath(world, state.player_pos, target, opts);
            return way && { inputs: stepsToInputs(way.steps), length: way.length };
        };
    };
    const isHere = ({ x, y }) => x === state.player_pos.x && y === state.player_pos.y;

    let found = null; // the one walk to a whole entry, asked for once (`stepsOf`)
    /** The inputs to `goal`; for an exit the player stands on, one step off it and one back on. */
    function* wayTo(goal, isExit, more = {}) {
        if (isHere(goal)) return isExit ? planOffAndOn(world, state, { inventory, clearanceOpts, checked: made, region: here }) : [];
        const way = found?.from === state && found.x === goal.x && found.y === goal.y ? found.way : yield* planner(more)({ kind: 'tile', x: goal.x, y: goal.y });
        yield;
        return way?.inputs ?? null;
    }

    /** The inputs out to `destination`, by the exit the walker takes: the one `entry` names, the only one, the preferred one, or the nearest (`mazeRoomUI._pickBestExit`). */
    function* wayOut(destination, entry) {
        const exits = exitsTo(world, destination), named = namedExit(world, entry);
        if (named === undefined || (named && isShutIn(world, named))) return null;
        if (named) return yield* wayTo(named, true, exits.length > 1 ? { cap: NAMED_EXIT_PRICE_STATES } : {});
        const known = exits.length > 1 ? preferredExit(exits) : exits[0];
        if (known || exits.length === 0) return known ? yield* wayTo(known, true) : null;
        const ways = [];
        if (byStates) {
            ways.push(...(yield* waysToExitsInSlices(world, state, exits, planOpts())).map(({ exit, way }) => ({ exit, way: way?.capped ? null : way })));
            yield;
        } else {
            const plan = planner();
            for (const exit of exits) {
                ways.push({ exit, way: yield* plan({ kind: 'tile', x: exit.x, y: exit.y }) });
                yield;
            }
        }
        const best = nearestExit(ways);
        if (!best) return null;
        return isHere(best.exit) ? yield* wayTo(best.exit, true) : best.way.inputs;
    }

    function* inputsOf(entry, next) {
        if (entry.type === 'locationCheck') {
            const goal = cellOfPlace(entry.locationName, world);
            return goal && (yield* wayTo(goal, false));
        }
        if (entry.type !== 'regionMove') return null;
        const to = entry.destinationRegion;
        if (to === left?.targetRegion) return []; // the step into this part was onto an exit there, which is taken
        if (!world.sharedWorld?.regions.includes(to)) return yield* wayOut(to, entry);
        if (here === to) return [];
        // into another part of the level: on the way to the check that follows there, or to its nearest cell
        const name = byStates ? checkBehindMove(next, to, made) : null;
        if (name) {
            const goal = cellOfPlace(name, world), way = goal && (yield* planner()({ kind: 'tile', x: goal.x, y: goal.y }));
            const towards = wayTowardsCheck(world, state, to, name, () => way, { inventory, clearanceOpts });
            yield;
            if (towards) return towards.inputs;
        }
        const way = yield* planner({ seenTiles: cellsOutside(world, to) })({ kind: 'closestUnexplored' });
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

    const parts = world.sharedWorld?.regions ?? [];
    /** The steps of one entry of the queue, the way through the parts of the level included; null when one of them can't be planned. */
    function* stepsOf(entry, after) {
        if (left && entry.type === 'regionMove' && entry.destinationRegion === left.targetRegion) return []; // taken already, by the step before or on arrival
        if (entry.type === 'regionMove' && !parts.includes(entry.destinationRegion)) { // refused before any step, as in the panel
            const named = namedExit(world, entry);
            if (named === undefined || (named && isShutIn(world, named))) return null;
        }
        let one; // the answer to the next `oneWalk`
        const trip = levelTrip(entry, after, {
            inLevel: (part) => parts.includes(part),
            partsTo: (from, to, openOnly) => partsOnTheWay(from, to, { parts, exitsOf, holds: (rule) => clearanceOpts.evaluateRule(rule) === true }, openOnly),
            oneWalk: () => one,
        });
        function* askOneWalk() {
            const exit = entry.type === 'regionMove', cell = exit ? namedExit(world, entry) : cellOfPlace(entry.locationName, world);
            if (!cell || isHere(cell)) return undefined;
            // not `led`, as the walk's own question is (`askWay`): that search answers more, and a room's general price would become an exact one
            let gaveUp = false;
            const way = yield* planner({ gaveUp: () => { gaveUp = true; }, ...(exit ? { cap: NAMED_EXIT_PRICE_STATES } : {}) })({ kind: 'tile', x: cell.x, y: cell.y });
            yield;
            if (!way && gaveUp) return undefined;
            // it would pay for a check nobody asked for (as `_hasOneWalkFor`)
            if (way && stepsOnAnother(world, state, way.inputs, cell, made, { inventory, clearanceOpts })) return undefined;
            found = { x: cell.x, y: cell.y, from: state, way };
            return !!way;
        }
        const steps = [];
        for (;;) {
            if (trip.asks(here)) one = yield* askOneWalk();
            const { action, next, leg } = trip.next(here);
            const inputs = yield* inputsOf(action, next), walked = inputs && walk(inputs);
            if (!walked) return null;
            steps.push(...walked);
            if (!leg || (entry.type === 'locationCheck' && made.has(entry.locationName))) return steps;
        }
    }

    for (const [i, entry] of entries.entries()) {
        out[i] = yield* stepsOf(entry, entries[i + 1]);
        if (!out[i]) return { rows: out, exit: null, end: null };
    }
    return { rows: out, exit: left, end: { ...state.player_pos } };
}
