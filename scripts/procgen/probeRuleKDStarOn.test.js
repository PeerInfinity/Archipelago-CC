/**
 * probe-rule-k-dstar-on.mjs's pure parts: the ON-vs-OFF row diff and the by-name, both-ways comparison (the build itself runs
 * nightly, never here). Mutants: an extra row, a missing row and a move outside the rules each fail by name.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compareToExpected, diffRuleRows, EXPECTED_FILE, reachesLocation } from './probe-rule-k-dstar-on.mjs';

const doc = (id, rules, extra = {}) => ({ atlas_id: id, regions: [{ region_id: 'level_73', subgraph: { internal_exits: Object.entries(rules).map(([k, r]) => {
    const [from, to] = k.split('->'); return { from, to, access_rule: r, ...extra };
}) } }] });
const ARM = { rule: 'Or', children: [{ rule: 'Has', item: 'Ghost Spear' }] };

describe('probe-rule-k-dstar-on — the diff and the comparison', () => {
    it('names the rows whose rule moved, ignores the atlas id, and flags any other move', () => {
        const off = doc('a', { 'r0c4->r1c6': ARM, 'r3c7->r5c7': ARM });
        expect(diffRuleRows(off, doc('b', { 'r0c4->r1c6': null, 'r3c7->r5c7': ARM }))).toEqual({ changed: ['level_73 r0c4->r1c6'], otherDiff: false });
        expect(diffRuleRows(off, doc('b', { 'r0c4->r1c6': null, 'r3c7->r5c7': ARM }, { bidirectional: false })).otherDiff).toBe(true);
        const hashed = (d, h) => ({ ...d, provenance: { content_hash: h, producer: 'p' } });
        expect(diffRuleRows(hashed(off, 'a'), hashed(doc('b', { 'r0c4->r1c6': null, 'r3c7->r5c7': ARM }), 'b')).otherDiff).toBe(false);
        expect(diffRuleRows(hashed(off, 'a'), { ...hashed(off, 'a'), provenance: { content_hash: 'a', producer: 'q' } }).otherDiff).toBe(true);
    });
    it('is red in both directions, by name', () => {
        expect(compareToExpected(['x', 'y'], ['x', 'y'])).toEqual({ extra: [], missing: [] });
        expect(compareToExpected(['x', 'y', 'z'], ['x', 'y'])).toEqual({ extra: ['z'], missing: [] });
        expect(compareToExpected(['x'], ['x', 'y'])).toEqual({ extra: [], missing: ['y'] });
    });
    it('the committed list is the 18 rows at theta 25, sorted and unique', () => {
        const e = JSON.parse(readFileSync(EXPECTED_FILE, 'utf8'));
        expect(e.theta).toBe(25);
        expect(e.rows).toHaveLength(18);
        expect([...new Set(e.rows)].sort()).toEqual(e.rows);
    });
    it('reach: a location behind a closed rule is not reached; opening the rule reaches it', () => {
        const has = (i) => ({ rule: 'Has', args: { item_name: i } });
        const lv = (rule) => ({ regions: [{ region_id: 'L', locations: [{ name: 'X', sub_region: 'c' }], subgraph: { internal_exits: [
            { from: 'b', to: 'a', bidirectional: true, access_rule: has('Suit') }, { from: 'b', to: 'c', bidirectional: true, access_rule: rule }] } }] });
        const q = { level: 'L', from: 'a', items: ['Suit'], location: 'X' };
        expect(reachesLocation(lv({ rule: 'Or', children: [has('Sword')] }), q)).toBe(false);
        expect(reachesLocation(lv({ rule: 'True_' }), q)).toBe(true);
        expect(reachesLocation(lv({ rule: 'True_' }), { ...q, items: [] })).toBe(false);
        expect(reachesLocation(lv({ rule: 'Mystery' }), q)).toBe(false);
    });
});
