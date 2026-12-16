/**
 * probe-rule-k-dstar-on.mjs's pure parts: the ON-vs-OFF row diff and the by-name, both-ways comparison (the build itself runs
 * nightly, never here). Mutants: an extra row, a missing row and a move outside the rules each fail by name.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { compareToExpected, diffRuleRows, EXPECTED_FILE, reachesLocation } from './probe-rule-k-dstar-on.mjs';
import { isGateFile } from './gateRoster.js';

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
    it('the committed list is the 7 rows at theta 25, sorted and unique; the 11 pruned rows are listed apart', () => {
        const e = JSON.parse(readFileSync(EXPECTED_FILE, 'utf8'));
        expect(e.theta).toBe(25);
        expect(e.rows).toHaveLength(7);
        expect([...new Set(e.rows)].sort()).toEqual(e.rows);
        // tile-dead-prune: 18 rows loosen ON before the prune; 11 lose an endpoint to it (check (e) holds them by name)
        expect(e.prunedRows).toHaveLength(11);
        expect([...new Set(e.prunedRows)].sort()).toEqual(e.prunedRows);
        expect(e.prunedRows.filter((k) => e.rows.includes(k))).toEqual([]);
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

// ⛔ The probe must run NIGHTLY and never on push. Every `check-*.mjs` under scripts/procgen is a push gate by its NAME
// (gateRoster.isGateFile), and this file once ran on every push as `check-rule-k-dstar-on.mjs` (tile-k-dstar-flag). These rows
// go red on a rename back into the gate namespace, and on a nightly step that no longer runs the probe.
describe('probe-rule-k-dstar-on — nightly only, never a push gate', () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const WORKFLOW = path.resolve(here, '../../.github/workflows/test-substrates-nightly.yml');
    const job = () => {
        const lines = readFileSync(WORKFLOW, 'utf8').split('\n');
        const at = lines.findIndex((l) => /^ {2}rule-k-dstar-on:\s*$/.test(l));
        expect(at, 'the nightly workflow has a `rule-k-dstar-on` job').toBeGreaterThan(-1);
        const end = lines.findIndex((l, i) => i > at && /^ {2}[A-Za-z0-9_-]+:\s*$/.test(l));
        return lines.slice(at, end === -1 ? undefined : end).join('\n');
    };
    const ran = () => [...job().matchAll(/run:\s*node\s+scripts\/procgen\/(\S+\.mjs)/g)].map((m) => m[1]);

    it('the nightly rule-k-dstar-on job runs this probe, and the file it names exists', () => {
        const probe = path.basename(fileURLToPath(new URL('./probe-rule-k-dstar-on.mjs', import.meta.url)));
        expect(ran()).toContain(probe);
        expect(existsSync(path.join(here, probe))).toBe(true);
    });
    it('the probe is NOT a push gate by name, and no check-* twin of it exists', () => {
        expect(isGateFile('probe-rule-k-dstar-on.mjs')).toBe(false);
        for (const f of ran().filter((x) => /rule-k-dstar/.test(x))) expect(isGateFile(f), `${f} would run on every push`).toBe(false);
        expect(readdirSync(here).filter((f) => /^check-.*rule-k-dstar.*\.mjs$/.test(f))).toEqual([]);
    });
});
