/**
 * apworldEditor/saveCheck.test — the check after a save: its words, its two independent questions, and its worker job.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    answerSaveCheck, EDITED_ROOM_WORDING, LIBRARY_ROOM_WORDING, LOST_GOAL_WARNING, looserRulesWarning, ruleCheckUnanswered, saveCheckJob, saveCheckWarnings,
    startSaveCheck,
} from './saveCheck.js';
import { attachJobContent, runRegenerateJob, SAVE_CHECK_JOB, workerJobAnswer } from './regionGenerationRun.js';

/** `goal.throws`: the goal question throws, as a broken planner would. */
const goal = vi.hoisted(() => ({ throws: false }));
vi.mock('../procgenPipeline/spherePlanner.js', async (original) => {
    const real = await original();
    return { ...real, goalReachedByRules: (...a) => { if (goal.throws) throw new Error('planner'); return real.goalReachedByRules(...a); } };
});

const has = (item_name) => ({ rule: 'Has', args: { item_name } });
const deepFreeze = (o) => {
    if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); }
    return o;
};

/** One room with the goal behind `rule`; the key lies in the room when `key`. */
const world = ({ rule = has('key'), key = true, substrate = 'asked', players = 1 } = {}) => deepFreeze({
    regions: Object.fromEntries(Array.from({ length: players }, (_, n) => [n + 1, {
        R: {
            name: 'R', exits: [],
            locations: [
                { name: 'a', item: { name: key ? 'key' : 'Nothing', player: n + 1 }, access_rule: { rule: 'True_' } },
                { name: 'b', item: { name: 'Victory', player: n + 1 }, access_rule: rule },
            ],
        },
    }])),
    start_regions: { 1: { default: ['R'] } },
    starting_items: { 1: [] },
    game_info: { 1: { completion_condition: { type: 'item_check', item: 'Victory' } } },
    preset_sidecars: { 1: { R: { substrate, playable_payload: {} } } },
});
const WON = world();
const LOST = world({ key: false });
const looser = [{ kind: 'exit', name: 'region_1_3' }, { kind: 'check', name: 'Chest' }];
const registryOf = (looserRules) => ({ get: (id) => ({ asked: { regionRoundTrip: { looserRules } }, silent: { regionRoundTrip: {} } })[id] });
const answer = (before, after, looserRules = () => ({ looser: [], undecided: null })) => answerSaveCheck(
    structuredClone(saveCheckJob({ before, after, player: '1', region: 'R' })), { registry: registryOf(looserRules) });

describe('the words', () => {
    it('the rule warning, word for word, every name in the order given', () => {
        expect(looserRulesWarning('region_1_2', looser, EDITED_ROOM_WORDING)).toBe('⚠ The edited room does not fit the rules of "region_1_2". '
            + 'They promise more than the room allows for: exit "region_1_3", check "Chest". Undo, edit the room again, or change the rules.');
    });

    it('both lines, the rules first; each alone; none', () => {
        const rule = looserRulesWarning('R', looser, EDITED_ROOM_WORDING);
        const of = (a) => saveCheckWarnings(a, 'R', EDITED_ROOM_WORDING);
        expect(LOST_GOAL_WARNING).toBe('⚠ By its rules, this world can\'t be won any more.');
        expect(of({ looser, lostGoal: true })).toEqual([rule, LOST_GOAL_WARNING]);
        expect(of({ looser, lostGoal: false })).toEqual([rule]);
        expect(of({ looser: [], lostGoal: true })).toEqual([LOST_GOAL_WARNING]);
        expect(of({ looser: [], lostGoal: false })).toEqual([]);
    });

    it('the rules that could not be checked, word for word', () => {
        expect(EDITED_ROOM_WORDING.notChecked('region_1_2')).toBe('The rules of "region_1_2" could not be checked against the edited room.');
    });

    it('another save brings its own first and last sentence', () => {
        const wording = { misfit: (r) => `A ${r}.`, advice: 'Z.' };
        expect(looserRulesWarning('R', looser.slice(1), wording)).toBe('A R. They promise more than the room allows for: check "Chest". Z.');
    });
});

describe('the words after a Generate with a library room (⚖ the maintainer 2026-12-20)', () => {
    it('word for word', () => {
        expect(looserRulesWarning('R', [{ kind: 'exit', name: 'east' }, { kind: 'check', name: 'Chest' }], LIBRARY_ROOM_WORDING))
            .toBe('⚠ This room does not fit the rules of "R". They promise more than the room allows for: exit "east", check "Chest". '
                + 'Undo, choose another room, or change the rules.');
        expect(LIBRARY_ROOM_WORDING.notChecked('R')).toBe('The rules of "R" could not be checked against this room.');
    });
});

describe('answerSaveCheck', () => {
    it('the goal: lost by the save, only then', () => {
        expect(answer(WON, LOST).lostGoal).toBe(true);
        expect(answer(WON, WON).lostGoal).toBe(false);
        expect(answer(LOST, WON).lostGoal).toBe(false);
        expect(answer(LOST, LOST).lostGoal, 'already lost before the save').toBe(false);
    });

    it('the goal: "cannot say" on either side is no warning', () => {
        const cannotSay = world({ rule: { rule: 'NoSuchRule' } });
        expect(answer(cannotSay, LOST).lostGoal).toBe(false);
        expect(answer(WON, cannotSay).lostGoal).toBe(false);
        expect(answer(world({ players: 2 }), world({ players: 2, key: false })).lostGoal, 'several players').toBe(false);
    });

    it('the rules of the document AFTER the save are asked, with the slot, the region and the registry', () => {
        const ask = vi.fn(() => ({ looser, undecided: null }));
        expect(answer(WON, LOST, ask)).toEqual({ ok: true, looser, undecided: null, assumed: null, goalUndecided: null, lostGoal: true });
        const { record, player, region, registry } = ask.mock.calls[0][0];
        expect([player, region]).toEqual(['1', 'R']);
        expect(record.regions).toEqual(LOST.regions);
        expect(registry.get('asked')).toBeDefined();
    });

    it('a rule that was too loose before the save too is still named', () => {
        expect(answer(WON, WON, () => ({ looser, undecided: null })).looser).toEqual(looser);
    });

    it('a substrate that declares no such question is not asked; the goal still is', () => {
        expect(answer(WON, world({ key: false, substrate: 'silent' }))).toEqual({ ok: true, looser: [], undecided: null, assumed: null, goalUndecided: null, lostGoal: true });
    });

    it('undecided or failed rules do not hide the lost goal', () => {
        expect(answer(WON, LOST, () => ({ looser: [], undecided: 'why' }))).toEqual({ ok: true, looser: [], undecided: 'why', assumed: null, goalUndecided: null, lostGoal: true });
        expect(answer(WON, LOST, () => { throw new Error('boom'); }))
            .toEqual({ ok: true, looser: [], undecided: 'the rule check threw: boom', assumed: null, goalUndecided: null, lostGoal: true });
    });
});

describe('the rules could not be checked (⚖ the maintainer 2026-12-20)', () => {
    const R = 'R';
    const NOT = EDITED_ROOM_WORDING.notChecked(R);
    const of = (a, opts) => saveCheckWarnings(a, R, EDITED_ROOM_WORDING, opts);
    const UNANSWERED = {
        'undecided': { ok: true, looser: [], undecided: 'an unreadable condition', lostGoal: false },
        'the rule check threw': answer(WON, WON, () => { throw new Error('boom'); }),
        'over its time': { ok: false, timedOut: true },
        'the worker failed': { ok: false, workerFailed: true, threw: 'worker' },
        'the job threw': { ok: false, threw: 'x' },
        'the worker lacks the substrate': { ok: false, unavailable: true, threw: 'no maze' },
    };

    it.each(Object.entries(UNANSWERED))('%s: the sentence, alone', (_, a) => {
        expect(ruleCheckUnanswered(a)).toBe(true);
        expect(of(a)).toEqual([NOT]);
    });

    it('beside the lost goal, the sentence first', () => {
        expect(of({ ...UNANSWERED.undecided, lostGoal: true })).toEqual([NOT, LOST_GOAL_WARNING]);
        expect(of(answer(WON, LOST, () => ({ looser: [], undecided: 'why' })))).toEqual([NOT, LOST_GOAL_WARNING]);
    });

    it('a warned room with an undecided part: only the warning', () => {
        expect(of({ ok: true, looser, undecided: 'why', lostGoal: false })).toEqual([looserRulesWarning(R, looser, EDITED_ROOM_WORDING)]);
    });

    it('a harmless edit and a stopped check: nothing', () => {
        expect(of(answer(WON, WON))).toEqual([]);
        expect(of({ ok: false, cancelled: true })).toEqual([]);
        expect(of(null)).toEqual([]);
    });

    it('a room whose substrate checks no rules: nothing, answered or not', () => {
        expect(of(answer(WON, world({ substrate: 'silent' })), { asksRules: false })).toEqual([]);
        for (const a of Object.values(UNANSWERED).filter((x) => !x.ok)) expect(of(a, { asksRules: false })).toEqual([]);
    });

    it('a goal check that throws alone: logged, no sentence, no goal line', () => {
        goal.throws = true;
        try {
            const a = answer(WON, LOST);
            expect(a).toEqual({ ok: true, looser: [], undecided: null, assumed: null, goalUndecided: 'the goal check threw: planner', lostGoal: false });
            expect(of(a)).toEqual([]);
        } finally { goal.throws = false; }
    });

    it('a save that brings its own wording without the sentence says nothing', () => {
        const wording = { misfit: (r) => `A ${r}.`, advice: 'Z.' };
        expect(saveCheckWarnings(UNANSWERED['over its time'], R, wording)).toEqual([]);
    });
});

describe('the worker job', () => {
    it('carries what the two questions read and no more, and no content set is loaded for it', async () => {
        const big = { ...LOST, huge: 'x', preset_sidecars: { ...LOST.preset_sidecars, 2: { Z: {} } } };
        const job = saveCheckJob({ before: WON, after: big, player: 1, region: 'R' });
        expect(job.job).toBe(SAVE_CHECK_JOB);
        expect(Object.keys(job.after)).not.toContain('huge');
        expect(Object.keys(job.after.preset_sidecars)).toEqual(['1']);
        expect(job.before.preset_sidecars).toBeUndefined();
        expect(await attachJobContent(job)).toBe(job);
    });

    it('is answered by `saveCheckAnswer`, though it names no substrate to build', async () => {
        const job = saveCheckJob({ before: WON, after: LOST, player: '1', region: 'R' });
        const posted = [];
        await runRegenerateJob(job, {
            post: (m) => posted.push(m), loadLibraries: async () => ({ registered: ['x'], failed: [] }), now: () => 0,
            regenerate: (args) => workerJobAnswer(args, { saveCheckAnswer: (a) => answerSaveCheck(a, { registry: registryOf(() => ({ looser, undecided: null })) }) }),
        });
        expect(posted.map((m) => m.type)).toEqual(['ready', 'result']);
        expect(posted[1]).toMatchObject({ ok: true, looser, lostGoal: true });
    });
});

describe('startSaveCheck', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });
    const start = () => {
        const w = { posted: [], terminated: 0, postMessage(m) { w.posted.push(m); }, terminate() { w.terminated += 1; } };
        return { w, run: startSaveCheck({ before: WON, after: LOST, player: '1', region: 'R' }, { createWorker: () => w, now: () => Date.now(), timeoutMs: 1000 }) };
    };

    it('each check has a worker of its own, which ends with the answer', async () => {
        const a = start();
        const b = start();
        a.w.onmessage({ data: { type: 'ready', registered: [], failed: [] } });
        a.w.onmessage({ data: { type: 'result', ok: true, looser, undecided: null, lostGoal: false } });
        expect(await a.run.promise).toMatchObject({ ok: true, looser });
        expect([a.w.terminated, b.w.terminated]).toEqual([1, 0]);
    });

    it('a stopped check shows nothing; one over its time says the rules could not be checked', async () => {
        const a = start();
        a.run.cancel();
        expect(saveCheckWarnings(await a.run.promise, 'R', EDITED_ROOM_WORDING)).toEqual([]);
        const b = start();
        b.w.onmessage({ data: { type: 'ready', registered: [], failed: [] } });
        vi.advanceTimersByTime(1000);
        const out = await b.run.promise;
        expect(out).toMatchObject({ ok: false, timedOut: true });
        expect(saveCheckWarnings(out, 'R', EDITED_ROOM_WORDING)).toEqual([EDITED_ROOM_WORDING.notChecked('R')]);
    });
});
