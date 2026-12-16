/**
 * seedlingDemo/phaseSeriesPartial.test — ⛓ SEEDLING HAMMER L103 BEAM: the PHASE arm's series partial
 * (`PHASE_SERIES_PARTIAL`, ON by default since L72 SERIES STAND), its switch and its pure predicate `phaseSeriesPartialOf`. The leg witness is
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
    it('is ON by default (L72 SERIES STAND, ⚖ the maintainer 2026-12-16), `=0` opts out; named once in SOLVER_ENV_NAMES', () => {
        expect(PHASE_SERIES_PARTIAL_DEFAULT).toBe(true);
        expect(PHASE_SERIES_PARTIAL.enabled).toBe(process.env.SEEDLING_PHASE_SERIES_PARTIAL !== '0');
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
        expect(PHASE_SERIES_PARTIAL_COUNTS).toEqual({ asked: 0, stops: 0, kept: 0, driven: 0, rows: [] });
    });
});

describe('phaseSeriesPartialOf — the keep predicate', () => {
    it('keeps a walk that crossed another phase hazard\'s reach, stood in the gap, then stopped at a phase hazard', () => {
        expect(phaseSeriesPartialOf({ ...base, stopSources: [B] }))
            .toEqual({ partial: ['beamtower@2,2'], cleared: ['beamtower@1,1'], upto: 13 });
    });

    it('stops at the FIRST gap sample past the crossing (L72 SERIES STAND), never short of the stall', () => {
        // the old rule drove through the LAST gap sample (upto 25): a player still moving there glides into B
        expect(phaseSeriesPartialOf({ ...base, stopSources: [B] }).upto).toBe(13);
        const r = phaseSeriesPartialOf({ ...base, at: 2, ticks: 20, stopSources: [B] });
        expect(r.upto).toBe(22);
        expect(r.upto).toBeGreaterThanOrEqual(2 + 20);
    });

    it('asks standsAt in order over the gap samples only, and keeps the first that stands', () => {
        const asked = [];
        const r = phaseSeriesPartialOf({ ...base, stopSources: [B], standsAt: (i) => { asked.push(i); return i >= 16; } });
        expect(asked).toEqual([13, 14, 15, 16]);
        expect(r).toEqual({ partial: ['beamtower@2,2'], cleared: ['beamtower@1,1'], upto: 16 });
    });

    it('never asks standsAt in a reach, before the crossing or before the stall\'s end', () => {
        const asked = [];
        // a gap 3..4 before A (no crossing yet), the stall ends at 7 inside A's reach
        const reach = reachOf(['beamtower@1,1', 5, 12], ['beamtower@2,2', 25, 99]);
        phaseSeriesPartialOf({ ...base, at: 0, ticks: 7, reachOf: reach, stopSources: [B],
            standsAt: (i) => { asked.push(i); return false; } });
        expect(asked).toEqual(Array.from({ length: 12 }, (_, k) => 13 + k));
        expect(asked.every((i) => reach(base.walk.samples[i]).length === 0)).toBe(true);
    });

    it('refuses when no gap sample stands, and stops searching when standsAt answers null (the deadline)', () => {
        expect(phaseSeriesPartialOf({ ...base, stopSources: [B], standsAt: () => false })).toBeNull();
        const asked = [];
        expect(phaseSeriesPartialOf({ ...base, stopSources: [B],
            standsAt: (i) => { asked.push(i); return i === 14 ? null : false; } })).toBeNull();
        expect(asked).toEqual([13, 14]);
    });

    it('cleared names only the hazards crossed BEFORE the stop', () => {
        // a third hazard C reaches 15..16, inside the gap: a stop at 13 has not crossed it
        const reach = reachOf(['beamtower@1,1', 5, 12], ['beamtower@3,3', 15, 16], ['beamtower@2,2', 25, 99]);
        expect(phaseSeriesPartialOf({ ...base, reachOf: reach, stopSources: [B] }).cleared).toEqual(['beamtower@1,1']);
        expect(phaseSeriesPartialOf({ ...base, reachOf: reach, stopSources: [B], standsAt: (i) => i > 16 }))
            .toEqual({ partial: ['beamtower@2,2'], cleared: ['beamtower@1,1', 'beamtower@3,3'], upto: 17 });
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
