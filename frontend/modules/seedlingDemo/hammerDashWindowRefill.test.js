/**
 * ⛓ SEEDLING HAMMER-PHASE L12-DASH (`seedling-hammer-l12-dash`; ⚖ the user 2026-12-05: *"Investigate why the solver
 * gives up on finding dash opportunities in L12."*, on the JS runtime page) — `DASH_WINDOW_REFILL`, ON by default
 * since the speed-pit flip (⚖ the maintainer 2026-12-16); every row below names its arm with `withDashWindowRefill`.
 *
 * MEASURED: every long L12 corridor's full pass reads "full stopped at its deadline (sword-dash)". The dash-only window
 * (`DASH_ONLY_WINDOW`, 85 `sword-dash` asks) trips while the scan is still certifying windows: four previews per start
 * tick, so the cut lands ~20 rejected start ticks into a 300–500-tick corridor, and only the windows accepted before it
 * are kept (`DASH_KEEP_PARTIAL`). ON, a full pass the window cut is asked once more after the passes (`dash-refill`),
 * its window counting the asks since the scan's last ACCEPTED window, to the attempt's 640-unit budget; its plan
 * replaces the one in hand only when `betterAnswer` prefers it.
 *
 * Rows:
 *  1. the switch ships ON, toggles, and is carried by the env channel once;
 *  2. THE WITNESS — `level_12__r0c19 <- in_L0_304_176 -> exit:out_teleporter_168_368` (the divergence sweep's capture;
 *     the JS runtime page's first L12 solve is the same leg): OFF 475 t (the window cut it), ON 328 t from the
 *     `dash-refill` pass, hits 0 both — the unwindowed scan's keys;
 *  3. control, NEVER WORSE — `level_12__r0c19 <- in_L36_32_128 -> exit:out_teleporter_0_80`: the refill pass refuses
 *     (its fuller dash walk leaves L12 through another door; the hand-over in the report), and OFF's 371 t ships;
 *  4. control — leg 108 (`… in_L0_304_176 -> exit:out_teleporter_432_352`; its cut lands after its last acceptance):
 *     the refill pass finds the same 328 t, which does not replace the plan in hand; its cost is named;
 *  5. control — a corridor whose window never trips (L4 stairs with the sword): ON is OFF, units and keys;
 *  6. under the whole-pass window (`DASH_ONLY_WINDOW` OFF) the switch does nothing;
 *  7. THE PASS GUARD (`dashRefillPassOf`): no pass of the caller's list matches the cut row → no refill, the plan in
 *     hand ships (before the guard `dashRefillPass` got `undefined` and `solveAnytime` threw on `p.stop`).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import { restoreRequest } from '../../../scripts/procgen/seedlingSolveRequestCodec.js';
import { createJsRuntime } from './jsRuntimeCore.js';
import { ANYTIME_PASSES, dashRefillPassOf, liveOf, solveAnytime, SOLVER_BUDGET_WORK, SOLVER_UPGRADE_WINDOW_WORK } from './jsRuntimeSolver.js';
import { withDashOnlyWindow } from './dashOnlyWindowHook.js';
import { indexLevels, levelSourceFromAtlas } from './atlasSource.js';
import { DASH_WINDOW_REFILL, DASH_WINDOW_REFILL_DEFAULT, withDashDoorCheck, withDashWindowRefill } from './solverBot.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '../../..');
const ENV = globalThis.process?.env ?? {};
const MAP = JSON.parse(readFileSync(join(ROOT, 'frontend/modules/flashPanel/atlases/seedling-map.json'), 'utf8'));
const SRC = levelSourceFromAtlas(indexLevels(MAP));
const counter = () => { let n = 0; return () => n++; };
const fixture = (...p) => JSON.parse(gunzipSync(readFileSync(join(HERE, 'fixtures', ...p))).toString('utf8'));

const LEG101 = fixture('hammer-l12-dash', 'leg101-l12-request.json.gz');
const LEG108 = fixture('hammer-dashwin', 'leg108-l12-request.json.gz');
const LEG130 = fixture('hammer-l12-dash', 'leg130-l12-request.json.gz');

/**
 * A captured leg solved under the refill switch `on` (window `w`; null = the request's own 85). ⛓ These rows were
 * recorded before `DASH_DOOR_CHECK` (ON by default since the speed-pit flip, ⚖ the maintainer 2026-12-16), so they run
 * with it OFF and keep their values; ON, leg 130's refill pass ships 316 t (`hammerDashDoorCheck.test.js` row 3).
 */
function legAt(F, on, w = null) {
    const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(F.requests[0].request);
    const a = withDashDoorCheck(false, () => withDashWindowRefill(on, () => solveAnytime({ ...tape, source,
        levelSource: levelSourceFromAtlas(source.records), ...(w === null ? {} : { upgradeWindowWork: w }) },
    { passes, clock: counter() })));
    return { ticks: a.plan.solution.length, pass: a.plan.pass, keys: JSON.stringify(a.plan.solution.map((k) => [...k])),
        passes: a.passes.map(({ ms, ...r }) => r), work: a.work, window: tape.upgradeWindowWork };
}

/** `dashOnlyWindow.test.js`'s witness: L4 (16,16) with the sword → its stairs (dashless 255 t, full 219 t). */
function l4StairsSword() {
    const rt = createJsRuntime();
    rt.setVanilla(MAP);
    rt.queueItems([{ class: 'Main', property: 'hasSword', value: true }]);
    rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [4, 16, 16] }]);
    rt.tick();
    const s = rt.session;
    const tp = rt.run.world.teleporters[0];
    return { staging: s.staging, perTick: s.perTick, live: liveOf(rt.run), levelSource: SRC, name: 'l12-dash-L4',
        solverGoal: { kind: 'reach-exit', exit: { x: tp.x, y: tp.y } }, scratchPersistence: rt.run.scratchPersistence === true };
}

describe('DASH_WINDOW_REFILL — the switch', () => {
    it.skipIf(ENV.SEEDLING_DASH_WINDOW_REFILL !== undefined)('ships ON and toggles', () => {
        expect(DASH_WINDOW_REFILL_DEFAULT).toBe(true);
        expect(DASH_WINDOW_REFILL.enabled).toBe(true);
        expect(withDashWindowRefill(false, () => DASH_WINDOW_REFILL.enabled)).toBe(false);
        expect(DASH_WINDOW_REFILL.enabled).toBe(true);
    });

    it('the env channel carries it, once', async () => {
        const { SOLVER_ENV_NAMES } = await import('./solverEnvChannel.js');
        expect([...SOLVER_ENV_NAMES].filter((n) => n === 'SEEDLING_DASH_WINDOW_REFILL')).toHaveLength(1);
    });
});

describe('DASH_WINDOW_REFILL — rows', () => {
    it('THE WITNESS: level_12__r0c19 <- in_L0_304_176 -> exit:out_teleporter_168_368 — OFF 475 t (window cut), ON 328 t (hits 0)', () => {
        expect(LEG101.key).toBe('level_12__r0c19 <- in_L0_304_176 -> exit:out_teleporter_168_368');
        const off = legAt(LEG101, false);
        const on = legAt(LEG101, true);
        const dashless = { pass: 'dashless', ok: true, kind: null, ticks: 521, work: 34, modelHits: { hits: 0, deaths: 0 } };
        const full = { pass: 'full', ok: true, kind: null, ticks: 475, work: 118, deadline: 'sword-dash', limit: 'window', modelHits: { hits: 0, deaths: 0 } };
        expect(off.window).toBe(SOLVER_UPGRADE_WINDOW_WORK);
        expect([off.pass, off.ticks, off.passes]).toEqual(['full', 475, [dashless, full]]);
        expect([on.pass, on.ticks, on.passes]).toEqual(['dash-refill', 328, [dashless, full,
            { pass: 'dash-refill', ok: true, kind: null, ticks: 328, work: 217, modelHits: { hits: 0, deaths: 0 } }]]);
        expect([off.ticks - on.ticks, on.work - off.work]).toEqual([147, 217]);
        // the refill pass's plan is the unwindowed scan's (the window = the whole budget)
        expect(on.keys).toBe(legAt(LEG101, false, SOLVER_BUDGET_WORK).keys);
    }, 120000);

    it('control, NEVER WORSE: level_12__r0c19 <- in_L36_32_128 -> exit:out_teleporter_0_80 — the refill pass refuses, OFF\'s 371 t ships', () => {
        expect(LEG130.key).toBe('level_12__r0c19 <- in_L36_32_128 -> exit:out_teleporter_0_80');
        const off = legAt(LEG130, false);
        const on = legAt(LEG130, true);
        expect([off.pass, off.ticks]).toEqual(['full', 371]);
        expect([on.pass, on.ticks, on.keys === off.keys]).toEqual(['full', 371, true]);
        expect(on.passes.slice(0, 2)).toEqual(off.passes);
        expect(on.passes[2]).toEqual({ pass: 'dash-refill', ok: false, kind: 'refusal', ticks: null, work: 152 });
    }, 120000);

    it('control — leg 108 (the window cut lands after its last acceptance): the refill finds the same 328 t; OFF\'s plan stays', () => {
        const off = legAt(LEG108, false);
        const on = legAt(LEG108, true);
        expect([off.ticks, on.ticks, on.pass, on.keys === off.keys]).toEqual([328, 328, 'full', true]);
        expect(on.passes.slice(0, 2)).toEqual(off.passes);
        expect(on.passes[2]).toEqual({ pass: 'dash-refill', ok: true, kind: null, ticks: 328, work: 200, cut: 'window',
            modelHits: { hits: 0, deaths: 0 } });
    }, 120000);

    it('control — a window that never trips (L4 stairs, sword): ON is OFF, units and keys', () => {
        const at = (on) => {
            const a = withDashWindowRefill(on, () => solveAnytime({ ...l4StairsSword(), budgetWork: SOLVER_BUDGET_WORK,
                upgradeWindowWork: SOLVER_UPGRADE_WINDOW_WORK }, { clock: counter() }));
            return { keys: JSON.stringify(a.plan.solution.map((k) => [...k])), passes: a.passes.map(({ ms, ...r }) => r) };
        };
        const [off, on] = [at(false), at(true)];
        expect(on).toEqual(off);
        expect(on.passes.map((r) => [r.ticks, r.work, r.limit ?? null])).toEqual([[255, 23, null], [219, 61, null]]);
    }, 120000);

    it('under the whole-pass window (DASH_ONLY_WINDOW OFF) the switch does nothing', () => {
        const off = withDashOnlyWindow(false, () => legAt(LEG101, false));
        const on = withDashOnlyWindow(false, () => legAt(LEG101, true));
        expect(on).toEqual(off);
    }, 120000);
});

describe('DASH_WINDOW_REFILL — the pass guard (dashRefillPassOf)', () => {
    it('names the cut `stop: window` pass, else null', () => {
        const cut = [{ pass: 'dashless', limit: null }, { pass: 'full', limit: 'window', deadline: 'sword-dash' }];
        expect(dashRefillPassOf(ANYTIME_PASSES, cut)).toBe(ANYTIME_PASSES.find((p) => p.pass === 'full'));
        expect(dashRefillPassOf(ANYTIME_PASSES, [{ pass: 'other', limit: 'window', deadline: 'sword-dash' }])).toBe(null);
        expect(dashRefillPassOf([], cut)).toBe(null);
        expect(dashRefillPassOf(ANYTIME_PASSES.filter((p) => p.stop !== 'window'), cut)).toBe(null);
    });

    it('ON, the caller\'s pass list loses the cut pass after it ran: no refill, OFF\'s 475 t ships (unguarded it threw)', () => {
        const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(LEG101.requests[0].request);
        const list = [...passes];
        // the listener empties the caller's list once the window pass has run: `passes.find` then matches nothing
        const onPass = (one) => { if (one.pass === 'full') list.length = 0; };
        const a = withDashWindowRefill(true, () => solveAnytime({ ...tape, source, levelSource: levelSourceFromAtlas(source.records) },
            { passes: list, onPass, clock: counter() }));
        expect([a.ok, a.plan.pass, a.plan.solution.length]).toEqual([true, 'full', 475]);
        expect(a.passes.map((r) => r.pass)).toEqual(['dashless', 'full']);
        expect(a.passes[1]).toMatchObject({ limit: 'window', deadline: 'sword-dash' });
    }, 120000);
});
