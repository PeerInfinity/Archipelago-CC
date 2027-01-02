/**
 * rockSpearBreak — SEEDLING FIDELITY SPEARROCK: A RUN THAT HOLDS THE GHOST SPEAR AND NO SWORD BREAKS A ROCK WITH IT
 * (`ROCK_SPEAR_BREAK`, ON by default; `SEEDLING_ROCK_SPEAR_BREAK=0` turns it off).
 *
 * ⚖ the maintainer 2027-01-01 ("I want to start working on the fixes for the remaining failures"): a shuffled game
 * stopped in L3 at `breakablerock@96,112` with the Conch and the Ghost Spear in hand.
 *
 * THE GAME: `Player.spear()` runs `genericHit(v[i], "Spear", …)` on everything its 32 x 5 rect collects
 * (`Player.as:954-991`), and the rock arm is `hit(hasGhostSword ? 1 : 0)` whatever the weapon type is
 * (`Player.as:1091-1094`), so a thrust breaks an ordinary rock (rockType 0) as a swing does. `levelRun`'s thrust already
 * ran that arm (`hitBreakableRock`), and the rules already count the Spear (`seedlingRockBreakers.js`); only the solver
 * refused it.
 *
 * WHO: a run with the Spear and NEITHER the Sword NOR the Ghost Sword. With the Sword the swing is the work order as
 * before (`rockBreakEquip.js`). A Ghost Sword held without the Sword keeps its named refusal (`ghostSwingRefusal`:
 * `Player.update` calls `slash()` only `if (hasSword)`), FIREBREAK's exclusion and for its reason. A run that also holds
 * Fire asks the flame first, as before, and the thrust only where the flame was refused.
 */
import { INVENTORY_ITEM_IDS } from './solverView.js';

export const ROCK_SPEAR_BREAK = {
    enabled: globalThis.process?.env?.SEEDLING_ROCK_SPEAR_BREAK !== '0',
};
export const ROCK_SPEAR_BREAK_DEFAULT = true;

/** Run `fn` with `ROCK_SPEAR_BREAK` set to `enabled`, restoring the previous value. */
export function withRockSpearBreak(enabled, fn) {
    const was = ROCK_SPEAR_BREAK.enabled;
    ROCK_SPEAR_BREAK.enabled = enabled === true;
    const restore = () => { ROCK_SPEAR_BREAK.enabled = was; };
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
 * The slot a run would thrust at a rock from (pure): its index, or -1 when the run is not one this serves or the Spear's
 * slot has not arrived. Asked whatever is selected; the executor selects it only when another item is.
 */
export function rockSpearSlot(inventory, inventorySlots) {
    if (!ROCK_SPEAR_BREAK.enabled) return -1;
    if (!inventory?.hasSpear || inventory.hasSword || inventory.hasGhostSword) return -1;
    return (inventorySlots ?? []).indexOf(INVENTORY_ITEM_IDS.spear);
}
