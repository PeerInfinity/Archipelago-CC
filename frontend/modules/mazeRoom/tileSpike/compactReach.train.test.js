/**
 * THE COMPACT REACH CACHE on L40 laid (latches) — compact ≡ full, the 12-region L40 since K-b′ (the moving lure's entry gates).
 * TRAIN tier: moved from `compactReach.test.js` (default tier, on push) by tile-k-bprime-main (⚖ rules-16, "T"), unchanged:
 * K-b′'s L40 axis ×6 made it 43–52 s of CI, the gap between that file and 1.5× main. This row is the push tiers' former check
 * that a cached reach equals the full one (cells in order, `has`, cuts, states; lazy plans byte-equal) on the 12-region L40.
 * The other subjects, the empty-inventory MUTANT (red on L40 laid) and the no-state-keys refusal stay in `compactReach.test.js`.
 *
 *   npm run test:unit:train -- frontend/modules/mazeRoom/tileSpike/compactReach.train.test.js
 */
import { describe, it, expect } from 'vitest';
import { deserializeMazeWorld } from '../mazeRoomEngine.js';
import { check } from './compactReach.fixture.js';
import { RULES } from './deriveLevelWorldLogic.fixture.js';

const L40 = deserializeMazeWorld(RULES.preset_sidecars['1'].level_40__r0c53.playable_payload);

describe('compact reach ≡ full reach (cells order, has, cuts, states; lazy plans byte-equal)', () => {
    it('L40 laid (latches)', () => { expect(check(L40, 3)).toBeGreaterThan(0); }, 120_000);
});
