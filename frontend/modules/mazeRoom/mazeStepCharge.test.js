/** The one place a maze step is priced and paid (`mazeStepCharge.js`). Who pays when: `mazeStepsPaid.test.js`. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { createGameStateSingleton, _testOnly_resetGameStateSingleton } from '../gameState/singleton.js';
import { chargeStep, stepPrice } from './mazeStepCharge.js';

const world = { longestShortestPath: 10 };
let gs, costs, ends;
const endLoop = () => { ends += 1; gs.triggerLoopReset(); };
const pay = (more = {}) => chargeStep({ world, region: 'Forest', endLoop, ...more });

beforeEach(() => {
    _testOnly_resetGameStateSingleton();
    gs = createGameStateSingleton(null);
    gs.currentMana = 100;
    ends = 0;
    costs = { loaded: true, region: { Forest: 50, Cave: 200 }, check: { Slay: 30 }, scale: {} };
    centralRegistry.publicFunctions.get('loops')?.delete('getCostDataManager');
    centralRegistry.registerPublicFunction('loops', 'getCostDataManager', () => ({
        isLoaded: () => costs.loaded, getRegionCost: (r) => costs.region[r], getLocationCost: (l) => costs.check[l],
        getRegionXpGainScale: (r) => costs.scale[r] ?? 1,
    }));
});
afterEach(() => centralRegistry.publicFunctions.get('loops')?.delete('getCostDataManager'));

describe('the price', () => {
    it.each([
        ['a tile: the room\'s cost over its longest shortest path', { world, region: 'Forest' }, 5],
        ['the region named, not another', { world, region: 'Cave' }, 20],
        ['a path of one tile', { world: { longestShortestPath: 1 }, region: 'Forest' }, 50],
        ['a world that names no path', { world: {}, region: 'Forest' }, 50],
        ['an open check: its own price instead', { world, region: 'Forest', check: 'Slay' }, 30],
        ['a check without a price', { world, region: 'Forest', check: 'Unknown' }, 10],
    ])('%s', (_what, step, want) => expect(stepPrice(step)).toBe(want));
    it('without cost data: 50 a region, 10 a check', () => {
        costs.loaded = false;
        expect([stepPrice({ world, region: 'Cave' }), stepPrice({ world, region: 'Cave', check: 'Slay' })]).toEqual([5, 10]);
    });
    it('the XP of the region named makes it cheaper', () => {
        gs.addRegionXP('Forest', 100); // level 1: 5 % less
        expect([stepPrice({ world, region: 'Forest' }), stepPrice({ world, region: 'Cave' })]).toEqual([5 / 1.05, 20]);
    });
});

describe('paying', () => {
    it('takes the mana and gives the region its XP', () => {
        expect(pay()).toEqual({ cost: 5, newLoop: false });
        expect([gs.getCurrentMana(), gs.getRegionXP('Forest').xp]).toEqual([95, 5]);
    });
    it('the XP follows the region\'s factor', () => {
        costs.scale.Forest = 0.5;
        pay();
        expect([gs.getCurrentMana(), gs.getRegionXP('Forest').xp]).toEqual([95, 2.5]);
    });
    it('the last mana: a new loop, begun once', () => {
        gs.currentMana = 5;
        expect(pay()).toEqual({ cost: 5, newLoop: true });
        expect([ends, gs.getLoopResetCount(), gs.getCurrentMana()]).toEqual([1, 1, gs.getMaxMana()]);
    });
    it('a new loop that somebody else began during the spend is reported, and no second one begins', () => {
        gs.currentMana = 5;
        const deduct = gs.deductMana.bind(gs);
        gs.deductMana = (a) => { deduct(a); gs.triggerLoopReset(); };
        expect([pay().newLoop, ends]).toEqual([true, 0]);
    });
    // ⚖ the maintainer 2026-11-09, "Honour it everywhere"
    it('with noManaDepletionReset the mana goes below zero and no loop begins', () => {
        gs.noManaDepletionReset = true;
        gs.currentMana = 4;
        expect(pay().newLoop).toBe(false);
        expect([gs.getCurrentMana(), gs.manaDebt, ends]).toEqual([-1, 1, 0]);
    });
    it('without a game state nothing is paid', () => {
        _testOnly_resetGameStateSingleton();
        const free = vi.fn();
        expect(chargeStep({ world, region: 'Forest', endLoop: free }).newLoop).toBe(false);
        expect(free).not.toHaveBeenCalled();
    });

    // ⚖ LOOPS-I2: a pool of 100 at 100/n a tile ran out a step late for the n whose raw float sum keeps a ~1e-14 sliver;
    // deductMana snaps it to 0.
    describe('the pool is empty on tile n, not n + 1', () => {
        const slivers = (n) => { let p = 100; for (let k = 0; k < n; k++) p -= 100 / n; return p > 0; };
        const SLIVERED = Array.from({ length: 59 }, (_, i) => i + 2).filter(slivers);
        it('the fixture slivers in raw float', () => expect(SLIVERED.length).toBeGreaterThan(0));
        it.each(SLIVERED)('n = %i', (n) => {
            costs.region.Forest = 100;
            const paid = Array.from({ length: n }, () => pay({ world: { longestShortestPath: n } }).newLoop);
            expect(paid.indexOf(true)).toBe(n - 1);
        });
    });
});
