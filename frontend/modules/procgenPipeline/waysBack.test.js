/**
 * Locks on the exits back of a top-down maze world, and a way back for every entrance (`waysBack.js`).
 * The world of most rows: `twoWaysIn` (waysBack.fixture.js), a Cellar entered by a gate (Red Key) and a hatch (Blue Key).
 */
import { describe, expect, it } from 'vitest';
import '../mazeRoom/mazeRoomLibrary.js';
import '../textAdventureSubstrateWrapper/textAdventureSubstrateWrapperLibrary.js';
import { buildRulesJson, deserializeGrid, serializeGrid, finalizeTopDown, getRegionExits, rebuildEnvelopeFromRulesJson } from './procgenPipelineEngine.js';
import { createState, createWorld, getExitAt, INPUT_E, INPUT_N, INPUT_S, setTile, step, TILE_WALL } from '../mazeRoom/mazeRoomEngine.js';
import { mazeSpawn } from '../mazeRoom/mazeArrival.js';
import { addFreeRow, lockExit } from '../mazeRoom/mazeLibraryEntry.js';
import { HAZARD_LAW_MAX_AXIS, hazardLawAxis, hazardsBlock } from '../mazeRoom/mazeHazardLaw.js';
import { hazardReachCells, readableHazards } from '../mazeRoom/mazeHazardRule.js';
import { DEFAULT_OBSTACLES } from '../shared/procgen/library.js';
import { addWaysBack, MOST_ROWS } from './waysBack.js';
import { BLUE, builtLayout, compiled, PLAYED, RED, topDownWorld, twoWaysIn } from './waysBack.fixture.js';

const FREE = { rule: 'True_' };
const reach = (region_name) => ({ rule: 'CanReachRegion', args: { region_name } });
const exitsOf = (world, room) => world.regions[1][room].exits;
const payload = (world, room) => world.preset_sidecars[1][room].playable_payload;
/** The rule that shuts an exit on the floor of its room, or null. */
const lockOn = (world, room, exitName) => {
    const { exits, obstacles, obstacleLib } = payload(world, room);
    const { x, y } = exits.find((e) => e.exitName === exitName);
    const there = obstacles.find((o) => o.x === x && o.y === y);
    return there ? obstacleLib[there.id].clear_rule : null;
};
const back = (world, room, to) => exitsOf(world, room).filter((e) => e.connected_region === to);
const everyExit = (grid) => grid.allRegions().map((r) => [r.region_id, [...getRegionExits(r).values()].map((x) => ({ ...x }))]);

describe('a room entered two ways', () => {
    const world = topDownWorld(twoWaysIn());

    it('the exit back of the first entrance has its rule as a lock on the floor', () => {
        const [first, ...more] = back(world, 'Cellar', 'Yard');
        expect(more).toEqual([]);
        expect(first.access_rule).toEqual(RED);
        expect(lockOn(world, 'Cellar', first.name)).toEqual(RED);
    });

    it('the other entrance gets a way back: its own rule AND the room it leads to counts as reachable, in logic and on the floor', () => {
        const [way, ...more] = back(world, 'Cellar', 'Shed');
        expect(more).toEqual([]);
        expect(way.access_rule).toEqual({ rule: 'And', children: [BLUE, reach('Shed')] });
        expect(lockOn(world, 'Cellar', way.name)).toEqual(way.access_rule);
    });

    it('the two are each other\'s arrival: in by the hatch is at the way back, and back is at the hatch', () => {
        const hatch = payload(world, 'Shed').exits.find((e) => e.exitName === 'hatch');
        const way = payload(world, 'Cellar').exits.find((e) => e.targetRegion === 'Shed');
        expect([hatch.targetExitId, way.targetExitId]).toEqual([way.exit_id, hatch.exit_id]);
        expect(way.isBackExit).toBe(false);
    });

    it('a free entrance: the way back asks only that the room counts as reachable', () => {
        const free = topDownWorld(twoWaysIn({ hatch: FREE, gate: RED }));
        const ways = ['Shed', 'Yard'].flatMap((to) => back(free, 'Cellar', to).map((e) => e.access_rule));
        expect(ways).toContainEqual(reach('Shed'));
    });

    it('an entrance that surely holds what an exit back asks gets none', () => {
        const source = twoWaysIn();
        source.regions[1].Cellar.exits.push({ name: 'stairs', connected_region: 'Shed', access_rule: BLUE });
        const stairs = topDownWorld(source);
        expect(back(stairs, 'Cellar', 'Shed').map((e) => e.name)).toEqual(['stairs']);
    });

    it('two entrances from one room with different rules get one each', () => {
        const source = twoWaysIn();
        const lamp = { rule: 'Has', args: { item_name: 'Lamp' } };
        source.regions[1].Shed.exits.push({ name: 'chute', connected_region: 'Cellar', access_rule: lamp });
        expect(back(topDownWorld(source), 'Cellar', 'Shed').map((e) => e.access_rule))
            .toEqual([BLUE, lamp].map((rule) => ({ rule: 'And', children: [rule, reach('Shed')] })));
    });

    it('an exit back the entrance does not surely open is not enough', () => {
        const source = twoWaysIn();
        source.regions[1].Cellar.exits.push({ name: 'stairs', connected_region: 'Shed', access_rule: { rule: 'Has', args: { item_name: 'Lamp' } } });
        expect(back(topDownWorld(source), 'Cellar', 'Shed')).toHaveLength(2);
    });
});

describe('what stays as it was', () => {
    it('a world whose exits back are all free is byte-equal to one without the step', () => {
        const source = twoWaysIn({ gate: FREE, hatch: FREE });
        expect(JSON.stringify(topDownWorld(source))).toBe(JSON.stringify(topDownWorld(source, { waysBack: false })));
    });

    it('a world of text rooms alone too: nothing there has a floor to lock', () => {
        const source = twoWaysIn();
        const text = { substrateByRegion: Object.fromEntries(['Yard', 'Shed', 'Cellar'].map((n) => [n, 'text_adventure'])) };
        expect(JSON.stringify(topDownWorld(source, text))).toBe(JSON.stringify(topDownWorld(source, { ...text, waysBack: false })));
    });

    it('every exit, place, item and floor cell of the world without the step is there with it', () => {
        const [with_, without] = [topDownWorld(twoWaysIn()), topDownWorld(twoWaysIn(), { waysBack: false })];
        for (const [name, room] of Object.entries(without.regions[1])) {
            expect(with_.regions[1][name].locations).toEqual(room.locations);
            expect(exitsOf(with_, name)).toEqual(expect.arrayContaining(room.exits));
            if (!without.preset_sidecars[1][name]) continue;
            const [a, b] = [payload(with_, name), payload(without, name)];
            expect([a.tiles, a.items, a.width, a.height]).toEqual([b.tiles, b.items, b.width, b.height]);
        }
    });
});

describe('a text room in a world with a maze lock', () => {
    it('gets its way back as an exit with the rule', () => {
        const world = topDownWorld(
            (() => {
                const source = twoWaysIn();
                // The Attic, a text room, is entered from the Yard and from the Cellar.
                source.regions[1].Attic = { name: 'Attic', exits: [], locations: [] };
                source.regions[1].Yard.exits.push({ name: 'ladder', connected_region: 'Attic', access_rule: FREE });
                source.regions[1].Cellar.exits.push({ name: 'lift', connected_region: 'Attic', access_rule: BLUE });
                return source;
            })(),
            { substrateByRegion: { Yard: 'maze', Shed: 'maze', Cellar: 'maze', Attic: 'text_adventure' } },
        );
        expect(world.preset_sidecars[1].Attic.substrate).toBe('text_adventure');
        const rule = { rule: 'And', children: [BLUE, reach('Cellar')] };
        expect(back(world, 'Attic', 'Cellar').map((e) => e.access_rule)).toEqual([rule]);
        expect(payload(world, 'Attic').exits.filter((e) => e.targetRegion === 'Cellar')).toHaveLength(1);
    });
});

describe('the step on an envelope saved and loaded between the steps', () => {
    it('gives the same world, and one teleporter entry per exit that needs one', () => {
        const source = twoWaysIn();
        const layout = builtLayout(source);
        const later = { ...layout, grid: deserializeGrid(JSON.parse(JSON.stringify(serializeGrid(layout.grid)))) };
        const world = JSON.stringify(compiled(source, layout, finalizeTopDown(layout)));
        expect(JSON.stringify(compiled(source, later, finalizeTopDown(later)))).toBe(world);
        for (const grid of [layout.grid, later.grid]) {
            const jumps = grid.allRegions().flatMap((r) => [...getRegionExits(r).values()].filter((x) => x.isTeleporter && !x.isBackExit));
            expect(grid.teleporters.size).toBe(jumps.length);
        }
    });
});

describe('the step a second time adds nothing', () => {
    const source = twoWaysIn();
    // Two entrances from one room with one rule share a way back.
    source.regions[1].Shed.exits.push({ name: 'chute', connected_region: 'Cellar', access_rule: BLUE });

    // Several, with a Loft behind the Shed: so rooms with a way back between them also lie side by side.
    it.each([1, 2, 3, 7, 8, 9])('on the same layout (seed %i)', (seed) => {
        const loft = structuredClone(source);
        loft.regions[1].Loft = { name: 'Loft', exits: [{ name: 'trapdoor', connected_region: 'Cellar', access_rule: BLUE }], locations: [] };
        loft.regions[1].Shed.exits.push({ name: 'stairs', connected_region: 'Loft', access_rule: FREE });
        const layout = builtLayout(loft, { seed, gridDims: { width: 2, height: 2 } });
        const first = finalizeTopDown(layout);
        expect(first.stats.waysBack.added).toBe(2);
        const before = everyExit(layout.grid);
        const world = JSON.stringify(compiled(loft, layout, first));
        const again = finalizeTopDown(layout);
        expect(again.stats.waysBack).toEqual({ locks: 0, added: 0, rows: 0, unfit: [] });
        expect(everyExit(layout.grid)).toEqual(before);
        expect(JSON.stringify(compiled(loft, layout, again))).toBe(world);
    });

    it('on its rooms saved and loaded', () => {
        const layout = builtLayout(source, { sphereLog: PLAYED });
        const done = finalizeTopDown(layout);
        const saved = JSON.parse(JSON.stringify(compiled(source, layout, done)));
        const loaded = rebuildEnvelopeFromRulesJson(saved);
        for (const region of layout.grid.allRegions()) {
            const twin = loaded.grow.grid.allRegions().find((r) => r.region_id === region.region_id);
            Object.assign(region, { playable_payload: twin.playable_payload, extracted_rules: twin.extracted_rules, exits: twin.exits });
        }
        const before = everyExit(layout.grid);
        const again = finalizeTopDown(layout);
        expect(again.stats.waysBack).toEqual({ locks: 0, added: 0, rows: 0, unfit: [] });
        expect(everyExit(layout.grid)).toEqual(before);
    });

    it('saved, loaded and compiled again: the same exits with the same rules', () => {
        const saved = JSON.parse(JSON.stringify(topDownWorld(source, { sphereLog: PLAYED })));
        const env = rebuildEnvelopeFromRulesJson(saved);
        const twice = buildRulesJson(env.grow.grid, { startCell: env.startCell, seed: 1, assumeBidirectional: true });
        for (const name of ['Yard', 'Shed', 'Cellar']) {
            const plain = (w) => exitsOf(w, name).map((e) => [e.name, e.connected_region, e.access_rule]);
            expect(plain(twice)).toEqual(plain(saved));
            expect(payload(twice, name).exits).toEqual(payload(saved, name).exits);
        }
    });

    it('a world made from its own output has no exit more', () => {
        const once = topDownWorld(source);
        const twice = topDownWorld(JSON.parse(JSON.stringify(once)));
        for (const name of ['Yard', 'Shed', 'Cellar']) {
            expect(exitsOf(twice, name).map((e) => e.name).sort()).toEqual(exitsOf(once, name).map((e) => e.name).sort());
        }
    });
});

describe('a row of free floor for a room cut in parts', () => {
    /** The Cellar as drawn, entered from the Yard at its exit back (Red Key) and by `ways` from rooms of their own (Blue Key). */
    const cellar = (rows, { ways = 0, hazard = null } = {}) => {
        const world = createWorld(rows[0].length, rows.length, {
            entrance: { x: 0, y: 0 },
            exits: [{ exit_id: 'Yard', x: 0, y: 0, side: 'N', exitName: 'Yard', targetRegion: 'Yard', targetExitId: 'gate', isBackExit: true }],
        });
        world.obstacleLib = { shut: { ...DEFAULT_OBSTACLES.logic_gate, id: 'shut', clear_set_type: 'rule', clear_rule: BLUE } };
        rows.forEach((row, y) => [...row].forEach((c, x) => {
            if (c === '#') setTile(world, x, y, TILE_WALL);
            if (c === 'L') world.obstacles.set(`${x},${y}`, 'shut');
            if (c === 'i') world.items.set(`${x},${y}`, 'Lamp');
            if (c === 'E') world.exits.set('cave', { exit_id: 'cave', x, y, side: 'S', exitName: 'cave', targetRegion: 'Cave', targetExitId: null });
        }));
        if (hazard) world.hazards = [{ shape: 'linear', length: hazard.length, tiles: hazard, cycleLength: 2 * (hazard.length - 1), phase: 0 }];
        const others = Array.from({ length: ways }, (_, i) => `Shed ${i + 1}`);
        const plain = (name, exits) => [name, { region_id: name, playable_payload: createWorld(4, 4, { exits: exits.map((e, i) => ({ exit_id: e.name, x: i, y: 0, targetRegion: e.connected_region })) }), extracted_rules: { exits: [] } }];
        const sourceRegions = {
            Yard: { exits: [{ name: 'gate', connected_region: 'Cellar', access_rule: RED }, ...others.map((n) => ({ name: `to ${n}`, connected_region: n, access_rule: FREE }))] },
            Cellar: { exits: [] },
            ...Object.fromEntries(others.map((n) => [n, { exits: [{ name: 'hatch', connected_region: 'Cellar', access_rule: BLUE }] }])),
        };
        const regions = new Map([
            plain('Yard', [{ name: 'gate', connected_region: 'Cellar' }]),
            ...others.map((n) => plain(n, sourceRegions[n].exits)),
            ['Cellar', { region_id: 'Cellar', playable_payload: world, extracted_rules: { exits: [] } }],
        ]);
        const step = () => addWaysBack({
            start: 'Yard',
            sourceRegions,
            regions,
            exitsOf: (r) => r.playable_payload.exits,
            entranceOf: (r) => r.playable_payload.entrance,
            link: () => {},
            hooksOf: (r) => (r.region_id === 'Cellar' ? { lockExit, addFreeRow, hazardsBlock, takesExit: true } : { takesExit: false }),
        });
        return { world, step, floor: () => Array.from({ length: world.height }, (_, y) => [...world.tiles.slice(y * world.width, (y + 1) * world.width)].join('')) };
    };

    it('the place behind the locks gets a way round them; everything there keeps its cell; once', () => {
        const { world, step, floor } = cellar(['..L.i', '..L..']);
        const things = JSON.stringify([[...world.items], [...world.exits.values()].map((e) => [e.x, e.y])]);
        expect(step()).toMatchObject({ rows: 1, unfit: [] });
        expect(floor()).toEqual(['00000', '00000', '00000']);
        expect(JSON.stringify([[...world.items], [...world.exits.values()].map((e) => [e.x, e.y])])).toBe(things);
        expect(step()).toEqual({ locks: 0, added: 0, rows: 0, unfit: [] });
        expect(world.height).toBe(3);
    });

    it('an exit on the old bottom border still leads out, also from the new row, and whoever comes in by it can walk on', () => {
        const { world, step: repair } = cellar(['..L.i', '.EL..']);
        expect(repair()).toMatchObject({ rows: 1 });
        const cave = world.exits.get('cave');
        expect([cave.x, cave.y, world.height]).toEqual([1, 1, 3]);
        const walks = [[INPUT_N, 0, 1], [INPUT_S, 0, -1], [INPUT_E, -1, 0]]; // the lock is on the fourth side
        for (const [input, dx, dy] of walks) {
            const beside = { ...createState(world), player_pos: { x: cave.x + dx, y: cave.y + dy } };
            const { x, y } = step(world, beside, input, new Map()).player_pos;
            expect(getExitAt(world, x, y)?.exit_id).toBe('cave');
        }
        const { spawnAt } = mazeSpawn(world, { exit_id: 'cave' }, 'Cellar');
        expect(spawnAt).toEqual({ x: cave.x, y: cave.y });
        const inside = { ...createState(world), player_pos: { ...spawnAt } };
        expect(step(world, inside, INPUT_S, new Map()).player_pos).toMatchObject({ x: cave.x, y: 2 });
    });

    it('a room without closed parts gets none', () => {
        const { world, step } = cellar(['....i', '.....']);
        expect(step()).toMatchObject({ rows: 0 });
        expect(world.height).toBe(2);
    });

    it('a row that opens nothing is taken away again', () => {
        const { world, step, floor } = cellar(['..Li', '...#']);
        const before = floor();
        expect(step()).toMatchObject({ rows: 0 });
        expect(floor()).toEqual(before);
        expect(world.height).toBe(2);
    });

    it('a way back that fits nowhere gets a row, and a room no more than the bound', () => {
        const { world, step } = cellar(['.i', '.L'], { ways: MOST_ROWS + 1 });
        const done = step();
        expect(done).toMatchObject({ rows: MOST_ROWS, added: MOST_ROWS });
        expect(done.unfit).toHaveLength(1);
        expect(world.height).toBe(2 + MOST_ROWS);
    });

    describe('with a moving hazard', () => {
        const wayOf = (world) => { const { x, y } = world.exits.get('Shed 1'); return { x, y }; };
        const row = (y, from, to) => Array.from({ length: to - from + 1 }, (_, i) => ({ x: from + i, y }));
        /** By the engine's own steps, hazards moving: from the way back to the first exit, and with both keys back again. */
        const passes = (world) => {
            const { hazards } = readableHazards(world);
            const open = { ...world, obstacles: new Map() };
            const [there, home] = [wayOf(world), { x: 0, y: 0 }];
            return [[there, home], [home, there]].map(([a, b]) => hazardReachCells(open, a, new Set(), hazards).cells.has(`${b.x},${b.y}`));
        };

        it('the way back is never on its path', () => {
            const rows = ['.....', '.....', '.....'];
            const free = cellar(rows, { ways: 1 });
            free.step();
            const at = wayOf(free.world);
            const hazard = row(at.y, ...(at.x > 0 ? [at.x - 1, at.x] : [0, 1]));
            const { world, step } = cellar(rows, { ways: 1, hazard });
            expect(step()).toMatchObject({ added: 1, rows: 0, unfit: [] });
            expect(hazard).not.toContainEqual(wayOf(world));
            expect(passes(world)).toEqual([true, true]);
        });

        it('nor behind it, where whoever arrives could not get out', () => {
            const rows = ['.....', '#.###'];
            const free = cellar(rows, { ways: 1 });
            free.step();
            expect(wayOf(free.world)).toEqual({ x: 4, y: 0 });
            const { world, step } = cellar(rows, { ways: 1, hazard: row(0, 2, 3) });
            expect(step()).toMatchObject({ added: 1, rows: 0, unfit: [] });
            expect(passes(world)).toEqual([true, true]);
        });

        it('nor there in a room whose exits ask for more things than the hazard law counts: a lock on an exit is in nobody\'s way', () => {
            const wide = (row) => row.padEnd(2 * HAZARD_LAW_MAX_AXIS + 3, '#');
            const { world, step } = cellar([wide('.....'), wide('#.###'), wide(''), wide('').replace(/##/g, '.#'), wide('')], { ways: 1, hazard: row(0, 2, 3) });
            for (let i = 0; i <= HAZARD_LAW_MAX_AXIS; i += 1) {
                world.exits.set(`door ${i}`, { exit_id: `door ${i}`, x: 2 * i, y: 3, side: 'S', exitName: `door ${i}`, targetRegion: 'Cave', targetExitId: null });
                world.obstacleLib[`lock ${i}`] = { ...world.obstacleLib.shut, id: `lock ${i}`, clear_rule: { rule: 'Has', args: { item_name: `Pass ${i}` } } };
                world.obstacles.set(`${2 * i},3`, `lock ${i}`);
            }
            expect(hazardLawAxis(world).size).toBe(HAZARD_LAW_MAX_AXIS + 1);
            expect(step()).toMatchObject({ added: 1, rows: 0, unfit: [] });
            expect(wayOf(world)).not.toEqual({ x: 4, y: 0 });
            expect(passes(world)).toEqual([true, true]);
        });

        it('a room whose hazard shut a place off before gets its way back all the same, off the path, and no row', () => {
            const hazard = row(0, 2, 3);
            const { world, step } = cellar(['....i', '..###'], { ways: 1, hazard });
            expect(hazardsBlock(world)).toBe(true);
            expect(step()).toMatchObject({ added: 1, rows: 0, unfit: [] });
            expect(hazard).not.toContainEqual(wayOf(world));
        });

        it('a lock whose parts stand under `args` is shut in one case and open in the other, like any the law can\'t read', () => {
            const { world } = cellar(['.L..i', '.###.', '.....'], { hazard: row(2, 1, 2) });
            world.obstacleLib.shut.clear_rule = { rule: 'And', args: { rules: [RED, BLUE] } };
            expect(hazardsBlock(world)).toBe(true); // shut, the only way round is the hazard's
            world.obstacles.clear();
            expect(hazardsBlock(world)).toBe(false);
            const { world: behind } = cellar(['.L..i', '#####'], { hazard: row(0, 2, 3) });
            behind.obstacleLib.shut.clear_rule = { rule: 'And', args: { rules: [RED, BLUE] } };
            expect(hazardsBlock(behind)).toBe(true); // open, the way to the place is the hazard's
        });

        it('a room with no such cell gets a row, and keeps its hazard', () => {
            expect(cellar(['..', 'i.'], { ways: 1 }).step()).toMatchObject({ added: 1, rows: 0 });
            const hazard = [{ x: 1, y: 0 }, { x: 1, y: 1 }];
            const { world, step } = cellar(['..', 'i.'], { ways: 1, hazard });
            expect(step()).toMatchObject({ added: 1, rows: 1, unfit: [] });
            expect(world.hazards.map((h) => h.tiles)).toEqual([hazard]);
            expect(passes(world)).toEqual([true, true]);
        });
    });
});
