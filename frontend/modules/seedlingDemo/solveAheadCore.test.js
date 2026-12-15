/**
 * ⛓ SOLVE AHEAD (slice `seedling-solve-ahead`) — the ahead chain, its exact adopt, and the gameplay-draw census.
 *
 * Fakes for the two services (a handle settles when the test says) and for the timers (`flush` runs the pending poll),
 * so every row is synchronous and exact.
 *
 * ── THE MUTATION LIST (each run during development, the file restored after; the reds quoted in the as-built) ──
 *   m1 `pump` predicts every hop from the LIVE head (not the chain's tail)  → 'chain order …' red
 *   m2 `setGoals` keeps the chain for ANY route (no restart)               → 'a changed route cancels …' red
 *   m3 `requestDiff` skips `staging`                                       → 'one-field mismatch …' red
 *   m4 a refused ahead solve does not stop the chain                        → 'a refusal stops …' red
 *   m5 `GAMEPLAY_DRAW_ENTITY_TYPES` drops 'finalboss'                       → 'census …' and 'gameplayDrawRoom …' red
 *   m6 the route store files an ahead note's final under `finalFor`         → 'finalFor / liveFor are byte-unchanged …' red
 *   m7 the service Proxy's `set`+`deleteProperty` traps removed (a write lands on `live.start`) → the four start rows of '⛓ A WRITE OF start …' red
 *      (RangeError: Maximum call stack size exceeded — the capture knob's crash)
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
    aheadGoalsOf, createSolveAhead, gameplayDrawRoom, GAMEPLAY_DRAW_ENTITY_TYPES, isRouteSuffix, requestDiff, snapshotRequest,
} from './solveAheadCore.js';
import { arrivalSeamTime, planLevels, wasmIgnoreFor } from './solveAheadPredict.js';
import { keysDigest, mismatchValues } from './solveAheadCore.js';
import { LOAD_FADE_FRAMES } from './gameClock.js';
import { createSolveRouteStore } from '../flashPanel/seedlingSolveRoutes.js';
import { createSolveProgressFeed } from '../flashPanel/seedlingSolveProgress.js';

const HERE = dirname(fileURLToPath(import.meta.url));

/** A solve service whose handles settle when the test calls `answer(i, result)`. */
function fakeService(name) {
    const handles = [];
    return {
        name, handles,
        start(request, opts) {
            const h = { id: handles.length, request, opts, settled: false, started: true, result: null, answered: 0, passes: [], provisional: null,
                cancelled: false, cancel() { if (!h.settled) { h.cancelled = true; h.settled = true; h.result = { ok: false, kind: 'budget', message: 'cancelled' }; } } };
            handles.push(h);
            return h;
        },
        answer(i, result) { const h = handles[i]; h.settled = true; h.result = result; },
        subscribeProgress() { return () => {}; },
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

/** A request for room `level`: the shape every runtime sends (live row's level = the room). */
const req = (level, extra = {}) => ({
    staging: { boot: { level, x: 8, y: 8 }, rng: { seed: 7, split: true, cosmetic: 0 }, seam: { time: 100 } },
    perTick: [], live: { digest: `d${level}`, row: { level, x: 8, y: 8, deaths: 0 } }, solverGoal: { kind: 'reach-exit', level },
    name: `r-${level}`, budgetWork: 640, ...extra,
});
const plan = (tag) => ({ solution: [new Set(['RIGHT'])], expected: [{ level: 0 }], tag });
const goal = (level, name = `g${level}`) => ({ kind: 'exit', level, name });

/** The chain over [g0 … gN]: predict(prev, plan, goal) records its inputs and answers `req(goal.level)`. */
function rig({ predict } = {}) {
    const live = fakeService('live');
    const ahead = fakeService('ahead');
    const timers = fakeTimers();
    const calls = [];
    const events = [];
    const sa = createSolveAhead({
        live, ahead, timers, clock: () => 0,
        predict: predict ?? ((prev, p, g) => { calls.push({ from: prev.name, plan: p.tag, to: g.level }); return { request: req(g.level) }; }),
        onEvent: (e) => events.push(e),
    });
    return { live, ahead, timers, calls, events, sa };
}

describe('⛓ SOLVE AHEAD — the chain', () => {
    it('chain order and staging hand-off: hop k+1 is predicted from hop k\'s request AND plan, in route order, to the end', () => {
        const { live, ahead, timers, calls, sa } = rig();
        sa.api.setGoals([goal(0), goal(2), goal(3), goal(4)]);
        sa.service.start(req(0), { attempt: { retry: 0, budgets: [640] } });
        live.answer(0, { ok: true, plan: plan('p0') });
        timers.flush();
        expect(ahead.handles.map((h) => h.request.name)).toEqual(['r-2']);
        ahead.answer(0, { ok: true, plan: plan('p2') });
        timers.flush();
        ahead.answer(1, { ok: true, plan: plan('p3') });
        timers.flush();
        expect(calls).toEqual([{ from: 'r-0', plan: 'p0', to: 2 }, { from: 'r-2', plan: 'p2', to: 3 }, { from: 'r-3', plan: 'p3', to: 4 }]);
        expect(ahead.handles.map((h) => h.request.name)).toEqual(['r-2', 'r-3', 'r-4']);
        ahead.answer(2, { ok: true, plan: plan('p4') });
        timers.flush();
        expect(sa.api.state).toBe('done');
        // the live service was asked once: the ahead solves never touch it
        expect(live.handles.length).toBe(1);
    });

    it('the head is the request as SENT: a perTick the session keeps growing is snapshotted at start', () => {
        const { live, timers, calls, sa } = rig({ predict: (prev, p, g) => { calls.push(prev.perTick.length); return { request: req(g.level) }; } });
        const perTick = [new Set(['A'])];
        sa.api.setGoals([goal(0), goal(2)]);
        sa.service.start(req(0, { perTick }), {});
        perTick.push(new Set(['B']), new Set(['C']));
        live.answer(0, { ok: true, plan: plan('p0') });
        timers.flush();
        expect(calls).toEqual([1]);
        expect(snapshotRequest({ perTick }).perTick).not.toBe(perTick);
    });

    it('a changed route cancels the chain (its ahead solve TERMINATED) and starts again; a shrinking suffix keeps it', () => {
        const { live, ahead, timers, events, sa } = rig();
        sa.api.setGoals([goal(0), goal(2), goal(3)]);
        sa.service.start(req(0), {});
        live.answer(0, { ok: true, plan: plan('p0') });
        timers.flush();
        expect(ahead.handles.length).toBe(1);
        // the bot's plan shrank (hop 0 landed): kept, nothing cancelled
        expect(sa.api.setGoals([goal(2), goal(3)])).toBe('kept');
        expect(ahead.handles[0].cancelled).toBe(false);
        // a different route: cancelled, restarted
        expect(sa.api.setGoals([goal(2), goal(5)])).toBe('started');
        expect(ahead.handles[0].cancelled).toBe(true);
        expect(events.map((e) => e.type)).toContain('cancelled');
        expect(sa.api.entries).toEqual([]);
        expect(isRouteSuffix([goal(0), goal(2)], [goal(2)])).toBe(true);
        expect(isRouteSuffix([goal(0), goal(2)], [goal(3)])).toBe(false);
        // cancel (stop / reset / a new world)
        sa.api.setGoals([goal(2), goal(5), goal(6)]);
        expect(sa.api.cancel('stop')).toBe(true);
        expect(sa.api.goals).toEqual([]);
    });

    it('RE-HEAD: the bot\'s room asked again with a DIFFERENT request (the JS ask refuted by the host\'s re-boot) restarts the chain from it', () => {
        const { live, ahead, timers, calls, events, sa } = rig();
        sa.api.setGoals([goal(0), goal(2), goal(3)]);
        // the crossing's ask: a continuation (its session booted in level 5)
        const crossing = () => req(0, { perTick: [new Set(['RIGHT'])], staging: { ...req(5).staging }, name: 'at-crossing' });
        sa.service.start(crossing(), {});
        live.answer(0, { ok: true, plan: plan('p0') });
        timers.flush();
        expect(ahead.handles.length).toBe(1);
        // the same request again (a re-ask) is no re-head
        sa.service.start(crossing(), {});
        expect(sa.api.stats.reheaded).toBe(0);
        // the boot's request: an arrival
        const booted = req(0, { name: 'after-boot' });
        sa.service.start(booted, {});
        expect(ahead.handles[0].cancelled).toBe(true);
        expect(events.map((e) => e.type)).toContain('re-headed');
        live.answer(2, { ok: true, plan: plan('p0b') });
        timers.flush();
        expect(calls.at(-1)).toEqual({ from: 'after-boot', plan: 'p0b', to: 2 });
        expect(ahead.handles.length).toBe(2);
    });

    it('no RE-HEAD for any other re-ask of the head (an arrival re-asked as a different arrival, or as a continuation): the chain is kept', () => {
        const { live, ahead, timers, sa } = rig();
        sa.api.setGoals([goal(0), goal(2), goal(3)]);
        sa.service.start(req(0), {});
        live.answer(0, { ok: true, plan: plan('p0') });
        timers.flush();
        sa.service.start(req(0, { name: 'other-arrival' }), {});
        sa.service.start(req(0, { perTick: [new Set()], staging: { ...req(5).staging } }), {});
        expect(sa.api.stats.reheaded).toBe(0);
        expect(ahead.handles[0].cancelled).not.toBe(true);
    });

    it('a refusal stops the chain at that hop: nothing after it is predicted, and that room solves live', () => {
        const { live, ahead, timers, calls, events, sa } = rig();
        sa.api.setGoals([goal(0), goal(2), goal(3), goal(4)]);
        sa.service.start(req(0), {});
        live.answer(0, { ok: true, plan: plan('p0') });
        timers.flush();
        ahead.answer(0, { ok: false, kind: 'refusal', message: 'no verb' });
        timers.flush(50);
        expect(sa.api.state).toBe('stopped');
        expect(calls.map((c) => c.to)).toEqual([2]);
        expect(ahead.handles.length).toBe(1);
        expect(events.find((e) => e.type === 'chain-stopped').why).toMatch(/level 2 .*refused: no verb/);
        // the room arrives: it is the live service's
        const h = sa.service.start(req(2), {});
        expect(h.adopted).toBeUndefined();
        expect(live.handles.length).toBe(2);
    });
});

describe('⛓ SOLVE AHEAD — `api.listen` (the relay the panel publishes `seedlingSolve:ahead` from)', () => {
    it('a listener hears every event onEvent hears, in order; its unsubscribe stops it; a throwing listener breaks nothing', () => {
        const { live, timers, events, sa } = rig();
        const heard = [];
        sa.api.listen(() => { throw new Error('a listener bug'); });
        const off = sa.api.listen((e) => heard.push(e.type));
        expect(sa.api.setGoals([goal(0), goal(2)])).toBe('started');
        sa.service.start(req(0), {});
        live.answer(0, { ok: true, plan: plan('p0') });
        timers.flush();
        expect(heard.length).toBeGreaterThan(0);
        expect(heard).toEqual(events.map((e) => e.type));
        off();
        sa.api.cancel('stop');
        expect(events.at(-1).type).toBe('cancelled');
        expect(heard).not.toContain('cancelled');
    });
});

describe('⛓ SOLVE AHEAD — adopt only on an EXACT match', () => {
    /** A fresh copy of `extra` (its perTick Sets new). */
    const cont = (extra) => ({ ...extra, ...(extra.perTick ? { perTick: extra.perTick.map((h) => new Set(h)) } : {}) });
    /** The chain with hop 1 (level 2) READY (predicted as `req(2, extra)`). */
    function ready(extra = {}) {
        const r = rig({ predict: (prev, p, g) => ({ request: req(g.level, cont(extra)) }) });
        r.sa.api.setGoals([goal(0), goal(2), goal(3)]);
        r.sa.service.start(req(0), {});
        r.live.answer(0, { ok: true, plan: plan('p0') });
        r.timers.flush();
        r.ahead.answer(0, { ok: true, plan: plan('p2') });
        r.timers.flush();
        return r;
    }

    it('the very request: adopted, settled at once with the ahead answer, the live worker untouched, `adopted` published', () => {
        const { live, events, sa } = ready();
        const h = sa.service.start(req(2), { attempt: { retry: 0, budgets: [640] } });
        expect(h.adopted).toBe(true);
        expect(h.settled).toBe(true);
        expect(h.result.plan.tag).toBe('p2');
        expect(live.handles.length).toBe(1);
        expect(events.filter((e) => e.type === 'adopted')).toEqual([expect.objectContaining({ level: 2, inFlight: false })]);
        expect(sa.api.stats).toMatchObject({ adopted: 1, mismatched: 0 });
    });

    it.each([
        ['staging.boot.x', (r) => { r.staging.boot.x = 9; }],
        ['staging.seam.time', (r) => { r.staging.seam.time = 101; }],
        ['staging.rng.seed', (r) => { r.staging.rng.seed = 8; }],
        ['live.digest', (r) => { r.live.digest = 'other'; }],
        // a continuation one tick longer than predicted (both continuations: the same kind of request)
        ['perTick.length', (r) => { r.perTick.push(new Set()); }, { perTick: [new Set(['RIGHT'])] }],
        ['budgetWork', (r) => { r.budgetWork = 2560; }],
    ])('one-field mismatch (%s): DISCARDED, solved live, the field named', (field, mutate, extra = {}) => {
        const { live, events, sa } = ready(extra);
        const r = req(2, cont(extra));
        mutate(r);
        const h = sa.service.start(r, {});
        expect(h.adopted).toBeUndefined();
        expect(live.handles.length).toBe(2);
        expect(events.find((e) => e.type === 'mismatch')).toMatchObject({ level: 2, fields: [field] });
        expect(sa.api.stats.mismatchFields).toEqual({ [field]: 1 });
    });

    it('an ARRIVAL entry ignores a CONTINUATION ask in its room (the JS crossing\'s ask before the host re-boot): no discard, then the arrival adopts', () => {
        const { live, events, sa } = ready();
        // a continuation: the session booted in level 0, the crossing played into level 2
        const early = sa.service.start(req(2, { perTick: [new Set(['RIGHT'])], staging: { ...req(0).staging } }), {});
        expect(early.adopted).toBeUndefined();
        expect(live.handles.length).toBe(2);
        expect(sa.api.stats).toMatchObject({ kindSkipped: 1, mismatched: 0 });
        expect(events.map((e) => e.type)).toContain('kind-skipped');
        expect(sa.api.entries.length).toBeGreaterThan(1);
        expect(sa.service.start(req(2), {}).adopted).toBe(true);
    });

    it('an ARRIVAL asked a few ticks after its boot (a prefix played in its own room) is no continuation: compared, it MISMATCHES by name', () => {
        const { live, events, sa } = ready();
        const late = sa.service.start(req(2, { perTick: [new Set(), new Set(), new Set()] }), {});
        expect(late.adopted).toBeUndefined();
        expect(live.handles.length).toBe(2);
        expect(sa.api.stats).toMatchObject({ kindSkipped: 0, mismatched: 1 });
        expect(events.find((e) => e.type === 'mismatch')).toMatchObject({ level: 2, fields: ['perTick.length'] });
    });

    it('a held retry is never adopted; `ignoreFor` skips exactly the paths it names', () => {
        const a = ready();
        a.sa.service.start(req(2), { attempt: { retry: 1, budgets: [640, 2560] } });
        expect(a.live.handles.length).toBe(2);
        const live = fakeService('live');
        const ahead = fakeService('ahead');
        const timers = fakeTimers();
        const sa = createSolveAhead({ live, ahead, timers, predict: (p, pl, g) => ({ request: req(g.level) }),
            ignoreFor: () => ['staging.rng.seed'] });
        sa.api.setGoals([goal(0), goal(2)]);
        sa.service.start(req(0), {});
        live.answer(0, { ok: true, plan: plan('p0') });
        timers.flush();
        ahead.answer(0, { ok: true, plan: plan('p2') });
        timers.flush();
        const seedOff = req(2);
        seedOff.staging.rng.seed = 999;
        expect(sa.service.start(seedOff, {}).adopted).toBe(true);
        expect(sa.api.stats.ignoredSeed).toBe(1);
    });

    it('an exact request whose ahead solve is still in flight follows it (no second solve); cancelling the VIEW leaves the ahead solve running, and an exact re-ask takes it again', () => {
        const { live, ahead, timers, sa } = rig();
        sa.api.setGoals([goal(0), goal(2)]);
        sa.service.start(req(0), {});
        live.answer(0, { ok: true, plan: plan('p0') });
        timers.flush();
        const h = sa.service.start(req(2), {});
        expect(h.adopted).toBe(true);
        expect(h.settled).toBe(false);
        // the walker drops the view (the same goal handed over again): the ahead solve is the chain's, it runs on
        h.cancel();
        expect(ahead.handles[0].cancelled).toBe(false);
        const again = sa.service.start(req(2), {});
        expect(again.adopted).toBe(true);
        expect(sa.api.stats).toMatchObject({ adopted: 1, reasked: 1, liveSolves: 1 });
        ahead.answer(0, { ok: true, plan: plan('p2') });
        expect(again.settled).toBe(true);
        expect(again.result.plan.tag).toBe('p2');
        // a settled adopt asked again: the same answer, still no second solve
        expect(sa.service.start(req(2), {}).result.plan.tag).toBe('p2');
        expect(live.handles.length).toBe(1);
        expect(ahead.handles.length).toBe(1);
        // a re-ask that is NOT exact is no re-ask: the live service solves it
        sa.service.start(req(2, { name: 'other' }), {});
        expect(live.handles.length).toBe(2);
        // only the chain cancels an ahead solve: a changed route
        const { ahead: ahead2, live: live2, timers: t2, sa: sa2 } = rig();
        sa2.api.setGoals([goal(0), goal(2)]);
        sa2.service.start(req(0), {});
        live2.answer(0, { ok: true, plan: plan('p0') });
        t2.flush();
        sa2.service.start(req(2), {}).cancel();
        sa2.api.setGoals([goal(5), goal(6)]);
        expect(ahead2.handles[0].cancelled).toBe(true);
    });

    it('requestDiff: Sets and Maps compare by content, `source.records` by identity', () => {
        const records = new Map();
        const a = { perTick: [new Set(['A', 'B'])], equips: new Map([[3, 1]]), source: { records } };
        expect(requestDiff(a, { perTick: [new Set(['B', 'A'])], equips: new Map([[3, 1]]), source: { records } })).toEqual([]);
        expect(requestDiff(a, { perTick: [new Set(['B'])], equips: new Map([[3, 1]]), source: { records } })).toEqual(['perTick[0].length']);
        expect(requestDiff(a, { ...a, source: { records: new Map() } })).toEqual(['source.records']);
        expect(requestDiff(a, { ...a, equips: new Map([[3, 0]]) })).toEqual(['equips.$map[0][1]']);
    });
});

describe('⛓ SOLVE AHEAD — the bot\'s route → goals', () => {
    it('a regionMove is its exit, a locationCheck its location; a link is skipped; a refusal ends the route', () => {
        const plan0 = { path: [
            { type: 'regionMove', sourceRegion: 'A', exitUsed: 'a->b', destinationRegion: 'B' },
            { type: 'regionMove', sourceRegion: 'B', exitUsed: 'link', destinationRegion: 'B2' },
            { type: 'regionMove', sourceRegion: 'B2', exitUsed: 'b->c', destinationRegion: 'C' },
            { type: 'locationCheck', sourceRegion: 'C', locationName: 'Chest' },
        ] };
        const seen = [];
        const resolve = (t, region) => {
            seen.push([t.kind, t.name, region]);
            if (t.name === 'link') return { link: { name: 'link' } };
            return { goal: { kind: t.kind, level: { A: 0, B2: 2, C: 3 }[region], name: t.name } };
        };
        expect(aheadGoalsOf(plan0, resolve).map((g) => [g.kind, g.level])).toEqual([['exit', 0], ['exit', 2], ['location', 3]]);
        expect(seen[0]).toEqual(['exit', 'a->b', 'A']);
        expect(aheadGoalsOf(plan0, (t) => (t.name === 'b->c' ? { refused: 'no' } : resolve(t, 'A'))).length).toBe(1);
        expect(aheadGoalsOf(null, resolve)).toEqual([]);
    });
});

describe('⛓ SOLVE AHEAD — option 2: rng.seed is skipped only where no room draws (fid-30 (a), (b))', () => {
    const room = (...types) => ({ entities: types.map((type) => ({ type, x: 0, y: 0 })) });

    it('gameplayDrawRoom is STRUCTURAL (the record\'s entity types, no switch); an unknown room counts as drawing', () => {
        expect(gameplayDrawRoom(room('chest', 'teleporter'))).toEqual({ draws: false, types: [] });
        expect(gameplayDrawRoom(room('tentaclebeast')).draws).toBe(true);
        expect(gameplayDrawRoom(room('finalboss', 'pod')).draws).toBe(true);
        expect(gameplayDrawRoom(null).draws).toBe(true);
    });

    it('wasmIgnoreFor: the seed is skipped when neither the room nor any level the plan visits draws', () => {
        const records = new Map([[5, room('chest')], [6, room('teleporter')], [57, room('tentaclebeast')], [112, room('finalboss')]]);
        const r = (level) => ({ staging: { boot: { level } } });
        const p = (...levels) => ({ expected: levels.map((level) => ({ level })) });
        expect(wasmIgnoreFor(r(5), p(5, 6), records)).toEqual(['staging.rng.seed']);
        expect(wasmIgnoreFor(r(5), p(5, 57), records)).toEqual([]);   // the plan crosses into the beast's room
        expect(wasmIgnoreFor(r(112), p(112), records)).toEqual([]);
        expect(wasmIgnoreFor(r(5), p(5, 99), records)).toEqual([]);   // a room the records do not hold
        expect(planLevels(p(5, 5, 6))).toEqual([5, 6]);
    });

    it('census: every gameplay-draw read in the model is classified (a new reader goes RED until it is)', () => {
        // fid-30 (b): every `rng.seed` / `new SeedlingRng(` / `OwlDrawStream(` / `OwlPatternStream(` site under seedlingDemo/,
        // tests, probes and this slice's own files aside. Each must sit in a file the predicate's entity types own.
        const OWNERS = {
            'levelRun.js': ['tentaclebeast', 'finalboss'],   // tentacleFightFor / tentacleStreamRefusal, owlStreamFor
            'tentacleBeast.js': ['tentaclebeast'],
            'finalBossRng.js': ['finalboss'],
            'jsRuntimeCore.js': [],          // the JS page's own boot stream (staged as rng.seed; exact on the JS page)
            'rng.js': [],                    // the generator itself, and its probe helper
            'procgenRng.js': [],             // the procgen generator's (no staging rng.seed reaches it)
            'tentacleHitlessGrid.js': ['tentaclebeast'],
            // PLUMBING: they carry, validate or witness the DECLARED seed (a tape's field, a latch row) and draw nothing
            'tapeFormat.js': [], 'r7Acceptance.js': [], 'wasmArrival.js': [], 'wasmPlayback.js': [], 'watchWasm.js': [],
        };
        const SKIP = /\.test\.js$|^solveAhead|^probe|^zz_/;
        const SITE = /rng\??\.seed|new SeedlingRng\(|OwlDrawStream\(|OwlPatternStream\(/;
        const found = new Map();
        for (const f of readdirSync(HERE)) {
            if (!f.endsWith('.js') || SKIP.test(f)) continue;
            const lines = readFileSync(join(HERE, f), 'latin1').split('\n');
            const n = lines.filter((l) => SITE.test(l) && !/^\s*(\*|\/\/)/.test(l)).length;
            if (n) found.set(f, n);
        }
        const unclassified = [...found.keys()].filter((f) => !(f in OWNERS));
        expect(unclassified).toEqual([]);
        for (const types of Object.values(OWNERS)) for (const t of types) expect(GAMEPLAY_DRAW_ENTITY_TYPES).toContain(t);
        expect(GAMEPLAY_DRAW_ENTITY_TYPES).toEqual(expect.arrayContaining(['tentaclebeast', 'finalboss']));
    });
});

describe('⛓ SOLVE AHEAD — the route store\'s additive `ahead`', () => {
    const snap = (level, cells, final) => ({ best: { route: { level, cells } }, tiles: { level }, final });
    const note = (service, solveId, level, cells, final, ahead = false) => ({ service, solveId, snapshot: snap(level, cells, final), final,
        ...(ahead ? { ahead: true } : {}) });
    // a route the store accepts: `routeOfSnapshot` reads `mapRoutesOf`, which needs cells on its level
    const LIVE = [note(1, 1, 4, [[1, 1], [2, 1]], false), note(1, 1, 4, [[1, 1], [2, 1], [3, 1]], true), note(1, 2, 5, [[0, 0], [0, 1]], true)];
    const AHEAD = [note(2, 1, 5, [[5, 5], [6, 5]], true, true), note(2, 2, 6, [[1, 2], [2, 2]], true, true)];

    it('finalFor / liveFor / levels / live are byte-unchanged with ahead notes interleaved; aheadFor keeps them apart', () => {
        const plain = createSolveRouteStore();
        const mixed = createSolveRouteStore();
        const read = (s) => JSON.stringify({ f4: s.finalFor(4), f5: s.finalFor(5), f6: s.finalFor(6), l4: s.liveFor(4), levels: s.levels(), live: s.live });
        const trail = [];
        const mixedTrail = [];
        for (const n of LIVE) { plain.apply(n); trail.push(read(plain)); }
        mixed.apply(AHEAD[0]);
        for (const n of LIVE) { mixed.apply(n); mixed.apply(AHEAD[1]); mixedTrail.push(read(mixed)); }
        expect(mixedTrail).toEqual(trail);
        expect(mixed.aheadFor(6)).toMatchObject({ level: 6, ahead: true });
        // a live final route on level 5 superseded the ahead one there
        expect(mixed.aheadFor(5)).toBe(null);
        expect(mixed.aheadLevels()).toEqual([6]);
        expect(mixed.clear()).toBe(true);
        expect(mixed.aheadLevels()).toEqual([]);
    });

    it('an ahead change says so; a running ahead note changes nothing', () => {
        const s = createSolveRouteStore();
        expect(s.apply(note(2, 1, 6, [[1, 2], [2, 2]], false, true))).toBe(null);
        expect(s.apply(note(2, 2, 6, [[1, 2], [2, 2]], true, true))).toEqual({ level: 6, final: true, ahead: true });
    });
});

describe('⛓ SOLVE AHEAD — field 4 (`seam.time`) on wasm, measured', () => {
    // The run as replayTape leaves it at a crossing: its last transition at its last tick, the arriving world's load
    // fade the last dead span.
    const run = (gameTime, t, spans = [{ kind: 'load', frames: LOAD_FADE_FRAMES }, { kind: 'load', frames: LOAD_FADE_FRAMES }]) => ({
        gameTime, ticksCompleted: t, transitions: [{ t, from_level: 3, to_level: 2 }], deadFrameSpans: spans });
    it.each([
        // [R.gameTime, the game's arrivalClock.begin] — the in-app wasm row, seedling_atlas, two runs
        [5157, 5138], [5226, 5207], [5407, 5388], [5155, 5136], [5224, 5205], [5405, 5386],
    ])('R.gameTime %i → the game\'s arrival seam.time %i', (gameTime, game) => {
        expect(arrivalSeamTime(run(gameTime, 7))).toBe(game);
    });
    it('refuses (null) what the identity was not measured on: no clock, a run past its crossing, a last span not the load', () => {
        expect(arrivalSeamTime(run(null, 7))).toBe(null);
        expect(arrivalSeamTime({ ...run(5157, 7), ticksCompleted: 9 })).toBe(null);
        expect(arrivalSeamTime(run(5157, 7, [{ kind: 'load', frames: LOAD_FADE_FRAMES }, { kind: 'pickup', frames: 1 }]))).toBe(null);
    });
    it('a mismatch carries its scalar values (predicted, real); objects are omitted', () => {
        const a = { staging: { seam: { time: 5134, items: { hasSword: false } }, inventory_slots: [] } };
        const b = { staging: { seam: { time: 5136, items: { hasSword: true } }, inventory_slots: [3] } };
        expect(mismatchValues(a, b, ['staging.seam.time', 'staging.seam.items.hasSword', 'staging.inventory_slots.length', 'staging.seam']))
            .toEqual({ 'staging.seam.time': [5134, 5136], 'staging.seam.items.hasSword': [false, true], 'staging.inventory_slots.length': [0, 1] });
    });
});

describe('⛓ SOLVE AHEAD — the adopted plan\'s key digest (what a row compares the PLAYED keys to)', () => {
    it('is the keys tick by tick, order-free within a tick, and changes with any key or tick', () => {
        const a = [new Set(['right', 'up']), new Set([])];
        expect(keysDigest(a)).toBe(keysDigest([new Set(['up', 'right']), new Set()]));
        expect(keysDigest(a)).not.toBe(keysDigest([new Set(['right']), new Set()]));
        expect(keysDigest(a)).not.toBe(keysDigest([new Set(['right', 'up'])]));
        expect(keysDigest([])).toMatch(/^[0-9a-f]{8}$/);
    });
});

describe('⛓ A WRITE OF start — the service Proxy\'s set trap (slice solve-ahead-proxy-set-trap)', () => {
    /** The harness's request capture, verbatim in shape (tutorialTests.js `startRequestCapture`): wrap `svc.start` once. */
    function capture(svc) {
        const seen = [];
        const start = svc.start.bind(svc);
        svc.start = (request, opts) => { seen.push(request.name); return start(request, opts); };
        return seen;
    }
    /** `rig()` with the capture installed BEFORE the first solve, hop 1 (level 2) READY. */
    function wrappedReady() {
        const r = rig();
        const realLiveStart = r.live.start;
        const seen = capture(r.sa.service);
        r.sa.api.setGoals([goal(0), goal(2), goal(3)]);
        const h0 = r.sa.service.start(req(0), {});
        r.live.answer(0, { ok: true, plan: plan('p0') });
        r.timers.flush();
        r.ahead.answer(0, { ok: true, plan: plan('p2') });
        r.timers.flush();
        return { ...r, realLiveStart, seen, h0 };
    }

    it('the wrapper is called ONCE per start, and the live worker once per live solve (no recursion)', () => {
        const { live, seen, sa, h0 } = wrappedReady();
        expect(h0).toBe(live.handles[0]);
        expect(seen).toEqual(['r-0']);
        expect(live.handles.length).toBe(1);
        sa.service.start(req(2), {});
        expect(seen).toEqual(['r-0', 'r-2']);
        expect(live.handles.length).toBe(1); // level 2 was adopted: the live worker is not asked
    });

    it('the wrapper\'s call reaches the adopt path: an EXACT entry is adopted through it', () => {
        const { events, sa, seen } = wrappedReady();
        const h = sa.service.start(req(2), { attempt: { retry: 0, budgets: [640] } });
        expect(seen.at(-1)).toBe('r-2');
        expect(h.adopted).toBe(true);
        expect(h.result.plan.tag).toBe('p2');
        expect(events.filter((e) => e.type === 'adopted')).toEqual([expect.objectContaining({ level: 2, inFlight: false })]);
        expect(sa.api.stats).toMatchObject({ adopted: 1, mismatched: 0, liveSolves: 1 });
    });

    it('`live.start` is unchanged by the write: still the worker\'s real start', () => {
        const { live, realLiveStart } = wrappedReady();
        expect(live.start).toBe(realLiveStart);
        expect(Object.prototype.hasOwnProperty.call(live, 'start')).toBe(true);
    });

    it('no write: every read of `service.start` is the SAME function (the path as before); delete restores it', () => {
        const { sa, live } = rig();
        const original = sa.service.start;
        expect(sa.service.start).toBe(original);
        expect(original).not.toBe(live.start);
        const wrapper = (request, opts) => original(request, opts);
        sa.service.start = wrapper;
        expect(sa.service.start).toBe(wrapper);
        expect(delete sa.service.start).toBe(true);
        expect(sa.service.start).toBe(original);
        expect(typeof live.start).toBe('function');
    });

    it('a write of any OTHER property passes through to `live`, as its reads do', () => {
        const { sa, live } = rig();
        sa.service.extra = 5;
        expect(live.extra).toBe(5);
        expect(sa.service.extra).toBe(5);
        expect(sa.service.solveAhead).toBe(sa.api);
    });
});

describe('⛓ UI HANDOVER (slice seedling-solve-ahead-ui-handover) — what the Solver section reads off the chain', () => {
    it('Q5: the AHEAD service is marked `isAhead` (the live one is not), so a feed tags its notes `ahead` end to end', () => {
        const { live, ahead, sa } = rig();
        expect(ahead.isAhead).toBe(true);
        expect(sa.api.aheadService.isAhead).toBe(true);
        expect(live.isAhead).toBeUndefined();
        expect(sa.service.isAhead).toBeUndefined();
        // the real feed over both services: the ahead service's note arrives tagged, the live one's does not
        const subs = new Map();
        for (const svc of [sa.service, ahead]) svc.subscribeProgress = (fn) => { subs.set(svc, fn); return () => subs.delete(svc); };
        const heard = [];
        const feed = createSolveProgressFeed({ getServices: () => [sa.service, ahead], onNote: (n) => heard.push(n),
            timers: { setInterval: () => 1, clearInterval: () => {} } });
        feed.open();
        subs.get(ahead)({ solveId: 0, snapshot: { seq: 1 }, final: false });
        subs.get(sa.service)({ solveId: 0, snapshot: { seq: 1 }, final: false });
        expect(heard.map((n) => n.ahead === true)).toEqual([true, false]);
        feed.close();
    });

    it('the chain\'s events name the AHEAD solve (`solveId` = its handle id, the progress notes\' id) and the room the bot was in (`fromLevel`)', () => {
        const { live, ahead, timers, events, sa } = rig();
        sa.api.setGoals([goal(0), goal(2), goal(3)]);
        sa.service.start(req(0), {});
        live.answer(0, { ok: true, plan: plan('p0') });
        timers.flush();
        ahead.answer(0, { ok: true, plan: plan('p2') });
        timers.flush();
        const of = (type, level) => events.find((e) => e.type === type && e.level === level);
        expect(of('solving', 2)).toMatchObject({ solveId: 0, fromLevel: 0 });
        expect(of('ready', 2)).toMatchObject({ solveId: 0, fromLevel: 0, ticks: 1 });
        expect(of('solving', 3)).toMatchObject({ solveId: 1, fromLevel: 0 });
        // the bot reaches room 2: adopted (ended), naming solve #0
        const h = sa.service.start(req(2), {});
        expect(h.id).toBe('ahead-0');
        expect(of('adopted', 2)).toMatchObject({ solveId: 0, fromLevel: 0, inFlight: false, ticks: 1 });
        // room 3 asked with a different request: the mismatch names solve #1, still in flight
        sa.service.start(req(3, { name: 'other', live: { digest: 'x', row: { level: 3, x: 8, y: 8, deaths: 0 } } }), {});
        expect(of('mismatch', 3)).toMatchObject({ solveId: 1, fromLevel: 0 });
    });

    it('an ahead solve adopted IN FLIGHT names its solve too, and its `ready` follows when it ends', () => {
        const { live, ahead, timers, events, sa } = rig();
        sa.api.setGoals([goal(0), goal(2)]);
        sa.service.start(req(0), {});
        live.answer(0, { ok: true, plan: plan('p0') });
        timers.flush();
        sa.service.start(req(2), {});
        expect(events.find((e) => e.type === 'adopted')).toMatchObject({ solveId: 0, fromLevel: 0, inFlight: true });
        ahead.answer(0, { ok: true, plan: plan('p2') });
        timers.flush();
        expect(events.find((e) => e.type === 'ready' && e.level === 2)).toMatchObject({ solveId: 0, ticks: 1 });
    });
});
