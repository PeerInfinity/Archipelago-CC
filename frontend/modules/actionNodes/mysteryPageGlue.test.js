// actionNodes — the mystery page glue (AN-MYST-2): the Playback Bot's loop plan asks the page for the questions whose
// papers are held, through the mystery module's one driver; bounded, keyed on the question it sent.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PAGE_GLUE_FAILURES, createMysteryPageGlue } from './mysteryPageGlue.js';
import { runtimeModelOf } from './actionNodesRuntime.js';
import { planLiveLoop } from './actionLoopBot.js';
import { createMysteryPlaybackController } from '../mysteryArchipelago/mysteryPlaybackController.js';
import { compileActionGraph } from './actionGraphCompiler.js';
import { caseLogicOf } from './mysteryCaseLogic.js';
import { planHasNothingToEarn, withPageGlue } from './actionNodesLibrary.js';
import { threeQuestionCase } from './fixtures/mysteryQuestionCases.js';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const rules = JSON.parse(readFileSync(join(REPO, 'frontend/presets/action_nodes_same_monday/AP_1/AP_1_rules.json'), 'utf8'));
const payloads = Object.fromEntries(Object.entries(rules.preset_sidecars['1']).map(([r, s]) => [r, s.playable_payload]));
const model = runtimeModelOf(rules.action_nodes['1'], payloads);
const goal = model.questions[model.goalQuestion];
const paperItems = goal.ways[0].boons.map((id) => model.boons.find((b) => b.id === id).name);
const allPapers = Object.fromEntries(paperItems.map((n) => [n, 1]));

function rig({ solveOk = true } = {}) {
    const asked = [];
    let t = 0;
    const glue = createMysteryPageGlue({
        getSolve: () => (req) => { asked.push(req); return solveOk; },
        stopSolving: () => asked.push('stop'),
        now: () => t,
        capMs: 1000,
    });
    return { glue, asked, tick: (ms) => { t += ms; } };
}

describe('the runtime model reads its questions from the Case payload', () => {
    it('the goal question, its story and region, and its ways as boon ids', () => {
        expect(model.goalIndex).toBe(-1);
        expect(goal).toMatchObject({ id: rules.world['1'].slot_data.mystery.goal, story: rules.world['1'].slot_data.mystery.story, regionId: 'Case' });
        expect(model.nodes.map((n) => n.id)).not.toContain('Case');
    });
});

describe('the glue asks the page only for a question whose papers are held', () => {
    it('⛔ the negative: with a paper missing, nothing is asked and the question stays unchecked', () => {
        const { glue, asked } = rig();
        const { [paperItems[0]]: _, ...short } = allPapers;
        expect(glue.afterPlan(model, { inventory: short, checkedLocations: [] })).toEqual({ failed: [], asking: [] });
        expect(asked).toEqual([]);
    });
    it('with the papers held, it asks once (story, question, location, region), and not again while asking', () => {
        const { glue, asked } = rig();
        glue.afterPlan(model, { inventory: allPapers });
        glue.afterPlan(model, { inventory: allPapers });
        expect(asked).toHaveLength(1);
        expect(asked[0]).toMatchObject({ story: goal.story, question: goal.id, location: goal.location, regionId: 'Case' });
    });
    it('once the location is checked, it is done and asks nothing', () => {
        const { glue, asked } = rig();
        glue.afterPlan(model, { inventory: allPapers });
        asked[0].onEnd({ state: 'done' });
        expect(glue.afterPlan(model, { inventory: allPapers, checkedLocations: [goal.location] })).toEqual({ failed: [], asking: [] });
        expect(asked).toHaveLength(1);
    });
});

describe('MYSTERY-BOT-WAITS: pending — the answers the page still owes', () => {
    it('asked: owed; done with its check not in: still owed; checked: not owed', () => {
        const { glue, asked } = rig();
        expect(glue.pending()).toEqual([]);
        glue.afterPlan(model, { inventory: allPapers });
        expect(glue.pending([])).toEqual([goal.id]);
        asked[0].onEnd({ state: 'done' });
        expect(glue.pending([])).toEqual([goal.id]);
        expect(glue.pending([goal.location])).toEqual([]);
    });
    it('a failed, stopped or replaced request owes nothing', () => {
        for (const state of ['failed', 'stopped', 'replaced']) {
            const { glue, asked } = rig();
            glue.afterPlan(model, { inventory: allPapers });
            asked[0].onEnd({ state, reason: 'x' });
            expect(glue.pending([])).toEqual([]);
        }
    });
});

describe('bounded, with named failures, keyed on the question sent', () => {
    it('a failed request is a named failure, and is not asked again', () => {
        const { glue, asked } = rig();
        glue.afterPlan(model, { inventory: allPapers });
        asked[0].onEnd({ state: 'failed', reason: 'the mystery page\'s careful reader failed: x' });
        expect(glue.afterPlan(model, { inventory: allPapers }).failed).toEqual([
            { question: goal.id, location: goal.location, reason: 'the mystery page\'s careful reader failed: x' },
        ]);
        expect(asked).toHaveLength(1);
    });
    it('a request that never ends fails by name after the cap; a done whose check never comes, too', () => {
        const a = rig();
        a.glue.afterPlan(model, { inventory: allPapers });
        a.tick(1001);
        expect(a.glue.afterPlan(model, { inventory: allPapers }).failed[0].reason).toBe(PAGE_GLUE_FAILURES.NEVER_ENDED);
        const b = rig();
        b.glue.afterPlan(model, { inventory: allPapers });
        b.asked[0].onEnd({ state: 'done' });
        b.tick(1001);
        expect(b.glue.afterPlan(model, { inventory: allPapers }).failed[0].reason).toBe(PAGE_GLUE_FAILURES.NO_CHECK);
    });
    it('a REPLACED (or stopped) request is neither a failure nor a solve: it is asked again', () => {
        const { glue, asked } = rig();
        glue.afterPlan(model, { inventory: allPapers });
        asked[0].onEnd({ state: 'replaced' });
        expect(glue.status()).toEqual({ failed: [], asking: [] });
        glue.afterPlan(model, { inventory: allPapers });
        expect(asked).toHaveLength(2);
        // The first request's late word no longer counts.
        asked[0].onEnd({ state: 'failed', reason: 'late' });
        expect(glue.status()).toEqual({ failed: [], asking: [goal.id] });
    });
    it('a refused request, or no mystery module, is a named failure', () => {
        const refused = rig({ solveOk: false });
        expect(refused.glue.afterPlan(model, { inventory: allPapers }).failed[0].reason).toBe(PAGE_GLUE_FAILURES.REFUSED);
        const none = createMysteryPageGlue({ getSolve: () => null, now: () => 0 });
        expect(none.afterPlan(model, { inventory: allPapers }).failed[0].reason).toBe(PAGE_GLUE_FAILURES.NO_MODULE);
    });
    it('stop ends the request in flight (the page is told) and forgets the run', () => {
        const { glue, asked } = rig();
        glue.afterPlan(model, { inventory: allPapers });
        glue.stop();
        expect(asked.at(-1)).toBe('stop');
        expect(glue.status()).toEqual({ failed: [], asking: [] });
    });
});

describe('with the real controller: one walk slot, the page asked by name', () => {
    it('solveQuestion asks the page with the story and question, and the outcome reaches the glue', () => {
        const published = [];
        const subs = new Map();
        const eventBus = {
            publish: (e, d) => published.push({ e, d }),
            subscribe: (e, h) => subs.set(e, [...(subs.get(e) ?? []), h]),
        };
        const controller = createMysteryPlaybackController({
            dispatcher: { publish: () => {} }, eventBus, getCaseRegions: () => [], getActiveRegionId: () => null,
            pageHasStarted: () => true, openPanel: () => {}, substrateId: 'mystery', sourceModule: 't',
            clock: { setTimeout: () => 1, clearTimeout: () => {} },
        });
        const glue = createMysteryPageGlue({ getSolve: () => (r) => controller.solveQuestion(r), now: () => 0 });
        glue.afterPlan(model, { inventory: allPapers });
        expect(published).toEqual([{ e: 'mystery:autoSolve', d: { story: goal.story, question: goal.id } }]);
        expect(controller.inFlight()).toBe(true);
        for (const h of subs.get('mystery:autoSolveStatus')) h({ story: goal.story, question: goal.id, state: 'running' });
        for (const h of subs.get('mystery:autoSolveStatus')) h({ story: goal.story, question: goal.id, state: 'failed', failed: 'why' });
        expect(glue.status().failed[0].reason).toMatch(/failed: why$/);
        expect(controller.inFlight()).toBe(false);
    });
});

describe('the live plan waits for the page once every check is taken — a wait, not a dead end', () => {
    it('kind unreachable (planKind page), no path, the reason naming the page', () => {
        const checks = model.nodes.filter((n) => n.location).map((n) => n.location);
        const plan = planLiveLoop({ model, inventory: allPapers, checkedLocations: checks, startRegion: 'Menu' });
        expect(plan).toMatchObject({ kind: 'unreachable', planKind: 'page', path: [] });
        expect(plan.reason).toMatch(/mystery page/);
        const done = planLiveLoop({ model, inventory: allPapers, checkedLocations: [...checks, goal.location], startRegion: 'Menu' });
        expect(done.kind).toBe('done');
    });
});

// AN-MYST-3: a case with questions other than the goal (the synthetic three-question fixture, compiled in place).
describe('several questions: one request at a time, in `requires` order; a check the page sent unasked stands', () => {
    const sameMonday = JSON.parse(readFileSync(join(REPO, 'frontend/modules/actionNodes/graphs/same-monday.json'), 'utf8'));
    const modelOf = (visits) => {
        const { graph } = threeQuestionCase(sameMonday);
        const compiled = compileActionGraph(graph, { seed: 1, caseLogic: caseLogicOf(visits) }).rules;
        const pl = Object.fromEntries(Object.entries(compiled.preset_sidecars['1']).map(([r, s]) => [r, s.playable_payload]));
        return runtimeModelOf(compiled.action_nodes['1'], pl);
    };
    const { visits } = threeQuestionCase(sameMonday);
    const m3 = modelOf(visits);
    const q = Object.fromEntries(m3.questions.map((x) => [x.id, x]));
    const itemOf = (id) => m3.boons.find((b) => b.id === q[id].ways[0].boons[0]).name;
    const every = Object.fromEntries(['q.a', 'q.b', 'q.g'].map((id) => [itemOf(id), 1]));

    it('the runtime model reads each question\'s `requires` from the Case payload', () => {
        expect(m3.questions.map((x) => [x.id, x.goal, x.ways[0].requires])).toEqual([['q.a', false, []], ['q.b', false, ['q.a']], ['q.g', true, ['q.b']]]);
    });
    it('⛔ the negative: a question whose required question is not checked is never asked, papers or not', () => {
        const { glue, asked } = rig();
        glue.afterPlan(m3, { inventory: every });
        expect(asked.map((r) => r.question)).toEqual(['q.a']);
        asked[0].onEnd({ state: 'done' });
        // q.a's page said done, but its check has not arrived: q.b still waits.
        glue.afterPlan(m3, { inventory: every });
        expect(asked.map((r) => r.question)).toEqual(['q.a']);
        glue.afterPlan(m3, { inventory: every, checkedLocations: [q['q.a'].location] });
        expect(asked.map((r) => r.question)).toEqual(['q.a', 'q.b']);
    });
    it('two questions ready at once: the second is asked only after the first request ends', () => {
        const independent = { ...visits, questions: visits.questions.map((x) => (x.id === 'q.b' ? { ...x, ways: [{ ...x.ways[0], requires: [] }] } : x)) };
        const m = modelOf(independent);
        const { glue, asked } = rig();
        glue.afterPlan(m, { inventory: every });
        glue.afterPlan(m, { inventory: every });
        expect(asked.map((r) => r.question)).toEqual(['q.a']);
        asked[0].onEnd({ state: 'stopped' });
        glue.afterPlan(m, { inventory: every });
        expect(asked.map((r) => r.question)).toEqual(['q.a', 'q.a']);
        asked[1].onEnd({ state: 'done' });
        glue.afterPlan(m, { inventory: every });
        expect(asked.map((r) => r.question)).toEqual(['q.a', 'q.a', 'q.b']);
    });
    it('a question the page solved without being asked (a prerequisite on its way) is checked, and never asked', () => {
        const { glue, asked } = rig();
        glue.afterPlan(m3, { inventory: every, checkedLocations: [q['q.a'].location] });
        expect(asked.map((r) => r.question)).toEqual(['q.b']);
        asked[0].onEnd({ state: 'done' });
        glue.afterPlan(m3, { inventory: every, checkedLocations: [q['q.a'].location, q['q.b'].location] });
        expect(asked.map((r) => r.question)).toEqual(['q.b', 'q.g']);
        expect(asked.some((r) => r.question === 'q.a')).toBe(false);
    });
});

describe('the stop ends the page\'s reader after Victory too (AN-MYST-2\'s defect 3)', () => {
    it('no question asking, but the mystery module says a request is in flight: the page is told to stop', () => {
        const calls = [];
        const glue = createMysteryPageGlue({ getSolve: () => () => true, stopSolving: () => calls.push('stop'), isSolving: () => true, now: () => 0 });
        glue.stop();
        expect(calls).toEqual(['stop']);
        const idle = [];
        createMysteryPageGlue({ getSolve: () => () => true, stopSolving: () => idle.push('stop'), isSolving: () => false, now: () => 0 }).stop();
        expect(idle).toEqual([]);
    });
});

describe('⛓ withPageGlue: a failed page solve ENDS the run (kind failed) only when waiting is all that is left', () => {
    const failingGlue = { afterPlan: () => ({ failed: [{ question: goal.id, location: goal.location, reason: 'why' }], asking: [] }) };
    it('a waiting plan + a failure → kind failed, by name; a plan with work keeps its kind; no failure keeps the wait', () => {
        const waiting = { kind: 'unreachable', planKind: 'page', reason: 'waiting for the mystery page to solve the goal question', path: [], lines: [] };
        const failed = withPageGlue(waiting, model, {}, failingGlue);
        expect(failed).toMatchObject({ kind: 'failed', waitedAs: 'page', reason: `the mystery page failed on "${goal.location}": why` });
        expect(failed.pageFailure).toEqual({ question: goal.id, location: goal.location, reason: 'why' });
        const working = { kind: 'checks', path: [{}], lines: [] };
        expect(withPageGlue(working, model, {}, failingGlue).kind).toBe('checks');
        const calm = { afterPlan: () => ({ failed: [], asking: [] }) };
        expect(withPageGlue(waiting, model, {}, calm).kind).toBe('unreachable');
    });
});

// ⛓ AN-MYST-5 (planner ruling 2026-12-01: "hold only a plan that has no check to earn"). While a page request is in
// flight, a plan that earns nothing (spend-for-XP, idle roll) is held as a NON-final wait; a plan that earns plays.
describe('⛓ withPageGlue holds a plan with nothing to earn while a page request is in flight (AN-MYST-5)', () => {
    const ctx = { inventory: allPapers, checkedLocations: [] };
    const xpRoll = { kind: 'xp', earns: [], plan: ['n'], path: [{}], lines: ['spend for XP'] };
    const idleRoll = { kind: 'wait', earns: [], plan: ['n'], path: [{}], lines: [] };
    const checksPlan = { kind: 'checks', earns: ['A check'], plan: ['n'], path: [{}], lines: [] };
    const learnPlan = { kind: 'learn', earns: [], learns: ['a fact'], plan: ['n'], path: [{}], lines: [] };

    it('reads "nothing to earn" from the plan\'s own data; waits and endings are never it', () => {
        expect(planHasNothingToEarn(xpRoll)).toBe(true);
        expect(planHasNothingToEarn(idleRoll)).toBe(true);
        expect(planHasNothingToEarn(checksPlan)).toBe(false);
        expect(planHasNothingToEarn(learnPlan)).toBe(false);
        for (const kind of ['done', 'failed', 'unreachable']) expect(planHasNothingToEarn({ kind, earns: [] })).toBe(false);
    });

    it('in flight: an XP / idle roll is held as unreachable page-asking (non-final, no path); a plan that earns plays', () => {
        const { glue, asked } = rig();
        const held = withPageGlue(xpRoll, model, ctx, glue);
        expect(asked.filter((a) => a !== 'stop').map((a) => a.question)).toEqual([goal.id]);
        expect(held).toMatchObject({ kind: 'unreachable', heldFor: 'xp', key: 'page-asking', path: [], pageAsking: [goal.id] });
        expect(held.reason).toContain(goal.location);
        expect(withPageGlue(idleRoll, model, ctx, glue)).toMatchObject({ kind: 'unreachable', heldFor: 'wait' });
        const plays = withPageGlue(checksPlan, model, ctx, glue);
        expect(plays).toMatchObject({ kind: 'checks', pageAsking: [goal.id] });
        expect(plays.path).toEqual([{}]);
        expect(withPageGlue(learnPlan, model, ctx, glue).kind).toBe('learn');
        // Only one request: the held plans asked nothing more.
        expect(asked.filter((a) => a !== 'stop')).toHaveLength(1);
    });

    it('no request in flight: the roll plays untouched', () => {
        const calm = { afterPlan: () => ({ failed: [], asking: [] }) };
        expect(withPageGlue(xpRoll, model, ctx, calm)).toBe(xpRoll);
    });

    it('no deadlock: the request\'s named failure lifts the hold, and a held plan never becomes `failed`', () => {
        const { glue, asked } = rig();
        expect(withPageGlue(xpRoll, model, ctx, glue).kind).toBe('unreachable');
        asked[0].onEnd({ state: 'failed', reason: 'the reader failed' });
        const after = withPageGlue(xpRoll, model, ctx, glue);
        expect(after.kind).toBe('xp');
        expect(after.pageAsking).toBeUndefined();
    });

    it('no deadlock: a page that never answers is failed by the glue\'s cap, and the hold lifts', () => {
        const { glue, tick } = rig();
        expect(withPageGlue(xpRoll, model, ctx, glue).kind).toBe('unreachable');
        tick(500);
        expect(withPageGlue(xpRoll, model, ctx, glue).kind).toBe('unreachable');
        tick(600);
        expect(withPageGlue(xpRoll, model, ctx, glue).kind).toBe('xp');
        expect(glue.status().failed[0]).toMatchObject({ question: goal.id, reason: PAGE_GLUE_FAILURES.NEVER_ENDED });
    });

    it('the answer lifts the hold: done, then the check arrives', () => {
        const { glue, asked } = rig();
        withPageGlue(xpRoll, model, ctx, glue);
        asked[0].onEnd({ state: 'done' });
        // Answered, check not yet seen: still in flight.
        expect(withPageGlue(xpRoll, model, ctx, glue).kind).toBe('unreachable');
        expect(withPageGlue(xpRoll, model, { ...ctx, checkedLocations: [goal.location] }, glue).kind).toBe('xp');
    });
});
