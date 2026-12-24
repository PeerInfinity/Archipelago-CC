/**
 * "That room is in logic" on a lock, written out (`reachedRegions.js`): the bytecode of the written rule against the real state
 * manager's own list, never against a copy of its logic.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { MAX_TESTS, MAX_WORK, createReachedRegions, namesRegion } from './reachedRegions.js';
import { and, has, or, reached, realState, regionRules, seeded, twoWaysRules } from './reachedWorld.testkit.js';
import { MAX_STACK, compileRule, evalBytecode } from './ruleBytecode.js';
import { packWorld } from './packWorld.js';
import { DATA_BANK_BYTES } from './dataFormat.js';
import { readMazeRules } from './worldInput.js';
import { WorldRefusal } from './worldRefusal.js';

/** Every region of the document, asked over `sets`: how the written rule's bytecode and the state manager answer. */
function compare(rules, sets, player = '1') {
    const state = realState(rules, player), written = createReachedRegions(rules, player);
    const ids = new Map(state.items.map((n, i) => [n, i + 1]));
    const codes = Object.keys(rules.regions[player]).map((r) => [r, compileRule(written.writeOut(reached(r), 'test'), (n) => ids.get(n) ?? 0).code]);
    const out = { answers: 0, inLogic: 0, different: [] };
    for (const set of sets) {
        state.hold(set);
        const list = state.inLogic(), counts = [0, ...state.items.map((n) => set[n] ?? 0)];
        for (const [r, code] of codes) {
            const rom = evalBytecode(code, 0, counts), app = list.has(r);
            out.answers += 1;
            out.inLogic += app;
            if (rom !== app) out.different.push(`${r}: written ${rom}, state manager ${app}, held ${JSON.stringify(set)}`);
        }
    }
    return out;
}
const subsets = (items) => Array.from({ length: 1 << items.length }, (_, m) => Object.fromEntries(items.filter((_n, i) => (m >> i) & 1).map((n) => [n, 1])));
const writeOut = (rules, rule, who = 'lock') => createReachedRegions(rules).writeOut(rule, who);

describe('against the real state manager', () => {
    /** A random world: ways without a rule, counts, regions named in the rules of the ways, circles, regions out of reach. */
    function randomWorld(rnd, player, start) {
        const items = ['I0', 'I1', 'I2', 'I3', 'I4'], names = ['Menu', 'Second', 'R0', 'R1', 'R2', 'R3', 'R4', 'R5'];
        const pick = (a) => a[Math.floor(rnd() * a.length)];
        const rule = (depth) => {
            const k = rnd();
            if (depth === 0 || k < 0.35) return has(pick(items), 1 + Math.floor(rnd() * 3));
            if (k < 0.6) return reached(pick(names));
            if (k < 0.65) return { rule: pick(['True_', 'False_']) };
            if (k < 0.75) return { rule: pick(['HasAll', 'HasAny']), args: { item_names: [pick(items), pick(items)] } };
            const kids = Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => rule(depth - 1));
            return rnd() < 0.5 ? { rule: pick(['And', 'Or']), children: kids } : { rule: pick(['And', 'Or']), args: { rules: kids } };
        };
        const ways = Object.fromEntries(names.map((n) => [n, []]));
        for (const n of names.slice(2)) for (let i = 1 + Math.floor(rnd() * 2); i > 0; i--) ways[pick(names)].push(rnd() < 0.1 ? [n] : [n, rule(2)]);
        const rules = regionRules(ways, { items, player });
        rules.start_regions = { [player]: start };
        return rules;
    }
    const STARTS = {
        'default list': { default: ['Menu'], available: [] }, 'two in the default list': { default: ['Menu', 'Second'], available: [] },
        'a plain list': ['Second', 'Menu'], 'only another region': { default: ['R0'], available: ['Menu'] }, 'an empty list': { default: [], available: [] }, 'none at all': undefined,
    };
    for (const [what, start] of Object.entries(STARTS)) {
        for (const [flag, exporter] of [['true', { assume_bidirectional_exits: true }], ['false', { assume_bidirectional_exits: false }], ['absent', {}]]) {
            it(`start regions: ${what}; assume_bidirectional_exits ${flag}; players 1 and 2`, () => {
                const rnd = seeded(what.length * 31 + flag.length);
                let answers = 0, inLogic = 0;
                for (let k = 0; k < 24; k++) {
                    const player = k % 2 ? '2' : '1', rules = randomWorld(rnd, player, start);
                    rules.exporter[player] = exporter;
                    const sets = Array.from({ length: 12 }, () => { const q = rnd(); return Object.fromEntries(['I0', 'I1', 'I2', 'I3', 'I4'].map((n) => [n, rnd() < q ? 1 + Math.floor(rnd() * 3) : 0])); });
                    const r = compare(rules, sets, player);
                    expect(r.different).toEqual([]);
                    answers += r.answers;
                    inLogic += r.inLogic;
                }
                const some = (Array.isArray(start) ? start : start?.default ?? []).length > 0;
                expect(answers).toBeGreaterThan(1000);
                expect(inLogic > 0).toBe(some);
                expect(inLogic).toBeLessThan(answers);
            });
        }
    }

    it('a document with two players: each is read from its own regions, items and start', () => {
        const one = regionRules({ Menu: [['A', has('K')]], A: [] }, { items: ['K'], player: '1' });
        const two = regionRules({ Menu: [['B']], Dock: [['A', has('K', 2)]], A: [], B: [] }, { items: ['K'], player: '2', start: ['Dock'] });
        const both = Object.fromEntries(Object.keys(one).map((k) => [k, one[k] && typeof one[k] === 'object' ? { ...one[k], ...two[k] } : one[k]]));
        const sets = [{}, { K: 1 }, { K: 2 }];
        for (const p of ['1', '2']) expect(compare(both, sets, p).different).toEqual([]);
        expect(createReachedRegions(both, '1').writeOut(reached('A'), 'x')).toEqual(has('K'));
        expect(createReachedRegions(both, '2').writeOut(reached('A'), 'x')).toEqual(has('K', 2));
    });

    it('a rule on a region itself, and a way kept under the name `rule`, count for neither', () => {
        const rules = regionRules({ Menu: [['A']], A: [['B']], B: [] }, { items: ['K'] });
        rules.regions['1'].A.access_rule = has('K');
        delete rules.regions['1'].A.exits[0].access_rule;
        rules.regions['1'].A.exits[0].rule = has('K');
        expect(compare(rules, [{}, { K: 1 }]).different).toEqual([]);
    });

    describe('a circle never proves itself: the smallest solution', () => {
        const pair = (extra = []) => regionRules({ Menu: extra, A: [['B', reached('A')]], B: [['A', reached('B')]] }, { items: ['K'] });
        const asking = (extra = []) => regionRules({ Menu: [['A', reached('B')], ['B', reached('A')], ...extra], A: [], B: [] }, { items: ['K'] });
        for (const [what, make] of [['each has a way back to the other that asks for its own room', pair], ['the only ways ask for the other', asking]]) {
            it(`${what}: both stay out of logic`, () => {
                const rules = make(), r = compare(rules, [{}, { K: 1 }]);
                expect(r).toMatchObject({ answers: 6, inLogic: 2, different: [] }); // Menu alone
                for (const n of ['A', 'B']) expect(writeOut(rules, reached(n))).toEqual({ rule: 'False_' });
            });
            it(`${what}, and one has a real way in: both come in with it`, () => {
                const rules = make([['A', has('K')]]), r = compare(rules, [{}, { K: 1 }]);
                expect(r).toMatchObject({ answers: 6, inLogic: 4, different: [] });
                for (const n of ['A', 'B']) expect(writeOut(rules, reached(n))).toEqual(has('K'));
            });
        }
    });
});

describe('what is written', () => {
    it('one rule tree of Has, And and Or, two parts at a time; a wide rule stays on a small stack', () => {
        const items = Array.from({ length: 40 }, (_, i) => `K${i}`);
        const rules = regionRules({ Menu: Array.from({ length: 20 }, (_, i) => ['A', and(has(`K${2 * i}`), has(`K${2 * i + 1}`))]), A: [] }, { items });
        const wide = or(...rules.regions['1'].Menu.exits.map((e) => e.access_rule)), id = (n) => items.indexOf(n) + 1;
        expect(() => compileRule(wide, id)).toThrow(`over ${MAX_STACK}`);
        const written = writeOut(rules, reached('A'));
        expect(compileRule(written, id).stack).toBeLessThan(5);
        expect(namesRegion(written)).toBe(false);
        expect(compare(rules, [{}, { K0: 1 }, { K0: 1, K1: 1 }, { K38: 1, K39: 1 }, { K1: 1, K2: 1 }]).different).toEqual([]);
    });
    it('a deep rule stays on a small stack: the deeper part comes first', () => {
        const items = Array.from({ length: 40 }, (_, i) => `K${i}`), id = (n) => items.indexOf(n) + 1;
        const deep = items.reduce((inner, n, i) => (i % 2 ? and(has(n), inner) : or(has(n), inner)), has('K0'));
        expect(compileRule(writeOut(regionRules({ Menu: [['A', deep]], A: [] }, { items }), reached('A')), id).stack).toBeLessThan(5);
    });
    it('a need the lock asks for as well is asked once', () => {
        const rules = regionRules({ Menu: [['A', has('K')]], A: [] }, { items: ['K'] });
        expect(writeOut(rules, and(has('K'), reached('A')))).toEqual(has('K'));
        expect(writeOut(rules, or(has('K', 2), reached('A')))).toEqual(has('K'));
        expect(writeOut(rules, reached('Menu'))).toEqual({ rule: 'True_' });
    });
});

describe('refused by name, never guessed', () => {
    const world = (rule) => regionRules({ Menu: [['A', rule]], A: [['B', has('K')]], B: [] }, { items: ['K'] });
    const WAY = (region, asks) => `lock: the NES game can't check "${asks}", which a way into region "${region}" needs`;
    for (const [what, rule, asks] of [
        ['a helper', { rule: 'can_use_hat' }, 'can_use_hat'], ['deep in an Or beside an open way', or(TRUE_(), and(has('K'), { rule: 'can_use_hat' })), 'can_use_hat'],
        ['Not', { rule: 'Not', child: has('K') }, 'Not'], ['another CanReach', { rule: 'CanReachLocation', args: { location_name: 'x' } }, 'CanReachLocation'],
        ['a count over a byte', has('K', 500), 'Has(K) count 500'], ['a count that is a rule', has('K', { rule: 'OptionValue' }), 'Has(K) with a count that is a rule'],
        ['an AST node', { type: 'helper' }, 'helper'], ['an unknown argument', { rule: 'Has', args: { item_name: 'K', player: 2 } }, 'Has with player'],
        ['a region with an unknown argument', { rule: 'CanReachRegion', args: { region_name: 'B', player: 2 } }, 'CanReachRegion with player'],
    ]) {
        it(`a way that asks ${what}`, () => {
            expect(() => writeOut(world(rule), reached('B'))).toThrow(new WorldRefusal(WAY('A', asks)));
        });
    }
    function TRUE_() { return { rule: 'True_' }; }

    it('a region the world does not have, on the lock and on a way', () => {
        const message = 'lock: region "Nowhere" is not in this world';
        expect(() => writeOut(world(has('K')), reached('Nowhere'))).toThrow(new WorldRefusal(message));
        expect(() => writeOut(world(reached('Nowhere')), reached('B'))).toThrow(new WorldRefusal(message));
        expect(() => writeOut(world(has('K')), reached('toString'))).toThrow('is not in this world');
    });
    it('the lock\'s own other kinds: the converter\'s own message', () => {
        expect(() => writeOut(world(has('K')), and(reached('B'), { rule: 'can_use_hat' }))).toThrow('lock: the NES game can\'t check "can_use_hat"');
        expect(() => writeOut(world(has('K')), { rule: 'Not', child: reached('B') })).toThrow('lock: the NES game can\'t check "Not"');
    });
    it('start regions of an unknown shape', () => {
        const rules = world(has('K'));
        rules.start_regions['1'] = { available: ['Menu'] };
        expect(() => writeOut(rules, reached('B'))).toThrow('start_regions has no default list');
    });
    it('a way no named region depends on is not read', () => {
        const rules = world(has('K'));
        rules.regions['1'].B.exits.push({ name: 'on', connected_region: 'C', access_rule: { rule: 'can_use_hat' } });
        rules.regions['1'].C = { name: 'C', exits: [], locations: [] };
        expect(writeOut(rules, reached('B'))).toEqual(has('K'));
    });
    it('through the converter: the message names the room and the lock', () => {
        const rules = twoWaysRules();
        rules.regions['1'].Hub.exits[0].access_rule = { rule: 'can_use_hat' };
        expect(() => readMazeRules(rules)).toThrow(new WorldRefusal('room T obstacle logic_gate_1: the NES game can\'t check "can_use_hat", which a way into region "A" needs'));
    });
});

describe('too big', () => {
    const TOO_BIG = (r) => new WorldRefusal(`lock: the rule for reaching region "${r}" is too big for the NES game`);
    /** Rows of three keys in line: the terms are 3^rows, the rule itself is short. */
    const rows = (n) => {
        const names = ['Menu', ...Array.from({ length: n }, (_, i) => `R${i}`)], items = Array.from({ length: 3 * n }, (_, i) => `K${i}`);
        return regionRules(Object.fromEntries([...names.map((r, i) => [r, i < n ? [[names[i + 1], or(has(`K${3 * i}`), has(`K${3 * i + 1}`), has(`K${3 * i + 2}`))]] : []])]), { items });
    };
    it('depgraph: a named region is refused, at a bounded cost', () => {
        const dir = fileURLToPath(new URL('../../presets/depgraph/', import.meta.url)), refused = [];
        for (const seed of readdirSync(dir).filter((d) => d.startsWith('AP_'))) {
            const rules = JSON.parse(readFileSync(`${dir}${seed}/${seed}_rules.json`, 'utf8')), R = createReachedRegions(rules);
            for (const r of Object.keys(rules.regions['1'])) {
                try { R.writeOut(reached(r), 'lock'); } catch (e) { expect(e).toEqual(TOO_BIG(r)); refused.push(r); }
            }
            expect(R.work).toBeLessThan(2 * MAX_WORK);
        }
        expect(refused.length).toBeGreaterThan(0);
    });
    it('the work is bounded: the step that goes over it is not done', () => {
        const rules = rows(14), R = createReachedRegions(rules);
        expect(() => R.writeOut(reached('R13'), 'lock')).toThrow(TOO_BIG('R13'));
        expect(R.work).toBeGreaterThan(MAX_WORK);
        expect(R.work).toBeLessThan(2 * MAX_WORK);
        const t = performance.now();
        expect(() => R.writeOut(reached('R13'), 'lock')).toThrow(TOO_BIG('R13')); // once over it, nothing more is tried
        expect(performance.now() - t).toBeLessThan(1000);
        expect(() => createReachedRegions(rules).writeOut(reached('R3'), 'lock')).not.toThrow();
    });
    it('a lock with more item tests than a data bank holds', () => {
        const slot = loadEngineRelease().layout.data_slot;
        expect([4 * MAX_TESTS, 4 * MAX_TESTS * slot.banks]).toEqual([DATA_BANK_BYTES, Number(slot.max_size)]);
        const items = Array.from({ length: 70 }, (_, i) => `K${i}`), pairs = items.flatMap((a, i) => items.slice(i + 1).map((b) => [a, b]));
        const world = (n) => regionRules({ Menu: pairs.slice(0, n).map(([a, b], i) => ['A', and(has(a), has(b, 1 + (i % 200)))]), A: [] }, { items });
        expect(() => writeOut(world(20), reached('A'))).not.toThrow();
        expect(() => writeOut(world(pairs.length), reached('A'))).toThrow(new WorldRefusal('lock: the rule for reaching region "A" is too big for the NES game'));
    });
});

describe('every other world keeps its bytes', () => {
    const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
    const FILES = ['procgen_maze/AP_1', 'procgen_maze/AP_2', 'procgen_maze/AP_3', 'procgen_topdown/AP_1', 'concept_maze/AP_1', 'seedling_atlas_sphere/AP_1', 'seedling_atlas_maze/AP_1'].map((p) => `${p}/${p.split('/')[1]}_rules.json`);
    for (const d of readdirSync(`${PRESETS}multiworld`)) {
        for (const f of readdirSync(`${PRESETS}multiworld/${d}`)) if (f.endsWith('_rules.json') && /"substrate": ?"maze"/.test(readFileSync(`${PRESETS}multiworld/${d}/${f}`, 'utf8'))) FILES.push(`multiworld/${d}/${f}`);
    }
    it('the same data and ids with the step and without it', async () => {
        vi.resetModules();
        const off = vi.fn();
        vi.doMock('./reachedRegions.js', () => ({ writeOutReachedRegions: off }));
        const { packWorld: without } = await import('./packWorld.js');
        vi.doUnmock('./reachedRegions.js');
        let packed = 0;
        for (const f of FILES) {
            const rules = JSON.parse(readFileSync(PRESETS + f, 'utf8'));
            const art = nesArtSourcesSync(rules);
            let a;
            try { a = without(rules, { art }); } catch { continue; }
            const b = packWorld(rules, { art });
            expect(Buffer.from(b.bytes).equals(Buffer.from(a.bytes)), f).toBe(true);
            expect(b.manifest).toEqual(a.manifest);
            packed += 1;
        }
        expect(off).toHaveBeenCalled();
        expect(packed).toBeGreaterThanOrEqual(5);
    });
    it('the document is not changed, and a lock without a region is the same object as before', () => {
        const rules = twoWaysRules(), before = structuredClone(rules), { rooms } = readMazeRules(rules);
        expect(rules).toEqual(before);
        expect(rooms.get('T').obstacleLib.logic_gate_1.clear_rule).toEqual({ rule: 'And', children: [has('KeyA'), has('KeyB')] });
        expect(rooms.get('T').obstacleLib.logic_gate_0.clear_rule).toEqual(has('KeyT'));
    });
});
