import { describe, expect, it } from 'vitest';
import { WBA_FLIP_SWITCHES, withWbaFlip } from './wbaFlipSet.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';

describe('the WBA split flip set', () => {
    it('names five switches, each ON by default (=0 opts out) and in the worker\'s env table', () => {
        expect(Object.keys(WBA_FLIP_SWITCHES).sort()).toEqual(['AXE_TIMING_SWORD_SWAP', 'LIGHTS_ROLLOUT_SHARE',
            'PRESS_GLIDE_FOLLOW', 'PRESS_KILL_BOMBS', 'SPEAR_PRESS_GATE_WAIT']);
        for (const [k, sw] of Object.entries(WBA_FLIP_SWITCHES)) {
            expect(sw.enabled).toBe(process.env[`SEEDLING_${k}`] !== '0');
            expect(SOLVER_ENV_NAMES).toContain(`SEEDLING_${k}`);
        }
    });

    it('withWbaFlip sets every one and restores each, also on a throw and for a promise', async () => {
        const before = Object.values(WBA_FLIP_SWITCHES).map((sw) => sw.enabled);
        expect(withWbaFlip(false, () => Object.values(WBA_FLIP_SWITCHES).map((sw) => sw.enabled))).toEqual([false, false, false, false, false]);
        expect(Object.values(WBA_FLIP_SWITCHES).map((sw) => sw.enabled)).toEqual(before);
        expect(() => withWbaFlip(false, () => { throw new Error('x'); })).toThrow('x');
        expect(Object.values(WBA_FLIP_SWITCHES).map((sw) => sw.enabled)).toEqual(before);
        const inside = await withWbaFlip(false, async () => Object.values(WBA_FLIP_SWITCHES).every((sw) => !sw.enabled));
        expect(inside).toBe(true);
        expect(Object.values(WBA_FLIP_SWITCHES).map((sw) => sw.enabled)).toEqual(before);
    });
});
