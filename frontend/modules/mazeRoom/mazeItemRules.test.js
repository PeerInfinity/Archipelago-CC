/**
 * lab-item-rules (⚖ the maintainer 2026-12-23) — a rule typed on a marked item is exported like one typed on an exit: in a
 * set, a world and the all-maze download. Through the real `rulesJsonOf`, `worldSetBindings` and `compileRegionAtlas`;
 * what the player can reach in a finished room is asked of the engine's own `step`.
 *
 * ⛓ EVERY CLAIM NAMES ITS MUTANT.
 */
import { describe, expect, it } from 'vitest';

import { loadAtlasSchema, loadRulesSchema } from '../procgenCore/jsonSchemaFiles.js';
import { buildLevelSet } from '../seedlingDemo/levelSetExporter.js';
import { emptyLevel } from '../seedlingDemo/procgenLevel.js';
import { emptyOverlay as emptySeedlingOverlay } from '../seedlingDemo/seedlingSetOverlay.js';
import { reportOver } from '../procgenCore/setEditorCore.js';
import { emptyWorld } from '../procgenCore/worldDocument.js';
import { worldRecord } from '../procgenCore/worldSetAdapter.js';
import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { stampLibraryIdentity } from '../procgenPipeline/regionLibraryValidator.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';
import { hazardReachCells } from './mazeHazardRule.js';
import { oneRoomLibrary } from './mazeHandRule.fixtures.js';
import { MAZE_CONDITION_DEPS, deriveAtlasOf, deriveExportAtlas, emptyMazeOverlay, mazeGridFor, rulesJsonOf } from './mazeAtlasDerivation.js';
import { armOf, membersContextOf } from './mazeLibraryMembers.js';
import { mazeSetBindings, missingItemRows, worldAllMazeRulesJson } from './mazeSetLab.js';

const has = (item_name) => ({ rule: 'Has', args: { item_name } });
const key = (c) => `${c.x},${c.y}`;
const CORRIDOR = {
    width: 3, height: 3, tiles: [1, 1, 1, 0, 0, 0, 1, 1, 1], entrance: { x: 0, y: 1 },
    exits: [{ exit_id: 'out', x: 2, y: 1, side: 'E' }], obstacles: [], items: [], obstacleLib: {},
};
/** `W i . e . E`: exit west, the item, floor, the entrance, floor, exit east. */
const ROOM = {
    width: 6, height: 3, tiles: [1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1], entrance: { x: 3, y: 1 },
    exits: [{ exit_id: 'west', x: 0, y: 1, side: 'W' }, { exit_id: 'east', x: 5, y: 1, side: 'E' }],
    obstacles: [], items: [{ x: 1, y: 1, id: 'i' }], obstacleLib: {},
};
const LINE = (exit) => `the gate on check "loc0" stands in the way: exit "${exit}" now also asks for what opens it`;

/** The room as the first of a library, each exit linked to a corridor of its own; its items marked `loc0`, `loc1`… */
function setOf(room, rules = undefined) {
    const one = (id, payload) => oneRoomLibrary(id, payload).entries[0];
    const library = stampLibraryIdentity({ ...oneRoomLibrary('r', room), entries: [one('r', room), ...room.exits.map((_, i) => one(`n${i}`, CORRIDOR))] });
    const overlay = {
        ...emptyMazeOverlay(), start: 0,
        rooms: { 0: { locations: room.items.map((_, item) => ({ item, name: `loc${item}`, vanilla_item: `Y${item}` })), ...(rules ? { rules } : {}) } },
        links: room.exits.map((x, i) => ({ from: [i + 1, 'out'], to: [0, x.exit_id], one_way: false })),
    };
    return { library, overlay };
}
const ctx = membersContextOf({ atlasSchema: loadAtlasSchema(), rulesSchema: loadRulesSchema() });
/** The set as the one part of a world: its three doors. */
function worldOf({ library, overlay }) {
    const record = worldRecord(emptyWorld([{ id: 'mz', kind: 'region-library', overlay, substrate: 'maze', doc_id: library.library_id }]), { mz: library });
    const { session, deps, parts, bindings: b } = armOf(record, ctx);
    const mazeProjection = { ...MAZE_CONDITION_DEPS, gridFor: (r) => mazeGridFor(library.entries[r.map_ref].payload, { room: r.region_id }) };
    return {
        world: () => b.adapterFns.rulesJsonOf(session, deps, { compileRegionAtlas }),
        allMaze: () => worldAllMazeRulesJson(session, deps, { parts, compileRegionAtlas, gameName: 'w', mazeProjection }),
        atlas: () => b.adapterFns.deriveAtlasOf(record, deps).atlas,
        report: () => {
            const report = reportOver({ session, deps, adapterFns: b.adapterFns, document: b.document, ruleKeys: b.ruleKeys, compileRegionAtlas });
            return { ...report, extra: b.reportRows(record, report) };
        },
    };
}
const setFile = (set) => rulesJsonOf({ record: () => set }, {}, { compileRegionAtlas });
/** Every exit's and check's rule in a file, by the region's own id (a world puts its part's id in front). */
const rulesIn = (rules) => Object.fromEntries(Object.entries(rules.regions['1']).flatMap(([region, r]) => [...(r.exits ?? []), ...(r.locations ?? [])]
    .map((t) => [`${region} / ${t.name}`, t.access_rule])));
/** The finished first room: exit rules by the cell they stand on, the checks' rules, the payload. */
function finished(rules) {
    const id = Object.keys(rules.regions['1']).find((k) => k === 'r' || k.endsWith('.r'));
    const [region, payload] = [rules.regions['1'][id], rules.preset_sidecars['1'][id].playable_payload];
    const cells = new Map(payload.items.map((it) => [it.locationName, key(it)]));
    return {
        payload,
        goals: [...region.exits.map((e) => [key(payload.exits.find((x) => x.exitName === e.name)), e.access_rule]), ...region.locations.map((l) => [cells.get(l.name), l.access_rule])],
    };
}

/** Does a rule of And, Or and (counted) Has hold with exactly these items? By hand: the inventory of `evaluateRuleAgainstInventory` has no counts. */
const holdsWith = (rule, items) => (rule.rule === 'And' ? rule.children.every((r) => holdsWith(r, items)) : rule.rule === 'Or' ? rule.children.some((r) => holdsWith(r, items))
    : rule.rule === 'Has' ? items.filter((i) => i === rule.args.item_name).length >= (rule.args.count ?? 1) : rule.rule === 'True_');

describe('a rule typed on an item', () => {
    const typed = () => setOf(ROOM, { 'loc:loc0': has('Lamp') });
    const files = () => {
        const w = worldOf(typed());
        return { set: setFile(typed()), world: w.world(), 'all-maze': w.allMaze() };
    };

    /** ⛔ MUTANT: `deriveAtlas` adds a marked item without its rule. */
    it('arrives in a set, a world and the all-maze download, with a gate in the finished room', () => {
        for (const [door, { rules }] of Object.entries(files())) {
            const { goals, payload } = finished(rules);
            expect(new Map(goals).get('1,1'), door).toEqual(has('Lamp'));
            expect(payload.obstacles.map(key), door).toContain('1,1');
        }
    });

    /** ⛔ MUTANT: a world's parts go to the compile without `gatedParts`. */
    it('…and the exit behind it asks for it too', () => {
        for (const [door, { rules }] of Object.entries(files())) expect(new Map(finished(rules).goals).get('0,1'), door).toEqual(has('Lamp'));
    });

    /**
     * The hazard step refuses an engine rule with a condition no lock of the room holds. A typed rule is laid on after that step.
     * ⛔ MUTANT: `deriveExportAtlas` runs `hazardExportRules` after `withGateRules`.
     */
    it('…in a room with a moving hazard too, also when it asks for two of an item', () => {
        const TWO = { rule: 'Has', args: { item_name: 'Coin', count: 2 } };
        const tiles = [...ROOM.tiles];
        for (const x of [1, 2, 3]) tiles[2 * ROOM.width + x] = 0; // a niche for the hazard, off the corridor
        const room = {
            ...ROOM, tiles, obstacles: [{ x: 4, y: 1, id: 'door_r' }], obstacleLib: { door_r: { id: 'door_r', name: 'red door', color: 'red', clear_set: [['Key']] } },
            hazards: [{ shape: 'linear', length: 3, tiles: [1, 2, 3].map((x) => ({ x, y: 2 })), cycleLength: 4 }],
        };
        const { rules } = setFile(setOf(room, { 'loc:loc0': TWO, 'exit:east': TWO }));
        for (const [at, rule] of finished(rules).goals) {
            for (const [met, open] of [[[], false], [['Key'], false], [['Coin', 'Coin'], false], [['Coin', 'Key'], false], [['Coin', 'Coin', 'Key'], true]]) {
                expect(holdsWith(rule, met), `${at} with ${met}`).toBe(open);
            }
        }
    });

    /** ⛔ MUTANTS: `reportRows` of a world without `noteReportRows`; `gatedParts` without its notes. */
    it('REPORT says so in a set and in a world; the all-maze report, whose message would explain it wrongly, does not', () => {
        const notes = (out) => out.report.maze_notes.filter((n) => n.kind === 'item_gate_in_the_way').map((n) => n.message);
        const f = files();
        expect(notes(f.set)).toContain(LINE('west'));
        expect(notes(f.world)).toEqual(notes(f.set));
        expect(notes(f['all-maze'])).toEqual([]);
        expect(worldOf(typed()).report().extra.filter((r) => r.kind === 'item_gate_in_the_way').map((r) => r.text)).toContain(`mz.r: ${LINE('west')}`);
    });

    /** ⛔ MUTANT: `gatedParts` taken out of any ONE of REPORT's atlas, the world's rules or the all-maze download. */
    it('REPORT, the world\'s rules and the all-maze download give one world the same rules', () => {
        const w = worldOf(typed());
        const world = rulesIn(w.world().rules);
        expect(Object.values(world)).toContainEqual(has('Lamp'));
        expect(rulesIn(w.allMaze().rules)).toEqual(world);
        const report = w.report();
        expect(rulesIn(report.rules)).toEqual(world);
        expect(report.atlas.regions).toEqual(w.world().atlas.regions);
        expect(w.atlas().regions.find((g) => g.region_id === 'mz.r').exits.find((e) => e.exit_id === 'west').access_rule).toEqual(has('Lamp'));
    });
});

// ⛓ lab-small-things (⚖ the maintainer 2026-12-24)
describe('a typed rule that names an item no check gives', () => {
    const line = (at, item, room = 'r') => `${room}: the rule on ${at} names the item "${item}", which no check here gives`;
    /** The export's verdict and the lines, in a set and as the one part of a world. */
    const both = (set) => {
        const deps = { atlasSchema: loadAtlasSchema(), rulesSchema: loadRulesSchema() };
        const w = worldOf(set).report();
        const b = mazeSetBindings(deps);
        const session = { record: () => set, undoCount: () => 0 };
        const s = reportOver({ session, deps, adapterFns: b.adapterFns, document: b.document, ruleKeys: b.ruleKeys, compileRegionAtlas });
        const lines = (rows) => rows.filter((r) => r.kind === 'item_not_here').map((r) => r.text);
        return { set: lines(b.reportRows(set, s)), world: lines(w.extra), allowed: [s.download.rules.allowed, w.download.rules.allowed] };
    };

    /** ⛔ MUTANTS: the exit's rules left out; the set's or the world's binding without the rows. */
    it('has one line for the item and one for the exit, in a set and in a world, and the export stays allowed', () => {
        const got = both(setOf(ROOM, { 'loc:loc0': has('Unicorn'), 'exit:west': has('Lamp') }));
        expect(got.set).toEqual([line('check "loc0"', 'Unicorn'), line('exit "west"', 'Lamp')]);
        expect(got.world).toEqual([line('check "loc0"', 'Unicorn', 'mz.r'), line('exit "west"', 'Lamp', 'mz.r')]);
        expect(got.allowed).toEqual([true, true]);
    });

    /** ⛔ MUTANT: `missingItemRows` without its filter. */
    it('has none for an item a check gives; one line for an item named twice', () => {
        expect(both(setOf(ROOM, { 'exit:west': has('Y0') }))).toMatchObject({ set: [], world: [] });
        expect(both(setOf(ROOM, { 'exit:west': { rule: 'Or', children: [has('Y0'), has('Lamp'), has('Lamp')] } })).set).toEqual([line('exit "west"', 'Lamp')]);
    });

    /** ⛓ lab-and-or-args. ⛔ MUTANT: the names are read from `children` only. */
    it('names the items of an Or whose parts are under `args`, as a loaded set or world holds it', () => {
        const typed = { rule: 'Or', args: { rules: [has('Y0'), { rule: 'And', args: { rules: [has('Lamp'), has('Unicorn')] } }] } };
        const got = both(setOf(ROOM, { 'exit:west': typed }));
        expect(got.set).toEqual([line('exit "west"', 'Lamp'), line('exit "west"', 'Unicorn')]);
        expect(got.world).toEqual([line('exit "west"', 'Lamp', 'mz.r'), line('exit "west"', 'Unicorn', 'mz.r')]);
        expect(got.allowed).toEqual([true, true]);
    });

    /** ⛔ MUTANT: the maze part is asked for its own items only. */
    it('has none in a world whose Seedling part gives the item, and one when no part does', () => {
        const { library, overlay } = setOf(ROOM, { 'exit:west': has('Z'), 'exit:east': has('Lamp') });
        const { set } = buildLevelSet([0, 1].map((level) => emptyLevel({ level })), { setId: 'item-world', link: true });
        const { session, deps, bindings: b } = armOf(worldRecord(emptyWorld([
            { id: 'seed', kind: 'level-set', overlay: emptySeedlingOverlay(), substrate: 'flash_seedling', doc_id: set.set_id },
            { id: 'mz', kind: 'region-library', overlay, substrate: 'maze', doc_id: library.library_id },
        ]), { seed: set, mz: library }), ctx);
        const lines = () => {
            const report = reportOver({ session, deps, adapterFns: b.adapterFns, document: b.document, ruleKeys: b.ruleKeys, compileRegionAtlas });
            return b.reportRows(session.record(), report).filter((r) => r.kind === 'item_not_here').map((r) => r.text);
        };
        const lamp = line('exit "east"', 'Lamp', 'mz.r');
        expect(lines()).toEqual([line('exit "west"', 'Z', 'mz.r'), lamp]);
        expect(session.apply({ op: 'mark-location', room: 0, entity: { type: 'teleporter', x: 128, y: 128 }, name: 'far', vanilla_item: 'Z' }).ok).toBe(true);
        expect(lines()).toEqual([lamp]);
    });

    it('has no line when there are no rules', () => {
        expect(missingItemRows(setOf(ROOM, { 'exit:west': has('Lamp') }).overlay, null, null)).toEqual([]);
    });
});

describe('a room with a feature in a world', () => {
    const STEP = { ...ROOM, entry_gates: [{ x: 2, y: 1, dir: 'W', gate: null }] };
    const said = (f) => { try { f(); return null; } catch (e) { return e.message; } };

    /** ⛔ MUTANT: `gatesOnly` goes on to the engine's analysis. */
    it('`gatesOnly` leaves it untouched, and the world refuses it with the same words, rule or no rule', () => {
        const set = setOf(STEP, { 'loc:loc0': has('Lamp') });
        const { atlas } = deriveAtlasOf(set);
        const at = atlas.regions.findIndex((g) => g.region_id === 'r');
        const out = deriveExportAtlas(atlas, set.library.entries, set.overlay, { gatesOnly: true });
        expect(out.atlas.regions[at]).toEqual(atlas.regions[at]);
        expect(deriveExportAtlas(atlas, set.library.entries, set.overlay).atlas.regions[at]).not.toEqual(atlas.regions[at]);
        const [typed, plain] = [worldOf(set), worldOf(setOf(STEP))];
        for (const door of ['world', 'allMaze']) {
            expect(said(typed[door]), door).toMatch(/"mz\.r" cannot be exported: it carries entry_gates/);
            expect(said(typed[door]), door).toBe(said(plain[door]));
        }
    });
});

const generator = (seed) => { let s = seed; return (n) => { s = (Math.imul(s ^ (s >>> 15), 0x2C1B3C6D) + 0x6D2B79F5) | 0; return ((s ^ (s >>> 13)) >>> 0) % n; }; };
/** A ring-walled room with no feature: a random walk's floor, two exits, two items. */
function randomRoom(rnd) {
    const [width, height] = [7, 5];
    const floor = new Set();
    let [x, y] = [1 + rnd(5), 1 + rnd(3)];
    for (let i = 0; i < 22; i += 1) {
        floor.add(`${x},${y}`);
        const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]][rnd(4)];
        x = Math.min(5, Math.max(1, x + dx));
        y = Math.min(3, Math.max(1, y + dy));
    }
    const cells = [...floor].map((k) => { const [cx, cy] = k.split(',').map(Number); return { x: cx, y: cy }; });
    const doors = cells.flatMap((c) => [...(c.x === 1 ? [{ x: 0, y: c.y, side: 'W' }] : []), ...(c.x === 5 ? [{ x: 6, y: c.y, side: 'E' }] : [])]);
    if (doors.length < 2 || cells.length < 4) return null;
    const take = (from) => from.splice(rnd(from.length), 1)[0];
    const exits = ['A', 'B'].map((exit_id) => ({ exit_id, ...take(doors) }));
    const items = [{ ...take(cells), id: 'i' }, { ...take(cells), id: 'j' }];
    const tiles = Array(width * height).fill(1);
    for (const c of [...cells, ...items, ...exits]) tiles[c.y * width + c.x] = 0;
    return { width, height, tiles, entrance: take(cells), exits, items, obstacles: [], obstacleLib: {} };
}

describe('the property, over random rooms', () => {
    /** ⛔ MUTANT: a world's parts go to the compile without `gatedParts`. */
    it('every promise of a finished room in a world is kept, from the entrance and from every exit', () => {
        const rnd = generator(11);
        let [rooms, stricter] = [0, 0];
        for (let i = 0; i < 160; i += 1) {
            const room = randomRoom(rnd);
            if (!room) continue;
            const w = worldOf(setOf(room, { 'loc:loc0': has('Lamp') }));
            for (const door of ['world', 'allMaze']) {
                const { payload, goals } = finished(w[door]().rules);
                const engine = deserializeMazeWorld(payload);
                rooms += 1;
                stricter += goals.filter(([, r]) => r?.rule === 'Has').length > 1 ? 1 : 0;
                for (const from of [payload.entrance, ...room.exits]) {
                    for (const held of [[], ['Lamp']]) {
                        const { cells } = hazardReachCells(engine, from, new Map(held.map((n) => [n, 1])), []);
                        for (const [goal, rule] of goals) {
                            if (goal === key(from) || !evaluateRuleAgainstInventory(rule ?? { rule: 'True_' }, new Set(held))) continue;
                            expect(cells.has(goal), `${door}: ${JSON.stringify(room)} from ${key(from)} with [${held}] to ${goal}`).toBe(true);
                        }
                    }
                }
            }
        }
        expect(rooms).toBeGreaterThan(80);
        expect(stricter).toBeGreaterThan(20); // the population has gates that stand in the way
    }, 60_000);

    /**
     * ⛓ Without a rule on an item a world's maze part goes to the compile as it did before `gatedParts`: bytes and notes.
     * ⛔ MUTANT: `gatedParts` changes an atlas no item asks anything in.
     */
    it('without a rule on an item, with or without one on an exit, a world\'s part is left as it was', () => {
        const rnd = generator(5);
        let rooms = 0;
        for (let i = 0; i < 160; i += 1) {
            const room = randomRoom(rnd);
            if (!room) continue;
            const set = setOf(room, i % 2 ? { 'exit:B': has('Rope') } : undefined);
            const { atlas } = deriveAtlasOf(set);
            const out = deriveExportAtlas(atlas, set.library.entries, set.overlay, { gatesOnly: true });
            expect(JSON.stringify(out.atlas)).toBe(JSON.stringify(atlas));
            expect(out.notes).toEqual([]);
            const w = worldOf(set);
            const plain = Object.fromEntries(Object.entries(rulesIn(setFile(set).rules)).map(([k, r]) => [`mz.${k}`, r]));
            expect(Object.values(rulesIn(w.world().rules)).map((r) => JSON.stringify(r)).sort()).toEqual(Object.values(plain).map((r) => JSON.stringify(r)).sort());
            rooms += 1;
        }
        expect(rooms).toBeGreaterThan(40);
    }, 60_000);
});
