/**
 * seedlingDemo/hammerMenuFreeAsks.slow.test — ⛓ SEEDLING HAMMER-PHASE L40-COMBAT, rules 18 and 19 (`OPEN_CHEST_NO_VOLUME`,
 * `FORCED_HIT_LAST`, both OFF): asks of recorded games the solver refused, so the Bot had to enter the room again.
 *
 * `fixtures/menu-free-asks/asks.json` holds each one's start, its room's AP items, the keys played before the ask and the goal.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import * as BOT from './solverBot.js';
import { atlasLevelSource } from './levelSource.js';
import { ANYTIME_PASSES, replayTape, runDigest, solveAnytime } from './jsRuntimeSolver.js';

const ASKS = JSON.parse(readFileSync(new URL('./fixtures/menu-free-asks/asks.json', import.meta.url), 'utf8'));
const askOf = (rule) => ASKS.find((a) => a.rule === rule);
const ATLAS = atlasLevelSource();
/** The rooms the game was played in: the atlas's, with the ask's own AP items in the places they replace. */
const roomsOf = (ask) => (level) => {
    const room = ATLAS(level);
    if (level !== ask.level) return room;
    return { ...room, entities: room.entities.map((e) => ask.apItems.find((a) => a.x === e.x && a.y === e.y && e.type !== 'apchest') ?? e) };
};
const keysOf = (ask) => ask.keys.flatMap(([k, n]) => Array.from({ length: n }, () => new Set(k ? k.split('+') : [])));
const start = (ask) => replayTape({ staging: structuredClone(ask.staging), levelSource: roomsOf(ask), perTick: keysOf(ask),
    capabilities: ask.capabilities, scratchPersistence: true });
const solve = (ask, budget, passes = ANYTIME_PASSES) => solveAnytime({ live: { digest: runDigest(start(ask)) },
    staging: structuredClone(ask.staging), perTick: keysOf(ask), levelSource: roomsOf(ask), solverGoal: ask.goal, name: 'menu-free',
    capabilities: ask.capabilities, scratchPersistence: true, ...budget }, { passes });
const hits = (run) => (run.ledger('playerHits') ?? []).length;
/** The plan played on a fresh run: how many hits it adds. */
function hitsAdded(ask, answer) {
    const run = start(ask);
    const before = hits(run);
    for (const k of answer.plan.solution) run.advance(new Set(k));
    return hits(run) - before;
}

describe('rule 18, a chest opened in this visit (Level 40, the way to `buttonroom@880,768`)', () => {
    const ask = askOf('OPEN_CHEST_NO_VOLUME');
    const first = [ANYTIME_PASSES[0]];

    it('the ask starts with the chest in the way open, and only ON is its volume exempt', () => {
        const run = start(ask);
        expect([...run.entities('openChests')]).toContain('chest@880,816');
        expect(BOT.withOpenChestNoVolume(false, () => BOT.openChestVolumes(run))).toEqual([]);
        expect(BOT.withOpenChestNoVolume(true, () => BOT.openChestVolumes(run))).toContain('proximity-hazard:chest@880,816');
    }, 60000);

    it('OFF it is refused; ON it is solved with no hit', () => {
        expect(BOT.withOpenChestNoVolume(false, () => solve(ask, {}, first)).ok).toBe(false);
        const on = BOT.withOpenChestNoVolume(true, () => solve(ask, {}, first));
        expect(on.ok).toBe(true);
        expect(hitsAdded(ask, on)).toBe(0);
    }, 120000);
});

describe('rule 19, the forced-hit rung after the later passes (Level 88)', () => {
    const ask = askOf('FORCED_HIT_LAST');
    const on = (budget) => BOT.withForcedHitLast(true, () => solve(ask, budget));

    it('ON the first pass puts the rung off, and the later one solves with no hit on the budget the request may continue on', () => {
        const before = { ...BOT.FORCED_HIT_LAST_COUNTS };
        const answer = on({ budgetWork: 640, continueBudgetWork: 2560 });
        expect(answer.ok).toBe(true);
        expect(answer.passes[0].ok).toBe(false);
        expect(answer.passes.some((r) => r.forcedHitLast)).toBe(false);
        expect(answer.continued).toMatchObject({ pass: ANYTIME_PASSES[0].pass, site: 'forced-hit', budget: 2560 });
        expect(hitsAdded(ask, answer)).toBe(0);
        expect(BOT.FORCED_HIT_LAST_COUNTS.deferred).toBeGreaterThan(before.deferred);
        expect(BOT.FORCED_HIT_LAST_COUNTS.asked).toBe(before.asked);
    }, 120000);

    it('ON and no pass solves: the first pass is asked again with the rung, on a budget of its own, and its units are counted', () => {
        const answer = on({ budgetWork: 640 });
        expect(answer.ok).toBe(false);
        const again = answer.passes.at(-1);
        expect(again).toMatchObject({ pass: ANYTIME_PASSES[0].pass, forcedHitLast: true });
        expect(answer.passes.filter((r) => r.forcedHitLast)).toHaveLength(1);
        expect(answer.work).toBe(answer.passes.reduce((n, r) => n + r.work, 0));
        expect(answer.work).toBeGreaterThan(640);
    }, 120000);

    it('the later-pass mark is restored, also on a throw, and alone it does nothing', () => {
        const deferred = BOT.FORCED_HIT_LAST_COUNTS.deferred;
        expect(() => BOT.withForcedHitLaterPass(true, () => { throw new Error('x'); })).toThrow('x');
        const off = BOT.withForcedHitLast(false, () => BOT.withForcedHitLaterPass(true, () => solve(ask, { budgetWork: 640 })));
        expect(off.ok).toBe(false);
        expect(BOT.FORCED_HIT_LAST_COUNTS.deferred).toBe(deferred);
        expect(off.passes.some((r) => r.forcedHitLast)).toBe(false);
    }, 120000);
});
