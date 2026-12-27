/**
 * rockBreakEquip — SEEDLING HAMMER-PHASE ROCK-EQUIP: A RUN THAT HOLDS THE SWORD TAKES IT TO A ROCK
 * (`ROCK_BREAK_EQUIP`, ON by default; `SEEDLING_ROCK_BREAK_EQUIP=0` turns it off).
 *
 * ⚖ the maintainer 2026-12-26 ("Repair it"): the bot takes the Sword for the rock (or the Ghost Sword, once that has
 * replaced it) and then goes back to what was held. It goes live only if the solver's times don't get longer.
 *
 * THE GAP: every reader of the weapon at a rock asks the SELECTED slot. With the Wand or the Spear selected and the
 * Sword owned, `resolveBreakStrategy` refuses the rock and the bait's shield swing presses the wrong item (two more
 * readers keep the rock a wall, and still do: NOT ASKED, below).
 *
 * ON: `rockBladeFor` names the blade such a run would take. The press itself (`solverBot.execBreak`) selects that
 * blade's slot once the walk to the stance is over and the rock is in reach, and selects the old slot again after the
 * break's wait. An equip is a `Main.primary` write at the reached tick (no tick spent; the tape carries it).
 * The slot is read off the run's own `inventorySlots` at the press, not at the resolution: a slot can arrive a frame
 * after its item, and the walk between the two may already have selected the blade (`walkBladeArm.js`).
 *
 * NOT ASKED: `rockHypothesis` (a rock in front of a place the run has to stand on first) and the block-route search
 * (`deriveBlockRoute`) keep the rock a wall with another item in hand, as OFF. Both asked at first; measured on L40's
 * recorded requests with the Wand or the Spear in hand, refused either way: 16 work units OFF, 206 with both asking, 82
 * with the route alone, and with only the route's `clear-path` goal 16 units but about 0.3 s more on a 1 s request.
 *
 * Read inside `solveSegment` (the page's solve worker and node). OFF nothing here is asked: byte-identical.
 */
import { INVENTORY_ITEM_IDS } from './solverView.js';

export const ROCK_BREAK_EQUIP = {
    enabled: globalThis.process?.env?.SEEDLING_ROCK_BREAK_EQUIP !== '0',
};
export const ROCK_BREAK_EQUIP_DEFAULT = true;

/**
 * The instrument (ON only): `reads` every question put to the rule; per reader `asked`, how often one was given a blade
 * the run has not selected (`resolve` `resolveBreakStrategy`, `break` / `bait` the two presses); `equipped` / `restored`
 * the presses' slot changes; `rows` the last 64 of the former (`{t, level, verb, from, slot}`). Forks count too.
 * Nothing reads it but rows and probes.
 */
const zero = () => ({ reads: 0, asked: { resolve: 0, break: 0, bait: 0 }, equipped: { break: 0, bait: 0 },
    restored: { break: 0, bait: 0 }, rows: [] });
export const ROCK_BREAK_EQUIP_COUNTS = zero();

export function resetRockBreakEquipCounts() {
    Object.assign(ROCK_BREAK_EQUIP_COUNTS, zero());
}

/** Run `fn` with `ROCK_BREAK_EQUIP` set to `enabled`, restoring the previous value (`withWalkBladeArm`'s shape). */
export function withRockBreakEquip(enabled, fn) {
    const was = ROCK_BREAK_EQUIP.enabled;
    ROCK_BREAK_EQUIP.enabled = enabled === true;
    const restore = () => { ROCK_BREAK_EQUIP.enabled = was; };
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
 * The blade a run would take to a rock, or null (pure): null with a blade already selected, without the Sword (the
 * game's `slash()` is `if (hasSword)`), or with the Ghost Sword held while its press is not modelled (`ghostPress`).
 * ⚖ The Ghost Sword replaces the Sword: a run that holds it is never sent back to the plain one.
 */
export function rockBladeFor(inventory, primaryWeapon, ghostPress) {
    if (primaryWeapon === 'sword' || primaryWeapon === 'ghostsword' || !inventory?.hasSword) return null;
    if (inventory.hasGhostSword) return ghostPress ? 'ghostsword' : null;
    return 'sword';
}

/** The slot that holds `blade`, or -1 while it has not arrived. */
export function rockBladeSlot(inventorySlots, blade) {
    return (inventorySlots ?? []).indexOf(INVENTORY_ITEM_IDS[blade]);
}
