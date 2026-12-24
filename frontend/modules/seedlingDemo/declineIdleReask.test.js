/**
 * ⛓ seedling-js-decline-idle-reask (⚖ the maintainer 2026-12-15: "Build it, OFF (Recommended)") — the contract of
 * `DECLINE_IDLE_REASK` (ON by default since 2026-12-19), with scripted answers; `declineIdleReask.train.test.js` asks the real solver.
 *   (a) the switch, the room-refusal test and the schedule (pure);
 *   (b) the page (`createJsRuntime`, the Starting House): what is asked, when, and what follows;
 *   (c) the recorded L40 state: the fork that stands still first.
 *
 * ── THE MUTATION LIST (measured; each red, the rest green) ──
 *   m1 the hitless check removed              -> (b) "a hitless plan plays; …"
 *   m2 the cap removed                        -> (a) "the cap: …", (b) "the cap counts …"
 *   m3 the fork's hit stop removed            -> (a) "the hit stop: …", (c) "a hit at idle tick 26 …"
 *   m4 the live hit guard removed             -> (c) "a live hit …"
 *   m5 the switch read removed (always on)    -> (b) "OFF: …", (b) "a second cut …"
 *   m6 the page-URL read removed              -> (a) "the page URL …", (b) "ON by the page URL alone"
 *   m7 a deadline's answer is a room refusal  -> (a) "a room refusal is …", (b) "a second cut …"
 *   m8 a re-ask reads as a continuation       -> (b) "a refused continuation …"
 *   m9 schedules unbounded                    -> (b) "a teleport …", (c) "the re-arrival …"
 *   m10 foreign ticks ignored                 -> (b) "a pause …"
 *   m11 Stop between two asks does nothing    -> (b) "Stop between two asks …"
 *   m12 no new fork after a delivery          -> (c) "a delivery rebuilds …"
 *   m13 the cap counts from the boot only     -> (b) "a refused continuation …", (c) two rows
 *   m14 a re-ask's divergence moves on        -> (b) "a divergence …"
 *   m15 the backstop ignores the schedule     -> (b) "a re-ask past the wall-clock backstop …"
 *   m16 every refusal, OFF too, opens one     -> (b) "OFF: …", "a second cut …", "solve ahead: …"
 *   m17 `solveAheadCore`'s kind test removed  -> (b) "solve ahead: …"
 *   m18 out of work opens no schedule         -> (b) four rows "… out of work …" and "solve ahead: …", (c) one
 *   m19 the re-asks before the re-arrival     -> (b) "a continuation that ran out of work …"
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

import { levelSourceFromAtlas } from './atlasSource.js';
import {
    DECLINE_IDLE_REASK, DECLINE_IDLE_REASK_DEFAULT, declineIdleReaskOn, firstIdleHit, IDLE_REASK_CAP_TICKS, IDLE_REASK_OFFSETS,
    outOfWork, reaskOffsets, roomRefusal, withDeclineIdleReask,
} from './declineIdleReask.js';
import { budgetedAnswer, idleKeys, replayAsk, settledService, totemAsks, totemRig } from './declineIdleReaskRig.js';
import { withHitPlanRetry } from './hitPlanRetry.js';
import { createJsRuntime } from './jsRuntimeCore.js';
import { WALK_STATES } from './jsRuntimeWalker.js';
import { createSolveAhead } from './solveAheadCore.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const MAP = JSON.parse(readFileSync(new URL('../flashPanel/atlases/seedling-map.json', import.meta.url), 'utf8'));
const NAME = 'SEEDLING_DECLINE_IDLE_REASK';
const DOOR = { kind: 'exit', level: 86, tiles: [[3, 4]], name: 'stub door' };
const flag = (property, value = true) => ({ class: 'Main', property, value });
const OTHER = { ...DOOR, name: 'stub door, the next goal' };

const rows = (limit) => [{ pass: 'dashless', ok: false, kind: 'refusal' }, { pass: 'full', ok: false, kind: 'refusal', ...(limit ? { limit } : {}) }];
const refusal = (message = 'no corridor (stub)', extra = {}) => ({ ok: false, kind: 'refusal', message, pass: 'full', passes: rows(), ...extra });
/** Ask 52's shape: the dashless pass refused by its own word, the budget cut the full pass; the answer is the dashless one's. */
const cutAfterRefusal = () => refusal('the hold cannot stand (stub)', { pass: 'dashless', passes: rows('budget') });
/** L63's shape: the answer itself is the deadline's. */
const onlyCut = () => refusal('the anytime deadline (stub)', { passes: [{ pass: 'dashless', ok: false, kind: 'refusal', limit: 'budget' },
    { pass: 'full', ok: false, kind: 'refusal', limit: 'budget' }], deadline: { tripped: true, first: 'walk' } });
const plan = (request, hits = 0, n = 40) => ({ ok: true, plan: {
    solution: idleKeys(n), expected: Array.from({ length: n + 1 }, () => ({ ...request.live.row })),
    equipsAt: new Map(), verbs: ['walk'], replayMs: 0, solveMs: 0, prefixLength: request.perTick.length, pass: 'dashless',
    modelHits: { hits, deaths: 0 } } });

/** The Starting House with a service answering the k-th start by `script[k]` (the last repeats). */
function house(script, { around = (service) => service, ...options } = {}) {
    const asked = [];
    const service = { kind: 'stub', warm() {}, dispose() {}, start(request, { attempt } = {}) {
        const result = script[Math.min(asked.length, script.length - 1)](request);
        asked.push({ at: request.perTick.length, budget: request.budgetWork, retry: attempt.retry, json: JSON.stringify(request) });
        if (result.hang) return { settled: false, started: true, result: null, answered: 0, passes: [], cancel() {} };
        const cut = (result.passes ?? []).findIndex((r) => r.limit === 'budget');
        return { settled: true, started: true, result, answered: cut === -1 ? (result.passes ?? []).length : cut, passes: result.passes ?? [], cancel() {} };
    } };
    const rt = createJsRuntime({ solveService: around(service), ...options });
    rt.setVanilla(MAP);
    rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [86, 48, 48] }]);
    rt.tick();
    rt.playback.setSolverWalk(true);
    const walk = (goal, n) => { rt.playback.walkTo(goal); rt.playback.play(); for (let i = 0; i < n; i += 1) rt.tick(); };
    const row = (i = 0) => rt.playback.solverStats.idleReasks?.[i] ?? null;
    return { rt, asked, walk, row, at: () => asked.map((a) => a.at) };
}
const on = (fn) => withDeclineIdleReask(true, fn);

describe('⛓ (a) the switch, the room-refusal test, the schedule', () => {
    it('ships ON; its env name is in the one table; the wrapper restores the value', () => {
        expect(DECLINE_IDLE_REASK_DEFAULT).toBe(true);
        expect(DECLINE_IDLE_REASK.enabled).toBe(process.env[NAME] !== '0');
        expect(SOLVER_ENV_NAMES).toContain(NAME);
        expect(() => withDeclineIdleReask(false, () => { throw new Error('x'); })).toThrow('x');
        expect(DECLINE_IDLE_REASK.enabled).toBe(process.env[NAME] !== '0');
    });

    it('the page URL turns it on by itself (the main thread has no `process`)', () => {
        withDeclineIdleReask(false, () => {
            const at = (search) => declineIdleReaskOn({ location: { search } });
            expect(at(`?seedlingSolverEnv=${NAME}=1`)).toBe(true);
            for (const s of ['', `?seedlingSolverEnv=${NAME}=0`, '?seedlingSolverEnv=SEEDLING_HELD_RETRY_FULL_FIRST=1']) expect(at(s)).toBe(false);
        });
    });

    it('the page URL turns it off by itself', () => {
        withDeclineIdleReask(true, () => {
            const at = (search) => declineIdleReaskOn({ location: { search } });
            expect(at(`?seedlingSolverEnv=${NAME}=0`)).toBe(false);
            for (const s of ['', `?seedlingSolverEnv=${NAME}=1`, '?seedlingSolverEnv=SEEDLING_HELD_RETRY_FULL_FIRST=0']) expect(at(s)).toBe(true);
        });
    });

    it('a room refusal is the solver\'s own word: not an answer that only ran out of work, a divergence or a plan', () => {
        expect([refusal(), cutAfterRefusal()].map(roomRefusal)).toEqual([true, true]);
        expect([onlyCut(), { ok: false, kind: 'divergence' }, { ok: false, kind: 'budget' }, { ok: true, kind: 'refusal' }, null].map(roomRefusal))
            .toEqual([false, false, false, false, false]);
        expect([onlyCut(), refusal(), cutAfterRefusal(), { ok: false, kind: 'divergence', deadline: {} }, { ok: true, deadline: {} }, null].map(outOfWork))
            .toEqual([true, false, false, false, false, false]);
    });

    it('the cap: at a room that already ran k ticks, only offsets below 40 - k', () => {
        expect([IDLE_REASK_CAP_TICKS, [...IDLE_REASK_OFFSETS]]).toEqual([40, [8, 16, 24, 32]]);
        for (let k = 0; k <= 60; k += 1) expect(reaskOffsets({ unheld: k })).toEqual([8, 16, 24, 32].filter((d) => k + d <= 39));
        expect(reaskOffsets({ unheld: 7 })).toEqual([8, 16, 24, 32]);
        expect(reaskOffsets({ unheld: 8 })).toEqual([8, 16, 24]);
        expect(reaskOffsets({ unheld: 32 })).toEqual([]);
    });

    it('the hit stop: no offset at or past the first idle tick that is hit', () => {
        const at = (hitAt) => reaskOffsets({ unheld: 0, hitAt });
        expect([1, 8, 9, 17, 26, 32, 33, null].map((h) => at(h).length)).toEqual([0, 0, 1, 2, 3, 3, 4, 4]);
        expect(reaskOffsets({ unheld: 0, asked: 16 })).toEqual([24, 32]);
    });

    it('`firstIdleHit` counts from 1, and reads a hit, a death and a refused step', () => {
        const fork = (event, at) => { const r = { hits: 1, playerDeaths: [{}], t: 0, advance() { r.t += 1; if (r.t === at) event(r); } }; return r; };
        const first = (event) => firstIdleHit(fork(event, 5), 32, (r) => r.hits);
        expect(first((r) => { r.hits += 1; })).toBe(5);
        expect(first((r) => { r.playerDeaths.push({}); })).toBe(5);
        expect(first(() => { throw new Error('the model refuses'); })).toBe(5);
        expect(first(() => {})).toBe(null);
        expect(firstIdleHit(fork((r) => { r.hits += 1; }, 33), 32, (r) => r.hits)).toBe(null);
    });
});

describe('⛓ (b) the page', () => {
    const was = Object.getOwnPropertyDescriptor(globalThis, 'location');
    afterEach(() => { if (was) Object.defineProperty(globalThis, 'location', was); else delete globalThis.location; });

    it('OFF: one ask, today\'s decline, no schedule', () => withDeclineIdleReask(false, () => {
        const h = house([() => refusal()]);
        h.walk(DOOR, 40);
        expect(h.asked).toHaveLength(1);
        expect(h.rt.playback.solverStats.idleReasks).toBeUndefined();
        expect(h.rt.playback.solverStats.declines).toBe(1);
    }));

    it('ON, every ask refused: asked at +8, +16, +24, +32 standing still, then the FIRST refusal\'s own decline', () => on(() => {
        const h = house([() => refusal('the first word'), () => refusal('a later word')]);
        h.walk(DOOR, 32);
        const start = h.asked[0].at;
        expect(h.at().map((t) => t - start)).toEqual([0, 8, 16, 24]);
        expect(h.rt.session.perTick.slice(start).every((k) => k.size === 0)).toBe(true);
        expect(h.rt.playback.solverStats.declines).toBe(0);
        h.rt.tick();
        expect(h.at().map((t) => t - start)).toEqual([0, 8, 16, 24, 32]);
        expect(h.rt.playback.solverStats).toMatchObject({ declines: 1, lastDecline: 'the first word', continuations: 0, refutations: 0 });
        expect(h.row()).toMatchObject({ kind: 'fresh', unheld: start, hitAt: null, end: 'nothing shipped' });
    }));

    it('ON by the page URL alone', () => withDeclineIdleReask(false, () => {
        Object.defineProperty(globalThis, 'location', { configurable: true, value: { search: `?seedlingSolverEnv=${NAME}=1` } });
        const h = house([() => refusal()]);
        h.walk(DOOR, 12);
        expect(h.asked).toHaveLength(2);
    }));

    it('a hitless plan plays; one that bills a hit, or says nothing about hits, does not', () => on(() => {
        const silent = (q) => { const r = plan(q); delete r.plan.modelHits; return r; };
        const h = house([() => refusal(), (q) => plan(q, 1), silent, (q) => plan(q)]);
        h.walk(DOOR, 30);
        expect(h.asked).toHaveLength(4);
        expect(h.row().tried.map((t) => [t.at, t.why === null])).toEqual([[8, false], [16, false], [24, true]]);
        expect(h.row().end).toBe('solved');
        expect(h.rt.playback.solverStats).toMatchObject({ solves: 1, declines: 0, refutations: 0 });
        expect(h.rt.playback.solverStats.played).toBeGreaterThan(0);
    }));

    it('each re-ask is a fresh ask: 640, then its own held retry at 2560', () => on(() => {
        const h = house([cutAfterRefusal, cutAfterRefusal, onlyCut, (q) => plan(q)]);
        h.walk(DOOR, 14);
        expect(h.asked.map((a) => [a.at - h.asked[0].at, a.budget, a.retry])).toEqual([[0, 640, 0], [0, 2560, 1], [8, 640, 0], [8, 2560, 1]]);
        expect(h.row().end).toBe('solved');
    }));

    it('a second cut whose answer is a refusal opens the schedule and ends in today\'s named failure', () => on(() => {
        const off = withDeclineIdleReask(false, () => { const h = house([cutAfterRefusal]); h.walk(DOOR, 5); return h; });
        const h = house([cutAfterRefusal]);
        h.walk(DOOR, 60);
        expect(h.asked).toHaveLength(10);
        expect(h.rt.playback.state).toBe(WALK_STATES.FAILED);
        expect(h.rt.playback.reason).toBe(off.rt.playback.reason);
    }));

    const attempts = (h) => h.asked.map((a) => [a.at - h.asked[0].at, a.budget]);
    const TWICE = (d) => [[d, 640], [d, 2560]];

    it('an answer that only ran out of work: asked again at +8, +16, +24, +32, then today\'s failure word for word; OFF none', () => on(() => {
        const off = withDeclineIdleReask(false, () => { const h = house([onlyCut]); h.walk(DOOR, 60); return h; });
        expect(attempts(off)).toEqual(TWICE(0));
        expect(off.row()).toBe(null);
        const h = house([onlyCut]);
        h.walk(DOOR, 60);
        expect(attempts(h)).toEqual([0, 8, 16, 24, 32].flatMap(TWICE));
        expect(h.row()).toMatchObject({ kind: 'fresh', end: 'nothing shipped' });
        for (const x of [off, h]) expect(x.rt.playback.state).toBe(WALK_STATES.FAILED);
        expect(h.rt.playback.reason).toBe(off.rt.playback.reason);
        expect(h.rt.playback.solverStats).toMatchObject({ declines: 0, played: 0 });
    }));

    it('out of work, then a re-ask: a plan with a hit is not played, the next hitless one is', () => on(() => {
        const h = house([onlyCut, onlyCut, (q) => plan(q, 1), (q) => plan(q)]);
        h.walk(DOOR, 24);
        expect(attempts(h)).toEqual([...TWICE(0), [8, 640], [16, 640]]);
        expect(h.row()).toMatchObject({ end: 'solved' });
        expect(h.rt.playback.solverStats.played).toBeGreaterThan(0);
    }));

    it('a continuation that ran out of work: its forced re-arrival first, with no re-ask before it; then the fresh ask\'s own four', () => on(() => {
        const h = house([(q) => plan(q, 0, 10), onlyCut]);
        h.walk(DOOR, 5);
        const { session } = h.rt;
        h.walk(OTHER, 8);
        expect(h.rt.playback.solverStats.fallbacks).toMatchObject([{ kind: 'continuation-budget' }]);
        const before = h.asked.findIndex((a, i) => i > 0 && a.at === 0);
        expect(h.asked.slice(1, before).map((a) => a.budget)).toEqual([640, 2560]);
        for (let i = 0; i < 60; i += 1) h.rt.tick();
        expect(h.rt.session).not.toBe(session);
        expect(h.asked.slice(before).map((a) => [a.at, a.budget])).toEqual([0, 8, 16, 24, 32].flatMap(TWICE));
        expect(h.rt.playback.solverStats.idleReasks).toMatchObject([{ kind: 'fresh', end: 'nothing shipped' }]);
        expect(h.rt.playback.solverStats.fallbacks).toHaveLength(1);
        expect(h.rt.playback.state).toBe(WALK_STATES.FAILED);
    }));

    it('an ask whose held retry solves is untouched: the same requests and the same ticks ON and OFF', () => {
        const trace = (enabled) => withDeclineIdleReask(enabled, () => {
            const h = house([onlyCut, (q) => plan(q, 1)]);
            h.walk(DOOR, 30);
            expect(h.row()).toBe(null);
            return [h.asked.map((a) => a.json), h.rt.session.perTick.length, h.rt.playback.solverStats.played];
        });
        const onTrace = trace(true);
        expect(onTrace[0]).toHaveLength(2);
        expect(onTrace).toEqual(trace(false));
    });

    it('out of work: Stop between two re-asks fails the goal in Stop\'s words; a pause ends the schedule with today\'s failure', () => on(() => {
        const failed = withDeclineIdleReask(false, () => { const h = house([onlyCut]); h.walk(DOOR, 10); return h.rt.playback.reason; });
        const s = house([onlyCut]);
        s.walk(DOOR, 6);
        expect(s.rt.playback.stopSolve()).toBe(true);
        s.rt.tick();
        expect(s.rt.playback.state).toBe(WALK_STATES.FAILED);
        expect(s.rt.playback.reason).not.toBe(failed);
        expect(s.row().end).toBe('stopped');
        const h = house([onlyCut]);
        h.walk(DOOR, 6);
        h.rt.playback.stop();
        h.rt.tick();
        h.rt.playback.play();
        h.rt.tick();
        expect(h.row().end).toBe('the session ran ticks of its own');
        expect(h.rt.playback.reason).toBe(failed);
        for (const x of [s, h]) expect(attempts(x)).toEqual(TWICE(0));
    }));

    it('with `HIT_PLAN_RETRY`: a cut plan that takes a hit gets ONE held retry and opens no schedule, whatever the retry answers', () => on(() => {
        const cutHit = (q) => ({ ...plan(q, 1), passes: [{ pass: 'dashless', ok: true }, ...rows('budget').slice(1)] });
        const drive = (script, ticks = 60) => { const h = house(script); h.walk(DOOR, ticks); return h; };
        const attempts = (h) => h.asked.map((a) => [a.at - h.asked[0].at, a.budget, a.retry]);
        const twice = [[0, 640, 0], [0, 2560, 1]];
        const { hitless, hitAgain, word, cutAgain, off } = withHitPlanRetry(true, () => ({
            hitless: drive([cutHit, (q) => plan(q)], 20), // inside the 40-tick plan: no later ask of the goal yet
            hitAgain: drive([cutHit], 20),
            word: drive([cutHit, () => refusal()], 20),
            cutAgain: drive([cutHit, onlyCut]),
            off: withHitPlanRetry(false, () => drive([cutHit], 20)),
        }));
        for (const h of [hitless, hitAgain, word, cutAgain]) { expect(attempts(h)).toEqual(twice); expect(h.row()).toBe(null); }
        expect(attempts(off)).toEqual([[0, 640, 0]]);
        for (const h of [hitless, hitAgain, word, off]) expect(h.rt.playback.solverStats).toMatchObject({ solves: 1, declines: 0 });
        expect(cutAgain.rt.playback.state).toBe(WALK_STATES.FAILED); // a retry cut again with no plan: the named failure, the cut plan is not played
        expect(cutAgain.rt.playback.solverStats.played).toBe(0);
    }));

    it('with `HIT_PLAN_RETRY`: re-asks that only ever find cut hit plans end: four offsets, two asks each, none played', () => on(() => withHitPlanRetry(true, () => {
        const cutHit = (q) => ({ ...plan(q, 1), passes: [{ pass: 'dashless', ok: true }, ...rows('budget').slice(1)] });
        const h = house([() => refusal('the first word'), cutHit]);
        h.walk(DOOR, 33 + 4); // 33 as above, and one held page tick for each retry
        expect(h.asked.map((a) => [a.at - h.asked[0].at, a.budget])).toEqual([[0, 640], ...[8, 16, 24, 32].flatMap((d) => [[d, 640], [d, 2560]])]);
        expect(h.row()).toMatchObject({ end: 'nothing shipped' });
        expect(h.rt.playback.solverStats).toMatchObject({ declines: 1, lastDecline: 'the first word', played: 0 });
    })));

    it('an ask that solves is untouched: the same requests and the same ticks ON and OFF', () => {
        const trace = (enabled) => withDeclineIdleReask(enabled, () => {
            const h = house([(q) => plan(q, 1)]); // even a plan with a hit: the hitless rule is the re-asks' alone
            h.walk(DOOR, 30);
            return { asked: h.asked, keys: h.rt.session.perTick.map((k) => [...k]), stats: { ...h.rt.playback.solverStats, lastWaitMs: 0, lastSolve: null } };
        });
        expect(trace(true)).toEqual(trace(false));
    });

    it('the L54 (128,448) arrival (idling there is hit at t41): the real solver solves both doors, and ON changes nothing', () => {
        const source = levelSourceFromAtlas(MAP);
        const trace = (enabled, tile) => withDeclineIdleReask(enabled, () => {
            const service = settledService((q) => budgetedAnswer(q, source));
            const rt = createJsRuntime({ solveService: service });
            rt.setVanilla(MAP);
            rt.queueItems([...['hasSword', 'hasShield', 'hasFire', 'canSwim'].map((p) => flag(p)),
                { invocation: 'new_instance', className: 'Game', args: [54, 128, 448] }]);
            rt.tick();
            rt.playback.setSolverWalk(true);
            rt.playback.walkTo({ kind: 'exit', level: 54, tiles: [tile], name: 'door' });
            rt.playback.play();
            for (let i = 0; i < 700 && rt.playback.state !== WALK_STATES.DONE; i += 1) rt.tick();
            const { solves, idleReasks, declines } = rt.playback.solverStats;
            return { state: rt.playback.state, level: rt.run.level, keys: rt.session.perTick.map((k) => [...k].join('+')),
                asked: service.asked.map((a) => [a.ticks, a.budgetWork]), solves, idleReasks, declines };
        });
        for (const [tile, to] of [[[9, 0], 53], [[8, 29], 52]]) {
            const off = trace(false, tile);
            expect(off).toMatchObject({ state: WALK_STATES.DONE, level: to, solves: 1, declines: 0, idleReasks: undefined });
            expect(trace(true, tile)).toEqual(off);
        }
    });

    it('a refused continuation: its schedule, then its forced re-arrival; the fresh solve after it has its own (8 asks at most)', () => on(() => {
        const h = house([(q) => plan(q, 0, 10), () => refusal()]);
        h.walk(DOOR, 5);
        h.walk(OTHER, 33);
        expect(h.asked).toHaveLength(6);
        expect(h.row()).toMatchObject({ kind: 'continuation', unheld: 0, end: 'nothing shipped' });
        expect(h.rt.playback.solverStats.fallbacks).toHaveLength(1);
        expect(h.rt.playback.solverStats).toMatchObject({ continuations: 1, declines: 0 });
        const session = h.rt.session;
        for (let i = 0; i < 40; i += 1) h.rt.tick();
        expect(h.rt.session).not.toBe(session);
        expect(h.asked).toHaveLength(11);
        expect(h.row(1)).toMatchObject({ kind: 'fresh', unheld: 0, end: 'nothing shipped' });
        expect(h.rt.playback.solverStats).toMatchObject({ continuations: 1, declines: 1 });
        expect(h.rt.playback.solverStats.fallbacks).toHaveLength(1);
    }));

    it('the cap counts every tick since the boot: keyboard ticks too', () => on(() => {
        const h = house([() => refusal()]);
        for (let i = 0; i < 20; i += 1) h.rt.tick(new Set(i < 3 ? ['right'] : []));
        h.walk(DOOR, 60);
        const unheld = h.asked[0].at;
        expect(unheld).toBeGreaterThanOrEqual(20);
        expect(h.row().unheld).toBe(unheld);
        expect(h.row().tried.map((t) => t.at)).toEqual(reaskOffsets({ unheld }));
        expect(h.row().tried.length).toBeLessThan(4);
        const late = house([() => refusal()]);
        for (let i = 0; i < 40; i += 1) late.rt.tick();
        late.walk(DOOR, 60);
        expect(late.asked).toHaveLength(1);
        expect(late.row()).toMatchObject({ tried: [], end: 'no later moment is open' });
    }));

    it('Stop between two asks fails the goal, in Stop\'s own words', () => on(() => {
        const stopped = withDeclineIdleReask(false, () => {
            const s = house([() => ({ hang: true })]);
            s.walk(DOOR, 2);
            s.rt.playback.stopSolve();
            s.rt.tick();
            return s.rt.playback.reason;
        });
        const h = house([() => refusal()]);
        h.walk(DOOR, 4);
        expect(h.rt.playback.stopSolve()).toBe(true);
        expect(h.rt.playback.stopSolve()).toBe(false);
        h.rt.tick();
        expect(h.rt.playback.state).toBe(WALK_STATES.FAILED);
        expect(h.rt.playback.reason).toBe(stopped);
        expect(h.asked).toHaveLength(1);
    }));

    it('a pause that lets the session tick ends the schedule with today\'s outcome', () => on(() => {
        const h = house([() => refusal()]);
        h.walk(DOOR, 4);
        h.rt.playback.stop();
        h.rt.tick();
        h.rt.playback.play();
        h.rt.tick();
        expect(h.asked).toHaveLength(1);
        expect(h.row().end).toBe('the session ran ticks of its own');
        expect(h.rt.playback.solverStats.declines).toBe(1);
    }));

    it('a teleport mid-schedule drops it: the new session gets an ordinary ask', () => on(() => {
        const h = house([() => refusal()]);
        h.walk(DOOR, 4);
        h.rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [86, 48, 48] }]);
        h.rt.tick();
        expect(h.row().end).toBe('a new session');
        expect(h.at()).toEqual([h.asked[0].at, 0]);
        expect(h.rt.playback.solverStats).toMatchObject({ declines: 1, refutations: 0 });
    }));

    it('an item delivered mid-schedule: the schedule goes on, and the next ask carries the delivery', () => on(() => {
        const h = house([() => refusal()]);
        h.walk(DOOR, 4);
        h.rt.queueItems([flag('hasSword')]);
        for (let i = 0; i < 8; i += 1) h.rt.tick();
        expect(h.rt.session.staging.deliveries).toHaveLength(1);
        expect(h.asked).toHaveLength(2);
        expect(JSON.parse(h.asked[1].json).staging.deliveries).toHaveLength(1);
    }));

    it('a divergence on a re-ask ends the schedule; the first refusal\'s outcome follows', () => on(() => {
        const h = house([() => refusal('the first word'), () => ({ ok: false, kind: 'divergence', message: 'the shadow differs (stub)' })]);
        h.walk(DOOR, 60);
        expect(h.row().tried).toHaveLength(1);
        expect(h.rt.playback.solverStats.lastDecline).toBe('the first word');
    }));

    it('a re-ask past the wall-clock backstop ends the schedule; the first refusal\'s outcome follows', () => on(() => {
        const h = house([() => refusal('the first word'), () => ({ hang: true })], { solverBackstopMs: 5 });
        h.walk(DOOR, 10);
        expect(h.asked).toHaveLength(2);
        for (const until = performance.now() + 20; performance.now() < until;); // the backstop is wall clock
        h.rt.tick();
        expect(h.row()).toMatchObject({ tried: [{ at: 8, why: 'the re-ask exceeded the backstop' }], end: 'the re-ask exceeded the backstop' });
        expect(h.rt.playback.solverStats).toMatchObject({ backstops: 1, declines: 1, lastDecline: 'the first word' });
        expect(h.asked).toHaveLength(2);
    }));

    it('solve ahead: a re-ask drops no chain entry the first ask did not, and with no schedule the chain is the same ON and OFF', () => {
        // the route: DOOR (the chain's head), then OTHER in the same room, its ahead answer in hand before OTHER is asked
        const trace = (enabled, predicted, answer, ticks = 30) => withDeclineIdleReask(enabled, () => {
            const timers = [];
            const events = [];
            let sa = null;
            const h = house([(q) => plan(q, 0, 10), answer], { around: (live) => {
                const ahead = settledService((q) => ({ result: plan(q) }));
                sa = createSolveAhead({ live, ahead, predict: (prev) => ({ request: predicted(prev) }), onEvent: (e) => events.push(e.type),
                    timers: { setTimeout: (fn) => timers.push(fn), clearTimeout() {} } });
                return sa.service;
            } });
            const pump = () => { for (const fn of timers.splice(0)) fn(); };
            sa.api.setGoals([{ level: 86, kind: 'exit' }, { level: 86, kind: 'exit' }]);
            h.walk(DOOR, 5);
            pump(); pump();
            expect(sa.api.entries.map((e) => e.status)).toEqual(['ready', 'ready']);
            h.walk(OTHER, ticks);
            return { asks: h.asked.length, schedules: h.rt.playback.solverStats.idleReasks?.length ?? 0, entries: sa.api.entries,
                mismatched: sa.api.stats.mismatched, dropped: events.filter((t) => t === 'mismatch' || t === 'cancelled'), events };
        });
        const crossing = (q) => ({ ...q, staging: { ...q.staging, boot: { ...q.staging.boot, level: 85 } } }); // of a session booted elsewhere: not this ask's, skipped and kept
        const stale = (q) => ({ ...q, name: 'another request' }); // this ask's, but different: the first ask drops it
        const untilAsked = 1; // a new goal drops DOOR's plan and asks at once
        for (const [predicted, left, mismatched] of [[crossing, 2, 0], [stale, 0, 1]]) {
            const off = trace(false, predicted, () => refusal(), untilAsked); // the first ask alone, before its re-arrival
            const ran = trace(true, predicted, () => refusal());
            expect([off.asks, off.schedules, ran.schedules]).toEqual([2, 0, 1]);
            expect(ran.asks).toBeGreaterThan(3);
            expect(off.entries).toHaveLength(left);
            expect(off.mismatched).toBe(mismatched);
            expect([ran.entries, ran.mismatched, ran.dropped]).toEqual([off.entries, off.mismatched, off.dropped]);
            const none = trace(true, predicted, (q) => plan(q));
            expect(none.schedules).toBe(0);
            expect(none).toEqual(trace(false, predicted, (q) => plan(q)));
            // out of work: the re-arrival's fresh ask opens the schedule, and its re-asks drop nothing the asks before them did not
            const [cut, cutOff] = [true, false].map((enabled) => trace(enabled, predicted, onlyCut));
            expect([cut.schedules, cutOff.schedules]).toEqual([1, 0]);
            expect(cut.asks).toBeGreaterThan(cutOff.asks);
            expect([cut.entries, cut.mismatched, cut.dropped]).toEqual([cutOff.entries, cutOff.mismatched, cutOff.dropped]);
        }
    });

    it('a new goal mid-schedule starts clean', () => on(() => {
        const h = house([() => refusal()]);
        h.walk(DOOR, 4);
        h.walk(OTHER, 10);
        expect(h.rt.playback.solverStats.idleReasks.map((r) => r.goal)).toEqual([DOOR.name, OTHER.name]);
    }));
});

describe('⛓ (c) the recorded L40 state: the fork stands still first', () => {
    const { continuation, reArrival, levelSource } = totemAsks(ROOT);
    const played = continuation.perTick.slice(0, continuation.planTicks);
    const hits = (r) => r.ledger('playerHits').length;

    it('standing still after flag 7, the first hit is at idle tick 71', () => {
        expect(firstIdleHit(replayAsk(continuation, played, levelSource), 90, hits)).toBe(71);
        expect(firstIdleHit(replayAsk(continuation, [...played, ...idleKeys(45)], levelSource), 32, hits)).toBe(26);
    });

    it('a hit at idle tick 26: asked at +8, +16, +24 only, and the player never stands into it', () => on(() => {
        const rig = totemRig({ ask: continuation, levelSource, planTail: 45, idle: 0, answer: () => ({ result: refusal() }) });
        rig.settle();
        expect(rig.asked().map((a) => a.ticks - rig.start)).toEqual([0, 8, 16, 24]);
        expect(rig.solver.stats.idleReasks[0]).toMatchObject({ kind: 'continuation', unheld: 0, hitAt: 26 });
        expect(rig.session.perTick.length - rig.start).toBe(24);
        expect(hits(rig.run)).toBe(0);
        expect(rig.reArrivals).toHaveLength(1);
    }));

    it('out of work with no re-arrival to fall back on, a hit at idle tick 26: asked at +8, +16, +24 only, never into the hit', () => on(() => {
        const rig = totemRig({ ask: continuation, levelSource, planTail: 45, idle: 0, reArrive: false, answer: () => ({ result: onlyCut() }) });
        expect(rig.settle().failed).toMatch(/ran out of 640, then 2560 work units/);
        expect(rig.asked().map((a) => a.ticks - rig.start)).toEqual([0, 0, 8, 8, 16, 16, 24, 24]);
        expect(rig.solver.stats.idleReasks[0]).toMatchObject({ kind: 'continuation', hitAt: 26 });
        expect(rig.session.perTick.length - rig.start).toBe(24);
        expect(hits(rig.run)).toBe(0);
    }));

    it('the re-arrival: four re-asks, then the decline; a later ask of the same goal (the walker\'s retry) opens none', () => on(() => {
        const rig = totemRig({ ask: reArrival, levelSource, answer: () => ({ result: refusal() }) });
        expect(rig.settle()).toEqual({ declined: 'no corridor (stub)' });
        expect(rig.asked().map((a) => a.ticks)).toEqual([0, 8, 16, 24, 32]);
        expect(rig.tick()).toEqual({ declined: 'no corridor (stub)' });
        expect(rig.asked()).toHaveLength(6);
        expect(rig.solver.stats.idleReasks).toHaveLength(1);
    }));

    it('a delivery rebuilds the fork: the hit tick is worked out again', () => on(() => {
        const rig = totemRig({ ask: continuation, levelSource, planTail: 45, idle: 0, answer: () => ({ result: refusal() }) });
        for (let i = 0; i < 3; i += 1) rig.tick();
        const [row] = rig.solver.stats.idleReasks;
        expect(row.hitAt).toBe(26);
        row.hitAt = null; // blanked by hand: only a rebuilt fork writes it again
        rig.tick();
        expect(row.hitAt).toBe(null);
        rig.session.deliver({ kind: 'flag', property: 'hasDarkShield', value: true });
        rig.tick();
        expect(row.hitAt).toBe(26);
        rig.settle();
        expect(rig.asked().map((a) => a.ticks - rig.start)).toEqual([0, 8, 16, 24]);
    }));

    it('a live hit the fork did not see ends the schedule', () => on(() => {
        let extra = 0;
        const rig = totemRig({ ask: continuation, levelSource, answer: () => ({ result: refusal() }),
            wrapRun: (run) => new Proxy(run, { get(t, k) {
                if (k === 'ledger') return (n) => (n === 'playerHits' ? [...t.ledger(n), ...Array(extra).fill({})] : t.ledger(n));
                const v = Reflect.get(t, k);
                return typeof v === 'function' ? v.bind(t) : v;
            } }) });
        for (let i = 0; i < 3; i += 1) rig.tick();
        extra = 1;
        rig.settle();
        expect(rig.asked()).toHaveLength(1);
        expect(rig.solver.stats.idleReasks[0].end).toBe('the player was hit');
        expect(rig.reArrivals).toHaveLength(1);
    }));
});
