/**
 * mazeRoom/mazeGateRules — in a finished room an exit or item behind an item's gate asks for what opens it, and is
 * "never" where only a gate that never opens leads. The one-row rooms ask `gateRulesOf`; the others go through the
 * real `rulesJsonOf` and `compileRegionAtlas`, and what the player can reach is asked of the engine's own `step`.
 *
 * ⛓ EVERY CLAIM NAMES ITS MUTANT.
 */
import { describe, expect, it } from 'vitest';

import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';
import { hazardReachCells } from './mazeHazardRule.js';
import { deriveAtlasOf, deriveExportAtlas, emptyMazeOverlay, rulesJsonOf } from './mazeAtlasDerivation.js';
import { gateReportRows, gateRuleSentence, gateRulesOf, neverHolds } from './mazeGateRules.js';

const NEVER = { rule: 'False_' };
const has = (item_name) => ({ rule: 'Has', args: { item_name } });
const and = (...children) => ({ rule: 'And', children });
const or = (...children) => ({ rule: 'Or', children });
const text = (r) => (r.rule === 'Has' ? r.args.item_name : r.children ? `${r.rule}(${r.children.map(text).join(' ')})` : r.rule);

/** One row of nine cells: exits A at its west end and B at its east end (rules `exits`), items by column, the entrance in column 4. */
function row({ items, exits = {}, arrivals = [0, 8] }) {
    const cell = (x) => ({ x, y: 0 });
    const out = gateRulesOf({
        payload: { width: 9, height: 1, tiles: Array(9).fill(0) },
        exits: [{ id: 'A', ...cell(0), rule: exits.A, leaves: true }, { id: 'B', ...cell(8), rule: exits.B, leaves: true }],
        items: Object.entries(items).map(([name, [x, rule]]) => ({ name, ...cell(x), rule })),
        entrance: cell(4), arrivals: arrivals.map(cell),
    });
    const shown = (m) => Object.fromEntries([...m].map(([k, r]) => [k, text(r.rule)]));
    const lines = [...[...out.exits].map(([k, r]) => gateRuleSentence('exit', k, r)), ...[...out.items].map(([k, r]) => gateRuleSentence('check', k, r))];
    return { exits: shown(out.exits), items: shown(out.items), lines };
}

/**
 * `e j B A`, and from A round to j past i. From the entrance only j stands before B (A ends the way round); but whoever comes in by
 * A gets to j past i only (B ends the short way), so j's own finished rule asks for i.
 */
function bypass(rule) {
    const at = (x, y) => ({ x, y });
    return gateRulesOf({
        payload: { width: 4, height: 3, tiles: [0, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0] }, exits: [{ id: 'A', ...at(3, 0), leaves: true }, { id: 'B', ...at(2, 0), leaves: true }],
        items: [{ name: 'i', ...at(1, 1), rule }, { name: 'j', ...at(1, 0), rule: has('Q') }], entrance: at(0, 0), arrivals: [at(3, 0)],
    });
}

describe('what a target asks for beside its own rule', () => {
    /** ⛔ MUTANT: `both(out, …)` keeps `out` (no way in asks for anything). */
    it('the exit behind an item asks for what opens its gate, the one before it does not', () => {
        expect(row({ items: { i: [6, has('P')] }, arrivals: [0] })).toMatchObject({ exits: { B: 'P' }, items: {} });
    });

    /** ⛔ MUTANT: the entrance is the only way in. */
    it('every way in counts', () => {
        expect(row({ items: { i: [6, has('P')] } }).exits).toEqual({ A: 'P', B: 'P' });
    });

    /** ⛔ MUTANT: a gate opens by its first rule (`asks[g]` left out). */
    it('a gate opens by its finished rule', () => {
        expect(text(bypass(has('P')).exits.get('B').rule).match(/[PQ]/g).sort()).toEqual(['P', 'Q']);
    });

    it('two items in each other\'s way ask for each other, once', () => {
        const out = row({ items: { i: [2, has('P')], j: [6, has('Q')] } });
        expect(out.items).toEqual({ i: 'Q', j: 'P' });
        expect([out.exits.A, out.exits.B].map((r) => r.match(/[PQ]/g).sort().join(''))).toEqual(['PQ', 'PQ']);
    });

    /** ⛔ MUTANT: `gateRulesOf` returns its first result. */
    it('an item without a rule that comes to ask for one is a gate itself', () => {
        // i lies behind j for whoever comes from the east; A lies behind both
        expect(row({ items: { i: [2, undefined], j: [6, has('Q')] }, arrivals: [8] })).toMatchObject({ exits: { A: 'Q', B: 'Q' }, items: { i: 'Q' } });
    });

    /** ⛔ MUTANT: `asksAlready` is false. */
    it('a rule that asks for it already stays as it is, also one of a kind nobody can read', () => {
        expect(row({ items: { i: [6, has('P')] }, exits: { B: and(has('R'), has('P')) }, arrivals: [0] }).exits).toEqual({});
        const helper = { rule: 'HelperCall', args: { name: 'x' } };
        expect(row({ items: { i: [6, helper] }, exits: { B: and(has('R'), helper) }, arrivals: [0] }).exits).toEqual({});
        expect(row({ items: { i: [6, helper] }, exits: { B: has('R') }, arrivals: [0] }).exits).toEqual({ B: 'HelperCall' });
    });

    it('a gate is read as laid: the author\'s rule on it counts', () => {
        expect(row({ items: { i: [6, and(has('P'), has('Typed'))] }, exits: { B: has('Own') }, arrivals: [0] }).exits).toEqual({ B: 'And(P Typed)' });
    });

    /** ⛔ MUTANT: a cell's first way is the only one. */
    it('two ways: one of the gates has to be open; a free way asks for nothing', () => {
        const at = (x, y) => ({ x, y });
        const ring = (second) => gateRulesOf({
            payload: { width: 4, height: 3, tiles: [0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1] },
            exits: [{ id: 'B', ...at(3, 1), leaves: true }], items: [{ name: 'i', ...at(1, 0), rule: has('P') }, { name: 'j', ...at(1, 2), rule: second }],
            entrance: at(0, 1), arrivals: [],
        }).exits;
        expect(text(ring(has('Q')).get('B').rule).match(/^Or|[PQ]/g).sort()).toEqual(['Or', 'P', 'Q']);
        expect(ring(undefined).size).toBe(0);
    });

    /** ⛔ MUTANT: the entrance on an exit is skipped like any other start. */
    it('an entrance on an exit is left by one step off and on again', () => {
        const at = (x) => ({ x, y: 0 });
        const out = gateRulesOf({
            payload: { width: 3, height: 1, tiles: [0, 0, 0] }, exits: [{ id: 'A', ...at(0), leaves: true }], items: [{ name: 'i', ...at(1), rule: has('P') }],
            entrance: at(0), arrivals: [],
        });
        expect(text(out.exits.get('A').rule)).toBe('P');
    });
});

describe('a gate that can never open', () => {
    it.each([['never', NEVER, true], ['never inside an And', and(has('P'), NEVER), true], ['never in an And in an And', and(has('P'), and(has('Q'), NEVER)), true],
        ['an Or of never', or(NEVER, NEVER), true], ['never in an Or beside a real rule', or(NEVER, has('P')), false], ['too few left of an AtLeast', { rule: 'AtLeast', count: 2, children: [has('P'), NEVER] }, true], ['enough left', { rule: 'AtLeast', count: 1, children: [has('P'), NEVER] }, false],
        ['an item', has('P'), false], ['nothing', undefined, false]])(
        '%s', (_n, rule, answer) => { expect(neverHolds(rule)).toBe(answer); });

    /** ⛔ MUTANT: `neverHolds` reads a bare `False_` only. */
    it.each([['never', NEVER], ['never inside an And', and(has('P'), NEVER)]])('%s: what lies behind it is never', (_n, rule) => {
        const out = row({ items: { i: [6, rule], j: [7, undefined] }, arrivals: [0] });
        expect(out).toMatchObject({ exits: { B: 'False_' }, items: { j: 'False_' } });
        expect(out.exits.A).toBeUndefined();
    });

    /** ⛔ MUTANT: `neverHolds` is true for an `Or` with one never. */
    it('never in an Or beside a real rule: the exit asks for the real one', () => {
        expect(row({ items: { i: [6, or(NEVER, has('P'))] }, arrivals: [0] }).exits.B).toContain('P');
    });

    /** Seventeen ways with one gate each and one with two; `rule` on the seventeen. The gates stand in a row, the last way is longer. */
    const manyWays = (rule) => {
        const at = (x, y) => ({ x, y });
        const width = 19;
        return gateRulesOf({
            payload: { width, height: 4, tiles: [...Array(width).fill(0), ...Array(17).fill(0), 1, 0, ...Array(17).fill(0), 1, 0, ...Array(width).fill(0)] },
            exits: [{ id: 'B', ...at(0, 3), leaves: true }], entrance: at(0, 0), arrivals: [],
            items: [...Array.from({ length: 17 }, (_, x) => ({ name: `i${x}`, ...at(x, 1), rule })),
                { name: 'k', ...at(18, 1), rule: has('K1') }, { name: 'l', ...at(18, 2), rule: has('K2') }],
        }).exits.get('B');
    };
    /** ⛔ MUTANT: `least` puts no way last (`late` is 0). */
    it('more ways than are kept, all but the longest never: the target asks for that one', () => {
        expect(text(manyWays(NEVER).rule).match(/K\d/g).sort()).toEqual(['K1', 'K2']);
        expect(manyWays(NEVER).ways).toEqual([['k', 'l']]);
    });

    /**
     * The entrance E is an exit too, so whoever comes in at 2 can't walk past it: from there the seventeen gates g lie behind d,
     * which never opens, and so never open themselves. ⛔ MUTANT: only a gate shut by its own rule counts as one that never opens.
     */
    it('…also where the gates never open for what lies before them', () => {
        const rows = [
            '...................Ek..',
            '.#ggggggggggggggggg###2',
            '.#.................Bl..',
            'd#####################.',
            '.......................',
        ];
        const cells = rows.flatMap((line, y) => [...line].map((c, x) => ({ c, x, y })));
        const one = (c) => { const { x, y } = cells.find((q) => q.c === c); return { x, y }; };
        const out = gateRulesOf({
            payload: { width: rows[0].length, height: rows.length, tiles: cells.map(({ c }) => (c === '#' ? 1 : 0)) },
            exits: ['E', 'B'].map((id) => ({ id, ...one(id), leaves: true })), entrance: one('E'), arrivals: [one('2')],
            items: [...cells.filter(({ c }) => c === 'g').map(({ x, y }) => ({ name: `g${x}`, x, y, rule: has(`G${x}`) })),
                { name: 'd', ...one('d'), rule: NEVER }, { name: 'k', ...one('k'), rule: has('K') }, { name: 'l', ...one('l'), rule: has('L') }],
        });
        expect(out.exits.get('B').ways).toEqual([['k', 'l']]);
        expect(out.items.get('g2')).toEqual({ rule: NEVER, ways: [['d']] });
    });

    it('it changes nothing where another way leads round it', () => {
        const at = (x, y) => ({ x, y });
        const out = gateRulesOf({
            payload: { width: 3, height: 2, tiles: [0, 0, 0, 0, 0, 0] }, exits: [{ id: 'A', ...at(0, 0), leaves: true }, { id: 'B', ...at(2, 0), leaves: true }],
            items: [{ name: 'i', ...at(1, 0), rule: NEVER }], entrance: at(1, 1), arrivals: [at(0, 0), at(2, 0)],
        });
        expect([out.exits.size, out.items.size]).toEqual([0, 0]);
    });
});

describe('REPORT\'s lines (⚖ the maintainer 2026-12-23)', () => {
    it('one gate, for an exit and for a check', () => {
        expect(row({ items: { Chest: [6, has('P')] }, arrivals: [0] }).lines).toEqual(['the gate on check "Chest" stands in the way: exit "B" now also asks for what opens it']);
        // Attic comes to ask for Chest's rule, so it has a gate too, and B lies behind both
        expect(row({ items: { Chest: [6, has('P')], Attic: [7, undefined] }, arrivals: [0] }).lines).toEqual([
            'exit "B" now also asks for what opens the gates on checks "Chest" and "Attic"',
            'the gate on check "Chest" stands in the way: check "Attic" now also asks for what opens it',
        ]);
    });
    it('several gates', () => {
        expect(row({ items: { Chest: [5, has('P')], Shelf: [6, has('Q')] }, arrivals: [0] }).lines[0]).toBe('exit "B" now also asks for what opens the gates on checks "Chest" and "Shelf"');
        expect(row({ items: { a: [5, has('P')], b: [6, has('Q')], c: [7, has('R')] }, arrivals: [0] }).lines[0]).toBe('exit "B" now also asks for what opens the gates on checks "a", "b" and "c"');
    });
    it('more than one way', () => {
        expect(gateRuleSentence('exit', 'east', { rule: or(has('P'), has('Q')), ways: [['i'], ['j']] }))
            .toBe('every way to exit "east" leads over a check with a gate: it now also asks for what opens one of the ways');
    });
    it('a gate that never opens; with none right on the way, the one further back is named', () => {
        expect(row({ items: { Chest: [6, NEVER], Attic: [7, undefined] }, arrivals: [0] }).lines).toEqual([
            'the gate on check "Chest" never opens and stands in the way: exit "B" is never open in logic',
            'the gate on check "Chest" never opens and stands in the way: check "Attic" is never in logic',
        ]);
        expect(gateRuleSentence('exit', 'B', { rule: NEVER, ways: [['Chest', 'Shelf']] }))
            .toBe('the gates on checks "Chest" and "Shelf" never open and stand in the way: exit "B" is never open in logic');
        expect(bypass(NEVER).exits.get('B')).toEqual({ rule: NEVER, ways: [['i']] });
    });
});

const key = (c) => `${c.x},${c.y}`;
const CORRIDOR = () => ({
    width: 3, height: 3, tiles: [1, 1, 1, 0, 0, 0, 1, 1, 1], entrance: { x: 0, y: 1 },
    exits: [{ exit_id: 'out', x: 2, y: 1, side: 'E' }], obstacles: [], items: [], obstacleLib: {},
});
/** The room as the first of a set, each exit linked to a corridor of its own. */
function recordOf(room) {
    const entry = (id, payload) => ({ entry_id: id, name: id, substrate: 'maze', payload });
    return {
        library: { library_id: 'x', name: 'x', entries: [entry('r', room), ...room.exits.map((_, i) => entry(`n${i}`, CORRIDOR()))] },
        overlay: {
            ...emptyMazeOverlay(), start: 0,
            rooms: { 0: { locations: room.items.map((_, item) => ({ item, name: `loc${item}`, vanilla_item: `Y${item}` })) } },
            links: room.exits.map((x, i) => ({ from: [i + 1, 'out'], to: [0, x.exit_id], one_way: false })),
        },
    };
}
/** Its export. */
function finish(room) {
    const record = recordOf(room);
    const { rules, report } = rulesJsonOf({ record: () => record }, {}, { compileRegionAtlas });
    const payload = rules.preset_sidecars['1'].r.playable_payload;
    return { payload, region: rules.regions['1'].r, report };
}
const reach = (payload, from, held = []) => hazardReachCells(deserializeMazeWorld(payload), from, new Map(held.map((n) => [n, 1])), []).cells;

/** `A.i<B`: exit A, an item, a step the player can't take westwards (or only with the Key), the entrance, floor, exit B. */
const KEYED = { entry_gates: [{ x: 2, y: 1, dir: 'W', gate: 'k' }], obstacleLib: { k: { id: 'k', name: 'k', clear_set_type: 'rule', clear_rule: has('Key') } } };
const STEP = (extra = {}) => ({
    width: 6, height: 3, tiles: [...Array(6).fill(1), ...Array(6).fill(0), ...Array(6).fill(1)], entrance: { x: 3, y: 1 },
    exits: [{ exit_id: 'A', x: 0, y: 1, side: 'W' }, { exit_id: 'B', x: 5, y: 1, side: 'E' }],
    obstacles: [], items: [{ x: 1, y: 1, id: 'i' }], obstacleLib: {}, entry_gates: [{ x: 2, y: 1, dir: 'W', gate: null }], ...extra,
});
const ruleOfB = ({ payload, region }) => region.exits.find((e) => e.name === payload.exits.find((x) => x.x === 5).exitName).access_rule;

const notesOf = (out) => out.report.maze_notes.filter((n) => n.kind === 'item_gate_in_the_way').map((n) => n.message);

describe('through the export', () => {
    /** ⛔ MUTANT: `deriveExportAtlas` adds nothing to the engine's rules. */
    it('an item behind a key: B asks for the key, REPORT says so, and with it the player gets there', () => {
        const out = finish(STEP(KEYED));
        expect(ruleOfB(out)).toEqual(has('Key'));
        expect(notesOf(out)).toEqual(['the gate on check "loc0" stands in the way: exit "B" now also asks for what opens it']);
        expect(gateReportRows(out.report)).toEqual([{ severity: 'warn', kind: 'item_gate_in_the_way', text: `r: ${notesOf(out)[0]}` }]);
        expect(reach(out.payload, { x: 0, y: 1 }, ['Key']).has('5,1')).toBe(true);
        expect(reach(out.payload, { x: 0, y: 1 }).has('5,1')).toBe(false);
    });

    it('an item that is never open: B is never, and REPORT says so', () => {
        const out = finish(STEP());
        expect(out.region.locations[0].access_rule).toEqual(NEVER);
        expect(ruleOfB(out)).toEqual(NEVER);
        expect(notesOf(out)).toContain('the gate on check "loc0" never opens and stands in the way: exit "B" is never open in logic');
    });

    /** The rules the author puts on the set's atlas, in a room with no feature: ⛔ MUTANT: a room with no feature returns before the gates are asked. */
    it('a rule of the author\'s on a check and on an exit, room with no feature', () => {
        const record = recordOf({ ...STEP(), entry_gates: undefined });
        const { atlas } = deriveAtlasOf(record);
        const at = atlas.regions.findIndex((g) => g.region_id === 'r');
        atlas.regions[at].locations[0].access_rule = has('Typed');
        atlas.regions[at].exits.find((e) => e.exit_id === 'B').access_rule = has('Own');
        const { atlas: out } = deriveExportAtlas(atlas, record.library.entries, record.overlay);
        const exit = (id) => out.regions[at].exits.find((e) => e.exit_id === id).access_rule;
        expect(text(exit('B')).match(/Typed|Own/g).sort()).toEqual(['Own', 'Typed']);
        expect(text(exit('A'))).toBe('Typed');
        expect(out.regions[at].locations[0].access_rule).toEqual(has('Typed'));
    });

    /** ⛔ MUTANT: `leaves` is true for every exit. An exit without a link is floor in the finished room. */
    it('an exit nobody leaves by does not end the way', () => {
        // A, the entrance, up to X and down again, the item, B
        const room = {
            width: 6, height: 3, tiles: [1, 0, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 1, 1, 1, 1], entrance: { x: 1, y: 1 }, obstacles: [], obstacleLib: {}, items: [{ x: 4, y: 1, id: 'i' }],
            exits: [{ exit_id: 'A', x: 0, y: 1, side: 'W' }, { exit_id: 'X', x: 2, y: 0, side: 'N' }, { exit_id: 'B', x: 5, y: 1, side: 'E' }],
        };
        const linking = (x) => {
            const record = recordOf(room);
            record.overlay.links = record.overlay.links.flatMap((l) => (l.to[1] !== 'X' ? [l] : x ? [{ from: l.to, to: l.from, one_way: true }] : []));
            return record;
        };
        const ruleB = (record) => {
            const { atlas } = deriveAtlasOf(record);
            const at = atlas.regions.findIndex((g) => g.region_id === 'r');
            atlas.regions[at].locations[0].access_rule = has('Typed');
            return deriveExportAtlas(atlas, record.library.entries, record.overlay).atlas.regions[at].exits.find((e) => e.exit_id === 'B').access_rule;
        };
        // …and no gate of its own stands there, though the author gave it a rule; a linked one has it
        const exported = (x) => {
            const record = linking(x);
            record.overlay.rooms[0].rules = { 'exit:X': has('Own') };
            return rulesJsonOf({ record: () => record }, {}, { compileRegionAtlas }).rules.preset_sidecars['1'].r.playable_payload;
        };
        expect([exported(false), exported(true)].map((p) => p.obstacles.map(key))).toEqual([[], ['2,0']]);
        expect(reach(exported(false), room.entrance).has('5,1')).toBe(true);
        expect(ruleB(linking(false))).toEqual(has('Typed'));
        expect(ruleB(linking(true))).toBeUndefined();
    });

    /** ⛔ MUTANT: a gate is read from the engine's rule alone. */
    it('a rule of the author\'s beside the engine\'s', () => {
        const record = recordOf(STEP(KEYED));
        const { atlas } = deriveAtlasOf(record);
        const at = atlas.regions.findIndex((g) => g.region_id === 'r');
        atlas.regions[at].locations[0].access_rule = has('Typed');
        const { atlas: out } = deriveExportAtlas(atlas, record.library.entries, record.overlay);
        expect(text(out.regions[at].exits.find((e) => e.exit_id === 'B').access_rule).match(/Typed|Key/g).sort()).toEqual(['Key', 'Typed']);
    });
});

describe('the property: every promise of a finished room is kept', () => {
    const generator = (seed) => { let s = seed; return (n) => { s = (Math.imul(s ^ (s >>> 15), 0x2C1B3C6D) + 0x6D2B79F5) | 0; return ((s ^ (s >>> 13)) >>> 0) % n; }; };
    const setsOf = (rule) => [[], ['Key']].filter((h) => evaluateRuleAgainstInventory(rule ?? { rule: 'True_' }, new Set(h)));

    /** A ring-walled room: a random walk's floor, two exits, a one-way or keyed step or two, two items. */
    function randomRoom(rnd) {
        const [width, height] = [7, 5];
        const floor = new Set();
        let [x, y] = [1 + rnd(5), 1 + rnd(3)];
        for (let i = 0; i < 26; i += 1) {
            floor.add(`${x},${y}`);
            const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]][rnd(4)];
            x = Math.min(5, Math.max(1, x + dx));
            y = Math.min(3, Math.max(1, y + dy));
        }
        const cells = [...floor].map((k) => { const [cx, cy] = k.split(',').map(Number); return { x: cx, y: cy }; });
        const doors = cells.flatMap((c) => [...(c.x === 1 ? [{ x: 0, y: c.y, side: 'W' }] : []), ...(c.x === 5 ? [{ x: 6, y: c.y, side: 'E' }] : []),
            ...(c.y === 1 ? [{ x: c.x, y: 0, side: 'N' }] : [])]);
        if (doors.length < 2 || cells.length < 6) return null;
        const take = (from) => from.splice(rnd(from.length), 1)[0];
        const exits = ['A', 'B'].map((exit_id) => ({ exit_id, ...take(doors) }));
        const steps = [0, 1].map(() => ({ ...cells[rnd(cells.length)], dir: 'NESW'[rnd(4)], gate: rnd(2) ? 'k' : null }));
        const items = [{ ...take(cells), id: 'i' }, { ...take(cells), id: 'j' }];
        const tiles = Array(width * height).fill(1);
        for (const c of [...cells, ...items, ...exits]) tiles[c.y * width + c.x] = 0;
        const entry_gates = steps.filter((s, i) => i === 0 || key(s) !== key(steps[0]));
        return { width, height, tiles, entrance: take(cells), exits, items, obstacles: [], obstacleLib: KEYED.obstacleLib, entry_gates };
    }

    /** ⛔ MUTANTS: nothing is asked for a gate; only the entrance is asked. */
    it('from the entrance and from every exit, with every item set its rule holds for', () => {
        const rnd = generator(7);
        let [rooms, never, asking] = [0, 0, 0];
        for (let i = 0; i < 800; i += 1) {
            const room = randomRoom(rnd);
            if (!room) continue;
            const { payload, region, report } = finish(room);
            const lines = notesOf({ report });
            asking += lines.some((l) => l.includes('also asks')) ? 1 : 0;
            never += lines.some((l) => l.includes('never')) ? 1 : 0;
            rooms += 1;
            const cellOf = new Map(payload.items.map((it) => [it.locationName, key(it)]));
            const goals = [
                ...region.exits.map((e) => [key(payload.exits.find((x) => x.exitName === e.name)), e.access_rule]),
                ...region.locations.map((l) => [cellOf.get(l.name), l.access_rule]),
            ];
            for (const from of [payload.entrance, room.entrance, ...room.exits]) {
                for (const held of [[], ['Key']]) {
                    const cells = reach(payload, from, held);
                    for (const [goal, rule] of goals) {
                        if (goal === key(from) || !setsOf(rule).some((s) => s.length === held.length)) continue;
                        expect(cells.has(goal), `${JSON.stringify(room)} from ${key(from)} with [${held}] to ${goal}`).toBe(true);
                    }
                }
            }
        }
        expect(rooms).toBeGreaterThan(400);
        expect(never).toBeGreaterThan(20); // the population has gates that never open and stand in the way,
        expect(asking).toBeGreaterThan(20); // and gates that open
    }, 60_000);
});
