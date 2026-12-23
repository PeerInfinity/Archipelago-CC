/**
 * mazeHazardRule — never looser, over the committed maze rooms (train tier). The sweep and what it asks: `mazeHazardRule.testkit.js`.
 * Of the rooms with a condition the law can't read, the ones with at most 3 items: about four minutes, too long for the slow tier.
 */
import { describe, it } from 'vitest';

import { expectNeverLooser } from './mazeHazardRule.testkit.js';

describe('⛓⛓ the hazard rule is never looser than an independent search, over the corpus', () => {
    it('corpus rooms × 2 placements', { timeout: 900_000 }, () => expectNeverLooser(3));
});
