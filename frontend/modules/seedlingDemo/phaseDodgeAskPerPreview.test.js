/**
 * seedlingDemo/phaseDodgeAskPerPreview.test — ⛓ SEEDLING HAMMER L104 COST: the switch `PHASE_DODGE_ASK_PER_PREVIEW`
 * (ON by default): its default, its env-channel name, and its wrapper. The solve rows are `hammerPhaseDodgeAskPerPreview.test.js`.
 */
import { describe, expect, it } from 'vitest';

import { PHASE_DODGE_ASK_PER_PREVIEW, PHASE_DODGE_ASK_PER_PREVIEW_DEFAULT, withPhaseDodgeAskPerPreview }
    from './phaseDodgeAskPerPreview.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';

describe('PHASE_DODGE_ASK_PER_PREVIEW — the switch', () => {
    it('is ON by default (L72 SERIES STAND, ⚖ the maintainer 2026-12-16) and named once in the solve worker\'s env channel', () => {
        expect(PHASE_DODGE_ASK_PER_PREVIEW_DEFAULT).toBe(true);
        if (globalThis.process?.env?.SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW === undefined) {
            expect(PHASE_DODGE_ASK_PER_PREVIEW.enabled).toBe(true);
        }
        expect(SOLVER_ENV_NAMES.filter((n) => n === 'SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW')).toHaveLength(1);
    });

    it('the wrapper sets and restores, also on a throw and after a promise', async () => {
        const was = PHASE_DODGE_ASK_PER_PREVIEW.enabled;
        expect(withPhaseDodgeAskPerPreview(true, () => PHASE_DODGE_ASK_PER_PREVIEW.enabled)).toBe(true);
        expect(PHASE_DODGE_ASK_PER_PREVIEW.enabled).toBe(was);
        expect(withPhaseDodgeAskPerPreview(false, () => PHASE_DODGE_ASK_PER_PREVIEW.enabled)).toBe(false);
        expect(withPhaseDodgeAskPerPreview('1', () => PHASE_DODGE_ASK_PER_PREVIEW.enabled)).toBe(false);
        expect(() => withPhaseDodgeAskPerPreview(true, () => { throw new Error('boom'); })).toThrow('boom');
        expect(PHASE_DODGE_ASK_PER_PREVIEW.enabled).toBe(was);
        const seen = await withPhaseDodgeAskPerPreview(true, async () => PHASE_DODGE_ASK_PER_PREVIEW.enabled);
        expect(seen).toBe(true);
        expect(PHASE_DODGE_ASK_PER_PREVIEW.enabled).toBe(was);
    });
});
