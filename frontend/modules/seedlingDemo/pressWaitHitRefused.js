/**
 * pressWaitHitRefused — ⛓⛓⛓ SEEDLING HAMMER-PHASE L63 WAND-FIRED HIT: A SPEAR PRESS WHOSE OWN WAITS TAKE A MODEL HIT
 * REFUSES BY NAME (`PRESS_WAIT_HIT_REFUSED`, OFF).
 *
 * ⚖ The user approved the slice on 2026-12-06 (*"L63 wand-fired hit"*): with `SPEAR_PRESS_GATE_WAIT` and fidelity's
 * W74 key (`CONTACT_FIDELITY.wandShotChaserHit`) on, the `spearPressGateWait.test.js` L63 witness solves in 497 ticks
 * and ships one model hit (`chaser:jellyfish@160,64`, t168), under `HIT_AWARE_ANSWER` (no hitless alternative).
 *
 * MEASURED (`Archipelago-CC-history:CC/docs/cloud-reports/seedling-hammer-l63-wandhit.md` §3): the hit lands inside
 * `execSpearPress`'s GLIDE WAIT. The verb thrusts (t150) and then idles until the block settles; the jellyfish drifts
 * onto the standing player and contacts it. No danger reader is asked on those ticks: the walk's corridor probe ends
 * at the thrust stance, and the gate wait, the freeze wait and the glide wait are plain idle ticks (the gate wait's
 * docblock says so: "nothing here certifies a tick hitless"). The WandShot window the brief named is incidental: with
 * the walk's wand press removed the contact comes EARLIER (t162, not t168), because the shot's knockback had pushed
 * the jellyfish back. `PRESS_GLIDE_FOLLOW` (OFF) leans out of reach on a push chain, but it too certifies nothing, and
 * a press that is not a chain (the route's last press, or a press followed by a lean shove) still idles blind.
 *
 * ON: `execSpearPress` reads the run's `playerHits` ledger when it starts and again when the block has settled (or
 * been removed), and refuses by name when the verb's own ticks were billed a hit. The verb's ticks are its settle,
 * face tap, freeze wait, gate wait, thrust and glide wait. A refusal is what every other unpriced verb tick gets
 * under the no-hit rule; the search answers it as it answers any verb's refusal. No tick is added or moved, so a plan
 * that took no hit there is byte-identical ON and OFF.
 *
 * ⛓ THE THREAD: read inside `execSpearPress` (solverBot, the `press` route step), i.e. the page's SOLVE WORKER and
 * node; no main-thread mapper reads it, so the worker's env channel (`?seedlingSolverEnv=SEEDLING_PRESS_WAIT_HIT_REFUSED=1`)
 * is the whole page wiring. `withPressWaitHitRefused(enabled, fn)` for a row or a witness. OFF nothing here is read.
 *
 * ⚖ No single-game constant: the rule reads the hit rows the caller hands it.
 */

export const PRESS_WAIT_HIT_REFUSED = {
    enabled: globalThis.process?.env?.SEEDLING_PRESS_WAIT_HIT_REFUSED === '1',
};
export const PRESS_WAIT_HIT_REFUSED_DEFAULT = false;

/**
 * The instrument (ON only): `asked` the presses checked, `refused` the last 64 refusals (`{from, pressTick, hits,
 * first}`: the verb's first tick, the thrust tick, the hits billed, the first one's `source:id@t`). Nothing reads it
 * but rows and probes.
 */
export const PRESS_WAIT_HIT_REFUSED_COUNTS = { asked: 0, refused: [] };

export function resetPressWaitHitRefusedCounts() {
    PRESS_WAIT_HIT_REFUSED_COUNTS.asked = 0;
    PRESS_WAIT_HIT_REFUSED_COUNTS.refused.length = 0;
}

/** Run `fn` with `PRESS_WAIT_HIT_REFUSED` set to `enabled`, restoring the previous value (`withSpearPressGateWait`'s shape). */
export function withPressWaitHitRefused(enabled, fn) {
    const was = PRESS_WAIT_HIT_REFUSED.enabled;
    PRESS_WAIT_HIT_REFUSED.enabled = enabled === true;
    const restore = () => { PRESS_WAIT_HIT_REFUSED.enabled = was; };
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

/**
 * The refusal for a press whose own ticks were billed `hits` (pure over its arguments; the caller's `playerHits` rows
 * past the verb's first tick), or null when there were none. `from` is the verb's first tick and `pressTick` the
 * thrust's, both on the caller's tick numbering.
 */
export function pressWaitHitRefusal(hits, { from, pressTick }) {
    PRESS_WAIT_HIT_REFUSED_COUNTS.asked += 1;
    if (!Array.isArray(hits) || hits.length === 0) return null;
    const h = hits[0];
    const first = `${h.source ?? '?'}:${h.id ?? '?'}@t${h.t ?? '?'}`;
    PRESS_WAIT_HIT_REFUSED_COUNTS.refused.push({ from, pressTick, hits: hits.length, first });
    if (PRESS_WAIT_HIT_REFUSED_COUNTS.refused.length > 64) PRESS_WAIT_HIT_REFUSED_COUNTS.refused.shift();
    const when = Number.isInteger(h.t) && Number.isInteger(pressTick)
        ? (h.t > pressTick ? ` ${h.t - pressTick} tick(s) after the thrust` : ' before the thrust') : '';
    return `the press's own waits were billed ${hits.length} model hit(s) (first ${first}${when}); the verb's idle `
        + 'ticks are certified by no danger reader, and a plan that tanks a hit does not ship';
}
