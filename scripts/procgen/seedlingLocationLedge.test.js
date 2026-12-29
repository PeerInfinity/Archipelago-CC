/**
 * ⛓ feather-ledge1 (⚖ the maintainer 2026-12-29) — a location that cannot get back to the part it is bound to is a part of its
 * own (`locationLedges`, make-seedling-playthrough-rules.mjs). Made-up levels for the general rule, then Level 89 in the
 * committed files: the Feather's water between two waterfalls.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeRegion } from '../../frontend/modules/procgenPipeline/regionAtlasAnalyzer.js';
import { TILE_FLOOR, createState, step } from '../../frontend/modules/mazeRoom/mazeRoomEngine.js';
import { S20_FEATURES, packS9, playthroughRules, sharedDifferential } from '../../frontend/modules/nesRom/sharedWorld.harness.testkit.js';
import { levelRules } from '../../frontend/modules/nesRom/sharedWorld.testkit.js';
import {
    PLAYTHROUGH_MAP, locationLedges, playthroughAnalyzerOptionsFor, playthroughGridFor, walksBack,
} from './make-seedling-playthrough-rules.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(repoRoot, p), 'utf8'));
const options = { conditionKey: (c) => c, resolveCondition: (c) => ({ rule: 'Has', args: { item_name: c } }) };

/**
 * A made-up level from a picture: `.` dry, `#` wall, `~` water (swim), `L` water with the location, `v` a fall (moving N
 * needs `climb`), `|` a fall whose climb needs only `swim`, `K` a location on dry floor.
 */
function level(...rows) {
    const cell = (ch) => ({
        kind: { '.': 'open', K: 'open', '#': 'wall', '~': 'gated', L: 'gated', v: 'directional', '|': 'directional' }[ch],
        conditions: ch === '~' || ch === 'L' ? ['swim'] : [],
        faces: {}, manual: [], labels: [],
        dirs: ch === 'v' ? { N: ['climb'] } : ch === '|' ? { N: ['swim'] } : {},
    });
    const width = rows[0].length;
    const locations = [];
    rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === 'L' || ch === 'K') locations.push({ name: `at ${x},${y}`, tile: [x, y] }); }));
    return { grid: { width, height: rows.length, cells: rows.flatMap((r) => [...r].map(cell)) }, region: { region_id: 'made_up', exits: [], locations } };
}
const ledgesOf = ({ grid, region }) => locationLedges(region, grid, options);

describe('locationLedges — made-up levels', () => {
    it('a one-way drop: the location is a ledge, bound from above for a swim', () => {
        expect(ledgesOf(level('...', '#~#', '#v#', '#L#', '#v#', '#~#', '...')))
            .toEqual([{ location: 'at 1,3', tiles: [[1, 3]], from: 'r0c0', way: ['swim'] }]);
    });

    it('the ledge takes the joined cells of the same water, and no fall', () => {
        const [ledge] = ledgesOf(level('.....', '##~##', '##v##', '#~L~#', '##v##', '##~##', '.....'));
        expect(ledge.tiles).toEqual([[1, 3], [2, 3], [3, 3]]);
    });

    it('a way back at the same cost, no fall between: no ledge', () => {
        expect(ledgesOf(level('...', '#~#', '#L#', '###'))).toEqual([]);
    });

    it('a drop whose way back costs what the way in costs: no ledge', () => {
        expect(ledgesOf(level('...', '#~#', '#|#', '#L#', '###'))).toEqual([]);
    });

    it('a way back round the drop: no ledge', () => {
        expect(ledgesOf(level('....', '#~~#', '#v~#', '#L~#', '####'))).toEqual([]);
    });

    it('a location on dry floor is never one', () => {
        expect(ledgesOf(level('...', '#v#', '.K.'))).toEqual([]);
    });

    it('a ledge beside dry floor of another part refuses by name', () => {
        const l = level('...', '#~#', '#v#', '#L.', '###');
        l.grid.cells[3 * 3 + 1].faces = { E: null };
        expect(() => ledgesOf(l)).toThrow(/made_up: the ledge of "at 1,3" touches the walkable tile \[2,3\]/);
    });

    it('the lifted cell keeps its water: the analyzer charges the swim to step onto it, from above and from below', () => {
        const { grid, region } = level('...', '#~#', '#v#', '#L#', '#v#', '#~#', '...');
        grid.cells[3 * 3 + 1].kind = 'open';
        const { crossings } = analyzeRegion(region, grid, options);
        const ways = (from, to) => crossings.find((x) => x.from === from && x.to === to).conditionSets.map((s) => [...s.conditions].sort());
        expect(ways('r0c0', 'r3c1')).toEqual([['swim']]);
        expect(ways('r3c1', 'r0c0')).toEqual([['climb', 'swim']]);
        expect(ways('r3c1', 'r6c0')).toEqual([['swim']]);
        expect(ways('r6c0', 'r3c1')).toEqual([['climb', 'swim']]);
    });
});

describe('Level 89 in the committed files', () => {
    const FEATHER = 'Level 089 - Feather';
    const swim = (count) => ({ rule: 'Has', args: { item_name: 'Progressive Swim', ...(count > 1 ? { count } : {}) } });
    for (const world of ['seedling_playthrough', 'seedling_playthrough_maze', 'seedling_er']) {
        it(`${world}: the Feather lies free on a place of its own, one Swim down and two back up`, () => {
            const regions = read(`frontend/presets/${world}/AP_1/AP_1_rules.json`).regions['1'];
            const [[ledge, r]] = Object.entries(regions).filter(([, q]) => q.locations?.some((l) => l.name === FEATHER));
            expect(r.locations.map((l) => [l.name, l.access_rule ?? { rule: 'True_' }])).toEqual([[FEATHER, { rule: 'True_' }]]);
            const cost = (from, to) => regions[from].exits.find((e) => e.connected_region === to)?.access_rule;
            const [top, east, bottom] = ['level_89__r1c10', 'level_89__r1c15', 'level_89__r11c12'];
            expect(cost(top, ledge)).toEqual(swim(1));
            expect(cost(bottom, ledge)).toEqual(swim(2));
            expect(cost(ledge, bottom)).toEqual(swim(1));
            for (const up of [top, east]) expect(cost(ledge, up), up).toEqual(swim(2));
        });
    }

    // `walksBack` prices a step as the analyzer does, which keeps its own function to itself: here the two answer the same.
    it('from the ledge, `walksBack` gets to a part of the level exactly where the analyzer has a crossing for that price', () => {
        const map = PLAYTHROUGH_MAP.levels.find((l) => l.level === 89), grid = playthroughGridFor(map), options = playthroughAnalyzerOptionsFor(map);
        const region = read('frontend/modules/flashPanel/atlases/seedling-playthrough.json').regions.find((r) => r.region_id === 'level_89');
        const { components, crossings } = analyzeRegion(region, grid, options), key = options.conditionKey;
        const ledge = components.find((c) => c.id === 'r6c10'), others = components.filter((c) => c !== ledge);
        const all = [...new Set(crossings.flatMap((c) => c.conditionSets.flatMap((s) => s.conditions.map(key))))].sort();
        expect(all).toEqual(['flag:canSwim', 'flag:hasFeather']);
        const reached = (held) => others.map((c) => [c.id, walksBack(ledge.tiles[0], new Set(c.tiles.map(String)), ([x, y]) => grid.cells[y * grid.width + x], new Set(held), key)]);
        const crossed = (held) => others.map((c) => [c.id, crossings.some((x) => x.from === ledge.id && x.to === c.id
            && x.conditionSets.some((s) => s.conditions.every((q) => held.includes(key(q)))))]);
        for (const held of [[], [all[0]], [all[1]], all]) expect(reached(held), String(held)).toEqual(crossed(held));
        const swim = Object.fromEntries(reached([all[0]]));
        expect([swim.r1c10, swim.r1c15, swim.r11c12]).toEqual([false, false, true]);
    }, 60000);

    it('the maze keeps its water: no step onto the Feather\'s cell without a Swim, in the JS view and in the NES game', () => {
        const maze = levelRules(playthroughRules(), 'level_89');
        const packed = { ...packS9(maze, S20_FEATURES), rules: maze };
        const world = [...packed.input.rooms.values()].find((w) => [...w.itemLocationNames.values()].includes(FEATHER));
        const [x, y] = [...world.itemLocationNames].find(([, name]) => name === FEATHER)[0].split(',').map(Number);
        const onto = [['N', 0, 1], ['E', -1, 0], ['S', 0, -1], ['W', 1, 0]].filter(([, dx, dy]) => world.tiles[(y + dy) * world.width + x + dx] === TILE_FLOOR);
        expect(onto.map(([dir]) => dir)).toContain('S');
        for (const [dir, dx, dy] of onto) {
            const from = { ...createState(world), player_pos: { x: x + dx, y: y + dy } };
            const enters = (n) => step(world, from, dir, new Map(n ? [['Progressive Swim', n]] : [])) !== null;
            expect([enters(0), enters(1), enters(2)], `stepping ${dir}`).toEqual([false, dir !== 'N', true]);
        }
        // the NES game plays the same step, over every state and every number of Swims
        const { divergences, capped, n } = sharedDifferential(packed);
        expect(divergences).toEqual([]);
        expect(capped).toBe(false);
        expect(n.crossings).toBeGreaterThan(0);
    });
});
