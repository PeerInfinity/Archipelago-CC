/** play-seedling-maze-whole-game — which world is which mode, the shuffled items' maze world, the result. The page is not driven here. */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { mazeResult } from './play-seedling-maze-whole-game.mjs';
import { MAZE_RULES, mazeModeOf, mazeWithItemsOf, placesByName } from './playthroughMazeWorlds.js';

const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const maze = read(MAZE_RULES);
const playthrough = read(join(resolve(import.meta.dirname, '../..'), 'frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json'));
const names = [...placesByName(maze).keys()];
/** `rules` with the items of its first two places that hold different ones exchanged. */
function swapped(rules) {
    const out = structuredClone(rules);
    const rows = [...placesByName(out).values()];
    const a = rows[0];
    const b = rows.find((r) => r.item.name !== a.item.name);
    [a.item, b.item] = [b.item, a.item];
    return { out, moved: [a.name, b.name] };
}

describe('the maze world with another seed\'s items', () => {
    it('the original seed\'s items give the committed maze world back, its sphere log included', () => {
        expect(mazeWithItemsOf(maze, playthrough)).toEqual(maze);
    });
    it('only the places\' items and the sphere log move, and the input is not touched', () => {
        const before = JSON.stringify(maze);
        const { out, moved } = swapped(playthrough);
        const world = mazeWithItemsOf(maze, out);
        expect(JSON.stringify(maze)).toBe(before);
        const now = placesByName(world);
        expect(names.filter((n) => now.get(n).item.name !== placesByName(maze).get(n).item.name).sort()).toEqual([...moved].sort());
        for (const n of names) now.get(n).item = placesByName(maze).get(n).item;
        expect({ ...world, sphere_log: null }).toEqual({ ...maze, sphere_log: null });
    });
    it('refused: other places, another pool, another rule', () => {
        const edit = (f) => { const d = structuredClone(playthrough); f([...placesByName(d).values()][0]); return d; };
        expect(() => mazeWithItemsOf(maze, edit((l) => { l.name = 'Elsewhere'; }))).toThrow(/not the same places/);
        expect(() => mazeWithItemsOf(maze, edit((l) => { l.item.name = 'Nothing'; }))).toThrow(/not the same items/);
        expect(() => mazeWithItemsOf(maze, edit((l) => { l.access_rule = { rule: 'False_' }; }))).toThrow(/not the same rules/);
        // the same rule in the words a generated seed uses is no difference
        const own = edit((l) => { l.access_rule = { rule: 'And', children: [l.access_rule] }; });
        expect(() => mazeWithItemsOf(maze, own)).not.toThrow();
    });
});

describe('the mode is read off the world', () => {
    const elsewhere = (rules) => {
        const out = structuredClone(rules);
        const [a, b] = Object.values(out.regions['1']).filter((r) => r.exits.length > 0).slice(1, 3).map((r) => r.exits[0]);
        expect(a.connected_region).not.toBe(b.connected_region);
        [a.connected_region, b.connected_region] = [b.connected_region, a.connected_region];
        return out;
    };
    it('committed, items moved, ways moved, both: each a mode the result file takes', () => {
        const items = swapped(maze).out;
        expect([maze, items, elsewhere(maze), elsewhere(items)].map((w) => mazeModeOf(w, maze))).toEqual(['maze', 'maze-items', 'maze-er', 'maze-items-er']);
        const hows = ['maze', 'maze-items', 'maze-er', 'maze-items-er'].map((mode) => {
            const row = mazeResult({ checked: [], status: 'x', region: null }, { mode, places: names, seed: 2 });
            expect(row.mode).toBe(mode);
            return row.how;
        });
        expect(new Set(hows).size).toBe(hows.length);
    });
});

describe('the result', () => {
    const at = new Date('2026-12-28T00:00:00Z');
    it('counts places only; all of them is finished', () => {
        const all = mazeResult({ checked: [...names, 'an event'], status: 'finished — 48 locations visited', region: 'level_71' }, { mode: 'maze', places: names, seed: 1, seconds: 51.4, at });
        expect(all).toMatchObject({ seconds: 51, mode: 'maze', reached: names.length, total: names.length, finished: true });
        expect(all).not.toHaveProperty('stopped');
        const some = mazeResult({ checked: names.slice(0, 3), region: 'level_84__r2c4',
            status: 'error: level_84__r2c4: the bot cannot walk to exit "level_84__r2c4 -> level_85" — walkToTile: no path' }, { mode: 'maze-er', places: names, seed: 1, note: 'cloud session', at });
        expect(some).toMatchObject({ reached: 3, finished: false, stopped: 'level 84, way out to level 85' });
        expect(some.how).toMatch(/^cloud session, .*original items, stairs shuffled/);
    });
});
