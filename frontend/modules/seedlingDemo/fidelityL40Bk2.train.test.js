// ⚖ Robert 2026-11-02 CI manual-only P1: TRAIN tier (was `fidelityL40Bk2.slow.test.js`). Runs on js-land/** train pushes and
// on dispatch (`-f train=true`), NOT on a slice push — a solver change that moves this pin reds at the train,
// unless the slice dispatches the train tier first (js-16's packet rule). `npm run test:unit:train`.
/**
 * seedling-fidelity-l40bk2 (wave 31), the SLOW row: the recorded witness `l40bk2-pocket-chain` is the solver's own plan
 * — the pocket solve (D1's switch ON) is re-run and its refused prefix must be the recording's tape, input for input
 * and equip for equip. ~3.5 min of solver (the chain's last ladder is the long part), hence the train tier (P1).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { L40BK2_WITNESS_DIR, l40Bk2PocketShippedTape, l40Bk2PocketTape } from './fidelityL40Bk2.js';
import { withL40Flip } from './l40FlipSet.js';
import { withWalkBladeArm } from './walkBladeArm.js';
import { withChooserCut } from './solverBot.js';

describe('L40BK2 D1 — the pocket chain witness is the solver\'s plan', () => {
    it('the pre-flip hammer defaults (withL40Flip(false)): the solve from the pocket boot (D1 ON) refuses where it did, and its spent ticks are the recorded tape', async () => {
        // ⛓ the L40 flip's chain gets past this refusal: the witness pins the pre-flip plan, not the shipped defaults.
        // ⛓ BEFORE pin; recorded with WALK_BLADE_ARM OFF. COVERAGE LOST at defaults: ON (L40 flip set OFF) the walk selects
        // the sword and the chain refuses on the same bob@352,416 shove-stance danger after 2629 t (not 2650), 2 more
        // equips, so the recorded prefix is not the plan any default ships. An AFTER row is fidelity's follow-up.
        const w = JSON.parse(readFileSync(join(L40BK2_WITNESS_DIR, 'l40bk2-pocket-chain.json'), 'utf8'));
        const tape = await withL40Flip(false, () => withWalkBladeArm(false, () => l40Bk2PocketTape()));
        expect(tape.tick_count).toBe(w.tape.tick_count);
        expect(tape.inputs).toEqual(w.tape.inputs);
        expect(tape.equips).toEqual(w.tape.equips);
        expect(tape.refused).toBe(w.tape.refused);
    }, 900_000);

    // ⛓⛓ seedling-fidelity-afterrows (wave 41): the row above is a BEFORE pin (`withL40Flip(false)`). At the SHIPPED
    // defaults (the L40 flip set ON) the pocket solve SOLVES Boss Key 2 — 4692 t, played on p4g as
    // `l40bk2-pocket-shipped` (0 px, never hit; the default tier replays the recording).
    it('AFTER (the shipped defaults): the solve from the pocket boot SOLVES Boss Key 2, and its plan is the recorded tape `l40bk2-pocket-shipped`', async () => {
        const w = JSON.parse(readFileSync(join(L40BK2_WITNESS_DIR, 'l40bk2-pocket-shipped.json'), 'utf8'));
        const tape = await l40Bk2PocketShippedTape();
        expect(tape.tick_count).toBe(4692);
        expect(tape.tick_count).toBe(w.tape.tick_count);
        expect(tape.inputs).toEqual(w.tape.inputs);
        expect(tape.equips).toEqual(w.tape.equips);
    }, 900_000);

    // ⛓ BEFORE pin; recorded with WALK_BLADE_ARM OFF. COVERAGE LOST at defaults: ON (minus `CHOOSER_CUT`) the refused
    // prefix is 2629 t (not 2650), the same bob@352,416 refusal, 2 more equips — no longer `l40bk2-pocket-chain`. An AFTER
    // row is fidelity's follow-up.
    // ⛓ seedling-hammer-wba-verbhold: retitled, since this row runs WALK_BLADE_ARM OFF as well (was "… MINUS
    // `CHOOSER_CUT` alone keep the BEFORE … (measured: each of the twelve flip switches OFF alone; only it)"). The
    // "only it" claim is dropped, not re-measured. Measured with WALK_BLADE_ARM_VERB_HOLD ON (default since its flip):
    // the TRUE shipped defaults minus `CHOOSER_CUT` alone give this tape again (2650 t, inputs, equips and refusal
    // equal; the hold keeps the Fire at t247, no arm row), so the WBA wrap could be dropped. That is fidelity's call.
    it('AFTER control: the shipped defaults MINUS `CHOOSER_CUT` and the walk blade arm keep the BEFORE — the refused prefix is `l40bk2-pocket-chain`, input for input', () => withWalkBladeArm(false, () => withChooserCut(false, async () => {
        const w = JSON.parse(readFileSync(join(L40BK2_WITNESS_DIR, 'l40bk2-pocket-chain.json'), 'utf8'));
        const tape = await l40Bk2PocketTape();
        expect(tape.tick_count).toBe(w.tape.tick_count);
        expect(tape.inputs).toEqual(w.tape.inputs);
        expect(tape.equips).toEqual(w.tape.equips);
        expect(tape.refused).toBe(w.tape.refused);
    })), 900_000);
});
