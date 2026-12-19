/**
 * ⛓⛓ seedlingDemo/declineIdleReask — **AFTER A ROOM REFUSAL THE PLAYER STANDS STILL AND THE PAGE ASKS AGAIN**
 * (slice `seedling-js-decline-idle-reask`; `DECLINE_IDLE_REASK`, ON by default since 2026-12-19). ⚖ The maintainer
 * 2026-12-15: *"Build it, OFF (Recommended)"*; 2026-12-19, on the measure below: ON as built.
 *
 * MEASURED (`Archipelago-CC-history:CC/docs/cloud-reports/seedling-hammer-l40-totem-measure.md`): L40's Totem Part is
 * refused or solved by the MOMENT the page asks. Both recorded refusals solve hitless when the same goal is asked
 * later from the same spot: the continuation 32 idle ticks on, the re-arrival 24. Over 202 asks recorded in browser games,
 * 114 captured requests and level 75 at 60 arrival moments
 * (`Archipelago-CC-history:CC/docs/cloud-reports/seedling-hammer-reask-cuts-measure.md`): 10 more solves, every one
 * hitless; no solve lost and no plan changed.
 *
 * ON, when an ask ends in a ROOM REFUSAL (`roomRefusal`), before that refusal's own outcome (a forced re-arrival, a
 * decline, or the named failure of a second budget cut):
 *   1. the player stands still (empty key sets) and the page asks the same goal again `IDLE_REASK_OFFSETS` idle ticks
 *      after the refused ask, each a fresh ask with its own budget and held retry;
 *   2. THE HIT STOP: a FORK of the live run stands still first, so only the offsets BEFORE the first model hit or death
 *      are asked and the player never stands into it. A live hit nobody foresaw ends the schedule too;
 *   3. THE CAP: no re-ask lets the room run `IDLE_REASK_CAP_TICKS` ticks since the later of the session's boot and the
 *      last tick a plan played there (walked and keyboard ticks count);
 *   4. only a plan the model calls HITLESS is played; any other answer moves on to the next offset;
 *   5. when nothing ships, the first refusal's own outcome follows, with its own words.
 * A pause or any tick the schedule did not make ends it the same way; a replaced session drops it (a new ask, as ever).
 * At most one schedule for a goal's refused continuation and one for its first refused fresh solve.
 *
 * ⛓ THE THREAD: `createRuntimeSolver` (the one reader) runs on the page's MAIN thread, which has no `process`, so the
 * read also asks the page URL's `?seedlingSolverEnv=`: `SEEDLING_DECLINE_IDLE_REASK=0` there opts the page out
 * (`pageSolverEnvSwitchOff`), in the environment a node process. ⛔ The JS page only: the wasm page does not read it.
 * OFF: no request, tick or outcome changes; `createRuntimeSolver` still notes where the last plan tick was (`planTickEnd`), which only the cap reads.
 */
import { pageSolverEnvSwitchOff, pageSolverEnvSwitchOn } from './solverEnvChannel.js';

export const DECLINE_IDLE_REASK = { enabled: globalThis.process?.env?.SEEDLING_DECLINE_IDLE_REASK !== '0' };
export const DECLINE_IDLE_REASK_DEFAULT = true;

/** Run `fn` with `DECLINE_IDLE_REASK` set to `enabled`, restoring the previous value. */
export function withDeclineIdleReask(enabled, fn) {
    const was = DECLINE_IDLE_REASK.enabled;
    DECLINE_IDLE_REASK.enabled = enabled === true;
    try { return fn(); } finally { DECLINE_IDLE_REASK.enabled = was; }
}

/** The switch; the page URL's own word wins over it, either way. */
export const declineIdleReaskOn = (scope = globalThis) => (DECLINE_IDLE_REASK.enabled || pageSolverEnvSwitchOn('SEEDLING_DECLINE_IDLE_REASK', scope))
    && !pageSolverEnvSwitchOff('SEEDLING_DECLINE_IDLE_REASK', scope);

/**
 * The idle ticks after the refused ask at which it is asked again. A SEARCH bound, not a game value: strides 4 to 16
 * fixed the same share of the measured re-arrival moments, and 8 is the widest that kept most of the continuation's.
 */
export const IDLE_REASK_OFFSETS = Object.freeze([8, 16, 24, 32]);
/** A room must not run this many ticks with no plan's input (measured: at L54 (128,448) 40 leave no hitless exit). */
export const IDLE_REASK_CAP_TICKS = 40;

/**
 * Is `answer` a ROOM REFUSAL: the solver's own word about the room? `kind` 'refusal' and no `deadline` on the answer
 * itself — `expiryFailure`'s own test for the refusal that leads. An attempt whose later pass the budget cut still is
 * one when the answer kept is an earlier pass's uncut refusal; an answer that only ran out of work is not.
 */
export const roomRefusal = (answer) => answer?.ok === false && answer.kind === 'refusal' && !answer.deadline;

/**
 * ⛓ **AFTER A CUT TOO** (slice `seedling-js-reask-cuts`; `DECLINE_IDLE_REASK_CUTS`, OFF; ⚖ the maintainer 2026-12-19: measure
 * a version with a limit on the extra solving). ON, with `DECLINE_IDLE_REASK` ON: an ask whose answer only ran out of work
 * (`cutRefusal`, its held retry already spent) opens the same schedule, and THE LIMIT is that each of ITS re-asks gets the
 * first budget alone, no held retry. A schedule a room refusal opened is unchanged.
 * Why one budget is enough (the recorded rows of `seedling-hammer-reask-cuts-measure.md`): every L75 moment a re-ask
 * solves, it solves inside the first budget; a re-ask that needs more finds nothing at four times the price.
 */
export const DECLINE_IDLE_REASK_CUTS = { enabled: globalThis.process?.env?.SEEDLING_DECLINE_IDLE_REASK_CUTS === '1' };
export const DECLINE_IDLE_REASK_CUTS_DEFAULT = false;

/** Run `fn` with `DECLINE_IDLE_REASK_CUTS` set to `enabled`, restoring the previous value. */
export function withDeclineIdleReaskCuts(enabled, fn) {
    const was = DECLINE_IDLE_REASK_CUTS.enabled;
    DECLINE_IDLE_REASK_CUTS.enabled = enabled === true;
    try { return fn(); } finally { DECLINE_IDLE_REASK_CUTS.enabled = was; }
}

/** The switch, or the page URL's own. */
export const declineIdleReaskCutsOn = (scope = globalThis) => DECLINE_IDLE_REASK_CUTS.enabled
    || pageSolverEnvSwitchOn('SEEDLING_DECLINE_IDLE_REASK_CUTS', scope);

/** An answer that only ran out of work: a refusal carrying its deadline. */
export const cutRefusal = (answer) => answer?.ok === false && answer.kind === 'refusal' && Boolean(answer.deadline);

/**
 * The offsets worth asking. `unheld`: ticks the room has already run since its boot or its last plan tick. `hitAt`: the
 * idle tick (1 = the first) on which standing still is first hit, or null. `asked`: the last offset already asked.
 */
export function reaskOffsets({ unheld, hitAt = null, asked = 0 }) {
    return IDLE_REASK_OFFSETS.filter((d) => d > asked && unheld + d < IDLE_REASK_CAP_TICKS && (hitAt === null || d < hitAt));
}

/**
 * The first of the next `ticks` idle ticks on which `fork` (a run of its own, stepped here) is hit or dies, or on
 * which the model refuses to step; null = none. `hitCount`: a run's model hits.
 */
export function firstIdleHit(fork, ticks, hitCount) {
    const hits = hitCount(fork);
    const deaths = fork.playerDeaths.length;
    for (let t = 1; t <= ticks; t += 1) {
        try { fork.advance(new Set()); } catch { return t; }
        if (hitCount(fork) > hits || fork.playerDeaths.length > deaths) return t;
    }
    return null;
}
