/**
 * ⛓ SOLVE AHEAD, RESUME (slice `seedling-js-chain-resume`, ⚖ the maintainer 2026-12-15) — a STOPPED chain starts again at
 * the bot's next live solve. Stand-in services and timers, as in `solveAheadCore.test.js`: a handle settles when the
 * row says, `flush` runs the pending poll.
 *
 * ── THE MUTATION LIST (each run during development, the file restored after; the reds quoted in the as-built) ──
 *   r1 the resume block removed                           → the orderings, 'ran out of work', the ways out, red
 *   r2 without `retry === 0`                              → 'a held retry …' red
 *   r3 without the level condition                        → 'another level …' red
 *   r4 without `goals.length > 1`                         → 'the last goal …' red
 *   r5 without the unused-plan condition                  → 'a continuation ask …' red
 *   r6 without `chainState === 'stopped'`                 → 'a running chain …' red
 *   r7 `stopReason` not cleared                           → 'what the Solver section reads' red
 *   r8 the unused-plan condition counts `consumed` too    → 'used …' red
 *   r9 `setGoals` keeps the entries of passed rooms       → 'passed …' red
 *   r10 a mismatch keeps its entry                        → 'discarded …' red
 *   r11 a replaced route keeps its entries                → 'route replaced …' red
 *   r12 a mismatch does not cancel the ahead solve in flight → 'no ahead solve is running …' red
 */
import { describe, expect, it } from 'vitest';

import { createWorkerSolveService } from './jsRuntimeSolveService.js';
import { createSolveAhead } from './solveAheadCore.js';

function fakeService() {
    const handles = [];
    return {
        handles,
        start(request, opts) {
            const h = { id: handles.length, request, opts, settled: false, started: true, result: null, cancelled: false,
                cancel() { if (!h.settled) { h.cancelled = true; h.settled = true; h.result = { ok: false, message: 'cancelled' }; } } };
            handles.push(h);
            return h;
        },
        get running() { return handles.filter((h) => !h.settled).length; },
        dispose() {},
    };
}

function fakeTimers() {
    let q = [];
    return {
        setTimeout: (fn) => { const h = { fn }; q.push(h); return h; },
        clearTimeout: (h) => { q = q.filter((x) => x !== h); },
        flush(n = 20) { for (let i = 0; i < n && q.length; i += 1) { const cur = q; q = []; for (const h of cur) h.fn(); } },
    };
}

/** An ARRIVAL ask in room `level`; `tag` makes it differ from the predicted one. */
const ask = (level, tag = null) => ({ staging: { boot: { level } }, perTick: [], live: { row: { level } }, name: `r${level}`, tag });
/** A CONTINUATION ask in room `level` (its session booted in an earlier room). */
const continuation = (level) => ({ staging: { boot: { level: 99 } }, perTick: [new Set(['RIGHT'])], live: { row: { level } }, name: `c${level}`, tag: null });
const exit = (level, name = `x${level}`) => ({ kind: 'exit', level, name });

/** `predict` answers the goal's arrival ask when the plan really ends in its room. */
function rig({ ahead = fakeService() } = {}) {
    const live = fakeService();
    const timers = fakeTimers();
    const events = [];
    const runningAtStop = [];
    const { service, api } = createSolveAhead({ live, ahead, timers, clock: () => 0,
        predict: (prev, plan, goal) => (plan.ends === goal.level ? { request: ask(goal.level) }
            : { stop: `the plan ends in level ${plan.ends}, the next goal is in level ${goal.level}` }),
        onEvent: (e) => { events.push(e); if (e.type === 'chain-stopped') runningAtStop.push(ahead.running); } });
    const settle = (h, ends) => { h.settled = true; h.result = { ok: true, plan: { ends, solution: [] } }; timers.flush(); };
    const refuse = (h, message = "the caller's anytime deadline") => { h.settled = true; h.result = { ok: false, message }; timers.flush(); };
    return { live, ahead, timers, events, runningAtStop, service, api,
        first: (request) => service.start(request, { attempt: { retry: 0, budgets: [640] } }),
        retry: (request) => service.start(request, { attempt: { retry: 1, budgets: [640, 2560] } }),
        settle, refuse,
        solvedAhead: () => ahead.handles.map((h) => h.request.name) };
}

/** Route 1 → 2 → 3 → 4; the plan for room 2 is finished, room 3 ran out of work: the chain is stopped, the bot in 1. */
function stoppedWithAnUnusedPlan() {
    const r = rig();
    const route = [exit(1), exit(2), exit(3), exit(4)];
    r.api.setGoals(route);
    r.first(ask(1)); r.settle(r.live.handles[0], 2);
    r.settle(r.ahead.handles[0], 3);
    r.refuse(r.ahead.handles[1]);
    expect(r.api.state).toBe('stopped');
    expect(r.api.entries.filter((e) => !e.live).map((e) => [e.level, e.status])).toEqual([[2, 'ready'], [3, 'refused']]);
    return { ...r, route };
}

/** The same with nothing left to use: room 2 itself ran out of work. */
function stoppedWithNothing() {
    const r = rig();
    const route = [exit(1), exit(2), exit(3), exit(4)];
    r.api.setGoals(route);
    r.first(ask(1)); r.settle(r.live.handles[0], 2);
    r.refuse(r.ahead.handles[0]);
    expect(r.api.state).toBe('stopped');
    return { ...r, route };
}

describe('⛓ SOLVE AHEAD, RESUME — when a stopped chain starts again', () => {
    for (const [publishedTwice, polledFirst] of [[true, false], [false, true], [true, true], [false, false]]) {
        it(`after a check in the room (route published twice: ${publishedTwice}; polled before the next ask: ${polledFirst})`, () => {
            const r = rig();
            r.first(ask(20, 'check')); r.settle(r.live.handles[0], 20);
            const route = [exit(20), exit(13), exit(0)];
            r.api.setGoals(route);
            if (publishedTwice) r.api.setGoals(route.map((g) => ({ ...g })));
            if (polledFirst) r.timers.flush(1);
            r.first(ask(20, 'door')); r.settle(r.live.handles[1], 13);
            expect(r.solvedAhead()).toEqual(['r13']);
            r.settle(r.ahead.handles[0], 0);
            expect(r.solvedAhead()).toEqual(['r13', 'r0']);
        });
    }

    it('an ahead solve ran out of work: that room is solved live, the rooms after it are solved ahead and adopted', () => {
        const r = stoppedWithNothing();
        r.api.setGoals(r.route.slice(1));
        r.first(ask(2));
        expect(r.api.stats.resumed).toBe(1);
        r.settle(r.live.handles[1], 3);
        expect(r.solvedAhead()).toEqual(['r2', 'r3']);
        r.settle(r.ahead.handles[1], 4);
        r.api.setGoals(r.route.slice(2));
        expect(r.first(ask(3)).adopted).toBe(true);
        expect(r.live.handles.length).toBe(2);
    });

    it('what the Solver section reads: `state` and `stopReason` leave the stop together, before `resumed` goes out; `index` counts from goals[0]', () => {
        const r = stoppedWithNothing();
        r.api.setGoals(r.route.slice(1));
        const seen = [];
        r.api.listen((e) => { if (e.type === 'resumed') seen.push({ e, state: r.api.state, why: r.api.stopReason, entries: r.api.entries }); });
        r.first(ask(2));
        expect(seen).toEqual([{ e: { type: 'resumed', level: 2 }, state: 'waiting-live', why: null, entries: [] }]);
        r.settle(r.live.handles[1], 3);
        expect(r.api.entries.map((e) => [e.index, e.level])).toEqual([[0, 2], [1, 3]]);
    });

    it('at most one resume per ask, never from the timer: the same room stopping it again is tried again only when the bot asks again', () => {
        const r = stoppedWithNothing();
        for (let n = 1; n <= 3; n += 1) {
            r.first(ask(1, `again ${n}`)); r.settle(r.live.handles[n], 2);
            r.refuse(r.ahead.handles[n]);
            r.timers.flush(100);
            expect(r.api.state).toBe('stopped');
            expect([r.api.stats.resumed, r.ahead.handles.length]).toEqual([n, n + 1]);
        }
    });

    it('two asks for one room: one resume, and the chain starts from the later ask', () => {
        const r = stoppedWithNothing();
        r.first(ask(1, 'a')); r.first(ask(1, 'b'));
        expect(r.api.stats.resumed).toBe(1);
        r.refuse(r.live.handles[1], 'cancelled');
        expect(r.api.state).toBe('waiting-live');
        r.settle(r.live.handles[2], 2);
        expect(r.solvedAhead()).toEqual(['r2', 'r2']);
    });
});

describe('⛓ SOLVE AHEAD, RESUME — when it must not', () => {
    const unmoved = (r) => { expect(r.api.state).toBe('stopped'); expect(r.api.stats.resumed).toBe(0); expect(r.events.some((e) => e.type === 'resumed')).toBe(false); };

    it('a held retry does not resume it; the next first ask does', () => {
        const r = stoppedWithNothing();
        r.retry(ask(1)); unmoved(r);
        r.first(ask(1, 'new'));
        expect(r.api.stats.resumed).toBe(1);
    });

    it('another level than the route\'s first does not', () => {
        const r = stoppedWithNothing();
        r.first(ask(7)); unmoved(r);
    });

    it('the last goal of the route (nothing left to solve ahead) does not', () => {
        const r = stoppedWithNothing();
        r.api.setGoals(r.route.slice(3));
        r.first(ask(4)); unmoved(r);
    });

    it('no route (manual play), and a chain cancelled by stop or reset, do not', () => {
        for (const end of [(r) => r.api.setGoals([]), (r) => r.api.cancel('stop'), (r) => r.api.cancel('reset')]) {
            const r = stoppedWithNothing();
            end(r);
            r.first(ask(1, 'manual')); r.settle(r.live.handles[1], 2);
            expect([r.api.state, r.api.stats.resumed, r.ahead.handles.length]).toEqual([null, 0, 1]);
        }
    });

    it('a running chain is not restarted: its ahead solve runs on', () => {
        const r = rig();
        r.api.setGoals([exit(1), exit(2), exit(3)]);
        r.first(ask(1)); r.settle(r.live.handles[0], 2);
        r.first(ask(1, 'again'));
        expect([r.api.state, r.api.stats.resumed, r.ahead.running]).toEqual(['solving', 0, 1]);
        expect(r.api.entries.map((e) => e.level)).toEqual([1, 2]);
    });

    it('a continuation ask in a room whose ARRIVAL plan is ready does not: the plan survives and the arrival adopts it', () => {
        const r = stoppedWithAnUnusedPlan();
        r.api.setGoals(r.route.slice(1));
        r.first(continuation(2));
        unmoved(r);
        expect(r.api.stats.kindSkipped).toBe(1);
        expect(r.first(ask(2)).adopted).toBe(true);
        expect(r.ahead.handles.length).toBe(2);
    });
});

describe('⛓ SOLVE AHEAD, RESUME — an unused plan never holds the stop for good: each way out, then the next first ask resumes', () => {
    it('used', () => {
        const r = stoppedWithAnUnusedPlan();
        r.api.setGoals(r.route.slice(1));
        expect(r.first(ask(2)).adopted).toBe(true);
        expect(r.api.state).toBe('stopped');
        // asked again in the same room with another request (a break in it): live, and the chain goes on from that plan
        r.first(ask(2, 'after the break'));
        expect(r.api.stats.resumed).toBe(1);
        r.settle(r.live.handles[1], 3);
        expect(r.solvedAhead()).toEqual(['r2', 'r3', 'r3']);
    });

    it('discarded: main\'s own restart at the mismatch, not a second one', () => {
        const r = stoppedWithAnUnusedPlan();
        r.api.setGoals(r.route.slice(1));
        r.first(ask(2, 'late'));
        expect([r.api.state, r.api.stats.mismatched, r.api.stats.resumed]).toEqual(['waiting-live', 1, 0]);
        // stopped again (its ahead solve refused): nothing of the discarded plan is left to hold it
        r.settle(r.live.handles[1], 3);
        r.refuse(r.ahead.handles[2]);
        expect(r.api.state).toBe('stopped');
        r.first(ask(2, 'later'));
        expect(r.api.stats.resumed).toBe(1);
    });

    it('passed: the room was crossed without its plan', () => {
        const r = stoppedWithAnUnusedPlan();
        r.api.setGoals(r.route.slice(1));
        r.first(continuation(2));
        expect(r.api.stats.resumed).toBe(0);
        r.api.setGoals(r.route.slice(2));
        expect(r.api.entries.some((e) => e.status === 'ready')).toBe(false);
        r.first(ask(3));
        expect(r.api.stats.resumed).toBe(1);
        r.settle(r.live.handles[2], 4);
        expect(r.solvedAhead()).toEqual(['r2', 'r3', 'r4']);
    });

    it('route replaced: nothing of the old route is left, and a stop on the new one resumes', () => {
        const r = stoppedWithAnUnusedPlan();
        // the finished plan (it ends in 2) is the new chain's head, and the new route goes to 5: stopped, as after a check
        r.api.setGoals([exit(1), exit(5)]);
        expect(r.api.entries).toEqual([]);
        r.timers.flush();
        expect(r.api.state).toBe('stopped');
        r.first(ask(1, 'to 5'));
        expect(r.api.stats.resumed).toBe(1);
        r.settle(r.live.handles[1], 5);
        expect(r.solvedAhead()).toEqual(['r2', 'r3', 'r5']);
    });
});

describe('⛓ SOLVE AHEAD, RESUME — why it cancels nothing', () => {
    it('no ahead solve is running at any stop: a refused live solve, a refused ahead solve (also one adopted in flight), a prediction with no request', () => {
        const route = [exit(1), exit(2), exit(3)];
        const stops = {
            'live refused': (r) => { r.first(ask(1)); r.refuse(r.live.handles[0]); },
            'live refused after a mismatch cancelled the ahead solve in flight': (r) => {
                r.first(ask(1)); r.settle(r.live.handles[0], 2);
                r.api.setGoals(route.slice(1)); r.first(ask(2, 'late')); r.refuse(r.live.handles[1]);
                expect(r.ahead.handles[0].cancelled).toBe(true);
            },
            'ahead refused': (r) => { r.first(ask(1)); r.settle(r.live.handles[0], 2); r.refuse(r.ahead.handles[0]); },
            'ahead refused, adopted in flight': (r) => {
                r.first(ask(1)); r.settle(r.live.handles[0], 2);
                r.api.setGoals(route.slice(1));
                expect(r.first(ask(2)).inFlight).toBe(true);
                r.refuse(r.ahead.handles[0]);
            },
            'no prediction from the live plan': (r) => { r.first(ask(1)); r.settle(r.live.handles[0], 1); },
            'no prediction from an ahead plan': (r) => { r.first(ask(1)); r.settle(r.live.handles[0], 2); r.settle(r.ahead.handles[0], 2); },
        };
        for (const [name, play] of Object.entries(stops)) {
            const r = rig();
            r.api.setGoals(route);
            play(r);
            expect([name, r.api.state, r.runningAtStop]).toEqual([name, 'stopped', [0]]);
        }
    });

    it('the one solve the chain can leave running is a room the bot passed unused: the next ahead solve ends it (the real service, one worker at a time)', () => {
        const workers = [];
        const ahead = createWorkerSolveService({ clock: () => 0,
            createWorker: () => { const w = { terminated: false, postMessage() {}, terminate() { w.terminated = true; } }; workers.push(w); return w; } });
        const r = rig({ ahead });
        const route = [exit(1), exit(2), exit(3), exit(4)];
        r.api.setGoals(route);
        r.first(ask(1)); r.settle(r.live.handles[0], 2);
        expect(ahead.busy).toBe(true);
        // crossed on a continuation's live plan; its arrival never asked, and the route moved on past it
        r.api.setGoals(route.slice(1)); r.first(continuation(2));
        r.api.setGoals(route.slice(2));
        r.first(ask(3)); r.refuse(r.live.handles[2]);
        expect(r.api.state).toBe('stopped');
        expect(ahead.stats.terminated).toBe(0);
        r.first(ask(3, 'again')); r.settle(r.live.handles[3], 4);
        expect(r.api.stats.resumed).toBe(1);
        expect(ahead.stats.terminated).toBe(1);
        expect(workers.filter((w) => !w.terminated).length).toBe(1);
        expect(workers.length).toBe(2);
    });
});
