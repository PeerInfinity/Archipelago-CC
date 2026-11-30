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
            pageHasAsked: () => true, openPanel: () => {}, substrateId: 'mystery', sourceModule: 't',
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
