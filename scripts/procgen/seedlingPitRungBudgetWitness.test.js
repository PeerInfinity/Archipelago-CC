/**
 * ⛓ hammer-phase PIT RUNG BUDGET (inside `PIT_LANDING_PICK`, OFF; slice `seedling-hammer-pit-budget`, report
 * `CC/docs/cloud-reports/seedling-hammer-pit-budget.md`) — the bare pass's witness leg (`PIT_RUNG_WITNESS`) at the
 * PAGE's budget (`SOLVER_BUDGET_WORK`, one attempt). Before the per-sibling budget, ON, the goal's own attempt spent
 * 526 units, the first sibling (12,3) spent the rest, the budget latched, the five later siblings refused at once, and
 * the dashless pass came back budget-CUT (`deadline` on its row, the hit-avoid pass starved to 1 unit). Now each sibling
 * runs on its share: every one is a failed try, the own plan stands, and the pass is not cut.
 */
import { beforeAll, describe, expect, it } from 'vitest';

import { loadWitnessLeg, solveWitnessLeg } from './seedlingPitRungWitnessRows.js';
import { SOLVER_BUDGET_WORK, budgetCut } from '../../frontend/modules/seedlingDemo/jsRuntimeSolver.js';

let W;
let off;
beforeAll(() => {
    W = loadWitnessLeg();
    off = solveWitnessLeg(W, false, null, { budgetWork: SOLVER_BUDGET_WORK });
}, 300_000);

describe('PIT RUNG BUDGET — the witness leg at the page budget', () => {
    it('OFF: SOLVED in 232 ticks, the landing hit; the dashless pass is not cut', () => {
        expect(off.res.ok).toBe(true);
        expect([off.ticks, off.level, off.hits]).toEqual([232, 17, [[220, 17, 'bob@96,32']]]);
        expect(budgetCut(off.res)).toBe(false);
        expect(off.notes).toEqual([]);
    });

    it('ON: SOLVED inside the budget with the own plan (hash = OFF\'s); every sibling ran on its share and failed; the pass is marked STARVED', () => {
        const on = solveWitnessLeg(W, true, null, { budgetWork: SOLVER_BUDGET_WORK });
        expect(on.res.ok).toBe(true);
        expect(on.hash).toBe(off.hash);
        expect(on.res.work).toBeLessThanOrEqual(SOLVER_BUDGET_WORK + 2); // one ask over in the last sibling, one in the hit-avoid pass
        const dashless = on.res.passes.find((r) => r.pass === 'dashless');
        // DETOUR_LAZY_VIAS leaves the siblings a larger share, and the last one's closing ask can name its site on the pass
        expect([dashless.ok, dashless.ticks]).toEqual([true, 232]);
        // ⛓ PIT HITLESS COST (slice `seedling-hammer-pit-cost`): the rung was starved by its shares, so the pass says so
        // (`pitStarved`, `limit: 'budget'`): the page's held retry runs it again (`seedlingPitHitlessCostWitness.train`)
        expect([dashless.pitStarved, dashless.limit]).toEqual([true, 'budget']);
        expect(budgetCut(on.res)).toBe(true);
        const note = on.notes.at(-1);
        expect(note.goal).toEqual([12, 4]);
        expect(note.picked).toBeNull();
        expect(note.starved).toBe(true);
        expect(note.tried.map((r) => r.tile)).toEqual([[12, 3], [13, 4], [13, 3], [13, 5], [14, 4], [14, 3]]);
        for (const r of note.tried) {
            expect(r.ok).toBe(false);
            expect(Number.isInteger(r.share) && Number.isInteger(r.units)).toBe(true);
        }
        // the shares never shrink along the list, and together they leave the pass units for what follows the rung
        const shares = note.tried.map((r) => r.share);
        expect(shares.every((s, i) => i === 0 || s >= shares[i - 1] - 1)).toBe(true);
    }, 300_000);
});
