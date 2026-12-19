/**
 * ⛓ DASH-ONLY WINDOW (slice `seedling-js-dash-window`, ⚖ the user 2026-10-16: hammer's DS → *"Build the best shape,
 * OFF"*) — the switch `DASH_ONLY_WINDOW` (`dashOnlyWindowHook.js`; default ON since ⛓ the dash flip, the user
 * 2026-10-16: *"Prepare the flip"*, so off-default is now OFF) makes the full pass's upgrade window
 * count only `sword-dash` asks and trip only there; every other site runs on the whole budget. The AXE_DODGE hook's
 * pattern (`axeDodgeAskHook.test.js`): a flashPanel setting `default | on | off`, the JS page and the wasm engine
 * apply it, a solve WORKER (its own module copy) runs the value the request carries, and ⚖ "identical plans on every
 * machine" — at the default the request is byte-identical to today's, off-default it is STAMPED, and so is the answer.
 *
 * ── THE MUTATION LIST (run during development, each row's catcher named) ──
 *   m1 count EVERY site against the window with the switch ON (today's rule)
 *        -> 'ON: a non-dash site past the window does NOT trip …' and 'L4 … ON upgrades at 75' red
 *   m2 stamp at the default (`dashOnlyWindowStamp` returns the value always)
 *        -> 'the default adds no field …' and 'at the default nothing is stamped' red
 *   m3 the solver ignores the switch (`solveAnytime` never passes `dashOnly`)
 *        -> 'L4 … ON upgrades at 75' and the worker row red
 *   m4 the wasm engine ignores the knob (no `applyDashOnly()` before a start)
 *        -> `seedlingWasmPlayback.test.js` '⛓ DASH-ONLY WINDOW — the knob …' reds
 */
import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker as NodeWorker } from 'node:worker_threads';

import {
    DASH_ONLY_WINDOW, DASH_ONLY_WINDOW_DEFAULT, applyDashOnlyWindow, dashOnlyWindowStamp, formatDashOnlyWindow,
    parseDashOnlyWindow, withDashOnlyWindow,
} from './dashOnlyWindowHook.js';
import { createJsRuntime } from './jsRuntimeCore.js';
import {
    ANYTIME_PASSES, createInPlaceSolveService, createWorkClock, liveOf, passShouldStop, solveAnytime, SOLVER_BUDGET_WORK,
    SOLVER_UPGRADE_WINDOW_WORK,
} from './jsRuntimeSolver.js';
import { createWorkerSolveService, stampHooks } from './jsRuntimeSolveService.js';
import { DEADLINE_SITES, withDashWindowRefill } from './solverBot.js';
import { indexLevels, levelSourceFromAtlas } from './atlasSource.js';
import { register } from '../flashPanel/index.js';
import {
    DASH_ONLY_WINDOW_SETTING_KEY, DASH_ONLY_WINDOW_SETTING_PROP, dashOnlyWindowOverride, dashOnlyWindowPageParam,
} from '../flashPanel/seedlingDashOnlyWindowSettings.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const [DASHLESS, FULL] = ANYTIME_PASSES;

function settingsSchema() {
    let schema = null;
    const api = new Proxy({}, { get: (_t, name) => (...a) => { if (name === 'registerSettingsSchema') schema = a[0]; } });
    register(api);
    return schema;
}

describe('the switch, the setting and the page query', () => {
    afterEach(() => applyDashOnlyWindow(null));

    // ⛓ dash flip (the user, 2026-10-16): the default is ON.
    it('the default is ON (no env opt-out here), read once at import; the setting is default | on | off, schema default `default`', () => {
        expect(DASH_ONLY_WINDOW_DEFAULT).toBe(true);
        expect(DASH_ONLY_WINDOW.enabled).toBe(true);
        const props = settingsSchema()?.properties ?? {};
        expect(props[DASH_ONLY_WINDOW_SETTING_PROP]).toMatchObject({ type: 'string', enum: ['default', 'on', 'off'], default: 'default' });
        expect(DASH_ONLY_WINDOW_SETTING_KEY).toBe(`moduleSettings.flashPanel.${DASH_ONLY_WINDOW_SETTING_PROP}`);
        // the 640 / 85 defaults are untouched
        expect([SOLVER_BUDGET_WORK, SOLVER_UPGRADE_WINDOW_WORK]).toEqual([640, 85]);
    });

    it('`default` (and anything unknown) is no override and no page parameter; parse ∘ format is the identity', () => {
        for (const v of ['default', undefined, null, true]) {
            expect(dashOnlyWindowOverride(v)).toBeNull();
            expect(dashOnlyWindowPageParam(v)).toBe('');
        }
        expect(parseDashOnlyWindow(formatDashOnlyWindow(true))).toBe(true);
        expect(parseDashOnlyWindow(formatDashOnlyWindow(false))).toBe(false);
        expect(() => parseDashOnlyWindow('maybe', '?dashOnlyWindow=')).toThrow(/\?dashOnlyWindow= is "maybe"/);
        expect(parseDashOnlyWindow(new URLSearchParams(dashOnlyWindowPageParam('on')).get('dashOnlyWindow'))).toBe(true);
    });

    it('at the default nothing is stamped (forcing the default\'s own value is still the default); off-default the stamp is the value', () => {
        expect(dashOnlyWindowStamp()).toBeNull();
        applyDashOnlyWindow(true);
        expect(dashOnlyWindowStamp()).toBeNull();
        applyDashOnlyWindow(false);
        expect(dashOnlyWindowStamp()).toBe(false);
        applyDashOnlyWindow(null);
        expect(DASH_ONLY_WINDOW.enabled).toBe(true);
        expect(withDashOnlyWindow(false, () => DASH_ONLY_WINDOW.enabled)).toBe(false);
        expect(DASH_ONLY_WINDOW.enabled).toBe(true);
    });
});

/** Drive one pass's deadline over `sites`: what each call answered, which bound tripped first, the units spent. */
function drive(p, opts, sites) {
    const work = createWorkClock();
    const limit = {};
    const f = passShouldStop(p, { budgetWork: SOLVER_BUDGET_WORK, windowWork: SOLVER_UPGRADE_WINDOW_WORK, ...opts, work, limit });
    return { out: sites.map((s) => f(s)), limit: limit.first ?? null, units: work.units };
}
const rep = (n, site) => new Array(n).fill(site);
const W = SOLVER_UPGRADE_WINDOW_WORK;

describe('passShouldStop — ON counts only `sword-dash` against the window; OFF is today\'s rule exactly', () => {
    it('ON: a non-dash site past the window does NOT trip (it runs on the whole budget); a dash ask past the window does', () => {
        const nonDash = drive(FULL, { planInHand: true, dashOnly: true }, rep(W + 100, 'detour'));
        expect(nonDash).toEqual({ out: rep(W + 100, false), limit: null, units: W + 100 });
        // W dash asks pass, the (W+1)th trips — `window` — however many other units were spent before them
        const dash = drive(FULL, { planInHand: true, dashOnly: true }, [...rep(200, 'walk'), ...rep(W + 1, 'sword-dash')]);
        expect(dash.out.slice(0, 200 + W).every((x) => x === false)).toBe(true);
        expect(dash.out.at(-1)).toBe(true);
        expect(dash.limit).toBe('window');
        // and a non-dash site after the dash trip still runs (the window trips only `sword-dash`)
        const after = drive(FULL, { planInHand: true, dashOnly: true }, [...rep(W + 1, 'sword-dash'), 'block-route']);
        expect(after.out.slice(-2)).toEqual([true, false]);
    });

    it('ON: the BUDGET still counts every ask and trips every site (`budget` first)', () => {
        const r = drive(FULL, { planInHand: true, dashOnly: true }, [...rep(SOLVER_BUDGET_WORK, 'detour'), 'detour']);
        expect(r.out.at(-1)).toBe(true);
        expect(r.out.slice(0, -1).every((x) => x === false)).toBe(true);
        expect(r.limit).toBe('budget');
        const d = drive(FULL, { planInHand: true, dashOnly: true }, [...rep(SOLVER_BUDGET_WORK - 1, 'detour'), 'sword-dash', 'sword-dash']);
        expect(d).toMatchObject({ limit: 'budget', out: [...rep(SOLVER_BUDGET_WORK, false), true] });
    });

    it('ON changes nothing where there is no window: no plan in hand, the dashless pass, no budget', () => {
        const sites = [...rep(W + 5, 'sword-dash'), ...rep(W + 5, 'walk')];
        for (const [p, planInHand] of [[FULL, false], [DASHLESS, true], [DASHLESS, false]]) {
            expect(drive(p, { planInHand, dashOnly: true }, sites)).toEqual(drive(p, { planInHand }, sites));
        }
        expect(passShouldStop(FULL, { budgetWork: null, windowWork: 3, planInHand: true, work: createWorkClock(), dashOnly: true })).toBeNull();
    });

    it('OFF (absent, or false) is byte-identical to today: every site trips at the window, the same calls, the same `limit`', () => {
        const mixed = DEADLINE_SITES.flatMap((s, i) => rep(i + 3, s));
        for (const planInHand of [true, false]) {
            const today = drive(FULL, { planInHand }, mixed);
            expect(drive(FULL, { planInHand, dashOnly: false }, mixed)).toEqual(today);
        }
        // today's rule, for the record: with a plan in hand the (W+1)th unit trips whatever its site
        const t = drive(FULL, { planInHand: true }, rep(W + 1, 'detour'));
        expect(t).toMatchObject({ limit: 'window' });
        expect(t.out.at(-1)).toBe(true);
    });
});

const MAP = JSON.parse(readFileSync(join(ROOT, 'frontend/modules/flashPanel/atlases/seedling-map.json'), 'utf8'));
const SRC = levelSourceFromAtlas(indexLevels(MAP));
/** `jsRuntimeSolverShouldStop.test.js`'s witness: L4 (16,16) with the sword → its stairs (dashless 255 t, full 219 t). */
function l4StairsSword() {
    const rt = createJsRuntime();
    rt.setVanilla(MAP);
    rt.queueItems([{ class: 'Main', property: 'hasSword', value: true }]);
    rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [4, 16, 16] }]);
    rt.tick();
    const s = rt.session;
    const tp = rt.run.world.teleporters[0];
    return { staging: s.staging, perTick: s.perTick, live: liveOf(rt.run), levelSource: SRC, name: 'dash-only-L4',
        solverGoal: { kind: 'reach-exit', exit: { x: tp.x, y: tp.y } }, scratchPersistence: rt.run.scratchPersistence === true };
}
const counter = () => { let n = 0; return () => n++; };
// `modelHits` (HIT_AWARE_ANSWER, ON since the HIT-FLIP) is the plan's hit verdict, pinned in `hammerHitTiebreak.test.js`;
// these rows pin the passes' windows and budgets, so it drops with the wall-clock `ms`.
const rows = (r) => r.passes.map(({ ms, modelHits, ...row }) => row);

describe('the solver honours it — L4 stairs with the sword (the full pass: 61 units; today it needs a window of 84)', () => {
    // ⛓ planning-14's wave-32 flip (signed by hammer-2 2026-10-26): `holdWaitPriced` prices L4's hold tail, so each pass
    //   does 4 more units (dashless 19 → 23, full 57 → 61; the same 255 t / 219 t). The whole-pass threshold is 84
    //   (MEASURED: 83 ships dashless), one unit under the shipped 85 (was 76, nine under).
    // ⛓ dash flip (the user, 2026-10-16): ON is the default (unstamped), OFF the off-default value (stamped).
    it('window 75: OFF cuts the WHOLE full pass and ships the dashless 255 t — stamped; ON (the default) lets its non-dash work run on the budget and upgrades to 219 t', () => {
        const at = (dashOnlyWindow) => solveAnytime({ ...l4StairsSword(), budgetWork: SOLVER_BUDGET_WORK, upgradeWindowWork: 75,
            ...(dashOnlyWindow === undefined ? {} : { dashOnlyWindow }) }, { clock: counter() });
        const off = at(false);
        expect(off.plan.pass).toBe('dashless');
        expect(rows(off)[1]).toMatchObject({ pass: 'full', ok: false, kind: 'refusal', limit: 'window' });
        expect([off.dashOnlyWindow, off.plan.dashOnlyWindow]).toEqual([false, false]);
        const on = at(undefined);
        expect(rows(on)).toEqual([{ pass: 'dashless', ok: true, kind: null, ticks: 255, work: 23 },
            { pass: 'full', ok: true, kind: null, ticks: 219, work: 61 }]);
        expect(on.plan.pass).toBe('full');
        expect('dashOnlyWindow' in on).toBe(false);
        expect(DASH_ONLY_WINDOW.enabled).toBe(true);
    }, 120000);

    it('ON: the smallest window that holds the full pass\'s dash asks is 39 (219 t); at 38 the full pass trips at `sword-dash` (never `walk`), keeping the partial schedule that dash scan returns', () => {
        // ⛓ a recorded BEFORE row: `DASH_WINDOW_REFILL` OFF (ON by default since the speed-pit flip, ⚖ the maintainer
        // 2026-12-16; ON, the refill pass ships 219 t at 38 too)
        const at = (w) => withDashWindowRefill(false, () => solveAnytime({ ...l4StairsSword(), budgetWork: SOLVER_BUDGET_WORK,
            upgradeWindowWork: w, dashOnlyWindow: true }, { clock: counter() }));
        const fits = at(39);
        expect(rows(fits)[1]).toEqual({ pass: 'full', ok: true, kind: null, ticks: 219, work: 61 });
        const short = at(38);
        expect(rows(short)[1]).toMatchObject({ pass: 'full', ok: true, deadline: 'sword-dash', limit: 'window' });
        expect(short.plan.solution.length).toBe(235);
        // a 1-unit window: today the full pass refuses at its first ask (`walk`); ON it runs and trips only at `sword-dash`
        const one = at(1);
        expect(rows(one)[1]).toMatchObject({ pass: 'full', ok: true, deadline: 'sword-dash', limit: 'window' });
    }, 120000);
});

/** A fake worker: what the service POSTS. */
function postedBy(run) {
    const posted = [];
    const service = createWorkerSolveService({ createWorker: () => ({ onmessage: null, onerror: null,
        postMessage: (m) => posted.push(m), terminate() {} }) });
    run(service);
    service.dispose();
    return posted;
}
const REQUEST = { staging: { boot: { level: 1, x: 0, y: 0 } }, perTick: [], live: {}, solverGoal: { kind: 'reach-exit' },
    budgetWork: SOLVER_BUDGET_WORK, upgradeWindowWork: SOLVER_UPGRADE_WINDOW_WORK, source: { records: new Map() } };

describe('the request: byte-identical at the default, stamped only off-default', () => {
    it('the default adds no field (today\'s request key list exactly)', () => {
        const [msg] = postedBy((s) => s.start({ ...REQUEST }));
        expect('dashOnlyWindow' in msg.request).toBe(false);
        expect(JSON.stringify(Object.keys(msg.request))).toBe(JSON.stringify(Object.keys({ ...REQUEST })));
    });

    it('`stampHooks` is the service\'s one stamping door, exported for the sweep\'s request CAPTURE: it adds exactly what the service posts', () => {
        expect(stampHooks({ ...REQUEST })).toEqual({ ...REQUEST });
        const [msg] = withDashOnlyWindow(false, () => postedBy((s) => s.start({ ...REQUEST })));
        const { source, ...posted } = msg.request;
        const { source: _s, ...stamped } = withDashOnlyWindow(false, () => stampHooks({ ...REQUEST }));
        expect(stamped).toEqual(posted);
        expect(stamped.dashOnlyWindow).toBe(false);
        // the lab captures the stamped copy, not the engine's pre-stamp request
        const lab = readFileSync(join(ROOT, 'scripts/procgen/seedlingDivergenceLab.js'), 'utf8');
        expect(lab).toMatch(/const posted = stampHooks\(\{ \.\.\.request \}\);/);
        expect(lab).toMatch(/tap\.solves\.push\(\{ request: posted,/);
    });

    it('an off-default value of the posting instance rides on the request', () => {
        const [msg] = withDashOnlyWindow(false, () => postedBy((s) => s.start({ ...REQUEST })));
        expect(msg.request.dashOnlyWindow).toBe(false);
        expect(DASH_ONLY_WINDOW.enabled).toBe(true);
    });
});

const ENTRY = new URL('./jsRuntimeSolveWorker.js', import.meta.url).href;
function nodeWorker() {
    const w = new NodeWorker(`
        const { parentPort } = require('node:worker_threads');
        globalThis.self = {
            postMessage: (m) => parentPort.postMessage(m),
            set onmessage(fn) { parentPort.on('message', (data) => fn({ data })); },
        };
        import(${JSON.stringify(ENTRY)});
    `, { eval: true });
    const adapter = { onmessage: null, onerror: null, postMessage: (m) => w.postMessage(m), terminate: () => w.terminate() };
    w.on('message', (data) => adapter.onmessage?.({ data }));
    w.on('error', (err) => adapter.onerror?.({ message: err.message }));
    return adapter;
}

describe('the WORKER (its own module copy) solves under the request\'s value, and says so', () => {
    it('L4 at window 75 through a real worker: the posting instance OFF → the worker ships the dashless 255 t and stamps `dashOnlyWindow: false`; at the default (ON) it upgrades to 219 t, unstamped', async () => {
        const service = createWorkerSolveService({ createWorker: nodeWorker });
        const ask = async (request) => {
            const h = service.start(request);
            for (let i = 0; i < 12000 && !h.settled; i += 1) await new Promise((r) => { setTimeout(r, 10); });
            expect(h.settled).toBe(true);
            return h.result;
        };
        try {
            const { levelSource, ...tape } = l4StairsSword();
            const req = () => ({ ...tape, budgetWork: SOLVER_BUDGET_WORK, upgradeWindowWork: 75, source: { records: indexLevels(MAP) } });
            const off = await withDashOnlyWindow(false, () => ask(req()));
            expect(off.ok).toBe(true);
            expect([off.plan.pass, off.plan.solution.length, off.dashOnlyWindow, off.plan.dashOnlyWindow]).toEqual(['dashless', 255, false, false]);
            const plain = await ask(req());
            expect([plain.plan.pass, plain.plan.solution.length]).toEqual(['full', 219]);
            expect(plain.dashOnlyWindow).toBeUndefined();
        } finally { service.dispose(); }
    }, 240000);

    it('in place (no budget, so the switch is inert) the stamp still names the value an off-default instance solved under', () => {
        const svc = createInPlaceSolveService();
        const req = { ...REQUEST, staging: { boot: { level: 999, x: 0, y: 0 } } };
        expect(withDashOnlyWindow(false, () => svc.start({ ...req }).result).dashOnlyWindow).toBe(false);
        expect(svc.start({ ...req }).result.dashOnlyWindow).toBeUndefined();
        expect(DASH_ONLY_WINDOW.enabled).toBe(true);
    });
});
