/**
 * seedlingDemo/phaseSeriesPartial.test — ⛓ SEEDLING HAMMER L103 BEAM: the PHASE arm's series partial
 * (`PHASE_SERIES_PARTIAL`, OFF), its switch and its pure predicate `phaseSeriesPartialOf`. The leg witness is
 * `hammerPhaseSeriesPartial.test.js`.
 */
import { describe, expect, it } from 'vitest';

import { PHASE_SERIES_PARTIAL, PHASE_SERIES_PARTIAL_COUNTS, PHASE_SERIES_PARTIAL_DEFAULT, notePhaseSeriesPartial,
    phaseSeriesPartialOf, resetPhaseSeriesPartialCounts, withPhaseSeriesPartial } from './phaseSeriesPartial.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';

const S = (x, y = 0) => ({ x, y });
// a walk along x: samples 0..n-1 at x = i; `zones` = [[id, x0, x1]] — the phase hazard `id` can reach x0..x1
const walkOf = (n, kind = 'stopped') => ({ samples: Array.from({ length: n }, (_, i) => S(i)), truncated: kind ? { kind } : null });
const reachOf = (...zones) => (sm) => zones.filter(([, x0, x1]) => sm.x >= x0 && sm.x <= x1).map(([id]) => id);
const A = { id: 'beamtower@1,1', phase: { tag: 'beamtower' } };
const B = { id: 'beamtower@2,2', phase: { tag: 'beamtower' } };
const BODY = { id: 'flyer@4,4' };
// stall at 2 for 3 ticks; A reaches 5..12, the gap is 13..24, B reaches 25.. (the walk stops at 29)
const base = { walk: walkOf(30), at: 2, ticks: 3, reachOf: reachOf(['beamtower@1,1', 5, 12], ['beamtower@2,2', 25, 99]) };

describe('PHASE_SERIES_PARTIAL — the switch', () => {
    it('is OFF by default and named once in SOLVER_ENV_NAMES', () => {
        expect(PHASE_SERIES_PARTIAL_DEFAULT).toBe(false);
        expect(PHASE_SERIES_PARTIAL.enabled).toBe(process.env.SEEDLING_PHASE_SERIES_PARTIAL === '1');
        expect(SOLVER_ENV_NAMES.filter((n) => n === 'SEEDLING_PHASE_SERIES_PARTIAL')).toHaveLength(1);
    });

    it('withPhaseSeriesPartial sets and restores, also on a throw', () => {
        const was = PHASE_SERIES_PARTIAL.enabled;
        expect(withPhaseSeriesPartial(true, () => PHASE_SERIES_PARTIAL.enabled)).toBe(true);
        expect(PHASE_SERIES_PARTIAL.enabled).toBe(was);
        expect(() => withPhaseSeriesPartial(true, () => { throw new Error('x'); })).toThrow('x');
        expect(PHASE_SERIES_PARTIAL.enabled).toBe(was);
    });

    // the instrument's row cap is the module's own (`notePhaseSeriesPartial` keeps the last ROW_CAP); 40 notes overflow it
    const ROW_CAP = 32;
    it(`the counts reset and keep the last ${ROW_CAP} rows`, () => {
        resetPhaseSeriesPartialCounts();
        const notes = 40;
        for (let i = 0; i < notes; i += 1) notePhaseSeriesPartial({ i });
        expect(PHASE_SERIES_PARTIAL_COUNTS.rows.length).toBe(ROW_CAP);
        expect(PHASE_SERIES_PARTIAL_COUNTS.rows[0]).toEqual({ i: notes - ROW_CAP });
        resetPhaseSeriesPartialCounts();
        expect(PHASE_SERIES_PARTIAL_COUNTS).toEqual({ asked: 0, kept: 0, driven: 0, rows: [] });
    });
});

describe('phaseSeriesPartialOf — the keep predicate', () => {
    it('keeps a walk that crossed another phase hazard\'s reach, stood in the gap, then stopped at a phase hazard', () => {
        expect(phaseSeriesPartialOf({ ...base, stopSources: [B] }))
            .toEqual({ partial: ['beamtower@2,2'], cleared: ['beamtower@1,1'], upto: 25 });
    });

    it('drives through the LAST gap sample before the stop, never short of the stall', () => {
        const r = phaseSeriesPartialOf({ ...base, at: 2, ticks: 20, stopSources: [B] });
        expect(r.upto).toBe(25);
        expect(r.upto).toBeGreaterThanOrEqual(2 + 20);
    });

    it('refuses when the only hazard crossed is the one it stopped at, or none was crossed', () => {
        expect(phaseSeriesPartialOf({ ...base, stopSources: [A, B] })).toBeNull();
        expect(phaseSeriesPartialOf({ ...base, stopSources: [B], reachOf: reachOf(['beamtower@2,2', 25, 99]) })).toBeNull();
    });

    it('refuses a hazard crossed only BEFORE the stall began (the stall did not time it)', () => {
        expect(phaseSeriesPartialOf({ ...base, at: 14, ticks: 2, stopSources: [B] })).toBeNull();
    });

    it('refuses a stop at a non-phase danger (the arm\'s own partial is that keep) or a mixed one', () => {
        expect(phaseSeriesPartialOf({ ...base, stopSources: [BODY] })).toBeNull();
        expect(phaseSeriesPartialOf({ ...base, stopSources: [B, BODY] })).toBeNull();
    });

    it('refuses with no gap between the two reaches at or after the stall\'s end', () => {
        expect(phaseSeriesPartialOf({ ...base, stopSources: [B],
            reachOf: reachOf(['beamtower@1,1', 5, 24], ['beamtower@2,2', 25, 99]) })).toBeNull();
        expect(phaseSeriesPartialOf({ ...base, at: 2, ticks: 24, stopSources: [B] })).toBeNull();
    });

    it('refuses a walk that crossed, died, or stopped before its stall ended', () => {
        expect(phaseSeriesPartialOf({ ...base, walk: walkOf(30, 'crossed'), stopSources: [B] })).toBeNull();
        expect(phaseSeriesPartialOf({ ...base, walk: walkOf(30, null), stopSources: [B] })).toBeNull();
        expect(phaseSeriesPartialOf({ ...base, walk: walkOf(30, 'death'), stopSources: [B] })).toBeNull();
        expect(phaseSeriesPartialOf({ ...base, walk: walkOf(4), stopSources: [B] })).toBeNull();
    });

    it('refuses a stop with no named danger', () => {
        expect(phaseSeriesPartialOf({ ...base, stopSources: null })).toBeNull();
        expect(phaseSeriesPartialOf({ ...base, stopSources: [] })).toBeNull();
    });
});
