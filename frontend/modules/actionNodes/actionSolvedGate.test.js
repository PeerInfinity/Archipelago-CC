// actionNodes — a node gated on a mystery question being solved (AN-MYST-4: `requires.solved`, the ActionNodes mirror of
// the mystery page's `needs.solved`; the one format addition, ⚖ planner GO 2026-11-30). Pinned on Before the Poll, the
// first committed visits case with a `requires` chain and a `needs.solved` visit, and on small edits of it. That the
// committed preset IS this graph compiled is the derived roster's pin (actionGraphCompiler.test.js, `--check`).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ACTION_GRAPH_REFUSALS, mysterySolvedNameOf, solvedFlagIdOf, validateActionGraph } from './actionGraph.js';
import { compileActionGraph, placementsFromRules } from './actionGraphCompiler.js';
import { buildActionModel, loopStartState, whyNot } from './actionModel.js';
import { playToGoal } from './actionPlanner.js';
import { playLiveToGoal } from './actionLiveSim.js';
import { planLiveLoop } from './actionLoopBot.js';
import { runtimeModelOf } from './actionNodesRuntime.js';
import { questionsOf } from './mysteryCaseLogic.js';
import { caseLogicForGraph } from '../../../scripts/procgen/action-nodes-compile.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '../../..');
const GRAPH_PATH = 'frontend/modules/actionNodes/graphs/before-the-poll.json';
const read = (rel) => JSON.parse(readFileSync(join(REPO, rel), 'utf8'));
const GRAPH = read(GRAPH_PATH);
const LOGIC = caseLogicForGraph(GRAPH, REPO);
const codes = (graph) => validateActionGraph(graph).errors.map((e) => `${e.code} ${e.path}`);

// Every id below comes from the graph's data, never from code: the node gated on a solved question and that question.
const [GATED, GATED_NODE] = Object.entries(GRAPH.nodes).find(([, n]) => n.requires?.solved);
const [GATE_Q] = GATED_NODE.requires.solved;
const GATE_NAME = GRAPH.mystery.questions[GATE_Q].name;
const SOLVED = mysterySolvedNameOf(GATE_NAME);
const withNode = (patch) => ({ ...GRAPH, nodes: { ...GRAPH.nodes, [GATED]: { ...GATED_NODE, ...patch } } });

const { rules } = compileActionGraph(GRAPH, { seed: 1, caseLogic: LOGIC });
const model = buildActionModel(GRAPH, { questions: questionsOf(GRAPH, LOGIC) });
const locations = Object.values(rules.regions['1']).flatMap((r) => r.locations);
const byName = Object.fromEntries(locations.map((l) => [l.name, l]));
const ruleKinds = (rule, out = new Set()) => {
    if (!rule || typeof rule !== 'object') return out;
    if (rule.rule) out.add(rule.rule);
    for (const c of rule.children ?? []) ruleKinds(c, out);
    if (rule.args?.rule) ruleKinds(rule.args.rule, out);
    return out;
};

describe('`requires.solved` is validated', () => {
    it('Before the Poll is valid, and one of its nodes waits on a question', () => {
        expect(validateActionGraph(GRAPH).errors).toEqual([]);
        expect(GRAPH.mystery.questions[GATE_Q]).toBeDefined();
        expect(GATE_Q).not.toBe(GRAPH.mystery.goal);
    });
    it('an unknown question, the goal, a graph with no mystery block, or a bad list is refused by name', () => {
        const U = ACTION_GRAPH_REFUSALS.UNKNOWN_SOLVED_QUESTION;
        const path = `nodes.${GATED}.requires.solved`;
        expect(codes(withNode({ requires: { solved: ['q.nope'] } }))).toEqual([`${U} ${path}`]);
        expect(codes(withNode({ requires: { solved: [GRAPH.mystery.goal] } }))).toEqual([`${U} ${path}`]);
        expect(codes(withNode({ requires: { solved: [] } }))).toEqual([`${ACTION_GRAPH_REFUSALS.BAD_FIELD} ${path}`]);
        expect(codes(withNode({ requires: { solved: [GATE_Q, GATE_Q] } }))).toEqual([`${ACTION_GRAPH_REFUSALS.BAD_FIELD} ${path}`]);
        const { mystery: _, ...bare } = withNode({});
        expect(codes(bare)).toContain(`${U} ${path}`);
    });
    it('the `solved:` id prefix is reserved: no knowledge flag may take it', () => {
        const g = { ...GRAPH, knowledge: { [solvedFlagIdOf('x')]: { name: 'X' } } };
        expect(codes(g)).toContain(`${ACTION_GRAPH_REFUSALS.BAD_FIELD} knowledge.${solvedFlagIdOf('x')}`);
    });
});

describe('the compiled gate', () => {
    it('⛓ the gated node\'s check is a plain Has of the question\'s "Solved:" event — no new rule kind', () => {
        const loc = byName[GATED_NODE.name];
        expect(JSON.stringify(loc.access_rule)).toContain(SOLVED);
        const kinds = new Set(locations.flatMap((l) => [...ruleKinds(l.access_rule)]));
        expect([...kinds].filter((k) => !['And', 'Has', 'Or', 'True_'].includes(k))).toEqual([]);
        expect(rules.procgen_metadata['1'].action_logic.targets[GATED_NODE.name].rule).toContain(`Has(${SOLVED})`);
    });
    it('the question gets its "Solved:" event (locked, no AP id, auto-collected), under the question\'s own rule', () => {
        const ev = byName[SOLVED];
        expect(ev).toMatchObject({ locked: true, event: true });
        expect(ev.id ?? null).toBe(null);
        expect(ev.access_rule).toEqual(byName[GATE_NAME].access_rule);
        expect(rules.items['1'][SOLVED]).toMatchObject({ id: null, event: true, classification: 'progression' });
    });
    it('a question no node and no question requires gets no event (The Same Monday\'s and the goal\'s shape)', () => {
        expect(byName[mysterySolvedNameOf(GRAPH.mystery.questions[GRAPH.mystery.goal].name)]).toBeUndefined();
    });
    it('the payload names the question by id with its location name; the runtime model gates on it', () => {
        const payload = rules.preset_sidecars['1'][GATED].playable_payload;
        expect(payload.requires.solved).toEqual({ [GATE_Q]: { name: GATE_NAME } });
        const payloads = Object.fromEntries(Object.entries(rules.preset_sidecars['1']).map(([k, v]) => [k, v.playable_payload]));
        const rt = runtimeModelOf(rules.action_nodes['1'], payloads);
        const flag = rt.knowledge.find((f) => f.solves === GATE_Q);
        expect(flag).toMatchObject({ id: solvedFlagIdOf(GATE_Q), item: SOLVED, learners: [] });
        const i = rt.nodeIx.get(GATED);
        const k = rt.knowledge.indexOf(flag);
        const cleared = { counts: rt.nodes.map((_, j) => (j === rt.startIndex ? 1 : 0)), stats: rt.statIds.map(() => 0),
            resources: [], mana: 3, spent: 0, clock: 0 };
        expect(whyNot(rt, { ...cleared, known: rt.knowledge.map(() => 0) }, i)).toMatchObject({ code: 'solved' });
        expect(whyNot(rt, { ...cleared, known: rt.knowledge.map((_, j) => (j === k ? 1 : 0)) }, i)).toBe(null);
    });
    it('the pool is exact: every paper once, the filler making up the question checks', () => {
        const checks = model.checkIndices.length + model.questions.filter((q) => !q.goal).length;
        const counts = rules.itempool_counts['1'];
        const total = Object.entries(counts).filter(([n]) => Object.values(GRAPH.boons).some((b) => b.name === n))
            .reduce((n, [, c]) => n + c, 0);
        expect(total).toBe(checks);
        expect(Object.keys(rules.procgen_metadata['1'].action_logic.placements)).toHaveLength(checks);
    });
});

describe('⛓ "solved" is held from an EARLIER loop in the logic; the bot re-reads it at every plan', () => {
    it('the pure play: the gated node is performed by the loop after its question is solved, at the latest', () => {
        const pure = playToGoal(model, { placements: placementsFromRules(rules, model) });
        expect(pure.reachedGoal).toBe(true);
        const loopOf = (name) => pure.loops.find((l) => l.checks.includes(name))?.loop;
        expect(loopOf(GATED_NODE.name)).toBeGreaterThan(loopOf(GATE_NAME));
        expect(loopOf(GATED_NODE.name)).toBeLessThanOrEqual(loopOf(GATE_NAME) + 1);
        // The questions in `requires` order.
        const order = pure.loops.flatMap((l) => l.checks).filter((c) => Object.values(GRAPH.mystery.questions).some((q) => q.name === c));
        expect(order).toEqual(Object.values(GRAPH.mystery.questions).map((q) => q.name));
    });
    it('the live path reaches the goal, never performing the gated node before its question is solved', () => {
        const live = playLiveToGoal(rules);
        expect(live.reachedGoal).toBe(true);
        const seq = live.loops.flatMap((l) => l.checks);
        expect(seq.indexOf(GATED_NODE.name)).toBeGreaterThan(seq.indexOf(GATE_NAME));
    });
    it('a plan re-reads the solve from the checked locations: no cache across calls', () => {
        const payloads = Object.fromEntries(Object.entries(rules.preset_sidecars['1']).map(([k, v]) => [k, v.playable_payload]));
        const rt = runtimeModelOf(rules.action_nodes['1'], payloads);
        const allPapers = Object.fromEntries(Object.values(GRAPH.boons).map((b) => [b.name, b.count]));
        // Every other check is taken, so the gated node is the only one left.
        const others = rt.nodes.filter((n) => n.kind === 'check' && n.id !== GATED).map((n) => n.location);
        const plan = (checked) => planLiveLoop({ model: rt, inventory: allPapers, checkedLocations: checked, startRegion: 'Menu' });
        const before = plan(others);
        expect(before.plan ?? []).not.toContain(GATED);
        const after = plan([...others, GATE_NAME]);
        expect(after.plan).toContain(GATED);
        // And back: the same model, the solve not (yet) seen, waits again.
        expect(plan(others).plan ?? []).not.toContain(GATED);
    });
    it('a loop that starts with the flag held can perform the gated node; one without cannot', () => {
        const i = model.nodeIx.get(GATED);
        const k = model.knowledge.findIndex((f) => f.solves === GATE_Q);
        const without = loopStartState(model, {});
        expect(whyNot(model, without, i)?.code).toBe('solved');
        const withFlag = loopStartState(model, { [model.knowledge[k].id]: 1 });
        expect(whyNot(model, withFlag, i)).toBe(null);
    });
});
