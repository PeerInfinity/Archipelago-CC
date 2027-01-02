/**
 * The search for a walk that looks towards its goal first: the same walk as `mazeAutopather.js`'s `searchStates`, of far fewer states
 * where the way is long (Seedling's Level 16, from Level 17 to Level 18: 29207 instead of 102790). Asked for with `led`
 * (`stateWalkPlanner`), for the walks (⚖ the maintainer 2026-12-30, 2959e759: "for the walks only") and for one question of the Bot's:
 * whether there is a way to the exit it walks to (`planToExit`; ⚖ the maintainer 2027-01-02, a72425b9). With a limit it finds ways that
 * `searchStates` gives up on, so a price or another choice made by it could be another one. `mazeLedSearch*.test.js` and
 * `mazeExitLedSearch*.test.js` compare the two.
 */
import { getExitAt, isFloor, mazeVisitedKey, step, worldInputs } from './mazeRoomEngine.js';

const BESIDE = [[0, -1], [0, 1], [1, 0], [-1, 0]];

/**
 * How far every cell is from the nearest goal, in steps over the bare floor: every obstacle taken as open, no blocks. Never more than the
 * steps it really takes, because only a pull moves the player farther than one cell: that is one step onto the trap, from its disc (a wait)
 * or from beside it (the step into it). `Infinity`: no way at all, whatever is held.
 *
 * @param {object} world
 * @param {(x: number, y: number) => boolean} isGoal
 * @param {{x: number, y: number}} from  where the walk begins: an exit there may be stood on
 * @param {boolean} [excludeOtherExits]
 * @returns {(cell: {x: number, y: number}) => number}
 */
export function floorDistance(world, isGoal, from, excludeOtherExits = false) {
    const { width, height } = world;
    const far = new Float64Array(width * height).fill(Infinity), queue = [];
    const canStand = (x, y) => isFloor(world, x, y)
        && (!excludeOtherExits || (x === from.x && y === from.y) || isGoal(x, y) || getExitAt(world, x, y) === null);
    const reeledTo = new Map(); // trap -> the cells from which one step ends on it
    for (const pull of world.pulls ?? []) {
        const cells = new Set();
        for (const key of pull.disc) {
            const [x, y] = key.split(',').map(Number);
            cells.add(y * width + x);
            for (const [dx, dy] of BESIDE) if (isFloor(world, x + dx, y + dy)) cells.add((y + dy) * width + x + dx);
        }
        const trap = pull.y * width + pull.x;
        reeledTo.set(trap, [...(reeledTo.get(trap) ?? []), ...cells]);
    }
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const cell = y * width + x;
            if (isGoal(x, y) && (isFloor(world, x, y) || reeledTo.has(cell))) { far[cell] = 0; queue.push(cell); }
        }
    }
    for (let head = 0; head < queue.length; head++) {
        const cell = queue[head], x = cell % width, y = (cell - x) / width, steps = far[cell] + 1;
        const reach = (other) => { if (far[other] > steps) { far[other] = steps; queue.push(other); } };
        for (const [dx, dy] of BESIDE) if (canStand(x + dx, y + dy)) reach((y + dy) * width + x + dx);
        for (const other of reeledTo.get(cell) ?? []) if (canStand(other % width, Math.floor(other / width))) reach(other);
    }
    return (p) => far[p.y * width + p.x];
}

/**
 * The walk `searchStates` finds, found another way. First its length: the states are looked at in the order of steps so far + distance to
 * the goal. Then the walk: of all that long, the first in the order of `inputs`, read from the links between the states just found.
 *
 * @param {object} world
 * @param {object} state
 * @param {object} opts  as `searchStates`; `cap`, the limit, counts the states found
 * @param {(x: number, y: number) => boolean} isGoal
 * @returns {{way: {inputs: string[], length: number, end: {x: number, y: number}}|null, capped: boolean}} `capped`: gave up, so that null is no answer
 */
export function guidedSearch(world, state, { inventory, clearanceOpts, excludeOtherExits, cap, inputs = worldInputs(world) }, isGoal) {
    const distance = floorDistance(world, isGoal, state.player_pos, excludeOtherExits);
    // `links`: the steps from here, null until they are made. `over`: the walk ends here, on an exit that is no goal.
    const start = { state, steps: 0, left: distance(state.player_pos), links: null, over: false, before: null, by: null, seen: true };
    const nodes = new Map([[mazeVisitedKey(state), start]]);
    const byLength = []; // by steps so far + distance: the nodes to look at
    const put = (node) => { (byLength[node.steps + node.left] ??= []).push(node); };
    if (start.left === Infinity) return { way: null, capped: false };
    if (start.left === 0) return { way: wayTo(start), capped: false };
    put(start);
    let length = Infinity; // of the shortest walk
    for (let total = start.left; total < byLength.length && length === Infinity; total++) {
        const nodesNow = byLength[total];
        // to the end of this length: every walk that long has to be among the links
        while (nodesNow?.length > 0) {
            const node = nodesNow.pop();
            if (node.links || node.steps + node.left !== total) continue; // looked at, or found again by a shorter way
            node.links = [];
            if (node.left === 0) { length = total; continue; }
            if (node.over) continue;
            const from = node.state.player_pos;
            for (const input of inputs) {
                const next = step(world, node.state, input, inventory, clearanceOpts);
                if (next === null) continue;
                const p = next.player_pos, left = distance(p);
                if (left === Infinity) continue;
                const key = mazeVisitedKey(next), steps = node.steps + 1;
                // as in `searchStates`: a step onto another exit ends the walk; a player who begins on one may turn and strike there
                const over = !!excludeOtherExits && (p.x !== from.x || p.y !== from.y) && left > 0 && getExitAt(world, p.x, p.y) !== null;
                let found = nodes.get(key);
                if (!found) {
                    found = { state: next, steps, left, links: null, over, before: null, by: null, seen: false };
                    nodes.set(key, found);
                    put(found);
                } else if (steps < found.steps) {
                    Object.assign(found, { steps, over, links: null });
                    put(found);
                }
                node.links.push([input, found]);
            }
            if (nodes.size > cap) return { way: null, capped: true };
        }
    }
    if (length === Infinity) return { way: null, capped: false };
    const queue = [start];
    for (let head = 0; head < queue.length; head++) {
        const node = queue[head];
        for (const [input, next] of node.links ?? []) {
            if (next.seen || next.steps !== node.steps + 1 || next.steps + next.left > length) continue;
            Object.assign(next, { seen: true, before: node, by: input });
            if (next.left === 0) return { way: wayTo(next), capped: false };
            queue.push(next);
        }
    }
    throw new Error('guidedSearch: a walk was found, but not among its links');
}

/** The inputs that lead to `node`, read back. */
function wayTo(node) {
    const inputs = [], { x, y } = node.state.player_pos;
    for (let at = node; at.before; at = at.before) inputs.push(at.by);
    inputs.reverse();
    return { inputs, length: inputs.length, end: { x, y } };
}
