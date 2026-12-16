/**
 * ⛓⛓ CONTENT SETS CROSS-1 — **A ONE-WAY TILE KIND IS PLACED ON THE ROOM'S ROUTES, FACING THE WAY THEY GO** (⚖ the maintainer
 * 2026-12-02: Q1 "Ledges on the bot's routes", Q2 "Keep guard, longest only", Q3 "Launch CROSS-1").
 *
 * The pins, each red under the mutation named on it:
 *   1. the route cells: every cell (the ends left out) on the autopath between two of the room's ends (entrance, exits,
 *      items), with the directions the paths enter it;
 *   2. the first turn: on a route cell, the first turning that admits a direction the routes enter it by; else the
 *      hashed turn (LEDGE-1), never computed for a kind with one set (MUTANT: the override removed → red);
 *   3. the pick, over a fixture room with route cells AND off-route cells: every placed one-way kind is on a route
 *      cell, facing a way the route enters it (MUTANT: the route-first ranking removed → off-route cells; the turn
 *      override removed → a turn that admits no route's way in); deterministic; laws (a)–(d) still hold;
 * Other passes rank as before (the one-way row alone says `onRoutes`: `mazeTileKindsGen.test.js`'s row pin), and every
 * committed preset without a one-way kind is byte-identical (the producers' `--check`).
 *
 * The packs are the test-only fixture `tilt` (`packStructure/fixtures/packs/tilt`, never shipped), as LEDGE-1's rows.
 */
import { describe, expect, it } from 'vitest';

import { deserializeMazeWorld, extractPathsAndObstacles } from './mazeRoomEngine.js';
import { serializeMazeWorld } from './mazeSerializer.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';
import {
    TILE_KIND_PLAN_FIELD, firstTurnOf, placedTurnings, routeCells, routeEnds, tileKindLawBase, tileKindsSerializer,
} from './mazeTileKindsGen.js';

const LEDGE = 'tilt:terrain/ledge';
const TILT_LEDGE = { kind: LEDGE, pass: 'one-way', dirs: ['S'], rotate: 'quarter' };

/**
 * THE LANES (a fixture, 9×4 open floor): the entrance (0,0) top-left, a linked exit (8,3) bottom-right. Shortest walks
 * between them are many (any staircase); the autopather's (E, W, S, N tie order) goes E along the top row and down the
 * right column, and back W along the bottom row and up the left column. So the route cells are the perimeter, and the
 * 14 interior cells are off every route.
 *
 *     y0:  E > > > > > > > v
 *     y1:  ^ . . . . . . . v
 *     y2:  ^ . . . . . . . v
 *     y3:  ^ < < < < < < < X
 */
const LANES = () => ({
    width: 9,
    height: 4,
    tiles: new Array(36).fill(0),
    entrance: { x: 0, y: 0 },
    exits: [{ exit_id: 'se', x: 8, y: 3, side: 'E', exitName: 'se', targetRegion: 'elsewhere', targetExitId: 'lanes', isBackExit: true, isTeleporter: false }],
    obstacles: [],
    items: [],
    obstacleLib: {},
    itemLib: {},
});

const plan = (kinds, seedKey, numbers) => ({ seedKey, kinds, numbers });
const rulesOf = (w, id) => ({ ...extractPathsAndObstacles(w, { regionId: id }), region_id: id });
function placed(make, id, kinds, seedKey, numbers = { percent: 0, cap: 1, min: 1 }) {
    const w = deserializeMazeWorld(make());
    const rules = rulesOf(w, id);
    w[TILE_KIND_PLAN_FIELD] = plan(kinds, seedKey, numbers);
    return tileKindsSerializer((world, r) => serializeMazeWorld(world, r))(w, rules);
}
const SEEDS = Array.from({ length: 16 }, (_, i) => i + 1);

describe('1. the route cells', () => {
    it('the ends are the entrance, the exits and the items, each once', () => {
        const w = deserializeMazeWorld({ ...LANES(), items: [{ x: 4, y: 1, id: 'Gem', locationName: 'Gem' }] });
        expect(routeEnds(w)).toEqual([{ x: 0, y: 0 }, { x: 8, y: 3 }, { x: 4, y: 1 }]);
    });

    it('the lanes: the perimeter, each cell with the way the route enters it; the interior is off every route', () => {
        const r = routeCells(deserializeMazeWorld(LANES()));
        const got = Object.fromEntries([...r].map(([k, v]) => [k, [...v].sort().join()]));
        const want = {};
        for (let x = 1; x <= 8; x++) want[`${x},0`] = 'E';
        for (const y of [1, 2]) want[`8,${y}`] = 'S';
        for (let x = 0; x <= 7; x++) want[`${x},3`] = 'W';
        for (const y of [1, 2]) want[`0,${y}`] = 'N';
        expect(got).toEqual(want);
    });

    it('a kept kind is routed round: a pillar on the top row moves the route', () => {
        const w = deserializeMazeWorld({ ...LANES(), tiles: LANES().tiles.map((t, i) => (i === 4 ? 1 : t)) });
        expect(routeCells(w).has('4,0')).toBe(false);
    });
});

describe('2. the first turn', () => {
    const turnings = placedTurnings(TILT_LEDGE); // [S], [W], [N], [E]
    const never = () => { throw new Error('the hash is not read'); };

    it('a route cell takes the first turning that admits a way in (MUTANT: the override removed → red)', () => {
        expect(turnings.map((t) => t.dirs.join())).toEqual(['S', 'W', 'N', 'E']);
        expect(firstTurnOf(turnings, new Set(['E']), never)).toBe(3);
        expect(firstTurnOf(turnings, new Set(['N', 'W']), never)).toBe(1);
    });

    it('off the routes, or with a way no turning admits, the hashed turn; one set: 0, no hash', () => {
        expect(firstTurnOf(turnings, undefined, () => 2)).toBe(2);
        expect(firstTurnOf(turnings, new Set(), () => 2)).toBe(2);
        expect(firstTurnOf([{ dirs: ['N', 'S'] }], new Set(['E']), never)).toBe(0);
        expect(firstTurnOf([{ dirs: ['N', 'S'] }, { dirs: ['E', 'W'] }], new Set(['E']), never)).toBe(1);
    });
});

describe('3. the pick', () => {
    const route = routeCells(deserializeMazeWorld(LANES()));

    it('⛓ every placed ledge is on a route cell, facing a way the route enters it (MUTANTS: ranking or turn removed → red)', () => {
        for (const seedKey of SEEDS) {
            const out = placed(LANES, 'lanes', [TILT_LEDGE], seedKey);
            expect(out.tileKinds?.length, `seed ${seedKey}`).toBe(1);
            const [k] = out.tileKinds;
            const ways = route.get(`${k.x},${k.y}`);
            expect(ways, `seed ${seedKey}: (${k.x},${k.y}) is off every route`).toBeDefined();
            expect(k.dirs.some((d) => ways.has(d)), `seed ${seedKey}: (${k.x},${k.y}) ${k.dirs} admits none of ${[...ways]}`).toBe(true);
        }
    });

    it('deterministic, and the cells spread over the routes (the hash order still picks among them)', () => {
        const cells = new Set();
        for (const seedKey of SEEDS) {
            const a = JSON.stringify(placed(LANES, 'lanes', [TILT_LEDGE], seedKey));
            expect(JSON.stringify(placed(LANES, 'lanes', [TILT_LEDGE], seedKey))).toBe(a);
            const k = JSON.parse(a).tileKinds[0];
            cells.add(`${k.x},${k.y}`);
        }
        expect(cells.size).toBeGreaterThan(4);
    });

    it('laws (a)–(d) still hold with several ledges: reach, walk, rules and every arrival\'s rules are the room\'s before', () => {
        for (const seedKey of SEEDS.slice(0, 6)) {
            const out = placed(LANES, 'lanes', [TILT_LEDGE], seedKey, { percent: 100, cap: 4, min: 1 });
            const before = tileKindLawBase(deserializeMazeWorld(LANES()), 'lanes', ['one-way']);
            const after = tileKindLawBase(deserializeMazeWorldWithKinds(out), 'lanes', ['one-way']);
            expect(out.tileKinds.length, `seed ${seedKey}`).toBeGreaterThan(1);
            expect([...after.reach].sort(), `${seedKey} (a)`).toEqual([...before.reach].sort());
            expect(after.walk, `${seedKey} (c)`).toEqual(before.walk);
            expect(after.rules, `${seedKey} (b)`).toEqual(before.rules);
            expect(after.arrivals, `${seedKey} (d)`).toEqual(before.arrivals);
        }
    });
});
