import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import {
    createGameStateSingleton,
    _testOnly_resetGameStateSingleton,
} from '../gameState/singleton.js';
import { applyRegionXpCostEffect } from '../loops/xpFormulas.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import {
    initResourceChannelsLibrary,
    _testOnly_resetResourceChannelsLibrary,
    isManaDeclarer,
    isItemsDeclarer,
    getShareableItemTypes,
    xpAdjustedCost,
    xpPriceLevel,
    chargeMana,
    gainMana,
    setMaxManaBonus,
    resolveStartRegion,
    fireLoopResetTeleport,
    grantItem,
    ITEM_GRANTED_EVENT,
} from './resourceChannelsLibrary.js';
import {
    initialize as initializeModule,
    RESOURCE_DELTA_EVENT,
    RESOURCE_BONUS_EVENT,
    RESOURCE_RESET_EVENT,
    SUBSTRATE_ITEM_GRANT_EVENT,
} from './index.js';

function makeFakeBus() {
    const handlers = new Map();
    const published = [];
    return {
        published,
        subscribe(event, cb) {
            if (!handlers.has(event)) handlers.set(event, []);
            handlers.get(event).push(cb);
            return () => {};
        },
        publish(event, data) {
            published.push({ event, data });
            for (const cb of handlers.get(event) ?? []) cb(data);
        },
    };
}

function makeFakeDispatcher() {
    const published = [];
    return {
        published,
        publish(event, data, opts) {
            published.push({ event, data, opts });
        },
    };
}

let warnSpy;

beforeEach(() => {
    substrateRegistry.clear();
    _testOnly_resetGameStateSingleton();
    _testOnly_resetResourceChannelsLibrary();
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
    warnSpy.mockRestore();
});

function registerManaSubstrate(id = 'ta', mana = {}) {
    substrateRegistry.register({ id, sharing: { mana } });
}

describe('resourceChannelsLibrary declarations', () => {
    it('isManaDeclarer / isItemsDeclarer reflect the registry sharing field', () => {
        registerManaSubstrate('ta');
        substrateRegistry.register({ id: 'jta', sharing: { items: { types: ['Fish'] } } });
        substrateRegistry.register({ id: 'plain' });
        expect(isManaDeclarer('ta')).toBe(true);
        expect(isManaDeclarer('jta')).toBe(false);
        expect(isManaDeclarer('plain')).toBe(false);
        expect(isManaDeclarer('missing')).toBe(false);
        expect(isItemsDeclarer('jta')).toBe(true);
        expect(isItemsDeclarer('ta')).toBe(false);
    });

    it('getShareableItemTypes resolves static lists, providers, and absence', () => {
        substrateRegistry.register({ id: 'a', sharing: { items: { types: ['x', 'y'] } } });
        substrateRegistry.register({ id: 'b', sharing: { items: { getTypes: () => ['z'] } } });
        substrateRegistry.register({
            id: 'c',
            sharing: { items: { getTypes: () => { throw new Error('boom'); } } },
        });
        substrateRegistry.register({ id: 'd' });
        expect(getShareableItemTypes('a')).toEqual(['x', 'y']);
        expect(getShareableItemTypes('b')).toEqual(['z']);
        expect(getShareableItemTypes('c')).toEqual([]);
        expect(getShareableItemTypes('d')).toBeNull();
        expect(getShareableItemTypes('missing')).toBeNull();
    });
});

describe('mana primitives', () => {
    it('chargeMana deducts, awards 1:1 region XP, and reports depletion', () => {
        registerManaSubstrate('ta');
        const gs = createGameStateSingleton(null);
        expect(gs.getCurrentMana()).toBe(100);

        const first = chargeMana({ substrateId: 'ta', amount: 30, regionId: 'R1' });
        expect(first).toEqual({ charged: true, depleted: false });
        expect(gs.getCurrentMana()).toBe(70);
        expect(gs.getRegionXP('R1').xp).toBe(30);

        const second = chargeMana({ substrateId: 'ta', amount: 70, regionId: 'R1' });
        expect(second.depleted).toBe(true);
        // 100 total XP crosses the level-1 threshold (100): level up,
        // remainder 0.
        expect(gs.getRegionXP('R1').level).toBe(1);
        expect(gs.getRegionXP('R1').xp).toBe(0);
    });

    it('chargeMana reports no depletion while noManaDepletionReset is set: the pool runs negative with debt', () => {
        registerManaSubstrate('ta');
        const gs = createGameStateSingleton(null);
        gs.noManaDepletionReset = true;
        expect(chargeMana({ substrateId: 'ta', amount: 130, regionId: 'R1' }))
            .toEqual({ charged: true, depleted: false });
        expect(gs.getCurrentMana()).toBe(-30);
        expect(gs.manaDebt).toBe(30);
        gs.noManaDepletionReset = false;
        expect(chargeMana({ substrateId: 'ta', amount: 1 }).depleted).toBe(true);
    });

    it('chargeMana without a regionId awards no XP (the bridge-style drain)', () => {
        registerManaSubstrate('jta');
        const gs = createGameStateSingleton(null);
        chargeMana({ substrateId: 'jta', amount: 10 });
        expect(gs.getCurrentMana()).toBe(90);
        expect(gs.getRegionXP('R1').xp ?? 0).toBe(0);
    });

    it('gainMana is unclamped (maxMana is starting mana, not a ceiling)', () => {
        registerManaSubstrate('jta');
        const gs = createGameStateSingleton(null);
        gainMana({ substrateId: 'jta', amount: 50 });
        expect(gs.getCurrentMana()).toBe(150);
        expect(gs.getMaxMana()).toBe(100);
    });

    it('setMaxManaBonus feeds the per-substrate accumulator', () => {
        registerManaSubstrate('jta');
        const gs = createGameStateSingleton(null);
        setMaxManaBonus('jta', 25);
        expect(gs.getMaxMana()).toBe(125);
        setMaxManaBonus('jta', 0);
        expect(gs.getMaxMana()).toBe(100);
    });

    it('warns once (and proceeds) for an undeclared substrate id', () => {
        createGameStateSingleton(null);
        chargeMana({ substrateId: 'ghost', amount: 5 });
        chargeMana({ substrateId: 'ghost', amount: 5 });
        const ghostWarns = warnSpy.mock.calls.filter(
            (c) => String(c[0]).includes("'ghost'"),
        );
        expect(ghostWarns).toHaveLength(1);
    });

    it('xpAdjustedCost matches the inline leg computation', () => {
        registerManaSubstrate('ta');
        const gs = createGameStateSingleton(null);
        // No region → base cost unchanged.
        expect(xpAdjustedCost(50, null)).toBe(50);
        // Level 0 (no XP yet) → same as applying the effect at level 0.
        expect(xpAdjustedCost(50, 'R1')).toBe(applyRegionXpCostEffect(50, 0, undefined));
        // Earn XP, then the region's level feeds the reduction.
        gs.addRegionXP('R1', 500);
        const level = gs.getRegionXP('R1').level;
        expect(level).toBeGreaterThan(0);
        expect(xpAdjustedCost(50, 'R1')).toBe(applyRegionXpCostEffect(50, level, undefined));
    });

    it('xpPriceLevel: the level a price has, null for a price no level changes', () => {
        registerManaSubstrate('ta');
        const gs = createGameStateSingleton(null);
        expect(xpPriceLevel(50, 'R1')).toBe(0);
        gs.addRegionXP('R1', 500);
        expect(xpPriceLevel(50, 'R1')).toBe(gs.getRegionXP('R1').level);
        expect(xpPriceLevel(0, 'R1')).toBeNull();
    });
});

describe('fireLoopResetTeleport', () => {
    it('resets the pool and dispatches the fromReset teleport via the caller dispatcher', () => {
        registerManaSubstrate('ta');
        const gs = createGameStateSingleton(null);
        gs.startRegions = ['Start'];
        gs.deductMana(100);
        const dispatcher = makeFakeDispatcher();

        const target = fireLoopResetTeleport({
            sourceRegion: 'Deep',
            dispatcher,
            dispatchOpts: { initialTarget: 'bottom' },
        });

        expect(target).toBe('Start');
        expect(gs.getCurrentMana()).toBe(100);
        expect(gs.getLoopResetCount()).toBe(1);
        expect(dispatcher.published).toEqual([{
            event: 'user:regionMove',
            data: {
                sourceRegion: 'Deep',
                targetRegion: 'Start',
                fromReset: true,
                updatePath: false,
            },
            opts: { initialTarget: 'bottom' },
        }]);
    });

    it('omits dispatch opts when none are given (textAdventure-wrapper parity)', () => {
        registerManaSubstrate('ta');
        const gs = createGameStateSingleton(null);
        gs.startRegions = ['Start'];
        const dispatcher = makeFakeDispatcher();
        fireLoopResetTeleport({ sourceRegion: 'Deep', dispatcher });
        expect(dispatcher.published[0].opts).toBeUndefined();
    });

    it('still resets when no start region resolves; teleport skipped', () => {
        registerManaSubstrate('ta');
        const gs = createGameStateSingleton(null);
        const dispatcher = makeFakeDispatcher();
        const target = fireLoopResetTeleport({ sourceRegion: 'Deep', dispatcher });
        expect(target).toBeNull();
        expect(gs.getLoopResetCount()).toBe(1);
        expect(dispatcher.published).toHaveLength(0);
    });

    it('fallbackToDeclaredStart:false ignores gs.startRegions', () => {
        registerManaSubstrate('ta');
        const gs = createGameStateSingleton(null);
        gs.startRegions = ['Start'];
        expect(resolveStartRegion({ fallbackToDeclaredStart: false })).toBeNull();
        expect(resolveStartRegion()).toBe('Start');
    });
});

/**
 * ⛓ APWORLD SUBSTRATE CHANGE S3 — the mana-out reset asks the LOOPS where the
 * loop starts (`loops.getLoopStartRegion`, the one rule) instead of preferring
 * procgenPlayer's resolved start outright; without the loops module, as before.
 */
describe('resolveStartRegion — the loop start is the loops\' rule (S3)', () => {
    const set = (mod, fn, value) => centralRegistry.registerPublicFunction(mod, fn, () => value);
    afterEach(() => {
        set('procgenPlayer', 'getResolvedStartRegion', null);
        centralRegistry.registerPublicFunction('loops', 'getLoopStartRegion', undefined);
    });

    it('⛓⛓ a procgen world: the loops\' answer (the DECLARED start of a multi-exit menu), not the first placed region', () => {
        const gs = createGameStateSingleton(null);
        gs.startRegions = ['Menu'];
        set('procgenPlayer', 'getResolvedStartRegion', 'region_0_0');
        set('loops', 'getLoopStartRegion', 'Menu');
        expect(resolveStartRegion()).toBe('Menu');
        expect(resolveStartRegion({ fallbackToDeclaredStart: false })).toBe('Menu');
        const dispatcher = makeFakeDispatcher();
        expect(fireLoopResetTeleport({ sourceRegion: 'Deep', dispatcher })).toBe('Menu');
        expect(dispatcher.published[0].data.targetRegion).toBe('Menu');
    });

    it('⛓ without the loops module, the resolved start as before; no procgen start → the pre-S3 fallback', () => {
        const gs = createGameStateSingleton(null);
        gs.startRegions = ['Start'];
        set('procgenPlayer', 'getResolvedStartRegion', 'region_0_0');
        expect(resolveStartRegion()).toBe('region_0_0');
        set('procgenPlayer', 'getResolvedStartRegion', null);
        set('loops', 'getLoopStartRegion', 'Menu');
        expect(resolveStartRegion()).toBe('Start');
        expect(resolveStartRegion({ fallbackToDeclaredStart: false })).toBeNull();
    });
});

describe('substrate:itemGrant router leg (P2 outbound)', () => {
    // An iframe bridge publishes substrate:itemGrant for a FOREIGN scheduled
    // award (Fork 1.13); the router forwards to the validating grantItem.
    let bus;
    beforeEach(() => {
        substrateRegistry.register({ id: 'omsi', sharing: { items: { types: ['gold'] } } });
        substrateRegistry.register({ id: 'jta', sharing: { items: { types: ['Fish'] } } });
        createGameStateSingleton(null);
        bus = makeFakeBus();
        initializeModule('resourceChannels', 0, {
            getEventBus: () => bus,
            getDispatcher: () => makeFakeDispatcher(),
        });
    });

    it('forwards a valid grant request to the crossSubstrate:itemGranted bus', () => {
        bus.publish(SUBSTRATE_ITEM_GRANT_EVENT, { to: 'omsi', from: 'jta', itemType: 'gold', count: 2 });
        expect(bus.published).toContainEqual({
            event: ITEM_GRANTED_EVENT,
            data: { to: 'omsi', from: 'jta', itemType: 'gold', count: 2 },
        });
    });

    it('drops invalid requests (undeclared type / unknown substrate) without publishing', () => {
        bus.publish(SUBSTRATE_ITEM_GRANT_EVENT, { to: 'omsi', from: 'jta', itemType: 'sandwich', count: 1 });
        bus.publish(SUBSTRATE_ITEM_GRANT_EVENT, { to: 'ghost', from: 'jta', itemType: 'gold', count: 1 });
        bus.publish(SUBSTRATE_ITEM_GRANT_EVENT, { to: 'omsi', from: 'jta', itemType: 'gold', count: 0 });
        expect(bus.published.filter((p) => p.event === ITEM_GRANTED_EVENT)).toHaveLength(0);
        expect(warnSpy).toHaveBeenCalledTimes(3);
    });
});

/** Mutants (each red): nothing kept; kept for a game without a page; not in order; no `again`; not let go of; not emptied at a loop, at a world. */
describe('a gift for a game in a page of its own is kept until the page confirms it', () => {
    let bus;
    const give = (count, to = 'paged') => bus.publish(SUBSTRATE_ITEM_GRANT_EVENT, { to, from: 'giver', itemType: 'Gem', count });
    const told = () => bus.published.splice(0).filter((p) => p.event === ITEM_GRANTED_EVENT).map(({ data }) => [data.to, data.count, data.again ?? false]);
    const comesUp = (iframeId = 'page') => bus.publish('iframe:appReady', { iframeId });
    const numbers = () => bus.published.filter((p) => p.event === ITEM_GRANTED_EVENT).map((p) => p.data.id);
    beforeEach(() => {
        const items = { sharing: { items: { types: ['Gem'] } } };
        substrateRegistry.register({ id: 'paged', iframeId: 'page', ...items });
        substrateRegistry.register({ id: 'other', iframeId: 'other page', ...items });
        substrateRegistry.register({ id: 'inApp', ...items });
        substrateRegistry.register({ id: 'giver' });
        createGameStateSingleton(null);
        bus = makeFakeBus();
        initializeModule('resourceChannels', 0, { getEventBus: () => bus, getDispatcher: () => makeFakeDispatcher() });
        bus.publish('gameState:loopReset', {});
        bus.published.length = 0;
    });

    it('it goes out at once, and again in order each time that page comes up; other pages get only theirs', () => {
        give(1); give(2); give(5, 'other');
        expect(told()).toEqual([['paged', 1, false], ['paged', 2, false], ['other', 5, false]]);
        comesUp();
        expect(told()).toEqual([['paged', 1, true], ['paged', 2, true]]);
        comesUp();
        expect(told()).toEqual([['paged', 1, true], ['paged', 2, true]]);
        comesUp('other page');
        expect(told()).toEqual([['other', 5, true]]);
    });
    it('a confirmed one does not go out again; the second time it has the same number', () => {
        give(1); give(2);
        const [first, second] = numbers();
        expect(second).not.toBe(first);
        bus.publish('substrate:itemArrived', { id: first });
        bus.published.length = 0;
        comesUp();
        expect(numbers()).toEqual([second]);
        bus.publish('substrate:itemArrived', { id: second });
        told();
        comesUp();
        expect(told()).toEqual([]);
    });
    it.each(['gameState:loopReset', 'stateManager:rulesLoaded'])('%s: hundreds that wait are gone', (event) => {
        for (let i = 0; i < 500; i += 1) give(1);
        bus.publish(event, {});
        told();
        comesUp();
        expect(told()).toEqual([]);
        give(4);
        comesUp();
        expect(told()).toEqual([['paged', 4, false], ['paged', 4, true]]);
    });
    it('a game that runs in the app hears it once, without a number', () => {
        give(3, 'inApp');
        expect(numbers()).toEqual([undefined]);
        told();
        comesUp(undefined); comesUp();
        expect(told()).toEqual([]);
    });
});

describe('grantItem (crossSubstrate:itemGranted bus)', () => {
    beforeEach(() => {
        substrateRegistry.register({ id: 'jta', sharing: { items: { types: ['Fish'] } } });
        substrateRegistry.register({ id: 'maze', sharing: { mana: {} } });
    });

    it('publishes a validated grant', () => {
        const bus = makeFakeBus();
        initResourceChannelsLibrary({ eventBus: bus });
        const ok = grantItem({ to: 'jta', from: 'maze', itemType: 'Fish', count: 2 });
        expect(ok).toBe(true);
        expect(bus.published).toEqual([{
            event: ITEM_GRANTED_EVENT,
            data: { to: 'jta', from: 'maze', itemType: 'Fish', count: 2 },
        }]);
    });

    it("accepts 'host' as the granting side and defaults count to 1", () => {
        const bus = makeFakeBus();
        initResourceChannelsLibrary({ eventBus: bus });
        expect(grantItem({ to: 'jta', from: 'host', itemType: 'Fish' })).toBe(true);
        expect(bus.published[0].data.count).toBe(1);
    });

    it('rejects invalid grants without publishing', () => {
        const bus = makeFakeBus();
        initResourceChannelsLibrary({ eventBus: bus });
        const bad = [
            { from: 'maze', itemType: 'Fish' },                          // missing to
            { to: 'jta', itemType: 'Fish' },                             // missing from
            { to: 'jta', from: 'maze' },                                 // missing itemType
            { to: 'jta', from: 'maze', itemType: 'Fish', count: 0 },     // bad count
            { to: 'jta', from: 'maze', itemType: 'Fish', count: 1.5 },   // bad count
            { to: 'nope', from: 'maze', itemType: 'Fish' },              // unknown to
            { to: 'jta', from: 'nope', itemType: 'Fish' },               // unknown from
            { to: 'maze', from: 'jta', itemType: 'Fish' },               // to lacks items
            { to: 'jta', from: 'maze', itemType: 'Sword' },              // undeclared type
        ];
        for (const grant of bad) {
            expect(grantItem(grant), JSON.stringify(grant)).toBe(false);
        }
        expect(bus.published).toHaveLength(0);
        expect(warnSpy).toHaveBeenCalledTimes(bad.length);
    });

    it('rejects when the library is uninitialized', () => {
        expect(grantItem({ to: 'jta', from: 'maze', itemType: 'Fish' })).toBe(false);
    });
});

describe('channel event router (index.js)', () => {
    let bus;
    let dispatcher;
    let gs;

    beforeEach(() => {
        registerManaSubstrate('jta');
        gs = createGameStateSingleton(null);
        gs.startRegions = ['Start'];
        bus = makeFakeBus();
        dispatcher = makeFakeDispatcher();
        initializeModule('resourceChannels', 0, {
            getEventBus: () => bus,
            getDispatcher: () => dispatcher,
        });
    });

    it('routes a negative delta to a pool drain (no XP)', () => {
        bus.publish(RESOURCE_DELTA_EVENT, { substrateId: 'jta', resource: 'mana', amount: -30 });
        expect(gs.getCurrentMana()).toBe(70);
        expect(dispatcher.published).toHaveLength(0);
    });

    it('fires the loop-reset teleport when a drain depletes the pool', () => {
        bus.publish(RESOURCE_DELTA_EVENT, { substrateId: 'jta', resource: 'mana', amount: -100 });
        expect(gs.getCurrentMana()).toBe(100); // refilled by the reset
        expect(gs.getLoopResetCount()).toBe(1);
        expect(dispatcher.published).toEqual([{
            event: 'user:regionMove',
            data: {
                sourceRegion: null,
                targetRegion: 'Start',
                fromReset: true,
                updatePath: false,
            },
            opts: { initialTarget: 'bottom' },
        }]);
    });

    // ⚖ the maintainer 2026-11-09, "Honour it everywhere": the JtA/omsi mirrored
    // drains honour noManaDepletionReset in both loop modes.
    describe.each([['off', false], ['on', true]])('noManaDepletionReset, loop mode %s', (_l, loopOn) => {
        it('flag on: a drain that empties the pool runs it negative, with no reset and no teleport', () => {
            gs.isLoopModeActive = loopOn;
            gs.noManaDepletionReset = true;
            bus.publish(RESOURCE_DELTA_EVENT, { substrateId: 'jta', resource: 'mana', amount: -130 });
            expect(gs.getCurrentMana()).toBe(-30);
            expect(gs.getLoopResetCount()).toBe(0);
            expect(dispatcher.published).toHaveLength(0);
        });

        it('flag off: the same drain resets and teleports as before', () => {
            gs.isLoopModeActive = loopOn;
            gs.noManaDepletionReset = false;
            bus.publish(RESOURCE_DELTA_EVENT, { substrateId: 'jta', resource: 'mana', amount: -130 });
            expect(gs.getCurrentMana()).toBe(100);
            expect(gs.getLoopResetCount()).toBe(1);
            expect(dispatcher.published).toHaveLength(1);
        });
    });

    it('a game-side reset request is answered with a reset even with the flag set (the run ended in the game itself)', () => {
        gs.noManaDepletionReset = true;
        bus.publish(RESOURCE_RESET_EVENT, { substrateId: 'jta', resource: 'mana' });
        expect(gs.getLoopResetCount()).toBe(1);
    });

    it('passes on how low the game went meanwhile, and what no visit counts, both ways (Loops counts a visit by it)', () => {
        const told = vi.spyOn(gs, 'emitManaChanged');
        bus.publish(RESOURCE_DELTA_EVENT, { substrateId: 'jta', resource: 'mana', amount: -5, lowest: -8 });
        bus.publish(RESOURCE_DELTA_EVENT, { substrateId: 'jta', resource: 'mana', amount: 5, lowest: -3 });
        bus.publish(RESOURCE_DELTA_EVENT, { substrateId: 'jta', resource: 'mana', amount: -5, uncounted: true });
        bus.publish(RESOURCE_DELTA_EVENT, { substrateId: 'jta', resource: 'mana', amount: 5, uncounted: true });
        expect(told.mock.calls).toEqual([[-8, undefined], [-3, undefined], [undefined, true], [undefined, true]]);
    });

    // ⚖ the maintainer 2026-12-28. Mutants (each red): no check; "not equal" instead of "lower"; no count is an old one.
    describe('a change of an older loop', () => {
        const tell = (amount, count) => bus.publish(RESOURCE_DELTA_EVENT, { substrateId: 'jta', resource: 'mana', amount, ...(count === undefined ? {} : { hostResetCount: count }) });

        it.each([['drain', -6], ['gain', 6]])('a %s told before the new loop began and heard after it: the new loop stays full', (_, amount) => {
            const told = [];
            gs.eventBus = { publish: (name, data) => told.push([name, data]) };
            gs.triggerLoopReset();
            told.length = 0;
            tell(amount, 0);
            expect([gs.getCurrentMana(), told]).toEqual([100, []]);
            tell(amount, 1);
            expect(gs.getCurrentMana()).toBe(100 + amount);
        });
        it('no new loop (Loop mode off): a late one is paid', () => {
            tell(-6, 0);
            expect(gs.getCurrentMana()).toBe(94);
        });
        it('the pool was emptied: the new loop begins once, and what was still on its way is not charged to it', () => {
            tell(-100, 0);
            tell(-5, 0);
            tell(-5, 0);
            expect([gs.getCurrentMana(), gs.getLoopResetCount()]).toEqual([100, 1]);
        });
        it('the app\'s count went back to 0 and the game kept its own (Verify in the Cost Debugger): paid', () => {
            gs.triggerLoopReset();
            gs.reset();
            tell(-6, 1);
            expect(gs.getCurrentMana()).toBe(94);
        });
        it('a sender without a count: paid, whatever loop it is', () => {
            gs.triggerLoopReset();
            tell(-6);
            expect(gs.getCurrentMana()).toBe(94);
        });
    });

    it('routes a positive delta to an unclamped gain', () => {
        bus.publish(RESOURCE_DELTA_EVENT, { substrateId: 'jta', resource: 'mana', amount: 40 });
        expect(gs.getCurrentMana()).toBe(140);
    });

    it('ignores zero / non-numeric delta amounts', () => {
        bus.publish(RESOURCE_DELTA_EVENT, { substrateId: 'jta', resource: 'mana', amount: 0 });
        bus.publish(RESOURCE_DELTA_EVENT, { substrateId: 'jta', resource: 'mana', amount: 'x' });
        expect(gs.getCurrentMana()).toBe(100);
    });

    it('drops events from undeclared substrates and unknown resources', () => {
        substrateRegistry.register({ id: 'noMana' });
        bus.publish(RESOURCE_DELTA_EVENT, { substrateId: 'noMana', resource: 'mana', amount: -30 });
        bus.publish(RESOURCE_DELTA_EVENT, { substrateId: 'ghost', resource: 'mana', amount: -30 });
        bus.publish(RESOURCE_DELTA_EVENT, { substrateId: 'jta', resource: 'gold', amount: -30 });
        bus.publish(RESOURCE_DELTA_EVENT, { resource: 'mana', amount: -30 });
        expect(gs.getCurrentMana()).toBe(100);
        expect(warnSpy).toHaveBeenCalledTimes(4);
    });

    it('routes bonus events into the accumulator, clamped at 0', () => {
        bus.publish(RESOURCE_BONUS_EVENT, { substrateId: 'jta', resource: 'mana', bonus: 30 });
        expect(gs.getMaxMana()).toBe(130);
        bus.publish(RESOURCE_BONUS_EVENT, { substrateId: 'jta', resource: 'mana', bonus: -5 });
        expect(gs.getMaxMana()).toBe(100);
        bus.publish(RESOURCE_BONUS_EVENT, { substrateId: 'jta', resource: 'mana', bonus: 'x' });
        expect(gs.getMaxMana()).toBe(100);
    });

    it('answers a reset request with a loop reset', () => {
        bus.publish(RESOURCE_RESET_EVENT, {
            substrateId: 'jta', resource: 'mana', hostResetCount: 0,
        });
        expect(gs.getLoopResetCount()).toBe(1);
        expect(dispatcher.published[0].data.fromReset).toBe(true);
    });

    it('suppresses the reset when one already covered it (race guard)', () => {
        gs.triggerLoopReset(); // host-side reset the bridge hasn't seen yet
        bus.publish(RESOURCE_RESET_EVENT, {
            substrateId: 'jta', resource: 'mana', hostResetCount: 0,
        });
        expect(gs.getLoopResetCount()).toBe(1); // unchanged — no double reset
    });

    it('resets when the bridge count is current or missing', () => {
        bus.publish(RESOURCE_RESET_EVENT, { substrateId: 'jta', resource: 'mana' });
        expect(gs.getLoopResetCount()).toBe(1);
        bus.publish(RESOURCE_RESET_EVENT, {
            substrateId: 'jta', resource: 'mana', hostResetCount: 1,
        });
        expect(gs.getLoopResetCount()).toBe(2);
    });
});
