/**
 * Acceptance 1 (S1 brief): for every gate of every test world and every
 * inventory over that gate's items, the bytecode interpreter answers what the
 * maze's OWN clearance function (`isObstacleCleared`, the one `step` asks)
 * answers. Plus the refusals by name.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isObstacleCleared } from '../shared/procgen/library.js';
import { canonicalJson } from './hash.js';
import { packWorld, unpackWorld } from './packWorld.js';
import {
    ABSENT_ITEM,
    clearanceRule, compileGateTable, compileRule, evalBytecode, ruleItemCounts, MAX_STACK,
} from './ruleBytecode.js';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';

/** packWorld with the world's own art sources (S3c: format 2 carries the art). */
const packArt = (rules, opts = {}) => packWorld(rules, { art: nesArtSourcesSync(rules), ...opts });

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
const load = (p) => JSON.parse(readFileSync(`${PRESETS}${p}/${p.split('/')[1]}_rules.json`, 'utf8'));
const WORLDS = ['procgen_maze/AP_1', 'procgen_maze/AP_2', 'procgen_maze/AP_3', 'procgen_topdown/AP_1'];

/** Every inventory over `itemCounts` (Map name → max count): counts 0..max each. */
function* lattice(itemCounts) {
    const names = [...itemCounts.keys()];
    const counts = new Array(names.length).fill(0);
    for (;;) {
        yield new Map(names.map((n, i) => [n, counts[i]]));
        let i = 0;
        while (i < names.length && counts[i] === itemCounts.get(names[i])) { counts[i] = 0; i++; }
        if (i === names.length) return;
        counts[i]++;
    }
}

/** The maze's inventory form: a Map holding only items at count ≥ 1 (mazeRoomEngine `copyInventory`). */
const mazeInventory = (m) => new Map([...m].filter(([, c]) => c > 0));

function packedCounts(m, itemIdOf, size) {
    const counts = new Uint8Array(size + 1);
    for (const [name, c] of m) counts[itemIdOf(name)] = c;
    return counts;
}

describe('ruleBytecode = the maze clearance evaluator (acceptance 1)', () => {
    for (const p of WORLDS) {
        it(`${p}: every gate instance × its exhaustive inventory lattice`, () => {
            const { bytes, input, ids } = packArt(load(p));
            const t = unpackWorld(bytes);
            let checks = 0;
            let instances = 0;
            for (const [room, world] of input.rooms) {
                for (const [pk, obstacleId] of world.obstacles) {
                    instances++;
                    const rule = clearanceRule(world.obstacleLib[obstacleId]);
                    const gateId = ids.gates.get(canonicalJson(rule));
                    expect(gateId, `${room} ${pk} ${obstacleId}`).toBeGreaterThan(0);
                    for (const inv of lattice(ruleItemCounts(rule))) {
                        const want = isObstacleCleared(obstacleId, mazeInventory(inv), world.obstacleLib);
                        const got = evalBytecode(t.bytecode, t.gateOffset[gateId], packedCounts(inv, (n) => ids.items.get(n), t.itemCount));
                        expect(got, `${room} ${pk} ${obstacleId} ${JSON.stringify([...inv])}`).toBe(want);
                        checks++;
                    }
                }
            }
            expect(instances).toBeGreaterThan(0);
            expect(checks).toBeGreaterThanOrEqual(instances * 2);
        });
    }
});

describe('ruleBytecode: counts, nesting and the library shapes (synthetic gates, same evaluator)', () => {
    const items = ['a', 'b', 'c', 'd'];
    const itemIdOf = (n) => items.indexOf(n) + 1;
    const cases = {
        count3: { clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'a', count: 3 } } },
        nested: { clear_set_type: 'rule', clear_rule: { rule: 'Or', children: [
            { rule: 'And', children: [{ rule: 'Has', args: { item_name: 'a', count: 2 } }, { rule: 'HasAny', args: { item_names: ['b', 'c'] } }] },
            { rule: 'HasAll', args: { item_names: ['c', 'd'] } },
            { rule: 'False_' }] } },
        rulesArg: { clear_set_type: 'rule', clear_rule: { rule: 'And', args: { rules: [{ rule: 'True_' }, { rule: 'Has', args: { item_name: 'b' } }] } } },
        emptyAll: { clear_set_type: 'rule', clear_rule: { rule: 'HasAll', args: { item_names: [] } } },
        emptyAny: { clear_set_type: 'rule', clear_rule: { rule: 'HasAny', args: { item_names: [] } } },
        emptyAnd: { clear_set_type: 'rule', clear_rule: { rule: 'And', children: [] } },
        emptyOr: { clear_set_type: 'rule', clear_rule: { rule: 'Or', children: [] } },
        noRule: { clear_set_type: 'rule' },
        comboOr: { clear_set_type: 'combo_list', clear_set: [['a', 'b'], ['c'], ['d', 'a']] },
        comboNone: { clear_set_type: 'combo_list', clear_set: [] },
        comboEmptyCombo: { clear_set_type: 'combo_list', clear_set: [[]] },
        hasChildren: { clear_set_type: 'rule', clear_rule: { rule: 'HasAll', children: [{ rule: 'Has', args: { item_name: 'c' } }, { rule: 'Has', args: { item_name: 'd' } }] } },
    };
    for (const [name, entry] of Object.entries(cases)) {
        it(name, () => {
            const rule = clearanceRule(entry);
            const { code } = compileRule(rule, itemIdOf);
            const maxes = ruleItemCounts(rule);
            for (const n of items) if (!maxes.has(n)) maxes.set(n, 1);
            for (const [n, m] of maxes) maxes.set(n, m + 1); // one past the asked count too
            for (const inv of lattice(maxes)) {
                const want = isObstacleCleared(name, mazeInventory(inv), { [name]: entry });
                expect(evalBytecode(code, 0, packedCounts(inv, itemIdOf, items.length)), JSON.stringify([...inv])).toBe(want);
            }
        });
    }

    it('a gate table dedupes nothing itself but keeps ids dense and offsets right; a tombstone compiles to FALSE', () => {
        const gates = [
            { id: 1, rule: { rule: 'Has', args: { item_name: 'a' } } },
            { id: 2, rule: { rule: 'True_' }, retired: true },
            { id: 3, rule: { rule: 'HasAll', args: { item_names: ['a', 'b'] } } },
        ];
        const { bytecode, offsets } = compileGateTable(gates, itemIdOf);
        const counts = Uint8Array.of(0, 1, 1, 0, 0);
        expect([0, 1, 2].map((i) => evalBytecode(bytecode, offsets[i], counts))).toEqual([true, false, true]);
        expect(() => compileGateTable([{ id: 2, rule: { rule: 'True_' } }], itemIdOf)).toThrow(/dense/);
    });
});

describe('an item the world does not have (S10, ⚖ the maintainer 2026-12-15 92620a11 Q-S10-4)', () => {
    const itemIdOf = (n) => ({ a: 1, gone: ABSENT_ITEM })[n];
    const value = (rule, counts) => evalBytecode(compileRule(rule, itemIdOf).code, 0, Uint8Array.from(counts));
    const has = (item_name, count) => ({ rule: 'Has', args: { item_name, ...(count === undefined ? {} : { count }) } });
    it('is never held, whatever else is; asked for none of it, the test holds', () => {
        for (const counts of [[0, 0], [0, 1], [255, 255]]) {
            expect(value(has('gone'), counts)).toBe(false);
            expect(value(has('gone', 0), counts)).toBe(true);
            expect(value({ rule: 'HasAll', args: { item_names: ['a', 'gone'] } }, counts)).toBe(false);
            expect(value({ rule: 'HasAny', args: { item_names: ['a', 'gone'] } }, counts)).toBe(counts[1] > 0);
        }
    });
});

describe('ruleBytecode refuses by name', () => {
    const itemIdOf = (n) => (n === 'a' ? 1 : undefined);
    const refusals = [
        [{ rule: 'CanReachRegion', args: { region_name: 'x' } }, /the NES game can't check "CanReachRegion"/],
        [{ rule: 'HasAllCounts', args: { items: { a: 2 } } }, /the NES game can't check "HasAllCounts"/],
        [{ type: 'item_check', item: 'a' }, /AST type "item_check"/],
        [{ rule: 'Has', args: { item_name: 'a', options: 1 } }, /argument "options"/],
        [{ rule: 'Has', args: { item_name: 'zzz' } }, /item "zzz" is not in the manifest/],
        [{ rule: 'Has', args: { item_name: 'a', count: 256 } }, /count 256/],
        [{ rule: 'And', children: [{ rule: 'Or', children: [{ rule: 'Helper', args: {} }] }] }, /the NES game can't check "Helper"/],
    ];
    for (const [rule, re] of refusals) {
        it(JSON.stringify(rule), () => expect(() => compileRule(rule, itemIdOf)).toThrow(re));
    }
    it('an unknown clear_set_type and a missing library entry are refused', () => {
        expect(() => clearanceRule({ clear_set_type: 'magic' })).toThrow(/clear_set_type "magic"/);
        expect(() => clearanceRule(undefined)).toThrow(/no library entry/);
    });
    it(`a rule deeper than the ${MAX_STACK}-slot stack is refused`, () => {
        // a left-deep And of Has pushes one value per level before the first AND folds
        const has = { rule: 'Has', args: { item_name: 'a' } };
        let deep = has;
        for (let i = 0; i < MAX_STACK; i++) deep = { rule: 'And', children: [has, deep] };
        expect(() => compileRule(deep, itemIdOf)).toThrow(/stack of/);
    });
});
