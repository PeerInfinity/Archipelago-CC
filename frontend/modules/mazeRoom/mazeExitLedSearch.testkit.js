/** For the rows about the Bot's walk to an exit (`planToExit`, which looks for it by `guidedSearch`) against the plain search: every walk of a level, and what is wrong with one. */
import { EXIT_WALK_STATES, planToExit, stateWalkPlanner, waysToExits } from './mazeAutopather.js';
import { HOLDS } from './mazeLedSearch.testkit.js';
import { createState, sharedWorldOwnerAt, step } from './mazeRoomEngine.js';
import { visit, worldOf } from './mazeWalkForecast.testkit.js';
import { PARTS } from './playthroughMaze.testkit.js';

/** From every exit, location and button of a level to every exit; `others`: the exits of the same part to the same place. */
export function* exitWalks(level, hold) {
    const part = PARTS.find((r) => r.split('__')[0] === level), world = worldOf(part), exits = [...world.exits.values()];
    const { inventory, evaluateRule } = visit(null, part, [], { held: HOLDS[hold] });
    const opts = { inventory, clearanceOpts: { evaluateRule }, obstacleLib: world.obstacleLib, excludeOtherExits: true };
    const ownerOf = (e) => sharedWorldOwnerAt(world, e.x, e.y);
    const starts = new Set([...exits.map((e) => `${e.x},${e.y}`), ...(world.itemLocationNames?.keys() ?? []), ...(world.buttons?.keys() ?? [])]);
    for (const start of starts) {
        const [x, y] = start.split(',').map(Number), state = { ...createState(world), player_pos: { x, y } };
        for (const named of exits) {
            if (named.x === x && named.y === y) continue;
            const others = exits.filter((e) => e !== named && e.targetRegion === named.targetRegion && ownerOf(e) === ownerOf(named) && (e.x !== x || e.y !== y));
            yield { name: `${level}, ${hold}, from ${start} to ${named.exitName}`, world, state, named, others, opts };
        }
    }
}

/** Does the walk lead to its end, step by step? */
export function leads(world, state, { x, y, inputs }, { inventory, clearanceOpts }) {
    let at = state;
    for (const input of inputs) { at = at && step(world, at, input, inventory, clearanceOpts); }
    return at?.player_pos.x === x && at.player_pos.y === y;
}

/** What is wrong with the walk to `named`, or null: where the plain search finds one it is that one; a new one has to lead there; with none, the nearest of `others`. */
export function wrongExitWalk({ name, world, state, named, others, opts }, cap = EXIT_WALK_STATES) {
    const how = { ...opts, cap }, plain = stateWalkPlanner(world, state, how)({ kind: 'tile', x: named.x, y: named.y });
    const alone = planToExit(world, state, named, [], how), say = (w) => JSON.stringify(w && (w.inputs ?? w));
    if (plain && !plain.capped && say(plain) !== say(alone)) return `${name}: ${say(plain)}, now ${say(alone)}`;
    if (alone && !alone.capped && !leads(world, state, alone, opts)) return `${name}: does not lead there`;
    if (others.length === 0) return null;
    const both = planToExit(world, state, named, others, how);
    if (alone && !alone.capped) return say(both) === say(alone) ? null : `${name}: others change the walk`;
    const ways = waysToExits(world, state, others, how).filter(({ way }) => way && !way.capped), nearest = Math.min(...ways.map(({ way }) => way.length));
    if (ways.length === 0) return both && !both.capped ? `${name}: a way where there is none` : null;
    return both && !both.capped && both.inputs.length === nearest && others.some((e) => e.x === both.x && e.y === both.y) && leads(world, state, both, opts) ? null : `${name}: not the nearest other exit`;
}
