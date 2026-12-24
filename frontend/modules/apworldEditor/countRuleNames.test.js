/**
 * Rules that ask for items with a COUNT for each (`HasAllCounts` / `HasAnyCount`: `args.item_counts = {name: count}`)
 * hold the item names as the KEYS of a map. The rename, the check and the readers see them like any other reference.
 *
 * ⛓ The corpus is DERIVED: every committed `_rules.json` that carries a count map, every name in one.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { itemNamesInRule } from '../procgenCore/ruleItemNames.js';
import { evaluateRuleWithInventory } from '../shared/procgen/library.js';
import { applyRulesDocOp } from './rulesDocOps.js';
import { ownRuleNames, validateRules } from './rulesUtils.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const COUNT_KINDS = ['HasAllCounts', 'HasAnyCount'];
const NEW = 'A name no preset has';

/** Every count-rule node anywhere in `value`: an independent raw scan. */
function countNodes(value, out = []) {
    if (!value || typeof value !== 'object') return out;
    if (COUNT_KINDS.includes(value.rule)) out.push(value);
    for (const v of Object.values(value)) countNodes(v, out);
    return out;
}
const namesOf = (node) => Object.keys(node.args.item_counts ?? node.args.items);
/** What the rules of player `p` hold: the regions and the goal. */
const rulesOf = (doc, p) => [doc.regions?.[p], doc.game_info?.[p]?.completion_condition];

const rename = (doc, from, to, player = '1') => {
    const r = applyRulesDocOp(doc, { op: 'rename-item', from, to, player });
    expect(r.ok, r.reason ?? r.error).toBe(true);
    return r.doc;
};

const corpus = execFileSync('git', ['-C', ROOT, 'grep', '-lE', 'HasAllCounts|HasAnyCount', '--', 'frontend/presets/*_rules.json'],
    { encoding: 'utf8' }).split('\n').filter(Boolean)
    .map((file) => ({ file, doc: JSON.parse(readFileSync(join(ROOT, file), 'utf8')) }))
    .flatMap(({ file, doc }) => Object.keys(doc.regions ?? {}).map((p) => ({ file, doc, p, nodes: countNodes(rulesOf(doc, p)) })))
    .filter(({ nodes }) => nodes.length > 0);

describe('every committed preset with a count rule', () => {
    it('there are such presets, with both kinds', () => {
        expect(corpus.length).toBeGreaterThan(0);
        expect(new Set(corpus.flatMap(({ nodes }) => nodes.map((n) => n.rule)))).toEqual(new Set(COUNT_KINDS));
    });

    it.each(corpus)('$file: the names are read, renamed everywhere, and renamed back', ({ doc, p, nodes }) => {
        for (const node of nodes) expect(itemNamesInRule(node)).toEqual(expect.arrayContaining(namesOf(node)));
        const before = JSON.stringify(doc);
        const issues = validateRules(doc, p).length;
        const names = [...new Set(nodes.flatMap(namesOf))];
        expect(names.length).toBeGreaterThan(0);
        for (const name of names) {
            const renamed = rename(doc, name, NEW, p);
            const left = countNodes(rulesOf(renamed, p)).flatMap(namesOf);
            expect(left).not.toContain(name);
            expect(left).toContain(NEW);
            expect(itemNamesInRule(rulesOf(renamed, p)), name).not.toContain(name);
            expect(validateRules(renamed, p).length).toBe(issues);
            expect(JSON.stringify(rename(renamed, NEW, name, p)) === before, `${name}: renamed back`).toBe(true);
        }
    });
});

/** Two items, `rule` on the one exit and `goal` as the goal. */
const world = ({ rule = { rule: 'True_' }, goal = { type: 'item_check', item: 'Old' } } = {}) => ({
    regions: { 1: {
        Menu: { name: 'Menu', exits: [{ name: 'go', connected_region: 'End', access_rule: rule }], locations: [] },
        End: { name: 'End', exits: [], locations: [] },
    } },
    start_regions: { 1: { default: ['Menu'], available: [] } },
    items: { 1: { Old: { name: 'Old', id: 1 }, Other: { name: 'Other', id: 2 } } },
    game_info: { 1: { completion_condition: goal } },
});
const ruleOf = (doc) => doc.regions['1'].Menu.exits[0].access_rule;
const goalOf = (doc) => doc.game_info['1'].completion_condition;
const counts = (rule, item_counts, key = 'item_counts') => ({ rule, args: { [key]: item_counts } });

describe('rename-item in a count map', () => {
    it.each(['item_counts', 'items'])('keeps the order of the keys and the counts (args.%s), and the source document', (key) => {
        const doc = world({ rule: counts('HasAllCounts', { Other: 1, Old: 3, Third: 2 }, key) });
        const kept = JSON.stringify(doc);
        expect(Object.entries(ruleOf(rename(doc, 'Old', 'New')).args[key])).toEqual([['Other', 1], ['New', 3], ['Third', 2]]);
        expect(JSON.stringify(doc)).toBe(kept);
    });

    // `New` is asked for but defined nowhere: a broken rule. Holding n of the renamed item is holding n of both.
    it.each(COUNT_KINDS.flatMap((kind) => [[1, 3], [3, 1], [2, 2]].map(([a, b]) => ({ kind, a, b }))))(
        '$kind {Old: $a, New: $b}: one entry, the same meaning', ({ kind, a, b }) => {
            for (const map of [{ Old: a, Other: 1, New: b }, { New: b, Other: 1, Old: a }]) {
                const rule = counts(kind, map);
                const merged = ruleOf(rename(world({ rule }), 'Old', 'New'));
                expect(Object.keys(merged.args.item_counts)).toEqual(['New', 'Other']);
                for (let n = 0; n <= 4; n += 1) {
                    for (const other of [0, 1]) {
                        const was = evaluateRuleWithInventory(rule, new Map([['Old', n], ['New', n], ['Other', other]]), '1');
                        const is = evaluateRuleWithInventory(merged, new Map([['New', n], ['Other', other]]), '1');
                        expect(typeof was).toBe('boolean');
                        expect(is, `${n} held, other ${other}`).toBe(was);
                    }
                }
            }
        },
    );

    it.each([
        ['the renamed one', { Old: { resolver: 'FromOption' }, New: 2 }],
        ['the one already there', { Old: 2, New: { resolver: 'FromOption' } }],
    ])('refused when the name is already there and a count is no plain number (%s)', (_label, map) => {
        for (const doc of [world({ rule: counts('HasAllCounts', map) }), world({ goal: counts('HasAnyCount', map) })]) {
            const r = applyRulesDocOp(doc, { op: 'rename-item', from: 'Old', to: 'New', player: '1' });
            expect(r.ok).toBe(false);
            expect(Object.values(r)).toContain(
                'Can\'t rename "Old" to "New": a rule already asks for "New", and its count isn\'t a plain number.');
        }
    });

    it('such a count is no obstacle without that collision', () => {
        const count = { resolver: 'FromOption', option: 'x' };
        const doc = world({ rule: counts('HasAllCounts', { Old: count, Other: 1 }) });
        expect(ruleOf(rename(doc, 'Old', 'New')).args.item_counts).toEqual({ New: count, Other: 1 });
        expect(rename(doc, 'Old', 'Old')).toEqual(doc);
    });

    it('a goal that is a count rule is renamed, at any depth', () => {
        const goal = { rule: 'Or', children: [counts('HasAnyCount', { Old: 2 }), counts('HasAllCounts', { Other: 1, Old: 1 })] };
        expect(goalOf(rename(world({ goal }), 'Old', 'New'))).toEqual({ rule: 'Or',
            children: [counts('HasAnyCount', { New: 2 }), counts('HasAllCounts', { Other: 1, New: 1 })] });
        expect(goalOf(rename(world({ goal: counts('HasAllCounts', { Old: 2 }) }), 'Old', 'New')))
            .toEqual(counts('HasAllCounts', { New: 2 }));
    });
});

/** The goals that name an item in another form than one `item_check`: a Rule Builder rule, or typed checks at any depth. */
const GOALS = [
    ['Has', (n) => ({ rule: 'Has', args: { item_name: n, count: 7 } })],
    ['HasAny in And', (n) => ({ rule: 'And', children: [{ rule: 'HasAny', args: { item_names: [n, 'Other'] } }] })],
    ['nested item_check', (n) => ({ type: 'and', conditions: [{ type: 'and', conditions: [{ type: 'item_check', item: n }] }] })],
    ['nested count_check', (n) => ({ type: 'and', conditions: [{ type: 'count_check', item: n, count: 16 }] })],
];

describe('a goal in any form', () => {
    it.each(GOALS)('%s: renamed, and an unknown item reported', (_label, goal) => {
        expect(goalOf(rename(world({ goal: goal('Old') }), 'Old', 'New'))).toEqual(goal('New'));
        const messages = (name) => validateRules(world({ goal: goal(name) }), '1').map((i) => i.message);
        expect(messages('Ghost')).toEqual(['Victory condition references unknown item "Ghost".']);
        expect(messages('Old')).toEqual([]);
    });

    it('every committed goal: each item it names by such a rule follows the rename', () => {
        const files = execFileSync('git', ['-C', ROOT, 'ls-files', '--', 'frontend/presets/*_rules.json'], { encoding: 'utf8' })
            .split('\n').filter(Boolean);
        /** An independent raw scan: names in typed checks and in Rule Builder args. */
        const named = (v, out = new Set()) => {
            if (!v || typeof v !== 'object') return out;
            if (['item_check', 'count_check'].includes(v.type) && typeof v.item === 'string') out.add(v.item);
            if (typeof v.rule === 'string' && typeof v.args?.item_name === 'string') out.add(v.args.item_name);
            for (const x of Object.values(v)) named(x, out);
            return out;
        };
        let nested = 0;
        for (const file of files) {
            const doc = JSON.parse(readFileSync(join(ROOT, file), 'utf8'));
            for (const [p, info] of Object.entries(doc.game_info ?? {})) {
                const goal = info?.completion_condition;
                if (goal?.type === 'item_check') continue; // the form every game's goal already had
                for (const name of named(goal)) {
                    nested += 1;
                    expect(Object.hasOwn(doc.items[p], name), `${file} ${name}`).toBe(true);
                    const after = named(rename(doc, name, NEW, p).game_info[p].completion_condition);
                    expect([after.has(name), after.has(NEW)], `${file} ${name}`).toEqual([false, true]);
                }
            }
        }
        expect(nested).toBeGreaterThan(0);
    });
});

describe('validateRules on a count map', () => {
    const errors = (doc) => validateRules(doc, '1').filter((i) => i.severity === 'error').map((i) => i.message);

    it.each(COUNT_KINDS)('%s: an undefined name is reported, a defined one is not', (kind) => {
        expect(errors(world({ rule: counts(kind, { Old: 1, Ghost: 2 }) })))
            .toEqual(['Exit "go" in "Menu" references unknown item "Ghost".']);
        expect(errors(world({ rule: counts(kind, { Old: 1, Other: 2 }) }))).toEqual([]);
    });

    it('in the goal too', () => {
        expect(errors(world({ goal: counts('HasAnyCount', { Old: 1, Ghost: 2 }) })))
            .toEqual(['Victory condition references unknown item "Ghost".']);
        expect(errors(world({ goal: counts('HasAnyCount', { Old: 1 }) }))).toEqual([]);
    });

    it('ownRuleNames reads the same names', () => {
        expect(ownRuleNames(counts('HasAnyCount', { Old: 1, Ghost: 2 }), 'item')).toEqual(['Old', 'Ghost']);
        expect(ownRuleNames(counts('HasAnyCount', { Old: 1 }), 'region')).toEqual([]);
    });
});
