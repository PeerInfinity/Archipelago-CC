/**
 * A locked check never takes the last free tile beside a way out (⚖ the maintainer 2026-12-22): it goes to the next
 * tile that shuts none. Walls, exits and the random draws stay as they were, and a free check may lie anywhere.
 * A room without a shut way out, and a try that doesn't fit every check, are placed as they always were.
 *
 * "Shut" is asked of the engine's own `step` with nothing carried: can a player standing on the way out step onto a
 * tile that is no way out itself, and back?
 */
import { describe, it, expect } from 'vitest';

import { createRng } from '../shared/rng.js';
import {
    TILE_WALL, INPUTS, createWorld, createState, getExitAt, getObstacle, isExit, step, setTile, placeFromRules, generateRegionCore,
} from './mazeRoomEngine.js';

const LOCKED = { rule: 'Has', args: { item_name: 'key_red' } };
const FREE = { rule: 'True_' };
const DRAWS = Array.from({ length: 40 }, (_, i) => i / 40);

/** `#` wall, `.` floor, `X` exit, `S` entrance. */
function room(rows) {
    const at = (c) => rows.flatMap((r, y) => [...r].flatMap((ch, x) => (ch === c ? [{ x, y }] : [])));
    const world = createWorld(rows[0].length, rows.length, {
        entrance: at('S')[0], exits: at('X').map((p, i) => ({ ...p, exit_id: `exit_${i}` })),
    });
    for (const p of at('#')) setTile(world, p.x, p.y, TILE_WALL);
    return world;
}

const BACK = { N: 'S', S: 'N', E: 'W', W: 'E' };
/** Can a player with nothing step off `p` onto a tile that is no way out, and back? */
function canStepOffAndOn(world, p) {
    return INPUTS.some((input) => {
        const off = step(world, { ...createState(world), player_pos: { x: p.x, y: p.y } }, input);
        if (!off) return false;
        const q = off.player_pos;
        if (isExit(world, q.x, q.y) || (q.x === world.entrance.x && q.y === world.entrance.y)) return false;
        const on = step(world, off, BACK[input]);
        return !!on && on.player_pos.x === p.x && on.player_pos.y === p.y;
    });
}
const waysOut = (world) => [...world.exits.values(), world.entrance];
const shut = (world) => waysOut(world).filter((p) => !canStepOffAndOn(world, p));

/** Place `rules` in order, each draw answering the next of `values`; returns the world, the positions and the draw count. */
function place(rows, rules, values) {
    const world = room(rows);
    let n = 0;
    const out = placeFromRules(world, {
        location_rules: Object.fromEntries(rules.map((r, i) => [`check_${i}`, r])),
        item_placements: rules.map((_, i) => ({ item_id: `item_${i}`, location_id: `check_${i}` })),
        rng: { next: () => values[n++] },
    });
    return { world, at: out.placed_locations.map((l) => l.position), draws: n };
}
const key = (p) => `${p.x},${p.y}`;

// One free tile beside the exit (each exit, the entrance); LAST_TWO has two.
const ONE_EXIT = ['....#', '.S..X', '....#', '.....'];
const TWO_EXITS = ['....X', '.S..X', '.....', '.....'];
const DEAD_END_ENTRANCE = ['S....', '#....', '#....', '#...X'];
const LAST_TWO = ['....#', '.S..X', '.....', '.....'];
// Two exits, one free tile beside each.
const TWO_APART = ['#...#', 'X.S.X', '#...#'];
// A corridor: locks can wall the rest off from the entrance.
const BOXED = ['#######', 'S.....X', '#######'];

describe('a locked check and the last free tile beside a way out', () => {
    it.each([['one exit', ONE_EXIT], ['two exits side by side', TWO_EXITS], ['an entrance with one free tile', DEAD_END_ENTRANCE]])(
        '%s: no draw shuts a way out', (_, rows) => {
            expect(shut(room(rows))).toEqual([]);
            // The room holds the fault: a free check's tiles include one that a lock would shut a way out on.
            const free = DRAWS.map((v) => key(place(rows, [FREE], [v]).at[0]));
            const locked = DRAWS.map((v) => place(rows, [LOCKED], [v]));
            expect(locked.flatMap(({ world }) => shut(world))).toEqual([]);
            const taken = new Set(locked.map(({ at }) => key(at[0])));
            expect(free.some((k) => !taken.has(k))).toBe(true);
        });

    it('a draw that shuts nothing keeps its tile, and every placement uses one random number', () => {
        for (const rows of [ONE_EXIT, TWO_EXITS, DEAD_END_ENTRANCE]) {
            const keptTiles = new Set(DRAWS.map((v) => key(place(rows, [LOCKED], [v]).at[0])));
            for (const v of DRAWS) {
                const free = place(rows, [FREE], [v]);
                const locked = place(rows, [LOCKED], [v]);
                expect([free.draws, locked.draws]).toEqual([1, 1]);
                if (keptTiles.has(key(free.at[0]))) expect(locked.at).toEqual(free.at);
                else expect(locked.at).not.toEqual(free.at);
            }
        }
    });

    it('a free check may take the last free tile', () => {
        const beside = DRAWS.map((v) => place(ONE_EXIT, [FREE], [v]).at[0]).filter((p) => (
            [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => getExitAt(room(ONE_EXIT), p.x + dx, p.y + dy))));
        expect(beside.length).toBeGreaterThan(0);
    });

    it('two locked checks, one after the other: the second never shuts what the first left open', () => {
        for (const a of DRAWS) for (const b of DRAWS) expect(shut(place(LAST_TWO, [LOCKED, LOCKED], [a, b]).world)).toEqual([]);
    });

    it('when every tile shuts a way out, the drawn tile stands and the check is placed', () => {
        const rows = ['####', 'S..X', '####'];
        for (const v of DRAWS) expect(place(rows, [LOCKED], [v]).at).toEqual(place(rows, [FREE], [v]).at);
    });

    // `beside`: the draw for which one check alone lands on the exit's last free tile (a free check stays there).
    const beside = (rows) => DRAWS.find((v) => {
        const { x, y } = place(rows, [FREE], [v]).at[0];
        return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => getExitAt(room(rows), x + dx, y + dy));
    });

    it('a try that doesn\'t fit every check stays as it was: the check keeps its tile, though it shuts the exit', () => {
        const v = beside(ONE_EXIT);
        const free = place(ONE_EXIT, [FREE], [v]).at[0];
        const many = Array.from({ length: 30 }, () => LOCKED);
        const { world, at, draws } = place(ONE_EXIT, many, [v, ...many.map(() => 0)]);
        expect(at.length).toBeLessThan(many.length);
        expect(draws).toBe(at.length);
        expect(at[0]).toEqual(free);
        expect(shut(world).length).toBeGreaterThan(0);
    });

    it('a room no lock shuts is placed once, as it was: a second placement starts only from a shut way out', () => {
        // The first placement alone reads the stream; a fresh `obstacleLib` per placement tells how many there were.
        const placements = (v, rule) => {
            const world = room(ONE_EXIT);
            let copies = 0;
            const lib = new Proxy({ ...world.obstacleLib }, { ownKeys: (t) => { copies++; return Reflect.ownKeys(t); } });
            world.obstacleLib = lib;
            placeFromRules(world, { location_rules: { check: rule }, rng: { next: () => v } });
            return copies;
        };
        for (const v of DRAWS) {
            const free = place(ONE_EXIT, [FREE], [v]).at[0];
            const kept = place(ONE_EXIT, [LOCKED], [v]).at[0];
            expect(placements(v, FREE)).toBe(1);
            expect(placements(v, LOCKED)).toBe(key(free) === key(kept) ? 1 : 2);
        }
    });

    it('a second placement leaves one lock and one item a check, and later draws where they were', () => {
        const v = beside(LAST_TWO);
        let seconds = 0;
        for (const w of DRAWS) {
            const plain = place(LAST_TWO, [FREE, FREE], [v, w]);
            const { world, at, draws } = place(LAST_TWO, [LOCKED, LOCKED], [v, w]);
            expect(draws).toBe(plain.draws);
            expect([...world.items.keys()].sort()).toEqual(at.map(key).sort());
            expect([...world.obstacles.keys()].sort()).toEqual(at.map(key).sort());
            for (const p of at) expect(world.obstacleLib[getObstacle(world, p.x, p.y)].clear_rule).toEqual(LOCKED);
            if (key(at[0]) !== key(plain.at[0]) || key(at[1]) !== key(plain.at[1])) seconds++;
        }
        expect(seconds).toBeGreaterThan(0);
    });

    it('in a second placement a free check may still take a last free tile, and a lock that shuts nothing keeps its own', () => {
        const single = new Map(DRAWS.map((v) => [v, { free: key(place(TWO_APART, [FREE], [v]).at[0]), kept: key(place(TWO_APART, [LOCKED], [v]).at[0]) }]));
        const isLast = (p) => key(p) === '1,1' || key(p) === '3,1';
        let freeOnLast = 0;
        let keptBefore = 0;
        for (const v of DRAWS) for (const w of DRAWS) {
            const moved = single.get(v).free !== single.get(v).kept;
            if (moved && isLast(place(TWO_APART, [LOCKED, FREE], [v, w]).at[1])) freeOnLast++;
            if (moved) continue;
            const { at } = place(TWO_APART, [LOCKED, LOCKED], [v, w]);
            expect(key(at[0])).toBe(single.get(v).free);
            if (isLast(place(TWO_APART, [LOCKED, FREE], [v, w]).at[1])) keptBefore++; // the same draws, the second one locked: a second placement
        }
        expect(freeOnLast).toBeGreaterThan(0);
        expect(keptBefore).toBeGreaterThan(0);
    });

    it('when the second placement doesn\'t fit, the first is returned whole: every check placed, the exit shut', () => {
        let kept = 0;
        const checks = Array.from({ length: 4 }, () => LOCKED);
        for (let seed = 1; seed <= 400; seed++) {
            const rng = createRng(seed);
            const { world, at, draws } = place(BOXED, checks, checks.map(() => rng.next()));
            // Only the first placement reads the stream: a number a check means that it fitted every check.
            if (draws < checks.length) continue;
            expect(at).toHaveLength(checks.length);
            expect([...world.items.keys()].sort()).toEqual(at.map(key).sort());
            expect([...world.obstacles.keys()].sort()).toEqual(at.map(key).sort());
            if (shut(world).length) kept++;
        }
        expect(kept).toBeGreaterThan(0);
    });

    it('generated rooms with many exits: no exit is shut, and walls and exits are the core\'s own', () => {
        let whole = 0;
        for (let seed = 1; seed <= 100; seed++) {
            const build = () => generateRegionCore({
                region_id: 'r', size: { width: 14, height: 12 }, entrances: [],
                exits: Array.from({ length: 30 }, (_, i) => ({ exit_id: `e${i}` })), rng: createRng(seed),
            }).world;
            const world = build();
            const bare = build();
            const open = new Set([...bare.exits.values()].filter((p) => canStepOffAndOn(bare, p)).map(key));
            const { placed_locations: placed } = placeFromRules(world, {
                location_rules: Object.fromEntries(Array.from({ length: 2 }, (_, i) => [`check_${i}`, LOCKED])),
                rng: createRng(seed + 1000),
            });
            // Exits only, and two locks: in these one-corridor rooms locks box the entrance in, and with more of them the
            // second placement often doesn't fit (the row above).
            // A room that doesn't fit every check is no room: the pipeline builds it again.
            if (placed.length === 2) {
                whole++;
                expect([...world.exits.values()].filter((p) => open.has(key(p)) && !canStepOffAndOn(world, p)), `seed ${seed}`).toEqual([]);
            }
            expect([...world.tiles]).toEqual([...bare.tiles]);
            expect([...world.exits.values()].map(key)).toEqual([...bare.exits.values()].map(key));
        }
        expect(whole).toBeGreaterThan(50);
    });
});
