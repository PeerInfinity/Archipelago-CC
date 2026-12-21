/**
 * ⛓ SOLVE AHEAD, RETRY (slice `seedling-ahead-retry`, ⚖ the maintainer 2026-12-16) — an ahead solve cut at its work limit is
 * asked once more at 4× and the chain goes on; a failed retry stops it as before and is not repeated; a room that adopts
 * the retry plays what its own held retry would have played. The policy is the real one (`solveAheadRetry.js`); the
 * services are stand-ins, but for the last row (the real solver).
 *
 * ── THE MUTATION LIST (each run during development, the file restored after; every one red) ──
 *   the chain     a1 no retry · a2 the factor 2 · a3 every pass asked again · a4 any refusal retried, a cut plan never ·
 *                 a5 no-limit solves retried · a6 a cut plan kept after a second cut · a24 the next room predicted from the
 *                 retry's raw answer · a14 the entry keeps the retry's request
 *   the memory    a7 nothing remembered · a8 every retried problem remembered · a9 the level alone compared · a10 the
 *                 switches not compared · a11 no cap · a12 a stopped retry remembered · a23 another world's failures kept
 *   THE GAP       a13 `settled` answers before the retry is decided (also red: the wasm rows)
 *   cancelling    a18 a cancel starts the retry first · a19 a cancel leaves the retry running
 *   the section   a20 the retry not announced · a21 a waiting room not moved to it
 *   the live path a15 the JS page does not take the retry over · a16 nor restarts its wait clock · a17 nor the wasm page
 *                 (its rows) · a22 the live pass order ignored · a25 the cut answer not handed over
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { applyAxeDodgeAsk, AXE_DODGE_ASK_PER_PREVIEW_DEFAULT } from './axeDodgeAskHook.js';
import { withDetourLazyVias } from './detourLazyVias.js';
import { withHitPlanRetry } from './hitPlanRetry.js';
import { createJsRuntime } from './jsRuntimeCore.js';
import { ANYTIME_PASSES, createRuntimeSolver, heldRetryPasses, SOLVER_BUDGET_WORK, withHeldRetryFullFirst } from './jsRuntimeSolver.js';
import { budgetedAnswer } from './declineIdleReaskRig.js';
import { l25Sets } from './fidelityL25ApItem.js';
import { createManualSession } from './watchManual.js';
import { createSolveAhead, FAILED_PROBLEMS_KEPT, sameProblem } from './solveAheadCore.js';
import { createAheadRetry } from './solveAheadRetry.js';
import { withHeldRetryContinue } from './heldRetryContinue.js';
import { adoptAt, cutAtOnce, cutRefusal, handTimers, heldService, MOMENTS, namedRefusal } from './solveAheadRetryRig.js';
import { createSolveHandover } from '../flashPanel/seedlingSolveHandover.js';

const [dashless, full] = ANYTIME_PASSES;
const exit = (level) => ({ kind: 'exit', level, name: `x${level}` });
const WORLD = { records: new Map() };
/** An arrival ask in room `level`. */
const ask = (level, { time = 100, seed = 7, budgetWork = 640, source = WORLD } = {}) => ({
    staging: { boot: { level }, rng: { seed }, seam: { time } }, perTick: [], live: { row: { level } }, name: `r${level}`, budgetWork, source });
const solved = (ends, n = 1) => ({ ok: true, plan: { ends, solution: Array.from({ length: n }, () => []), passes: [{ pass: 'dashless', ok: true }] } });
/** A plan an earlier pass found, a later pass cut; `hits` billed by the model. */
const provisional = (ends, hits = 0, n = 1) => { const a = solved(ends, n); a.plan.modelHits = { hits, deaths: 0 };
    a.plan.passes = [{ pass: 'dashless', ok: true }, { pass: 'full', ok: false, limit: 'budget' }]; return a; };

/** A chain over 1 → 2 → 3 → 4, the bot in 1; `next(level)` overrides a predicted request. */
function rig({ next = {}, route = [exit(1), exit(2), exit(3), exit(4)] } = {}) {
    const live = heldService();
    const ahead = heldService();
    const timers = handTimers();
    const events = [];
    const predictedFrom = [];
    const { service, api } = createSolveAhead({ live, ahead, timers, clock: () => 0, retry: createAheadRetry(),
        onEvent: (e) => events.push(e),
        predict: (prev, plan, goal) => { predictedFrom.push({ request: prev, plan }); return { request: ask(goal.level, next[goal.level]) }; } });
    const head = () => { service.start(ask(route[0].level)); live.release(solved(route[1].level)); timers.flush(1); timers.flush(1); };
    const answer = (r) => { ahead.release(r); timers.flush(3); };
    api.setGoals(route);
    head();
    /** The route again from the start, the world unchanged: another approach to the same rooms. */
    const again = () => { api.cancel('reset'); api.setGoals(route); head(); };
    return { live, ahead, timers, events, predictedFrom, service, api, answer, again, next,
        sent: () => ahead.asked.map((a) => [a.request.name, a.request.budgetWork]) };
}

describe('⛓ the chain — one retry at 4×', () => {
    it('cut, then solved on the retry → the chain goes on to the next room, from the retry\'s plan and the attempt-0 request', () => {
        const r = rig();
        r.answer(cutRefusal());
        expect(r.sent()).toEqual([['r2', 640], ['r2', 2560]]);
        expect(r.ahead.asked[1].attempt).toEqual({ retry: 1, budgets: [640, 2560] });
        expect(r.ahead.asked[1].request.passes).toEqual([full]); // the dashless pass had answered
        expect(r.api.state).toBe('solving');
        const won = solved(3, 5);
        r.answer(won);
        expect(r.sent().at(-1)).toEqual(['r3', 640]);
        expect(r.predictedFrom.at(-1).plan).toBe(won.plan);
        expect(r.predictedFrom.at(-1).request.budgetWork).toBe(640);
        expect(r.predictedFrom.at(-1).request.passes).toBeUndefined();
        expect(r.api.stats).toMatchObject({ aheadSolves: 2, retries: 1, retriesSolved: 1, retriesFailed: 0, refusals: 0 });
    });

    it('a retry that is cut again, or refuses → the chain stops there as for any refusal; no third ask', () => {
        for (const second of [cutRefusal(), namedRefusal()]) {
            const r = rig();
            r.answer(cutRefusal());
            r.answer(second);
            expect(r.sent()).toEqual([['r2', 640], ['r2', 2560]]);
            expect(r.api.state).toBe('stopped');
            expect(r.api.stopReason).toMatch(/^the ahead solve of level 2 \(hop 1\) refused: /);
            expect(r.api.entries.at(-1)).toMatchObject({ level: 2, status: 'refused' });
            expect(r.api.stats).toMatchObject({ retries: 1, retriesFailed: 1, refusals: 1 });
        }
    });

    it('no retry: a refusal by name, a plan the live path plays, no work limit, a stopped solve', () => {
        const named = rig(); named.answer(namedRefusal());
        expect(named.sent()).toHaveLength(1);
        expect(named.api.state).toBe('stopped');
        const plays = rig(); plays.answer(provisional(3));
        expect(plays.sent()).toEqual([['r2', 640], ['r3', 640]]);
        const noLimit = rig({ next: { 2: { budgetWork: 0 } } }); noLimit.answer(cutRefusal());
        expect(noLimit.sent()).toEqual([['r2', 0]]);
        const stopped = rig(); stopped.ahead.current.stop('stopped by the player'); stopped.timers.flush(3);
        expect(stopped.sent()).toHaveLength(1);
        expect(stopped.api.state).toBe('stopped');
    });

    it('a plan the live path RETRIES (it bills a hit, `HIT_PLAN_RETRY` on) is retried too; off, it is taken', () => {
        const run = (on, second) => withHitPlanRetry(on, () => { const r = rig(); r.answer(provisional(3, 1, 4)); if (on) r.answer(second); return r; });
        expect(run(false).sent()).toEqual([['r2', 640], ['r3', 640]]);
        const better = provisional(3, 0, 2);
        const r = run(true, better);
        expect(r.sent()).toEqual([['r2', 640], ['r2', 2560], ['r3', 640]]);
        expect(r.predictedFrom.at(-1).plan).toBe(better.plan);
        // the retry answers by name without a plan: the live path plays the cut plan; cut again without one: it gives up
        expect(run(true, namedRefusal()).predictedFrom.at(-1).plan.solution).toHaveLength(4);
        expect(run(true, cutRefusal()).api.state).toBe('stopped');
    });
});

describe('⛓ the same problem is not retried again', () => {
    const failedOnce = (o) => { const r = rig(o); r.answer(cutRefusal()); r.answer(cutRefusal()); return r; };

    it('asked again, the same request stops the chain at its first cut; a different one is retried', () => {
        const r = failedOnce();
        r.again();
        r.answer(cutRefusal());
        expect(r.sent().map((s) => s[1])).toEqual([640, 2560, 640]);
        expect(r.api.state).toBe('stopped');
        expect(r.api.stats).toMatchObject({ retries: 1, retriesSkipped: 1 });
        r.next[2] = { time: 101, seed: 7 };
        r.next[2].budgetWork = 320;
        r.again();
        r.answer(cutRefusal());
        expect(r.sent().at(-1)).toEqual(['r2', 1280]);
    });

    it('only a problem whose retry FAILED is remembered: not a solved one, not a cancelled or stopped retry', () => {
        const ends = [
            (r) => r.answer(solved(3)),
            (r) => r.api.cancel('reset'),
            (r) => { r.ahead.current.stop(); r.timers.flush(3); },
        ];
        for (const end of ends) {
            const r = rig();
            r.answer(cutRefusal());
            end(r);
            const n = r.ahead.asked.length;
            r.again();
            r.answer(cutRefusal());
            expect(r.sent().slice(n)).toEqual([['r2', 640], ['r2', 2560]]);
        }
    });

    it('a new world and a changed solver switch forget it', () => {
        const world = failedOnce();
        world.next[2] = { source: { records: new Map() } };
        world.again();
        world.answer(cutRefusal());
        expect(world.sent().at(-1)).toEqual(['r2', 2560]);
        // …for good: the first world mounted again is asked afresh
        world.next[2] = {};
        world.again();
        world.answer(cutRefusal());
        expect(world.sent().at(-1)).toEqual(['r2', 2560]);
        expect(world.api.stats).toMatchObject({ retries: 3, retriesSkipped: 0 });
        try {
            const r = failedOnce();
            applyAxeDodgeAsk(!AXE_DODGE_ASK_PER_PREVIEW_DEFAULT);
            r.again();
            r.answer(cutRefusal());
            expect(r.sent().at(-1)).toEqual(['r2', 2560]);
        } finally { applyAxeDodgeAsk(null); }
    });

    it(`at most ${FAILED_PROBLEMS_KEPT} are kept, the oldest forgotten first`, () => {
        const r = rig();
        const fail = (time) => { r.next[2] = { time }; r.again(); r.answer(cutRefusal()); if (r.ahead.current) r.answer(cutRefusal()); };
        for (let t = 0; t <= FAILED_PROBLEMS_KEPT; t += 1) fail(1000 + t);
        const before = r.api.stats.retries;
        fail(1000 + FAILED_PROBLEMS_KEPT);
        expect(r.api.stats.retries).toBe(before);
        fail(1000);
        expect(r.api.stats.retries).toBe(before + 1);
    });

    it('`sameProblem`: equal requests; any other field differs', () => {
        expect(sameProblem(ask(2), ask(2))).toBe(true);
        expect(sameProblem(ask(2), ask(3))).toBe(false);
        expect(sameProblem(ask(2), { ...ask(2), solverGoal: { kind: 'reach-exit' } })).toBe(false);
        expect(sameProblem(ask(2), ask(2, { time: 101 }))).toBe(false);
        expect(sameProblem(ask(2), ask(2, { seed: 8 }))).toBe(false);
    });
});

describe('⛓ a running retry is cancelled with its chain', () => {
    const ways = {
        'a changed route': (r) => r.api.setGoals([exit(1), exit(5)]),
        'stop, reset or a new world': (r) => r.api.cancel('reset'),
        'a mismatch at its room': (r) => r.service.start(ask(2, { time: 999 })),
        'dispose': (r) => r.api.dispose(),
    };
    for (const [why, end] of Object.entries(ways)) {
        it(`${why}: the retry ends, its late answer changes nothing, and it is not remembered`, () => {
            const r = rig();
            r.answer(cutRefusal());
            const retry = r.ahead.asked[1].handle;
            end(r);
            expect(retry.cancelled).toBe(true);
            const { retriesSolved, retriesFailed } = r.api.stats;
            retry.result = solved(3);
            r.timers.flush(3);
            expect(r.ahead.asked.filter((a) => a.request.name === 'r3')).toEqual([]);
            expect(r.api.stats).toMatchObject({ retriesSolved, retriesFailed });
        });
    }

    it('a cut answer nobody polled yet: cancelling the chain starts no retry', () => {
        const r = rig();
        r.ahead.release(cutRefusal());
        r.api.cancel('reset');
        r.timers.flush(3);
        expect(r.sent()).toEqual([['r2', 640]]);
    });
});

describe('⛓ the Solver section follows the retry, with its own texts', () => {
    const retryEvents = (r) => r.events.filter((e) => e.solveId === r.ahead.asked[1].handle.id);

    it('the retry is announced as the room\'s solve; a room already waiting for it is moved to it', () => {
        const quiet = rig();
        quiet.answer(cutRefusal());
        expect(retryEvents(quiet)).toEqual([{ type: 'solving', index: 1, level: 2, solveId: 2, fromLevel: 1 }]);
        const waiting = rig();
        waiting.service.start(ask(2));
        waiting.answer(cutRefusal());
        expect(retryEvents(waiting)).toEqual([{ type: 'solving', index: 1, level: 2, solveId: 2, fromLevel: 1 },
            { type: 'reasked', index: 1, level: 2, inFlight: true, solveId: 2, fromLevel: 1 }]);
        const view = createSolveHandover();
        for (const e of waiting.events) view.aheadEvent(e, { listening: true });
        expect(view.info.follow).toMatchObject({ solveId: 2, level: 2, fromLevel: 1, settled: false });
        waiting.answer(solved(3));
        view.aheadEvent(waiting.events.find((e) => e.type === 'ready'), { listening: true });
        expect(view.info.follow).toMatchObject({ solveId: 2, settled: true });
    });
});

// ── the JS page: a room that adopts a retried solve against the room's own held retry ───────────────────────────────

const MAP = JSON.parse(readFileSync(new URL('../flashPanel/atlases/seedling-map.json', import.meta.url), 'utf8'));
const DOOR = { kind: 'exit', level: 86, tiles: [[3, 4]], name: 'stub door' };
/** A plan of `n` idle ticks from the request's live row. */
const idlePlan = (n, passes = [{ pass: 'full', ok: true }]) => (request) => ({ ok: true, passes, plan: { passes,
    solution: Array.from({ length: n }, () => []), expected: Array.from({ length: n + 1 }, () => ({ ...request.live.row })),
    equipsAt: new Map(), verbs: ['walk'], replayMs: 0, solveMs: 0, prefixLength: request.perTick.length, pass: passes[0].pass } });

/** The page in the Starting House over `service`; `step` runs before every tick. */
function page(service, step = () => {}, ticks = 30) {
    const rt = createJsRuntime({ solveService: service });
    rt.setVanilla(MAP);
    rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [86, 48, 48] }]);
    rt.tick();
    rt.playback.setSolverWalk(true);
    rt.playback.walkTo(DOOR);
    rt.playback.play();
    for (let i = 0; i < ticks; i += 1) { step(); rt.tick(); if (rt.playback.state === 'failed') break; }
    const s = rt.playback.solverStats;
    return { state: rt.playback.state, reason: rt.playback.reason, solves: s.solves, declines: s.declines, lastDecline: s.lastDecline,
        keys: s.lastSolve?.keys ?? null, pass: s.lastSolve?.pass ?? null, expired: s.lastSolve?.expired ?? null };
}
/** A service that answers at once, `script[k]` the k-th ask. */
function scripted(script) {
    const s = heldService();
    const start = s.start.bind(s);
    s.start = (request, opts) => { const h = start(request, opts); s.release(script[Math.min(s.asked.length, script.length) - 1]); return h; };
    return s;
}

describe('⛓ the JS page — an adopted retry is the room\'s own held retry', () => {
    const CASES = {
        solved: idlePlan(8),
        'cut again': cutAtOnce(),
        'refused by name': namedRefusal(),
        'a plan with its later pass cut': idlePlan(8, [{ pass: 'dashless', ok: true }, { pass: 'full', ok: false, limit: 'budget' }]),
    };
    for (const [name, second] of Object.entries(CASES)) {
        for (const moment of Object.keys(MOMENTS)) {
            const failedBefore = moment === 'the retry answered' && typeof second !== 'function';
            it(`the retry ${name}; the bot arrives with ${moment}: ${failedBefore ? 'solved live from the start, as before' : 'the same outcome, no second 4× solve'}`, () => {
                const own = scripted([cutRefusal(), second]);
                const expected = page(own);
                const live = scripted([cutRefusal(), second]);
                const a = adoptAt({ live, answers: [cutRefusal(), second], moment, retry: createAheadRetry({ orderPasses: heldRetryPasses }) });
                expect(page(a.service, a.releaseNext)).toEqual(expected);
                expect(a.ahead.asked.map((x) => x.request.budgetWork)).toEqual([640, 2560]);
                expect(a.ahead.asked[1].request.passes).toEqual(own.asked[1].request.passes);
                // the asks at the arrival itself: the page asks again later (its idle plan never leaves the room)
                const arrival = own.asked[0].request.perTick.length;
                const atArrival = live.asked.filter((x) => x.request.perTick.length === arrival).map((x) => x.request.budgetWork);
                expect(atArrival).toEqual(failedBefore ? [640, 2560] : []);
            });
        }
    }

    it('the passes are asked in the live retry\'s order (`HELD_RETRY_FULL_FIRST` on: reversed; off: as they stand)', () => {
        for (const on of [false, true]) {
            withHeldRetryFullFirst(on, () => {
                const plan = createAheadRetry({ orderPasses: heldRetryPasses }).plan(ask(2), { result: cutAtOnce(), answered: 0 });
                expect(plan.request.passes).toEqual(on ? [full, dashless] : [dashless, full]);
                expect(createAheadRetry().plan(ask(2), { result: cutAtOnce(), answered: 0 }).request.passes).toEqual([dashless, full]);
            });
        }
    });
});

// ── the recorded level-61 ask, on the page's own solver over a live session ────────────────────────────────────────

const L61 = JSON.parse(readFileSync(new URL('./fixtures/ahead-retry/l61-exit-request.json', import.meta.url), 'utf8')).request;
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

/** The page's solver in level 61 at its recorded arrival, over `service`; `tick()` is one page tick. */
function level61(service, opts = {}) {
    const levelSource = l25Sets(ROOT).deliveredSource;
    const session = createManualSession({ levelSource, staging: structuredClone(L61.staging), name: 'js-runtime', scratchPersistence: true,
        capabilities: L61.capabilities });
    const solver = createRuntimeSolver({ getSession: () => session, getLevelSource: () => levelSource, solveService: service, ...opts });
    solver.enabled = true;
    const door = session.run.world.teleporters.findIndex((t) => t.x === L61.solverGoal.exit.x && t.y === L61.solverGoal.exit.y);
    const goal = { kind: 'exit', level: 61, name: 'the east door' };
    return { solver, tick() {
        const out = solver.keysFor(session.run, goal, { target: null, allowTeleporter: door });
        if (out?.held) session.step(out.held);
        return out;
    } };
}

describe('⛓ a recorded ask of level 61, cut at 640 and solved at 2560', () => {
    it('the wait clock starts again with the retry, as it does for the room\'s own', () => {
        let now = 0;
        const a = adoptAt({ live: heldService(), answers: [cutRefusal(), namedRefusal()], moment: 'attempt 0 in flight', retry: createAheadRetry() });
        const r = level61(a.service, { clock: () => now, backstopMs: 100 });
        expect(r.tick()).toEqual({ solving: true });
        now = 80;
        expect(r.tick()).toEqual({ solving: true });
        a.releaseNext();
        expect(r.tick()).toEqual({ solving: true });
        now = 170; // 170 ms since the ask, 90 since the retry
        expect(r.tick()).toEqual({ solving: true });
        now = 300;
        expect(r.tick().failed).toMatch(/exceeded the backstop/);
    });

    // ⛓ seedling-held-retry-continue: a held retry exists only with the continue OFF (ON, the first ask runs on: the next row)
    it('the REAL solver: the room that adopts the ahead retry plays the plan of its own held retry, key for key', () => withHeldRetryContinue(false, () => {
        const levelSource = l25Sets(ROOT).deliveredSource;
        // DETOUR_LAZY_VIAS solves this ask inside the first budget, and this row needs the retry
        const solve = (request) => withDetourLazyVias(false, () => budgetedAnswer(request, levelSource).result);
        const play = (service, step = () => {}) => {
            const r = level61(service);
            const keys = [];
            for (let i = 0; i < 4000; i += 1) {
                step();
                const out = r.tick();
                if (out?.held) keys.push([...out.held].sort().join('+'));
                else if (!out?.solving) throw new Error(`no plan: ${JSON.stringify(out)}`);
                if (out?.held && r.solver.remaining === 0) break;
            }
            return { keys, work: r.solver.stats.lastSolve.keys };
        };
        const own = heldService();
        const start = own.start.bind(own);
        own.start = (request, opts) => { const h = start(request, opts); own.release(solve); return h; };
        const expected = play(own);
        expect(own.asked.map((x) => x.request.budgetWork)).toEqual([SOLVER_BUDGET_WORK, SOLVER_BUDGET_WORK * 4]);
        expect(expected.keys.length).toBeGreaterThan(100);
        const live = heldService();
        const a = adoptAt({ live, answers: [solve, solve], moment: 'the retry answered', retry: createAheadRetry({ orderPasses: heldRetryPasses }) });
        expect(play(a.service)).toEqual(expected);
        expect(a.ahead.asked.map((x) => x.request.budgetWork)).toEqual([SOLVER_BUDGET_WORK, SOLVER_BUDGET_WORK * 4]);
        expect(live.asked).toEqual([]);
    }), 60000);

    it('⛓ seedling-held-retry-continue ON: the same ask runs on into its retry — ONE ask, the held retry\'s plan key for key', () => {
        const levelSource = l25Sets(ROOT).deliveredSource;
        // as above: DETOUR_LAZY_VIAS solves this ask inside the first budget, and this row needs the cut
        const solve = (request) => withDetourLazyVias(false, () => budgetedAnswer(request, levelSource).result);
        const play = (service) => {
            const r = level61(service);
            const keys = [];
            for (let i = 0; i < 4000; i += 1) {
                const out = r.tick();
                if (out?.held) keys.push([...out.held].sort().join('+'));
                else if (!out?.solving) throw new Error(`no plan: ${JSON.stringify(out)}`);
                if (out?.held && r.solver.remaining === 0) break;
            }
            return { keys, work: r.solver.stats.lastSolve.keys, stats: r.solver.stats };
        };
        const run = (on) => withHeldRetryContinue(on, () => {
            const own = heldService();
            const start = own.start.bind(own);
            const results = [];
            own.start = (request, opts) => { const h = start(request, opts); own.release((q) => { const x = solve(q); results.push(x); return x; }); return h; };
            return { ...play(own), asked: own.asked.map((x) => x.request.budgetWork), results };
        });
        const off = run(false);
        const on = run(true);
        expect(off.asked).toEqual([SOLVER_BUDGET_WORK, SOLVER_BUDGET_WORK * 4]);
        expect(on.asked).toEqual([SOLVER_BUDGET_WORK]);
        expect(on.results[0].continued).toMatchObject({ budget: SOLVER_BUDGET_WORK * 4 });
        expect(on.stats).toMatchObject({ retries: 0 });
        expect(on.keys).toEqual(off.keys);
        expect(on.work).toBe(off.work);
    }, 120000);
});
