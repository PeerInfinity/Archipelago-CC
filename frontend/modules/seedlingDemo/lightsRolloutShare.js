/**
 * lightsRolloutShare — ⛓⛓⛓ SEEDLING HAMMER-PHASE L69 LIGHTS COST: THE LIGHTS VERB'S PORTFOLIO SHARES ITS FORECAST
 * (`LIGHTS_ROLLOUT_SHARE`, OFF; `SEEDLING_LIGHTS_ROLLOUT_SHARE=1`).
 *
 * ⚖ The user approved the slice on 2026-12-05 (*"Measure-first slice (Recommended)"*): L69's `clear-tag {69,0}` solve
 * held the page's worker ~140 s and timed the divergence sweep's leg 570 (`level_69 <- in_pit_L70_3_8 ->
 * location:Level 069 - Lights`) out of its leg budget.
 *
 * MEASURED (`Archipelago-CC-history:CC/docs/cloud-reports/seedling-hammer-l69-lights.md` §3,
 * `profile-seedling-solve-wall.mjs`): 94 % of the solve's wall is `lightsVerb.rolloutLightsFight` → `planLightsSortie` → `forecastPlan` → `forecastTick`, run once per
 * tie order (`LIGHTS_VERB.tieOrders`, two) in each anytime pass, inside ONE `walk → walk` gap the work clock never sees.
 *
 * ON, two EXACT shares (the answer, every plan of every rollout, is the one OFF computes):
 *   1. THE ORDERS SHARE A TRUNK. The tie orders pick different sorties only where a `back` and a `!back` candidate tie
 *      (same landed, same cost). One sweep of the candidates yields every order's pick (each order's own update
 *      sequence over the same candidate results), so the rollouts run as ONE until their picks differ, and fork there.
 *   2. THE LEGS SHARE A PREFIX. Within one (wait, direction) every candidate leg `n` opens with the same held direction;
 *      that prefix carries no swing test and no press, so it lands and kills nothing. It is stepped once, and each
 *      candidate's remainder (the press, the way back, the tail) is forecast from a clone of its prefix.
 *
 * ⛓ THE THREAD: read inside `solveSegment` (the `lights` verb), i.e. the page's SOLVE WORKER and node; no main-thread
 * mapper reads it, so the worker's env channel (`?seedlingSolverEnv=SEEDLING_LIGHTS_ROLLOUT_SHARE=1`) is the whole page
 * wiring. `withLightsRolloutShare(enabled, fn)` for a row or a witness. OFF nothing here is read.
 *
 * ⚖ No single-game constant: the shares read the verb's own search bounds and the fight clone only.
 */

/** ⚖ ON by default since the WBA split flip (user, 2026-12-07: *"Split: flip 3 + LIGHTS (Recommended)"*); `SEEDLING_LIGHTS_ROLLOUT_SHARE=0` opts a node process out (the page's worker has no `process`, so it is ON there). */
export const LIGHTS_ROLLOUT_SHARE = {
    enabled: globalThis.process?.env?.SEEDLING_LIGHTS_ROLLOUT_SHARE !== '0',
};
export const LIGHTS_ROLLOUT_SHARE_DEFAULT = true;

/**
 * The instrument (ON only): `portfolios` the shared portfolios run, `decisions` the sortie/dodge decisions taken on a
 * shared trunk (counted once however many orders ride it), `forks` the trunks that split, `forecastTicks` the
 * forecast ticks the shared search stepped. Nothing reads it but rows and probes. `resetLightsRolloutShareCounts()`.
 */
export const LIGHTS_ROLLOUT_SHARE_COUNTS = { portfolios: 0, decisions: 0, forks: 0, forecastTicks: 0 };

export function resetLightsRolloutShareCounts() {
    LIGHTS_ROLLOUT_SHARE_COUNTS.portfolios = 0;
    LIGHTS_ROLLOUT_SHARE_COUNTS.decisions = 0;
    LIGHTS_ROLLOUT_SHARE_COUNTS.forks = 0;
    LIGHTS_ROLLOUT_SHARE_COUNTS.forecastTicks = 0;
}

/** Run `fn` with `LIGHTS_ROLLOUT_SHARE` set to `enabled`, restoring the previous value (`withWalkBladeArm`'s shape). */
export function withLightsRolloutShare(enabled, fn) {
    const was = LIGHTS_ROLLOUT_SHARE.enabled;
    LIGHTS_ROLLOUT_SHARE.enabled = enabled === true;
    const restore = () => { LIGHTS_ROLLOUT_SHARE.enabled = was; };
    try {
        const out = fn();
        if (out && typeof out.then === 'function') return out.finally(restore);
        restore();
        return out;
    } catch (e) {
        restore();
        throw e;
    }
}
