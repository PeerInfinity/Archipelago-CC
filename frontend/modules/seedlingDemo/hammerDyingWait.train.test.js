/**
 * seedlingDemo/hammerDyingWait.train.test — SEEDLING HAMMER-PHASE DYING-WAIT, TRAIN tier: the whole solve of Level 40's
 * chest and then the Totem Part, the wait ON and every other switch at its default, is the plan the game played
 * (`l40-dying-wait`: whole, hitless, 0 px in `hammerDyingWaitGame.test.js`), input for input.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, it } from 'vitest';

import { L40LATCH_WITNESS_DIR } from './fidelityL40Latch.js';
import { DYING_WAIT_WITNESS, dyingWaitTape } from './hammerDyingWaitWitness.js';
import { DYING_BODY_WAIT_COUNTS } from './solverBot.js';

it('the chest and then the Totem Part: solved by waiting, and the plan is the game\'s recording', async () => {
    Object.assign(DYING_BODY_WAIT_COUNTS, { asked: 0, kept: [], refused: [] });
    const { tape: played } = JSON.parse(readFileSync(join(L40LATCH_WITNESS_DIR, `${DYING_WAIT_WITNESS}.json`), 'utf8'));
    const tape = await dyingWaitTape(); // throws where the solve refuses
    expect(DYING_BODY_WAIT_COUNTS.kept.length).toBeGreaterThan(0);
    expect([tape.tick_count, tape.inputs, tape.equips]).toEqual([played.tick_count, played.inputs, played.equips]);
}, 900_000);
