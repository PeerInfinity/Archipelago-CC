/**
 * seedlingDemo/solveAheadRetry — **THE HELD RETRY, FOR A SOLVE AHEAD** (slice `seedling-ahead-retry`; ⚖ the maintainer
 * 2026-12-16: *"One retry at 4x the limit, then solving ahead continues to the next room. If the retry also fails, it stops
 * as today, and the same problem isn't retried again."*; the model half of `solveAheadCore.js`, handed in by each runtime).
 *
 * The policy is the LIVE path's own, called and never copied: `wasmPlayback.expiryAction` says whether a budget-cut answer
 * is retried (so a cut answer that holds a plan is played, or retried, exactly as the room's own solve would), and
 * `SOLVE_RETRY_BUDGET_FACTOR`, `passesAfter` and `betterAnswer` say what is asked and what is kept
 * (`jsRuntimeSolver.retryHeld`, `seedlingWasmPlayback.retrySolve`).
 */
import { ANYTIME_PASSES, betterAnswer, budgetCut, budgetLimited, passesAfter } from './jsRuntimeSolver.js';
import { stampHooks } from './jsRuntimeSolveService.js';
import { expiryAction, SOLVE_RETRY_BUDGET_FACTOR } from './wasmPlayback.js';

/**
 * @param {object} [o]
 * @param {(passes: object[], cut: object) => object[]} [o.orderPasses]  the order the runtime's own held retry asks its
 *        passes in (the JS page: `heldRetryPasses`; the wasm page: as they stand)
 */
export function createAheadRetry({ orderPasses = (passes) => passes } = {}) {
    return {
        /**
         * The retry the live path would send for `request` answered by `handle` (attempt 0), or null when it would send
         * none: the answer was not cut at its work limit, a plan it plays, no limit, no pass left, a stopped solve.
         * `held` is what the live path holds after sending it (`solveAheadCore.takeHeldRetry`).
         */
        plan(request, handle) {
            const cut = handle.result;
            if (!budgetCut(cut) || !budgetLimited(request.budgetWork)) return null;
            // ⛓ seedling-held-retry-continue — a continued answer has had its retry: the live path gives up or plays, as after one
            if (cut?.continued) return null;
            const asked = request.passes ?? ANYTIME_PASSES;
            const answered = handle.answered ?? 0;
            if (expiryAction({ provisional: cut, retries: 0, unanswered: answered < asked.length }) !== 'retry') return null;
            const passes = orderPasses(passesAfter(asked, answered), cut);
            if (passes.length === 0) return null;
            const budget = request.budgetWork * SOLVE_RETRY_BUDGET_FACTOR;
            // eslint-disable-next-line no-unused-vars -- ⛓ seedling-held-retry-continue: the retry is not continued again
            const { continueBudgetWork: _continue, ...asked0 } = request;
            return { request: { ...asked0, passes, budgetWork: budget },
                held: { retries: 1, budget, budgets: [request.budgetWork, budget], passes, best: betterAnswer(null, cut) ? cut : null } };
        },
        /**
         * What the live path makes of the retry's answer: `{answer, failed}`. A second cut with no plan is a refusal, also
         * when the first attempt held a plan (the live path gives up there too); otherwise the better of the two.
         * `failed`: the solver really answered and there is no plan (a stopped, cancelled or crashed retry is no such answer).
         */
        outcome(held, result) {
            if (result?.kind === 'stopped') return { answer: result, failed: false };
            const gaveUp = budgetCut(result) && expiryAction({ provisional: result, retries: held.retries }) !== 'provisional';
            const answer = held.best && !(gaveUp && held.best.ok) && !betterAnswer(held.best, result) ? held.best : result;
            return { answer, failed: !answer?.ok && Array.isArray(result?.passes) };
        },
        /** The solver switches in force, as one comparable value: a remembered failure holds for these only. */
        switches: () => JSON.stringify(stampHooks({})),
    };
}
