/**
 * walkBladeArm — ⛓⛓⛓ SEEDLING HAMMER-PHASE L65→L68 HIT: A WALK THROUGH STRIKE BODIES SELECTS THE HELD BLADE
 * (`WALK_BLADE_ARM`, ON by default).
 *
 * ⚖ The user approved the slice on 2026-11-27 (*"L65→L68 hit slice (Recommended)"*): past whole-game entry 37 the
 * L65 → L68 `(184,64)` plan took one model hit (`chaser:bob@208,80`, t1282, both passes) and shipped it.
 *
 * MEASURED (`Archipelago-CC-history:CC/docs/cloud-reports/seedling-hammer-l65-l68-hit.md` §3): the run arrives holding the sword with the
 * WAND selected. `strikePolicyFor` builds the walk's strike policy off the INVENTORY (a blade held), so the walk's
 * last corridor presses `primary` at the bob — and the corridor probe (`previewWalk`, the chaser forecast) prices each
 * press as a sword strike that knocks the bob back (at t1238: (191.9,91.9) → (195.2,89.2)). The drive's press is
 * `useItem(Main.primary)`: a WandShot, which does not knock the bob. From that tick the forecast and the run part; the
 * live bob reaches (191.1,81.9) beside the exit and the certified corridor walks into it. ⚖ Ruling 30(c) (the probe
 * certifies what the walk does) is broken by the selection, not by the chase.
 *
 * ON: before a walk in a room with strike bodies (the run's `strikeBodies` family, the policy's own fast path;
 * solverBot reads it), a run that HOLDS a blade but has a non-blade selected (`strikeSlot.pressIsBlade`:
 * `ghostsword`, or `sword` while the Ghost Sword is not held) selects the blade's slot. An equip is a `Main.primary` write at the reached tick (no tick
 * spent; the tape carries it as a field), so the policy's presses are the swings the probe priced. A later verb that
 * needs another slot selects it itself, as every verb does (the wand verb, BURN, the spear arm). `SPEAR_ARM`'s
 * `spearArmEquip` is the bladeless twin of this rule.
 *
 * It composes with `STRIKE_SLOT` (ON: a non-blade selection builds no policy at all): with the blade selected that
 * gate passes, so the walk keeps its strikes rather than walking strike-free.
 *
 * ⛓ THE THREAD: read inside `solveSegment` (solverBot's `walkTo`), i.e. the page's SOLVE WORKER and node; no
 * main-thread mapper reads it, so the worker's env channel (`?seedlingSolverEnv=SEEDLING_WALK_BLADE_ARM=1`) is the
 * whole page wiring. `withWalkBladeArm(enabled, fn)` for a row or a witness. OFF nothing here is read.
 *
 * ⚖ No single-game constant: the rule reads the run's inventory, its slots and its selected weapon only.
 */
import { INVENTORY_ITEM_IDS } from './solverView.js';
import { pressIsBlade } from './strikeSlot.js';

/** ⚖ ON by default since the PHASE_PARTIAL_PREFIX + WALK_BLADE_ARM flip (user, 2026-12-11: *"Combine with PPP flip (Recommended)"*, after the l65-wba2 slice measured it clean on the WBA split flip); `SEEDLING_WALK_BLADE_ARM=0` opts a node process out (the page's worker has no `process`, so it is ON there). */
export const WALK_BLADE_ARM = {
    enabled: globalThis.process?.env?.SEEDLING_WALK_BLADE_ARM !== '0',
};
export const WALK_BLADE_ARM_DEFAULT = true;

/**
 * The instrument (ON only): `equips` the walks that selected the blade, `rows` the last 64 of them
 * (`{t, level, from, slot}`: the run tick, the level, the weapon that was selected, the blade's slot). Nothing reads
 * it but rows and probes. `resetWalkBladeArmCounts()` zeroes it.
 */
export const WALK_BLADE_ARM_COUNTS = { equips: 0, rows: [] };

export function resetWalkBladeArmCounts() {
    WALK_BLADE_ARM_COUNTS.equips = 0;
    WALK_BLADE_ARM_COUNTS.rows.length = 0;
}

/** Run `fn` with `WALK_BLADE_ARM` set to `enabled`, restoring the previous value (`withStrikeSlot`'s shape). */
export function withWalkBladeArm(enabled, fn) {
    const was = WALK_BLADE_ARM.enabled;
    WALK_BLADE_ARM.enabled = enabled === true;
    const restore = () => { WALK_BLADE_ARM.enabled = was; };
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
 * The blade's slot index the walk should select, or -1 (pure): a blade held (`hasGhostSword` → the Ghost Sword, it
 * replaces the sword; else `hasSword`), the selected weapon not already a blade press (`pressIsBlade`), and a slot
 * holding that blade (`Inventory.getItem` is what `useItem` reads; a blade not yet slotted is not selectable). The
 * switch is not read here: the caller asks only with it ON.
 */
export function walkBladeArmSlot(inventory, inventorySlots, primaryWeapon) {
    if (!inventory || !(inventory.hasSword || inventory.hasGhostSword)) return -1;
    if (pressIsBlade(primaryWeapon ?? null, inventory)) return -1;
    const want = inventory.hasGhostSword ? INVENTORY_ITEM_IDS.ghostsword : INVENTORY_ITEM_IDS.sword;
    return (inventorySlots ?? []).indexOf(want);
}

/**
 * ⛓⛓ hammer-phase WBA VERB HOLD (`WALK_BLADE_ARM_VERB_HOLD`, ON by default; `seedling-hammer-wba-verbhold`, ⚖ the
 * maintainer 2026-12-13) — A WALK DOES NOT TAKE A PENDING VERB'S ITEM AWAY.
 *
 * MEASURED (the L40 pocket boot, `fidelityL40Bk2`'s AFTER row, `CONTACT_FIDELITY.weighHypothesisChain`): the corpse
 * weigh (`execCorpseWeigh`) selects the Fire for its bumps and walks to each bump's stance WITH it selected, because
 * its next press still needs it. At t247 the walk arm selected the sword for the walk to bump 2's stance (the arm's
 * only row, `{t:247, level:40, from:'fire', slot:0}`). Two sword swings later (t247, t249; with the arm OFF, one Fire
 * press at t247) the walk arrives 3 ticks earlier, and the verb re-selects the Fire at t263 and presses 5 ticks before
 * the arm-OFF run (t263 against t268). From there the plan runs 4 ticks early. It skips the bait of `bob@192,480` (arm
 * OFF: t3407) and walks straight to the puncher kill (t3399). The bob hits it twice (t3650, t3680), and the run falls
 * into L43 at t3702 and refuses. With the arm OFF the same boot SOLVES Boss Key 2 in 4692 t, hitless.
 *
 * ON: a verb that selected an item and walks on before its next use passes `walkTo` its slot (`opts.verbHold`).
 * `walkTo` holds that slot for the walk and every walk nested inside it (`verbHolds`, popped when the walk returns or
 * throws). A walk that would arm the blade while the selected slot is held keeps the selection and counts a
 * `held` row. So "still needed" comes from the plan: the verb passes the hold only on a walk to a stance its own
 * pending use stands on. Once the verb returns, its hold has ended, so the L65 → L68 case (a wand left selected by a
 * verb that is finished) still arms.
 *
 * ⛓ THE THREAD: read inside `solveSegment` (solverBot's `walkTo`), the same thread as `WALK_BLADE_ARM`: the page's
 * SOLVE WORKER and node. No main-thread mapper reads it. `withWalkBladeArmVerbHold(enabled, fn)` for a row or a witness.
 * OFF: nothing is pushed or read, byte-identical.
 *
 * ⚖ No single-game constant: the rule reads the hold the verb passed and the run's selected slot. No item list.
 */
/**
 * ⚖ the maintainer 2026-12-13: ON by default on the WBA flip branch (slice `seedling-hammer-wba-verbhold`, which
 * scoped the fix: measure first, land it OFF, then flip it with the walk arm it repairs);
 * `SEEDLING_WALK_BLADE_ARM_VERB_HOLD=0` opts a node process out (the page's worker has no `process`, so it is ON there).
 */
export const WALK_BLADE_ARM_VERB_HOLD = {
    enabled: globalThis.process?.env?.SEEDLING_WALK_BLADE_ARM_VERB_HOLD !== '0',
};
export const WALK_BLADE_ARM_VERB_HOLD_DEFAULT = true;

/** The instrument (ON only): `held` the walks that kept a held selection, `rows` the last 64 (`{t, level, held, slot}`). */
export const WALK_BLADE_ARM_VERB_HOLD_COUNTS = { held: 0, rows: [] };

export function resetWalkBladeArmVerbHoldCounts() {
    WALK_BLADE_ARM_VERB_HOLD_COUNTS.held = 0;
    WALK_BLADE_ARM_VERB_HOLD_COUNTS.rows.length = 0;
}

/** Run `fn` with `WALK_BLADE_ARM_VERB_HOLD` set to `enabled`, restoring the previous value (`withWalkBladeArm`'s shape). */
export function withWalkBladeArmVerbHold(enabled, fn) {
    const was = WALK_BLADE_ARM_VERB_HOLD.enabled;
    WALK_BLADE_ARM_VERB_HOLD.enabled = enabled === true;
    const restore = () => { WALK_BLADE_ARM_VERB_HOLD.enabled = was; };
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
 * The slot a walk's `opts` asks to hold, or -1 (pure): `opts.verbHold`, a slot index the calling verb selected and still
 * needs after the walk. The switch is not read here.
 */
export function verbHoldSlot(opts) {
    const s = opts?.verbHold;
    return Number.isInteger(s) && s >= 0 ? s : -1;
}

/** Whether the selected slot `primary` is one a pending verb holds (pure): `holds` is the walk stack's held slots. */
export function walkBladeArmHeld(holds, primary) {
    return Number.isInteger(primary) && (holds ?? []).includes(primary);
}
