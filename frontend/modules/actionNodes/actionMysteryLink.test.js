// actionNodes — the mystery link (AN-MYST-1, AN-MYST-2): a graph's `mystery` block, validated; the goal as the case's
// goal QUESTION (⚖ Robert 2026-11-26: Q1 "Page questions only", Q5 "Full: papers + requires"), with its rule from the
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
        const graph = { ...SAME_MONDAY, nodes: { ...SAME_MONDAY.nodes, q: { name: 'Q', kind: 'goal', time: 0, limit: 1, after: [['monday']] } } };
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

describe('⚖ the pool decision is pending (planner 2026-11-28): only the goal question is allowed', () => {
    const twoQuestions = withMystery({ questions: { ...SAME_MONDAY.mystery.questions, 'q.how': { name: 'How was it done?' } } });
    it('the validator refuses a declared question other than the goal, by name', () => {
        expect(codes(twoQuestions)).toEqual([`${ACTION_GRAPH_REFUSALS.MYSTERY_POOL_DECISION_PENDING} mystery.questions.q.how`]);
    });
    it('the case reader keeps `requires` in the export\'s shape, and refuses a way that requires another question', () => {
        const logic = caseLogicOf({
            goal: { question: 'q.who' },
            questions: [{ id: 'q.who', ways: [{ papers: ['inn'], requires: ['q.how'] }] }, { id: 'q.how', ways: [{ papers: ['office'] }] }],
        });
        expect(logic.questions.map((q) => q.id)).toEqual(['q.how', 'q.who']);
        expect(logic.questions[1].ways).toEqual([{ papers: ['inn'], requires: ['q.how'] }]);
        expect(codeOf(() => questionsOf(twoQuestions, logic))).toBe(MYSTERY_CASE_REFUSALS.POOL_DECISION_PENDING);
        // Even with only the goal declared, a `requires` is refused by name.
        const requiresOnly = { goal: 'q.who', questions: [{ id: 'q.who', ways: [{ papers: ['inn'], requires: ['q.who2'] }] }] };
        const declared = withMystery({ questions: { 'q.who': SAME_MONDAY.mystery.questions['q.who'] } });
        expect(codeOf(() => questionsOf(declared, requiresOnly))).toBe(MYSTERY_CASE_REFUSALS.UNKNOWN_REQUIRES);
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
