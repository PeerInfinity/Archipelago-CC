/**
 * ⛓⛓ SEEDLING HAMMER-PHASE L40-CHEST — THE TWO SWITCHES OF THE LEVEL 40 CHEST, NAMED ONCE.
 *
 * `solverBot.CHASER_ORBIT_FIRST` (a body with a sword is circled before it is waited for) and
 * `CONTACT_FIDELITY.orbitFreeAim` (the circle keeps to points the player can stand on) belong together.
 * `withL40Chest(enabled, fn)` sets both for the duration of `fn` (sync or async) and restores each: the one way a row
 * that pins another switch, or plays a recording, against the plan the Bot made before names the plan it was recorded with.
 *
 * ⛔ Not a switch of its own: nothing in the solver reads this module (`l40FlipSet.js`'s shape).
 */
import { withContactFidelity } from './contactFidelity.js';
import { withChaserOrbitFirst } from './solverBot.js';

export function withL40Chest(enabled, fn) {
    return withContactFidelity({ orbitFreeAim: enabled === true }, () => withChaserOrbitFirst(enabled === true, fn));
}
