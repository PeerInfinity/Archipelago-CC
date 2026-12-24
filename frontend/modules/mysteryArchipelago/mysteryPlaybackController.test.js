import { describe, expect, it } from 'vitest';
import {
    MYSTERY_AUTO_SOLVE_EVENT as ASK, MYSTERY_AUTO_SOLVE_STATUS_EVENT as STATUS, MYSTERY_WALK_FAILURES as FAILURES,
    MYSTERY_WALK_REFUSALS as REFUSALS, MYSTERY_WALK_TIMINGS as TIMINGS, createMysteryPlaybackController, describeWaiting,
} from './mysteryPlaybackController.js';
import { PLAYBACK_WALK_FAILED_EVENT as FAILED } from '../procgenCore/playbackEvents.js';

const OFFICE = 'The case';
const office = () => ({
    regionId: OFFICE,
    payload: {
        story: 's',
        ap_locations: { 'q.a': 'Question 01', 'q.b': 'Question 02' },
        papers: {},
        exits: new Map([['Down to the street', { exitName: 'Down to the street', targetRegion: 'The street' }]]),
    },
});
const Q2 = { kind: 'location', name: 'Question 02' };

/** A controller over a fake bus, dispatcher and clock; `env.tick(ms)` runs the timers due. */
function setup({ here = OFFICE, regions = [office()], pageAsked = true, asksPlayer = false } = {}) {
    const env = { sent: [], moved: [], opened: 0, changes: 0, pageAsked, handlers: new Map(), timers: [], now: 0 };
    const eventBus = {
        publish: (event, payload) => env.sent.push({ event, payload }),
        subscribe: (event, handler) => env.handlers.set(event, handler),
    };
    const clock = {
        setTimeout: (fn, ms) => { const id = {}; env.timers.push({ id, fn, at: env.now + ms }); return id; },
        clearTimeout: (id) => { env.timers = env.timers.filter((t) => t.id !== id); },
    };
    env.controller = createMysteryPlaybackController({
        dispatcher: { publish: (event, payload, options) => env.moved.push({ event, payload, options }) },
        eventBus, clock,
        getCaseRegions: () => regions,
        getActiveRegionId: () => here,
        pageHasStarted: () => env.pageAsked,
        pageAsksPlayer: () => asksPlayer,
        openPanel: () => { env.opened += 1; },
        onWalkingChanged: () => { env.changes += 1; },
        substrateId: 'mystery', sourceModule: 'mysteryArchipelago',
    });
    env.fire = (event, payload) => env.handlers.get(event)(payload);
    env.tick = (ms) => {
        env.now += ms;
        for (const t of env.timers.filter((x) => x.at <= env.now)) { env.timers = env.timers.filter((x) => x !== t); t.fn(); }
    };
    env.asks = () => env.sent.filter((s) => s.event === ASK).map((s) => s.payload);
    env.failures = () => env.sent.filter((s) => s.event === FAILED).map((s) => s.payload);
    return env;
}

describe('the mystery playback controller: a question', () => {
    it('asks the page for that one question, and is walking the region until the page says done', () => {
        const env = setup();
        expect(env.controller.walkTo(Q2)).toBe(true);
        expect(env.controller.walking()).toBe(OFFICE);
        expect(env.asks()).toEqual([{ story: 's', question: 'q.b' }]);
        expect(env.moved).toEqual([]); // the check is the page's own solved question, never a host check
        env.fire(STATUS, { story: 's', question: 'q.b', state: 'running' });
        env.fire(STATUS, { story: 's', question: 'q.b', state: 'done' });
        expect(env.controller.walking()).toBeNull();
        expect(env.changes).toBe(2); // told when the walk began and when it ended
        expect(env.failures()).toEqual([]);
    });

    it('the bot names the pace before its target: Instant asks for one burst, Play leaves the pace to the page', () => {
        const env = setup();
        env.controller.setInstant(true);
        env.controller.walkTo(Q2);
        // The bot's clock commands between targets say nothing of the pace.
        env.controller.instant();
        env.controller.step();
        env.controller.play();
        env.fire(STATUS, { question: 'q.b', state: 'done' });
        env.controller.walkTo(Q2);
        env.fire(STATUS, { question: 'q.b', state: 'done' });
        env.controller.setInstant(false);
        env.controller.walkTo(Q2);
        env.fire(STATUS, { question: 'q.b', state: 'done' });
        env.controller.setInstant(true);
        env.controller.reset();
        env.controller.walkTo(Q2);
        expect(env.asks().map((a) => a.instant ?? false)).toEqual([true, true, false, false]);
    });

    it('a loops Bot block\'s perform is always one burst', () => {
        const env = setup();
        expect(env.controller.perform(Q2)).toBe(true);
        expect(env.asks()).toEqual([{ story: 's', question: 'q.b', instant: true }]);
        expect(env.controller.perform({ kind: 'explore', region: OFFICE })).toBe(false);
    });

    it('with no page there, it opens the panel and asks once the page has started', () => {
        const env = setup({ pageAsked: false });
        expect(env.controller.walkTo(Q2)).toBe(true);
        expect([env.opened, env.asks().length, env.controller.walking()]).toEqual([1, 0, OFFICE]);
        env.controller.pageStarted();
        env.controller.pageStarted();
        expect(env.asks()).toEqual([{ story: 's', question: 'q.b' }]);
    });

    it('while the page asks the player, nothing is asked of it; it goes on when the page has started', () => {
        const env = setup({ pageAsked: false, asksPlayer: true });
        env.controller.walkTo(Q2);
        env.tick(TIMINGS.pageMs - 1);
        expect([env.asks().length, env.failures().length]).toEqual([0, 0]);
        env.controller.pageStarted();
        expect(env.asks()).toEqual([{ story: 's', question: 'q.b' }]);
    });

    it('an answer that never comes ends the walk with a reason of its own', () => {
        const env = setup({ pageAsked: false, asksPlayer: true });
        env.controller.walkTo(Q2);
        env.tick(TIMINGS.pageMs);
        expect(env.failures().map((f) => f.reason)).toEqual([FAILURES.PAGE_ASKS]);
        expect(new Set(Object.values(FAILURES)).size).toBe(Object.keys(FAILURES).length);
    });

    it('a page that never opens ends the walk by name', () => {
        const env = setup({ pageAsked: false });
        env.controller.walkTo(Q2);
        env.tick(TIMINGS.pageMs);
        expect(env.failures()).toEqual([{ substrate: 'mystery', target: Q2, reason: FAILURES.NO_PAGE }]);
        expect(env.controller.walking()).toBeNull();
    });

    it('a page that says nothing is opened and asked once more; a second silence ends the walk by name', () => {
        const env = setup();
        env.controller.walkTo(Q2);
        env.tick(TIMINGS.answerMs);
        expect([env.opened, env.failures().length]).toEqual([1, 0]);
        env.controller.pageStarted();
        expect(env.asks()).toHaveLength(2);
        env.tick(TIMINGS.answerMs);
        expect(env.failures().map((f) => f.reason)).toEqual([FAILURES.NO_ANSWER]);
    });

    it('the page\'s own word ends the walk by name: failed, stopped (locked), and a waiting that does not clear', () => {
        const failed = setup();
        failed.controller.walkTo(Q2);
        failed.fire(STATUS, { question: 'q.b', state: 'failed', failed: 'no way on' });
        expect(failed.failures()[0].reason).toBe(`${FAILURES.PAGE_FAILED}: no way on`);
        // AN-MYST-3: the page's own shape, `failed: {move, why}` (docs/case-format.md): the why is kept, by name.
        const shaped = setup();
        shaped.controller.walkTo(Q2);
        shaped.fire(STATUS, { question: 'q.b', state: 'failed', failed: { move: null, why: 'no question q.b in this case' } });
        expect(shaped.failures()[0].reason).toBe(`${FAILURES.PAGE_FAILED}: no question q.b in this case`);
        const stopped = setup();
        stopped.controller.walkTo(Q2);
        stopped.fire(STATUS, { question: 'q.b', state: 'stopped', locked: true });
        expect(stopped.failures()[0].reason).toBe(`${FAILURES.PAGE_STOPPED}: the page is locked`);
        const waiting = setup();
        waiting.controller.walkTo(Q2);
        waiting.fire(STATUS, { question: 'q.b', state: 'waiting', waiting: ['note'] });
        waiting.tick(TIMINGS.waitingMs - 1);
        expect(waiting.failures()).toEqual([]);
        waiting.tick(1);
        expect(waiting.failures()[0].reason).toBe(`${FAILURES.PAGE_WAITING}: note`);
    });

    it('a waiting is named in words, as the page sends it (question, then what each way lacks)', () => {
        expect(describeWaiting([{ question: 'q.bell', ways: [{ papers: ['sextons_wife_told'], requires: [] }] }])).toBe('q.bell (papers sextons_wife_told)');
        expect(describeWaiting([{ question: 'q.x', ways: [{ papers: ['a', 'b'], requires: ['q.y'] }, { papers: ['c'] }] }, 'q.z']))
            .toBe('q.x (papers a, b; questions q.y | papers c), q.z');
        expect(describeWaiting([])).toBeUndefined();
        expect(describeWaiting(undefined)).toBeUndefined();
    });

    it('a waiting that clears goes on: running, then done', () => {
        const env = setup();
        env.controller.walkTo(Q2);
        env.fire(STATUS, { question: 'q.b', state: 'waiting' });
        env.fire(STATUS, { question: 'q.b', state: 'running' });
        env.tick(TIMINGS.waitingMs * 2);
        env.fire(STATUS, { question: 'q.b', state: 'done' });
        expect([env.failures().length, env.controller.walking()]).toEqual([0, null]);
    });

    it('a status for another question, or with no walk in flight, is not its business', () => {
        const env = setup();
        env.fire(STATUS, { question: 'q.b', state: 'failed' });
        env.controller.walkTo(Q2);
        env.fire(STATUS, { question: 'q.a', state: 'done' });
        expect([env.failures().length, env.controller.walking()]).toEqual([0, OFFICE]);
    });

    it('the next question, named while the last request is closing, waits its turn and is asked at done', () => {
        const env = setup();
        const Q1 = { kind: 'location', name: 'Question 01' };
        env.controller.setInstant(true);
        env.controller.walkTo(Q2);
        expect(env.controller.walkTo(Q2)).toBe(true); // the same target again: already being solved
        expect(env.controller.walkTo(Q1)).toBe(true); // the page sent the check; its `done` is still to come
        expect(env.asks()).toEqual([{ story: 's', question: 'q.b', instant: true }]);
        env.fire(STATUS, { question: 'q.b', state: 'done' });
        expect(env.asks()[1]).toEqual({ story: 's', question: 'q.a', instant: true });
        expect(env.controller.walking()).toBe(OFFICE);
        env.fire(STATUS, { question: 'q.a', state: 'done' });
        expect(env.controller.walking()).toBeNull();
    });

    it('a failed walk takes the one waiting behind it with it; stop tells the page and clears both', () => {
        const env = setup();
        env.controller.walkTo(Q2);
        env.controller.walkTo({ kind: 'location', name: 'Question 01' });
        env.fire(STATUS, { question: 'q.b', state: 'failed' });
        expect([env.asks().length, env.failures().length, env.controller.walking()]).toEqual([1, 1, null]);
        env.controller.walkTo(Q2);
        env.controller.walkTo({ kind: 'location', name: 'Question 01' });
        env.controller.stop();
        expect(env.asks()[2]).toEqual({ story: 's', question: 'q.b', stop: true });
        expect([env.asks().length, env.controller.walking(), env.failures().length]).toEqual([3, null, 1]);
    });
});

// MYSTERY-BOT-PAGE-2: one request on the page at a time, through a stop too.
describe('the mystery playback controller: while the page is still ending a request', () => {
    const Q1 = { kind: 'location', name: 'Question 01' };
    it('a walk begun after a stop waits for the page\'s last word, and is then asked', () => {
        const env = setup();
        env.controller.walkTo(Q2);
        env.fire(STATUS, { question: 'q.b', state: 'running' });
        env.controller.stop();
        env.controller.walkTo(Q2);
        expect(env.asks()).toEqual([{ story: 's', question: 'q.b' }, { story: 's', question: 'q.b', stop: true }]);
        env.fire(STATUS, { question: 'q.b', state: 'stopped' });
        expect(env.asks().slice(2)).toEqual([{ story: 's', question: 'q.b' }]);
        env.fire(STATUS, { question: 'q.b', state: 'done' });
        expect([env.controller.walking(), env.failures()]).toEqual([null, []]);
    });

    it('the old request solved its question while it ended: the same question is not asked again', () => {
        const env = setup();
        env.controller.walkTo(Q2);
        env.controller.stop();
        env.controller.walkTo(Q2);
        env.fire(STATUS, { question: 'q.b', state: 'done' });
        expect(env.asks().filter((a) => !a.stop)).toHaveLength(1);
        expect([env.controller.walking(), env.failures()]).toEqual([null, []]);
    });

    it('a later target takes the waiting one\'s place: the one nobody wants any more is never asked', () => {
        const env = setup();
        env.controller.walkTo(Q2);
        env.controller.stop();
        env.controller.walkTo(Q2);
        env.controller.walkTo(Q1);
        env.fire(STATUS, { question: 'q.b', state: 'stopped' });
        expect(env.asks().filter((a) => !a.stop).map((a) => a.question)).toEqual(['q.b', 'q.a']);
    });

    it('it waits for a time only: then the walk ends by name', () => {
        const env = setup();
        env.controller.walkTo(Q2);
        env.controller.stop();
        env.controller.walkTo(Q2);
        env.tick(TIMINGS.closingMs - 1);
        expect(env.failures()).toEqual([]);
        env.tick(1);
        expect(env.failures()).toEqual([{ substrate: 'mystery', target: Q2, reason: FAILURES.NO_ANSWER }]);
    });

    it('a page that is gone says no last word: the next one is opened and asked', () => {
        const env = setup();
        env.controller.walkTo(Q2);
        env.controller.stop();
        env.pageAsked = false;
        env.controller.pageGone();
        env.controller.walkTo(Q2);
        expect(env.opened).toBe(1);
        env.controller.pageStarted();
        expect(env.asks().filter((a) => !a.stop)).toHaveLength(2);
    });

    it('answering() is the bot\'s request only: from the ask to the page\'s last word', () => {
        const env = setup();
        expect(env.controller.answering()).toBe(false);
        env.controller.walkTo(Q2);
        expect(env.controller.answering()).toBe(true);
        env.controller.stop();
        expect(env.controller.answering()).toBe(true);      // told to stop, still ending
        env.fire(STATUS, { question: 'q.b', state: 'stopped' });
        expect(env.controller.answering()).toBe(false);
    });

    it('a failure is of the question the bot is on, not of the solved one whose request was still closing', () => {
        const env = setup();
        env.controller.walkTo(Q2);
        env.controller.walkTo(Q1);  // Question 02's check landed; its `done` is still to come
        env.fire(STATUS, { question: 'q.b', state: 'stopped' });
        expect(env.failures()).toEqual([{ substrate: 'mystery', target: Q1, reason: FAILURES.PAGE_STOPPED }]);
    });
});

describe('the mystery playback controller: finishCase', () => {
    const whole = (ends, extra = {}) => ({ story: 's', onEnd: ({ question, ...o }) => ends.push(o), ...extra });
    it('asks for the whole case (no question), and the caller hears done', () => {
        const env = setup({ regions: [] });
        const ends = [];
        expect(env.controller.finishCase(whole(ends, { instant: true }))).toBe(true);
        expect(env.asks()).toEqual([{ story: 's', instant: true }]);
        env.fire(STATUS, { state: 'running' });
        env.fire(STATUS, { state: 'done' });
        expect(ends).toEqual([{ state: 'done' }]);
        expect(env.controller.finishCase({})).toBe(false);
        expect(env.controller.lastRefusal).toBe(REFUSALS.NO_QUESTION);
    });

    it('behind a question that is closing it waits its turn', () => {
        const env = setup();
        const ends = [];
        env.controller.walkTo(Q2);
        env.controller.finishCase(whole(ends));
        expect(env.asks()).toHaveLength(1);
        env.fire(STATUS, { question: 'q.b', state: 'done' });
        expect(env.asks()[1]).toEqual({ story: 's' });
    });

    it('a waiting that lasts stops the page and ends as `waiting`, with what is lacking', () => {
        const env = setup({ regions: [] });
        const ends = [];
        env.controller.finishCase(whole(ends));
        env.fire(STATUS, { state: 'waiting', waiting: [{ question: 'q.b', ways: [{ papers: ['note'], requires: [] }] }] });
        env.tick(TIMINGS.waitingMs);
        expect(ends).toEqual([{ state: 'waiting', papersMissing: true, reason: `${FAILURES.PAGE_WAITING}: q.b (papers note)` }]);
        expect(env.asks().at(-1)).toEqual({ story: 's', stop: true });
        expect(env.failures()).toEqual([]);
    });

    it('its failure goes to its caller only, never as a failed walk', () => {
        const env = setup({ regions: [] });
        const ends = [];
        env.controller.finishCase(whole(ends));
        env.fire(STATUS, { state: 'stopped' });
        expect([ends, env.failures()]).toEqual([[{ state: 'failed', reason: FAILURES.PAGE_STOPPED }], []]);
    });
});

describe('the mystery playback controller: exits and refusals', () => {
    it('leaves the office by a named exit, through the host', () => {
        const env = setup();
        expect(env.controller.walkTo({ kind: 'exit', name: 'Down to the street' })).toBe(true);
        expect(env.moved[0].event).toBe('user:regionMove');
        expect(env.moved[0].payload).toMatchObject({ sourceRegion: OFFICE, targetRegion: 'The street', exitName: 'Down to the street' });
        expect(env.asks()).toEqual([]);
    });

    it('refuses by name, and sends nothing, what it cannot take', () => {
        const env = setup();
        expect(env.controller.walkTo({ kind: 'location', name: 'Something in the gutter' })).toBe(false);
        expect(env.controller.lastRefusal).toBe(REFUSALS.NOT_A_QUESTION);
        expect(env.controller.walkTo({ kind: 'exit', name: 'Out of the window' })).toBe(false);
        expect(env.controller.lastRefusal).toBe(REFUSALS.NO_SUCH_EXIT);
        expect(env.controller.walkTo({ kind: 'tile', x: 1, y: 1 })).toBe(false);
        expect(env.controller.lastRefusal).toBe(REFUSALS.UNKNOWN_TARGET);
        expect([env.sent, env.moved]).toEqual([[], []]);
        const away = setup({ here: 'The street' });
        expect(away.controller.walkTo(Q2)).toBe(false);
        expect(away.controller.lastRefusal).toBe(REFUSALS.NO_CASE_REGION);
    });

    it('has the whole controller surface', () => {
        const { controller } = setup();
        for (const m of ['play', 'stop', 'step', 'instant', 'reset', 'setRate', 'setInstant']) expect(() => controller[m]()).not.toThrow();
    });
});

// ⛓ AN-MYST-2: `solveQuestion` — the same request by name, for a world whose case is not a `mystery` region (an
// ActionNodes world's Case region). One walk slot with walkTo, one contract.
describe('the mystery playback controller: solveQuestion (AN-MYST-2)', () => {
    const req = (question, extra = {}) => {
        const ends = [];
        return { ends, request: { story: 's', question, location: `L ${question}`, regionId: 'Case', onEnd: (o) => ends.push(o), ...extra } };
    };
    it('asks the page with no region check (the player is in no case region), and the caller hears `done`', () => {
        const env = setup({ here: 'Somewhere else', regions: [] });
        const a = req('q.who');
        expect(env.controller.solveQuestion(a.request)).toBe(true);
        expect(env.asks()).toEqual([{ story: 's', question: 'q.who' }]);
        expect(env.controller.inFlight()).toBe(true);
        expect(env.controller.walking()).toBe('Case');
        env.fire(STATUS, { story: 's', question: 'q.who', state: 'running' });
        env.fire(STATUS, { story: 's', question: 'q.who', state: 'done' });
        expect(a.ends).toEqual([{ question: 'q.who', state: 'done' }]);
        expect(env.controller.inFlight()).toBe(false);
    });
    it('instant rides the request; a request with no story or question is refused with lastRefusal', () => {
        const env = setup({ regions: [] });
        expect(env.controller.solveQuestion({ question: 'q.who' })).toBe(false);
        expect(env.controller.lastRefusal).toBe(REFUSALS.NO_QUESTION);
        env.controller.solveQuestion(req('q.who', { instant: true }).request);
        expect(env.asks()).toEqual([{ story: 's', question: 'q.who', instant: true }]);
    });
    it('shares the ONE walk slot: a second request waits as `next`, the latest wins, and the one it replaced is told', () => {
        const env = setup();
        expect(env.controller.walkTo(Q2)).toBe(true);
        const b = req('q.x');
        const c = req('q.y');
        env.controller.solveQuestion(b.request);
        env.controller.solveQuestion(c.request);
        expect(b.ends).toEqual([{ question: 'q.x', state: 'replaced' }]);
        expect(env.asks()).toHaveLength(1);
        env.fire(STATUS, { story: 's', question: 'q.b', state: 'done' });
        expect(env.asks().at(-1)).toEqual({ story: 's', question: 'q.y' });
        env.fire(STATUS, { story: 's', question: 'q.y', state: 'done' });
        expect(c.ends).toEqual([{ question: 'q.y', state: 'done' }]);
    });
    it('a failure names its reason to the caller AND the bot; stop() tells the page and the caller', () => {
        const env = setup({ regions: [] });
        const a = req('q.who');
        env.controller.solveQuestion(a.request);
        env.tick(TIMINGS.answerMs);
        env.tick(TIMINGS.pageMs);
        expect(a.ends).toEqual([{ question: 'q.who', state: 'failed', reason: FAILURES.NO_ANSWER }]);
        expect(env.failures().at(-1)).toMatchObject({ reason: FAILURES.NO_ANSWER, target: { kind: 'location', name: 'L q.who' } });
        const b = req('q.who');
        env.controller.solveQuestion(b.request);
        env.controller.stop();
        expect(b.ends).toEqual([{ question: 'q.who', state: 'stopped' }]);
        expect(env.asks().at(-1)).toEqual({ story: 's', question: 'q.who', stop: true });
    });
});
