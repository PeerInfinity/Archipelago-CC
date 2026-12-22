/**
 * S9 acceptance 1, the slow tier: the exhaustive leg of sharedWorld.test.js over every Seedling level S9 makes playable,
 * UNCAPPED (the default tier caps each level's states): every reachable (region, position, facing, blocks, latched,
 * broken) × input × every subset of the items the level's mechanisms name, packed stepper = `step`, crossings included.
 * L15 (the whole level) is the largest. Properties only: no state count is pinned.
 */
import { describe, expect, it } from 'vitest';
import { packS11, packS9, playthroughRules, s11Levels, S15_FEATURES, s15Levels, S17_FEATURES, s17Levels, S20_FEATURES, s20Levels, s9Levels, sharedDifferential } from './sharedWorld.harness.testkit.js';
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

describe('S11: every Seedling level whose obstacles stay open, exhaustively (uncapped), reported openings included', () => {
    const rules = playthroughRules();
    const levels = s11Levels().filter((L) => { try { packS11(levelRules(rules, L)); return true; } catch { return false; } });
    it('there are levels to test', () => expect(levels.length).toBeGreaterThan(0));
    for (const L of levels) {
        it(`${L}: every reachable state × input × inventory subset equals step, 0 divergences, not capped`, () => {
            const own = levelRules(rules, L);
            const { n, divergences, capped } = sharedDifferential({ ...packS11(own), rules: own }, { cap: 2_000_000 });
            expect(divergences).toEqual([]);
            expect(capped).toBe(false);
            expect(n.opens).toBeGreaterThan(0);
        }, 300_000);
    }
});

describe('S15: every Seedling level arrow traps make playable, exhaustively (uncapped)', () => {
    const levels = s15Levels();
    it('there are levels to test', () => expect(levels.length).toBeGreaterThan(0));
    for (const L of levels) {
        it(`${L}: every reachable state × input × inventory subset equals step, 0 divergences, not capped`, () => {
            const rules = levelRules(playthroughRules(), L);
            const { n, divergences, capped } = sharedDifferential({ ...packS9(rules, S15_FEATURES), rules }, { cap: 2_000_000 });
            expect(divergences.slice(0, 5)).toEqual([]);
            expect(capped).toBe(false);
            expect(n.states).toBeGreaterThan(0);
            console.log(L, JSON.stringify(n));
        }, 300_000);
    }
});

describe('S17: every Seedling level pulls make playable, exhaustively (uncapped), armed traps included', () => {
    const levels = s17Levels();
    it('there are levels to test', () => expect(levels.length).toBeGreaterThan(0));
    for (const L of levels) {
        it(`${L}: every reachable state × input × inventory subset equals step, 0 divergences, not capped`, () => {
            const rules = levelRules(playthroughRules(), L);
            const { n, divergences, capped } = sharedDifferential({ ...packS9(rules, S17_FEATURES), rules }, { cap: 2_000_000 });
            expect(divergences.slice(0, 5)).toEqual([]);
            expect(capped).toBe(false);
            expect(n.reels).toBeGreaterThan(0);
            console.log(L, JSON.stringify(n));
        }, 300_000);
    }
});

describe('S20: every Seedling level with a rope, a light pole or an event door, exhaustively', () => {
    const levels = s20Levels(), CAP = 300_000;
    it('there are levels to test', () => expect(levels.length).toBeGreaterThan(0));
    const event = (name) => / flag \d+: /.test(name);
    /** Every subset where they are few; else nothing held, everything held, and everything but the events. */
    const only = (held, maxes) => maxes.reduce((n, [, max]) => n * (max + 1), 1) <= 16 || held.length === 0
        || (held.every(([name, c]) => c === maxes.find(([m]) => m === name)[1])
            && (held.length === maxes.length || held.length === maxes.filter(([m]) => !event(m)).length && !held.some(([m]) => event(m))));
    for (const L of levels) {
        // L16 has 1.8 million states over those subsets (run whole once: 0 divergences): here its first CAP of them
        it(`${L}: every reachable state × input equals step, 0 divergences`, () => {
            const rules = levelRules(playthroughRules(), L);
            const { n, divergences, capped } = sharedDifferential({ ...packS9(rules, S20_FEATURES), rules }, { cap: CAP, only });
            expect(divergences.slice(0, 5)).toEqual([]);
            expect(capped).toBe(L === 'level_16');
            expect(n.states).toBeGreaterThan(0);
            console.log(L, JSON.stringify(n));
        }, 600_000);
    }
});
