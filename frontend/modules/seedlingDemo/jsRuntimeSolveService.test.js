/**
 * jsRuntimeSolveService — the solver mode's WORKER and BUDGET (solver-walk
 * S2; plan `seedling-js-solver-walk-plan.md` §3 S2).
 *
 * The worker rows run the REAL worker entry (`jsRuntimeSolveWorker.js`)
 * through node's `worker_threads` with a `self` shim — every request and
 * answer is structured-cloned exactly as a browser Worker would clone it.
 * Each witness is driven the way the page drives the runtime: `tick()` once
 * per page tick, and while a solve is in flight the tick is HELD (`{solving}`)
 * and the page simply ticks again later.
 *
 * ── THE MUTATION LIST (run during development, each row's catcher named) ──
 *
 *   m1 the hold is dropped (the core steps the run while the worker thinks)
 *        -> '… worker round-trip ≡ the in-place solve …' reds (the plan is
 *           refuted as stale every time, or the tape differs)
 *   m2 the backstop is never checked
 *        -> 'the BACKSTOP …' reds (times out)
 *   d2 the backstop PLAYS the plan in hand instead of failing
 *        -> 'the BACKSTOP never plays the plan in hand …' reds
 *   m3 a stale answer is played (no run / session check at arrival)
 *        -> 'a re-boot while the worker thinks …' reds
 *   m4 no retry after a decline
 *        -> 'decline → retry → SOLVED on the L6 W=71 leg' reds
 *   f3 (FALLBACK HONESTY) the decline cut to its first line again (`jsRuntimeSolver.take`)
 *        -> 'a refusal the worker answered is the decline said, WHOLE' reds
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker as NodeWorker } from 'node:worker_threads';

import { createJsRuntime } from './jsRuntimeCore.js';
import { clockText, createRuntimeWalker, holdNote, limitText, WALK_STATES } from './jsRuntimeWalker.js';
import {
    ANYTIME_PASSES, createInPlaceSolveService, liveOf, runDigest, SOLVE_BACKSTOP_MS, SOLVER_RETRY_AFTER_TICKS, SOLVER_RETRY_MAX,
    SOLVER_UPGRADE_WINDOW_WORK,
} from './jsRuntimeSolver.js';
import { indexLevels } from './atlasSource.js';
import { createWorkerSolveService } from './jsRuntimeSolveService.js';
import { returnKey, returnSpawnTable } from '../flashPanel/seedlingReturnSpawns.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const readJson = (rel) => JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));
const MAP = readJson('frontend/modules/flashPanel/atlases/seedling-map.json');
const PLAYTHROUGH = readJson('frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json').preset_sidecars['1'];
const KIT = ['hasSword', 'hasShield', 'hasFire', 'hasWand', 'canSwim', 'hasSpear', 'hasFeather', 'hasTorch', 'hasDarkSuit'];
const RETURNS = returnSpawnTable(MAP);
const SETTLED = [WALK_STATES.DONE, WALK_STATES.FAILED];
const ENTRY = new URL('./jsRuntimeSolveWorker.js', import.meta.url).href;

/** A browser-Worker-shaped adapter over `worker_threads`, running the real entry. */
function nodeWorker() {
    const w = new NodeWorker(`
        const { parentPort } = require('node:worker_threads');
        globalThis.self = {
            postMessage: (m) => parentPort.postMessage(m),
            set onmessage(fn) { parentPort.on('message', (data) => fn({ data })); },
        };
        import(${JSON.stringify(ENTRY)});
    `, { eval: true });
    const adapter = {
        onmessage: null, onerror: null, terminated: false,
        postMessage: (m) => w.postMessage(m),
        terminate: () => { adapter.terminated = true; w.terminate(); },
    };
    w.on('message', (data) => adapter.onmessage?.({ data }));
    w.on('error', (err) => adapter.onerror?.({ message: err.message }));
    return adapter;
}

const services = [];
function workerService() {
    const workers = [];
    const service = createWorkerSolveService({ createWorker: () => { const w = nodeWorker(); workers.push(w); return w; } });
    services.push(service);
    return { service, workers };
}
afterEach(() => { while (services.length) services.pop().dispose(); });

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** As `jsRuntimeSolver.test.js`'s `midRoom`: a live runtime walked W ticks by the J2 walker. */
function midRoom({ region, fromId, toId, walkTicks, kit = false, solveService = null, solverBudgetWork, solverBackstopMs, solverUpgradeWindowWork }) {
    const pl = PLAYTHROUGH[region].playable_payload;
    const from = pl.exits.find((e) => e.exit_id === fromId);
    const spawn = RETURNS.get(returnKey(pl.level, ...from.exit_tiles[0])) ?? from.entrance_spawn;
    const to = pl.exits.find((e) => e.exit_id === toId);
    const rt = createJsRuntime({ solveService, solverBudgetWork, solverBackstopMs, solverUpgradeWindowWork });
    rt.setVanilla(MAP);
    if (kit) rt.queueItems(KIT.map((p) => ({ class: 'Main', property: p, value: true })));
    rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [pl.level, spawn.x, spawn.y] }]);
    rt.tick();
    expect(rt.playback.walkTo({ kind: 'exit', level: pl.level, tiles: to.exit_tiles })).toEqual({ ok: true });
    rt.playback.play();
    for (let t = 0; t < walkTicks; t += 1) rt.tick();
    return rt;
}

/**
 * The page's clock, compressed: tick; a HELD tick (a solve in flight) yields
 * to the event loop first, as the page's next animation frame would.
 */
async function settleAsync(rt, { maxSteps = 3000, maxHolds = 20000, each = () => {} } = {}) {
    const crossings = [];
    let steps = 0;
    let holds = 0;
    while (steps < maxSteps && holds < maxHolds && !SETTLED.includes(rt.playback.state)) {
        const run0 = rt.run;
        const t0 = run0?.ticksCompleted;
        const out = rt.tick();
        if (out.solving) {
            holds += 1;
            // ⛔ The hold: the run did not step (a re-boot on the hold's queue drain is a NEW run).
            if (rt.run === run0) expect(rt.run.ticksCompleted).toBe(t0);
            await sleep(2);
            continue;
        }
        if (out.crossing) crossings.push(out.crossing);
        each(steps, out);
        steps += 1;
    }
    return { steps, holds, crossings };
}

function settleSync(rt, maxSteps = 3000) {
    const crossings = [];
    for (let t = 0; t < maxSteps && !SETTLED.includes(rt.playback.state); t += 1) {
        const out = rt.tick();
        if (out.crossing) crossings.push(out.crossing);
    }
    return { crossings };
}

const WITNESSES = [
    { name: 'L6 bare (bait — ENEMIES), 150 walker ticks in', region: 'level_6', fromId: 'in_L5_48_112', toId: 'out_stairsup_224_32', walkTicks: 150, to: 7, verbs: ['bait'] },
    { name: 'L4 kit (hold + shove), 40 walker ticks in', region: 'level_4', fromId: 'in_L3_128_48', toId: 'out_stairsdown_64_16', walkTicks: 40, kit: true, to: 5, verbs: ['hold', 'shove'] },
    { name: 'L12 (the solver\'s walk), 120 walker ticks in', region: 'level_12__r0c19', fromId: 'out_teleporter_304_0', toId: 'out_teleporter_168_368', walkTicks: 120, to: 36, verbs: ['walk'] },
];

describe('jsRuntimeSolveService — the worker round-trip ≡ the in-place (S1) solve', () => {
    for (const w of WITNESSES) {
        it(`${w.name}: same keys, same end digest, the room HELD while the worker thinks`, async () => {
            const sync = midRoom(w);
            sync.playback.setSolverWalk(true);
            const syncOut = settleSync(sync);
            expect(sync.playback.state).toBe(WALK_STATES.DONE);

            const { service, workers } = workerService();
            // ⛓ RETRY ATTEMPT — what the JS page's solver TELLS the service: each start is attempt 0 at its budget
            const told = [];
            const realStart = service.start;
            service.start = (request, opts) => { told.push(opts?.attempt); return realStart(request, opts); };
            // ⛔ Not a budget row: equivalence is asked with the work budget out of the way.
            const rt = midRoom({ ...w, solveService: service, solverBudgetWork: 1e9, solverUpgradeWindowWork: 0 });
            rt.playback.setSolverWalk(true);
            expect(workers.length).toBe(1); // warmed when the mode came on
            const before = rt.run.ticksCompleted;
            const reasons = new Set();
            rt.playback.onWalk(() => { if (rt.playback.reason) reasons.add(rt.playback.reason); });
            const out = await settleAsync(rt);
            const s = rt.playback.solverStats;
            expect(`${rt.playback.state} ${rt.playback.reason ?? ''}`).toBe(`${WALK_STATES.DONE} `);
            expect(out.holds).toBeGreaterThan(0);
            // ⛓ SHOW THE HOLD — re-pinned (was `solving… (budget 1000000000 work units)`): elapsed · limit · budget
            expect([...reasons].some((r) => /^solving… \d+:\d\d · limit 5:00 · budget 1000000000 work units$/.test(r))).toBe(true);
            expect(s).toMatchObject({ solves: 1, refutations: 0, declines: 0, expiries: 0, stale: 0 });
            expect(told).toEqual([{ retry: 0, budgets: [1e9] }]);
            expect(s.lastSolve.where).toBe('worker');
            expect(s.lastSolve.verbs).toEqual(expect.arrayContaining(w.verbs));
            expect(s.played).toBe(s.lastSolve.keys);
            expect(out.crossings).toEqual(syncOut.crossings);
            expect(out.crossings).toEqual([expect.objectContaining({ to: w.to })]);
            // Same keys: the whole session tape, tick for tick; same end digest.
            expect(rt.session.perTick.map((h) => [...h].sort())).toEqual(sync.session.perTick.map((h) => [...h].sort()));
            expect(runDigest(rt.run)).toBe(runDigest(sync.run));
            expect(rt.run.ticksCompleted - before).toBe(s.lastSolve.keys);
            expect(sync.playback.solverStats.lastSolve.keys).toBe(s.lastSolve.keys);
            expect(rt.halted).toBeNull();
        }, 120000);
    }
});

/** The `cause` of each FAILED walk of `rt` from here on (null: none): what the Loops panel says hangs on it. */
const failCauses = (rt) => {
    const causes = [];
    rt.playback.onWalk((e) => { if (e.state === WALK_STATES.FAILED) causes.push(e.cause ?? null); });
    return causes;
};

describe('jsRuntimeSolveService — the budget, the retry, and no stale plan', () => {
    // ⛓ seedling-js-held-retry — RE-RECORDED (the reason: the JS page now runs the wasm page's held-retry policy). Before it,
    // this cut refusal was a DECLINE and the walker walked the goal; now the cut is asked ONCE more at 4× (1 → 4 units,
    // the room held) and the second cut FAILS the goal by `expiryFailure`'s name — never walked, never terminated.
    it('a solve that runs out of its WORK budget twice (the held retry at 4×) FAILS BY NAME (the ⏱ clause) — the worker answered, nothing was terminated, the walker does not walk it', async () => {
        // L4 kit: its shove is REQUIRED, so the block-route search consults the hook; a 1-unit budget trips it in
        // both passes (the full pass has no plan in hand), and the answer is a refusal by name; 4 units trip it again.
        const { service, workers } = workerService();
        const rt = midRoom({ ...WITNESSES[1], solveService: service, solverBudgetWork: 1 });
        expect(rt.playback.solverBudgetWork).toBe(1);
        rt.playback.setSolverWalk(true);
        const causes = failCauses(rt);
        const t0 = Date.now();
        while (rt.playback.state !== WALK_STATES.FAILED && Date.now() - t0 < 60000) {
            rt.tick();
            await sleep(5);
        }
        expect(causes).toEqual(['noWay']);
        const s = rt.playback.solverStats;
        // ⛓ seedling-held-retry-continue (ON): the first ask's `walk` trip runs on into its retry (4 units) in the same
        // answer, which is cut again: ONE cut answer, counted as the retry (`continues`), no second ask
        expect(s).toMatchObject({ solves: 0, declines: 0, expiries: 1, retries: 0, continues: 1, played: 0, backstops: 0, fallbacks: [] });
        expect(rt.playback.state).toBe(WALK_STATES.FAILED);
        // ⛓ RECALIBRATE — the WORKER asks the fine sites too: the first trip is the core `walk` site; the failure names
        // both budgets, then the refusal (`wasmPlayback.expiryFailure`, the wasm page's own words).
        expect(rt.playback.reason).toMatch(/^the solver ran out of 1, then 4 work units on its held retry on exit in level 4: .*⏱ DEADLINE/s);
        expect(rt.playback.reason).toMatch(/was reached at the `walk` site/);
        expect(s.lastSolve ?? null).toBeNull();
        expect(workers[0].terminated).toBe(false);
        expect(service.stats).toMatchObject({ terminated: 0 });
        // The walker does NOT walk it: the goal has failed, the run stands.
        const plans = rt.playback.stats.plans; // the 40 walker ticks before the solver was switched on planned
        const driven = rt.playback.stats.driven;
        for (let t = 0; t < 10; t += 1) rt.tick();
        expect(rt.playback.stats.plans).toBe(plans);
        expect(rt.playback.stats.driven).toBe(driven);
        expect(rt.playback.solving).toBe(false);
    }, 90000);

    it(`the BACKSTOP (default ${SOLVE_BACKSTOP_MS} ms): a solve past it is TERMINATED and the goal FAILS BY NAME — never walked, never played`, async () => {
        // ⛓ DETERMINISTIC — a worker double that says `started` and never answers: the solve is past the backstop on
        // every box at any solver speed (a real L12 solve stopped outlasting 300 ms once the solver got faster).
        const workers = [];
        const service = createWorkerSolveService({ createWorker: () => {
            const w = { onmessage: null, onerror: null, terminated: false, posted: [],
                postMessage(m) { w.posted.push(m); if (m.type === 'solve') setTimeout(() => w.onmessage?.({ data: { type: 'started', id: m.id } }), 0); },
                terminate() { w.terminated = true; } };
            workers.push(w);
            return w;
        } });
        services.push(service);
        const rt = midRoom({ ...WITNESSES[2], walkTicks: 0, solveService: service, solverBudgetWork: 1e9, solverBackstopMs: 300 });
        expect(rt.playback.solverBackstopMs).toBe(300);
        rt.playback.setSolverWalk(true);
        const causes = failCauses(rt);
        const t0 = Date.now();
        while (rt.playback.state !== WALK_STATES.FAILED && Date.now() - t0 < 30000) {
            rt.tick();
            await sleep(5);
        }
        const s = rt.playback.solverStats;
        expect(rt.playback.state).toBe(WALK_STATES.FAILED);
        expect(s).toMatchObject({ solves: 0, declines: 0, played: 0, backstops: 1 });
        expect(causes).toEqual(['noWay']);
        expect(rt.playback.reason).toMatch(/the solve exceeded the backstop on this machine \(0\.3 s\) on reach-exit in level 12 \(terminated; the solve's own budget is 1000000000 work units\)/);
        expect(workers[0].posted.map((m) => m.type)).toEqual(['solve']); // the real request went out, unanswered
        expect(workers[0].terminated).toBe(true);
    }, 60000);

    it('decline → retry → SOLVED on the L6 W=71 leg (each retry named)', async () => {
        const { service: real } = workerService();
        // ⛓ W=71, not §1.6's W=60: swim R4 (the i-frame preview carries facing +
        // recovery) made the solver SOLVE from W=60. Swept at R4 (W 0–240): W=71
        // is the danger-map decline this row needs. (W=70 declines on a solver
        // stack overflow — reported to the swim arc; not a witness.)
        // ⛓ FALLBACK HONESTY (R1) — that real decline names a PRICED DANGER, which now FAILS the goal at once
        // (`jsRuntimeSolver.test.js`'s L6 W=71 row). The retry policy is for every OTHER decline, so the FIRST answer
        // here is the same refusal with no obstacle (a deadline's shape); every later solve is the real worker's.
        let asks = 0;
        const service = { kind: real.kind, warm: (...a) => real.warm?.(...a), dispose: () => real.dispose(),
            start(request, opts) {
                asks += 1;
                if (asks > 1) return real.start(request, opts);
                return { settled: true, started: true, provisional: null, answered: 0, passes: [], cancel() {},
                    result: { ok: false, kind: 'refusal', message: 'solverBot(js-runtime-L6-exit) reach-exit (224,32)->L7: the danger map forbids it (no obstacle named)' } };
            } };
        const rt = midRoom({ ...WITNESSES[0], walkTicks: 71, solveService: service });
        rt.playback.setSolverWalk(true);
        const out = await settleAsync(rt);
        const s = rt.playback.solverStats;
        const w = rt.playback.stats;
        expect(rt.playback.state).toBe(WALK_STATES.DONE);
        expect(out.crossings).toEqual([expect.objectContaining({ from: 6, to: 7 })]);
        expect(s.declines).toBe(1);
        expect(s.solves).toBe(1);
        expect(s.lastDecline).toMatch(/reach-exit \(224,32\)->L7: the danger map forbids/);
        expect(w.retries).toBe(1);
        expect(w.retryLog).toEqual([expect.objectContaining({ n: 1, after: expect.stringMatching(/^(a death|a crossing|\d+ walked tick\(s\))$/) })]);
        expect(rt.events.filter((e) => e.type === 'walk').map((e) => e.message))
            .toEqual(expect.arrayContaining([expect.stringContaining('asking the solver again (retry 1/3, after ')]));
        expect(s.played).toBe(s.lastSolve.keys);
    }, 120000);

    it('a re-boot while the worker thinks: the answer is STALE — refuted, never played — and the goal re-solves', async () => {
        const { service } = workerService();
        const rt = midRoom({ ...WITNESSES[0], solveService: service });
        rt.playback.setSolverWalk(true);
        const firstRun = rt.run;
        rt.tick();
        expect(rt.playback.solving).toBe(true);
        // A re-boot lands mid-solve: the core re-boots the room on the next tick (the hold drains the queue).
        // ⛓ seedling-js-item-live-delivery — restated from "a host item flag lands mid-solve": an item is written into
        // the live run now and re-boots nothing; the RE2 restore is the one reboot in place left.
        expect(rt.restoreSave(rt.exportSave())).toEqual({ ok: true });
        const out = await settleAsync(rt);
        const s = rt.playback.solverStats;
        expect(rt.run).not.toBe(firstRun);
        expect(rt.playback.state).toBe(WALK_STATES.DONE);
        expect(out.crossings).toEqual([expect.objectContaining({ from: 6, to: 7 })]);
        expect(s).toMatchObject({ stale: 1, refutations: 1, solves: 1 });
        expect(s.lastRefutation).toBe('the run was re-booted while the solver thought (an item flag or a host teleport) '
            + '— its answer is stale');
        expect(rt.events.filter((e) => e.type === 'solver').map((e) => e.solver)).toEqual(['solving', 'refuted', 'solving', 'solved']);
        // Only the plan solved on the CURRENT run was played.
        expect(s.played).toBe(s.lastSolve.keys);
        expect(rt.run.ticksCompleted).toBe(s.lastSolve.keys + s.lastSolve.prefix);
    }, 120000);

    it('switching the mode off (or a new goal) mid-solve TERMINATES the worker; nothing of it is ever played', async () => {
        const { service, workers } = workerService();
        const rt = midRoom({ ...WITNESSES[2], walkTicks: 0, solveService: service });
        rt.playback.setSolverWalk(true);
        rt.tick();
        await sleep(50);
        rt.tick();
        expect(rt.playback.solving).toBe(true);
        rt.playback.setSolverWalk(false);
        expect(rt.playback.solving).toBe(false);
        expect(workers[0].terminated).toBe(true);
        const ticks = rt.run.ticksCompleted;
        for (let t = 0; t < 30; t += 1) rt.tick();
        expect(rt.run.ticksCompleted).toBe(ticks + 30);
        expect(rt.playback.solverStats).toMatchObject({ solves: 0, played: 0 });
        // A new goal mid-solve: the same.
        rt.playback.setSolverWalk(true);
        rt.tick();
        expect(rt.playback.solving).toBe(true);
        rt.playback.walkTo(rt.playback.goal);
        expect(rt.playback.solving).toBe(false);
        expect(workers.filter((w) => w.terminated).length).toBe(workers.length);
        await sleep(100);
        expect(rt.playback.solverStats).toMatchObject({ solves: 0, played: 0 });
    }, 60000);
});

describe('the decline-retry policy, unit (a scripted solver)', () => {
    // A real room (the vanilla first frame, level 0) — the walker plans over it; nothing steps it.
    const rt0 = createJsRuntime();
    rt0.setVanilla(MAP);
    const run = rt0.run;
    const GOAL = { kind: 'location', level: 0, tag: 3 };
    function scripted(answers) {
        const asked = [];
        return {
            asked, enabled: true, budgetWork: 400,
            keysFor() { asked.push(run.state.x); return answers.shift() ?? { declined: 'still no' }; },
            clear() {}, cancel() {},
        };
    }
    const walkerWith = (solver, opts) => createRuntimeWalker({ solver, apItemOf: () => null, isCollected: () => false,
        locationPointOf: () => ({ x: run.state.x + 64, y: run.state.y }) }, opts);

    it(`asks again after ${SOLVER_RETRY_AFTER_TICKS} walked ticks, at most ${SOLVER_RETRY_MAX} times, each retry named`, () => {
        const solver = scripted([]);
        const w = walkerWith(solver);
        w.setGoal(GOAL);
        w.play();
        for (let t = 0; t < SOLVER_RETRY_AFTER_TICKS * (SOLVER_RETRY_MAX + 2); t += 1) w.heldFor(run);
        expect(solver.asked.length).toBe(1 + SOLVER_RETRY_MAX);
        expect(w.stats.retryLog.map((r) => r.after)).toEqual(Array(SOLVER_RETRY_MAX).fill(`${SOLVER_RETRY_AFTER_TICKS} walked tick(s)`));
        expect(w.reason).toBe(`the solver declined — still no; walking instead (after ${SOLVER_RETRY_MAX} retries)`);
    });

    it('a death or a crossing triggers the retry at once', () => {
        const solver = scripted([]);
        const w = walkerWith(solver);
        w.setGoal(GOAL);
        w.play();
        w.heldFor(run);
        w.heldFor(run);
        w.observe({ death: 'enemy' });
        w.heldFor(run);
        w.observe({ crossing: { from: 2, to: 0 } });
        w.heldFor(run);
        expect(w.stats.retryLog.map((r) => r.after)).toEqual(['a death', 'a crossing']);
    });

    it('{solving} holds the tick: no keys, the give-up clock does not run, "solving…" in the status', () => {
        const solver = scripted([{ solving: true }, { solving: true }, { held: new Set(['right']) }]);
        const w = walkerWith(solver);
        w.setGoal(GOAL);
        w.play();
        expect(w.heldFor(run)).toBeNull();
        expect(w.solverHolding).toBe(true);
        // ⛓ SHOW THE HOLD — re-pinned (was `solving… (budget 400 work units)`): a solver with no `hold` reads — and no limit clause
        expect(w.reason).toBe('solving… — · budget 400 work units');
        expect(w.describe()).toContain('solving…');
        expect(w.heldFor(run)).toBeNull();
        expect(w.stats.driven).toBe(0);
        expect([...w.heldFor(run)]).toEqual(['right']);
        expect(w.solverHolding).toBe(false);
        expect(w.reason).toBeNull();
        expect(w.stats.driven).toBe(1);
    });

    it('⛓ SHOW THE HOLD — the held status: elapsed m:ss and the limit from `solver.hold`, ticking once a second, the ticks flagged', () => {
        let hold = { elapsedMs: 0, limitMs: SOLVE_BACKSTOP_MS };
        const solver = { ...scripted(Array(6).fill({ solving: true })), get hold() { return hold; } };
        const events = [];
        const w = createRuntimeWalker({ solver, apItemOf: () => null, isCollected: () => false, onEvent: (e) => events.push(e),
            locationPointOf: () => ({ x: run.state.x + 64, y: run.state.y }) });
        w.setGoal(GOAL);
        w.play();
        const solverNotes = () => events.filter((e) => e.type === 'solver');
        w.heldFor(run);
        expect(w.reason).toBe('solving… 0:00 · limit 5:00 · budget 400 work units');
        hold = { elapsedMs: 900, limitMs: SOLVE_BACKSTOP_MS };
        w.heldFor(run); // the same second: no new note
        hold = { elapsedMs: 112400, limitMs: SOLVE_BACKSTOP_MS };
        w.heldFor(run);
        expect(w.reason).toBe('solving… 1:52 · limit 5:00 · budget 400 work units');
        hold = { elapsedMs: 113000, limitMs: 0 };    // the backstop turned OFF mid-hold: never a stale 5:00
        w.heldFor(run);
        expect(w.reason).toBe('solving… 1:53 · no limit · budget 400 work units');
        expect(solverNotes().map((e) => [e.message, e.holdTick, e.hold])).toEqual([
            ['solving… 0:00 · limit 5:00 · budget 400 work units', false, { elapsedMs: 0, limitMs: SOLVE_BACKSTOP_MS, budgetWork: 400 }],
            ['solving… 1:52 · limit 5:00 · budget 400 work units', true, { elapsedMs: 112400, limitMs: SOLVE_BACKSTOP_MS, budgetWork: 400 }],
            ['solving… 1:53 · no limit · budget 400 work units', true, { elapsedMs: 113000, limitMs: 0, budgetWork: 400 }],
        ]);
        expect(w.stats.driven).toBe(0);
    });

    it('⛓ SHOW THE HOLD — the formatters: m:ss, the limit (OFF = no limit), the note', () => {
        expect([0, 999, 1000, 59999, 60000, 112000, 300000, 3600000 + 5000].map(clockText))
            .toEqual(['0:00', '0:00', '0:01', '0:59', '1:00', '1:52', '5:00', '60:05']);
        expect([null, undefined, NaN].map(clockText)).toEqual(['—', '—', '—']);
        expect([SOLVE_BACKSTOP_MS, 90000, 0, null].map(limitText)).toEqual(['limit 5:00', 'limit 1:30', 'no limit', null]);
        expect(holdNote({ elapsedMs: 112000, limitMs: SOLVE_BACKSTOP_MS }, 640)).toBe('solving… 1:52 · limit 5:00 · budget 640 work units');
        expect(holdNote({ elapsedMs: null, limitMs: 0 }, 0)).toBe('solving… — · no limit · budget 0 work units');
    });

    it('the in-place service is S1: settled at once', () => {
        expect(createInPlaceSolveService().kind).toBe('in-place');
    });
});

describe('⛓ ANYTIME — the worker posts each pass; the page plays the provisional plan at the budget', () => {
    const KIT_SRC = indexLevels(MAP);
    /** L11's chest from (32,16) with the kit (slice `seedling-js-l16-budget`'s census leg): dashless 180 t, full 160 t. */
    function l11ChestKit() {
        const rt = createJsRuntime();
        rt.setVanilla(MAP);
        rt.queueItems(KIT.map((p) => ({ class: 'Main', property: p, value: true })));
        rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [11, 32, 16] }]);
        rt.tick();
        const s = rt.session;
        return { staging: s.staging, perTick: s.perTick, live: liveOf(rt.run), name: 'anytime-worker-L11',
            solverGoal: { kind: 'collect-placement', placement: { x: 32, y: 48 } }, scratchPersistence: rt.run.scratchPersistence === true,
            source: { records: KIT_SRC } };
    }

    it('the REAL worker: the dashless plan lands first as the PROVISIONAL answer, then the full plan (fewer ticks) settles', async () => {
        const { service } = workerService();
        const h = service.start(l11ChestKit());
        let firstProvisional = null;
        const t0 = Date.now();
        while (!h.settled && Date.now() - t0 < 60000) {
            if (!firstProvisional && h.provisional) firstProvisional = { pass: h.provisional.pass, ticks: h.provisional.plan.solution.length, settled: h.settled };
            await sleep(2);
        }
        expect(firstProvisional).toEqual({ pass: 'dashless', ticks: 180, settled: false });
        expect(h.passes).toEqual([{ pass: 'dashless', ok: true, kind: null }, { pass: 'full', ok: true, kind: null }]);
        expect(h.result.ok).toBe(true);
        expect(h.result.plan.pass).toBe('full');
        expect(h.result.plan.solution.length).toBe(160);
        // structured-cloned across the boundary: still Sets and a Map
        expect(h.result.plan.solution[0]).toBeInstanceOf(Set);
        expect(h.provisional.plan.equipsAt).toBeInstanceOf(Map);
    }, 90000);

    /** A service whose solve never settles, with `provisional(request)` as the pass that already landed. */
    function stuckWith(provisional) {
        const inPlace = createInPlaceSolveService();
        const made = [];
        return {
            made, kind: 'stuck', warm() {}, dispose() {},
            start(request) {
                const p = provisional(request, inPlace);
                const h = { settled: false, started: true, result: null, provisional: p, answered: p ? 1 : 0, passes: [],
                    cancel() { h.settled = true; h.cancelled = true; } };
                made.push(h);
                return h;
            },
        };
    }

    /** A service that settles at once with `answer(request, inPlace)` (a worker's settled result). */
    function settledWith(answer) {
        const inPlace = createInPlaceSolveService();
        return { kind: 'scripted', warm() {}, dispose() {},
            start(request) { return { settled: true, started: true, result: answer(request, inPlace), provisional: null, answered: 0, passes: [], cancel() {} }; } };
    }

    it('a later pass CUT at the work budget: the page PLAYS the earlier pass\'s plan the worker answered — named `expired`, and it crosses (L6 bait)', async () => {
        const service = settledWith((request, inPlace) => {
            const r = inPlace.start({ ...request, levelSource: undefined, passes: [ANYTIME_PASSES[0]] }).result;
            const passes = [...r.passes, { pass: 'full', ok: false, kind: 'refusal', ticks: null, deadline: 'sword-dash', limit: 'budget' }];
            return { ...r, passes, plan: { ...r.plan, passes } };
        });
        const rt = midRoom({ ...WITNESSES[0], walkTicks: 150, solveService: service });
        rt.playback.setSolverWalk(true);
        const out = await settleAsync(rt);
        const s = rt.playback.solverStats;
        expect(rt.playback.state).toBe(WALK_STATES.DONE);
        expect(out.crossings).toEqual([expect.objectContaining({ from: 6, to: 7 })]);
        expect(s).toMatchObject({ solves: 1, declines: 0, expiries: 1, provisionalPlays: 1, backstops: 0 });
        expect(s.lastSolve).toMatchObject({ pass: 'dashless', expired: true });
        expect(rt.events.map((e) => e.message)).toEqual(expect.arrayContaining([
            expect.stringMatching(/solved reach-exit in level 6: .*; pass dashless, full stopped at its deadline \(sword-dash\), the later pass ran out of its work budget\)/),
        ]));
    }, 120000);

    it('the BACKSTOP never plays the plan in hand: a provisional dashless plan and a stuck later pass → the goal FAILS by name, 0 keys played', async () => {
        const inPlace = createInPlaceSolveService();
        const made = [];
        const service = { kind: 'stuck', warm() {}, dispose() {},
            start(request) {
                const p = inPlace.start({ ...request, levelSource: undefined, passes: [ANYTIME_PASSES[0]] }).result;
                const h = { settled: false, started: true, result: null, provisional: p, answered: 1, passes: [],
                    cancel() { h.settled = true; h.cancelled = true; } };
                made.push(h);
                return h;
            } };
        const rt = midRoom({ ...WITNESSES[0], walkTicks: 150, solveService: service, solverBackstopMs: 1 });
        rt.playback.setSolverWalk(true);
        for (let i = 0; i < 200 && rt.playback.state !== WALK_STATES.FAILED; i += 1) { rt.tick(); await sleep(2); }
        const s = rt.playback.solverStats;
        expect(rt.playback.state).toBe(WALK_STATES.FAILED);
        expect(rt.playback.reason).toMatch(/the solve exceeded the backstop on this machine/);
        expect(s).toMatchObject({ solves: 0, played: 0, provisionalPlays: 0, backstops: 1 });
        expect(made[0].cancelled).toBe(true);
    }, 120000);

    it('a refusal the worker answered is the decline said, WHOLE (every line reaches the status)', async () => {
        const declined = { ok: false, kind: 'refusal', pass: 'dashless', message: 'the danger map forbids it\nsecond line' };
        const rt = midRoom({ ...WITNESSES[0], walkTicks: 150, solveService: settledWith(() => declined) });
        rt.playback.setSolverWalk(true);
        for (let i = 0; i < 50 && rt.playback.solverStats.declines === 0; i += 1) { rt.tick(); await sleep(2); }
        expect(rt.playback.solverStats.lastDecline).toBe('the danger map forbids it\nsecond line');
        expect(rt.playback.reason).toBe('the solver declined — the danger map forbids it\nsecond line; walking instead');
    }, 120000);

    it('⛓ DETERMINISTIC BUDGET — the page sends its WORK budget and upgrade window with every solve (`?solverUpgradeWindowWork=` / the setting); 0 / null = the budget', async () => {
        const asked = [];
        const service = { kind: 'capture', warm() {}, dispose() {},
            start(request) { asked.push(request); return { settled: false, started: true, result: null, provisional: null, answered: 0, passes: [], cancel() {} }; } };
        const rt = midRoom({ ...WITNESSES[0], walkTicks: 150, solveService: service, solverBudgetWork: 300 });
        expect(rt.playback.solverUpgradeWindowWork).toBe(SOLVER_UPGRADE_WINDOW_WORK);
        rt.playback.setSolverUpgradeWindowWork(25);
        expect(rt.playback.solverUpgradeWindowWork).toBe(25);
        rt.playback.setSolverWalk(true);
        for (let i = 0; i < 5 && asked.length === 0; i += 1) rt.tick();
        expect(asked[0]).toMatchObject({ budgetWork: 300, upgradeWindowWork: 25 });
        expect(asked[0].budgetMs).toBeUndefined();
        rt.playback.setSolverUpgradeWindowWork(0);
        expect(rt.playback.solverUpgradeWindowWork).toBeNull();
        rt.playback.setSolverUpgradeWindowWork(null);
        expect(rt.playback.solverUpgradeWindowWork).toBeNull();
        expect(createJsRuntime({ solverUpgradeWindowWork: 75 }).playback.solverUpgradeWindowWork).toBe(75);
    }, 120000);

    it('⛓ SHOULD-STOP — a pass refusal CUT by its deadline is not "answered" (a held retry runs that pass again); a plain refusal is', () => {
        let w = null;
        const service = createWorkerSolveService({ createWorker: () => (w = { onmessage: null, onerror: null, postMessage() {}, terminate() {} }) });
        const post = (h, data) => w.onmessage({ data: { id: h.id, ...data } });
        const cut = { ok: false, kind: 'refusal', pass: 'dashless', message: '… ⏱ DEADLINE: …', deadline: { tripped: true, first: 'block-route', sites: { 'block-route': 1 } } };
        let h = service.start({ source: { records: null } });
        post(h, { type: 'started' });
        post(h, { type: 'pass', index: 0, pass: 'dashless', answer: cut, best: cut });
        expect(h.answered).toBe(0);
        expect(h.provisional).toBe(cut); // the best so far (what a backstop would NOT play)
        expect(h.passes).toEqual([{ pass: 'dashless', ok: false, kind: 'refusal', deadline: 'block-route' }]);
        post(h, { type: 'pass', index: 1, pass: 'full', answer: { ok: false, kind: 'refusal', pass: 'full', message: 'no' }, best: cut });
        expect(h.answered).toBe(0); // the cut pass still leads: nothing after it counts as answered
        // ⛓ RECALIBRATE — a `walk` trip (the core site: the segment REFUSES by name, no obstacle) is a cut too
        const walkCut = { ok: false, kind: 'refusal', pass: 'dashless', message: '… at the `walk` site … ⏱ DEADLINE: …', deadline: { tripped: true, first: 'walk', sites: { walk: 1 } } };
        h = service.start({ source: { records: null } });
        post(h, { type: 'pass', index: 0, pass: 'dashless', answer: walkCut, best: walkCut });
        expect(h.answered).toBe(0);
        expect(h.passes).toEqual([{ pass: 'dashless', ok: false, kind: 'refusal', deadline: 'walk' }]);
        h = service.start({ source: { records: null } });
        post(h, { type: 'pass', index: 0, pass: 'dashless', answer: { ok: false, kind: 'refusal', pass: 'dashless', message: 'no' }, best: null });
        expect(h.answered).toBe(1);
        expect(h.passes).toEqual([{ pass: 'dashless', ok: false, kind: 'refusal' }]);
        service.dispose();
    });
});

/**
 * ⛓ SOLVER LIMIT OFF (⚖ the user 2026-11-10: the option to turn the solver's limits off, IN the panel, and "a manual
 * stop button") — Stop terminates the worker, the goal FAILS by name, the game is not left held, the next solve gets a
 * fresh worker and works; "no work limit" (0) and "backstop off" (0) on the JS page.
 *
 *   l1 Stop does not terminate the worker (`handle.stop` settles but keeps it)   -> 'Stop mid-solve …' reds (terminated)
 *   l2 the stopped answer is a decline (the walker walks instead)                 -> 'Stop mid-solve …' reds (FAILED/reason)
 *   l3 the backstop's 0 is read as "the default" (300 s), not "off"              -> 'backstop OFF …' reds (getter 0)
 *   l4 the budget's 0 is read as "the default" (640)                             -> 'no work limit …' reds (budgetWork 0)
 */
describe('⛓ SOLVER LIMIT OFF — Stop, "no work limit" and "backstop off" on the JS page', () => {
    /** A worker double that says `started` and never answers (a solve in flight for as long as the row wants). */
    function silentService() {
        const workers = [];
        const service = createWorkerSolveService({ createWorker: () => {
            const w = { onmessage: null, onerror: null, terminated: false, posted: [],
                postMessage(m) { w.posted.push(m); if (m.type === 'solve') setTimeout(() => w.onmessage?.({ data: { type: 'started', id: m.id } }), 0); },
                terminate() { w.terminated = true; } };
            workers.push(w);
            return w;
        } });
        services.push(service);
        return { service, workers };
    }

    it('Stop mid-solve (the REAL worker): terminated, the goal FAILS by name, the game steps again, and the next solve gets a FRESH worker and solves', async () => {
        const { service, workers } = workerService();
        const rt = midRoom({ ...WITNESSES[2], walkTicks: 0, solveService: service });
        rt.playback.setSolverWalk(true);
        rt.tick();
        expect(rt.playback.solving).toBe(true);
        expect(service.busy).toBe(true);
        expect(rt.playback.stopSolve()).toBe(true);
        expect(rt.playback.stopSolve()).toBe(false); // nothing left to stop
        expect(rt.playback.solving).toBe(false); // the panel's Stop greys out at once
        expect(workers[0].terminated).toBe(true);
        expect(service.stats).toMatchObject({ stopped: 1, live: false });
        rt.tick();
        expect(rt.playback.state).toBe(WALK_STATES.FAILED);
        expect(rt.playback.reason).toMatch(/^the solve was stopped by the player on reach-exit in level 12 \(terminated; the solve's own budget is 640 work units\)/);
        expect(rt.playback.solverStats).toMatchObject({ stops: 1, solves: 0, declines: 0, played: 0 });
        // not frozen: the page steps its room again
        const ticks = rt.run.ticksCompleted;
        for (let t = 0; t < 10; t += 1) rt.tick();
        expect(rt.run.ticksCompleted).toBe(ticks + 10);
        // the next solve: a fresh worker, and it solves
        expect(rt.playback.walkTo(rt.playback.goal ?? { kind: 'exit', level: 12, tiles: [] }).ok).toBe(true);
        rt.playback.play();
        await settleAsync(rt);
        expect(workers.length).toBe(2);
        expect(rt.playback.state).toBe(WALK_STATES.DONE);
        expect(rt.playback.solverStats.solves).toBe(1);
    }, 120000);

    it('Stop through the SERVICE (the panel\'s path: `service.stop()`): the same named failure, never a decline', async () => {
        const { service, workers } = silentService();
        const rt = midRoom({ ...WITNESSES[2], walkTicks: 0, solveService: service });
        rt.playback.setSolverWalk(true);
        rt.tick();
        await sleep(10);
        expect(service.busy).toBe(true);
        expect(service.stop()).toBe(true);
        expect(workers[0].terminated).toBe(true);
        rt.tick();
        expect(rt.playback.state).toBe(WALK_STATES.FAILED);
        expect(rt.playback.reason).toMatch(/^the solve was stopped by the player on reach-exit in level 12/);
        expect(rt.playback.solverStats).toMatchObject({ stops: 1, declines: 0, played: 0 });
    }, 60000);

    it('backstop OFF (0): a solve that never answers is still in flight past the old backstop\'s reach, until Stop', async () => {
        const { service } = silentService();
        const rt = midRoom({ ...WITNESSES[2], walkTicks: 0, solveService: service, solverBackstopMs: 0 });
        expect(rt.playback.solverBackstopMs).toBe(0);
        rt.playback.setSolverWalk(true);
        // a 1 ms backstop would have fired a hundred times over; off, it never does
        rt.playback.setSolverBackstopMs(1);
        expect(rt.playback.solverBackstopMs).toBe(1);
        rt.playback.setSolverBackstopMs(0);
        expect(rt.playback.solverBackstopMs).toBe(0);
        const t0 = Date.now();
        while (Date.now() - t0 < 300) { rt.tick(); await sleep(5); }
        expect(rt.playback.solving).toBe(true);
        expect(rt.playback.solverStats.backstops).toBe(0);
        rt.playback.stopSolve();
        rt.tick();
        expect(rt.playback.state).toBe(WALK_STATES.FAILED);
        // null = the page's own again (the construction's: here 0, off)
        rt.playback.setSolverBackstopMs(null);
        expect(rt.playback.solverBackstopMs).toBe(0);
        expect(createJsRuntime().playback.solverBackstopMs).toBe(SOLVE_BACKSTOP_MS);
    }, 60000);

    it('⛓ SHOW THE HOLD — the held status ticks on the page\'s clock: elapsed, the limit (the setting\'s; OFF = no limit), and Stop ends it', async () => {
        const realNow = Date.now.bind(Date);
        let skew = 0;
        const spy = vi.spyOn(Date, 'now').mockImplementation(() => realNow() + skew);
        try {
            const { service } = silentService();
            const rt = midRoom({ ...WITNESSES[2], walkTicks: 0, solveService: service });
            const notes = [];
            rt.playback.onWalk((e) => { if (e.type === 'solver') notes.push(e); });
            rt.playback.setSolverWalk(true);
            rt.tick();
            await sleep(10);   // the worker says `started`: the elapsed time runs from there (the backstop's origin)
            rt.tick();
            expect(rt.playback.reason).toBe('solving… 0:00 · limit 5:00 · budget 640 work units');
            skew += 112000;
            rt.tick();
            expect(rt.playback.reason).toBe('solving… 1:52 · limit 5:00 · budget 640 work units');
            rt.playback.setSolverBackstopMs(200000);       // the setting's value (the panel hands it), not the default
            rt.tick();
            expect(rt.playback.reason).toBe('solving… 1:52 · limit 3:20 · budget 640 work units');
            rt.playback.setSolverBackstopMs(90000);
            rt.tick();
            expect(rt.playback.state).toBe(WALK_STATES.FAILED);   // 1:52 is past a 1:30 backstop: the backstop's own failure
            expect(rt.playback.reason).toMatch(/^the solve exceeded the backstop on this machine \(90 s\)/);

            const second = silentService();
            const rt2 = midRoom({ ...WITNESSES[2], walkTicks: 0, solveService: second.service, solverBackstopMs: 0 });
            rt2.playback.setSolverWalk(true);
            rt2.tick();
            await sleep(10);
            skew += 400000;    // past the old 5:00, the backstop OFF
            rt2.tick();
            expect(rt2.playback.reason).toMatch(/^solving… 0:00 · no limit · budget 640 work units$/);
            skew += 61000;
            rt2.tick();
            expect(rt2.playback.reason).toBe('solving… 1:01 · no limit · budget 640 work units');
            expect(rt2.playback.stopSolve()).toBe(true);
            rt2.tick();
            expect(rt2.playback.state).toBe(WALK_STATES.FAILED);
            expect(rt2.playback.reason).toMatch(/^the solve was stopped by the player/);
            // the first page's notes: the hold's first note, then its tick (flagged), each with `hold`; the backstop's
            // failure came before any `limit 1:30` note (the hold readout decides nothing)
            expect(notes.filter((e) => e.hold).map((e) => [e.message, e.holdTick, e.hold.limitMs])).toEqual([
                ['solving… 0:00 · limit 5:00 · budget 640 work units', false, SOLVE_BACKSTOP_MS],
                ['solving… 1:52 · limit 5:00 · budget 640 work units', true, SOLVE_BACKSTOP_MS],
                ['solving… 1:52 · limit 3:20 · budget 640 work units', true, 200000],
            ]);
        } finally { spy.mockRestore(); }
    }, 60000);

    it('no work limit (0): the request carries budgetWork 0, the attempt has no budgets; a stored budget keeps its meaning; null = the page\'s own', async () => {
        const { service, workers } = silentService();
        const rt = midRoom({ ...WITNESSES[2], walkTicks: 0, solveService: service, solverBudgetWork: 0 });
        expect(rt.playback.solverBudgetWork).toBe(0);
        rt.playback.setSolverWalk(true);
        rt.tick();
        await sleep(10);
        const posted = workers[0].posted.find((m) => m.type === 'solve');
        expect(posted.request.budgetWork).toBe(0);
        rt.playback.stopSolve();
        rt.tick();
        expect(rt.playback.reason).toMatch(/\(terminated; the solve had no work limit\)/);
        // the page's setter: 640 / unset keep their meaning; 0 = no limit; null = the construction's own; junk = unchanged
        const page = createJsRuntime().playback;
        expect(page.solverBudgetWork).toBe(640);
        page.setSolverBudgetWork(0);
        expect(page.solverBudgetWork).toBe(0);
        page.setSolverBudgetWork('junk');
        expect(page.solverBudgetWork).toBe(0);
        page.setSolverBudgetWork(null);
        expect(page.solverBudgetWork).toBe(640);
        page.setSolverBudgetWork(800);
        expect(page.solverBudgetWork).toBe(800);
    }, 60000);
});
