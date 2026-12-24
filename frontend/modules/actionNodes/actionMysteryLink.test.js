// actionNodes — the mystery link (AN-MYST-1, AN-MYST-2, AN-MYST-3): a graph's `mystery` block, validated; the goal as the case's
// goal QUESTION (⚖ the maintainer 2026-11-26: Q1 "Page questions only", Q5 "Full: papers + requires"), with its rule from the
// case's own export; and the `slot_data.mystery` the compiler writes for the mystery page's bridge.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ACTION_GRAPH_REFUSALS, MYSTERY_CASE_REGION, validateActionGraph } from './actionGraph.js';
import { CASE_PAYLOAD_KIND, compileActionGraph, mysterySlotDataOf, placementsFromRules } from './actionGraphCompiler.js';
import { MYSTERY_CASE_REFUSALS, caseLogicOf, questionsOf } from './mysteryCaseLogic.js';
import { buildActionModel } from './actionModel.js';
import { playToGoal } from './actionPlanner.js';
import { playLiveToGoal } from './actionLiveSim.js';
import { caseLogicForGraph, committedActionPresets } from '../../../scripts/procgen/action-nodes-compile.mjs';
import { GAME_SUBMODULE_PATH } from '../mysteryArchipelago/mysteryPage.js';
import { GOAL_ITEM } from '../procgenCore/goalItem.js';
import { threeQuestionCase } from './fixtures/mysteryQuestionCases.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '../../..');
const read = (rel) => JSON.parse(readFileSync(join(REPO, rel), 'utf8'));
const SAME_MONDAY = read('frontend/modules/actionNodes/graphs/same-monday.json');
const EXPORT = read(join(GAME_SUBMODULE_PATH, SAME_MONDAY.mystery.case, 'visits.json'));
const LOGIC = caseLogicOf(EXPORT);
const withMystery = (patch) => ({ ...SAME_MONDAY, mystery: { ...SAME_MONDAY.mystery, ...patch } });
const codes = (graph) => validateActionGraph(graph).errors.map((e) => `${e.code} ${e.path}`);
const allLocations = (rules) => Object.values(rules.regions['1']).flatMap((r) => r.locations);
const codeOf = (fn) => { try { fn(); } catch (e) { return e.code; } return null; };

describe('a graph\'s mystery link is validated', () => {
    it('The Same Monday\'s link is valid, and it has no goal node', () => {
        expect(validateActionGraph(SAME_MONDAY).errors).toEqual([]);
        expect(Object.values(SAME_MONDAY.nodes).some((n) => n.kind === 'goal')).toBe(false);
    });
    it('without the link the graph needs its goal node again', () => {
        const { mystery: _, ...bare } = SAME_MONDAY;
        expect(codes(bare)).toEqual([`${ACTION_GRAPH_REFUSALS.GOAL_NOT_ONE} nodes`]);
    });
    it('a question goal AND a goal node is refused', () => {
        const graph = { ...SAME_MONDAY, nodes: { ...SAME_MONDAY.nodes, q: { name: 'Q', kind: 'goal', time: 0, limit: 1, region: 'saltby', after: [['monday']] } } };
        expect(codes(graph)).toEqual([`${ACTION_GRAPH_REFUSALS.GOAL_NOT_ONE} nodes`]);
    });
    it('each bad form is refused by name', () => {
        const B = ACTION_GRAPH_REFUSALS.BAD_MYSTERY;
        expect(codes({ ...SAME_MONDAY, mystery: [] })).toEqual([`${ACTION_GRAPH_REFUSALS.GOAL_NOT_ONE} nodes`, `${B} mystery`]);
        expect(codes(withMystery({ version: '' }))).toEqual([`${B} mystery.version`]);
        expect(codes(withMystery({ extra: 1 }))).toEqual([`${ACTION_GRAPH_REFUSALS.UNKNOWN_FIELD} mystery.extra`]);
        expect(codes(withMystery({ goal: 'q.nope' }))).toEqual([`${B} mystery.goal`]);
        expect(codes(withMystery({ questions: {} }))).toContain(`${B} mystery.questions`);
        expect(codes(withMystery({ questions: { 'q.who': {} } }))).toEqual([`${B} mystery.questions.q.who`]);
        expect(codes(withMystery({ papers: {} }))).toEqual([`${B} mystery.papers`]);
        expect(codes(withMystery({ papers: { 'paper-nope': 'x' } }))).toEqual([`${B} mystery.papers.paper-nope`]);
        expect(codes(withMystery({ papers: { 'paper-inn': 'inn', 'paper-office': 'inn' } })))
            .toEqual([`${B} mystery.papers.paper-office`]);
        // A question's location name is a name of the world like any other.
        expect(codes(withMystery({ questions: { 'q.who': { name: SAME_MONDAY.nodes.inn.name } } })))
            .toEqual([`${ACTION_GRAPH_REFUSALS.DUPLICATE_NAME} nodes.inn`]);
        // The Case region's name is not a node's.
        const clash = { ...SAME_MONDAY, nodes: { ...SAME_MONDAY.nodes, [MYSTERY_CASE_REGION]: { ...SAME_MONDAY.nodes.inn, name: 'Elsewhere' } } };
        expect(codes(clash)).toContain(`${B} nodes.${MYSTERY_CASE_REGION}`);
    });
});

// ⚖ the maintainer 2026-11-28 (the pool decision, "Real item + hidden marker"; AN-MYST-3). A SYNTHETIC three-question case
// over The Same Monday's papers (fixtures/mysteryQuestionCases.js; generic names): QA needs one paper; QB another and
// QA; QG, the goal, a third and QB. Plus a filler boon, since two more checks now need items.
const { graph: SYNTHETIC, visits: SYN_VISITS } = threeQuestionCase(SAME_MONDAY);
const SYN_LOGIC = caseLogicOf(SYN_VISITS);
const nameOfPaper = (paper) => SAME_MONDAY.boons[Object.keys(SAME_MONDAY.mystery.papers).find((b) => SAME_MONDAY.mystery.papers[b] === paper)].name;
const ruleKinds = (rule, out = new Set()) => {
    if (!rule || typeof rule !== 'object') return out;
    out.add(rule.rule);
    for (const c of rule.children ?? []) ruleKinds(c, out);
    return out;
};

describe('⚖ the pool decision (the maintainer 2026-11-28, "Real item + hidden marker"): every question is a check', () => {
    const { rules, report } = compileActionGraph(SYNTHETIC, { seed: 1, caseLogic: SYN_LOGIC });
    const caseLocs = rules.regions['1'][MYSTERY_CASE_REGION].locations;
    const byName = Object.fromEntries(caseLocs.map((l) => [l.name, l]));
    const model = buildActionModel(SYNTHETIC, { questions: questionsOf(SYNTHETIC, SYN_LOGIC) });

    it('the validator accepts questions other than the goal (no more mystery-pool-decision-pending)', () => {
        expect(validateActionGraph(SYNTHETIC).errors).toEqual([]);
        expect(Object.values(ACTION_GRAPH_REFUSALS)).not.toContain('mystery-pool-decision-pending');
        expect(Object.values(MYSTERY_CASE_REFUSALS)).not.toContain('mystery-pool-decision-pending');
        // A non-goal question counts as a check of the pool: without the filler, the pool is short.
        const { filler: _, ...noFiller } = SYNTHETIC;
        expect(codes(noFiller)).toEqual([`${ACTION_GRAPH_REFUSALS.ITEM_POOL_SHORT} boons`]);
        // Each question's "Solved:" name is a name of the world too.
        expect(codes({ ...SYNTHETIC, boons: { ...SYNTHETIC.boons, [SYNTHETIC.filler]: { name: 'Solved: Question A', count: 1 } } }))
            .toEqual([`${ACTION_GRAPH_REFUSALS.DUPLICATE_NAME} mystery.questions.q.a`]);
    });
    it('the case reader keeps `requires` in the export\'s shape, and refuses an unknown or circular one by name', () => {
        expect(SYN_LOGIC.questions.find((q) => q.id === 'q.b').ways).toEqual([{ papers: ['inn'], requires: ['q.a'] }]);
        const unknown = caseLogicOf({ goal: { question: 'q.g' }, questions: [...SYN_LOGIC.questions.slice(0, 2), { id: 'q.g', ways: [{ papers: [], requires: ['q.zz'] }] }] });
        expect(codeOf(() => questionsOf(SYNTHETIC, unknown))).toBe(MYSTERY_CASE_REFUSALS.UNKNOWN_REQUIRES);
        const circular = caseLogicOf({
            goal: { question: 'q.g' },
            questions: [{ id: 'q.a', ways: [{ papers: [], requires: ['q.b'] }] }, ...SYN_LOGIC.questions.slice(1)],
        });
        expect(codeOf(() => questionsOf(SYNTHETIC, circular))).toBe(MYSTERY_CASE_REFUSALS.REQUIRES_LOOP);
    });
    it('the Case region: each question a location; a "Solved:" event beside each REQUIRED one; the goal holds Victory', () => {
        expect(caseLocs.map((l) => l.name)).toEqual(['Question A', 'Solved: Question A', 'Question B', 'Solved: Question B', 'Question G']);
        for (const q of ['Question A', 'Question B']) {
            const loc = byName[q];
            expect(loc.locked).toBeUndefined();
            expect(loc.id).toEqual(expect.any(Number));
            expect(Object.keys(SYNTHETIC.boons).map((b) => SYNTHETIC.boons[b].name)).toContain(loc.item.name);
            const ev = byName[`Solved: ${q}`];
            // The SAME rule as its question; a locked event item of its own name; no AP id; NO event_kind.
            expect(ev.access_rule).toEqual(loc.access_rule);
            expect([ev.id, ev.locked, ev.event, ev.item.name, ev.event_kind]).toEqual([null, true, true, `Solved: ${q}`, undefined]);
            expect(rules.items['1'][`Solved: ${q}`]).toMatchObject({ id: null, event: true, classification: 'progression', max_count: 1 });
        }
        expect(byName['Solved: Question G']).toBeUndefined(); // nothing requires the goal
        expect([byName['Question G'].item.name, byName['Question G'].locked]).toEqual([GOAL_ITEM, true]);
        expect(rules.world['1'].slot_data.mystery.locations).toEqual({ 'Question A': 'q.a', 'Question B': 'q.b', 'Question G': 'q.g' });
    });
    it('⛓ `requires` is a plain Has of the required question\'s "Solved:" event — no new rule kind', () => {
        const has = (item) => ({ rule: 'Has', args: { item_name: item, count: 1 } });
        const hasOf = (rule) => (rule.rule === 'And' ? rule.children : [rule]).map((h) => h.args.item_name);
        expect(hasOf(byName['Question A'].access_rule)).toEqual([nameOfPaper('office')]);
        expect(hasOf(byName['Question B'].access_rule)).toEqual([nameOfPaper('inn'), 'Solved: Question A']);
        expect(hasOf(byName['Question G'].access_rule)).toEqual([nameOfPaper('watch'), 'Solved: Question B']);
        const kinds = new Set(caseLocs.flatMap((l) => [...ruleKinds(l.access_rule)]));
        const sameMondayKinds = new Set(Object.values(compileActionGraph(SAME_MONDAY, { seed: 1, caseLogic: LOGIC }).rules.regions['1'])
            .flatMap((r) => [...r.locations.map((l) => l.access_rule), ...r.exits.map((e) => e.access_rule)]).flatMap((r) => [...ruleKinds(r)]));
        expect([...kinds].filter((k) => !sameMondayKinds.has(k))).toEqual([]);
        expect(has('x').rule).toBe('Has');
        expect(report.targets['Question B']).toMatchObject({ kind: 'question', rule: `Has(${nameOfPaper('inn')}) & Has(Solved: Question A)`, solved_event: 'Solved: Question B' });
    });
    it('the fill counts the question locations: the pool is node checks + non-goal questions, and both hold pool items', () => {
        const poolTotal = Object.entries(rules.itempool_counts['1'])
            .filter(([name]) => Object.values(SYNTHETIC.boons).some((b) => b.name === name))
            .reduce((n, [, k]) => n + k, 0);
        expect(poolTotal).toBe(model.checkIndices.length + 2);
        const placements = report.placements;
        expect(Object.keys(placements)).toEqual(expect.arrayContaining(['Question A', 'Question B']));
        expect(Object.keys(placements)).toHaveLength(model.checkIndices.length + 2);
        expect(placementsFromRules(rules, model)['Question A']).toBeDefined();
    });
    it('A6: the goal is in the sphere log, after both events, each event after its question\'s papers', () => {
        const spheres = rules.sphere_log.filter((e) => e.type === 'state_update').map((e) => e.player_data['1'].sphere_locations ?? []);
        const at = (name) => spheres.findIndex((s) => s.includes(name));
        expect(at('Question G')).toBeGreaterThan(at('Solved: Question B'));
        expect(at('Solved: Question B')).toBeGreaterThan(at('Solved: Question A'));
        expect(at('Solved: Question A')).toBeGreaterThanOrEqual(0);
        // The sphere log's own walk: "Solved: QA" is reached only once the office paper's check is.
        expect(at('Solved: Question A')).toBeGreaterThan(at(SAME_MONDAY.nodes.office.name));
    });
    it('the bot plays it to the goal on both paths, each question in `requires` order, receiving each question\'s item', () => {
        const pure = playToGoal(model, { placements: placementsFromRules(rules, model) });
        expect(pure.reachedGoal).toBe(true);
        const order = pure.loops.flatMap((l) => l.checks).filter((c) => c.startsWith('Question '));
        expect(order).toEqual(['Question A', 'Question B', 'Question G']);
        const received = pure.loops.flatMap((l) => l.received);
        expect(received).toEqual(expect.arrayContaining([byName['Question A'].item.name, byName['Question B'].item.name]));
        const live = playLiveToGoal(rules);
        expect(live.reachedGoal).toBe(true);
        expect(live.loops.flatMap((l) => l.checks).filter((c) => c.startsWith('Question '))).toEqual(['Question A', 'Question B', 'Question G']);
    });
    it('⛓ every evaluator auto-collects the kind-less "Solved:" event, and only once its question\'s ways are held', async () => {
        const { autoCollectsEvent } = await import('../stateManager/core/eventKinds.js');
        expect(autoCollectsEvent(byName['Solved: Question A'])).toBe(true);
        const { StateManager } = await import('../stateManager/stateManager.js');
        const { evaluateRule } = await import('../shared/ruleEngine.js');
        const { workerLoggerInstance } = await import('../../app/core/universalLogger.js');
        const sm = new StateManager(evaluateRule, workerLoggerInstance);
        sm.loadFromJSON(structuredClone(rules), '1');
        sm.computeReachableRegions();
        const give = (itemName) => {
            sm.applyRuntimeState({ resetInventory: false, receivedItemsForProcessing: [{ itemName, locationNameToMark: null }] });
            sm.computeReachableRegions();
        };
        const held = (name) => sm.inventory[name] ?? 0;
        const reachable = (name) => sm.isLocationAccessible({ ...byName[name], region: MYSTERY_CASE_REGION });
        expect([held('Solved: Question A'), reachable('Question A'), reachable('Question B')]).toEqual([0, false, false]);
        give(nameOfPaper('inn'));
        // QB's own paper alone is not enough: it requires QA, whose event is not collected.
        expect([held('Solved: Question A'), reachable('Question B')]).toEqual([0, false]);
        give(nameOfPaper('office'));
        expect([held('Solved: Question A'), reachable('Question A'), reachable('Question B')]).toEqual([1, true, true]);
        expect(held('Solved: Question B')).toBe(1);
        expect(reachable('Question G')).toBe(false); // the watch paper is not held
    });
});

describe('the case\'s logic is read from its export (both shapes)', () => {
    it('the pinned export\'s full form', () => {
        expect(LOGIC.goal).toBe(SAME_MONDAY.mystery.goal);
        expect(LOGIC.questions.map((q) => q.id)).toEqual(Object.keys(SAME_MONDAY.mystery.questions));
    });
    it('the earlier flat form (`goal.papers` alone) reads as ways with no requires, and agrees for the pinned case', () => {
        const flat = { goal: { question: EXPORT.goal.question, papers: EXPORT.goal.papers } };
        expect(caseLogicOf(flat)).toEqual({
            goal: EXPORT.goal.question,
            questions: [{ id: EXPORT.goal.question, ways: EXPORT.goal.papers.map((p) => ({ papers: [...p].sort(), requires: [] })) }],
        });
        expect(caseLogicOf(flat).questions).toEqual(LOGIC.questions);
    });
    it('a missing logic, another goal, or an unmapped paper is refused by name', () => {
        expect(codeOf(() => questionsOf(SAME_MONDAY, null))).toBe(MYSTERY_CASE_REFUSALS.NO_LOGIC);
        expect(codeOf(() => questionsOf(SAME_MONDAY, { ...LOGIC, goal: 'q.other' }))).toBe(MYSTERY_CASE_REFUSALS.OTHER_GOAL);
        const unmapped = { ...LOGIC, questions: [{ id: LOGIC.goal, ways: [{ papers: ['nobody'], requires: [] }] }] };
        expect(codeOf(() => questionsOf(SAME_MONDAY, unmapped))).toBe(MYSTERY_CASE_REFUSALS.UNMAPPED_PAPER);
        expect(codeOf(() => compileActionGraph(SAME_MONDAY, { seed: 1 }))).toBe(MYSTERY_CASE_REFUSALS.NO_LOGIC);
    });
});

describe('the compiled world: the goal is the page\'s question, in the Case region', () => {
    const { rules } = compileActionGraph(SAME_MONDAY, { seed: 1, caseLogic: LOGIC });
    const m = SAME_MONDAY.mystery;
    const goalName = m.questions[m.goal].name;
    const goalLoc = allLocations(rules).find((l) => l.name === goalName);
    const model = buildActionModel(SAME_MONDAY, { questions: questionsOf(SAME_MONDAY, LOGIC) });

    it('slot_data.mystery: the shape the page\'s bridge reads, every question named (no story id in code)', () => {
        const items = Object.fromEntries(Object.entries(m.papers).map(([boon, paper]) => [SAME_MONDAY.boons[boon].name, paper]));
        expect(rules.world['1'].slot_data).toEqual({
            mystery: { story: m.story, version: m.version, case: m.case, goal: m.goal, locations: { [goalName]: m.goal }, items },
        });
        for (const name of Object.keys(items)) expect(rules.items['1'][name]).toBeDefined();
    });
    it('the goal question is a location of the Case region, holding Victory, locked; Menu reaches it by a true rule', () => {
        expect(rules.regions['1'][MYSTERY_CASE_REGION].locations.map((l) => l.name)).toEqual([goalName]);
        expect(goalLoc.item.name).toBe(GOAL_ITEM);
        expect(goalLoc.locked).toBe(true);
        expect(rules.regions['1'].Menu.exits.find((e) => e.connected_region === MYSTERY_CASE_REGION).access_rule).toEqual({ rule: 'True_' });
        expect(rules.preset_sidecars['1'][MYSTERY_CASE_REGION].playable_payload.kind).toBe(CASE_PAYLOAD_KIND);
        expect(rules.action_nodes['1'].goal).toBe(MYSTERY_CASE_REGION);
    });
    it('⛓ the world\'s rule IS the export\'s ways, mapped to items through mystery.papers', () => {
        const itemOf = Object.fromEntries(Object.entries(m.papers).map(([boon, paper]) => [paper, SAME_MONDAY.boons[boon].name]));
        const q = EXPORT.questions.find((x) => x.id === m.goal);
        // The builder's shapes: Or/And carry `children`, and a one-member Or or And is the member itself.
        const ways = (rule) => (rule.rule === 'Or' ? rule.children : [rule])
            .map((w) => (w.rule === 'And' ? w.children : [w]).map((h) => h.args.item_name).sort());
        expect(ways(goalLoc.access_rule)).toEqual(q.ways.map((w) => w.papers.map((p) => itemOf[p]).sort()));
    });
    it('A6: the goal question is in the sphere log', () => {
        const picks = rules.sphere_log.flatMap((e) => e.player_data?.['1']?.sphere_locations ?? []);
        expect(picks).toContain(goalName);
    });
    it('the bot plays it to the goal — the page solving the question once its papers are held — on both paths', () => {
        expect(playToGoal(model, { placements: placementsFromRules(rules, model) }).reachedGoal).toBe(true);
        expect(playLiveToGoal(rules).reachedGoal).toBe(true);
    });
    it('⛔ no performance checks the question: it is no node, and the model has no goal node', () => {
        expect(model.goalIndex).toBe(-1);
        expect(model.questions[model.goalQuestion].location).toBe(goalName);
        expect(model.nodes.some((n) => n.name === goalName)).toBe(false);
    });
    it.each(committedActionPresets().map((r) => [r.graph, r]))('%s: slot_data only when the graph declares a link', (_, r) => {
        const graph = read(r.graph);
        const world = read(r.out).world['1'];
        if (graph.mystery) {
            expect(world.slot_data?.mystery).toEqual(mysterySlotDataOf(graph));
            expect(caseLogicForGraph(graph)).toEqual(caseLogicOf(read(join(GAME_SUBMODULE_PATH, graph.mystery.case, 'visits.json'))));
        } else expect(world.slot_data).toBeUndefined();
    });
});
