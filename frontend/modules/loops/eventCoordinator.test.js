/**
 * Tests for EventCoordinator — the routing layer between the eventBus
 * and LoopUI. Most handlers are gated by `loopUI.isLoopModeActive`;
 * the value of these tests is catching wiring regressions (handler
 * names, gate conditions, downstream method calls).
 *
 * Out of scope here:
 *  - _handleSetLoopMode (touches centralRegistry + the async cost-gen
 *    chain; too tangled for a unit test).
 *  - _enableDiscoveryForLoopMode / _restoreDiscoverySettings (depend
 *    on the real settingsManager singleton).
 *  - The `window.requestAnimationFrame` branch in _handleProgressUpdated
 *    (DOM-ish; we cover the data-routing parts only).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EventCoordinator } from './eventCoordinator.js';
import { planOf, PRESS_LIMIT_MS, MENU_LIMIT_MS } from './redrawHold.js';

function makeBus() {
  const subs = new Map(); // eventName -> Set<handler>
  const calls = [];
  return {
    subs,
    calls,
    subscribe(eventName, handler) {
      if (!subs.has(eventName)) subs.set(eventName, new Set());
      subs.get(eventName).add(handler);
      calls.push({ method: 'subscribe', eventName });
      return () => {
        subs.get(eventName)?.delete(handler);
        calls.push({ method: 'unsubscribe', eventName });
      };
    },
    publish(eventName, data) {
      const handlers = subs.get(eventName);
      if (handlers) handlers.forEach(h => h(data));
    },
  };
}

function makeStubLoopUI({ isLoopModeActive = true, isProcessing = false, autoRemoveCompleted = false, autoRestartQueue = false, gameSpeed = 100 } = {}) {
  const calls = [];
  const trackedQuerySelector = (sel) => {
    // Return generic stub elements for any selector the coordinator queries.
    return { value: '', checked: false, offsetWidth: 0 };
  };
  const loopState = {
    isProcessing,
    autoRemoveCompleted,
    autoRestartQueue,
    isPaused: false,
    gameSpeed,
    currentActionIndex: 0,
    _processingState: 'idle',
    getProcessingState() { return this._processingState; },
    getActionQueue: () => [],
    resumeProcessing() { calls.push({ method: 'loopState.resumeProcessing' }); },
    removeCompletedActions() { calls.push({ method: 'loopState.removeCompletedActions' }); },
    disableRepeatForExploredRegions() { calls.push({ method: 'loopState.disableRepeatForExploredRegions' }); },
  };
  return {
    calls,
    loopState,
    isLoopModeActive,
    isDiscoveryModeActive: false,
    discoverySettings: {},
    expansionState: {
      expandedRegions: new Set(),
      setRegionExpanded(name, expanded, instance) { calls.push({ method: 'expansionState.setRegionExpanded', name, expanded, instance }); },
    },
    regionsInQueue: new Set(),
    rootElement: { querySelector: trackedQuerySelector },
    pickInitialExpandedRegion() { calls.push({ method: 'pickInitialExpandedRegion' }); return { name: 'Forest', instance: 1 }; },
    getLoopState() { return this.loopState; },
    getPanelManager() { return null; },
    toggleLoopMode() { calls.push({ method: 'toggleLoopMode' }); },
    renderLoopPanel() { calls.push({ method: 'renderLoopPanel' }); },
    _updateManaDisplay(c, m) { calls.push({ method: '_updateManaDisplay', c, m }); },
    _updateRegionXPDisplay(r) { calls.push({ method: '_updateRegionXPDisplay', r }); },
    _updateLoopStats() { calls.push({ method: '_updateLoopStats' }); },
    _updatePauseButtonState(isPaused, processingState) { calls.push({ method: '_updatePauseButtonState', isPaused, processingState }); },
    _updateRegionsInQueue(q) { calls.push({ method: '_updateRegionsInQueue', queueLen: q?.length }); },
    _updateActionProgress(a) { calls.push({ method: '_updateActionProgress', id: a?.id }); },
    _updateCurrentActionDisplay(a) { calls.push({ method: '_updateCurrentActionDisplay', id: a?.id }); },
    _handleLoopReset(d) { calls.push({ method: '_handleLoopReset', data: d }); },
  };
}

describe('EventCoordinator — subscription lifecycle', () => {
  let bus, loopUI, coord;
  beforeEach(() => {
    bus = makeBus();
    loopUI = makeStubLoopUI();
    coord = new EventCoordinator(bus, loopUI);
  });

  it('subscribeToEvents registers all expected event names', () => {
    coord.subscribeToEvents();
    const expected = [
      'gameState:manaChanged',
      'gameState:xpChanged',
      'loopState:pauseStateChanged',
      'loopState:queueUpdated',
      'loopState:autoRestartChanged',
      'loopState:progressUpdated',
      'loopState:actionCompleted',
      'loopState:newActionStarted',
      'loopState:queueCompleted',
      'stateManager:ready',
      'stateManager:snapshotUpdated',
      'stateManager:rulesLoaded',
      'costDataManager:cleared',
      'discovery:locationDiscovered',
      'discovery:exitDiscovered',
      'discovery:regionDiscovered',
      'discovery:changed',
      'discovery:modeChanged',
      'discovery:settingsChanged',
      'loopState:loopReset',
      'loopState:stateLoaded',
      'loopState:exploreActionRepeated',
      'loops:setLoopMode',
      'gameState:pathUpdated',
      'loopState:queueLeftPlan',
      'substrate:itemsChanged',
      'loops:actionRefused',
      // sdc-waiting-screen-3: the waiting state set / cleared
      'client:slotRulesPending',
      'client:slotRulesPendingCleared',
    ];
    for (const name of expected) {
      expect(bus.subs.has(name)).toBe(true);
    }
    expect(coord._subs.size()).toBe(expected.length);
  });

  it('subscribeToEvents called twice is a no-op (no duplicate subscriptions)', () => {
    coord.subscribeToEvents();
    const firstCount = coord._subs.size();
    coord.subscribeToEvents();
    expect(coord._subs.size()).toBe(firstCount);
  });

  it('unsubscribeAll calls every recorded unsubscribe and clears the list', () => {
    coord.subscribeToEvents();
    const subscribedCount = coord._subs.size();
    coord.unsubscribeAll();
    const unsubCalls = bus.calls.filter(c => c.method === 'unsubscribe');
    expect(unsubCalls.length).toBe(subscribedCount);
    expect(coord._subs.size()).toBe(0);
  });
});

describe('EventCoordinator — gating by isLoopModeActive', () => {
  function setup(isLoopModeActive) {
    const bus = makeBus();
    const loopUI = makeStubLoopUI({ isLoopModeActive });
    const coord = new EventCoordinator(bus, loopUI);
    coord.subscribeToEvents();
    return { bus, loopUI, coord };
  }

  it('mana-changed does NOT update display when loop mode is off', () => {
    const { bus, loopUI } = setup(false);
    bus.publish('gameState:manaChanged', { current: 50, max: 100 });
    expect(loopUI.calls.find(c => c.method === '_updateManaDisplay')).toBeUndefined();
  });

  it('mana-changed updates display when loop mode is on', () => {
    const { bus, loopUI } = setup(true);
    bus.publish('gameState:manaChanged', { current: 50, max: 100 });
    expect(loopUI.calls.find(c => c.method === '_updateManaDisplay')).toMatchObject({ c: 50, m: 100 });
  });

  it('xp-changed updates region XP + loop stats when active', () => {
    const { bus, loopUI } = setup(true);
    bus.publish('gameState:xpChanged', { regionName: 'Forest', xpData: { level: 1 } });
    const regionUpdate = loopUI.calls.find(c => c.method === '_updateRegionXPDisplay');
    const statsUpdate = loopUI.calls.find(c => c.method === '_updateLoopStats');
    expect(regionUpdate?.r).toBe('Forest');
    expect(statsUpdate).toBeDefined();
  });

  it('pause-state-changed forwards to _updatePauseButtonState with both args', () => {
    const { bus, loopUI } = setup(true);
    bus.publish('loopState:pauseStateChanged', { isPaused: true, processingState: 'paused' });
    const call = loopUI.calls.find(c => c.method === '_updatePauseButtonState');
    expect(call).toMatchObject({ isPaused: true, processingState: 'paused' });
  });
});

describe('EventCoordinator — _handleQueueUpdated and _handlePathUpdated', () => {
  it('queueUpdated re-renders + refreshes Step button + updates queue regions', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI();
    new EventCoordinator(bus, loopUI).subscribeToEvents();
    bus.publish('loopState:queueUpdated', { queue: [{ id: 'a' }, { id: 'b' }] });
    expect(loopUI.calls.find(c => c.method === '_updateRegionsInQueue')).toMatchObject({ queueLen: 2 });
    expect(loopUI.calls.find(c => c.method === 'renderLoopPanel')).toBeDefined();
    expect(loopUI.calls.find(c => c.method === '_updatePauseButtonState')).toBeDefined();
  });

  it('pathUpdated calls resumeProcessing when state is "waiting" with new actions', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI();
    loopUI.loopState._processingState = 'waiting';
    loopUI.loopState.currentActionIndex = 0;
    loopUI.loopState.getActionQueue = () => [{ id: 'a' }, { id: 'b' }];
    new EventCoordinator(bus, loopUI).subscribeToEvents();
    bus.publish('gameState:pathUpdated', {});

    expect(loopUI.calls.find(c => c.method === 'loopState.resumeProcessing')).toBeDefined();
    // Early-returned before re-rendering to let resumeProcessing fire its own UI update.
    expect(loopUI.calls.find(c => c.method === 'renderLoopPanel')).toBeUndefined();
  });

  it('pathUpdated re-renders and refreshes Step button when NOT in waiting state', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI();
    loopUI.loopState._processingState = 'idle';
    new EventCoordinator(bus, loopUI).subscribeToEvents();
    bus.publish('gameState:pathUpdated', {});

    expect(loopUI.calls.find(c => c.method === 'loopState.resumeProcessing')).toBeUndefined();
    expect(loopUI.calls.find(c => c.method === 'renderLoopPanel')).toBeDefined();
    expect(loopUI.calls.find(c => c.method === '_updatePauseButtonState')).toBeDefined();
  });

  it('pathUpdated does NOTHING when loop mode is off', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI({ isLoopModeActive: false });
    new EventCoordinator(bus, loopUI).subscribeToEvents();
    bus.publish('gameState:pathUpdated', {});
    expect(loopUI.calls).toEqual([]);
  });

  it('pathUpdated in waiting with queueLen <= currentActionIndex → no auto-resume (gate)', () => {
    // Documents the queueLen > currentActionIndex gate in
    // _handlePathUpdated: a pathUpdated event in 'waiting' state
    // with no actions appended past the current index does not
    // resume — only the re-render path runs.
    const bus = makeBus();
    const loopUI = makeStubLoopUI();
    loopUI.loopState._processingState = 'waiting';
    loopUI.loopState.currentActionIndex = 2;
    loopUI.loopState.getActionQueue = () => [{ id: 'a' }, { id: 'b' }]; // length 2, idx 2 → no work past
    new EventCoordinator(bus, loopUI).subscribeToEvents();
    bus.publish('gameState:pathUpdated', {});

    expect(loopUI.calls.find(c => c.method === 'loopState.resumeProcessing')).toBeUndefined();
    // Still re-renders (falls through to the non-waiting code path).
    expect(loopUI.calls.find(c => c.method === 'renderLoopPanel')).toBeDefined();
  });

  it('pathUpdated auto-resume preserves currentActionIndex (uses resumeProcessing, not startProcessing)', () => {
    // The doc claims auto-resume picks up at the newly appended
    // action, not at index 0. The mechanism is that
    // _handlePathUpdated calls resumeProcessing() (preserves the
    // index), not startProcessing() (which would reset to 0).
    // This test pins that wiring choice.
    const bus = makeBus();
    const loopUI = makeStubLoopUI();
    let startCalled = 0;
    loopUI.loopState._processingState = 'waiting';
    loopUI.loopState.currentActionIndex = 1;
    loopUI.loopState.getActionQueue = () => [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    loopUI.loopState.startProcessing = () => { startCalled++; };
    new EventCoordinator(bus, loopUI).subscribeToEvents();
    bus.publish('gameState:pathUpdated', {});

    expect(loopUI.calls.find(c => c.method === 'loopState.resumeProcessing')).toBeDefined();
    expect(startCalled).toBe(0);
  });
});

describe('EventCoordinator — progress / action / queue events', () => {
  it('progressUpdated does NOTHING when loopState is not processing', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI({ isProcessing: false });
    new EventCoordinator(bus, loopUI).subscribeToEvents();
    bus.publish('loopState:progressUpdated', { action: { id: 'a' }, mana: { current: 50, max: 100 } });
    expect(loopUI.calls.find(c => c.method === '_updateActionProgress')).toBeUndefined();
    expect(loopUI.calls.find(c => c.method === '_updateManaDisplay')).toBeUndefined();
  });

  it('progressUpdated updates mana even when no action is provided (data.action falsy)', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI({ isProcessing: true });
    // _handleProgressUpdated calls window.requestAnimationFrame ONLY in the
    // data.action branch — providing only mana avoids any DOM dependency.
    new EventCoordinator(bus, loopUI).subscribeToEvents();
    bus.publish('loopState:progressUpdated', { mana: { current: 30, max: 100 } });
    expect(loopUI.calls.find(c => c.method === '_updateManaDisplay')).toMatchObject({ c: 30, m: 100 });
    expect(loopUI.calls.find(c => c.method === '_updateActionProgress')).toBeUndefined();
  });

  it('actionCompleted refreshes loop stats and re-renders', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI();
    new EventCoordinator(bus, loopUI).subscribeToEvents();
    bus.publish('loopState:actionCompleted', { action: { id: 'a' } });
    expect(loopUI.calls.find(c => c.method === '_updateLoopStats')).toBeDefined();
    expect(loopUI.calls.find(c => c.method === 'renderLoopPanel')).toBeDefined();
  });

  it('newActionStarted updates the current action display only when data.action is set', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI();
    new EventCoordinator(bus, loopUI).subscribeToEvents();
    bus.publish('loopState:newActionStarted', { action: { id: 'a' } });
    expect(loopUI.calls.find(c => c.method === '_updateCurrentActionDisplay')).toMatchObject({ id: 'a' });

    loopUI.calls.length = 0;
    bus.publish('loopState:newActionStarted', { action: null });
    expect(loopUI.calls.find(c => c.method === '_updateCurrentActionDisplay')).toBeUndefined();
  });

  it('queueCompleted runs auto-remove when autoRemoveCompleted is on, then re-renders', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI({ autoRemoveCompleted: true });
    new EventCoordinator(bus, loopUI).subscribeToEvents();
    bus.publish('loopState:queueCompleted', {});
    expect(loopUI.calls.find(c => c.method === 'loopState.removeCompletedActions')).toBeDefined();
    expect(loopUI.calls.find(c => c.method === 'renderLoopPanel')).toBeDefined();
  });

  it('queueCompleted with autoRemoveCompleted=false does NOT call removeCompletedActions', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI({ autoRemoveCompleted: false });
    new EventCoordinator(bus, loopUI).subscribeToEvents();
    bus.publish('loopState:queueCompleted', {});
    expect(loopUI.calls.find(c => c.method === 'loopState.removeCompletedActions')).toBeUndefined();
  });
});

describe('EventCoordinator — stateManager events', () => {
  it('stateManager:ready expands initial region when expansion is empty', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI();
    const coord = new EventCoordinator(bus, loopUI);
    coord.subscribeToEvents();
    bus.publish('stateManager:ready', {});

    expect(coord._stateManagerReady).toBe(true);
    const expandCall = loopUI.calls.find(c => c.method === 'expansionState.setRegionExpanded');
    expect(expandCall).toMatchObject({ name: 'Forest', expanded: true, instance: 1 });
    expect(loopUI.calls.find(c => c.method === 'renderLoopPanel')).toBeDefined();
  });

  it('stateManager:ready does NOT pick a region when one is already expanded', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI();
    loopUI.expansionState.expandedRegions.add('Forest#1');
    new EventCoordinator(bus, loopUI).subscribeToEvents();
    bus.publish('stateManager:ready', {});
    expect(loopUI.calls.find(c => c.method === 'pickInitialExpandedRegion')).toBeUndefined();
    expect(loopUI.calls.find(c => c.method === 'expansionState.setRegionExpanded')).toBeUndefined();
  });

  it('snapshotUpdated re-renders, and runs auto-remove when enabled', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI({ autoRemoveCompleted: true });
    new EventCoordinator(bus, loopUI).subscribeToEvents();
    bus.publish('stateManager:snapshotUpdated', {});
    expect(loopUI.calls.find(c => c.method === 'loopState.removeCompletedActions')).toBeDefined();
    expect(loopUI.calls.find(c => c.method === 'renderLoopPanel')).toBeDefined();
  });

  it('cleared costs re-render the panel with loop mode off (the Generate Costs prompt is owed then)', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI();
    loopUI.isLoopModeActive = false;
    new EventCoordinator(bus, loopUI).subscribeToEvents();
    bus.publish('costDataManager:cleared', {});
    expect(loopUI.calls.find(c => c.method === 'renderLoopPanel')).toBeDefined();
  });

  it('rulesLoaded re-renders the loop panel', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI();
    new EventCoordinator(bus, loopUI).subscribeToEvents();
    bus.publish('stateManager:rulesLoaded', {});
    expect(loopUI.calls.find(c => c.method === 'renderLoopPanel')).toBeDefined();
  });
});

describe('EventCoordinator — discovery events', () => {
  it('discovery:changed triggers auto-remove + repeat disable when enabled', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI({ autoRemoveCompleted: true });
    new EventCoordinator(bus, loopUI).subscribeToEvents();
    bus.publish('discovery:changed', {});
    expect(loopUI.calls.find(c => c.method === 'loopState.disableRepeatForExploredRegions')).toBeDefined();
    expect(loopUI.calls.find(c => c.method === 'loopState.removeCompletedActions')).toBeDefined();
    expect(loopUI.calls.find(c => c.method === 'renderLoopPanel')).toBeDefined();
  });

  it('all four discovery channels route through the same handler', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI();
    new EventCoordinator(bus, loopUI).subscribeToEvents();
    for (const ch of ['discovery:locationDiscovered', 'discovery:exitDiscovered', 'discovery:regionDiscovered', 'discovery:changed']) {
      loopUI.calls.length = 0;
      bus.publish(ch, {});
      expect(loopUI.calls.find(c => c.method === 'renderLoopPanel')).toBeDefined();
    }
  });

  it('discovery:modeChanged updates isDiscoveryModeActive flag and re-renders', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI();
    new EventCoordinator(bus, loopUI).subscribeToEvents();
    bus.publish('discovery:modeChanged', { active: true });
    expect(loopUI.isDiscoveryModeActive).toBe(true);
    expect(loopUI.calls.find(c => c.method === 'renderLoopPanel')).toBeDefined();
  });

  it('discovery:settingsChanged copies settings keys onto loopUI.discoverySettings', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI();
    new EventCoordinator(bus, loopUI).subscribeToEvents();
    bus.publish('discovery:settingsChanged', {
      settings: {
        undiscoveredDisplay: 'placeholder',
        clickDiscoversLocation: false,
        clickDiscoversRegion: true,
        disableLocationCheckUI: true,
        showUndiscoveredDetails: true,
        showUndiscoveredRegionNames: true,
        enableDiscoveryMode: true,
      },
    });
    expect(loopUI.discoverySettings).toMatchObject({
      undiscoveredDisplay: 'placeholder',
      clickDiscoversLocation: false,
      clickDiscoversRegion: true,
      disableLocationCheckUI: true,
      showUndiscoveredDetails: true,
      showUndiscoveredRegionNames: true,
    });
    expect(loopUI.isDiscoveryModeActive).toBe(true);
  });
});

describe('EventCoordinator — loop-state lifecycle events', () => {
  it('loopState:loopReset forwards mana data to _updateManaDisplay', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI();
    new EventCoordinator(bus, loopUI).subscribeToEvents();
    bus.publish('loopState:loopReset', { mana: { current: 100, max: 100 } });
    expect(loopUI.calls.find(c => c.method === '_handleLoopReset')).toBeDefined();
    expect(loopUI.calls.find(c => c.method === '_updateManaDisplay')).toMatchObject({ c: 100, m: 100 });
  });

  it('loopState:exploreActionRepeated adds region to regionsInQueue and re-renders', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI();
    new EventCoordinator(bus, loopUI).subscribeToEvents();
    bus.publish('loopState:exploreActionRepeated', { regionName: 'NewRegion' });
    expect(loopUI.regionsInQueue.has('NewRegion')).toBe(true);
    expect(loopUI.calls.find(c => c.method === 'renderLoopPanel')).toBeDefined();
  });

  it('loopState:stateLoaded re-renders and forwards isPaused to pause button', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI();
    loopUI.loopState.isPaused = true;
    new EventCoordinator(bus, loopUI).subscribeToEvents();
    bus.publish('loopState:stateLoaded', {});
    expect(loopUI.calls.find(c => c.method === 'renderLoopPanel')).toBeDefined();
    expect(loopUI.calls.find(c => c.method === '_updatePauseButtonState')).toMatchObject({ isPaused: true });
  });

  it('loopState:autoRestartChanged updates the checkbox when present', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI();
    // Make querySelector return a writable checkbox so we can verify mutation.
    const checkbox = { checked: false };
    loopUI.rootElement = {
      querySelector: (sel) => sel === '#loop-ui-toggle-auto-restart' ? checkbox : null,
    };
    new EventCoordinator(bus, loopUI).subscribeToEvents();
    bus.publish('loopState:autoRestartChanged', { autoRestart: true });
    expect(checkbox.checked).toBe(true);
  });
});

describe('EventCoordinator — render coalescing', () => {
  // renderLoopPanel wipes and rebuilds the whole panel, and location rows
  // get fresh listeners each rebuild — at frame rate that put mousedown and
  // mouseup on different elements and swallowed the user's clicks. The
  // render sites on the hot path therefore schedule one render per frame.
  //
  // In node there is no `window`, so _scheduleRender renders synchronously
  // (which is what every other test in this file relies on). These tests
  // install a fake window so the COALESCING branch is actually exercised.
  let frames;
  function installFakeRaf() {
    frames = [];
    globalThis.window = {
      requestAnimationFrame(cb) {
        frames.push(cb);
        return frames.length; // 1-based id, never 0
      },
      cancelAnimationFrame(id) {
        frames[id - 1] = null;
      },
    };
  }
  function runFrame() {
    const pending = frames;
    frames = [];
    globalThis.window.requestAnimationFrame = (cb) => {
      frames.push(cb);
      return frames.length;
    };
    pending.forEach(cb => cb && cb());
  }
  beforeEach(installFakeRaf);
  afterEach(() => { delete globalThis.window; });

  it('a burst of actionCompleted events produces ONE render, on the next frame', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI();
    new EventCoordinator(bus, loopUI).subscribeToEvents();

    for (let i = 0; i < 5; i++) bus.publish('loopState:actionCompleted', { action: { id: `a${i}` } });
    // Nothing rendered yet — the render is queued, not run.
    expect(loopUI.calls.filter(c => c.method === 'renderLoopPanel').length).toBe(0);
    // …but the per-event work that is NOT a render still happened 5x.
    expect(loopUI.calls.filter(c => c.method === '_updateLoopStats').length).toBe(5);

    runFrame();
    expect(loopUI.calls.filter(c => c.method === 'renderLoopPanel').length).toBe(1);
  });

  it('the next burst schedules a fresh render (the flag is not sticky)', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI();
    new EventCoordinator(bus, loopUI).subscribeToEvents();

    bus.publish('loopState:actionCompleted', { action: { id: 'a' } });
    runFrame();
    bus.publish('loopState:actionCompleted', { action: { id: 'b' } });
    runFrame();
    expect(loopUI.calls.filter(c => c.method === 'renderLoopPanel').length).toBe(2);
  });

  it('the coalesced render refreshes the control buttons after rendering', () => {
    // renderLoopPanel rewrites the status line from the current action, so
    // the button/status refresh that used to follow these renders inline
    // has to run AFTER the render, not before it.
    const bus = makeBus();
    const loopUI = makeStubLoopUI();
    new EventCoordinator(bus, loopUI).subscribeToEvents();

    bus.publish('gameState:pathUpdated', {});
    runFrame();
    const order = loopUI.calls.map(c => c.method);
    expect(order.indexOf('renderLoopPanel')).toBeGreaterThanOrEqual(0);
    expect(order.indexOf('_updatePauseButtonState')).toBeGreaterThan(order.indexOf('renderLoopPanel'));
  });

  it('a render scheduled right before teardown does not fire on the dead panel', () => {
    const bus = makeBus();
    const loopUI = makeStubLoopUI();
    const coord = new EventCoordinator(bus, loopUI);
    coord.subscribeToEvents();

    bus.publish('loopState:actionCompleted', { action: { id: 'a' } });
    coord.unsubscribeAll();
    runFrame();
    expect(loopUI.calls.find(c => c.method === 'renderLoopPanel')).toBeUndefined();
    expect(coord._renderFrameId).toBe(null);
  });
});

// ⚖ the maintainer 2026-12-25, 40ff979b: a menu stays open and no click is lost while the queue runs.
describe('EventCoordinator — a redraw waits while the player presses or has a menu open', () => {
  let area, win, open, plan, loopUI, bus, coord;
  const draws = () => loopUI.calls.filter((c) => c.method === 'renderLoopPanel').length;
  const progress = () => bus.publish('loopState:actionCompleted', { action: { id: 'a' } });
  const fire = (target, type, over = {}) => target.dispatchEvent(Object.assign(new Event(type), over));
  /** A press on something inside the list. */
  const press = (over) => {
    const e = Object.assign(new Event('pointerdown'), { button: 0 });
    Object.defineProperty(e, 'target', { value: { closest: () => null }, ...over });
    area.dispatchEvent(e);
  };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    [area, win, open] = [new EventTarget(), new EventTarget(), null];
    area.querySelector = (selector) => { expect(selector).toBe('select:open'); return open; };
    area.contains = () => true;
    // Frames run by the clock, 16 ms each.
    Object.assign(win, { requestAnimationFrame: (cb) => setTimeout(cb, 16), cancelAnimationFrame: (id) => clearTimeout(id) });
    globalThis.window = win;
    plan = [{ id: 'action-0', pathIndex: 0, progress: 0, completed: false }, { id: 'action-1', pathIndex: 1, progress: 0, completed: false }];
    loopUI = makeStubLoopUI();
    Object.assign(loopUI, {
      loopRegionsArea: area,
      getActionQueue: () => plan,
      renderLoopPanel() { this.calls.push({ method: 'renderLoopPanel' }); this.drawnPlan = planOf(plan); },
    });
    bus = makeBus();
    coord = new EventCoordinator(bus, loopUI);
    coord.subscribeToEvents();
    progress();
    vi.advanceTimersByTime(20);
    loopUI.calls.length = 0;
  });
  afterEach(() => { coord.unsubscribeAll(); vi.useRealTimers(); delete globalThis.window; });

  it('nobody touches the panel: drawn in the next frame', () => {
    progress();
    vi.advanceTimersByTime(16);
    expect(draws()).toBe(1);
  });

  it('a press holds every redraw; after it one is made, with the newest state', () => {
    press();
    for (let i = 0; i < 9; i++) { progress(); vi.advanceTimersByTime(100); }
    expect(draws()).toBe(0);
    expect(loopUI.calls.some((c) => c.method === '_updatePauseButtonState')).toBe(true); // the controls above the list go on
    fire(win, 'pointerup');
    vi.advanceTimersByTime(200);
    expect(draws()).toBe(1);
    vi.advanceTimersByTime(2000);
    expect(draws()).toBe(1);
  });

  it('a press that begins after the redraw was asked for, before its frame, holds it too', () => {
    progress();
    press();
    vi.advanceTimersByTime(500);
    expect(draws()).toBe(0);
  });

  it('at the release the redraw leaves time for the click, which a finger gives a moment later', () => {
    press();
    progress();
    vi.advanceTimersByTime(100); // the next try falls into the moment after the release
    fire(win, 'pointerup');
    vi.advanceTimersByTime(40);
    expect(draws()).toBe(0);
    vi.advanceTimersByTime(200);
    expect(draws()).toBe(1);
  });

  it('a cancelled press (the finger scrolls) and one whose end is never told do not hold for good', () => {
    press();
    progress();
    fire(win, 'pointercancel');
    vi.advanceTimersByTime(250);
    expect(draws()).toBe(1);
    press();
    progress();
    vi.advanceTimersByTime(PRESS_LIMIT_MS - 100);
    expect(draws()).toBe(1);
    vi.advanceTimersByTime(300);
    expect(draws()).toBe(2);
  });

  it("the list's own scrollbar and the other mouse buttons hold nothing", () => {
    fire(area, 'pointerdown', { button: 0 });
    progress();
    vi.advanceTimersByTime(20);
    expect(draws()).toBe(1);
    const e = Object.assign(new Event('pointerdown'), { button: 2 });
    Object.defineProperty(e, 'target', { value: { closest: () => null } });
    area.dispatchEvent(e);
    progress();
    vi.advanceTimersByTime(20);
    expect(draws()).toBe(2);
  });

  it('an open menu holds as long as it is open; chosen or not, nothing more touched, the panel goes on drawing', () => {
    open = {};
    progress();
    vi.advanceTimersByTime(60000);
    expect(draws()).toBe(0);
    open = null; // closed; the select keeps the focus, which is not asked for
    vi.advanceTimersByTime(120);
    expect(draws()).toBe(1);
    progress();
    vi.advanceTimersByTime(20);
    expect(draws()).toBe(2);
  });

  it('a redraw at once that takes the open menu away ends the hold', () => {
    open = {};
    progress();
    vi.advanceTimersByTime(20);
    open = null; // its select has gone with the old blocks
    loopUI.renderLoopPanel();
    progress();
    vi.advanceTimersByTime(120);
    expect(draws()).toBe(2);
  });

  it('a browser that cannot say whether a menu is open: held after the press on it, until the choice or for a while', () => {
    area.querySelector = () => { throw new SyntaxError(':open'); };
    const select = { closest: () => select };
    const pressMenu = () => { press({ value: select }); fire(win, 'pointerup'); progress(); };
    pressMenu();
    vi.advanceTimersByTime(3000);
    expect(draws()).toBe(0);
    fire(area, 'change');
    vi.advanceTimersByTime(120);
    expect(draws()).toBe(1);
    pressMenu();
    vi.advanceTimersByTime(MENU_LIMIT_MS + 200);
    expect(draws()).toBe(2);
    pressMenu();
    area.contains = () => false; // replaced meanwhile
    vi.advanceTimersByTime(200);
    expect(draws()).toBe(3);
  });

  it('entries that went, came or changed place are drawn at once: a pressed ✕ never stands for another entry', () => {
    press();
    plan = plan.map((e) => ({ ...e, progress: 50, completed: true }));
    progress();
    vi.advanceTimersByTime(300);
    expect(draws()).toBe(0); // only how far they are
    plan = [{ ...plan[1], id: 'action-0', pathIndex: 0 }];
    progress();
    vi.advanceTimersByTime(16);
    expect(draws()).toBe(1);
    plan = [...plan, { id: 'action-1', pathIndex: 1 }];
    progress();
    vi.advanceTimersByTime(16);
    expect(draws()).toBe(2);
  });

  describe('a game tells, after the panel was drawn, what its bag will hold when the next loop begins', () => {
    let running;
    const tells = (n, over = { kept: { Food: n } }) => { bus.publish('substrate:itemsChanged', { substrateId: 'game', ...over }); vi.advanceTimersByTime(20); };
    /** The new loop: its rows are drawn in the next frame, and the game tells its amount 16 ms later. */
    const newLoop = (n) => { bus.publish('loopState:queueUpdated', { queue: plan }); vi.advanceTimersByTime(16); expect(draws()).toBe(1); tells(n); };
    beforeEach(() => {
      running = false;
      loopUI.loopState.isLoopRunning = () => running;
      loopUI.loopBlockBuilder = { savedQueueView: { open: { key: 'A' } } };
      tells(3);
      loopUI.calls.length = 0;
    });
    it('the queue stands still: the open list is drawn again', () => {
      newLoop(2);
      expect(draws()).toBe(2);
    });
    it('the same amount again draws nothing, and neither does a mere change of the items', () => {
      newLoop(3);
      tells(3);
      tells(0, { changes: { Food: { net: -1, lowest: -1 } } });
      expect(draws()).toBe(1);
    });
    it('not while a loop runs, and not without an open list', () => {
      running = true;
      tells(2);
      running = false;
      loopUI.loopBlockBuilder.savedQueueView.open = null;
      tells(1);
      expect(draws()).toBe(0);
    });
    it.each(['loopState:loopReset', 'loops:actionRefused'])('told while a loop ran: the open list is drawn again when that loop ends with %s', (end) => {
      running = true;
      tells(2);
      expect(draws()).toBe(0);
      running = false;
      bus.publish(end, {});
      vi.advanceTimersByTime(20);
      expect(draws()).toBe(1);
      loopUI.loopBlockBuilder.savedQueueView.open = null;
      bus.publish(end, {});
      vi.advanceTimersByTime(20);
      expect(draws()).toBe(1);
    });
    it('a pressed button and an open menu keep the list as it is until they are done; then it is drawn once', () => {
      press();
      tells(2);
      vi.advanceTimersByTime(300);
      expect(draws()).toBe(0);
      fire(win, 'pointerup');
      vi.advanceTimersByTime(200);
      expect(draws()).toBe(1);
      open = {};
      tells(1);
      vi.advanceTimersByTime(60000);
      expect(draws()).toBe(1);
      open = null;
      vi.advanceTimersByTime(120);
      expect(draws()).toBe(2);
    });
  });

  it('a closed panel: the held redraw is dropped and nobody listens', () => {
    press();
    progress();
    vi.advanceTimersByTime(50);
    coord.unsubscribeAll();
    vi.advanceTimersByTime(PRESS_LIMIT_MS * 2);
    expect(draws()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(coord._hold).toBe(null);
  });
});

describe('EventCoordinator — requiresLoopMode disable guard rail (M4)', () => {
  // The guard refuses a USER-initiated loop-mode disable while a world
  // containing a requiresLoopMode substrate (jta) is loaded. It reads
  // _worldRequiresLoopMode(), which enumerates the procgen warehouse; we
  // override it on the instance to isolate the guard from that lookup.
  function setup(isLoopModeActive, worldRequires) {
    const bus = makeBus();
    const loopUI = makeStubLoopUI({ isLoopModeActive });
    const coord = new EventCoordinator(bus, loopUI);
    coord._worldRequiresLoopMode = () => worldRequires;
    coord.subscribeToEvents();
    return { bus, loopUI, coord };
  }

  it('refuses a manual TOGGLE that would disable while a requiresLoopMode world is loaded', () => {
    const { bus, loopUI } = setup(true, true);
    bus.publish('loops:setLoopMode', { action: 'toggle' });
    expect(loopUI.calls.find(c => c.method === 'toggleLoopMode')).toBeUndefined();
  });

  it('refuses an explicit DISABLE while a requiresLoopMode world is loaded', () => {
    const { bus, loopUI } = setup(true, true);
    bus.publish('loops:setLoopMode', { action: 'disable' });
    expect(loopUI.calls.find(c => c.method === 'toggleLoopMode')).toBeUndefined();
  });

  it('EXEMPTS the system auto-disable (auto:true) even in a requiresLoopMode world', () => {
    const { bus, loopUI } = setup(true, true);
    bus.publish('loops:setLoopMode', { action: 'disable', auto: true });
    expect(loopUI.calls.find(c => c.method === 'toggleLoopMode')).toBeDefined();
  });

  it('allows a manual toggle-disable when the loaded world does NOT require loop mode', () => {
    const { bus, loopUI } = setup(true, false);
    bus.publish('loops:setLoopMode', { action: 'toggle' });
    expect(loopUI.calls.find(c => c.method === 'toggleLoopMode')).toBeDefined();
  });

  it('does not block a toggle that would ENABLE (loop mode currently off)', () => {
    // Loop mode off → a toggle enables; the guard only fires on disables.
    // With cost data absent the enable path routes through toggleLoopMode.
    const { bus, loopUI } = setup(false, true);
    bus.publish('loops:setLoopMode', { action: 'toggle' });
    expect(loopUI.calls.find(c => c.method === 'toggleLoopMode')).toBeDefined();
  });
});
