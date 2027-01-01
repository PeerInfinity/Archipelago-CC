/**
 * seedlingDemo/hammerSecondTry.test — ⛓ SEEDLING HAMMER-PHASE: the second try without a new switch (`solverSecondTry.js`).
 */
import { describe, expect, it } from 'vitest';

import { CORNER_SMOOTH, withCornerSmooth } from './botDriverV2.js';
import { CLOSE_IN, withCloseIn } from './solverBot.js';
import { openSecondTries, SECOND_TRIES } from './solverSecondTry.js';
import { twoPassSolve } from './twoPassSolve.js';

/** What a loop that is refused every time was asked with, as `[corners, closeIn]` pairs, and the refusal it answers with. */
async function asked(corners, closeIn) {
    const was = [CORNER_SMOOTH.enabled, CLOSE_IN.enabled];
    const seen = [];
    const makeRun = () => { seen.push([CORNER_SMOOTH.enabled, CLOSE_IN.enabled]); throw new Error(`refused ${seen.length}`); };
    [CORNER_SMOOTH.enabled, CLOSE_IN.enabled] = [corners, closeIn];
    try {
        const why = await twoPassSolve({ makeRun, goals: [], name: 't', boot: { level: 0, x: 0, y: 0 } }).then(() => null, (e) => e.message);
        expect([CORNER_SMOOTH.enabled, CLOSE_IN.enabled]).toEqual([corners, closeIn]);
        return { seen, why };
    } finally { [CORNER_SMOOTH.enabled, CLOSE_IN.enabled] = was; }
}

describe('the second try without a new switch', () => {
    it('no switch ON: no row is open and a refused loop runs once', async () => {
        withCornerSmooth(false, () => withCloseIn(false, () => expect(openSecondTries()).toEqual([])));
        expect(await asked(false, false)).toEqual({ seen: [[false, false]], why: 'refused 1' });
    });

    it('one switch ON: refused, it runs again with that switch OFF, and the first refusal stands', async () => {
        expect(await asked(true, false)).toEqual({ seen: [[true, false], [false, false]], why: 'refused 1' });
        expect(await asked(false, true)).toEqual({ seen: [[false, true], [false, false]], why: 'refused 1' });
    });

    it('both ON: every combination once, the last with both OFF', async () => {
        const { seen, why } = await asked(true, true);
        expect(seen).toEqual([[true, true], [true, false], [false, true], [false, false]]);
        expect(why).toBe('refused 1');
    });

    it('the rows mark their answers apart', () => {
        expect(new Set(SECOND_TRIES.map((t) => t.mark[0])).size).toBe(SECOND_TRIES.length);
    });
});
