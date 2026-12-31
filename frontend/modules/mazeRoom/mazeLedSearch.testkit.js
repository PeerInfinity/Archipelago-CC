/** For the rows that compare the search that looks towards the goal (`guidedSearch`) with today's: rooms made by a seed, and the committed Seedling playthrough maze. */
import { arrivedFromFor } from '../procgenPlayer/procgenPlayerEngine.js';
import { allItems } from './botInMaze.testkit.js';
import { plansByStates, stateWalkPlanner } from './mazeAutopather.js';
import { mazeSpawn } from './mazeArrival.js';
import { createState, deserializeMazeWorld, isFloor, step } from './mazeRoomEngine.js';
import { floorDistance } from './mazeLedSearch.js';
import { WAREHOUSE, visit, worldOf } from './mazeWalkForecast.testkit.js';
import { cellOfPlace, cellsOutside } from './mazeWalkGoals.js';
import { PARTS, regions } from './playthroughMaze.testkit.js';

/** One planner's answer to one target: the walk, a no, or that it gave up (with the guess it makes then). */
export function answer(world, state, target, opts) {
    let gaveUp = false;
    const way = stateWalkPlanner(world, state, { ...opts, gaveUp: () => { gaveUp = true; } })(target);
    return { way, gaveUp };
}
/** Today's answer and the led one. */
export const both = (world, state, target, opts) => [answer(world, state, target, opts), answer(world, state, target, { ...opts, led: true })];

/** On every state of the walk `inputs`: is the distance ever more than the steps that are left? */
export function tooFar(world, state, isGoal, inputs, { inventory, clearanceOpts, excludeOtherExits }) {
    const far = floorDistance(world, isGoal, state.player_pos, excludeOtherExits);
    let at = state;
    return inputs.some((input, i) => {
        const more = far(at.player_pos) > inputs.length - i;
        at = step(world, at, input, inventory, clearanceOpts);
        return more;
    });
}

/** Numbers from 0 to 1, always the same for one seed. */
function numbers(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** A small room with one or two of: rocks to strike, blocks to push, a button and its door, traps that pull. `held`: what opens them. */
export function roomOf(seed) {
    const random = numbers(seed), upTo = (n) => Math.floor(random() * n);
    const width = 6 + upTo(3), height = 5 + upTo(2);
    const tiles = Array.from({ length: width * height }, (_, i) => {
        const x = i % width, y = (i - x) / width;
        return x === 0 || y === 0 || x === width - 1 || y === height - 1 || random() < 0.2 ? 1 : 0;
    });
    const free = tiles.flatMap((t, i) => (t ? [] : [{ x: i % width, y: Math.floor(i / width) }]));
    const take = () => free.splice(upTo(free.length), 1)[0], some = (n) => Array.from({ length: Math.min(n, free.length - 2) }, take);
    const entrance = take(), kinds = ['rocks', 'blocks', 'button', 'pulls'].filter(() => random() < 0.5);
    if (kinds.length === 0) kinds.push(['rocks', 'blocks', 'button', 'pulls'][seed % 4]);
    const room = {
        width, height, tiles, entrance, items: [],
        exits: some(1 + upTo(2)).map((c, i) => ({ exit_id: `exit_${i}`, ...c })),
        obstacles: [], obstacleLib: { gate: { id: 'gate', kind: 'pull', clear_set: [['Suit']] }, door: { id: 'door', name: 'door', clear_set: [['down']] }, rock: { id: 'rock', name: 'rock', clear_set: [], struck_by: ['sword'] } },
    };
    if (random() < 0.3) room.exits.push({ exit_id: 'exit_here', ...entrance }); // the player begins on an exit
    if (kinds.includes('rocks')) {
        room.obstacles.push(...some(1 + upTo(3)).map((c) => ({ ...c, id: 'rock' })));
        room.action_lib = { sword: { item: 'Sword', primitive: 'strike', condition: 'strikes', key: 'x' } };
    }
    if (kinds.includes('blocks')) room.blocks = some(1 + upTo(2));
    if (kinds.includes('button')) {
        room.buttons = some(1).map((c) => ({ ...c, id: 'button' }));
        room.buttonLib = { button: { kind: 'button', holds: 'down', ...(random() < 0.7 ? { latch: {} } : {}) } };
        room.obstacles.push(...some(2).map((c) => ({ ...c, id: 'door' })));
    }
    if (kinds.includes('pulls')) {
        const exits = new Set(room.exits.map((e) => `${e.x},${e.y}`)), [trap] = some(1);
        const disc = trap ? free.filter((c) => Math.abs(c.x - trap.x) + Math.abs(c.y - trap.y) <= 3 && !exits.has(`${c.x},${c.y}`)) : [];
        if (disc.length > 0) {
            const passes = disc.flatMap((to) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ from: { x: to.x + dx, y: to.y + dy }, to })))
                .filter(({ from }) => from.x > 0 && from.y > 0 && random() < 0.4);
            room.pulls = [{ ...trap, from: disc, gate: 'gate', ...(passes.length > 0 ? { passes } : {}) }];
        }
    }
    const world = deserializeMazeWorld(room);
    return { world, state: createState(world), held: new Map([['Suit', 1], ['Sword', 1]]), kinds, cells: cellsOf(world) };
}
const cellsOf = (world) => Array.from({ length: world.width * world.height }, (_, i) => ({ x: i % world.width, y: Math.floor(i / world.width) })).filter(({ x, y }) => isFloor(world, x, y));

const levelOf = (region) => region.split('__')[0];
/** The levels of the maze where walks are planned over states. */
export const LEVELS = [...new Set(PARTS.filter((r) => plansByStates(worldOf(r))).map(levelOf))];
export const HOLDS = { all: allItems(), items: allItems({ events: false }), none: {} };

/** Every question of a level: from every place where a player comes in, to every exit, check, event and other part. */
export function* questions(level, holds = Object.keys(HOLDS)) {
    const parts = PARTS.filter((r) => levelOf(r) === level), world = worldOf(parts[0]), key = ({ x, y }) => `${x},${y}`;
    const starts = new Map();
    for (const [from, r] of Object.entries(regions)) {
        if (from === 'Menu' || levelOf(from) === level) continue;
        for (const e of (r.exits ?? []).filter((x) => parts.includes(x.connected_region))) {
            const door = arrivedFromFor(WAREHOUSE, { sourceRegion: from, targetRegion: e.connected_region, exitName: e.name });
            const { spawnAt } = mazeSpawn(world, door, e.connected_region);
            if (spawnAt && !starts.has(key(spawnAt))) starts.set(key(spawnAt), { at: spawnAt, part: e.connected_region });
        }
    }
    const cells = new Map([...world.exits.values()].map((e) => [key(e), { x: e.x, y: e.y }]));
    for (const l of parts.flatMap((r) => regions[r].locations)) { const c = cellOfPlace(l.name, world); if (c) cells.set(key(c), { x: c.x, y: c.y }); }
    for (const hold of holds) {
        const { inventory, evaluateRule } = visit(null, parts[0], [], { held: HOLDS[hold] });
        const base = { inventory, clearanceOpts: { evaluateRule }, obstacleLib: world.obstacleLib, excludeOtherExits: true };
        for (const [start, { at, part }] of starts) {
            const state = createState(world);
            state.player_pos = { ...at };
            const ask = (goal, target, isGoal, more = {}) => ({ name: `${level}, ${hold}, from ${start} to ${goal}`, level, hold, start, goal, world, state, target, isGoal, opts: { ...base, ...more } });
            for (const [cell, c] of cells) if (cell !== start) yield ask(cell, { kind: 'tile', ...c }, (x, y) => x === c.x && y === c.y);
            for (const to of parts) {
                if (to === part) continue;
                const seenTiles = cellsOutside(world, to);
                yield ask(to, { kind: 'closestUnexplored' }, (x, y) => isFloor(world, x, y) && !seenTiles.has(`${x},${y}`), { seenTiles });
            }
        }
    }
}

/**
 * What is wrong with the led answer to the question `q`, or null. Where today's search gives up there is no walk to compare: the led one may
 * give up or say no (Level 16's walled-in exit at (13,4)), but a way would be a new walk, and that is a fault. Not with a `cap` of the
 * test's own: there the led search is meant to answer more.
 */
export function wrong(q, cap = undefined) {
    const [today, led] = both(q.world, q.state, q.target, { ...q.opts, ...(cap ? { cap } : {}) });
    const say = ({ way, gaveUp }) => (gaveUp ? 'gave up' : JSON.stringify(way));
    if (today.gaveUp ? !cap && led.way : say(today) !== say(led)) return `${q.name}: ${say(today)}, led: ${say(led)}`;
    if (!led.gaveUp && led.way && tooFar(q.world, q.state, q.isGoal, led.way.inputs, q.opts)) return `${q.name}: the distance is more than the steps`;
    return null;
}
