/** The slow half of `mazeBotReset.test.js`: the Playback Bot's Reset at every part of the Seedling playthrough maze, with the ROM's player. */
import { afterEach, expect, it } from 'vitest';
import { closeRigs } from '../nesMaze/loopModeRig.testkit.js';
import { PARTS, resetEverywhere } from './mazeBotReset.testkit.js';

afterEach(closeRigs);

it('NES view: at every part, the player is where Reset Player puts them', async () => {
    const seen = await resetEverywhere('nes', PARTS);
    expect([seen.wrong, seen.errors]).toEqual([[], []]);
    expect([seen.own > 50, seen.byDoor > 50]).toEqual([true, true]);
}, 300000);
