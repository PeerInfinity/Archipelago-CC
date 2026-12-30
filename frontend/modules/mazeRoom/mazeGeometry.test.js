import { describe, it, expect } from 'vitest';
import { createWorld, deserializeMazeWorld, setEntrance } from './mazeRoomEngine.js';
import { rules } from './playthroughMaze.testkit.js';
import { bfsShortestPathLength, computeLongestShortestPath, stepsToFarthestGround } from './mazeGeometry.js';

// Build a tiny open world so BFS has clear, predictable distances.
function makeOpenWorld(width, height, opts = {}) {
    return createWorld(width, height, {
        entrance: opts.entrance ?? { x: 0, y: 0 },
        exits: opts.exits ?? [],
        // Empty maze: every tile is floor. createWorld initializes all
        // tiles as walls; we'd need to override. Easier path: pass
        // exits and let createWorld place the default if exits empty.
        ...opts,
    });
}

// Minimal world fixture: tiles array as floor, no walls.
// We use a low-level build because createWorld wants a generator.
function plainWorld(width, height, entrance, exits = []) {
    const tiles = new Int8Array(width * height); // 0 = floor
    const exitsMap = new Map();
    exits.forEach((e, i) => {
        exitsMap.set(e.exit_id ?? `exit_${i}`, {
            exit_id: e.exit_id ?? `exit_${i}`,
            x: e.x,
            y: e.y,
            side: e.side ?? null,
        });
    });
    return {
        width, height, tiles,
        entrance: { x: entrance.x, y: entrance.y },
        exits: exitsMap,
    };
}

describe('mazeGeometry — bfsShortestPathLength', () => {
    it('returns 0 when from === to', () => {
        const w = plainWorld(3, 3, { x: 0, y: 0 });
        expect(bfsShortestPathLength(w, { x: 1, y: 1 }, { x: 1, y: 1 })).toBe(0);
    });

    it('returns straight-line distance on an open grid', () => {
        const w = plainWorld(5, 1, { x: 0, y: 0 });
        expect(bfsShortestPathLength(w, { x: 0, y: 0 }, { x: 4, y: 0 })).toBe(4);
    });

    it('uses 4-connectivity (Manhattan distance on open grids)', () => {
        const w = plainWorld(5, 5, { x: 0, y: 0 });
        // Diagonal of (3,3): manhattan = 6
        expect(bfsShortestPathLength(w, { x: 0, y: 0 }, { x: 3, y: 3 })).toBe(6);
    });

    it('routes around walls', () => {
        // 5x3 world, mid column is wall except top
        const tiles = new Int8Array(15);
        // tile 1 = wall: rows are y, cols are x. Index = y*width + x
        // width=5, height=3
        tiles[5 + 2] = 1; // (2,1) wall
        tiles[10 + 2] = 1; // (2,2) wall
        const w = { width: 5, height: 3, tiles, entrance: { x: 0, y: 1 }, exits: new Map() };
        // From (1,1) to (3,1): direct path is blocked at (2,1) and (2,2),
        // must go up to (2,0).
        const len = bfsShortestPathLength(w, { x: 1, y: 1 }, { x: 3, y: 1 });
        expect(len).toBe(4);
    });

    it('returns null when unreachable', () => {
        // 3x3 with center wall isolating (2,1) from (0,1)
        const tiles = new Int8Array(9).fill(1); // all walls
        // open the two endpoints only
        tiles[3 + 0] = 0; // (0,1) floor
        tiles[3 + 2] = 0; // (2,1) floor
        const w = { width: 3, height: 3, tiles, entrance: { x: 0, y: 1 }, exits: new Map() };
        expect(bfsShortestPathLength(w, { x: 0, y: 1 }, { x: 2, y: 1 })).toBeNull();
    });

    it('returns null when from or to is on a wall tile', () => {
        const tiles = new Int8Array(9).fill(0);
        tiles[4] = 1; // (1,1) wall
        const w = { width: 3, height: 3, tiles, entrance: { x: 0, y: 0 }, exits: new Map() };
        expect(bfsShortestPathLength(w, { x: 1, y: 1 }, { x: 0, y: 0 })).toBeNull();
        expect(bfsShortestPathLength(w, { x: 0, y: 0 }, { x: 1, y: 1 })).toBeNull();
    });
});

describe('mazeGeometry — computeLongestShortestPath', () => {
    it('returns 1 floor for a region with no exits', () => {
        const w = plainWorld(3, 3, { x: 0, y: 0 });
        expect(computeLongestShortestPath(w)).toBe(1);
    });

    it('single-exit case: longest = entrance-to-exit distance', () => {
        const w = plainWorld(5, 1, { x: 0, y: 0 }, [{ x: 4, y: 0 }]);
        expect(computeLongestShortestPath(w)).toBe(4);
    });

    it('multi-exit case: longest = max pairwise', () => {
        // entrance at (0,0). Exit A at (4,0). Exit B at (0,4).
        // pairs: (entrance, A) = 4; (entrance, B) = 4; (A, B) = 8.
        // longest = 8.
        const w = plainWorld(5, 5, { x: 0, y: 0 }, [
            { x: 4, y: 0, exit_id: 'A' },
            { x: 0, y: 4, exit_id: 'B' },
        ]);
        expect(computeLongestShortestPath(w)).toBe(8);
    });

    it('de-duplicates exits sharing the entrance tile', () => {
        // entrance = exit at (0,0); one extra exit at (3,0)
        const w = plainWorld(4, 1, { x: 0, y: 0 }, [
            { x: 0, y: 0, exit_id: 'samepos' },
            { x: 3, y: 0, exit_id: 'far' },
        ]);
        // After dedup: endpoints = [entrance, far] → distance 3
        expect(computeLongestShortestPath(w)).toBe(3);
    });

    it('ignores unreachable pairs (treats them as 0) but never returns 0', () => {
        // Two isolated patches of floor; entrance at (0,0), exit at (2,1)
        const tiles = new Int8Array(9).fill(1);
        tiles[0] = 0; // (0,0)
        tiles[3 + 2] = 0; // (2,1)
        const w = {
            width: 3, height: 3, tiles,
            entrance: { x: 0, y: 0 },
            exits: new Map([['e', { exit_id: 'e', x: 2, y: 1, side: null }]]),
        };
        // No path from entrance to exit → BFS returns null. Function
        // floors the result at 1.
        expect(computeLongestShortestPath(w)).toBe(1);
    });
});

describe('mazeGeometry — stepsToFarthestGround (a room with `loopModeMana`)', () => {
    /** `P` the entrance, `X` exits, `c` checks, `#` walls. */
    const room = (...rows) => {
        const [height, width] = [rows.length, rows[0].length];
        const at = (ch) => rows.flatMap((row, y) => [...row].flatMap((c, x) => (c === ch ? [{ x, y }] : [])));
        return { width, height, tiles: Int8Array.from(rows.join(''), (c) => (c === '#' ? 1 : 0)), entrance: at('P')[0],
            exits: new Map(at('X').map((e, i) => [`x${i}`, { exit_id: `x${i}`, ...e }])), items: new Map(at('c').map((c) => [`${c.x},${c.y}`, 'gem'])) };
    };
    it.each([
        ['past an exit, on its far side', ['PcX...'], 2, 3],
        ['a check is ground like any other', ['P.X..c'], 2, 3],
        ['from the exit that makes it longest', ['X.P..c'], 2, 5],
        ['no way joins the exits', ['P...#X'], 1, 3],
        ['the longer of two parts', ['XP...', '#####', 'X....'], 1, 4],
        ['ground that can\'t be reached counts for nothing', ['P.X#....'], 2, 2],
        ['a step onto an exit ends the way: not through it to the far side', ['P.X.X'], 4, 2],
        ['an exit alone in its tile', ['P#X'], 1, 1],
    ])('%s', (_what, rows, before, now) => {
        expect([computeLongestShortestPath(room(...rows)), stepsToFarthestGround(room(...rows))]).toEqual([before, now]);
    });

    /** `room` as a loaded sidecar with more fields; a row of walls below, as a loaded room is two high at least. */
    const loaded = (rows, more) => {
        const w = room(...rows, '#'.repeat(rows[0].length));
        return deserializeMazeWorld({ width: w.width, height: w.height, tiles: [...w.tiles], entrance: w.entrance, items: [], obstacles: [], obstacleLib: {},
            exits: [...w.exits.values()].map((e) => ({ ...e, side: null, exitName: e.exit_id, targetRegion: 'Next' })), ...more });
    };
    const needs = (item) => ({ clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: item } } });

    it('a one-way tile stops the way from its wrong side; one with a key is open', () => {
        const obstacleLib = { feather: { id: 'feather', name: 'feather', ...needs('Feather') }, key: { id: 'key', name: 'key', clear_set: ['key_red'] } };
        const ways = (gate) => stepsToFarthestGround(loaded(['P.....'], { obstacleLib, entry_gates: [{ x: 3, y: 0, dir: 'E', gate }] }));
        expect([ways(null), ways('feather'), ways('key')]).toEqual([2, 5, 5]);
        // From the other side it is open, so an exit there makes the way longer.
        expect(stepsToFarthestGround(loaded(['P....X'], { entry_gates: [{ x: 3, y: 0, dir: 'E', gate: null }] }))).toBe(5);
    });

    it('locks and blocks stop nothing', () => {
        expect(stepsToFarthestGround(loaded(['P.....'], { obstacleLib: { swim: { id: 'swim', name: 'swim', ...needs('Swim') } },
            obstacles: [{ x: 2, y: 0, id: 'swim' }], blocks: [{ x: 4, y: 0 }] }))).toBe(5);
    });

    it('a trap\'s pull carries over a wall, in one step', () => {
        const pulls = [{ x: 5, y: 0, from: [{ x: 3, y: 0 }], gate: 'suit' }], obstacleLib = { suit: { id: 'suit', name: 'suit', kind: 'pull', ...needs('Suit') } };
        expect([stepsToFarthestGround(loaded(['P...#..'], {})), stepsToFarthestGround(loaded(['P...#..'], { pulls, obstacleLib }))]).toEqual([3, 4]);
    });

    describe('the Seedling playthrough maze', () => {
        const rooms = Object.entries(rules.preset_sidecars['1']).filter(([, s]) => s.playable_payload).map(([name, s]) => [name, s.playable_payload]);

        it('every room carries its own number', () => {
            expect(rooms.length).toBeGreaterThan(0);
            const wrong = rooms.filter(([, p]) => p.loopModeMana !== true || p.longestShortestPath !== stepsToFarthestGround(deserializeMazeWorld(structuredClone(p))));
            expect(wrong.map(([name]) => name)).toEqual([]);
        });

        /** Counted again off the payload alone: rounds over the cells until no way gets shorter. No engine, no pulls. */
        const again = (p) => {
            const at = (x, y) => y * p.width + x;
            const ends = new Set(p.exits.map((e) => at(e.x, e.y)));
            const shut = new Set((p.entry_gates ?? []).filter((g) => g.gate === null).map((g) => `${at(g.x, g.y)}${g.dir}`));
            const moves = [['E', 1, 0], ['W', -1, 0], ['S', 0, 1], ['N', 0, -1]];
            const longest = [p.entrance, ...p.exits].map((from) => {
                const steps = new Array(p.width * p.height).fill(Infinity);
                if (p.tiles[at(from.x, from.y)] === 0) steps[at(from.x, from.y)] = 0;
                for (let moved = true; moved;) {
                    moved = false;
                    for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) {
                        const n = steps[at(x, y)];
                        if (n === Infinity || (n > 0 && ends.has(at(x, y)))) continue;
                        for (const [dir, dx, dy] of moves) {
                            const [u, v] = [x + dx, y + dy], to = at(u, v);
                            if (u < 0 || v < 0 || u >= p.width || v >= p.height || p.tiles[to] !== 0 || shut.has(`${to}${dir}`) || steps[to] <= n + 1) continue;
                            steps[to] = n + 1;
                            moved = true;
                        }
                    }
                }
                return Math.max(0, ...steps.filter((n) => n < Infinity));
            });
            return Math.max(1, ...longest);
        };

        it('counted again without the engine, the rooms without pulls give the same; a pull changes the count of some room', () => {
            const differ = rooms.filter(([, p]) => p.longestShortestPath !== again(p));
            expect(differ.filter(([, p]) => !p.pulls?.length).map(([name]) => name)).toEqual([]);
            expect(differ.length).toBeGreaterThan(0);
        });
    });
});
