/**
 * seedlingDemo/hammerDyingWaitGame.test — SEEDLING HAMMER-PHASE DYING-WAIT, on the game: the Bot's own plan for Level 40's
 * chest and then the Totem Part, the wait ON, recorded twice, a fresh page each (`probe-seedling-l40latch.mjs
 * --only=l40-dying-wait --record`). That the plan is the solver's is the train tier's row (`hammerDyingWait.train.test.js`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { deathTicks } from './chasers.js';
import { removalTicksAfterHit } from './enemyDamage.js';
import { compareCorpseBumpWitness } from './fidelityCorpseBump.js';
import { L40LATCH_WITNESS_DIR, l40LatchModelSamples, unpackL40LatchSample } from './fidelityL40Latch.js';
import { DYING_WAIT_TAIL, DYING_WAIT_WITNESS, dyingWaitChecks, dyingWaitGamePosts } from './hammerDyingWaitWitness.js';
import { heldKeysAt, parseTape } from './tapeFormat.js';

const w = JSON.parse(readFileSync(join(L40LATCH_WITNESS_DIR, `${DYING_WAIT_WITNESS}.json`), 'utf8'));
const game = w.samples.map((row, i) => ({ ...unpackL40LatchSample(row), extra: w.extra[i] }));

describe('DYING-WAIT on the game (`l40-dying-wait`)', () => {
    it('the recording is whole, never hit, and the body and the pickup keep the model\'s ticks', async () => {
        expect(game.map((g) => g.t)).toEqual(Array.from({ length: w.tape.tick_count }, (_, t) => t));
        const checks = await dyingWaitChecks(game, w.tape);
        expect(checks.map((c) => [c.name, c.ok, c.detail])).toEqual(checks.map((c) => [c.name, true, c.detail]));
    }, 180_000);

    it('the Bot holds no key through the fade, and the pickup starts only after the body is gone', () => {
        const at = dyingWaitGamePosts(game);
        const tape = parseTape(JSON.stringify(w.tape));
        expect(at.gone - at.die).toBe(removalTicksAfterHit('Puncher', deathTicks('puncher')));
        for (let t = at.fade; t < at.gone; t += 1) expect([t, [...heldKeysAt(tape, t)]]).toEqual([t, []]);
        expect(at.pickup).toBeGreaterThan(at.gone);
        expect(at.pickup).toBeLessThan(w.tape.tick_count - DYING_WAIT_TAIL + 1);
    });

    it('the model is the game at 0 px on every tick, through the pickup\'s end', async () => {
        const model = await l40LatchModelSamples(w.tape, {});
        expect(model.error).toBeNull();
        expect(compareCorpseBumpWitness(game, model.samples)).toEqual([]);
        expect(game.filter((g) => g.hits !== model.samples[g.t].hits)).toEqual([]);
    }, 180_000);
});
