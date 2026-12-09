/**
 * Tests for Manual mode action handling in loopState.
 *
 * Manual entries pause queue processing, auto-activate the substrate
 * panel, and wait for either a region change (advance past the manual
 * entry on matching exit; otherwise set _queuePausedUntilReset) or
 * mana-zero (trigger a loop reset).
 */
import {
    describe,
    it,
    expect,
    beforeEach,
    beforeAll,
    afterAll,
    vi,
} from 'vitest';
import {
    installRafShim,
    uninstallRafShim,
    makeWired,
    makeTicker,
    makeStubStateManager,
} from './testHarness.js';
import { LoopState } from './loopState.js';
import { GameState } from '../gameState/state.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';

beforeAll(installRafShim);
afterAll(uninstallRafShim);

// Functional eventBus stub — testHarness.makeBus is publish-only,
// but manual-mode wake handlers need real subscribe/fire behavior.
function makeFunctionalBus() {
    const subs = new Map();
    const events = [];
    return {
        events,
        subscribe: (name, cb) => {
            if (!subs.has(name)) subs.set(name, []);
            subs.get(name).push(cb);
            return () => {
                const list = subs.get(name);
                if (!list) return;
                const i = list.indexOf(cb);
                if (i !== -1) list.splice(i, 1);
            };
        },
        unsubscribe: (name, cb) => {
            const list = subs.get(name);
            if (!list) return;
            const i = list.indexOf(cb);
            if (i !== -1) list.splice(i, 1);
        },
        publish: (name, data) => {
            events.push({ name, data });
            (subs.get(name) ?? []).slice().forEach((cb) => cb(data));
        },
    };
}

function wireWithFunctionalBus({ startRegion = 'Menu' } = {}) {
    const bus = makeFunctionalBus();
    const gs = new GameState(bus);
    const loopState = new LoopState();
    const dispatcher = { publish: () => {}, publishToNextModule: () => {} };
    loopState.setDependencies({
        eventBus: bus,
        stateManager: makeStubStateManager(),
        dispatcher,
        gameState: {
            getState: () => gs,
            getPath: () => gs.getPath(),
            getCurrentRegion: () => gs.getCurrentRegion(),
            getCurrentMana: () => gs.getCurrentMana(),
            getMaxMana: () => gs.getMaxMana(),
            refillMana: () => gs.refillMana(),
            clearPath: () => gs.clearPath(),
            addLocationCheck: (l, r, sd) => gs.addLocationCheck(l, r, sd),
            addCustomAction: (a, p) => gs.addCustomAction(a, p),
            addManualAction: (r) => gs.addManualAction(r),
            removePathEntry: (idx) => gs.removePathEntry(idx),
            trimPath: (r, i) => gs.trimPath(r, i),
        },
    });
    gs.setStartRegions([startRegion]);
    gs.setCurrentRegion(startRegion);
    // This suite is about the LEGACY per-region Manual checkbox, so pin the
    // pre-M4 default: M4 flipped defaultBlockMode to 'record', which would
    // park every manual-capable block whether the checkbox is set or not.
    loopState.defaultBlockMode = 'playback';
    return { loopState, gs, bus, dispatcher };
}

describe('Manual mode — processFrame handling', () => {
    let loopState, gs, bus, dispatcher;
    let tick;

    beforeEach(() => {
        ({ loopState, gs, bus, dispatcher } = wireWithFunctionalBus());
        tick = makeTicker();
        // Register a fake substrate so the manual handler can resolve
        // a panel componentType for the test region. The auto-activate
        // publish is what we'll assert.
        try { centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getRegionInfo'); } catch { /* ignore */ }
        try { substrateRegistry.clear?.(); } catch { /* ignore */ }
        substrateRegistry.register?.({
            id: 'test_substrate',
            label: 'Test',
            panelComponentType: 'testSubstratePanel',
            loadRegionEvent: 'test:loadRegion',
        });
        centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', (region) => {
            if (region === 'manualRegion') {
                return { substrate: 'test_substrate', label: 'Test', manaEnabled: true };
            }
            return null;
        });
    });

    function setupManualQueue() {
        // Queue: regionMove(Menu→manualRegion), manual(manualRegion), regionMove(manualRegion→nextRegion)
        gs.updatePath('manualRegion', 'go', 'Menu');
        gs.addManualAction('manualRegion');
        gs.updatePath('nextRegion', 'exit', 'manualRegion');
        loopState.setLoopModeActive?.(true);
        loopState.startProcessing();
    }

    it('publishes ui:activatePanel for the substrate panel when a manual entry is reached', () => {
        setupManualQueue();
        // Skip to the manual action.
        loopState.currentActionIndex = 1;
        loopState.currentAction = loopState.getActionQueue()[1];
        loopState.isProcessing = true;
        const activatePublishes = [];
        const sub = bus.events?.length;
        const off = bus.subscribe('ui:activatePanel', (data) => {
            activatePublishes.push(data);
        });
        tick(loopState);
        off?.();
        expect(activatePublishes).toContainEqual({ panelId: 'testSubstratePanel', ensure: false });
    });

    it('stops processing on entering a manual entry (queue parks)', () => {
        setupManualQueue();
        loopState.currentActionIndex = 1;
        loopState.currentAction = loopState.getActionQueue()[1];
        loopState.isProcessing = true;
        tick(loopState);
        expect(loopState.isProcessing).toBe(false);
        expect(loopState._manualActionEntered).toBe(true);
    });

    it('publishes loopState:manualEntered with the expected next region', () => {
        setupManualQueue();
        loopState.currentActionIndex = 1;
        loopState.currentAction = loopState.getActionQueue()[1];
        loopState.isProcessing = true;
        const events = [];
        bus.subscribe('loopState:manualEntered', (data) => events.push(data));
        tick(loopState);
        expect(events).toHaveLength(1);
        expect(events[0]).toEqual({
            regionName: 'manualRegion',
            expectedNextRegion: 'nextRegion',
        });
    });

    it('advances past the manual entry on a matching regionChanged', () => {
        setupManualQueue();
        loopState.currentActionIndex = 1;
        loopState.currentAction = loopState.getActionQueue()[1];
        loopState.isProcessing = true;
        tick(loopState);
        // Player exits to the expected region.
        const resumeEvents = [];
        bus.subscribe('loopState:manualResumed', (data) => resumeEvents.push(data));
        bus.publish('gameState:regionChanged', { newRegion: 'nextRegion' });
        expect(resumeEvents).toEqual([{ targetRegion: 'nextRegion' }]);
        expect(loopState.currentActionIndex).toBe(2);
        expect(loopState._manualActionEntered).toBe(false);
        expect(loopState._queuePausedUntilReset).toBe(false);
    });

    it('ignores a resync regionChanged (a newly connected page told where the player is)', () => {
        setupManualQueue();
        loopState.currentActionIndex = 1;
        loopState.currentAction = loopState.getActionQueue()[1];
        loopState.isProcessing = true;
        tick(loopState);
        const entered = loopState._manualActionEntered;
        bus.publish('gameState:regionChanged', { newRegion: 'wrongRegion', oldRegion: null, resync: true });
        expect(loopState._queuePausedUntilReset).toBe(false);
        expect(loopState._manualActionEntered).toBe(entered);
    });

    it('sets _queuePausedUntilReset on mismatched regionChanged', () => {
        setupManualQueue();
        loopState.currentActionIndex = 1;
        loopState.currentAction = loopState.getActionQueue()[1];
        loopState.isProcessing = true;
        tick(loopState);
        const pausedEvents = [];
        bus.subscribe('loopState:queuePausedUntilReset', (data) => pausedEvents.push(data));
        bus.publish('gameState:regionChanged', { newRegion: 'wrongRegion' });
        expect(loopState._queuePausedUntilReset).toBe(true);
        expect(pausedEvents).toHaveLength(1);
        expect(pausedEvents[0]).toMatchObject({
            actualRegion: 'wrongRegion',
            expectedRegion: 'nextRegion',
            reason: 'manualWrongRegion',
        });
        // currentActionIndex did NOT advance.
        expect(loopState.currentActionIndex).toBe(1);
    });

    it('triggers a loop reset when mana hits zero during manual mode', () => {
        setupManualQueue();
        loopState.currentActionIndex = 1;
        loopState.currentAction = loopState.getActionQueue()[1];
        loopState.isProcessing = true;
        tick(loopState);
        // Drain mana to zero.
        gs.currentMana = 0;
        bus.publish('gameState:manaChanged', {});
        // Loop reset puts cursor back to 0.
        expect(loopState.currentActionIndex).toBe(0);
        // Mana refilled.
        expect(gs.currentMana).toBe(gs.maxMana);
    });

    it('_resetLoop clears _queuePausedUntilReset and _manualActionEntered', () => {
        setupManualQueue();
        loopState.currentActionIndex = 1;
        loopState.currentAction = loopState.getActionQueue()[1];
        loopState.isProcessing = true;
        tick(loopState);
        // Force the paused-until-reset state.
        bus.publish('gameState:regionChanged', { newRegion: 'wrongRegion' });
        expect(loopState._queuePausedUntilReset).toBe(true);

        loopState._resetLoop();

        expect(loopState._queuePausedUntilReset).toBe(false);
        expect(loopState._manualActionEntered).toBe(false);
    });

    it('_processFrame is a no-op while _queuePausedUntilReset is set', () => {
        setupManualQueue();
        loopState._queuePausedUntilReset = true;
        loopState.isProcessing = true;
        const beforeIndex = loopState.currentActionIndex;
        tick(loopState);
        expect(loopState.currentActionIndex).toBe(beforeIndex);
        expect(loopState.isProcessing).toBe(false);
    });

    it('wake handlers are no-ops when current action is not manual', () => {
        // Standard non-manual queue. The wake handlers should NOT
        // advance anything.
        gs.updatePath('manualRegion', 'go', 'Menu');
        gs.updatePath('nextRegion', 'exit', 'manualRegion');
        loopState.startProcessing();
        const before = {
            idx: loopState.currentActionIndex,
            paused: loopState._queuePausedUntilReset,
        };
        bus.publish('gameState:regionChanged', { newRegion: 'someRandomRegion' });
        bus.publish('gameState:manaChanged', {});
        expect(loopState.currentActionIndex).toBe(before.idx);
        expect(loopState._queuePausedUntilReset).toBe(before.paused);
    });
});

describe('Per-region manual mode (Manual checkbox)', () => {
    let loopState, gs, bus;
    let tick;

    beforeEach(() => {
        ({ loopState, gs, bus } = wireWithFunctionalBus());
        tick = makeTicker();
        try { centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getRegionInfo'); } catch { /* ignore */ }
        try { substrateRegistry.clear?.(); } catch { /* ignore */ }
        substrateRegistry.register?.({
            id: 'test_substrate',
            label: 'Test',
            panelComponentType: 'testSubstratePanel',
            loadRegionEvent: 'test:loadRegion',
            loopSupport: { queueActions: ['regionMove', 'locationCheck'], manual: true, customQueues: false },
        });
        centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', (region) => {
            if (region === 'manualRegion') {
                return { substrate: 'test_substrate', label: 'Test', manaEnabled: true };
            }
            return null;
        });
    });

    // Queue: regionMove(Menu→manualRegion) [0], locationCheck Loc A [1],
    // regionMove(manualRegion→nextRegion) [2]. The checkbox flags
    // manualRegion; the cursor is parked on the first in-region action.
    function setupManualRegionQueue() {
        gs.updatePath('manualRegion', 'go', 'Menu');
        gs.addLocationCheck('Loc A', 'manualRegion');
        gs.updatePath('nextRegion', 'exit', 'manualRegion');
        loopState.setManualRegion('manualRegion', true);
        loopState.currentActionIndex = 1;
        loopState.currentAction = loopState.getActionQueue()[1];
        loopState.isProcessing = true;
    }

    it('parks the queue and publishes manualEntered with manualRegion + expected exit', () => {
        setupManualRegionQueue();
        const entered = [];
        const activated = [];
        bus.subscribe('loopState:manualEntered', (data) => entered.push(data));
        bus.subscribe('ui:activatePanel', (data) => activated.push(data));
        tick(loopState);
        expect(loopState.isProcessing).toBe(false);
        expect(loopState._manualActionEntered).toBe(true);
        expect(loopState._manualRegionName).toBe('manualRegion');
        expect(entered).toEqual([{
            regionName: 'manualRegion',
            expectedNextRegion: 'nextRegion',
            manualRegion: true,
        }]);
        expect(activated).toContainEqual({ panelId: 'testSubstratePanel', ensure: false });
    });

    it('parks even when the cursor is on the leaving regionMove itself', () => {
        gs.updatePath('manualRegion', 'go', 'Menu');
        gs.updatePath('nextRegion', 'exit', 'manualRegion');
        loopState.setManualRegion('manualRegion', true);
        loopState.currentActionIndex = 1; // the move OUT of manualRegion
        loopState.currentAction = loopState.getActionQueue()[1];
        loopState.isProcessing = true;
        const entered = [];
        bus.subscribe('loopState:manualEntered', (data) => entered.push(data));
        tick(loopState);
        // Expected exit is the current action's own destination —
        // inclusive scan.
        expect(entered).toEqual([{
            regionName: 'manualRegion',
            expectedNextRegion: 'nextRegion',
            manualRegion: true,
        }]);
    });

    it('does not park on actions in unflagged regions', () => {
        gs.updatePath('manualRegion', 'go', 'Menu');
        gs.addLocationCheck('Loc A', 'manualRegion');
        // No setManualRegion call — checkbox off.
        loopState.currentActionIndex = 1;
        loopState.currentAction = loopState.getActionQueue()[1];
        loopState.isProcessing = true;
        tick(loopState);
        expect(loopState._manualRegionName).toBeNull();
        expect(loopState._manualActionEntered).toBe(false);
    });

    it('expected exit advances past the whole segment and marks it completed', () => {
        setupManualRegionQueue();
        tick(loopState);
        const resumed = [];
        bus.subscribe('loopState:manualResumed', (data) => resumed.push(data));
        bus.publish('gameState:regionChanged', { newRegion: 'nextRegion' });
        expect(resumed).toEqual([{ targetRegion: 'nextRegion' }]);
        // Cursor jumped past the locationCheck (1) AND the leaving move (2).
        expect(loopState.currentActionIndex).toBe(3);
        expect(loopState._manualRegionName).toBeNull();
        expect(loopState._manualActionEntered).toBe(false);
        // Both segment entries marked completed.
        expect(loopState.actionQueueManager.isCompleted(1)).toBe(true);
        expect(loopState.actionQueueManager.isCompleted(2)).toBe(true);
        expect(loopState._queuePausedUntilReset).toBe(false);
    });

    it('wrong exit sets _queuePausedUntilReset and keeps the cursor', () => {
        setupManualRegionQueue();
        tick(loopState);
        const paused = [];
        bus.subscribe('loopState:queuePausedUntilReset', (data) => paused.push(data));
        bus.publish('gameState:regionChanged', { newRegion: 'wrongRegion' });
        expect(loopState._queuePausedUntilReset).toBe(true);
        expect(loopState.currentActionIndex).toBe(1);
        expect(paused[0]).toMatchObject({
            actualRegion: 'wrongRegion',
            expectedRegion: 'nextRegion',
            reason: 'manualWrongRegion',
        });
    });

    it('noteLocationChecked marks the expected check completed (display)', () => {
        setupManualRegionQueue();
        tick(loopState);
        loopState.noteLocationChecked('Loc A');
        expect(loopState.actionQueueManager.isCompleted(1)).toBe(true);
        // The leaving move is NOT completed by a check.
        expect(loopState.actionQueueManager.isCompleted(2)).toBe(false);
    });

    it('noteLocationChecked ignores unexpected checks and is a no-op outside manual play', () => {
        setupManualRegionQueue();
        tick(loopState);
        loopState.noteLocationChecked('Some Other Loc');
        expect(loopState.actionQueueManager.isCompleted(1)).toBe(false);

        // Outside manual play (no active manual region) nothing happens.
        loopState._manualRegionName = null;
        loopState.noteLocationChecked('Loc A');
        expect(loopState.actionQueueManager.isCompleted(1)).toBe(false);
    });

    it('mana-zero during manual region play triggers a loop reset', () => {
        setupManualRegionQueue();
        tick(loopState);
        gs.currentMana = 0;
        bus.publish('gameState:manaChanged', {});
        expect(loopState.currentActionIndex).toBe(0);
        expect(gs.currentMana).toBe(gs.maxMana);
        expect(loopState._manualRegionName).toBeNull();
    });

    it('the checkbox survives a loop reset; matching resumes from the top', () => {
        setupManualRegionQueue();
        tick(loopState);
        bus.publish('gameState:regionChanged', { newRegion: 'wrongRegion' });
        expect(loopState._queuePausedUntilReset).toBe(true);

        loopState._resetLoop();

        expect(loopState._queuePausedUntilReset).toBe(false);
        expect(loopState._manualRegionName).toBeNull();
        expect(loopState.getManualRegion('manualRegion')).toBe(true);
    });

    it('resetForNewRules clears the checkbox states', () => {
        loopState.setManualRegion('manualRegion', true);
        loopState.resetForNewRules();
        expect(loopState.getManualRegion('manualRegion')).toBe(false);
    });

    it('manualRegionStates round-trips through serialization', () => {
        loopState.setManualRegion('manualRegion', true);
        const state = loopState.getSerializableState();
        expect(state.manualRegionStates).toEqual([['manualRegion', true]]);

        const fresh = wireWithFunctionalBus().loopState;
        fresh.loadFromSerializedState(state);
        expect(fresh.getManualRegion('manualRegion')).toBe(true);
    });

    it('_shouldDelegateCurrentAction is a pure capability predicate (M6)', () => {
        // Delegation requires a registry-declared delegation capability
        // (maze's sharing.mana.loopActionDelegation) + manaEnabled. Since M6
        // the predicate answers CAPABILITY only — whether delegation fires is
        // decided by block MODE in the frame dispatch, where the Bot branch is
        // its one initiator. (It used to carry a "not Manual" exclusion and be
        // called from a pre-dispatch tick, which delegated Record and Playback
        // blocks out from under their own mode; blockModes.test.js pins that
        // shadowing dead.)
        try { centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getRegionInfo'); } catch { /* ignore */ }
        centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', () => (
            { substrate: 'maze', label: 'Maze', manaEnabled: true }
        ));
        if (!substrateRegistry.has('maze')) {
            substrateRegistry.register({
                id: 'maze',
                sharing: { mana: { loopActionDelegation: true } },
            });
        }
        gs.updatePath('mazeRegion', 'go', 'Menu');
        gs.addLocationCheck('Loc M', 'mazeRegion');
        loopState.currentActionIndex = 1;
        loopState.currentAction = loopState.getActionQueue()[1];
        expect(loopState._shouldDelegateCurrentAction()).toBe(true);
        expect(loopState.regionSolver('mazeRegion')).toBe('delegation');
        // The legacy Manual checkbox no longer suppresses the predicate...
        loopState.setManualRegion('mazeRegion', true);
        expect(loopState._shouldDelegateCurrentAction()).toBe(true);
        // ...it suppresses the DISPATCH: a Manual block parks, and nothing is
        // ever handed to the substrate.
        loopState.isProcessing = true;
        makeTicker()(loopState);
        expect(loopState._delegatedAction).toBeNull();
        expect(loopState._manualRegionName).toBe('mazeRegion');
    });
});

describe('Manual mode — cost calculation', () => {
    let loopState, gs;
    beforeEach(() => {
        ({ loopState, gs } = makeWired());
    });

    it('manual entries cost 0 mana (no queue-side accrual)', () => {
        gs.addManualAction('Menu');
        const action = loopState.getActionQueue()[0];
        expect(loopState._calculateActionCost(action)).toBe(0);
    });

    it('customQueue entries cost 0 mana (substrate consumes during replay)', () => {
        gs.addCustomQueueAction('Menu', { recordedAt: 1 }, 'queue-name');
        const action = loopState.getActionQueue()[0];
        expect(loopState._calculateActionCost(action)).toBe(0);
    });
});

describe('Custom Queue — processFrame handling', () => {
    let loopState, gs, bus;
    let tick;
    const replayCalls = [];
    const FAKE_SUBSTRATE_ENTRY = {
        id: 'test_substrate',
        label: 'Test',
        panelComponentType: 'testSubstratePanel',
        loadRegionEvent: 'test:loadRegion',
        getPlaybackController: () => ({
            replayActions: (actions, opts) => {
                replayCalls.push({ actions, opts });
            },
        }),
    };

    beforeEach(() => {
        ({ loopState, gs, bus } = wireWithFunctionalBus());
        tick = makeTicker();
        replayCalls.length = 0;
        try { substrateRegistry.clear?.(); } catch { /* ignore */ }
        substrateRegistry.register?.(FAKE_SUBSTRATE_ENTRY);
        try { centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getRegionInfo'); } catch { /* ignore */ }
        centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', (region) => {
            if (region === 'cqRegion') {
                return { substrate: 'test_substrate', label: 'Test', manaEnabled: true };
            }
            return null;
        });
        // Seed loopState's cached rules data so the savedQueue lookup
        // can compute a rules-hash.
        bus.publish('stateManager:rawJsonDataLoaded', {
            rawJsonData: { regions: { 1: ['cqRegion'] } },
        });
    });

    function setupCustomQueueQueue() {
        // Pre-seed a saved queue for cqRegion via the savedQueueStore.
        const rulesHash = require('../shared/rulesHash.js').hashRulesData({ regions: { 1: ['cqRegion'] } });
        // Use a synchronous import indirection via the dynamic require
        // — vitest under node supports both.
        return rulesHash;
    }

    it('looks up the saved queue and dispatches replayActions on the substrate', async () => {
        const { saveQueue, _testOnly_clearAll } = await import('./savedQueueStore.js');
        const { hashRulesData, clearRulesHashCache } = await import('../shared/rulesHash.js');
        _testOnly_clearAll();
        clearRulesHashCache();
        const rulesHash = hashRulesData({ regions: { 1: ['cqRegion'] } });
        saveQueue(rulesHash, {
            regionName: 'cqRegion',
            substrate: 'test_substrate',
            arrivalExitId: 'entrance',
            departureExitId: 'north',
            actions: [{ actionType: 'move', actionId: 'N', substrate: 'maze', loops: 1 }, { actionType: 'move', actionId: 'E', substrate: 'maze', loops: 1 }],
            manaAtEntry: 100, manaAtExit: 90, manaMin: 88,
            locationsChecked: [], itemsPickedUp: [],
            recordedAt: 7777,
        });

        // Build a queue: regionMove(Menu→cqRegion), customQueue(cqRegion), regionMove(cqRegion→after)
        gs.updatePath('cqRegion', 'go', 'Menu');
        gs.addCustomQueueAction('cqRegion', { recordedAt: 7777 }, 'my saved queue');
        gs.updatePath('after', 'north', 'cqRegion');
        loopState.currentActionIndex = 1;
        loopState.currentAction = loopState.getActionQueue()[1];
        loopState.isProcessing = true;

        tick(loopState);

        expect(replayCalls).toHaveLength(1);
        expect(replayCalls[0].actions).toEqual([
            { actionType: 'move', actionId: 'N', substrate: 'maze', loops: 1 },
            { actionType: 'move', actionId: 'E', substrate: 'maze', loops: 1 },
        ]);
        expect(loopState._manualActionEntered).toBe(true);
        expect(loopState.isProcessing).toBe(false);
    });

    it('publishes manualEntered with customQueue metadata', async () => {
        const { saveQueue, _testOnly_clearAll } = await import('./savedQueueStore.js');
        const { hashRulesData, clearRulesHashCache } = await import('../shared/rulesHash.js');
        _testOnly_clearAll();
        clearRulesHashCache();
        const rulesHash = hashRulesData({ regions: { 1: ['cqRegion'] } });
        saveQueue(rulesHash, {
            regionName: 'cqRegion',
            substrate: 'test_substrate',
            arrivalExitId: 'entrance',
            departureExitId: 'n',
            actions: [{ actionType: 'wait', actionId: null, substrate: 'maze', loops: 1 }],
            manaAtEntry: 100, manaAtExit: 99, manaMin: 99,
            locationsChecked: [], itemsPickedUp: [],
            recordedAt: 9000,
        });

        gs.updatePath('cqRegion', 'go', 'Menu');
        gs.addCustomQueueAction('cqRegion', { recordedAt: 9000 }, 'queue9');
        gs.updatePath('after', 'n', 'cqRegion');
        loopState.currentActionIndex = 1;
        loopState.currentAction = loopState.getActionQueue()[1];
        loopState.isProcessing = true;

        const entered = [];
        bus.subscribe('loopState:manualEntered', (data) => entered.push(data));
        tick(loopState);

        expect(entered).toHaveLength(1);
        expect(entered[0]).toMatchObject({
            regionName: 'cqRegion',
            expectedNextRegion: 'after',
            customQueue: { queueName: 'queue9', recordedAt: 9000 },
        });
    });

    it('falls through to manual-mode banner when the saved queue is missing', async () => {
        const { _testOnly_clearAll } = await import('./savedQueueStore.js');
        const { clearRulesHashCache } = await import('../shared/rulesHash.js');
        _testOnly_clearAll();
        clearRulesHashCache();

        gs.updatePath('cqRegion', 'go', 'Menu');
        gs.addCustomQueueAction('cqRegion', { recordedAt: 12345 }, 'missing');
        gs.updatePath('after', 'n', 'cqRegion');
        loopState.currentActionIndex = 1;
        loopState.currentAction = loopState.getActionQueue()[1];
        loopState.isProcessing = true;

        tick(loopState);

        // No replay was dispatched (no saved queue exists).
        expect(replayCalls).toEqual([]);
        // Manual-mode flags are still set so the player can drive
        // and the same wake handlers fire on exit.
        expect(loopState._manualActionEntered).toBe(true);
        expect(loopState.isProcessing).toBe(false);
    });

    it('matching regionChanged advances past the customQueue entry', async () => {
        const { saveQueue, _testOnly_clearAll } = await import('./savedQueueStore.js');
        const { hashRulesData, clearRulesHashCache } = await import('../shared/rulesHash.js');
        _testOnly_clearAll();
        clearRulesHashCache();
        const rulesHash = hashRulesData({ regions: { 1: ['cqRegion'] } });
        saveQueue(rulesHash, {
            regionName: 'cqRegion', substrate: 'test_substrate',
            arrivalExitId: 'entrance', departureExitId: 'n',
            actions: [{ actionType: 'wait', actionId: null, substrate: 'maze', loops: 1 }],
            manaAtEntry: 100, manaAtExit: 99, manaMin: 99,
            locationsChecked: [], itemsPickedUp: [],
            recordedAt: 5,
        });

        gs.updatePath('cqRegion', 'go', 'Menu');
        gs.addCustomQueueAction('cqRegion', { recordedAt: 5 });
        gs.updatePath('after', 'n', 'cqRegion');
        loopState.currentActionIndex = 1;
        loopState.currentAction = loopState.getActionQueue()[1];
        loopState.isProcessing = true;
        tick(loopState);

        bus.publish('gameState:regionChanged', { newRegion: 'after' });
        expect(loopState.currentActionIndex).toBe(2);
        expect(loopState._manualActionEntered).toBe(false);
        expect(loopState._queuePausedUntilReset).toBe(false);
    });

    it('mismatched regionChanged sets _queuePausedUntilReset (same as manual mode)', async () => {
        const { saveQueue, _testOnly_clearAll } = await import('./savedQueueStore.js');
        const { hashRulesData, clearRulesHashCache } = await import('../shared/rulesHash.js');
        _testOnly_clearAll();
        clearRulesHashCache();
        const rulesHash = hashRulesData({ regions: { 1: ['cqRegion'] } });
        saveQueue(rulesHash, {
            regionName: 'cqRegion', substrate: 'test_substrate',
            arrivalExitId: 'entrance', departureExitId: 'n',
            actions: [{ actionType: 'wait', actionId: null, substrate: 'maze', loops: 1 }],
            manaAtEntry: 100, manaAtExit: 99, manaMin: 99,
            locationsChecked: [], itemsPickedUp: [],
            recordedAt: 5,
        });

        gs.updatePath('cqRegion', 'go', 'Menu');
        gs.addCustomQueueAction('cqRegion', { recordedAt: 5 });
        gs.updatePath('after', 'n', 'cqRegion');
        loopState.currentActionIndex = 1;
        loopState.currentAction = loopState.getActionQueue()[1];
        loopState.isProcessing = true;
        tick(loopState);

        bus.publish('gameState:regionChanged', { newRegion: 'wrongRegion' });
        expect(loopState._queuePausedUntilReset).toBe(true);
    });
});
