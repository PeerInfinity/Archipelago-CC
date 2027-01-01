/**
 * seedlingDemo/hammerCornerSmooth.test — ⛓ SEEDLING HAMMER-PHASE DASH-DEFAULT: `CORNER_SMOOTH`, corners without a stop, OFF.
 */
import { describe, expect, it } from 'vitest';

import {
    CORNER_SMOOTH, CORNER_SMOOTH_COUNTS, CORNER_SMOOTH_DEFAULT, CORNER_SMOOTH_RADIUS, cornerRetryOpen, withCornerSmooth,
    withCornerTry, waypointReached,
} from './botDriverV2.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { twoPassSolve } from './twoPassSolve.js';

describe('hammer-phase DASH-DEFAULT — CORNER_SMOOTH', () => {
    const moving = { x: 100, y: 100, vx: 1, vy: 1 };
    const near = { x: 100 + CORNER_SMOOTH_RADIUS - 0.5, y: 100 - CORNER_SMOOTH_RADIUS + 0.5 };
    const far = { x: 100 + CORNER_SMOOTH_RADIUS + 0.5, y: 100 };

    it('ships OFF, its env name turns it on, and the wrapper restores it', () => {
        expect(CORNER_SMOOTH_DEFAULT).toBe(false);
        expect(CORNER_SMOOTH.enabled).toBe(globalThis.process?.env?.SEEDLING_CORNER_SMOOTH === '1');
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_CORNER_SMOOTH');
        const was = CORNER_SMOOTH.enabled;
        expect(withCornerSmooth(!was, () => CORNER_SMOOTH.enabled)).toBe(!was);
        expect(() => withCornerSmooth(!was, () => { throw new Error('x'); })).toThrow('x');
        expect(CORNER_SMOOTH.enabled).toBe(was);
    });

    it('OFF a moving player has reached nothing; ON it has reached a corner it can no longer stop before', () => {
        expect(withCornerSmooth(false, () => waypointReached(moving, near, 1, true))).toBe(false);
        expect(withCornerSmooth(true, () => waypointReached(moving, near, 1, true))).toBe(true);
        expect(withCornerSmooth(true, () => waypointReached(moving, far, 1, true))).toBe(false);
    });

    it('the last waypoint still needs the stop, and a falling player reaches none', () => {
        expect(withCornerSmooth(true, () => waypointReached(moving, near, 1, false))).toBe(false);
        expect(withCornerSmooth(true, () => waypointReached({ ...moving, fall: { level: 1 } }, near, 1, true))).toBe(false);
    });

    it('the radius is a walk\'s own coast: more than a step, less than half a tile', () => {
        expect(CORNER_SMOOTH_RADIUS).toBeGreaterThan(1);
        expect(CORNER_SMOOTH_RADIUS).toBeLessThan(8);
    });
});

describe('CORNER_SMOOTH — the second try with the stops', () => {
    it('is open only when the switch is ON and no owner is solving; the try sets the corners and restores both', () => {
        withCornerSmooth(false, () => expect(cornerRetryOpen()).toBe(false));
        withCornerSmooth(true, () => {
            expect(cornerRetryOpen()).toBe(true);
            expect(withCornerTry(false, () => [CORNER_SMOOTH.enabled, cornerRetryOpen()])).toEqual([false, false]);
            expect(withCornerTry(true, () => [CORNER_SMOOTH.enabled, cornerRetryOpen()])).toEqual([true, false]);
            expect(() => withCornerTry(false, () => { throw new Error('x'); })).toThrow('x');
            expect([CORNER_SMOOTH.enabled, cornerRetryOpen()]).toEqual([true, true]);
        });
    });

    it('a loop refused with smooth corners runs again with the stops; refused twice, the first refusal stands', async () => {
        const asked = [];
        const makeRun = () => { asked.push(CORNER_SMOOTH.enabled); throw new Error(CORNER_SMOOTH.enabled ? 'smooth' : 'square'); };
        const was = CORNER_SMOOTH.enabled;
        CORNER_SMOOTH.enabled = true;
        try {
            await expect(twoPassSolve({ makeRun, goals: [], name: 't', boot: { level: 0, x: 0, y: 0 } })).rejects.toThrow();
        } finally { CORNER_SMOOTH.enabled = was; }
        expect(CORNER_SMOOTH_COUNTS.retried).toBeGreaterThan(0);
        expect(asked.length).toBeGreaterThanOrEqual(2);
    });
});
