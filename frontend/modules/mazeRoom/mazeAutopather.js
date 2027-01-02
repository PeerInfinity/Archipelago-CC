/**
 * Maze autopather — BFS pathfinding over maze worlds.
 *
 * Computes a tile-by-tile route from a starting position to one of a
 * few target kinds:
 *   - { kind: 'tile', x, y }                    — walk to a specific tile
 *   - { kind: 'exit', exitId }                  — walk to a specific exit
 *   - { kind: 'location', locationName }        — walk to a location tile
 *   - { kind: 'closestUnexplored' }             — walk to the closest
 *       walkable un-seen tile. Walking onto it expands the player's
 *       seen-set (the fog clears around the new position), priming
 *       the next chain leg. Requires `opts.seenTiles` (Set<"x,y">).
 *
 * Returns `{ steps: [{x, y}, ...], length: number }` where `steps`
 * includes both endpoints and `length` is `steps.length - 1` (the
 * number of one-tile moves to traverse the path). Returns `null` when
 * no path exists or when the target kind is unrecognized / under-
 * specified.
 *
 * Walkability:
 *   - Walls always block.
 *   - When `opts.inventory` is provided (and either `opts.obstacleLib`
 *     or `world.obstacleLib`), tiles holding obstacles the inventory
 *     can't clear are also blocked. Without inventory, obstacles pass
 *     through (geometry-only mode, suitable for procgen-time use).
 *   - When `opts.excludeOtherExits` is true, exit tiles other than the
 *     goal are treated as walls — preventing accidental teleports
 *     through unintended exits in hub-spoke layouts.
 *   - When `opts.hazards` is a non-empty array of hazard objects (per
 *     hazardRuntime), the BFS switches to time-expanded mode: state
 *     becomes (x, y, turn mod lcm-of-cycle-lengths), and each candidate
 *     move must pass validateMove against the hazards' state at the
 *     pre-move turn. With cycle lengths in {2,4,8} the LCM is 8, so
 *     the search space is at most X×Y×8. v1 doesn't consider wait as
 *     an action — the planner routes around hazards but won't wait
 *     them out (a hazard guarding a chokepoint may yield no path).
 *
 * Cost calculation is **not** done here. Callers translate `length`
 * and per-tile location lookups into mana cost using their own cost
 * model (e.g. mazeRoomUI's proposedLinearFinalCost-aware deduction).
 *
 * Used by:
 *   - mazeRoomVisualizer._planTilePath (delegates here, with inventory +
 *     excludeOtherExits set)
 *   - mazeRoomUI's "walk to ..." commands
 *   - the loops queue → autopather wiring (Phase 6)
 */

import {
    isFloor, getObstacle, getExitAt, getItem, posKey, unposKey, sharedWorldCrossing,
    INPUT_N, INPUT_S, INPUT_E, INPUT_W, INPUT_WAIT,
    TURN_PREFIX, USE_PREFIX, hasItemActions, mazeVisitedKey, step, worldInputs,
} from './mazeRoomEngine.js';
import { isObstacleCleared } from '../shared/procgen/library.js';
import { validateMove as validateMoveAgainstHazards } from '../shared/procgen/contentModules/hazardRuntime.js';
import { guidedSearch } from './mazeLedSearch.js';
import { moveEntry, waitEntry, turnEntry, useEntry } from './mazeKeys.js';

/**
 * @param {Object} world - maze world (width, height, tiles, exits, etc.)
 * @param {{x: number, y: number}} from - starting tile
 * @param {Object} target - { kind, ...kindSpecificFields }
 * @param {Object} [opts]
 * @param {Set<string>} [opts.seenTiles] - "x,y" keys of seen tiles (for
 *   the closestUnexplored target).
 * @param {Set<string>|Iterable} [opts.inventory] - item ids the player
 *   currently holds. When provided, obstacle tiles the inventory can't
 *   clear are blocked.
 * @param {Object} [opts.obstacleLib] - obstacle library for inventory-
 *   aware clearance checks. Defaults to `world.obstacleLib`.
 * @param {Object} [opts.clearanceOpts] - forwarded verbatim to
 *   `isObstacleCleared`, so a `clear_set_type: 'rule'` obstacle can be
 *   judged by the caller's own evaluator (the maze panel injects a
 *   stateManager-backed Rule Builder evaluator here, which understands
 *   CountItem / helpers / count_check — the procgen-local subset
 *   evaluator does not). WITHOUT this, a planner and the `step()` that
 *   executes its plan can disagree about whether a gate is open: the
 *   walk is planned through a door the engine then refuses, or routed
 *   around one that is actually open. Pass the SAME bag you pass to
 *   `step`.
 * @param {boolean} [opts.excludeOtherExits] - when true, exit tiles
 *   other than the goal are blocked (prevents accidental teleports
 *   through off-route exits).
 * @param {Array<object>} [opts.hazards] - hazard runtime objects (see
 *   hazardRuntime). When non-empty, the BFS plans around hazards
 *   using a time-expanded state (x, y, turn).
 * @param {boolean} [opts.allowWait] - when true (and hazards is
 *   non-empty), the BFS considers waiting as a 5th action, letting
 *   the planner wait a hazard out at a chokepoint. Wait entries
 *   show up in the output as duplicate-tile steps (same x,y twice
 *   in a row); stepsToInputs / stepsToActions translate them to
 *   INPUT_WAIT / {type:'wait'} respectively.
 * @returns {{steps: Array<{x,y}>, length: number} | null}
 */
export function findPath(world, from, target, opts = {}) {
    if (!world || !from || !target) return null;
    const isGoal = makeGoalPredicate(world, target, opts);
    if (!isGoal) return null;
    return _bfsToGoal(world, from, isGoal, opts);
}

/**
 * Convert a path of tile coordinates (from `findPath`) into the input
 * direction sequence the engine's `step()` consumes. Used by the
 * visualizer to drive its existing per-tick step loop after planning
 * via `findPath`.
 *
 * @param {Array<{x,y}>} steps
 * @returns {Array<string>} input direction codes (INPUT_N/S/E/W)
 */
export function stepsToInputs(steps) {
    if (!Array.isArray(steps) || steps.length < 2) return [];
    const out = [];
    for (let i = 1; i < steps.length; i++) {
        const dx = steps[i].x - steps[i - 1].x;
        const dy = steps[i].y - steps[i - 1].y;
        if (dx === 0 && dy === 0) out.push(INPUT_WAIT);
        else if (dx === 1 && dy === 0) out.push(INPUT_E);
        else if (dx === -1 && dy === 0) out.push(INPUT_W);
        else if (dx === 0 && dy === 1) out.push(INPUT_S);
        else if (dx === 0 && dy === -1) out.push(INPUT_N);
        // Non-cardinal moves are rejected silently — BFS only emits
        // 4-connected paths and waits, so this should never trigger.
    }
    return out;
}

/**
 * Convert a sequence of tile coordinates into queue entries
 * (move N/S/E/W). Used to translate visualizer-driven walks (loops
 * delegation) into the same verb format the maze action queue uses,
 * so saved best-queues have a single canonical shape regardless of
 * which path produced them.
 *
 * Returns an empty array on bad input or a single-tile path. Entries
 * carry no entryId / status — those are queue-level concerns; the
 * stored shape is just the verb list (Cavernous's strip-progress-on-
 * save convention). One entry per step: the run-length fold into
 * `loops` happens at RECORD time (mazeQueueExecutor.projectActions),
 * not here, because the live queue shows one icon per turn.
 *
 * @param {Array<{x:number,y:number}>} steps - 4-connected tile path
 * @returns {Array<object>} shared actionQueue entries, substrate 'maze'
 */
export function stepsToActions(steps) {
    if (!Array.isArray(steps) || steps.length < 2) return [];
    const out = [];
    for (let i = 1; i < steps.length; i++) {
        const dx = steps[i].x - steps[i - 1].x;
        const dy = steps[i].y - steps[i - 1].y;
        if (dx === 0 && dy === 0) {
            out.push(waitEntry());
            continue;
        }
        let dir = null;
        if (dx === 1 && dy === 0) dir = 'E';
        else if (dx === -1 && dy === 0) dir = 'W';
        else if (dx === 0 && dy === 1) dir = 'S';
        else if (dx === 0 && dy === -1) dir = 'N';
        if (dir) out.push(moveEntry(dir));
    }
    return out;
}

/**
 * ⛓⛓ ITEM ACTIONS — **PLAN STRIKES** (⚖ user, 2026-10-21: the autopather
 * inserts turn + use to break rocks on its way). The tile BFS above walks a
 * grid; a rock that a strike opens is not a tile fact but STATE (`facing`,
 * per-visit `broken`), so this plans over the ENGINE ITSELF: a BFS whose nodes
 * are `step`'s states (de-duplicated by `mazeVisitedKey`) and whose edges are
 * `worldInputs(world)` — moves, turns and the world's uses. The plan it
 * returns is therefore exactly a plan `step` accepts (blocks included), and
 * the shortest one in inputs.
 *
 * ⛔ Item-action worlds only (`null` elsewhere — callers keep `findPath`), and
 * no hazards: a time-expanded state space is the tile planner's, and an
 * item-action world with hazards is refused BY NAME rather than planned
 * blind. Other exits are dead ends when `excludeOtherExits` (as in `findPath`).
 *
 * @param {object} world
 * @param {object} state the state to plan FROM (its facing / broken / blocks count)
 * @param {object} target any `findPath` target kind but `closestUnexplored`
 * @param {object} [opts]
 * @param {*} [opts.inventory] the playback inventory (`step`'s override)
 * @param {object} [opts.clearanceOpts]
 * @param {boolean} [opts.excludeOtherExits]
 * @param {number} [opts.cap] state cap (default 200000) — over it, `null`
 * @param {() => void} [opts.gaveUp] told when it was: that `null` is no answer
 * @param {boolean} [opts.led] look towards the goal first (`guidedSearch`): the same walk, of fewer states
 * @returns {{inputs: string[], length: number, end: {x:number,y:number}}|null}
 */
export function planItemActions(world, state, target, opts = {}) { return atOnce(planItemActionsInSlices(world, state, target, opts)); }

function* planItemActionsInSlices(world, state, target, opts) {
    if (!hasItemActions(world) || !state) return null;
    if (Array.isArray(world.hazards) && world.hazards.length > 0) {
        throw new Error('planItemActions: this item-action world has hazards; '
            + 'the engine-state planner does not model hazard timing');
    }
    const isGoal = makeGoalPredicate(world, target, opts);
    if (!isGoal) return null;
    const { inventory, clearanceOpts, excludeOtherExits = false, cap = 200000, gaveUp, led = false } = opts;
    const at = state.player_pos;
    if (isGoal(at.x, at.y)) return { inputs: [], length: 0, end: { x: at.x, y: at.y } };
    const how = { inventory, clearanceOpts, excludeOtherExits, cap };
    if (led) {
        const { way, capped } = guidedSearch(world, state, how, isGoal);
        if (capped) gaveUp?.();
        return way;
    }
    const { parent, goal, capped } = yield* searchInSlices(world, state, how, isGoal);
    if (capped) gaveUp?.();
    return goal === null ? null : planTo(parent, goal);
}

/**
 * The shortest inputs from `state` whose last step `ends(before, after)`: a walk that is over by what a step does, not by the cell it
 * reaches. `searchStates` looks at new states only; the step that ends this walk can lead back to a known one (a strike that ends where
 * the player stands), so each is asked about before that. No walk goes on over an exit, nor over a cell that `allow` refuses.
 * `inputs`: tried in this order, which settles a tie. `else`, asked as `ends` is: when no step ends the walk, or the search gave up, the first one it says yes to does; one search for both.
 *
 * @returns {{inputs: string[], length: number, end: {x: number, y: number}}|{capped: true}|null} `capped`: gave up after `cap` states
 */
export function planToStep(world, state, ends, { inventory, clearanceOpts, cap = STEP_WALK_STATES, allow = null, else: other = null, inputs = worldInputs(world) } = {}) {
    if (!state) return null;
    let second = null;
    const walk = (key, input, { x, y }) => { const before = planTo(parent, key); return { inputs: [...before.inputs, input], length: before.length + 1, end: { x, y } }; };
    const startKey = mazeVisitedKey(state), parent = new Map([[startKey, null]]), queue = [[startKey, state]];
    for (let head = 0; head < queue.length; head++) {
        const [key, s] = queue[head];
        for (const input of inputs) {
            const next = step(world, s, input, inventory, clearanceOpts);
            if (next === null) continue;
            const p = next.player_pos;
            if (ends(s, next)) return walk(key, input, p);
            if (other && !second && other(s, next)) second = [key, input, p];
            const k = mazeVisitedKey(next);
            if (parent.has(k) || (allow && !allow(p))) continue;
            parent.set(k, { from: key, input });
            if ((p.x !== s.player_pos.x || p.y !== s.player_pos.y) && getExitAt(world, p.x, p.y) !== null) continue;
            queue.push([k, next]);
        }
        if (parent.size > cap) return second ? walk(...second) : { capped: true };
    }
    return second && walk(...second);
}

/** The inputs that lead to the state `key`, read back from the search's links. */
function planTo(parent, key) {
    const inputs = [];
    const [x, y] = key.split('|', 1)[0].split(',').map(Number);
    for (let link = parent.get(key); link !== null; link = parent.get(link.from)) inputs.push(link.input);
    inputs.reverse();
    return { inputs, length: inputs.length, end: { x, y } };
}

/**
 * BFS over the engine's own states from `state`: `parent` links every state found (in the order found) to the one before
 * it, `goal` is the key of the first one on an `isGoal` cell (the search stops there; no `isGoal`, the whole space), and
 * `capped` says that more than `cap` states were found and the search gave up.
 * With `goals`, a list, it goes on to the end of that length and puts the keys of all of them there, in the order found.
 */
function searchStates(world, state, opts, isGoal = null) { return atOnce(searchInSlices(world, state, opts, isGoal)); }

/** How many states a search looks at before a caller that lets the page run in between gets a turn: some 15 ms in Chrome. */
export const SLICE_STATES = 250;

/** The answer of a search made in slices, without a stop. */
function atOnce(search) {
    for (;;) { const { done, value } = search.next(); if (done) return value; }
}

/** `searchStates` as a generator that stops every `SLICE_STATES` states and yields `true` then. The states, their order and the answer are the same however it is run. */
function* searchInSlices(world, state, { inventory, clearanceOpts, excludeOtherExits, cap, inputs = worldInputs(world), goals = null }, isGoal) {
    const startKey = mazeVisitedKey(state);
    const parent = new Map([[startKey, null]]);
    const queue = [[startKey, state, 0]];
    let last = Infinity; // the length of the first goal
    let stop = SLICE_STATES;
    for (let head = 0; head < queue.length && queue[head][2] < last; head++) {
        const [key, s, length] = queue[head];
        for (const input of inputs) {
            const next = step(world, s, input, inventory, clearanceOpts);
            if (next === null) continue;
            const k = mazeVisitedKey(next);
            if (parent.has(k)) continue;
            parent.set(k, { from: key, input });
            const p = next.player_pos;
            if (isGoal?.(p.x, p.y)) {
                if (!goals) return { parent, goal: k, capped: false };
                goals.push(k);
                last = length + 1;
            }
            // A step onto a different exit tile ends the walk there (the crossing IS the arrival). A player who stands on
            // one from the start, as after every arrival, may turn, strike and wait there: that crosses nothing.
            const stepped = p.x !== s.player_pos.x || p.y !== s.player_pos.y;
            if (excludeOtherExits && stepped && getExitAt(world, p.x, p.y) !== null) continue;
            queue.push([k, next, length + 1]);
        }
        if (parent.size > cap) return { parent, goal: null, capped: true };
        if (parent.size >= stop) { stop = parent.size + SLICE_STATES; yield true; }
    }
    return { parent, goal: null, capped: false };
}

/**
 * How many states a plan in a room with PULLS, BLOCKS or BUTTONS looks at before it gives up. A state is a cell and the set of traps armed
 * there, and each trap in range can double the sets, so a hand-made room has no natural bound. 5000 is 17 times what the
 * largest Seedling level with pulls needs (level 77, 282 states) and takes about a fifth of a second; past it the walker
 * plans as if the pulls were not there (`findPath`), so it can end in the wrong place but never holds up the page.
 */
export const PULL_PLAN_STATES = 5000;

/**
 * How many states the question for one whole walk (`hasWayTo` and `wayTowards` of the walker) looks at before the answer is no, and the
 * Bot goes part by part. Only the question: a walk that is asked for keeps the limit of its planner. Seedling's Level 67, whose chest only a
 * whole walk reaches, takes 816 from its door; this is 1.8 times that. Level 40 takes up to 7481, about 0.4 s in which the page stands
 * still, for walks that are no shorter than part by part. Of 1000, 1500 and 2000 it is the lowest with which all 91 walks compared in
 * the committed playthrough maze stay as they are without a limit (measured 2026-12-26).
 */
export const WHOLE_WALK_STATES = 1500;

/**
 * How many states the Playback Bot's walk to an exit looks at before the exit counts as out of reach, and the Loops queue's choice among
 * several exits to one place (`_pickBestExit`; ⚖ the maintainer 2026-12-27, fa4d7fad). Only these: every other walk keeps the limit of
 * its planner. In Level 16 the plain search for the exit at (13,4) finds none in 200000, which held up the page for 15 to 18 s; 5000
 * take about 0.4 s in node (measured 2026-12-26). The Bot's walk looks for its exit by `guidedSearch` (⚖ the maintainer 2027-01-02,
 * a72425b9, `planToExit`): of 856 walks in Seedling's maze, from every exit, location and button of a room to every exit with everything
 * held, the plain search gave up within the limit on 70 that have a way, all in Levels 16 and 40; this one finds them all (measured 2027-01-01).
 */
export const EXIT_WALK_STATES = 5000;

/**
 * How many states the Playback Bot's Discovery looks at for the step that opens an obstacle whose own cell is out of reach (`planToStep`).
 * In whole games in the playthrough maze and in worlds with its staircases shuffled no find took more than 962; this is 2.6 times that.
 */
export const STEP_WALK_STATES = 2500;

/** … and for the way into the next part of a level that enters no third one (780 at most there); more, and it goes the way it would have gone. */
export const DIRECT_WALK_STATES = 2500;

/**
 * How many states the price of a walk to a named exit looks at, where several exits lead to its region (`mazeWalkForecast.js`). The walk
 * itself has no such limit. In the middle of a game, from the cells where a player comes in, it covers 868 of the 874 ways found in
 * Seedling's Levels 16 and 40; the longest takes 6309 (measured 2026-12-30). Past it Loops shows the room's general price.
 */
export const NAMED_EXIT_PRICE_STATES = 4500;

/** Is a walk in this world planned over the engine's states (strikes, reels, pushes, pressed buttons), and not over its cells? Never with hazards. */
export function plansByStates(world) {
    return !!world && !(world.hazards?.length > 0) && (hasItemActions(world) || world.pulls?.length > 0 || world.blocks?.size > 0
        || world.buttons?.size > 0);
}

/**
 * The planner of a world `plansByStates` names: `(target) => {inputs, length, end} | null`, from `state`. `capped: true` beside
 * them: the search gave up, and the plan is `findPath`'s guess, which can end somewhere else.
 *  - An item-action world: `planItemActions`, one search a target.
 *  - ⛓ PULLS: a cell BFS cannot see that a step into a trap's disc lands on the trap, nor that a WAIT beside an armed one
 *    does, so its plan runs into a wall after the first reel and finds no way over lava that only a reel crosses. The plan
 *    is made of the engine's own steps instead. The room is searched once, on the first target, and every later target
 *    is read off that search, so a list of targets costs one.
 *  - ⛓ BLOCKS (⚖ the maintainer 2026-12-24): the same search. A cell BFS takes a block for floor, so its plan could push one
 *    onto the exit it walks to and stop there (Seedling's Level 8). The plan is the shortest in steps, not in pushes, so a
 *    walk can leave a block where a later one needs the cell.
 *  - ⛓ BUTTONS (⚖ the maintainer 2026-12-26): the same search. A cell BFS judges every lock by the carried items alone, so a
 *    lock that a pressed button holds open, or that a latching one opened (this visit, or by its carried event), stayed
 *    shut for it, and it found no way through (Seedling's Levels 20 and 71). Asked of every room with a button, not only of
 *    one whose button opens a lock: a lock can name a button in several ways, and a form missed here is that fault again.
 *
 * @param {object} world
 * @param {object} state the state to plan FROM (its armed traps count)
 * @param {object} [opts] `findPath`'s: `inventory`, `clearanceOpts`, `excludeOtherExits`, `seenTiles`; and `cap`, `gaveUp`: told when a search
 *   that found nothing had looked at `cap` states. `led`: every target is a search of its own that looks towards it first (`guidedSearch`):
 *   the same walk and the same no, of fewer states; so with the same `cap` it can find a way where the other gives up. For one target.
 */
export function stateWalkPlanner(world, state, opts = {}) {
    const plan = stateWalkPlannerInSlices(world, state, opts);
    return (target) => atOnce(plan(target));
}

/** The same planner for a caller that lets the page run in between: `(target) =>` a generator that stops within its search and returns the plan. */
export function stateWalkPlannerInSlices(world, state, opts = {}) {
    if (hasItemActions(world)) return (target) => planItemActionsInSlices(world, state, target, opts);
    let found = null;
    return function* plan(target) {
        const isGoal = state ? makeGoalPredicate(world, target, opts) : null;
        if (!isGoal) return null;
        const how = { ...opts, cap: opts.cap ?? PULL_PLAN_STATES, inputs: moveFirstInputs(world) };
        let capped;
        if (opts.led) {
            const led = guidedSearch(world, state, how, isGoal);
            if (led.way) return led.way;
            ({ capped } = led);
        } else {
            found ??= yield* searchInSlices(world, state, how, null);
            for (const key of found.parent.keys()) {
                const [x, y] = key.split('|', 1)[0].split(',').map(Number);
                if (isGoal(x, y)) return planTo(found.parent, key);
            }
            ({ capped } = found);
        }
        if (!capped) return null;
        opts.gaveUp?.();
        const path = findPath(world, state.player_pos, target, opts);
        return path ? { inputs: stepsToInputs(path.steps), length: path.length, end: path.steps.at(-1), capped: true } : null;
    };
}

/**
 * The ways to several `exits` from `state`, `[{exit, way}]` in their order, for `mazeWalkGoals.nearestExit`; `way` as `stateWalkPlanner`
 * gives it, or null. An item-action world is searched once for all of them, up to the length of the nearest: a farther exit has null.
 */
export function waysToExits(world, state, exits, opts = {}) { return atOnce(waysToExitsInSlices(world, state, exits, opts)); }

/** The same as a generator that stops within its search. */
export function* waysToExitsInSlices(world, state, exits, opts = {}) {
    if (!hasItemActions(world)) {
        const plan = stateWalkPlannerInSlices(world, state, opts), ways = [];
        for (const exit of exits) ways.push({ exit, way: yield* plan({ kind: 'tile', x: exit.x, y: exit.y }) });
        return ways;
    }
    const cells = new Set(exits.map((e) => posKey(e.x, e.y))), goals = [];
    const { x, y } = state.player_pos, ways = new Map();
    if (cells.has(posKey(x, y))) ways.set(posKey(x, y), { inputs: [], length: 0, end: { x, y } });
    const { parent } = ways.size > 0 ? {} : yield* searchInSlices(world, state, { ...opts, cap: opts.cap ?? EXIT_WALK_STATES, goals }, (cx, cy) => cells.has(posKey(cx, cy)));
    for (const way of goals.map((key) => planTo(parent, key))) {
        const cell = posKey(way.end.x, way.end.y);
        if (!ways.has(cell)) ways.set(cell, way);
    }
    return exits.map((exit) => ({ exit, way: ways.get(posKey(exit.x, exit.y)) ?? null }));
}

/**
 * The walk to the cell `named`, an exit; and where there is none, the shortest to one of the cells `others`, which will do as well. In a
 * world `plansByStates` names the first is looked for by `guidedSearch` (⚖ the maintainer 2027-01-02, a72425b9), the others by one plain
 * search for all of them, each over `opts.cap` states at most; `capped` as in `stateWalkPlanner`, of the search for `named`.
 *
 * @param {object} world
 * @param {object} state the state to plan FROM
 * @param {{x: number, y: number}} named
 * @param {Array<{x: number, y: number}>} others  never the cell the player stands on: that exit would first have to be left
 * @param {object} [opts] `findPath`'s; and `cap`
 * @returns {{x: number, y: number, inputs: string[], capped?: boolean}|null}
 */
export function planToExit(world, state, named, others, opts = {}) {
    const from = state.player_pos;
    const near = new Set(others.map((c) => posKey(c.x, c.y)));
    const at = ({ inputs, end }) => ({ x: end.x, y: end.y, inputs });
    const byCells = (isGoal) => {
        const path = _bfsToGoal(world, from, isGoal, opts);
        return path && at({ inputs: stepsToInputs(path.steps), end: path.steps.at(-1) });
    };
    const isNamed = (x, y) => x === named.x && y === named.y;
    const isNear = (x, y) => near.has(posKey(x, y));
    if (!plansByStates(world)) return byCells(isNamed) ?? (near.size > 0 ? byCells(isNear) : null);
    const how = { ...opts, cap: opts.cap ?? EXIT_WALK_STATES, inputs: plannerInputs(world) };
    const search = (isGoal) => {
        const { parent, goal, capped } = searchStates(world, state, how, isGoal);
        return { way: goal === null ? null : planTo(parent, goal), capped };
    };
    // On the exit itself `guidedSearch` has nothing to look for; a walk off it and back is what is asked for there.
    const { way, capped } = isNamed(from.x, from.y) ? search(isNamed) : guidedSearch(world, state, how, isNamed);
    const found = way ?? (near.size > 0 ? search(isNear).way : null);
    if (found) return at(found);
    const guess = capped && !hasItemActions(world) ? byCells(isNamed) : null;
    return guess && { ...guess, capped: true };
}

/** The inputs of a world, `findPath`'s moves first and in its order: where nothing but floor is in the way, the walk is the one it plans. */
const moveFirstInputs = (world) => [...new Set([...DELTAS.map((d) => d.dir), ...worldInputs(world)])];

/** The order in which `stateWalkPlanner` tries a world's inputs: of two walks as long as each other a search with the same order finds the same one. */
export const plannerInputs = (world) => (hasItemActions(world) ? worldInputs(world) : moveFirstInputs(world));

/** `planOffAndOn`'s answer where the player stands on an exit and no neighbour will do: as `findPath`, no plan. */
export const NO_STEP_OFF = null;

/** The ways off a tile and back, in the order that settles a tie: the first of equals is taken. */
const OFF_AND_ON = Object.freeze([[INPUT_N, INPUT_S], [INPUT_S, INPUT_N], [INPUT_E, INPUT_W], [INPUT_W, INPUT_E]]);

/**
 * ⛓ The walk out through the exit the player STANDS ON (⚖ the maintainer 2026-12-22): one step off it and one back on, as a
 * player does by hand. An exit is taken by stepping onto it.
 *
 * It goes to a neighbour the player can enter and come straight back from, and that is no exit to another room. An exit to
 * the SAME room will do: the first step takes it. Of those it takes one where no moving hazard hits the player, before
 * anything else; then the one that touches the fewest of: a check not made yet, a mana tile, a consumable tile, the line
 * into another region of a shared level; then the shorter plan; then the first in `OFF_AND_ON`. Where a hazard would hit
 * the player, it waits one turn first if that helps.
 *
 * It reads the world and the state as they are now and changes neither, so no walk has to be under way.
 *
 * @param {object} world
 * @param {object} state the engine state; the player stands on the exit
 * @param {object} [opts] `inventory` and `clearanceOpts` as `step` takes them; `checked`: names of the checks made (a Set);
 *   `region`: the region the player is in (only a shared level needs it)
 * @returns {Array<string>|null} engine inputs, or `NO_STEP_OFF`; on no exit there is nothing to step off, the same answer
 */
export function planOffAndOn(world, state, { inventory, clearanceOpts, checked = null, region = null } = {}) {
    const here = state?.player_pos;
    const exit = here ? getExitAt(world, here.x, here.y) : null;
    if (!exit) return NO_STEP_OFF;
    const hazards = world.hazards?.length > 0 ? world.hazards : null;
    const go = (from, input) => step(world, from, input, inventory, clearanceOpts);
    const isHere = (p) => p.x === here.x && p.y === here.y;
    // from `start`, with the hazards `t` turns on: `{at, hit}`, or null where the two steps can't be made
    const tryFrom = (start, t, off, on) => {
        const away = go(start, off);
        if (!away || isHere(away.player_pos)) return null;
        const at = away.player_pos;
        const other = getExitAt(world, at.x, at.y);
        if (other?.targetRegion && other.targetRegion !== exit.targetRegion) return null;
        const back = go(away, on);
        if (!back || !isHere(back.player_pos)) return null;
        const hit = !!hazards && !(validateMoveAgainstHazards(_hazardsAtTurn(hazards, t), here, at)
            && validateMoveAgainstHazards(_hazardsAtTurn(hazards, t + 1), at, here));
        return { at, hit };
    };
    let best = null;
    for (const [off, on] of OFF_AND_ON) {
        let way = tryFrom(state, 0, off, on);
        if (!way) continue;
        let inputs = [off, on];
        if (way.hit && validateMoveAgainstHazards(hazards, here, here)) {
            const waited = go(state, INPUT_WAIT);
            const later = waited && isHere(waited.player_pos) ? tryFrom(waited, 1, off, on) : null;
            if (later && !later.hit) {
                way = later;
                inputs = [INPUT_WAIT, off, on];
            }
        }
        const { x, y } = way.at;
        const key = posKey(x, y);
        const check = world.itemLocationNames?.get(key);
        const touches = [
            check ? !checked?.has(check) : !!getItem(world, x, y),
            !!world.manaTiles?.has(key),
            !!world.consumableTiles?.has(key),
            !!sharedWorldCrossing(world, region, x, y),
        ].filter(Boolean).length;
        const rank = [Number(way.hit), touches, inputs.length];
        const differs = best ? rank.findIndex((n, i) => n !== best.rank[i]) : 0;
        if (!best || (differs >= 0 && rank[differs] < best.rank[differs])) best = { rank, inputs };
    }
    return best?.inputs ?? NO_STEP_OFF;
}

/**
 * Engine inputs → queue entries: the inverse of the executor's mapping, so a
 * strike plan lands in the queue as the same verbs a player would press.
 */
export function inputsToEntries(inputs) {
    const out = [];
    for (const input of inputs ?? []) {
        if (input === INPUT_WAIT) out.push(waitEntry());
        else if (typeof input === 'string' && input.startsWith(TURN_PREFIX)) {
            out.push(turnEntry(input.slice(TURN_PREFIX.length)));
        } else if (typeof input === 'string' && input.startsWith(USE_PREFIX)) {
            out.push(useEntry(input.slice(USE_PREFIX.length)));
        } else out.push(moveEntry(input));
    }
    return out;
}

function makeGoalPredicate(world, target, opts) {
    switch (target.kind) {
        case 'tile':
            if (typeof target.x !== 'number' || typeof target.y !== 'number') return null;
            return (x, y) => x === target.x && y === target.y;

        case 'exit': {
            const exit = world.exits?.get?.(target.exitId);
            if (!exit) return null;
            return (x, y) => x === exit.x && y === exit.y;
        }

        case 'location': {
            if (!world.itemLocationNames) return null;
            // Reverse lookup. itemLocationNames is Map<"x,y", name>;
            // we want the position whose name matches target.locationName.
            let pos = null;
            for (const [key, name] of world.itemLocationNames) {
                if (name === target.locationName) {
                    pos = unposKey(key);
                    break;
                }
            }
            if (!pos) return null;
            return (x, y) => x === pos.x && y === pos.y;
        }

        case 'closestUnexplored': {
            const seenTiles = opts.seenTiles;
            if (!seenTiles || typeof seenTiles.has !== 'function') return null;
            // Goal = any walkable un-seen tile. The BFS in _bfsToGoal
            // walks through walkable tiles; the first un-seen one it
            // reaches is the closest reveal. Walking onto the goal
            // expands the player's seen-set by 5 tiles (the new
            // position + 4-coord-adjacent), priming the next chain
            // leg.
            //
            // Earlier this predicate looked for "frontier tiles" (seen
            // tiles with at least one un-seen walkable neighbor). That
            // led to a length-0 path when the player's own tile was a
            // frontier — walkToTile's same-tile branch then no-oped
            // and the queue parked forever. Targeting the un-seen tile
            // directly avoids that and gives a one-step reveal in the
            // common case.
            return (x, y) => isFloor(world, x, y) && !seenTiles.has(`${x},${y}`);
        }

        default:
            return null;
    }
}

/** The four moves, in the order the tile search tries them. */
const DELTAS = [
    { dx: 1, dy: 0, dir: INPUT_E }, { dx: -1, dy: 0, dir: INPUT_W },
    { dx: 0, dy: 1, dir: INPUT_S }, { dx: 0, dy: -1, dir: INPUT_N },
];

function _bfsToGoal(world, from, isGoal, opts = {}) {
    const w = world.width;
    const h = world.height;
    if (!isFloor(world, from.x, from.y)) return null;
    if (isGoal(from.x, from.y)) {
        return { steps: [{ x: from.x, y: from.y }], length: 0 };
    }

    const inventory = opts.inventory ?? null;
    const obstacleLib = inventory
        ? (opts.obstacleLib ?? world.obstacleLib ?? null)
        : null;
    const clearanceOpts = opts.clearanceOpts ?? undefined;
    const excludeOtherExits = opts.excludeOtherExits === true;

    // Time-expanded mode: when hazards are provided, the BFS tracks
    // turn count alongside position. State = (x, y, t mod LCM); each
    // candidate move advances turn by 1 and is validated against the
    // hazards' state at the pre-move turn (Rule 1 + 2 from
    // hazardRuntime). When `hazards` is null/empty, the BFS reverts
    // to the plain (x, y) state for performance.
    const hazards = Array.isArray(opts.hazards) && opts.hazards.length > 0
        ? opts.hazards
        : null;
    const cycleLcm = hazards
        ? hazards.reduce((m, hz) => _lcm(m, Math.max(1, hz.cycleLength || 1)), 1)
        : 1;
    // Wait support: when allowWait is on AND we're in time-expanded
    // mode, the BFS considers staying in place as a 5th action.
    // Useful for letting a hazard's cycle clear a chokepoint instead
    // of failing the search. Only meaningful with hazards (without
    // them, waiting is always a strict regression on path length).
    const allowWait = !!opts.allowWait && !!hazards;

    // Walkable predicate applied to each candidate neighbor. The
    // `from` tile is implicitly walkable (the player is there); we
    // skip the runtime checks for it. `isAlsoGoal` tells the predicate
    // whether this candidate is the destination — the exclude-other-
    // exits rule allows the goal tile to be an exit (we're trying to
    // walk TO it, not THROUGH it).
    function isWalkable(x, y, isAlsoGoal, dir) {
        if (!isFloor(world, x, y)) return false;
        if (excludeOtherExits && !isAlsoGoal && getExitAt(world, x, y)) return false;
        // ⛓ CONTENT SETS PASS-3 — the ENTRY GATE on entering (x, y) moving `dir`, as `step` reads it (`shutEntryAt`):
        //   `null` refuses the move outright; a gate id is a clearance, judged like an obstacle (against the
        //   inventory when one is given, else transparent).
        const entry = world.entryGates?.has(`${x},${y},${dir}`) ? world.entryGates.get(`${x},${y},${dir}`) : undefined;
        if (entry === null) return false;
        if (inventory && obstacleLib) {
            if (entry && !isObstacleCleared(entry, inventory, obstacleLib, clearanceOpts)) return false;
            const obstacleId = getObstacle(world, x, y);
            if (obstacleId && !isObstacleCleared(obstacleId, inventory, obstacleLib, clearanceOpts)) {
                return false;
            }
        }
        return true;
    }

    // State key: "x,y" without hazards (existing fast path), "x,y,t"
    // with hazards (time-expanded). The reconstruction walks both
    // shapes correctly via _parseStateKeyXY.
    const stateKey = hazards
        ? (x, y, t) => `${x},${y},${t}`
        : (x, y) => `${x},${y}`;
    const visited = new Set();
    const parent = new Map();
    const startKey = stateKey(from.x, from.y, 0);
    visited.add(startKey);

    let frontier = [{ x: from.x, y: from.y, t: 0 }];
    while (frontier.length > 0) {
        const next = [];
        for (const node of frontier) {
            // Hazards' state at this node's turn — computed once per
            // node, reused across the 4 neighbor checks + the wait.
            const hazardsAtT = hazards ? _hazardsAtTurn(hazards, node.t) : null;
            for (const d of DELTAS) {
                const nx = node.x + d.dx;
                const ny = node.y + d.dy;
                if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
                const nt = hazards ? (node.t + 1) % cycleLcm : 0;
                const nKey = stateKey(nx, ny, nt);
                if (visited.has(nKey)) continue;
                const isAlsoGoal = isGoal(nx, ny);
                if (!isWalkable(nx, ny, isAlsoGoal, d.dir)) continue;
                // Hazard validation at turn t: Rule 1 (can't move
                // into hazard.next), Rule 2 (head-on collision into
                // hazard.cur from hazard.next). Always passes when
                // hazards is null.
                if (hazardsAtT && !validateMoveAgainstHazards(
                    hazardsAtT,
                    { x: node.x, y: node.y },
                    { x: nx, y: ny },
                )) continue;
                visited.add(nKey);
                parent.set(nKey, stateKey(node.x, node.y, node.t));
                if (isAlsoGoal) {
                    return _reconstructPath(parent, startKey, nKey);
                }
                next.push({ x: nx, y: ny, t: nt });
            }
            // Wait neighbor: same (x,y), advance turn. Valid only when
            // no hazard.next equals the current position at turn t
            // (Rule 1 applied to wait). Without this branch the
            // planner would give up at hazard chokepoints — with it,
            // the player can wait out a sweeping hazard before
            // continuing.
            if (allowWait) {
                const nt = (node.t + 1) % cycleLcm;
                const nKey = stateKey(node.x, node.y, nt);
                if (!visited.has(nKey)
                    && validateMoveAgainstHazards(
                        hazardsAtT,
                        { x: node.x, y: node.y },
                        { x: node.x, y: node.y },
                    )) {
                    visited.add(nKey);
                    parent.set(nKey, stateKey(node.x, node.y, node.t));
                    // Wait can be the final step on the path only if
                    // the start tile happens to be a goal — handled
                    // by the trivial-path early-return above. So we
                    // don't check isGoal here; just enqueue.
                    next.push({ x: node.x, y: node.y, t: nt });
                }
            }
        }
        frontier = next;
    }
    return null;
}

/**
 * Snapshot hazards at turn `t`: each hazard's phase becomes
 * (h.phase + t) mod h.cycleLength. New objects so the original
 * hazards aren't mutated (the substrate owns the runtime phase
 * separately).
 */
function _hazardsAtTurn(hazards, t) {
    if (t === 0) return hazards;
    return hazards.map((h) => ({
        ...h,
        phase: ((h.phase ?? 0) + t) % h.cycleLength,
    }));
}

function _gcd(a, b) {
    let x = Math.abs(a | 0);
    let y = Math.abs(b | 0);
    while (y) { const t = y; y = x % y; x = t; }
    return x || 1;
}

function _lcm(a, b) {
    if (!a || !b) return Math.max(a, b);
    return (a / _gcd(a, b)) * b;
}

/**
 * ⛓ DEDUP M13 — the engine's OWN key reader. A state key is `"x,y"` on the
 * fast path and `"x,y,t"` when the search is time-expanded, and `unposKey`
 * takes the first two fields either way — which is the one thing this
 * reconstruction needed of it.
 */
const _parseStateKeyXY = (key) => unposKey(key);

function _reconstructPath(parent, fromKey, toKey) {
    const steps = [_parseStateKeyXY(toKey)];
    let cur = toKey;
    while (cur !== fromKey) {
        const p = parent.get(cur);
        if (!p) break; // shouldn't happen; guard against malformed parent map
        steps.unshift(_parseStateKeyXY(p));
        cur = p;
    }
    return { steps, length: steps.length - 1 };
}

/**
 * Compose the conventional best-path lookup key for gameState's
 * bestPaths map. Keeps the key shape consistent across substrates and
 * Phase 6's loops-queue wiring.
 *
 * Shape: `<regionName>|<fromExitId or 'entrance'>|<toPart>`
 *   toPart = `exit:<exitId>` for exit targets
 *          | `loc:<locationName>` for location targets
 *
 * Other target kinds (tile, closestUnexplored) aren't worth persisting
 * — they're geometry-relative or session-relative and don't generalize.
 *
 * @param {string} regionName
 * @param {string|null} fromExitId - exit_id the player arrived through;
 *   null/undefined → 'entrance' (initial spawn)
 * @param {{kind: 'exit', exitId: string} | {kind: 'location', locationName: string}} toRef
 * @returns {string|null} key, or null when toRef is unrecognised
 */
export function bestPathKey(regionName, fromExitId, toRef) {
    if (!regionName || !toRef?.kind) return null;
    const fromPart = fromExitId ? String(fromExitId) : 'entrance';
    let toPart = null;
    if (toRef.kind === 'exit' && toRef.exitId) {
        toPart = `exit:${toRef.exitId}`;
    } else if (toRef.kind === 'location' && toRef.locationName) {
        toPart = `loc:${toRef.locationName}`;
    }
    if (!toPart) return null;
    return `${regionName}|${fromPart}|${toPart}`;
}

// Exported for tests
export const _internal = { _bfsToGoal, _reconstructPath };
