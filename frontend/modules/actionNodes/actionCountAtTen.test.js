/**
 * AN-COUNTTEN-1: Count at Ten, the fourth committed TYPED mystery world (`mystery.present: true`), timed and without
 * regions (⚖ Robert 2026-12-07 "Host Count at Ten (Recommended)"; its names OK'd 2026-12-08 "Yes, use them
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
    // Two visits whose windows are open at the loop's start (ask_bell 0..2, hattie 0..1: every paper is held), so
    // order alone decides and neither waits.
    firstLoop: ['ask_bell', 'hattie'],
});

// ── The two rulings of 2026-12-08 this world's text rests on ─────────────────────────────────────────────────────

const REPO = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const text = (rel) => readFileSync(join(REPO, rel), 'utf8');
const GRAPH_PATH = 'frontend/modules/actionNodes/graphs/count-at-ten.json';
const GRAPH = JSON.parse(text(GRAPH_PATH));
const CASE_DIR = join(GAME_SUBMODULE_PATH, GRAPH.mystery.case);
const EXPORT = JSON.parse(text(join(CASE_DIR, 'visits.json')));
const STRUCTURE = JSON.parse(text(join(CASE_DIR, 'structure.json')));
const PRESET_OUT = 'frontend/presets/action_nodes_count_at_ten/AP_1/AP_1_rules.json';

describe('Count at Ten: the shared labels, numbered as Robert ruled ("Yes, numbered (Recommended)")', () => {
    // The two groups exactly as they were put to Robert: each label's visits, in the case's file order.
    const RULED = [
        ['watch_safe', 'watch_warned', 'watch'],
        ['found', 'found_locked', 'ruth_no'],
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

describe('Count at Ten: only the names Robert OK\'d ("Yes, use them (Recommended)") are published', () => {
    // What was put to Robert: the visit labels, the paper titles, the questions' `asks` and the first time. A case
    // name (an entity's, or a question's wrong answer) that none of those carries was not OK'd, and an effect label
    // was not put to him at all: neither may reach the graph, the preset, the docs or the in-app row. Read from the
    // case, so no such name is written here.
    const shown = [
        ...EXPORT.visits.flatMap((v) => [v.label, v.paper.title]),
        ...STRUCTURE.questions.map((q) => q.asks),
        EXPORT.clock[0].label,
    ].join('\n').toLowerCase();
    const people = EXPORT.entities.filter((e) => e.kind === 'person').map((e) => e.name);
    const wrongPeople = STRUCTURE.questions.flatMap((q) => q.others ?? []).filter((o) => /^[A-Z]\w+ [A-Z]\w+$/.test(o));
    const unshown = [...new Set([...people, ...wrongPeople])].filter((n) => !shown.includes(n.toLowerCase()));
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
    it('the case has names that were not OK\'d, and effect labels (the pin is not vacuous)', () => {
        expect(unshown.length).toBeGreaterThan(0);
        expect(effectLabels.length).toBeGreaterThan(0);
        // Every person the graph names was shown (the OK'd ones are in it: the check reads them, not around them).
        expect(people.filter((n) => text(GRAPH_PATH).includes(n)).length).toBeGreaterThan(0);
    });
    it.each(FILES)('%s carries no name that was not OK\'d (nor its surname) and no effect label', (rel) => {
        const t = text(rel).toLowerCase();
        for (const n of unshown) {
            expect(t.includes(n.toLowerCase()), `a name not OK'd`).toBe(false);
            expect(t.includes(n.split(' ').pop().toLowerCase()), `a surname not OK'd`).toBe(false);
        }
        for (const l of effectLabels) expect(t.includes(l.toLowerCase()), `an effect label`).toBe(false);
    });
});
