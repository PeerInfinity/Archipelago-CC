/**
 * ⛓ seedling-held-retry-continue — WHO ASKS FOR THE MARK (`shouldStop.marksErrors`): only a request that may continue
 * into its held retry. `solveSegment` is a stub that notes the deadline it was handed and raises a solver error (what
 * the mark then does is `jsRuntimeHeldRetryContinue.test.js` (b)).
 */
import { describe, expect, it, vi } from 'vitest';

const { seen } = vi.hoisted(() => ({ seen: [] }));
vi.mock('./solverBot.js', async (importActual) => {
    const actual = await importActual();
    return { ...actual, solveSegment: (o) => {
        seen.push(o.shouldStop === null ? null : o.shouldStop.marksErrors === true);
        throw new actual.SolverBotError('stub');
    } };
});

import { loadTape } from './fixtures/index.js';
import { withHeldRetryContinue } from './heldRetryContinue.js';
import { ANYTIME_PASSES, liveOf, solveAnytime } from './jsRuntimeSolver.js';
import { atlasLevelSource } from './levelSource.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';

const levelSource = atlasLevelSource();
const staging = stagingFromTape(loadTape('r9-solve-2'));
/** What the passes' deadlines asked for: true / false, or null with no deadline. */
function marks(budgets) {
    seen.length = 0;
    const live = liveOf(createRunForStaging(staging, levelSource, { scratchPersistence: true }));
    const out = solveAnytime({ staging, perTick: [], live, levelSource, name: 'mark', scratchPersistence: true, equips: null,
        solverGoal: { kind: 'collect-placement', placement: { x: 72, y: 40 } }, ...budgets }, { passes: ANYTIME_PASSES });
    expect(out.ok).toBe(false);
    expect(seen.length).toBeGreaterThan(0);
    return [...new Set(seen)];
}

describe('the mark is asked only by a request that may continue', () => {
    it('the JS page\'s first ask (a budget and `continueBudgetWork`) asks for it', () => {
        expect(marks({ budgetWork: 640, continueBudgetWork: 2560 })).toEqual([true]);
    });

    it('a request without `continueBudgetWork` (the wasm page\'s, a held retry\'s) does not; an unbudgeted one has no deadline', () => {
        expect(marks({ budgetWork: 640 })).toEqual([false]);
        expect(marks({ budgetWork: 2560 })).toEqual([false]);
        expect(marks({ continueBudgetWork: 2560 })).toEqual([null]);
    });

    it('the switch OFF: not even with `continueBudgetWork`', () => withHeldRetryContinue(false, () => {
        expect(marks({ budgetWork: 640, continueBudgetWork: 2560 })).toEqual([false]);
    }));
});
