/**
 * S9 acceptance 1, the slow tier: the exhaustive leg of sharedWorld.test.js over every Seedling level S9 makes playable,
 * UNCAPPED (the default tier caps each level's states): every reachable (region, position, facing, blocks, latched,
 * broken) × input × every subset of the items the level's mechanisms name, packed stepper = `step`, crossings included.
 * L15 (the whole level) is the largest. Properties only: no state count is pinned.
 */
import { describe, expect, it } from 'vitest';
import { packS9, playthroughRules, s9Levels, sharedDifferential } from './sharedWorld.harness.testkit.js';
import { levelRules } from './sharedWorld.testkit.js';

describe('S9: every newly playable Seedling level, exhaustively (uncapped)', () => {
    for (const L of s9Levels()) {
        it(`${L}: every reachable state × input × inventory subset equals step, 0 divergences, not capped`, () => {
            const rules = levelRules(playthroughRules(), L);
            const { n, divergences, capped } = sharedDifferential({ ...packS9(rules), rules }, { cap: 2_000_000 });
            expect(capped).toBe(false);
            expect(divergences.slice(0, 5)).toEqual([]);
            expect(n.states).toBeGreaterThan(0);
            console.log(L, JSON.stringify(n));
        }, 300000);
    }
});
