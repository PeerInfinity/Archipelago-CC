/**
 * seedlingDemo/hammerCornerSmooth.test — ⛓ SEEDLING HAMMER-PHASE DASH-DEFAULT: `CORNER_SMOOTH`, corners without a stop, OFF.
 */
import { describe, expect, it } from 'vitest';

import { CORNER_SMOOTH, CORNER_SMOOTH_DEFAULT, CORNER_SMOOTH_RADIUS, withCornerSmooth, waypointReached } from './botDriverV2.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';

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
