/**
 * One Explore for a whole level (⚖ the maintainer 2026-12-30, 8c2c707a): what it goes to next, with a short search, past its limit part by
 * part, and never with less seen in the end than by one search without a limit.
 */
import { describe, expect, it } from 'vitest';
import { exploreNext } from './mazeLevelExplore.js';
import { mazeSpawn } from './mazeArrival.js';
import { TILE_WALL, createState, createWorld, getExitAt, isFloor, sharedWorldOwnerAt, step } from './mazeRoomEngine.js';
import { visit } from './mazeWalkForecast.testkit.js';
import { doorInto } from './playthroughMaze.testkit.js';

const key = ({ x, y }) => `${x},${y}`, SIDES = [[0, 0], [0, -1], [0, 1], [-1, 0], [1, 0]];

/** A corridor of three parts, A B C, with an exit out of each end; `walls`: cells of the middle that are shut. */
function corridor({ walls = [] } = {}) {
    const W = 15, world = createWorld(W, 3, { entrance: { x: 1, y: 1 }, exits: [{ exit_id: 'w', x: 0, y: 1, side: 'W', exitName: 'west', targetRegion: 'P' }, { exit_id: 'e', x: W - 1, y: 1, side: 'E', exitName: 'east', targetRegion: 'Q' }] });
    for (let x = 0; x < W; x += 1) for (let y = 0; y < 3; y += 1) if (y !== 1 || walls.includes(x)) world.tiles[y * W + x] = TILE_WALL;
    world.sharedWorld = { regions: ['A', 'B', 'C'], rows: [0, 1, 2].map((y) => [...Array(W).keys()].map((x) => (y !== 1 ? '.' : 'ABC'[Math.floor(x / 5)])).join('')) };
    return world;
}
const OPEN = { parts: ['A', 'B', 'C'], exitsOf: (p) => ({ A: [{ to: 'B' }], B: [{ to: 'A' }, { to: 'C' }], C: [{ to: 'B' }] })[p], holds: () => true };

/** The whole Explore, played: the cells seen, the goals gone to. `max`: states of any one call's searches are the engine's; here it counts steps only. */
function explore(world, state, { limit, cap = 200000, level = null, opts = {}, seen = new Set() } = {}) {
    let at = state, been = new Set();
    const see = () => SIDES.forEach(([dx, dy]) => { const k = key({ x: at.player_pos.x + dx, y: at.player_pos.y + dy }); if (!seen.has(k)) { seen.add(k); been = new Set(); } });
    see();
    const goals = [];
    for (let n = 0; n < 400; n += 1) {
        const next = exploreNext({ world, state: at, seen, opts, limit, cap, level, been });
        if (!next) return { seen, goals, state: at };
        for (const i of next.inputs) { at = step(world, at, i, opts.inventory, opts.clearanceOpts); see(); }
        expect(key(at.player_pos)).toBe(key(next));
        expect(getExitAt(world, next.x, next.y)).toBeNull();
        goals.push(sharedWorldOwnerAt(world, next.x, next.y));
    }
    throw new Error('the Explore never ends');
}

describe('a corridor of three parts', () => {
    it('sees every cell of every part, exits too, and steps onto none', () => {
        const world = corridor(), { seen } = explore(world, createState(world), { limit: 5000, level: OPEN });
        for (let x = 0; x < 15; x += 1) expect(seen.has(`${x},1`)).toBe(true);
    });
    it('past the limit the same cells, by the short searches: the last search is not needed to find them', () => {
        const world = corridor(), whole = explore(world, createState(world), { limit: 5000, level: OPEN }).seen;
        for (const limit of [6, 8]) expect(explore(world, createState(world), { limit, level: OPEN }).seen).toEqual(whole);
        const far = new Set([...whole].filter((k) => +k.split(',')[0] < 11)), at = createState(world);
        const next = exploreNext({ world, state: at, seen: far, opts: {}, limit: 6, cap: 6, level: OPEN });
        expect(sharedWorldOwnerAt(world, next.x, next.y)).toBe('B'); // on the way to C, where something is unseen
        expect(exploreNext({ world, state: at, seen: far, opts: {}, limit: 6, cap: 6, level: null })).toEqual({ gaveUp: true });
    });
    it('a search that gave up is no "nothing left": without a way by the rules the whole level is searched to its end', () => {
        const world = corridor(), at = createState(world), far = new Set([...explore(world, at, { limit: 5000 }).seen].filter((k) => +k.split(',')[0] < 11));
        const shut = { ...OPEN, exitsOf: () => [] };
        expect(exploreNext({ world, state: at, seen: far, opts: {}, limit: 6, cap: 5000, level: shut })).toMatchObject({ x: 11, y: 1 });
        expect(exploreNext({ world, state: at, seen: far, opts: {}, limit: 6, cap: 6, level: shut })).toEqual({ gaveUp: true });
    });
    it('with nothing unseen and no exit left to show it ends without a search', () => {
        const world = corridor(), state = createState(world), seen = { has: () => true };
        expect(exploreNext({ world, state, seen, opts: {}, limit: 0, cap: 0, level: OPEN })).toBeNull();
    });
    it('a part behind a wall: gone to once, then it ends', () => {
        const world = corridor({ walls: [7] }), been = new Set(), { seen, goals, state } = explore(world, createState(world), { limit: 5, level: OPEN });
        expect([seen.has('6,1'), seen.has('9,1'), goals.length > 0]).toEqual([true, false, true]);
        expect(exploreNext({ world, state, seen, opts: {}, limit: 5, cap: 5000, level: OPEN, been })).toBeNull();
        expect(been.has('C')).toBe(true);
    });
});

describe('in the committed playthrough maze', () => {
    it.each(['level_16__r1c1', 'level_38__r0c9'])('%s: with a short limit no floor cell is lost that one search without a limit sees', (part) => {
        const v = visit(doorInto(part), part, []), { world, inventory } = v, opts = { inventory, clearanceOpts: { evaluateRule: v.evaluateRule } };
        const begin = () => { const s = createState(world), { spawnAt } = mazeSpawn(world, v.arrivedFrom, part); if (spawnAt) s.player_pos = { ...spawnAt }; return s; };
        const level = { parts: world.sharedWorld.regions, exitsOf: v.exitsOf, holds: (r) => v.evaluateRule(r) === true };
        const floor = (seen) => [...seen].filter((k) => isFloor(world, ...k.split(',').map(Number)));
        /** Explores from the door, a fresh room each, until one shows nothing new. */
        const all = (limit) => { const seen = new Set(); for (let had = -1; had < seen.size;) { had = seen.size; explore(world, begin(), { limit, level, opts, seen }); } return floor(seen); };
        const whole = all(200000), short = new Set(all(1000));
        expect(whole.length).toBeGreaterThan(20);
        expect(whole.filter((k) => !short.has(k))).toEqual([]);
    }, 120000);
});
