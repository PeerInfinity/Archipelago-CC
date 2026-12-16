/**
 * AN-COUNTTEN-1: Count at Ten, the fourth committed TYPED mystery world (`mystery.present: true`), timed and without
 * regions (⚖ the maintainer 2026-12-07 "Host Count at Ten (Recommended)"; its names OK'd 2026-12-08 "Yes, use them
 * (Recommended)", and its shared labels "Yes, numbered (Recommended)"). The pins are `fixtures/typedWorldPins.js`, as
 * The Last Tide's: the graph held to the case's export at the pinned game field by field (the numbered labels, the
 * effects' links and `shuts` included), the compile byte-identical, the other committed worlds untyped, and the
 * runtime's record of two loops, each act at its start unit. This file gives the world's two inputs.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GAME_SUBMODULE_PATH } from '../mysteryArchipelago/mysteryPage.js';
import { describeTypedWorld } from './fixtures/typedWorldPins.js';

describeTypedWorld({
    graphPath: 'frontend/modules/actionNodes/graphs/count-at-ten.json',
    // The one hand reading: the export's first time, and the hour it says.
    firstTimeRead: { id: 't.fri_six', label: 'Friday, six o\'clock', start: '18:00' },
    // Two visits whose windows are open at the loop's start (ask_lighting_operator 0..2, stage_manager 0..1: every paper is held), so
    // order alone decides and neither waits.
    firstLoop: ['ask_lighting_operator', 'stage_manager'],
});

// ── The two rulings of 2026-12-08 this world's text rests on ─────────────────────────────────────────────────────

const REPO = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const text = (rel) => readFileSync(join(REPO, rel), 'utf8');
const GRAPH_PATH = 'frontend/modules/actionNodes/graphs/count-at-ten.json';
const GRAPH = JSON.parse(text(GRAPH_PATH));
const CASE_DIR = join(GAME_SUBMODULE_PATH, GRAPH.mystery.case);
const EXPORT = JSON.parse(text(join(CASE_DIR, 'visits.json')));
const PRESET_OUT = 'frontend/presets/action_nodes_count_at_ten/AP_1/AP_1_rules.json';

describe('Count at Ten: the shared labels, numbered as the maintainer ruled ("Yes, numbered (Recommended)")', () => {
    // The two groups exactly as they were put to the maintainer: each label's visits, in the case's file order.
    const RULED = [
        ['watch_safe', 'watch_warned', 'watch'],
        ['found', 'found_locked', 'treasurer_no'],
    ];
    it('the case has exactly these groups of visits sharing a label, in file order', () => {
        const byLabel = new Map();
        for (const v of EXPORT.visits) byLabel.set(v.label, [...(byLabel.get(v.label) ?? []), v.id]);
        expect([...byLabel.values()].filter((ids) => ids.length > 1)).toEqual(RULED);
    });
    it.each(RULED.map((ids) => [ids.join('/'), ids]))('%s: separate nodes, the label numbered (1), (2), (3)', (_k, ids) => {
        const label = EXPORT.visits.find((v) => v.id === ids[0]).label;
        expect(ids.map((id) => GRAPH.nodes[id].name)).toEqual(ids.map((_id, i) => `${label} (${i + 1})`));
    });
});

describe('Count at Ten: no effect label is published', () => {
    // AN-COUNTTEN-1 held here that only the names the maintainer OK'd ("Yes, use them (Recommended)") were published. AN-ROLES-1
    // (⚖ the maintainer 2026-12-10, "Roles everywhere") replaced that: no person's name may stand in our data at all, and
    // `mysteryArchipelago/noPersonNamesInOurData.test.js` holds it for every hosted case, by the game's own rule. What
    // stays here: an effect label was never put to the maintainer, so none may reach the graph, the preset, the docs or the
    // in-app row. Read from the case, so no such label is written here.
    const effectLabels = (EXPORT.effects ?? []).map((e) => e.label);
    const FILES = [
        GRAPH_PATH,
        PRESET_OUT,
        'docs/json/developer/procgen/action-nodes.md',
        'docs/json/developer/procgen/mystery.md',
        'docs/json/developer/procgen/pipeline-presets.md',
        'frontend/modules/tests/testCases/actionNodesMysteryTests.js',
        'frontend/test-configs/playwright_tests_config-substrates.json',
    ];
    it('the case has effect labels (the pin is not vacuous)', () => {
        expect(effectLabels.length).toBeGreaterThan(0);
    });
    it.each(FILES)('%s carries no effect label', (rel) => {
        const t = text(rel).toLowerCase();
        for (const l of effectLabels) expect(t.includes(l.toLowerCase()), `an effect label`).toBe(false);
    });
});
