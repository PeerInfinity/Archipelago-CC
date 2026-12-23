/**
 * nes-maze-rom S22, the slow tier: the levels the new room limit makes playable, each a world of its own: the packed stepper
 * equals mazeRoom `step` on every reachable state × input of three inventories (nothing held, everything, everything but the
 * events). The level's other inventories are thousands. Not capped: the cap only stops a runaway, and fails.
 */
import { describe, expect, it } from 'vitest';
import { packS9, playthroughRules, S20_FEATURES, s22Levels, sharedDifferential } from './sharedWorld.harness.testkit.js';
import { levelRules } from './sharedWorld.testkit.js';

const levels = s22Levels(), isEvent = (name) => / flag \d+: /.test(name);
/** Everything of `maxes` that `want` takes is held in full, and nothing else is. */
const holds = (held, maxes, want) => { const h = new Map(held); return maxes.every(([n, max]) => (h.get(n) ?? 0) === (want(n) ? max : 0)); };
const INVENTORIES = { 'nothing held': () => false, 'everything held': () => true, 'everything but the events': (n) => !isEvent(n) };

describe('S22: the big levels, every state', () => {
    it('there are levels to test', () => expect(levels.length).toBeGreaterThan(0));
    for (const L of levels) for (const [name, want] of Object.entries(INVENTORIES)) {
        it(`${L}, ${name}: every reachable state × input equals step`, () => {
            const rules = levelRules(playthroughRules(), L);
            const { n, divergences, capped } = sharedDifferential({ ...packS9(rules, S20_FEATURES), rules }, { cap: 2_000_000, only: (held, maxes) => holds(held, maxes, want) });
            expect(divergences.slice(0, 5)).toEqual([]);
            expect(capped).toBe(false);
            expect(n.subsets).toBeGreaterThan(0);
            expect(n.states).toBeGreaterThan(n.subsets);
            console.log(L, name, JSON.stringify(n));
        }, 300_000);
    }
});
