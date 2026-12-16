/**
 * AN-REGIONS-1: an `act` entry's stated travel (`params.travel`) in Loops — ONE entry whose base price is the act's
 * units PLUS the way there, and the region-XP discount applies to the whole (⚖ the maintainer 2026-12-07: "Added to the
 * visit's price … as ONE action"; "Keep the current formula. I don't want a special case for this").
 *
 * ⛓ The no-travel identity: an entry that states no travel (every world without regions, every other substrate's
 * entry, every non-act row) prices EXACTLY as before, at the charging site (`loopState._calculateActionCost`), the
 * estimate (`loopUI._estimateActionCost`) and the display (`queueAnalysis.calculateActionCost`) — all three read the
 * one base price, `customActionBaseCost`.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';

const cdm = vi.hoisted(() => ({
    isLoaded: () => true,
    getRegionCost: () => 6,
    getLocationCost: () => 10,
    getRegionXpEffect: () => 'cost',
    getRegionActionCost: (_r, n) => (n === 'act' ? 30 : null),
    getRegionXpGainScale: () => 1,
}));
vi.mock('./index.js', async (importOriginal) => ({ ...(await importOriginal()), getCostDataManager: () => cdm }));

const { installRafShim, uninstallRafShim, makeWired } = await import('./testHarness.js');
const { calculateActionCost } = await import('../shared/queueAnalysis.js');
const { actTravelOf, customActionBaseCost, customActionDefaultCost } = await import('../shared/procgen/loopCustomActions.js');
const { applyRegionXpCostEffect } = await import('../shared/procgen/xpFormulas.js');

beforeAll(installRafShim);
afterAll(uninstallRafShim);

const REGION = 'node-a';
const LEVEL = 4;
const act = (params = {}) => ({ type: 'customAction', actionName: 'act', sourceRegion: REGION, params: { nodeId: REGION, ...params } });
const xp = (units) => applyRegionXpCostEffect(units, LEVEL, 'cost');

describe('an act\'s travel is act units', () => {
    let loopState;
    beforeEach(() => {
        ({ loopState } = makeWired({ startRegion: 'Menu' }));
        loopState.setCostDataManager(cdm);
        loopState.getRegionXP = () => ({ level: LEVEL });
    });

    it('actTravelOf: an act\'s stated travel > 0, else 0; never on another row', () => {
        expect(actTravelOf(act({ travel: 2 }))).toBe(2);
        expect(actTravelOf(act())).toBe(0);
        expect(actTravelOf(act({ travel: -1 }))).toBe(0);
        expect(actTravelOf(act({ travel: 'x' }))).toBe(0);
        expect(actTravelOf({ type: 'customAction', actionName: 'wait', sourceRegion: REGION, params: { travel: 2, units: 1 } })).toBe(0);
        expect(actTravelOf({ type: 'regionMove', sourceRegion: REGION, params: { travel: 2 } })).toBe(0);
    });

    it('the base is the act\'s price + the way; the discount applies to the WHOLE (no special case), at every site', () => {
        expect(customActionBaseCost(act({ travel: 2 }), cdm)).toBe(32);
        expect(customActionDefaultCost(act({ travel: 2 }))).toBe(customActionDefaultCost(act()) + 2);
        expect(xp(32)).not.toBeCloseTo(xp(30) + 2); // the order is observable here
        expect(loopState._calculateActionCost(act({ travel: 2 }))).toBeCloseTo(xp(32));
        expect(calculateActionCost(act({ travel: 2 }), loopState).finalCost).toBeCloseTo(xp(32));
        expect(calculateActionCost(act({ travel: 2 }), loopState).baseCost).toBe(32);
    });

    it('no travel stated: exactly the price it always was, at every site', () => {
        expect(customActionBaseCost(act(), cdm)).toBe(30);
        expect(loopState._calculateActionCost(act())).toBe(xp(30));
        expect(calculateActionCost(act(), loopState)).toEqual({ baseCost: 30, levelDiscount: 30 - xp(30), itemPenalties: [], finalCost: xp(30), level: LEVEL });
        const move = { type: 'regionMove', sourceRegion: REGION, destinationRegion: 'node-b' };
        expect(loopState._calculateActionCost(move)).toBe(xp(6));
    });
});
