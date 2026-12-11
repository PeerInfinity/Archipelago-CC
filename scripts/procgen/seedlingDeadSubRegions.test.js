/**
 * ⛓ tile-dead-prune (PROTOTYPE): the dead test on synthetic graphs. The real-data pins (the delivered set, the order,
 * the keep-cases, the "harmless alone" mutant) are `seedlingDeadSubRegions.slow.test.js`.
 */
import { describe, expect, it } from 'vitest';

import { findDeadSubRegions, minimalTerms } from './seedlingDeadSubRegions.js';

const has = (n, count) => ({ rule: 'Has', args: { item_name: n, ...(count ? { count } : {}) } });
const and = (...c) => ({ rule: 'And', children: c });
const or = (...c) => ({ rule: 'Or', children: c });
const T = { rule: 'True_' };

/** One level `level_1` with sub-regions; rows `[from, to, rule]` (directed). */
function world(subs, rows, { exits = {}, locations = {} } = {}) {
    const ap = {};
    for (const s of subs) ap[`level_1__${s}`] = { exits: [], locations: (locations[s] ?? []).map((name) => ({ name })) };
    for (const [f, t, rule] of rows) ap[`level_1__${f}`].exits.push({ connected_region: `level_1__${t}`, access_rule: rule });
    const atlas = {
        regions: [{
            region_id: 'level_1',
            subgraph: { sub_regions: subs },
            exits: Object.entries(exits).map(([s, id]) => ({ exit_id: id, sub_region: s })),
        }],
        vanilla_layout: {},
    };
    return { ap, atlas };
}
const both = (a, b, rule) => [[a, b, rule], [b, a, rule]];

describe('minimalTerms', () => {
    it('is the minimal DNF of a monotone rule (counts kept, supersets dropped)', () => {
        const t = minimalTerms(and(or(has('A'), has('B')), or(has('A'), has('C', 2))));
        expect(t.map((m) => Object.fromEntries(m))).toEqual([{ A: 1 }, { B: 1, C: 2 }]);
        expect(minimalTerms(T).map((m) => m.size)).toEqual([0]);
        expect(minimalTerms({ rule: 'False_' })).toEqual([]);
    });
    it('returns null past maxTerms, and refuses an unknown kind', () => {
        const wide = and(...[0, 1, 2, 3].map((i) => or(has(`a${i}`), has(`b${i}`))));
        expect(minimalTerms(wide, 8)).toBeNull();
        expect(minimalTerms(wide, 16)).toHaveLength(16);
        expect(() => minimalTerms({ rule: 'Not', children: [has('A')] })).toThrow(/not monotone/);
    });
});

describe('findDeadSubRegions', () => {
    it('a dead-end island is dead; a way through is kept with its witness', () => {
        // a — x — b, a — b only with K: x is the only way from a to b without K
        const w = world(['a', 'b', 'x', 'y'], [...both('a', 'x', T), ...both('x', 'b', T), ...both('a', 'b', has('K')), ...both('a', 'y', T)],
            { exits: { a: 'door_a', b: 'door_b' } });
        const r = findDeadSubRegions(w.ap, w.atlas);
        expect(r.dead.map((d) => d.name)).toEqual(['level_1__y']);
        expect(r.kept).toEqual([expect.objectContaining({ name: 'level_1__x', why: 'a way through', term: {} })]);
    });
    it('a member that owns an exit, a location or the start is never empty', () => {
        const w = world(['a', 'x', 'y', 'z'], [...both('a', 'x', T), ...both('a', 'y', T), ...both('a', 'z', T)],
            { exits: { a: 'door_a', x: 'door_x' }, locations: { y: ['loc'] } });
        w.atlas.vanilla_layout = { start_region: 'level_1', start_sub_region: 'z' };
        expect(findDeadSubRegions(w.ap, w.atlas).empty).toEqual([]);
        // alsoOwned (another arm's binder): owned too
        const v = world(['a', 'y'], both('a', 'y', T), { exits: { a: 'door_a' } });
        expect(findDeadSubRegions(v.ap, v.atlas).dead).toHaveLength(1);
        expect(findDeadSubRegions(v.ap, v.atlas, { alsoOwned: ['level_1__y'] }).dead).toHaveLength(0);
    });
    it('an event is an atom: the walk mints nothing', () => {
        // a -> x needs E; x -> b free; a -> b needs E too: dead. a -> b needing F instead: x is a way through under [E].
        const dead = world(['a', 'b', 'x'], [['a', 'x', has('E')], ['x', 'b', T], ['a', 'b', has('E')]], { exits: { a: 'd1', b: 'd2' } });
        expect(findDeadSubRegions(dead.ap, dead.atlas).dead).toHaveLength(1);
        const kept = world(['a', 'b', 'x'], [['a', 'x', has('E')], ['x', 'b', T], ['a', 'b', has('F')]], { exits: { a: 'd1', b: 'd2' } });
        expect(findDeadSubRegions(kept.ap, kept.atlas).kept[0].term).toEqual({ E: 1 });
    });
    it('two alternate ways through: the ORDER decides which one goes, and only one does', () => {
        const w = world(['a', 'b', 'p', 'q'], [...both('a', 'p', T), ...both('p', 'b', T), ...both('a', 'q', T), ...both('q', 'b', T)],
            { exits: { a: 'd1', b: 'd2' } });
        const fwd = findDeadSubRegions(w.ap, w.atlas).dead.map((d) => d.name);
        const rev = findDeadSubRegions(w.ap, w.atlas, { order: (xs) => [...xs].sort().reverse() }).dead.map((d) => d.name);
        expect(fwd).toEqual(['level_1__p']);
        expect(rev).toEqual(['level_1__q']);
    });
    it('a non-monotone kind KEEPS the member by name; a DNF overflow KEEPS it with the cap', () => {
        const w = world(['a', 'y'], both('a', 'y', { rule: 'Not', children: [has('K')] }), { exits: { a: 'd' } });
        expect(findDeadSubRegions(w.ap, w.atlas).kept).toEqual([expect.objectContaining({ why: 'non-monotone rule kind', kinds: ['Not'] })]);
        const wide = and(...[0, 1, 2, 3].map((i) => or(has(`a${i}`), has(`b${i}`))));
        const v = world(['a', 'b', 'x'], [['a', 'x', wide], ['x', 'b', T], ['a', 'b', T]], { exits: { a: 'd1', b: 'd2' } });
        expect(findDeadSubRegions(v.ap, v.atlas, { maxTerms: 8 }).kept).toEqual([expect.objectContaining({ why: 'dnf-overflow', maxTerms: 8 })]);
        expect(findDeadSubRegions(v.ap, v.atlas).dead).toHaveLength(1);
    });
    it('iterates: a member blocked only by a pair through another dead member falls in a later iteration', () => {
        // y's only pair is z -> a under [K], with no other way z -> a ... until z itself is dead
        const w = world(['a', 'y', 'z'], [...both('a', 'y', T), ['z', 'y', T], ['y', 'z', has('K')]], { exits: { a: 'd' } });
        const r = findDeadSubRegions(w.ap, w.atlas, { order: (xs) => [...xs].sort() });
        expect(r.dead.map((d) => [d.name, d.iteration])).toEqual([['level_1__z', 1], ['level_1__y', 2]]);
    });
});
