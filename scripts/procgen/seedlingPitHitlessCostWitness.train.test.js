/**
 * ⛓ hammer-phase PIT HITLESS COST (inside `PIT_LANDING_PICK`, OFF; slice `seedling-hammer-pit-cost`, report
 * `CC/docs/cloud-reports/seedling-hammer-pit-cost.md`) — the bare pass's witness leg (`PIT_RUNG_WITNESS`) through the
 * PAGE's expiry branch (`pageLadder`: `SOLVER_BUDGET_WORK`, then the held retry at ×`SOLVE_RETRY_BUDGET_FACTOR`).
 * At 640 the own attempt leaves ~100 units and the hitless sibling (13,5) needs ~350 alone, so no sibling fits: the rung
 * is STARVED, the pass says so, and the page asks the held retry. At 2560 (13,5) fits its share and is driven by
 * REPLAYING its kept try (no second search): 217 ticks, no hit. TRAIN tier by cost (~50 s ON).
 */
import { beforeAll, describe, expect, it } from 'vitest';

import { loadWitnessLeg, solveWitnessLeg as solveRows } from './seedlingPitRungWitnessRows.js';
import { SOLVER_BUDGET_WORK } from '../../frontend/modules/seedlingDemo/jsRuntimeSolver.js';
import { SOLVE_RETRY_BUDGET_FACTOR } from '../../frontend/modules/seedlingDemo/wasmPlayback.js';
import { withDetourLazyVias } from '../../frontend/modules/seedlingDemo/detourLazyVias.js';
import { PIT_LANDING_PICK } from '../../frontend/modules/seedlingDemo/pitLandingPick.js';
import { withBaitTargetGone } from '../../frontend/modules/seedlingDemo/solverBot.js';

// `BAIT_TARGET_GONE` (ON since 2026-12-31) held OFF: these rows need the sibling (14,4) refused. ON it solves: `seedlingPitRungWitness.test.js`.
const solveWitnessLeg = (...args) => withBaitTargetGone(false, () => solveRows(...args));

let W;
beforeAll(() => { W = loadWitnessLeg(); }, 300_000);

describe('PIT HITLESS COST — the witness leg through the page\'s held retry', () => {
    it('OFF: answered in the first attempt, 232 ticks, the landing hit', () => {
        const off = solveWitnessLeg(W, false, null, { budgetWork: SOLVER_BUDGET_WORK, page: true });
        expect([off.res.ok, off.ticks, off.hits, off.ladder.outcome, off.ladder.retries]).toEqual([true, 232, [[220, 17, 'bob@96,32']],
            'answered', 0]);
    }, 300_000);

    it('ON: the first attempt is starved, the held retry picks (13,5) by replay: 217 ticks, no hit', () => {
        const on = solveWitnessLeg(W, true, null, { budgetWork: SOLVER_BUDGET_WORK, page: true });
        expect([on.res.ok, on.ticks, on.level, on.hits]).toEqual([true, 217, 17, []]);
        expect([on.ladder.outcome, on.ladder.retries]).toEqual(['retried', 1]);
        const [first, retry] = on.ladder.attempts;
        expect(first.budget).toBe(SOLVER_BUDGET_WORK);
        expect(first.passes[0]).toMatchObject({ pass: 'dashless', ok: true, ticks: 232, pitStarved: true, limit: 'budget' });
        expect(first.passes[0].work).toBeLessThanOrEqual(SOLVER_BUDGET_WORK + 1); // the shares keep the pass inside its budget
        expect(retry.budget).toBe(SOLVER_BUDGET_WORK * SOLVE_RETRY_BUDGET_FACTOR);
        expect(retry.passes[0]).toMatchObject({ pass: 'dashless', ok: true, ticks: 217 });
        expect(retry.passes[0].work).toBeLessThanOrEqual(retry.budget);
        const [starved, picked] = on.notes;
        expect([starved.picked, starved.starved]).toEqual([null, true]);
        expect([picked.tile, picked.replayed]).toEqual([[13, 5], true]);
    }, 300_000);

    it('ON, the mutants: no replay (`reuseTry` off) or no starved retry (`starvedRetry` off) keeps the hit plan', () => {
        for (const knob of ['reuseTry', 'starvedRetry']) {
            const was = PIT_LANDING_PICK[knob];
            PIT_LANDING_PICK[knob] = false;
            try {
                // without DETOUR_LAZY_VIAS: with it the retry has the units to find the hitless plan even so
                const on = withDetourLazyVias(false, () => solveWitnessLeg(W, true, null, { budgetWork: SOLVER_BUDGET_WORK, page: true }));
                expect([knob, on.res.ok, on.ticks, on.hits.length]).toEqual([knob, true, 232, 1]);
            } finally { PIT_LANDING_PICK[knob] = was; }
        }
    }, 600_000);
});
