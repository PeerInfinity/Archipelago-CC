/**
 * One Explore for a whole level (⚖ the maintainer 2026-12-30, 8c2c707a): what it goes to next, by one search, and what it says when that
 * search was too long to tell.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeRigs, makeRig } from '../nesMaze/loopModeRig.testkit.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { planToStep, stateWalkPlanner } from './mazeAutopather.js';
import { exploreNext } from './mazeLevelExplore.js';
import { mazeSpawn } from './mazeArrival.js';
import { TILE_WALL, createState, createWorld, getExitAt, isFloor, step } from './mazeRoomEngine.js';
import { MazeRoomVisualizer } from './mazeRoomVisualizer.js';
import { MazeRoomUI } from './mazeRoomUI.js';
import { HELD, RULES, STATIC, visit } from './mazeWalkForecast.testkit.js';
import { doorInto } from './playthroughMaze.testkit.js';

const key = ({ x, y }) => `${x},${y}`, SIDES = [[0, 0], [0, -1], [0, 1], [-1, 0], [1, 0]];

/** A corridor with an exit out of each end; `walls`: cells of it that are shut. */
function corridor({ walls = [] } = {}) {
    const W = 15, world = createWorld(W, 3, { entrance: { x: 1, y: 1 }, exits: [{ exit_id: 'w', x: 0, y: 1, side: 'W', exitName: 'west', targetRegion: 'P' }, { exit_id: 'e', x: W - 1, y: 1, side: 'E', exitName: 'east', targetRegion: 'Q' }] });
    for (let x = 0; x < W; x += 1) for (let y = 0; y < 3; y += 1) if (y !== 1 || walls.includes(x)) world.tiles[y * W + x] = TILE_WALL;
    return world;
}

/** The whole Explore, played with `next(state, seen)` as its goals, until there is none: the cells seen. */
function explore(world, state, next, { opts = {}, seen = new Set() } = {}) {
    let at = state;
    const see = () => SIDES.forEach(([dx, dy]) => seen.add(key({ x: at.player_pos.x + dx, y: at.player_pos.y + dy })));
    see();
    for (let n = 0; n < 400; n += 1) {
        const way = next(at, seen);
        if (!way?.inputs) return { seen, state: at, last: way };
        for (const i of way.inputs) { at = step(world, at, i, opts.inventory, opts.clearanceOpts); see(); }
        expect(key(at.player_pos)).toBe(key(way));
        expect(getExitAt(world, way.x, way.y)).toBeNull();
    }
    throw new Error('the Explore never ends');
}
const byLevel = (world, opts = {}, cap = undefined) => (state, seen) => exploreNext({ world, state, seen, opts, cap });
afterEach(() => { closeRigs(); vi.restoreAllMocks(); });

describe('a corridor', () => {
    it('is seen to its ends, the exits too, and no exit is stepped on', () => {
        const world = corridor(), { seen, last } = explore(world, createState(world), byLevel(world));
        for (let x = 0; x < 15; x += 1) expect(seen.has(`${x},1`)).toBe(true);
        expect(last).toBeNull();
    });
    it('a wall: what is behind it stays unseen, and that is the end', () => {
        const world = corridor({ walls: [7] }), { seen, last } = explore(world, createState(world), byLevel(world));
        expect([seen.has('6,1'), seen.has('9,1'), last]).toEqual([true, false, null]);
    });
    it('a search that gave up never reads as nothing left; an exit it met on the way is still gone to', () => {
        const world = corridor(), at = createState(world), far = new Set([...Array(12).keys()].map((x) => `${x},1`)); // all but the far end
        expect(exploreNext({ world, state: at, seen: far, opts: {}, cap: 5 })).toEqual({ gaveUp: true });
        expect(exploreNext({ world, state: at, seen: far, opts: {}, cap: 5000 })).toMatchObject({ x: 12, y: 1 });
        const west = new Set([...far].filter((k) => k !== '0,1')), there = { ...at, player_pos: { ...at.player_pos, x: 3 } };
        expect(exploreNext({ world, state: there, seen: west, opts: {}, cap: 6 })).toEqual({ x: 1, y: 1, inputs: ['W', 'W'] });
        expect(exploreNext({ world, state: there, seen: west, opts: {}, cap: 5000 })).toMatchObject({ x: 12, y: 1 }); // a floor cell comes before an exit, though farther
    });
    it('with nothing unseen and no exit left to show it ends without a search', () => {
        const world = corridor();
        expect(exploreNext({ world, state: createState(world), seen: { has: () => true }, opts: {}, cap: 0 })).toBeNull();
    });
});

it('planToStep: the second wish has the shortest way there too, and only when the first has none', () => {
    const world = corridor(), at = createState(world), to = (x) => (_a, b) => b.player_pos.x === x;
    for (const x of [3, 9]) expect(planToStep(world, at, to(99), { else: to(x) })).toEqual(planToStep(world, at, to(x)));
    expect(planToStep(world, at, to(9), { else: to(3) })).toEqual(planToStep(world, at, to(9)));
    expect(planToStep(world, at, to(99), { else: to(98) })).toBeNull();
});

describe('in the committed playthrough maze', () => {
    it.each(['level_16__r1c1', 'level_38__r0c9', 'level_30__r2c10', 'level_0__r7c6'])('%s: from the door it sees the cells that the nearest-tile planner sees, tile by tile and exit by exit', (part) => {
        const v = visit(doorInto(part), part, []), { world, inventory } = v, opts = { inventory, clearanceOpts: { evaluateRule: v.evaluateRule } };
        const begin = () => { const s = createState(world), { spawnAt } = mazeSpawn(world, v.arrivedFrom, part); if (spawnAt) s.player_pos = { ...spawnAt }; return s; };
        const exits = [...world.exits.values()], isExit = new Set(exits.map(key));
        const nearest = (state, has) => {
            const way = stateWalkPlanner(world, state, { ...opts, obstacleLib: world.obstacleLib, excludeOtherExits: true, seenTiles: { has } })({ kind: 'closestUnexplored' });
            return way?.length ? { ...way.end, inputs: way.inputs } : null;
        };
        const byTwo = (state, seen) => {
            const beside = new Set(exits.filter((e) => !seen.has(key(e))).flatMap((e) => SIDES.slice(1).map(([dx, dy]) => key({ x: e.x + dx, y: e.y + dy }))).filter((k) => !isExit.has(k)));
            return nearest(state, (k) => seen.has(k) || isExit.has(k)) ?? (beside.size ? nearest(state, (k) => !beside.has(k)) : null);
        };
        const [one, two] = [byLevel(world, opts), byTwo].map((next) => [...explore(world, begin(), next, { opts }).seen].filter((k) => isFloor(world, ...k.split(',').map(Number)) || isExit.has(k)).sort());
        expect(two.length).toBeGreaterThan(15);
        expect(one).toEqual(two);
    }, 120000);

    it.each(['level_78__r0c16', 'level_20__r1c4', 'level_5__r1c5'])('%s, with nothing held: every walk is the very one that the nearest-tile planner makes, so blocks are pushed the same way', (part) => {
        const v = visit(doorInto(part), part, [], { held: {} }), { world, inventory } = v, opts = { inventory, clearanceOpts: { evaluateRule: v.evaluateRule } };
        const start = createState(world), { spawnAt } = mazeSpawn(world, v.arrivedFrom, part), exits = new Set([...world.exits.values()].map(key));
        if (spawnAt) start.player_pos = { ...spawnAt };
        let same = 0;
        explore(world, start, (state, seen) => {
            const way = exploreNext({ world, state, seen, opts });
            const near = stateWalkPlanner(world, state, { ...opts, obstacleLib: world.obstacleLib, excludeOtherExits: true, seenTiles: { has: (k) => seen.has(k) || exits.has(k) } })({ kind: 'closestUnexplored' });
            if (near?.length) { expect(way?.inputs).toEqual(near.inputs); same += 1; }
            return way;
        }, { opts });
        expect(same).toBeGreaterThan(1);
    }, 120000);

    it.each(['the queue', 'the button'])('from %s: each goal is searched for once, the rows and the walker search no more', async (from) => {
        const region = 'level_38__r0c9', R = await makeRig(RULES, { start: region, held: HELD });
        vi.spyOn(stateManager, 'getStaticData').mockImplementation(() => STATIC);
        R.p.fogEnabled = true;
        await R.enter(region);
        const goals = vi.spyOn(MazeRoomUI.prototype, '_resolveButtonExploreTarget'), again = [vi.spyOn(MazeRoomUI.prototype, '_statePlanner'), vi.spyOn(MazeRoomVisualizer.prototype, '_stateWalkPlanner')];
        if (from === 'the queue') R.queue([{ explore: region }], 'bot'); else R.p._onExploreButtonClick();
        for (let t = 0; t < 1200 && !(goals.mock.results.at(-1)?.value?.alreadyComplete); t += 1) await R.run(100);
        const found = goals.mock.results.filter((r) => r.value.inputs).length;
        expect([found > 5, goals.mock.results.at(-1).value.alreadyComplete, goals.mock.calls.length - found]).toEqual([true, true, 1]);
        expect(again.map((s) => s.mock.calls.length)).toEqual([0, 0]);
    }, 60000);

    it('by its button in the NES view it starts where the ROM has the player, though the panel was not told', async () => {
        const region = 'level_38__r0c9', R = await makeRig(RULES, { view: 'nes', start: region, held: HELD });
        vi.spyOn(stateManager, 'getStaticData').mockImplementation(() => STATIC);
        R.p.fogEnabled = true;
        await R.enter(region);
        const from = [], real = R.p._resolveButtonExploreTarget.bind(R.p), at = () => { const { x, y } = R.session().place(); return key({ x, y }); }, before = { ...R.p.state.player_pos };
        for (const k of 'NESW') if (at() === key(before)) await R.key(k);
        expect(at()).not.toBe(key(before));
        for (const room of [R.p.state, R.p._visualizer._state]) room.player_pos = { ...before }; // as if nobody had told them
        vi.spyOn(R.p, '_resolveButtonExploreTarget').mockImplementation(() => { from.push(key(R.p.state.player_pos)); return real(); });
        const place = at();
        R.p._onExploreButtonClick();
        expect(from[0]).toBe(place);
    }, 60000);

    it('in the queue a search that gave up ends the Explore as one done, once, and what it finds is told', async () => {
        const region = 'level_38__r0c9', R = await makeRig(RULES, { start: region, held: HELD });
        R.p.fogEnabled = true;
        await R.enter(region);
        vi.spyOn(R.p, '_resolveButtonExploreTarget').mockReturnValue({ alreadyComplete: true, gaveUp: true });
        const told = vi.spyOn(R.ls.dispatcher, 'publish');
        R.queue([{ explore: region }], 'bot');
        await R.run(5000);
        expect(told.mock.calls.filter(([name]) => name === 'loop:exploreCompleted').length).toBe(1);
        expect([R.p._loopsDrivenAction, R.ls.getProcessingState(), R.errors]).toEqual([null, 'completed', []]);
    }, 60000);

    it('the button says that the search was too long, not that nothing is left', async () => {
        const region = 'level_38__r0c9', R = await makeRig(RULES, { start: region, held: HELD });
        R.p.fogEnabled = true;
        await R.enter(region);
        vi.spyOn(R.p, '_resolveButtonExploreTarget').mockReturnValue({ alreadyComplete: true, gaveUp: true });
        R.p._onExploreButtonClick();
        expect([R.p.message, R.p._directExploreActive]).toEqual(['The maze stopped exploring: the search for unseen tiles took too long.', false]);
    }, 60000);
});
