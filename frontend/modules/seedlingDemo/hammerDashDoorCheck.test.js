/**
 * ⛓ SEEDLING HAMMER-PHASE L12-DOOR (`seedling-hammer-l12-door`; ⚖ the user 2026-12-06: *"L12 wrong-door dash
 * crossing"*) — `DASH_DOOR_CHECK`, ON by default since the speed-pit flip (⚖ the maintainer 2026-12-16); every row
 * below names its arm with `withDashDoorCheck` (and `withDashWindowRefill`).
 *
 * MEASURED: `planSwordDash` compared crossed with not-crossed only. On
 * `level_12__r0c19 <- in_L36_32_128 -> exit:out_teleporter_0_80` the unwindowed scan certifies a window at walk-offset
 * 251 (prefix [0,2,8,14], 270 t against 356) whose walk crosses teleporter 3 to level 35; the undashed walk crosses
 * teleporter 0 to level 0. The drive arrives in level 35 and the re-planned corridor stalls, so the pass refuses
 * (152 u). ON, that candidate is a `wrong-door` row and the scan continues.
 *
 * Rows:
 *  1. the switch ships ON, toggles, and is carried by the env channel once;
 *  2. THE WITNESS (leg 130's capture) under the unwindowed scan (window = budget): OFF the full pass refuses and the
 *     dashless 544 t ships; ON the full pass ships 316 t, hits 0, no accepted wrong-door window;
 *  3. the same leg at the request's own window with `DASH_WINDOW_REFILL` ON: OFF the refill refuses and 371 t ships;
 *     ON the refill pass ships 316 t, hits 0;
 *  4. at base defaults (window 85, no refill) the switch changes nothing on that leg: the window cut lands first;
 *  5. AT BASE DEFAULTS, `level_12__r0c19 <- in_L95_624_64 -> exit:out_teleporter_0_80` (sweep capture, atlas cut to
 *     levels 0/12/35/95): OFF the window-cut full pass accepted a wrong-door window and refuses, the dashless 451 t
 *     ships; ON the full pass ships 317 t, hits 0;
 *  6. control — leg 101 (`… in_L0_304_176 -> exit:out_teleporter_168_368`), refill ON: no wrong-door candidate, ON is OFF.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import { restoreRequest } from '../../../scripts/procgen/seedlingSolveRequestCodec.js';
import { ANYTIME_PASSES, solveAnytime, SOLVER_BUDGET_WORK } from './jsRuntimeSolver.js';
import { levelSourceFromAtlas } from './atlasSource.js';
import { DASH_DOOR_CHECK, DASH_DOOR_CHECK_COUNTS, DASH_DOOR_CHECK_DEFAULT, withDashDoorCheck, withDashWindowRefill } from './solverBot.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ENV = globalThis.process?.env ?? {};
const counter = () => { let n = 0; return () => n++; };
const fixture = (...p) => JSON.parse(gunzipSync(readFileSync(join(HERE, 'fixtures', ...p))).toString('utf8'));

const LEG101 = fixture('hammer-l12-dash', 'leg101-l12-request.json.gz');
const LEG130 = fixture('hammer-l12-dash', 'leg130-l12-request.json.gz');
const LEG152 = fixture('hammer-l12-door', 'leg152-l12-request.json.gz');

/** A captured leg solved with the door check `on` (refill `refill`; window `w`, null = the request's own). */
function legAt(F, on, { refill = false, w = null } = {}) {
    const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(F.requests[0].request);
    const c0 = { ...DASH_DOOR_CHECK_COUNTS };
    const a = withDashWindowRefill(refill, () => withDashDoorCheck(on, () => solveAnytime({ ...tape, source,
        levelSource: levelSourceFromAtlas(source.records), ...(w === null ? {} : { upgradeWindowWork: w }) },
    { passes, clock: counter() })));
    const door = Object.fromEntries(Object.entries(DASH_DOOR_CHECK_COUNTS).map(([k, v]) => [k, v - c0[k]]));
    return { ticks: a.plan.solution.length, pass: a.plan.pass, hits: a.plan.modelHits?.hits ?? null,
        keys: JSON.stringify(a.plan.solution.map((k) => [...k])), passes: a.passes.map(({ ms, ...r }) => r), door };
}

describe('DASH_DOOR_CHECK — the switch', () => {
    it.skipIf(ENV.SEEDLING_DASH_DOOR_CHECK !== undefined)('ships ON and toggles', () => {
        expect(DASH_DOOR_CHECK_DEFAULT).toBe(true);
        expect(DASH_DOOR_CHECK.enabled).toBe(true);
        expect(withDashDoorCheck(false, () => DASH_DOOR_CHECK.enabled)).toBe(false);
        expect(DASH_DOOR_CHECK.enabled).toBe(true);
    });

    it('the env channel carries it, once', async () => {
        const { SOLVER_ENV_NAMES } = await import('./solverEnvChannel.js');
        expect([...SOLVER_ENV_NAMES].filter((n) => n === 'SEEDLING_DASH_DOOR_CHECK')).toHaveLength(1);
    });
});

describe('DASH_DOOR_CHECK — rows', () => {
    it('THE WITNESS, unwindowed: level_12__r0c19 <- in_L36_32_128 -> exit:out_teleporter_0_80 — OFF full refuses (L35), ON full 316 t, hits 0', () => {
        expect(LEG130.key).toBe('level_12__r0c19 <- in_L36_32_128 -> exit:out_teleporter_0_80');
        const off = legAt(LEG130, false, { w: SOLVER_BUDGET_WORK });
        const on = legAt(LEG130, true, { w: SOLVER_BUDGET_WORK });
        const dashless = { pass: 'dashless', ok: true, kind: null, ticks: 544, work: 34, modelHits: { hits: 0, deaths: 0 } };
        expect([off.pass, off.ticks, off.passes]).toEqual(['dashless', 544,
            [dashless, { pass: 'full', ok: false, kind: 'refusal', ticks: null, work: 152 }]]);
        expect(off.door).toEqual({ seen: 1, rejected: 0, acceptedWrong: 1 });
        expect([on.pass, on.ticks, on.hits, on.passes]).toEqual(['full', 316, 0,
            [dashless, { pass: 'full', ok: true, kind: null, ticks: 316, work: 168, modelHits: { hits: 0, deaths: 0 } }]]);
        expect(on.door).toEqual({ seen: 6, rejected: 6, acceptedWrong: 0 });
    }, 120000);

    it('the same leg, refill ON at its own window: OFF the refill refuses and 371 t ships; ON the refill ships 316 t, hits 0', () => {
        const off = legAt(LEG130, false, { refill: true });
        const on = legAt(LEG130, true, { refill: true });
        expect([off.pass, off.ticks]).toEqual(['full', 371]);
        expect(off.passes[2]).toEqual({ pass: 'dash-refill', ok: false, kind: 'refusal', ticks: null, work: 152 });
        expect([on.pass, on.ticks, on.hits]).toEqual(['dash-refill', 316, 0]);
        expect(on.passes.slice(0, 2)).toEqual(off.passes.slice(0, 2));
        expect(on.passes[2]).toEqual({ pass: 'dash-refill', ok: true, kind: null, ticks: 316, work: 168, modelHits: { hits: 0, deaths: 0 } });
        // the unwindowed full pass's plan
        expect(on.keys).toBe(legAt(LEG130, true, { w: SOLVER_BUDGET_WORK }).keys);
    }, 120000);

    it('at base defaults (window 85, no refill) the switch changes nothing on that leg: the cut lands before the wrong door', () => {
        const off = legAt(LEG130, false);
        const on = legAt(LEG130, true);
        expect(on).toEqual(off);
        expect([on.ticks, on.door]).toEqual([371, { seen: 0, rejected: 0, acceptedWrong: 0 }]);
    }, 120000);

    it('AT BASE DEFAULTS: level_12__r0c19 <- in_L95_624_64 -> exit:out_teleporter_0_80 — OFF full refuses, dashless 451 t ships; ON full 317 t, hits 0', () => {
        expect(LEG152.key).toBe('level_12__r0c19 <- in_L95_624_64 -> exit:out_teleporter_0_80');
        const off = legAt(LEG152, false);
        const on = legAt(LEG152, true);
        const dashless = { pass: 'dashless', ok: true, kind: null, ticks: 451, work: 30, modelHits: { hits: 0, deaths: 0 } };
        expect([off.pass, off.ticks, off.passes]).toEqual(['dashless', 451, [dashless,
            { pass: 'full', ok: false, kind: 'refusal', ticks: null, work: 137, deadline: 'sword-dash', limit: 'window' }]]);
        expect(off.door).toEqual({ seen: 2, rejected: 0, acceptedWrong: 1 });
        expect([on.pass, on.ticks, on.hits, on.passes]).toEqual(['full', 317, 0, [dashless,
            { pass: 'full', ok: true, kind: null, ticks: 317, work: 111, deadline: 'sword-dash', limit: 'window', modelHits: { hits: 0, deaths: 0 } }]]);
        expect(on.door).toEqual({ seen: 2, rejected: 2, acceptedWrong: 0 });
    }, 120000);

    it('control — level_12__r0c19 <- in_L0_304_176 -> exit:out_teleporter_168_368, refill ON: no wrong-door candidate, ON is OFF', () => {
        expect(LEG101.key).toBe('level_12__r0c19 <- in_L0_304_176 -> exit:out_teleporter_168_368');
        const off = legAt(LEG101, false, { refill: true });
        const on = legAt(LEG101, true, { refill: true });
        expect(on).toEqual(off);
        expect([on.ticks, on.door]).toEqual([328, { seen: 0, rejected: 0, acceptedWrong: 0 }]);
    }, 120000);
});
