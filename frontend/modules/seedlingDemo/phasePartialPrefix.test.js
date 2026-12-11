/**
 * ⛓ SEEDLING HAMMER-PHASE L72→L73 LAVACHAIN (`seedling-hammer-lavachain-l72`; ⚖ the user, 2026-12-04: *"L72→L73
 * lavachain (Recommended)"*) — the default-tier rows of `PHASE_PARTIAL_PREFIX`.
 *
 *   - the switch ships OFF, its env name is in the solver's table, `withPhasePartialPrefix` restores (also on a throw);
 *   - `phasePartialPrefixClean` (pure but for its instrument): the probe is asked on every sample BEFORE the stop and
 *     never on the stop itself; a clean prefix keeps the partial, a billed one refuses it and records the row (L72's
 *     shape: a stall whose glide meets a chain's arm two ticks into it, the stop 58 samples later at a body).
 *
 * The leg itself (whole-game entry 39, `wasm-exit-72` 39:4: the hit-billing partial OFF, the hitless plan ON) is the
 * train tier: `phasePartialPrefix.train.test.js`.
 */
import { describe, expect, it } from 'vitest';

import {
    PHASE_PARTIAL_PREFIX, PHASE_PARTIAL_PREFIX_COUNTS, PHASE_PARTIAL_PREFIX_DEFAULT, phasePartialPrefixClean,
    resetPhasePartialPrefixCounts, withPhasePartialPrefix,
} from './phasePartialPrefix.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';

/** A walk of `n` samples on ticks 1..n. */
const walk = (n) => Array.from({ length: n }, (_, i) => ({ tick: i + 1, x: i, y: 0 }));
/** A probe that meets `id` at the first sample whose tick is in `at`, recording every sample it was asked. */
const probeAt = (at, id = 'hazard:x') => {
    const asked = [];
    const probe = (samples) => {
        for (const s of samples) {
            asked.push(s.tick);
            if (at.includes(s.tick)) return { tick: s.tick, sources: [{ id }] };
        }
        return null;
    };
    return { probe, asked };
};

describe('PHASE_PARTIAL_PREFIX — the switch', () => {
    it('ships ON (the PHASE_PARTIAL_PREFIX flip), and its env name is in the solver\'s table (sorted, unique)', () => {
        expect(PHASE_PARTIAL_PREFIX_DEFAULT).toBe(true);
        expect(PHASE_PARTIAL_PREFIX.enabled).toBe(process.env.SEEDLING_PHASE_PARTIAL_PREFIX !== '0');
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_PHASE_PARTIAL_PREFIX');
        expect([...SOLVER_ENV_NAMES].sort()).toEqual([...SOLVER_ENV_NAMES]);
        expect(new Set(SOLVER_ENV_NAMES).size).toBe(SOLVER_ENV_NAMES.length);
    });

    it('withPhasePartialPrefix sets it for the call and restores it, also on a throw', () => {
        const before = PHASE_PARTIAL_PREFIX.enabled;
        expect(withPhasePartialPrefix(true, () => PHASE_PARTIAL_PREFIX.enabled)).toBe(true);
        expect(withPhasePartialPrefix(false, () => PHASE_PARTIAL_PREFIX.enabled)).toBe(false);
        expect(PHASE_PARTIAL_PREFIX.enabled).toBe(before);
        expect(() => withPhasePartialPrefix(true, () => { throw new Error('x'); })).toThrow('x');
        expect(PHASE_PARTIAL_PREFIX.enabled).toBe(before);
    });

    it('withPhasePartialPrefix restores after a promise settles', async () => {
        const before = PHASE_PARTIAL_PREFIX.enabled;
        const seen = await withPhasePartialPrefix(true, () => Promise.resolve().then(() => PHASE_PARTIAL_PREFIX.enabled));
        expect(seen).toBe(true);
        expect(PHASE_PARTIAL_PREFIX.enabled).toBe(before);
    });

    it('the instrument resets', () => {
        PHASE_PARTIAL_PREFIX_COUNTS.asked = 3;
        PHASE_PARTIAL_PREFIX_COUNTS.refused = 2;
        PHASE_PARTIAL_PREFIX_COUNTS.rows.push({ t: 1 });
        resetPhasePartialPrefixCounts();
        expect(PHASE_PARTIAL_PREFIX_COUNTS).toEqual({ asked: 0, refused: 0, rows: [] });
    });
});

describe('phasePartialPrefixClean — the partial is certified before its stop', () => {
    it('a clean prefix keeps the partial; the probe is asked on every sample before the stop, never on the stop', () => {
        resetPhasePartialPrefixCounts();
        const { probe, asked } = probeAt([60], 'chaser:body');
        expect(phasePartialPrefixClean(walk(60), probe)).toBe(true);
        expect(asked).toEqual(Array.from({ length: 59 }, (_, i) => i + 1));
        expect(PHASE_PARTIAL_PREFIX_COUNTS).toEqual({ asked: 1, refused: 0, rows: [] });
    });

    it('L72\'s shape: a stall that glides into an arm two ticks in, the stop at a body later — refused, with the row', () => {
        resetPhasePartialPrefixCounts();
        const { probe } = probeAt([229, 230, 288], 'lavachain@224,160');
        expect(phasePartialPrefixClean(walk(288), probe, { t: 0, level: 72, at: 227, ticks: 6 })).toBe(false);
        expect(PHASE_PARTIAL_PREFIX_COUNTS.asked).toBe(1);
        expect(PHASE_PARTIAL_PREFIX_COUNTS.refused).toBe(1);
        expect(PHASE_PARTIAL_PREFIX_COUNTS.rows).toEqual([
            { t: 0, level: 72, at: 227, ticks: 6, stop: 287, met: { tick: 229, ids: ['lavachain@224,160'] } }]);
    });

    it('a walk of one sample has an empty prefix: kept, the probe never asked', () => {
        resetPhasePartialPrefixCounts();
        const { probe, asked } = probeAt([1]);
        expect(phasePartialPrefixClean(walk(1), probe)).toBe(true);
        expect(asked).toEqual([]);
    });

    it('the instrument keeps the last 64 refusals', () => {
        resetPhasePartialPrefixCounts();
        for (let k = 0; k < 70; k += 1) phasePartialPrefixClean(walk(3), probeAt([1]).probe, { at: k });
        expect(PHASE_PARTIAL_PREFIX_COUNTS.refused).toBe(70);
        expect(PHASE_PARTIAL_PREFIX_COUNTS.rows.length).toBe(64);
        expect(PHASE_PARTIAL_PREFIX_COUNTS.rows[0].at).toBe(6);
        resetPhasePartialPrefixCounts();
    });
});
