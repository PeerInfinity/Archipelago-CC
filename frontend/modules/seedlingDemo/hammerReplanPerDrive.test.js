/**
 * SEEDLING HAMMER-PHASE SECOND-TRY — `REPLAN_PER_DRIVE`: a walk's one re-plan is counted in drives.
 *
 * The room is L12 asked for its way north with every item (the survey's step 182): the walk opens doors on its way and then
 * loses its first drive.
 */
import { describe, expect, it } from 'vitest';

import { REPLAN_PER_DRIVE, REPLAN_PER_DRIVE_DEFAULT, withReplanPerDrive } from './solverBot.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { landingStaging, solveFrom } from '../../../scripts/procgen/probe-seedling-er-landings.mjs';

describe('the switch', () => {
    it('ships ON, is named in the worker env channel, and `withReplanPerDrive` restores it', () => {
        const before = REPLAN_PER_DRIVE.enabled;
        expect(REPLAN_PER_DRIVE_DEFAULT).toBe(true);
        expect(before).toBe(globalThis.process?.env?.SEEDLING_REPLAN_PER_DRIVE !== '0');
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_REPLAN_PER_DRIVE');
        withReplanPerDrive(!before, () => expect(REPLAN_PER_DRIVE.enabled).toBe(!before));
        expect(() => withReplanPerDrive(!before, () => { throw new Error('x'); })).toThrow('x');
        expect(REPLAN_PER_DRIVE.enabled).toBe(before);
    });
});

describe('a walk that opened doors and then lost its first drive', () => {
    const ITEMS = ['hasFire', 'hasShield', 'canSwim', 'hasFeather', 'hasSpear', 'hasWand', 'hasFireWand', 'hasGhostSword',
        'hasDarkShield', 'hasDarkSuit', 'hasDarkSword'];
    const goal = { kind: 'reach-exit', exit: { x: 592, y: 0 } };
    const ask = async (on) => {
        const st = await landingStaging({ base: 'r8-solve-11', boot: { level: 12, x: 16, y: 80 }, items: ITEMS, keys: [0, 1, 2, 3, 4] });
        // `solveFrom` settles without a real wait, but it is async: the switch is set for the whole await
        const before = REPLAN_PER_DRIVE.enabled;
        REPLAN_PER_DRIVE.enabled = on;
        try {
            return { solved: await solveFrom(st, [goal], 'second-try') };
        } catch (refusal) {
            return { refusal };
        } finally {
            REPLAN_PER_DRIVE.enabled = before;
        }
    };
    it('OFF: refused without a second try; ON: re-planned once and solved', async () => {
        expect(String((await ask(false)).refusal?.message)).toMatch(/the re-planned corridor failed too/);
        const { solved, refusal } = await ask(true);
        expect(refusal).toBeUndefined();
        expect(solved.out.replans).toBe(1);
        expect(solved.out.transitions.at(-1)).toMatchObject({ to_level: 37 });
    }, 120_000);
});
