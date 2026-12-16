/**
 * ⛓ SEEDLING HAMMER-PHASE L65→L68 HIT (`seedling-hammer-l65-l68-hit`; ⚖ the user, 2026-11-27: *"L65→L68 hit slice
 * (Recommended)"*) — the default-tier rows of `WALK_BLADE_ARM`.
 *
 *   - the switch ships OFF, its env name is in the solver's table, `withWalkBladeArm` restores (also on a throw);
 *   - `walkBladeArmSlot` (pure): the blade's slot in the run's own slot array, or -1 — 37:8's arrival (slots
 *     `[0,1,3,2]`, the wand selected) selects slot 0; a blade press already selected, no blade, a blade not yet
 *     slotted, and the Ghost Sword (it replaces the sword) are the other cases.
 *
 * The leg itself (whole-game entry 37's chain, L65 → L68 `(184,64)`, the bob hit OFF and the hitless plan ON) is the
 * train tier: `walkBladeArm.train.test.js`.
 */
import { describe, expect, it } from 'vitest';

import {
    WALK_BLADE_ARM, WALK_BLADE_ARM_COUNTS, WALK_BLADE_ARM_DEFAULT, WALK_BLADE_ARM_VERB_HOLD,
    WALK_BLADE_ARM_VERB_HOLD_COUNTS, WALK_BLADE_ARM_VERB_HOLD_DEFAULT, resetWalkBladeArmCounts,
    resetWalkBladeArmVerbHoldCounts, verbHoldSlot, walkBladeArmHeld, walkBladeArmSlot, withWalkBladeArm,
    withWalkBladeArmVerbHold,
} from './walkBladeArm.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { INVENTORY_ITEM_IDS } from './tapeFormat.js';

const { sword, fire, wand, spear, ghostsword } = INVENTORY_ITEM_IDS;
const inv = (o) => ({ hasSword: false, hasGhostSword: false, hasFire: false, hasWand: false, hasSpear: false, ...o });

describe('WALK_BLADE_ARM — the switch', () => {
    it('ships ON (the PPP + WALK_BLADE_ARM flip), and its env name is in the solver\'s table (sorted, unique)', () => {
        expect(WALK_BLADE_ARM_DEFAULT).toBe(true);
        expect(WALK_BLADE_ARM.enabled).toBe(process.env.SEEDLING_WALK_BLADE_ARM !== '0');
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_WALK_BLADE_ARM');
        expect([...SOLVER_ENV_NAMES].sort()).toEqual([...SOLVER_ENV_NAMES]);
        expect(new Set(SOLVER_ENV_NAMES).size).toBe(SOLVER_ENV_NAMES.length);
    });

    it('withWalkBladeArm sets it for the call and restores it, also on a throw', () => {
        const before = WALK_BLADE_ARM.enabled;
        expect(withWalkBladeArm(true, () => WALK_BLADE_ARM.enabled)).toBe(true);
        expect(withWalkBladeArm(false, () => WALK_BLADE_ARM.enabled)).toBe(false);
        expect(WALK_BLADE_ARM.enabled).toBe(before);
        expect(() => withWalkBladeArm(true, () => { throw new Error('x'); })).toThrow('x');
        expect(WALK_BLADE_ARM.enabled).toBe(before);
    });

    it('the instrument resets', () => {
        WALK_BLADE_ARM_COUNTS.equips = 3;
        WALK_BLADE_ARM_COUNTS.rows.push({ t: 1 });
        resetWalkBladeArmCounts();
        expect(WALK_BLADE_ARM_COUNTS).toEqual({ equips: 0, rows: [] });
    });
});

describe('walkBladeArmSlot — the blade the walk selects', () => {
    it('37:8\'s arrival: sword held, slots [sword, fire, spear, wand], the wand selected → slot 0', () => {
        const held = inv({ hasSword: true, hasFire: true, hasWand: true, hasSpear: true });
        expect(walkBladeArmSlot(held, [sword, fire, spear, wand], 'wand')).toBe(0);
        // the same selection of any other non-blade item
        expect(walkBladeArmSlot(held, [sword, fire, spear, wand], 'fire')).toBe(0);
        expect(walkBladeArmSlot(held, [sword, fire, spear, wand], 'spear')).toBe(0);
        expect(walkBladeArmSlot(held, [sword, fire, spear, wand], null)).toBe(0);
    });

    it('reads the run\'s own slot order (the sword in another slot)', () => {
        expect(walkBladeArmSlot(inv({ hasSword: true, hasWand: true }), [wand, sword], 'wand')).toBe(1);
    });

    it('-1 when the press is already a blade, no blade is held, or the blade has no slot yet', () => {
        expect(walkBladeArmSlot(inv({ hasSword: true, hasWand: true }), [sword, wand], 'sword')).toBe(-1);
        expect(walkBladeArmSlot(inv({ hasWand: true, hasSpear: true }), [wand, spear], 'wand')).toBe(-1);
        expect(walkBladeArmSlot(inv({ hasSword: true, hasWand: true }), [wand], 'wand')).toBe(-1);
        expect(walkBladeArmSlot(null, [sword], 'wand')).toBe(-1);
        expect(walkBladeArmSlot(inv({ hasSword: true }), null, 'wand')).toBe(-1);
    });

    it('the Ghost Sword replaces the sword: its slot, and a plain-sword selection is not a blade press', () => {
        const held = inv({ hasSword: true, hasGhostSword: true, hasWand: true });
        expect(walkBladeArmSlot(held, [sword, wand, ghostsword], 'wand')).toBe(2);
        expect(walkBladeArmSlot(held, [sword, wand, ghostsword], 'sword')).toBe(2);
        expect(walkBladeArmSlot(held, [sword, wand, ghostsword], 'ghostsword')).toBe(-1);
        expect(walkBladeArmSlot(held, [sword, wand], 'wand')).toBe(-1);
    });
});

/**
 * ⛓ hammer-phase WBA VERB HOLD (`seedling-hammer-wba-verbhold`; ⚖ the maintainer 2026-12-13) — the default-tier rows of
 * `WALK_BLADE_ARM_VERB_HOLD`. The L40 pocket boot's witness (WBA ON, hold OFF refuses; hold ON solves hitless) is the
 * train tier: `hammerWbaVerbHold.train.test.js`.
 */
describe('WALK_BLADE_ARM_VERB_HOLD — the switch', () => {
    it('ships ON (the verb-hold flip, with the walk arm), and its env name is in the solver\'s table', () => {
        expect(WALK_BLADE_ARM_VERB_HOLD_DEFAULT).toBe(true);
        expect(WALK_BLADE_ARM_VERB_HOLD.enabled).toBe(process.env.SEEDLING_WALK_BLADE_ARM_VERB_HOLD !== '0');
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_WALK_BLADE_ARM_VERB_HOLD');
    });

    it('withWalkBladeArmVerbHold sets it for the call and restores it, also on a throw', () => {
        const before = WALK_BLADE_ARM_VERB_HOLD.enabled;
        expect(withWalkBladeArmVerbHold(true, () => WALK_BLADE_ARM_VERB_HOLD.enabled)).toBe(true);
        expect(withWalkBladeArmVerbHold(false, () => WALK_BLADE_ARM_VERB_HOLD.enabled)).toBe(false);
        expect(WALK_BLADE_ARM_VERB_HOLD.enabled).toBe(before);
        expect(() => withWalkBladeArmVerbHold(true, () => { throw new Error('x'); })).toThrow('x');
        expect(WALK_BLADE_ARM_VERB_HOLD.enabled).toBe(before);
    });

    it('the instrument resets', () => {
        WALK_BLADE_ARM_VERB_HOLD_COUNTS.held = 2;
        WALK_BLADE_ARM_VERB_HOLD_COUNTS.rows.push({ t: 1 });
        resetWalkBladeArmVerbHoldCounts();
        expect(WALK_BLADE_ARM_VERB_HOLD_COUNTS).toEqual({ held: 0, rows: [] });
    });
});

describe('verbHoldSlot / walkBladeArmHeld — the hold a pending verb passes its walk', () => {
    it('verbHoldSlot: the slot index in `opts.verbHold`, else -1 (no opts, no hold, a missing slot)', () => {
        expect(verbHoldSlot({ verbHold: 1 })).toBe(1);
        expect(verbHoldSlot({ verbHold: 0 })).toBe(0);
        expect(verbHoldSlot({ verbHold: -1 })).toBe(-1);
        expect(verbHoldSlot({})).toBe(-1);
        expect(verbHoldSlot(undefined)).toBe(-1);
        expect(verbHoldSlot({ verbHold: '1' })).toBe(-1);
    });

    it('walkBladeArmHeld: the selected slot is one the walk stack holds (any depth)', () => {
        // the corpse weigh's stance walk: the Fire (slot 1) selected and held → kept
        expect(walkBladeArmHeld([1], 1)).toBe(true);
        // a walk nested in it still holds the outer verb's slot
        expect(walkBladeArmHeld([1, 3], 1)).toBe(true);
        // a selection no pending verb holds (the L65 arrival: a wand left by a finished verb) → the arm may select
        expect(walkBladeArmHeld([1], 3)).toBe(false);
        expect(walkBladeArmHeld([], 1)).toBe(false);
        expect(walkBladeArmHeld([1], null)).toBe(false);
    });
});
