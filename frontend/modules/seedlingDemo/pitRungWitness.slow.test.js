/**
 * ⛓ hammer-phase PIT RUNG CATCH (inside `PIT_LANDING_PICK`, OFF; slice `seedling-hammer-pit-rung`, report
 * `CC/docs/cloud-reports/seedling-hammer-pit-rung.md`) — the bare pass's witness leg (`PIT_RUNG_WITNESS`), solved as
 * the bare pass solves it (`scripts/procgen/seedlingPitRungWitnessRows.js`), with the source guard narrowed to the one sibling whose
 * route dies on botDriverV2's dwell check (`BotDriverV2Error`): the goal's own plan must stand, byte for byte OFF's.
 * SLOW tier: measured ~2.5 min for this row alone (the default tier's injected twin is `pitLandingPickCatch.test.js`).
 */
import { beforeAll, describe, expect, it } from 'vitest';

import { loadWitnessLeg, solveWitnessLeg } from '../../../scripts/procgen/seedlingPitRungWitnessRows.js';
import { withBaitTargetGone } from './solverBot.js';

let W;
let off;
beforeAll(() => { W = loadWitnessLeg(); });
// `BAIT_TARGET_GONE` (ON since 2026-12-31) held OFF: these rows need the sibling (14,4) refused. ON it solves: `seedlingPitRungWitness.test.js`.
const solveLeg = (on, narrow) => withBaitTargetGone(false, () => solveWitnessLeg(W, on, narrow));

describe('PIT RUNG CATCH — the bare pass\'s witness leg, a sibling that throws (slow)', () => {
    beforeAll(() => { off = solveLeg(false); }, 300_000);

    it('ON, the source guard narrowed to the throwing sibling: the goal\'s own plan stands, byte for byte OFF\'s', () => {
        const on = solveLeg(true, [[12, 4], [14, 4]]);
        expect(on.res.ok).toBe(true);
        expect([on.ticks, on.hash, on.hits]).toEqual([off.ticks, off.hash, off.hits]);
        const note = on.notes.at(-1);
        expect(note.picked).toBeNull();
        expect(note.tried.map((r) => [r.tile, r.ok, r.error])).toEqual([[[14, 4], false, 'BotDriverV2Error']]);
    }, 300_000);
});
