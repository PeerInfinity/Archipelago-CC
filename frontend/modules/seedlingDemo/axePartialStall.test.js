/**
 * seedlingDemo/axePartialStall.test — ⛓ SEEDLING HAMMER L103: the AXE arm's partial stall (`AXE_PARTIAL_STALL`, ON by default),
 * its switch and its pure predicate `axePartialOf`. The leg witness is `hammerAxePartialStall.test.js`.
 */
import { describe, expect, it } from 'vitest';

import { AXE_PARTIAL_STALL, AXE_PARTIAL_STALL_COUNTS, AXE_PARTIAL_STALL_DEFAULT, axePartialOf, noteAxePartialStall,
    resetAxePartialStallCounts, withAxePartialStall } from './axePartialStall.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';

const S = (x, y = 0) => ({ x, y });
// a walk along x: samples 0..n-1 at x = i; "in reach" between rx0 and rx1
const walkOf = (n, kind = 'stopped') => ({ samples: Array.from({ length: n }, (_, i) => S(i)), truncated: kind ? { kind } : null });
const reach = (rx0, rx1) => (sm) => sm.x >= rx0 && sm.x <= rx1;
const AXE = { id: 'spinningaxe@1,1', axe: { cx: 1, cy: 1 } };
const BEAM = { id: 'beamtower@2,2', phase: true };
// the prefix probe (`prefixDanger`): clean, or a danger on a stall sample
const CLEAN = () => null;
const STALL_HIT = () => ({ danger: true, tick: 3, sources: [AXE] });

describe('AXE_PARTIAL_STALL — the switch', () => {
    it('is ON by default and named once in SOLVER_ENV_NAMES', () => {
        expect(AXE_PARTIAL_STALL_DEFAULT).toBe(true);
        expect(AXE_PARTIAL_STALL.enabled).toBe(process.env.SEEDLING_AXE_PARTIAL_STALL !== '0');
        expect(SOLVER_ENV_NAMES.filter((n) => n === 'SEEDLING_AXE_PARTIAL_STALL')).toHaveLength(1);
    });

    it('withAxePartialStall sets and restores, also on a throw', () => {
        const was = AXE_PARTIAL_STALL.enabled;
        expect(withAxePartialStall(true, () => AXE_PARTIAL_STALL.enabled)).toBe(true);
        expect(AXE_PARTIAL_STALL.enabled).toBe(was);
        expect(() => withAxePartialStall(true, () => { throw new Error('x'); })).toThrow('x');
        expect(AXE_PARTIAL_STALL.enabled).toBe(was);
    });

    // the instrument's row cap is the module's own (`noteAxePartialStall` keeps the last ROW_CAP); 40 notes overflow it
    const ROW_CAP = 32;
    it(`the counts reset and keep the last ${ROW_CAP} rows`, () => {
        resetAxePartialStallCounts();
        const notes = 40;
        for (let i = 0; i < notes; i += 1) noteAxePartialStall({ i });
        expect(AXE_PARTIAL_STALL_COUNTS.rows.length).toBe(ROW_CAP);
        expect(AXE_PARTIAL_STALL_COUNTS.rows[0]).toEqual({ i: notes - ROW_CAP });
        resetAxePartialStallCounts();
        expect(AXE_PARTIAL_STALL_COUNTS).toEqual({ asked: 0, kept: 0, driven: 0, prefixRefused: 0, rows: [] });
    });
});

describe('axePartialOf — the keep predicate', () => {
    it('keeps a walk that left the reach and then stopped at a non-axe danger', () => {
        expect(axePartialOf({ walk: walkOf(30), at: 2, ticks: 3, stopSources: [BEAM], prefixDanger: CLEAN, inReach: reach(5, 12) }))
            .toEqual(['beamtower@2,2']);
    });

    it('refuses a walk that stopped at an axe (any source of the danger)', () => {
        expect(axePartialOf({ walk: walkOf(30), at: 2, ticks: 3, stopSources: [AXE], prefixDanger: CLEAN, inReach: reach(5, 12) })).toBeNull();
        expect(axePartialOf({ walk: walkOf(30), at: 2, ticks: 3, stopSources: [BEAM, AXE], prefixDanger: CLEAN, inReach: reach(5, 12) }))
            .toBeNull();
    });

    it('refuses a stop still inside the reach, or a walk that never entered it', () => {
        expect(axePartialOf({ walk: walkOf(30), at: 2, ticks: 3, stopSources: [BEAM], prefixDanger: CLEAN, inReach: reach(5, 40) })).toBeNull();
        expect(axePartialOf({ walk: walkOf(30), at: 2, ticks: 3, stopSources: [BEAM], prefixDanger: CLEAN, inReach: reach(50, 60) }))
            .toBeNull();
    });

    it('refuses a walk that crossed, died, or stopped before its stall ended', () => {
        expect(axePartialOf({ walk: walkOf(30, 'crossed'), at: 2, ticks: 3, stopSources: [BEAM], prefixDanger: CLEAN, inReach: reach(5, 12) }))
            .toBeNull();
        expect(axePartialOf({ walk: walkOf(30, null), at: 2, ticks: 3, stopSources: [BEAM], prefixDanger: CLEAN, inReach: reach(5, 12) }))
            .toBeNull();
        expect(axePartialOf({ walk: walkOf(30, 'death'), at: 2, ticks: 3, stopSources: [BEAM], prefixDanger: CLEAN, inReach: reach(5, 12) }))
            .toBeNull();
        expect(axePartialOf({ walk: walkOf(4), at: 2, ticks: 3, stopSources: [BEAM], prefixDanger: CLEAN, inReach: reach(0, 1) })).toBeNull();
    });

    it('refuses a stop with no named danger', () => {
        expect(axePartialOf({ walk: walkOf(30), at: 2, ticks: 3, stopSources: null, prefixDanger: CLEAN, inReach: reach(5, 12) })).toBeNull();
        expect(axePartialOf({ walk: walkOf(30), at: 2, ticks: 3, stopSources: [], prefixDanger: CLEAN, inReach: reach(5, 12) })).toBeNull();
    });

    // ⛓ AXE HIT PLAN: `previewWalk`'s stall pushes its standing samples without asking `stopWhen`, so `stopped` does not
    // vouch for the stall; the prefix probe does
    it('refuses a walk whose prefix (the stall included) probes dangerous, and counts it', () => {
        resetAxePartialStallCounts();
        expect(axePartialOf({ walk: walkOf(30), at: 2, ticks: 3, stopSources: [BEAM], prefixDanger: STALL_HIT,
            inReach: reach(5, 12) })).toBeNull();
        expect(AXE_PARTIAL_STALL_COUNTS.prefixRefused).toBe(1);
        resetAxePartialStallCounts();
    });

    it('refuses when no prefix probe is given (fail closed)', () => {
        expect(axePartialOf({ walk: walkOf(30), at: 2, ticks: 3, stopSources: [BEAM], inReach: reach(5, 12) }))
            .toBeNull();
    });

    it('asks the prefix probe last: an earlier refusal never calls it', () => {
        let calls = 0;
        const probe = () => { calls += 1; return null; };
        axePartialOf({ walk: walkOf(30), at: 2, ticks: 3, stopSources: [AXE], prefixDanger: probe, inReach: reach(5, 12) });
        axePartialOf({ walk: walkOf(30, 'crossed'), at: 2, ticks: 3, stopSources: [BEAM], prefixDanger: probe,
            inReach: reach(5, 12) });
        expect(calls).toBe(0);
        expect(axePartialOf({ walk: walkOf(30), at: 2, ticks: 3, stopSources: [BEAM], prefixDanger: probe,
            inReach: reach(5, 12) })).toEqual(['beamtower@2,2']);
        expect(calls).toBe(1);
    });
});
