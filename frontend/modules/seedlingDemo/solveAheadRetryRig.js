/**
 * seedlingDemo/solveAheadRetryRig — the stand-ins the solve-ahead RETRY rows share (`solveAheadRetry.test.js` for the
 * chain and the JS page, `flashPanel/seedlingWasmPlayback.test.js` for the wasm page): a solve service whose answers wait
 * until the row releases them, and `adoptAt`, which puts a real ahead chain in front of a page's own service.
 */
import { createSolveAhead } from './solveAheadCore.js';
import { ANYTIME_PASSES } from './jsRuntimeSolver.js';

/** A worker's answer: which of the asked passes the budget cut, and the plan or refusal they came to. */
export const cutRefusal = (message = "cut (stub): the caller's anytime deadline") => ({ ok: false, kind: 'refusal', message, pass: 'full',
    deadline: { tripped: true, first: 'walk' },
    passes: [{ pass: 'dashless', ok: false, kind: 'refusal' }, { pass: 'full', ok: false, kind: 'refusal', limit: 'budget' }] });
/** The same with the budget spent in the first pass: nothing answered, so the retry asks every pass. */
export const cutAtOnce = () => ({ ...cutRefusal(),
    passes: ANYTIME_PASSES.map((p) => ({ pass: p.pass, ok: false, kind: 'refusal', limit: 'budget' })) });
export const namedRefusal = (message = 'the ladder is EXHAUSTED (stub)') => ({ ok: false, kind: 'refusal', message, pass: 'full',
    passes: [{ pass: 'full', ok: false, kind: 'refusal' }] });

/** The service's count of leading passes with a final word. */
export function answeredOf(result) {
    const rows = result?.passes ?? result?.plan?.passes ?? [];
    const at = rows.findIndex((r) => r.limit === 'budget');
    return at === -1 ? rows.length : at;
}

/** A solve service that answers only when told: `release(result)` settles the solve in flight. One solve at a time. */
export function heldService() {
    const asked = [];
    let current = null;
    let ids = 0;
    return {
        asked, kind: 'stub', warm() {}, dispose() {},
        get current() { return current && !current.settled ? current : null; },
        start(request, opts) {
            current?.cancel();
            const h = { id: (ids += 1), settled: false, started: true, startedAt: 0, result: null, answered: 0, provisional: null, passes: [],
                cancelled: false,
                cancel() { if (h.settled) return; h.cancelled = true; h.settled = true; h.result = { ok: false, kind: 'budget', message: 'cancelled' }; },
                stop(why = 'stopped') { if (h.settled) return false; h.settled = true; h.result = { ok: false, kind: 'stopped', message: why }; return true; } };
            asked.push({ request: { ...request, perTick: [...(request.perTick ?? [])] }, attempt: opts?.attempt, handle: h });
            current = h;
            return h;
        },
        release(result) {
            const h = current;
            h.settled = true;
            h.result = typeof result === 'function' ? result(asked.at(-1).request) : result;
            h.answered = answeredOf(h.result);
            h.passes = h.result.passes ?? [];
            return h;
        },
    };
}

export function handTimers() {
    let q = [];
    return {
        setTimeout: (fn) => { const h = { fn }; q.push(h); return h; },
        clearTimeout: (h) => { q = q.filter((x) => x !== h); },
        flush(n = 20) { for (let i = 0; i < n && q.length; i += 1) { const cur = q; q = []; for (const h of cur) h.fn(); } },
    };
}

/** How many of the ahead solve's two answers are in, and whether the chain polled, when the page asks for the room. */
export const MOMENTS = Object.freeze({
    'attempt 0 in flight': { released: 0 },
    'cut, not yet polled by the chain': { released: 1, polled: false },
    'the retry in flight': { released: 1, polled: true },
    'the retry answered, not yet polled': { released: 2, polled: false },
    'the retry answered': { released: 2, polled: true },
});

/**
 * A service in front of `live`: the page's FIRST ask is predicted exactly by a real chain, whose ahead solve answers
 * `answers[0]` and then `answers[1]`. `answers` not in at `moment` wait for `releaseNext()`.
 */
export function adoptAt({ live, answers, moment, retry }) {
    const ahead = heldService();
    const timers = handTimers();
    const head = heldService();
    const events = [];
    let predicted = null;
    let primed = false;
    let out = 0;
    const releaseNext = () => { if (out < answers.length && ahead.current) { ahead.release(answers[out]); out += 1; } };
    const front = { kind: 'stub', warm() {}, dispose() {}, start: (request, opts) => (primed ? live : head).start(request, opts) };
    const sa = createSolveAhead({ live: front, ahead, timers, clock: () => 0, retry, onEvent: (e) => events.push(e),
        predict: () => ({ request: predicted }) });
    const service = { kind: 'stub', warm() {}, dispose() {}, get busy() { return false; },
        start(request, opts) {
            if (!primed) {
                predicted = { ...request, perTick: [...request.perTick] };
                const level = request.live.row.level;
                sa.api.setGoals([{ kind: 'exit', level: -1 }, { kind: 'exit', level }]);
                sa.service.start({ live: { row: { level: -1 } }, perTick: [], staging: {} });
                head.release({ ok: true, plan: { solution: [] } });
                timers.flush(2);
                const { released, polled } = MOMENTS[moment];
                for (let i = 0; i < released; i += 1) { if (i > 0) timers.flush(2); releaseNext(); }
                if (polled) timers.flush(2);
                primed = true;
            }
            return sa.service.start(request, opts);
        } };
    return { service, ahead, api: sa.api, events, timers, releaseNext };
}
