/**
 * seedlingDemo/heldRetryContinue — ⛓⛓ seedling-held-retry-continue — **THE FIRST ASK CONTINUES INTO THE HELD RETRY,
 * AND A BUDGET'S REFUSAL SAYS SO** (`HELD_RETRY_CONTINUE`, ON by default; `SEEDLING_HELD_RETRY_CONTINUE=0` turns it off,
 * or the JS page's `?seedlingSolverEnv=SEEDLING_HELD_RETRY_CONTINUE=0`; `withHeldRetryContinue(enabled, fn)`). ⚖ The
 * maintainer, 2026-12-20: *"Yes please."* to building the missing-mark fix and the retry continue, ON by default.
 *
 * MEASURED (85 recorded L22 and L40 asks, node, on the page's own solver; the slice's throwaway measure): the held retry
 * runs the pass the 640 cut again from its start, so the first ask's work in that pass is done twice. 36 of 77 L40 asks
 * take the retry; their first asks were ~1220 of ~4870 s.
 *
 * ON, two things change:
 *  - THE MARK (`solverBot.withSolveDeadline`, asked by `shouldStop.marksErrors`): in a request that may continue (below),
 *    a `SolverBotError` raised after the segment's deadline tripped carries the deadline (`e.deadline`), as a
 *    `SolverRefusal` always did. MEASURED: L40 asks 9aefd2e24297 and c9426fbdccc3 trip
 *    the dashless pass's budget at `walk`; the press kill then skips its HAMMER_SAFETY fallback because the deadline
 *    tripped (`execKillByPressHold`) and rethrows its `SolverBotError` unmarked, so the page counted the budget's
 *    refusal as the room's word and the retry skipped that pass. Marked, the retry runs it: 1642 t -> 1722 t (hitless).
 *    ⚖ The maintainer, 2026-12-20: *"Yes please."* to keeping it to the requests that may continue. In a request that
 *    may not (the wasm page's), the mark alone makes the retry repeat the dashless pass: those two asks went 177 -> 259 s
 *    and 179 -> 286 s, and no other of the 85 moved.
 *  - THE CONTINUE (`jsRuntimeSolver.solveAnytime`, asked by a request's `continueBudgetWork`, which the JS page's
 *    FIRST ask carries: `budget × SOLVE_RETRY_BUDGET_FACTOR`): when the budget trips with no plan in hand, at any site
 *    but `sword-dash`, the attempt does not stop: its work clock is set back to the pass's start and its budget becomes
 *    `continueBudgetWork`, so the pass and every pass after it run as the held retry's request would have run them. The
 *    answer carries `continued`, and the page counts it as the retry already spent. A trip at `sword-dash` keeps
 *    today's rule (the pass may still return its partial dash schedule, which the page plays): no continue there.
 *    Nor at a trip after a rung's share ran out in the request (the bulb shove's pool, `shareStops`; the pit siblings'
 *    share, `starved`): both are sized once per request from the units then left, so a continued pass keeps the small
 *    first-ask share where the held retry sizes it from its 4× budget. MEASURED (90 recorded asks over 11 levels): two
 *    L74 asks the retry solves hitless (128 t, 139 t) re-arrived when continued, both with the shove's pool run out
 *    before the trip; sized as for the retry, both solve as before. ⚖ The maintainer, 2026-12-21: *"Yes, please start
 *    this now."* to building this rule and measuring it again.
 *    MEASURED with the mark: the 36 L40 asks 4877 -> 4139 s, the same route on all 36 (30 byte-identical; 4 differ in
 *    work only: the bulb shove's pool is sized from what the pass had left at its first ask, smaller in a continued
 *    attempt than in a fresh retry — kept, the simplest build). L22's retries are all cut at `sword-dash`: unchanged.
 *
 * OFF: both reads are false — byte-identical to the solver before this slice.
 * ⛓ THE THREADS: the worker reads it as every solver switch (env, through `solverEnvChannel`'s shim); the page's MAIN
 * thread reads the page URL's own `?seedlingSolverEnv=` too (`pageSolverEnvSwitchOff`), to decide `continueBudgetWork`.
 */
import { pageSolverEnvSwitchOff } from './solverEnvChannel.js';

export const HELD_RETRY_CONTINUE = {
    enabled: globalThis.process?.env?.SEEDLING_HELD_RETRY_CONTINUE !== '0' && !pageSolverEnvSwitchOff('SEEDLING_HELD_RETRY_CONTINUE'),
};
export const HELD_RETRY_CONTINUE_DEFAULT = true;

/** Run `fn` with `HELD_RETRY_CONTINUE` set to `enabled`, restoring the previous value (also on a throw). */
export function withHeldRetryContinue(enabled, fn) {
    const was = HELD_RETRY_CONTINUE.enabled;
    HELD_RETRY_CONTINUE.enabled = enabled === true;
    try { return fn(); } finally { HELD_RETRY_CONTINUE.enabled = was; }
}
