/**
 * A locked check never takes the last free tile beside a way out (⚖ the maintainer 2026-12-22): it goes to the next
 * tile that shuts none. Walls, exits and the random draws stay as they were, and a free check may lie anywhere.
 *
 * "Shut" is asked of the engine's own `step` with nothing carried: can a player standing on the way out step onto a
 * tile that is no way out itself, and back?
 */
import { describe, it, expect } from 'vitest';

import { createRng } from '../shared/rng.js';
import {
    TILE_WALL, INPUTS, createWorld, createState, getExitAt, isExit, step, setTile, placeFromRules, generateRegionCore,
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

    it('generated rooms with many exits: no exit is shut, and walls and exits are the core\'s own', () => {
        for (let seed = 1; seed <= 40; seed++) {
            const build = () => generateRegionCore({
                region_id: 'r', size: { width: 14, height: 12 }, entrances: [],
                exits: Array.from({ length: 30 }, (_, i) => ({ exit_id: `e${i}` })), rng: createRng(seed),
            }).world;
            const world = build();
            const bare = build();
            const open = new Set([...bare.exits.values()].filter((p) => canStepOffAndOn(bare, p)).map(key));
            placeFromRules(world, {
                location_rules: Object.fromEntries(Array.from({ length: 4 }, (_, i) => [`check_${i}`, LOCKED])),
                rng: createRng(seed + 1000),
            });
            // Exits only: in these one-corridor rooms earlier locks can box the entrance in until its last free tile is
            // the only one left, and then the drawn tile stands (the row above).
            expect([...world.exits.values()].filter((p) => open.has(key(p)) && !canStepOffAndOn(world, p)), `seed ${seed}`).toEqual([]);
            expect([...world.tiles]).toEqual([...bare.tiles]);
            expect([...world.exits.values()].map(key)).toEqual([...bare.exits.values()].map(key));
        }
    });
});
