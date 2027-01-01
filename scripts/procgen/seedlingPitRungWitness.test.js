/**
 * ⛓ hammer-phase PIT RUNG CATCH (inside `PIT_LANDING_PICK`, OFF; slice `seedling-hammer-pit-rung`, report
 * `CC/docs/cloud-reports/seedling-hammer-pit-rung.md`) — the bare pass's witness leg (`PIT_RUNG_WITNESS`), solved as
 * the bare pass solves it (`seedlingPitRungWitnessRows.js`). OFF it solves with the landing hit; ON, before the catch,
 * its 5th sibling's route died on botDriverV2's dwell check (`BotDriverV2Error`) and the whole leg refused.
 */
import { beforeAll, describe, expect, it } from 'vitest';

import { loadWitnessLeg, solveWitnessLeg } from './seedlingPitRungWitnessRows.js';
import { withBaitTargetGone } from '../../frontend/modules/seedlingDemo/solverBot.js';

let W;
let off;
beforeAll(() => { W = loadWitnessLeg(); });
// `BAIT_TARGET_GONE` (ON since 2026-12-31) held OFF but in its own row: the other rows need the sibling (14,4) refused.
const solveLeg = (on, narrow, gone = false) => withBaitTargetGone(gone, () => solveWitnessLeg(W, on, narrow));

describe('PIT RUNG CATCH — the bare pass\'s witness leg', () => {
    beforeAll(() => { off = solveLeg(false); }, 300_000);

    it('OFF: SOLVED in 232 ticks into L17, the landing hit (the rung is never read)', () => {
        expect(W.leg).toBeDefined();
        expect(off.res.ok).toBe(true);
        expect([off.ticks, off.level]).toEqual([232, 17]);
        expect(off.hits).toEqual([[220, 17, 'bob@96,32']]);
        expect(off.notes).toEqual([]);
    });

    it('ON: SOLVED — the hitless sibling (13,5) in 217 ticks; the dwell-refused (14,4) is a failed try, not the leg\'s refusal', () => {
        const on = solveLeg(true);
        expect(on.res.ok).toBe(true);
        expect([on.ticks, on.level, on.hits]).toEqual([217, 17, []]);
        const note = on.notes.at(-1);
        expect(note.goal).toEqual([12, 4]);
        expect(note.tile).toEqual([13, 5]);
        expect(note.hits).toEqual([{ t: 220, level: 17, source: 'chaser', id: 'bob@96,32' }]);
        expect(note.tried.map((r) => [r.tile, r.ok, r.error ?? null])).toEqual([
            [[12, 3], false, null], [[13, 4], false, null], [[13, 3], false, null], [[13, 5], true, null],
            [[14, 4], false, 'BotDriverV2Error'], [[14, 3], false, null]]);
        expect(note.tried[4].refused).toMatch(/bait \(bob@192,80\): the dwell's condition/);
        // the pick's landing is clear; its look-ahead is not (no sibling has a clear one: pickPitLanding's order)
        expect(note.tried[3].settleHits).toBe(1);
    }, 300_000);

    it('ON with `BAIT_TARGET_GONE`: (14,4) solves too, and its clear landing is taken before the shorter (13,5)', () => {
        const on = solveLeg(true, undefined, true);
        expect([on.res.ok, on.level, on.hits]).toEqual([true, 17, []]);
        const note = on.notes.at(-1);
        expect(note.tile).toEqual([14, 4]);
        const byTile = (t) => note.tried.find((r) => String(r.tile) === String(t));
        expect([byTile([14, 4]).settleHits, byTile([13, 5]).settleHits]).toEqual([0, 1]);
        expect(byTile([14, 4]).ticks).toBeGreaterThan(byTile([13, 5]).ticks);
    }, 300_000);
});
