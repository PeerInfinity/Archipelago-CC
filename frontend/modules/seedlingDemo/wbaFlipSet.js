/**
 * ⛓⛓⛓ SEEDLING HAMMER-PHASE — THE WBA SPLIT FLIP SET, NAMED ONCE.
 *
 * The five switches the WBA split flip turns ON by default (⚖ user, 2026-12-07 *"Split: flip 3 + LIGHTS
 * (Recommended)"*, and 2026-12-08 *"Add to WBA split flip (Recommended)"* for `PRESS_KILL_BOMBS`); `WALK_BLADE_ARM`
 * stayed OFF in that flip and was flipped later, with `PHASE_PARTIAL_PREFIX` (2026-12-11), so it is not in this set. Each still opts out by its own `SEEDLING_<NAME>=0`. `withWbaFlip(enabled, fn)` sets every one of them to
 * `enabled` for the duration of `fn` and restores each — the one way a row that witnesses the pre-flip defaults (a
 * BEFORE pin) names the set it was recorded without (`l40FlipSet.js`'s shape).
 *
 * ⛔ Not a switch of its own: nothing in the solver reads this module.
 */
import { AXE_TIMING_SWORD_SWAP } from './solverBot.js';
import { PRESS_GLIDE_FOLLOW } from './pressGlideFollow.js';
import { SPEAR_PRESS_GATE_WAIT } from './spearPressGateWait.js';
import { LIGHTS_ROLLOUT_SHARE } from './lightsRolloutShare.js';
import { PRESS_KILL_BOMBS } from './pressKillCost.js';

/** The flip's switches, by their env names (each `SEEDLING_<key>`). */
export const WBA_FLIP_SWITCHES = Object.freeze({
    AXE_TIMING_SWORD_SWAP, PRESS_GLIDE_FOLLOW, SPEAR_PRESS_GATE_WAIT, LIGHTS_ROLLOUT_SHARE, PRESS_KILL_BOMBS,
});

/** Run `fn` with every switch of the flip set at `enabled`, restoring each one's previous value (sync or async). */
export function withWbaFlip(enabled, fn) {
    const was = Object.entries(WBA_FLIP_SWITCHES).map(([k, sw]) => [k, sw.enabled]);
    for (const sw of Object.values(WBA_FLIP_SWITCHES)) sw.enabled = enabled === true;
    const restore = () => { for (const [k, v] of was) WBA_FLIP_SWITCHES[k].enabled = v; };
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
