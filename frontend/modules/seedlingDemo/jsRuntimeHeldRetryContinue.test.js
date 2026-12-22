/**
 * ⛓⛓ seedling-held-retry-continue (⚖ the maintainer 2026-12-20: *"Yes please."*) — the first ask CONTINUES into its held
 * retry instead of stopping at the budget, and a budget's refusal carries its mark (`heldRetryContinue.js`).
 *
 *   (a) the switch: ON by default, its env name in the one table, its wrapper restores, the page URL turns it off;
 *   (b) THE MARK — a `SolverBotError` thrown after a tripped deadline carries `deadline` where the caller's `shouldStop`
 *       asks for it (`marksErrors`), and only a request that may continue asks (`jsRuntimeHeldRetryMark.test.js`);
 *   (c) `passShouldStop`'s `extend`: asked ONCE, at the ask that would first trip the budget;
 *   (d) THE EQUIVALENCE — a real solve (L39's walk request, the dashless pass cut at a non-dash site) continued from a
 *       small budget answers exactly what the held retry's own request answers (route, work, pass rows);
 *   (e) THE PAGE — the first ask carries `continueBudgetWork` (4× its budget) and the retry does not; a continued cut
 *       is the retry already spent (no second ask; the named failure lists both budgets); OFF, the request is today's;
 *   (f) SOLVE AHEAD — a continued answer plans no retry; a retry's request never carries `continueBudgetWork`.
 *
 * ── THE MUTATION LIST (measured; each row's reds, the rest green) ──
 *   m1 the mark fix removed (solverBot `withSolveDeadline`'s new arm)          -> (b) "asked: a SolverBotError …"
 *   m2 the continue allowed at `sword-dash`                                   -> (c) "a `sword-dash` trip …"
 *   m3 no `rebase` (the continued pass keeps the first ask's count)            -> (d)
 *   m4 the page does not count a continued answer as its retry               -> (e) "a continued cut …"
 *   m5 the retry request keeps `continueBudgetWork`                           -> (e) "a cut that did not continue …"
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { HELD_RETRY_CONTINUE, HELD_RETRY_CONTINUE_DEFAULT, withHeldRetryContinue } from './heldRetryContinue.js';
import { ANYTIME_PASSES, HIT_AVOID_PASS, createWorkClock, liveOf, passShouldStop, solveAnytime } from './jsRuntimeSolver.js';
import { SolverBotError, SolverRefusal, planSwordDash, withSolveDeadline } from './solverBot.js';
import { SOLVER_ENV_NAMES, pageSolverEnvSwitchOff } from './solverEnvChannel.js';
import { createAheadRetry } from './solveAheadRetry.js';
import { l39LevelSource } from './fidelityL39Shaft.js';
import { parseTape } from './tapeFormat.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';
import { loadTape } from './fixtures/index.js';
import { atlasLevelSource } from './levelSource.js';
import { createJsRuntime } from './jsRuntimeCore.js';
import { WALK_STATES } from './jsRuntimeWalker.js';
import { expiryFailure, SOLVE_RETRY_BUDGET_FACTOR } from './wasmPlayback.js';
import { DECLINE_IDLE_REASK } from './declineIdleReask.js';
import { BULB_SHOVE_COUNTS } from './bulbShove.js';
import { PIT_LANDING_PICK_COUNTS } from './pitLandingPick.js';

describe('(a) the switch', () => {
    it('ships ON, its env name is in the one table, and its wrapper restores the value, also on a throw', () => {
        expect(HELD_RETRY_CONTINUE_DEFAULT).toBe(true);
        expect(HELD_RETRY_CONTINUE.enabled).toBe(HELD_RETRY_CONTINUE_DEFAULT);
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_HELD_RETRY_CONTINUE');
        expect(withHeldRetryContinue(false, () => HELD_RETRY_CONTINUE.enabled)).toBe(false);
        expect(() => withHeldRetryContinue(false, () => { throw new Error('x'); })).toThrow('x');
        expect(HELD_RETRY_CONTINUE.enabled).toBe(true);
    });

    it('the page URL turns it off (the main thread has no `process`); another switch or no URL does not', () => {
        const at = (search) => ({ location: { search } });
        expect(pageSolverEnvSwitchOff('SEEDLING_HELD_RETRY_CONTINUE', at('?seedlingSolverEnv=SEEDLING_HELD_RETRY_CONTINUE=0'))).toBe(true);
        expect(pageSolverEnvSwitchOff('SEEDLING_HELD_RETRY_CONTINUE', at('?seedlingSolverEnv=SEEDLING_HIT_PLAN_RETRY=0'))).toBe(false);
        expect(pageSolverEnvSwitchOff('SEEDLING_HELD_RETRY_CONTINUE', at(''))).toBe(false);
    });
});

describe('(b) THE MARK — a solver error after a tripped deadline is the budget\'s', () => {
    const SOURCE = atlasLevelSource();
    const tape = loadTape('r9-solve-2');
    const run = () => createRunForStaging(stagingFromTape(tape), SOURCE);
    /** A deadline that trips at once (`planSwordDash` asks `sword-dash` before any work), then `thrown` is raised. */
    const tripThenThrow = (thrown, marksErrors = true) => {
        const r = run();
        try {
            withSolveDeadline({ shouldStop: Object.assign(() => true, { marksErrors }) }, () => {
                expect(planSwordDash(r, [{ x: r.state.x + 32, y: r.state.y }]).why).toBe('deadline');
                throw thrown;
            });
        } catch (e) {
            return e;
        }
        throw new Error('nothing was thrown');
    };

    it('asked: a SolverBotError carries the deadline; its message is unchanged', () => {
        const e = tripThenThrow(new SolverBotError('HAMMER_SAFETY (stub)', { code: 'stub' }));
        expect(e.deadline).toEqual({ tripped: true, first: 'sword-dash', sites: { 'sword-dash': 1 } });
        expect(e.message).toBe('HAMMER_SAFETY (stub)');
    });

    it('not asked: it leaves unmarked, as before the slice', () => {
        expect(tripThenThrow(new SolverBotError('HAMMER_SAFETY (stub)'), false).deadline).toBeUndefined();
    });

    it('a SolverRefusal is marked as it always was; an inner mark stands; a plain Error and an untripped deadline get none', () => {
        const refusal = tripThenThrow(new SolverRefusal('no corridor (stub)'));
        expect(refusal.deadline.first).toBe('sword-dash');
        expect(refusal.message).toMatch(/^no corridor \(stub\) ⏱ DEADLINE:/);
        const inner = new SolverBotError('inner (stub)');
        inner.deadline = { tripped: true, first: 'walk', sites: { walk: 1 } };
        expect(tripThenThrow(inner).deadline.first).toBe('walk');
        expect(tripThenThrow(new Error('plain')).deadline).toBeUndefined();
        let untripped = null;
        try { withSolveDeadline({ shouldStop: Object.assign(() => false, { marksErrors: true }) }, () => { throw new SolverBotError('x'); }); } catch (e) { untripped = e; }
        expect(untripped.deadline).toBeUndefined();
    });
});

describe('(c) `passShouldStop`\'s `extend`', () => {
    const dashless = ANYTIME_PASSES[0];
    const ask = (stop, site, n) => Array.from({ length: n }, () => stop(site));

    it('asked once, at the ask that would trip; a number is the budget from there, on the rebased count', () => {
        const work = createWorkClock();
        const limit = {};
        const asked = [];
        const extend = (site) => { asked.push([site, work.units]); work.rebase(2); return 10; };
        const stop = passShouldStop(dashless, { budgetWork: 3, work, limit, extend });
        expect(ask(stop, 'walk', 3)).toEqual([false, false, false]);
        expect(stop('time')).toBe(false); // ask 4 > 3: extended, counted again as ask 2 of 10
        expect(asked).toEqual([['time', 4]]);
        expect(ask(stop, 'walk', 8)).toEqual(Array(8).fill(false));
        expect(stop('walk')).toBe(true);
        expect(limit).toEqual({ first: 'budget' });
        expect(asked).toHaveLength(1);
        expect(stop.unitsLeft()).toBe(0);
    });

    it('a `null` answer trips as before, and is never asked again', () => {
        const work = createWorkClock();
        const limit = {};
        let asked = 0;
        const stop = passShouldStop(dashless, { budgetWork: 2, work, limit, extend: () => { asked += 1; return null; } });
        expect([...ask(stop, 'walk', 2), stop('sword-dash'), stop('walk')]).toEqual([false, false, true, true]);
        expect([asked, limit.first]).toEqual([1, 'budget']);
    });

    it('no `extend`: the rule exactly', () => {
        const work = createWorkClock();
        const stop = passShouldStop(dashless, { budgetWork: 2, work, limit: {} });
        expect(ask(stop, 'walk', 3)).toEqual([false, false, true]);
    });
});

describe('(d) THE EQUIVALENCE — a continued attempt answers what the held retry\'s request answers', () => {
    // `HIT_AVOID_PASS` (ON) asks the cheapest pass again after the ladder; held OFF so the rows compare pass for pass
    let was;
    beforeAll(() => { was = HIT_AVOID_PASS.enabled; HIT_AVOID_PASS.enabled = false; });
    afterAll(() => { HIT_AVOID_PASS.enabled = was; });

    it('L39\'s walk request: cut in its dashless pass at a small budget, continued to 4× = the 4× request from the start', async () => {
        const FIX = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', 'l39hit', 'l39hit-walk-seam30036.json'), 'utf8'));
        const base = await l39LevelSource('delivered');
        const levels = (n) => (n === 39 ? FIX.l39Record : base(n));
        const staging = { ...stagingFromTape(parseTape(JSON.stringify(FIX.tape))), equips: [] };
        const request = { staging, perTick: [], live: liveOf(createRunForStaging(staging, levels, { scratchPersistence: true })),
            levelSource: levels, solverGoal: { kind: 'collect-placement', placement: { x: 72, y: 40 } }, name: 'wasm-location-39',
            scratchPersistence: true, equips: null, upgradeWindowWork: 85 };
        const small = 40;
        const big = small * SOLVE_RETRY_BUDGET_FACTOR;
        const cut = solveAnytime({ ...request, budgetWork: small }, { passes: ANYTIME_PASSES });
        expect(cut.ok).toBe(false);
        expect(cut.passes[0]).toMatchObject({ pass: 'dashless', limit: 'budget' });
        expect(cut.passes[0].deadline).not.toBe('sword-dash');
        const retry = solveAnytime({ ...request, budgetWork: big }, { passes: ANYTIME_PASSES });
        const continued = solveAnytime({ ...request, budgetWork: small, continueBudgetWork: big }, { passes: ANYTIME_PASSES });
        expect(continued.continued).toEqual({ pass: 'dashless', site: cut.passes[0].deadline, kept: small, budget: big });
        const same = (a) => ({ ok: a.ok, kind: a.kind ?? null, work: a.work, message: a.message ?? null,
            keys: a.ok ? a.plan.solution.map((k) => [...k].sort().join('+')) : null,
            rows: a.passes.map(({ ms: _ms, ...r }) => r) });
        expect(same(continued)).toEqual(same(retry));
        // OFF: the same request stops at its budget, as `cut`
        const off = withHeldRetryContinue(false, () => solveAnytime({ ...request, budgetWork: small, continueBudgetWork: big },
            { passes: ANYTIME_PASSES }));
        expect(off.continued).toBeUndefined();
        expect(same(off)).toEqual(same(cut));
        // THE SHARES: a rung share that ran out in this request before the trip (the bulb shove's pool, the pit siblings'
        // share) would stay that small in a continued pass: that trip does not continue, and the answer is the plain cut.
        // A count raised before the request does not count (the counts are module-wide).
        for (const [counts, key] of [[BULB_SHOVE_COUNTS, 'shareStops'], [PIT_LANDING_PICK_COUNTS, 'starved']]) {
            counts[key] += 1;
            let raised = false;
            const clock = () => { if (!raised) { raised = true; counts[key] += 1; } return 0; };
            const ran = solveAnytime({ ...request, budgetWork: small, continueBudgetWork: big }, { passes: ANYTIME_PASSES, clock });
            expect(raised).toBe(true);
            expect(ran.continued).toBeUndefined();
            expect(same(ran)).toEqual(same(cut));
        }
    }, 300_000);
});

/* ── (e) the page: a scripted service, as `jsRuntimeHeldRetry.test.js` (the policy chooses the requests, never the answers) */
const MAP = JSON.parse(readFileSync(new URL('../flashPanel/atlases/seedling-map.json', import.meta.url), 'utf8'));
const DOOR = { kind: 'exit', level: 86, tiles: [[3, 4]], name: 'stub door' };
const cutRefusal = (extra = {}) => () => ({ ok: false, kind: 'refusal', message: 'dashless: no corridor (stub)', pass: 'dashless',
    passes: [{ pass: 'dashless', ok: false, kind: 'refusal', limit: 'budget', deadline: 'walk' }],
    deadline: { tripped: true, first: 'walk' }, ...extra });
const continuedCut = cutRefusal({ continued: { pass: 'dashless', site: 'walk', kept: 640, budget: 2560 } });
function scripted(script) {
    const asked = [];
    return { asked, kind: 'stub', warm() {}, dispose() {},
        start(request, { attempt } = {}) {
            asked.push({ request: { ...request, perTick: [...request.perTick] }, attempt });
            const result = script[Math.min(asked.length - 1, script.length - 1)](request);
            const answered = (result.passes ?? []).findIndex((r) => r.limit === 'budget');
            return { settled: true, started: true, result, answered: answered === -1 ? (result.passes ?? []).length : answered,
                passes: result.passes ?? [], cancel() {} };
        } };
}
function walkTheDoor(service) {
    const rt = createJsRuntime({ solveService: service });
    rt.setVanilla(MAP);
    rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [86, 48, 48] }]);
    rt.tick();
    rt.playback.setSolverWalk(true);
    rt.playback.walkTo(DOOR);
    rt.playback.play();
    for (let i = 0; i < 10; i += 1) rt.tick();
    return rt;
}

describe('(e) THE PAGE', () => {
    // a refusal's OWN outcome, at once (ON, the default, it comes after the idle re-asks: `declineIdleReask.test.js`)
    let reask;
    beforeAll(() => { reask = DECLINE_IDLE_REASK.enabled; DECLINE_IDLE_REASK.enabled = false; });
    afterAll(() => { DECLINE_IDLE_REASK.enabled = reask; });

    it('a continued cut is the retry already spent: no second ask, and the named failure lists both budgets', () => {
        const service = scripted([continuedCut]);
        const rt = walkTheDoor(service);
        expect(service.asked).toHaveLength(1);
        expect(service.asked[0].request.continueBudgetWork).toBe(640 * SOLVE_RETRY_BUDGET_FACTOR);
        expect(rt.playback.state).toBe(WALK_STATES.FAILED);
        expect(rt.playback.reason).toBe(expiryFailure({ goal: { ...DOOR }, budgets: [640, 2560], refusal: continuedCut() }));
        expect(rt.playback.solverStats).toMatchObject({ retries: 0, continues: 1, expiries: 1 });
    });

    it('a cut that did not continue (e.g. a `sword-dash` trip) takes the held retry, whose request drops `continueBudgetWork`', () => {
        const service = scripted([cutRefusal(), cutRefusal()]);
        walkTheDoor(service);
        expect(service.asked).toHaveLength(2);
        const [a0, a1] = service.asked.map((a) => a.request);
        expect(a0.continueBudgetWork).toBe(2560);
        expect('continueBudgetWork' in a1).toBe(false);
        expect(a1.budgetWork).toBe(2560);
    });

    it('OFF: the first ask carries no `continueBudgetWork` (today\'s request)', () => withHeldRetryContinue(false, () => {
        const service = scripted([cutRefusal(), cutRefusal()]);
        walkTheDoor(service);
        expect('continueBudgetWork' in service.asked[0].request).toBe(false);
    }));
});

describe('(f) SOLVE AHEAD', () => {
    const request = { budgetWork: 640, continueBudgetWork: 2560 };
    it('a continued answer plans no retry; a plain cut\'s retry request drops `continueBudgetWork`', () => {
        const retry = createAheadRetry();
        expect(retry.plan(request, { result: continuedCut(), answered: 0 })).toBeNull();
        const planned = retry.plan(request, { result: cutRefusal()(), answered: 0 });
        expect(planned.request).toEqual({ budgetWork: 2560, passes: ANYTIME_PASSES });
    });
});
