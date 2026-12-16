/**
 * seedling-fidelity-l40bk2 (wave 31) — the ON-PUSH SMOKE of L40's Boss Key 2 pins. The solver and seam rows (D1's chain,
 * survey step 67's refusal, leg 368's seams 5280/5290, the AFTER plan hashes and their control) run in the TRAIN tier,
 * `fidelityL40Bk2Solver.train.test.js` (⚖ the maintainer 2026-12-03, test audit Q6: they cost ~426 s of a default shard on
 * every slice push); the pocket plan pins were already there (`fidelityL40Bk2.train.test.js`). What stays here, about
 * a second: the two switches' shipped defaults, the two committed p4g recordings' own checks, and the one on-push
 * guard that the shipped defaults' pocket SOLVE stays HITLESS on the game: the model replays `l40bk2-pocket-shipped`
 * at 0 px, never hit.
 */
import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { CONTACT_FIDELITY_DEFAULTS } from './contactFidelity.js';
import { compareCorpseBumpWitness } from './fidelityCorpseBump.js';
import { L40BK2_D1_SWITCHES, L40BK2_WITNESS_DIR, l40Bk2PocketChecks, l40Bk2PocketShippedChecks, unpackL40Bk2Sample } from './fidelityL40Bk2.js';
import { l40LatchModelSamples } from './fidelityL40Latch.js';
import { PRESS_KILL_CHASERS as __PRESS_KILL_CHASERS_HOLD } from './pressKillCost.js';

// ⛓ `PRESS_KILL_CHASERS` held OFF for this whole file: it ships ON since the PKC + FH flip (⚖ the user, 2026-11-20). ON (the default since the PKC + FH flip), the chain
// ends at kill(spinner@880,848) by press 'no step out' at (743.68,762.93) (HAMMER_PHASE_RUNG); still refused.
// These rows predate the flip and pin other switches; held OFF they are byte-for-byte their pre-flip selves. The
// flip's own effect is measured by its sweeps and survey.
let __heldWas;
beforeAll(() => { __heldWas = __PRESS_KILL_CHASERS_HOLD.enabled; __PRESS_KILL_CHASERS_HOLD.enabled = false; });
afterAll(() => { __PRESS_KILL_CHASERS_HOLD.enabled = __heldWas; });

describe('L40BK2 — the switches', () => {
    // ⛓ planning-13's wave-31 flip: D1 ships ON (⚖ user 2026-10-25).
    // ⛓ and D2 after the L18 wall-time check (⚖ user "Chain ON; forecast after L18"; hammer-2 signed its re-pins).
    it('both ship ON', () => {
        expect(CONTACT_FIDELITY_DEFAULTS.weighHypothesisChain).toBe(true);
        expect(CONTACT_FIDELITY_DEFAULTS.dashSpinnerForecast).toBe(true);
    });
});

describe('L40BK2 D1 — the solver\'s own chain from inside the lock room, on the game (p4g, 0 px)', () => {
    const w = JSON.parse(readFileSync(join(L40BK2_WITNESS_DIR, 'l40bk2-pocket-chain.json'), 'utf8'));
    const game = w.samples.map(unpackL40Bk2Sample);

    it('the recording: p4g, every sampled tick, the game\'s chain checks', () => {
        expect(w.page).toBe('seedling_bot_ap_p4g');
        // the poll reads the game as it runs, so a few ticks fall between reads (2643 of 2650 recorded)
        expect(w.tape.tick_count).toBe(2650);
        expect(game.length).toBeGreaterThan(2600);
        expect(game.at(-1).t).toBe(2649);
        for (const c of l40Bk2PocketChecks(game)) expect(c.ok, `${c.name}: ${c.detail}`).toBe(true);
    });
});

describe('L40BK2 AFTER — the pocket boot\'s SOLVE at the shipped defaults, on the game (`l40bk2-pocket-shipped`)', () => {
    // ⛓⛓ seedling-fidelity-afterrows (wave 41): at the SHIPPED defaults (the L40 flip set ON) the pocket solve SOLVES
    // Boss Key 2 in 4692 t (the BEFORE, `l40bk2-pocket-chain`, refused at 2650 t). The plan, played on p4g
    // (`probe-seedling-l40bk2.mjs --only=l40bk2-pocket-shipped --record`); the train tier pins it as the solve.
    const w = JSON.parse(readFileSync(join(L40BK2_WITNESS_DIR, 'l40bk2-pocket-shipped.json'), 'utf8'));
    const game = w.samples.map(unpackL40Bk2Sample);

    it('the recording: p4g, never hit, the player ends on the key', () => {
        expect(w.page).toBe('seedling_bot_ap_p4g');
        expect(w.tape.tick_count).toBe(4692);
        expect(game.length).toBeGreaterThan(4600);
        for (const c of l40Bk2PocketShippedChecks(game)) expect(c.ok, `${c.name}: ${c.detail}`).toBe(true);
    });

    it('the model at the shipped defaults reproduces it at 0 px, never hit', async () => {
        const model = await l40LatchModelSamples(w.tape, L40BK2_D1_SWITCHES);
        expect(model.error).toBeNull();
        expect(compareCorpseBumpWitness(game, model.samples)).toEqual([]);
        expect(model.hits).toEqual([]);
    }, 180_000);
});
