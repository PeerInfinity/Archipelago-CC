/**
 * seedlingDemo/detourLazyVias.test — ⛓ SEEDLING HAMMER-PHASE DETOUR COST: the switch `DETOUR_LAZY_VIAS` (ON by default), and the
 * DETOUR rung's search ON vs OFF on one run. ⚖ The user approved the slice on 2026-12-09 ("(d) DETOUR via-set cost").
 *
 * The run is the page's own request for the divergence-sweep leg `level_103 <- in_L104_144_128 ->
 * exit:out_teleporter_304_144` (the l103-axe fixture), replayed to its arrival. `deriveChaserDetour` is asked with
 * synthetic `certify` answers, so every ending of the search is reached: an answer, an open set run dry, and both
 * work bounds. ON must return the same object and ask `certify` the same corridors in the same order; what it may
 * change is how many of the room's via cells it plans. The solve rows are `hammerDetourLazyVias.test.js`.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { restoreRequest } from '../../../scripts/procgen/seedlingSolveRequestCodec.js';
import { levelSourceFromAtlas } from './atlasSource.js';
import {
    DETOUR_LAZY_VIAS, DETOUR_LAZY_VIAS_DEFAULT, resetDetourLazyViasCounts, withDetourLazyVias,
} from './detourLazyVias.js';
import { replayTape } from './jsRuntimeSolver.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { deriveChaserDetour, solverPlanOpts } from './solverBot.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROW = JSON.parse(gunzipSync(readFileSync(join(HERE, 'fixtures', 'hammer-l103-axe', 'l103-leg-request.json.gz')))
    .toString('utf8'));
const TIMEOUT = 60_000;

describe('DETOUR_LAZY_VIAS — the switch', () => {
    it('is ON by default and named once in the solve worker\'s env channel', () => {
        expect(DETOUR_LAZY_VIAS_DEFAULT).toBe(true);
        if (globalThis.process?.env?.SEEDLING_DETOUR_LAZY_VIAS === undefined) {
            expect(DETOUR_LAZY_VIAS.enabled).toBe(true);
        }
        expect(SOLVER_ENV_NAMES.filter((n) => n === 'SEEDLING_DETOUR_LAZY_VIAS')).toHaveLength(1);
    });

    it('the wrapper sets and restores, also on a throw and after a promise', async () => {
        const was = DETOUR_LAZY_VIAS.enabled;
        expect(withDetourLazyVias(true, () => DETOUR_LAZY_VIAS.enabled)).toBe(true);
        expect(DETOUR_LAZY_VIAS.enabled).toBe(was);
        expect(withDetourLazyVias(false, () => DETOUR_LAZY_VIAS.enabled)).toBe(false);
        expect(withDetourLazyVias('1', () => DETOUR_LAZY_VIAS.enabled)).toBe(false);
        expect(() => withDetourLazyVias(true, () => { throw new Error('boom'); })).toThrow('boom');
        expect(DETOUR_LAZY_VIAS.enabled).toBe(was);
        const seen = await withDetourLazyVias(true, async () => DETOUR_LAZY_VIAS.enabled);
        expect(seen).toBe(true);
        expect(DETOUR_LAZY_VIAS.enabled).toBe(was);
    });
});

/** The run at the request's arrival (its staging and prefix replayed, as the solve's shadow is). */
function arrivalRun() {
    const { source, ...tape } = restoreRequest(ROW.request);
    return replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource: levelSourceFromAtlas(source.records),
        scratchPersistence: tape.scratchPersistence === true, equips: tape.equips ?? null, holds: tape.holds ?? null });
}

const RUN = arrivalRun();
const CLEAN = { hit: null, truncated: null, ticks: 1 };
/** A danger met while walking the prefix (condemns it), or after it (clears it). */
const prefixHit = () => ({ hit: { synthetic: true }, hitWp: 0, truncated: null, ticks: 1 });
const tailHit = (wps) => ({ hit: { synthetic: true }, hitWp: wps.length, truncated: null, ticks: 1 });

/** The rung OFF then ON on the same run: the answers, the corridors `certify` was asked, and the ON counts. */
function both(aim, certify, opts = {}) {
    const out = [];
    for (const on of [false, true]) {
        const asked = [];
        resetDetourLazyViasCounts();
        const answer = withDetourLazyVias(on, () => deriveChaserDetour(RUN, {
            aim, planOpts: solverPlanOpts(RUN, new Set()),
            certify: (wps) => { asked.push(JSON.stringify(wps)); return certify(wps); }, ...opts,
        }));
        out.push({ answer, asked, counts: { ...DETOUR_LAZY_VIAS.counts } });
    }
    return { off: out[0], on: out[1] };
}

describe('DETOUR_LAZY_VIAS — the DETOUR rung ON vs OFF (the L103 arrival run, synthetic certify)', () => {
    // A cell centre the walk can plan to from the arrival (the via the L104 leg's kept detour bends through).
    const REACHABLE = { x: 104, y: 184 };
    // The leg's own goal: no tail is plannable to it from any via without its teleporter, so no candidate exists.
    const NO_TAIL = { x: 312, y: 152 };

    it('the run is the arrival the rows describe', () => {
        expect(ROW.key).toBe('level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144');
        expect([RUN.level, RUN.state.x, RUN.state.y]).toEqual([103, 24, 72]);
    });

    it('an answer: the same corridor after the same previews, planning 21 of the 379 cells', () => {
        const { off, on } = both(REACHABLE, () => CLEAN);
        expect(off.answer.wps).not.toBeNull();
        expect(on.answer).toEqual(off.answer);
        expect(on.asked).toEqual(off.asked);
        expect(on.counts).toEqual({ calls: 1, cells: 379, planned: 21, settled: 0 });
    }, TIMEOUT);

    it('the open set runs dry: the same refusal, `bound: null`, every cell planned on the way', () => {
        const { off, on } = both(REACHABLE, prefixHit);
        expect(off.answer.wps).toBeNull();
        expect(off.answer.bound).toBeNull();
        expect(on.answer).toEqual(off.answer);
        expect(on.asked).toEqual(off.asked);
        expect(on.counts).toEqual({ calls: 1, cells: 379, planned: 379, settled: 0 });
    }, TIMEOUT);

    it('`maxPlanned` binds at the same node, and the refusal settles its counts (`unasked`, the via total)', () => {
        const { off, on } = both(REACHABLE, tailHit);
        expect(off.answer.bound?.hit).toEqual(['maxPlanned']);
        expect(on.answer).toEqual(off.answer);
        expect(on.answer.why).toContain('of the 56 the walk can plan to');
        expect(on.asked).toEqual(off.asked);
        expect(on.counts.settled).toBeGreaterThan(0);
    }, TIMEOUT);

    it('`maxPreviews` binds at the same node, also with no plannable tail', () => {
        for (const aim of [REACHABLE, NO_TAIL]) {
            const { off, on } = both(aim, tailHit, { maxPreviews: 7 });
            expect(off.answer.bound?.hit).toEqual(['maxPreviews']);
            expect(on.answer).toEqual(off.answer);
            expect(on.asked).toEqual(off.asked);
        }
    }, TIMEOUT);
});
