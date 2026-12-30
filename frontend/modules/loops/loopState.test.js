import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { LoopState, coarseOf } from './loopState.js';
import { CostDataManager } from './costDataManager.js';
import {
  DEFAULT_REGION_COST,
  START_REGION_MOVE_COST,
} from '../shared/procgen/loopCostGenerator.js';
import { GameState } from '../gameState/state.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { SKIP_MENU_DEFAULT } from '../menuPanel/menuPanelEngine.js';

// The delegation check reads the substrate's registry-declared
// loop-action-delegation capability (sharing.mana.loopActionDelegation)
// — register the maze declaration the way mazeRoomLibrary does.
if (!substrateRegistry.has('maze')) {
    substrateRegistry.register({
        id: 'maze',
        sharing: { mana: { loopActionDelegation: true } },
    });
}

function makeBus() {
  const events = [];
  return {
    events,
    publish: (name, data) => events.push({ name, data }),
    subscribe: () => () => {},
  };
}

function makeStubStateManager() {
  return {
    getLatestStateSnapshot: () => ({ checkedLocations: [], inventory: {} }),
    getStaticData: () => ({ regions: new Map() }),
  };
}

function makeStubDispatcher() {
  const calls = [];
  return {
    calls,
    publish: (eventName, eventData, opts) => {
      calls.push({ method: 'publish', eventName, eventData, opts });
    },
    publishToNextModule: (moduleName, eventName, eventData, opts) => {
      calls.push({ method: 'publishToNextModule', moduleName, eventName, eventData, opts });
    },
  };
}

/**
 * Wire a LoopState with a real GameState behind a flat API object,
 * matching how loops/index.js wires them at runtime. The API forwards
 * to the GameState instance so consumers see the same observable
 * behavior the runtime gives them.
 */
function makeWiredLoopState({ withDispatcher = false, bus = makeBus() } = {}) {
  const gs = new GameState(bus);
  const loopState = new LoopState();
  const dispatcher = withDispatcher ? makeStubDispatcher() : null;
  loopState.setDependencies({
    eventBus: bus,
    stateManager: makeStubStateManager(),
    dispatcher,
    gameState: {
      getState: () => gs,
      getCurrentRegion: () => gs.getCurrentRegion(),
      clearPath: () => gs.clearPath(),
      removeAllActionsOfType: (t, n) => gs.removeAllActionsOfType(t, n),
      trimPath: (r, i) => gs.trimPath(r, i),
      addLocationCheck: (l, r, sd) => gs.addLocationCheck(l, r, sd),
      addCustomAction: (a, p) => gs.addCustomAction(a, p),
      insertLocationCheckAt: (l, r, i, lr) => gs.insertLocationCheckAt(l, r, i, lr),
      insertCustomActionAt: (a, r, i, p) => gs.insertCustomActionAt(a, r, i, p),
      // The runtime's `gameStateAPI` carries this (loops/index.js), and it is
      // the handle the free-by-rule start-region move reads.
      setStartRegions: (r) => gs.setStartRegions(r),
      isStartRegion: (r) => gs.isStartRegion(r),
    },
  });
  return { loopState, gs, bus, dispatcher };
}

describe('LoopState — XP delegation and serialization', () => {
  let loopState, gs, bus;
  beforeEach(() => {
    ({ loopState, gs, bus } = makeWiredLoopState());
  });

  it('addRegionXP delegates to gameState (so XP events fire from gameState)', () => {
    loopState.addRegionXP('Cave', 120);
    const xpEvents = bus.events.filter((e) => e.name === 'gameState:xpChanged');
    expect(xpEvents.length).toBe(1);
    expect(loopState.getRegionXP('Cave').level).toBe(1);
  });

  it('serialize/deserialize round-trips through gameState', () => {
    gs.currentMana = 50;
    loopState.addRegionXP('Region1', 30);
    const serialized = loopState.getSerializableState();
    expect(serialized.ownMana).toBe(50);
    expect(serialized.regionXP).toEqual([
      ['Region1', { level: 0, xp: 30, xpForNextLevel: 100 }],
    ]);

    const { loopState: ls2, gs: gs2 } = makeWiredLoopState();
    ls2.loadFromSerializedState(serialized);
    expect(gs2.getCurrentMana()).toBe(50);
    expect(gs2.getRegionXP('Region1').xp).toBe(30);
  });
});

describe('LoopState — substrate-handled completion (Phase 6)', () => {
  let loopState, gs, bus;
  let unregisterRegionInfo = null;

  beforeEach(() => {
    ({ loopState, gs, bus } = makeWiredLoopState());
    // Pre-set a regionInfo provider on centralRegistry so the
    // delegation check has something to query.
    centralRegistry.registerPublicFunction(
      'procgenPlayer',
      'getRegionInfo',
      (regionName) => regionInfoTable.get(regionName) ?? null,
    );
    unregisterRegionInfo = () => {
      // Vitest doesn't reset the registry between tests; null out the
      // function so other suites don't pick up stale data.
      centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', () => null);
    };
  });
  afterEach(() => {
    if (unregisterRegionInfo) unregisterRegionInfo();
    regionInfoTable.clear();
  });

  // Mutated per-test to control what getRegionInfo returns.
  const regionInfoTable = new Map();

  describe('_shouldDelegateCurrentAction', () => {
    it('returns false when there is no current action', () => {
      loopState.currentAction = null;
      expect(loopState._shouldDelegateCurrentAction()).toBe(false);
    });

    it('returns false when the current action has no sourceRegion', () => {
      loopState.currentAction = { type: 'customAction', sourceRegion: null };
      expect(loopState._shouldDelegateCurrentAction()).toBe(false);
    });

    it('returns false for a non-maze substrate', () => {
      regionInfoTable.set('TARegion', { substrate: 'text_adventure', manaEnabled: true });
      loopState.currentAction = { type: 'regionMove', sourceRegion: 'TARegion' };
      expect(loopState._shouldDelegateCurrentAction()).toBe(false);
    });

    it('returns false when manaEnabled is off', () => {
      regionInfoTable.set('Maze1', { substrate: 'maze', manaEnabled: false });
      loopState.currentAction = { type: 'regionMove', sourceRegion: 'Maze1' };
      expect(loopState._shouldDelegateCurrentAction()).toBe(false);
    });

    it('returns true for maze substrate with manaEnabled', () => {
      regionInfoTable.set('Maze1', { substrate: 'maze', manaEnabled: true });
      loopState.currentAction = { type: 'regionMove', sourceRegion: 'Maze1' };
      expect(loopState._shouldDelegateCurrentAction()).toBe(true);
    });
  });

  describe('_handleSubstrateActionCompleted', () => {
    it('is a no-op when no action is currently delegated', () => {
      loopState._delegatedAction = null;
      // Just shouldn't throw; nothing to assert beyond that.
      expect(() => loopState._handleSubstrateActionCompleted({ completed: true })).not.toThrow();
    });

    it('clears _delegatedAction on either success or interruption', () => {
      loopState._delegatedAction = { type: 'regionMove', pathIndex: 0 };
      // Need an actionQueueManager / dispatcher / currentAction to make
      // _completeCurrentAction safe; this test only checks the flag
      // gets cleared. _completeCurrentAction may early-return.
      loopState.currentAction = null;
      loopState._handleSubstrateActionCompleted({ completed: false });
      expect(loopState._delegatedAction).toBeNull();
    });

    it('stops processing on completed:false', () => {
      loopState._delegatedAction = { type: 'regionMove' };
      loopState.isProcessing = true;
      loopState._handleSubstrateActionCompleted({ completed: false });
      expect(loopState.isProcessing).toBe(false);
    });

    // sdc-maze-cover-input: the Maze Room answers a substrate action begun while this slot's rules are pending with
    // `completed: false` (no walk under the cover). The loop queue STOPS AT that action: it is still the current
    // action, its progress is untouched, nothing is completed — Start runs it again once the rules are loaded.
    it('completed:false (the maze\'s rules-pending refusal) parks the queue AT the action: kept, not advanced', () => {
      const action = { type: 'locationCheck', sourceRegion: 'Maze1', locationName: 'L', progress: 40, completed: false };
      loopState.currentAction = action;
      loopState._delegatedAction = action;
      loopState.isProcessing = true;
      loopState._handleSubstrateActionCompleted({ completed: false });
      expect(loopState.isProcessing).toBe(false);
      expect(loopState._delegatedAction).toBeNull();
      expect(loopState.currentAction).toBe(action);
      expect(action).toMatchObject({ progress: 40, completed: false });
      expect(bus.events.some((e) => /Completed$|:moveCompleted|:locationCheckCompleted/.test(e.name))).toBe(false);
    });
  });

  describe('stopProcessing / resetForNewRules', () => {
    it('stopProcessing clears _delegatedAction', () => {
      loopState._delegatedAction = { type: 'regionMove' };
      loopState.isProcessing = true;
      loopState.stopProcessing();
      expect(loopState._delegatedAction).toBeNull();
    });

    it('resetForNewRules clears _delegatedAction', () => {
      loopState._delegatedAction = { type: 'regionMove' };
      loopState.resetForNewRules();
      expect(loopState._delegatedAction).toBeNull();
    });
  });

  describe('step / step-mode hooks', () => {
    it('step() is a no-op while already processing', () => {
      loopState.isProcessing = true;
      loopState.step();
      expect(loopState._stepMode).toBe(false);
    });

    it('step() is a no-op when the queue is empty', () => {
      loopState.isProcessing = false;
      // No actions in gameState path → empty queue.
      loopState.step();
      expect(loopState._stepMode).toBe(false);
      expect(loopState.isProcessing).toBe(false);
    });

    it('substrate completion in step mode lands in paused', () => {
      loopState._stepMode = true;
      loopState._delegatedAction = { type: 'regionMove' };
      loopState.isProcessing = true;
      // completed:false short-circuits _completeCurrentAction and
      // exercises the post-stopProcessing pause hook.
      loopState._handleSubstrateActionCompleted({ completed: false });
      expect(loopState.isProcessing).toBe(false);
      expect(loopState.isPaused).toBe(true);
      expect(loopState._stepMode).toBe(false);
    });
  });
});

describe('LoopState — clearQueue (Phase 6g)', () => {
  let loopState, gs, bus, dispatcher;
  let unregisterStartFn = null;

  beforeEach(() => {
    ({ loopState, gs, bus, dispatcher } = makeWiredLoopState({ withDispatcher: true }));
  });
  afterEach(() => {
    if (unregisterStartFn) {
      unregisterStartFn();
      unregisterStartFn = null;
    }
  });

  function setResolvedStart(value) {
    centralRegistry.registerPublicFunction(
      'procgenPlayer', 'getResolvedStartRegion', () => value,
    );
    unregisterStartFn = () => centralRegistry.registerPublicFunction(
      'procgenPlayer', 'getResolvedStartRegion', () => null,
    );
  }

  it('clears the path via gameState.clearPath', () => {
    gs.setStartRegions(['Menu']);
    // Seed the path with two regionMove entries; currentRegion stays
    // at Menu so updatePath's redundancy check doesn't drop the first
    // hop.
    gs.updatePath('region_0_0', null, 'Menu');
    gs.updatePath('region_1_0', 'east', 'region_0_0');
    expect(gs.getPath().length).toBe(2);

    loopState.clearQueue();

    expect(gs.getPath()).toEqual([]);
  });

  it('starts a new loop: mana full, the player at the start, then one loopState:loopReset with the queue empty; XP stays', () => {
    gs.setStartRegions(['Menu']);
    gs.updatePath('region_0_0', null, 'Menu');
    gs.setCurrentRegion('region_0_0');
    gs.deductMana(40);
    gs.addRegionXP('region_0_0', 60);
    const seen = [];
    const { publish } = bus;
    bus.publish = (name, data) => {
      if (name === 'loopState:loopReset') seen.push(`reset, queue ${gs.getPath().length}`);
      return publish(name, data);
    };
    const { publish: send } = dispatcher;
    dispatcher.publish = (name, data, opts) => { seen.push(`${name} ${data.targetRegion}`); return send(name, data, opts); };

    loopState.clearQueue();

    expect(seen).toEqual(['user:regionMove Menu', 'reset, queue 0']);
    expect(gs.getCurrentMana()).toBe(gs.getMaxMana());
    expect(gs.getRegionXP('region_0_0').xp).toBeGreaterThan(0);
  });

  it('an empty queue is a new loop too; `newLoop: false` only empties the queue', () => {
    gs.setStartRegions(['Menu']);
    const resets = () => bus.events.filter((e) => e.name === 'loopState:loopReset').length;
    gs.deductMana(40);
    loopState.clearQueue();
    expect([resets(), gs.getCurrentMana()]).toEqual([1, gs.getMaxMana()]);

    gs.setCurrentRegion('region_1_0');
    gs.deductMana(40);
    dispatcher.calls.length = 0;
    gs.updatePath('region_0_0', null, 'region_1_0');
    loopState.clearQueue({ newLoop: false });
    expect(gs.getPath()).toEqual([]);
    expect([resets(), gs.getCurrentMana()]).toEqual([1, gs.getMaxMana() - 40]);
    expect(dispatcher.calls.filter((c) => c.eventName === 'user:regionMove').map((c) => c.eventData.targetRegion)).toEqual([]);
  });

  it('releases a parked block and a player off the queue', () => {
    loopState._manualActionEntered = true;
    loopState._manualRegionName = 'region_0_0';
    loopState._offQueue = { region: null, after: 0 };
    loopState.clearQueue();
    expect([loopState._manualActionEntered, loopState._manualRegionName, loopState._offQueue !== null]).toEqual([false, null, false]);
  });

  it('teleports to procgenPlayer.getResolvedStartRegion when registered', () => {
    setResolvedStart('region_0_0');
    gs.setStartRegions(['Menu']);
    gs.setCurrentRegion('region_2_3');

    loopState.clearQueue();

    const teleport = dispatcher.calls.find(
      (c) => c.method === 'publish'
        && c.eventName === 'user:regionMove'
        && c.eventData?.targetRegion === 'region_0_0',
    );
    expect(teleport).toBeDefined();
    expect(teleport.eventData.fromReset).toBe(true);
    expect(teleport.eventData.updatePath).toBe(false);
  });

  it('falls back to gameState.startRegions[0] when no resolved start is registered', () => {
    setResolvedStart(null);
    gs.setStartRegions(['MyStart']);
    gs.setCurrentRegion('region_2_3');

    loopState.clearQueue();

    const teleport = dispatcher.calls.find(
      (c) => c.eventName === 'user:regionMove'
        && c.eventData?.targetRegion === 'MyStart',
    );
    expect(teleport).toBeDefined();
  });

  it('at the loop start region already: the move is sent all the same, for the room it loads anew', () => {
    setResolvedStart('region_0_0');
    gs.setStartRegions(['Menu']);
    gs.setCurrentRegion('region_0_0');

    loopState.clearQueue();

    const teleport = dispatcher.calls.find(
      (c) => c.eventName === 'user:regionMove',
    );
    expect(teleport.eventData).toMatchObject({ sourceRegion: 'region_0_0', targetRegion: 'region_0_0', fromReset: true, restart: true });
  });
});

/**
 * ⛓⛓ APWORLD SUBSTRATE CHANGE S3 (plan §27.6 #1) — THE LOOP RESET LANDS WHERE
 * THE LOAD PUT THE PLAYER, by the ONE start-hop rule (`menuPanelEngine.skipsStart`:
 * the *Skip the menu* setting AND exactly one exit). The rules arrive the way
 * the runtime delivers them — `stateManager:rawJsonDataLoaded` on the bus — and
 * the setting through `menuPanel.isSkipMenuEnabled`, the channel procgenPlayer reads.
 */
describe('LoopState — the loop start follows skipsStart (S3)', () => {
  let loopState, gs, dispatcher, bus;
  const PLAYER = '2';
  const docWith = (startExits) => ({
    regions: {
      [PLAYER]: {
        Menu: { exits: startExits.map((t, i) => ({ name: `to ${t} ${i}`, connected_region: t })) },
        region_0_0: { exits: [] },
        region_1_0: { exits: [] },
      },
    },
  });
  function makeDispatchingBus() {
    const handlers = new Map();
    return {
      events: [],
      publish(name, data) { this.events.push({ name, data }); for (const h of handlers.get(name) ?? []) h(data); },
      subscribe: (name, h) => {
        handlers.set(name, [...(handlers.get(name) ?? []), h]);
        return () => {};
      },
    };
  }
  const setFn = (mod, fn, value) => centralRegistry.registerPublicFunction(mod, fn, () => value);
  const reset = () => dispatcher.calls.find((c) => c.eventName === 'user:regionMove')?.eventData?.targetRegion;
  function load(doc) {
    bus.publish('stateManager:rawJsonDataLoaded', { rawJsonData: doc, selectedPlayerInfo: { playerId: PLAYER } });
    gs.setStartRegions(['Menu']);
    gs.setCurrentRegion('region_1_0');
  }

  beforeEach(() => {
    bus = makeDispatchingBus();
    ({ loopState, gs, dispatcher } = makeWiredLoopState({ withDispatcher: true, bus }));
    setFn('procgenPlayer', 'getResolvedStartRegion', 'region_0_0');
  });
  afterEach(() => {
    setFn('procgenPlayer', 'getResolvedStartRegion', null);
    setFn('menuPanel', 'isSkipMenuEnabled', SKIP_MENU_DEFAULT);
  });

  it('⛓ a ONE-exit start with skip ON is skipped: the reset lands on the resolved start', () => {
    setFn('menuPanel', 'isSkipMenuEnabled', true);
    load(docWith(['region_0_0']));
    loopState.clearQueue();
    expect(reset()).toBe('region_0_0');
  });

  it('⛓⛓ a MULTI-exit start is never skipped: the reset lands on the DECLARED start (mm3\'s shape)', () => {
    setFn('menuPanel', 'isSkipMenuEnabled', true);
    load(docWith(['region_0_0', 'region_1_0']));
    loopState.clearQueue();
    expect(reset()).toBe('Menu');
  });

  it('⛓ skip OFF: the player began at the declared start, so the reset returns there', () => {
    setFn('menuPanel', 'isSkipMenuEnabled', false);
    load(docWith(['region_0_0']));
    loopState.clearQueue();
    expect(reset()).toBe('Menu');
  });

  it('⛓ the rule reads the LOADED slot (the event\'s player), not player 1', () => {
    setFn('menuPanel', 'isSkipMenuEnabled', true);
    const doc = docWith(['region_0_0']);
    doc.regions['1'] = { Menu: { exits: [{ connected_region: 'a' }, { connected_region: 'b' }] } };
    load(doc);
    loopState.clearQueue();
    expect(reset()).toBe('region_0_0');
  });

  it('⛓ a warehoused START is its own resolved start — nothing to decide', () => {
    setFn('procgenPlayer', 'getResolvedStartRegion', 'Menu');
    load(docWith(['region_0_0', 'region_1_0']));
    loopState.clearQueue();
    expect(reset()).toBe('Menu');
  });
});

describe('LoopState — _applyActionEffects regionMove dispatch (Phase 6g)', () => {
  let loopState, gs, dispatcher;

  beforeEach(() => {
    ({ loopState, gs, dispatcher } = makeWiredLoopState({ withDispatcher: true }));
  });

  it('publishes user:regionMove with fromLoop:true (initialTarget bottom) for non-delegated completion', () => {
    loopState._completedViaDelegation = false;
    loopState._applyActionEffects({
      type: 'regionMove',
      sourceRegion: 'Menu',
      destinationRegion: 'region_0_0',
      exitUsed: 'GameStart',
    });

    // Use dispatcher.publish (initialTarget: 'bottom') so procgenPlayer
    // — which sits at a higher load priority than loops — receives
    // the event and publishes the destination substrate's loadRegion.
    // publishToNextModule(direction: 'up') would miss it.
    const moveDispatch = dispatcher.calls.find(
      (c) => c.method === 'publish'
        && c.eventName === 'user:regionMove',
    );
    expect(moveDispatch).toBeDefined();
    expect(moveDispatch.eventData).toMatchObject({
      sourceRegion: 'Menu',
      targetRegion: 'region_0_0',
      exitName: 'GameStart',
      fromLoop: true,
    });
    expect(moveDispatch.opts).toEqual({ initialTarget: 'bottom' });
    // loop:moveCompleted still fires alongside.
    expect(dispatcher.calls.some(
      (c) => c.eventName === 'loop:moveCompleted',
    )).toBe(true);
  });

  it('skips the user:regionMove dispatch when the action was delegated to a substrate', () => {
    loopState._completedViaDelegation = true;
    loopState._applyActionEffects({
      type: 'regionMove',
      sourceRegion: 'region_0_0',
      destinationRegion: 'region_1_0',
      exitUsed: 'east',
    });

    const moveDispatch = dispatcher.calls.find(
      (c) => c.eventName === 'user:regionMove',
    );
    expect(moveDispatch).toBeUndefined();
    // loop:moveCompleted still fires for discovery tracking.
    expect(dispatcher.calls.some(
      (c) => c.eventName === 'loop:moveCompleted',
    )).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Slice Q-b — `coarseOf` is the seam between TWO vocabularies.
//
// A fine substrate's recording is now a shared actionQueue entry
// (`actionType`/`actionId`) — jta, omsi and, since this slice, the maze. Loops'
// OWN `_liveCaptureBuffer` and gameState's path entries still speak
// `type`/`locationName`. `_applyCoarseReplacement` is handed both, so it reads
// both through this one adapter. ⛔ The user has ruled the two converge LATER,
// in the viewer's arc; that arc deletes branch (ii), not this whole function.
// ---------------------------------------------------------------------------

describe('coarseOf — reads both recording vocabularies (Q-b)', () => {
  it('(i) the SHARED actionQueue vocabulary', () => {
    expect(coarseOf({ actionType: 'locationCheck', actionId: 'Loc1' }))
      .toEqual({ kind: 'locationCheck', name: 'Loc1' });
    expect(coarseOf({ actionType: 'explore', actionId: null }))
      .toEqual({ kind: 'explore' });
  });

  it("(ii) loops' OWN path vocabulary", () => {
    expect(coarseOf({ type: 'locationCheck', locationName: 'Loc1' }))
      .toEqual({ kind: 'locationCheck', name: 'Loc1' });
    expect(coarseOf({ type: 'explore', regionName: 'A' }))
      .toEqual({ kind: 'explore' });
  });

  it("a maze 'move' has NO coarse meaning in either vocabulary — fine-grained "
    + 'substrate actions live only in the recorded fine script', () => {
    expect(coarseOf({ actionType: 'move', actionId: 'E', substrate: 'maze' })).toBeNull();
    expect(coarseOf({ type: 'move', dir: 'E' })).toBeNull();
    expect(coarseOf({ actionType: 'wait', actionId: null })).toBeNull();
  });

  it('a shared entry WINS the vocabulary test even when it also carries a '
    + '`type` rider, so one entry is never read twice', () => {
    expect(coarseOf({ actionType: 'move', actionId: 'E', type: 'locationCheck', locationName: 'X' }))
      .toBeNull();
  });

  it('a nameless locationCheck is not a coarse entry in either vocabulary', () => {
    expect(coarseOf({ actionType: 'locationCheck', actionId: null })).toBeNull();
    expect(coarseOf({ type: 'locationCheck' })).toBeNull();
  });

  it('junk is null, never a throw', () => {
    expect(coarseOf(null)).toBeNull();
    expect(coarseOf(undefined)).toBeNull();
    expect(coarseOf('locationCheck')).toBeNull();
    expect(coarseOf({})).toBeNull();
  });
});

describe('_applyCoarseReplacement reads a MAZE recording in the new shape', () => {
  it('a maze recording\'s locationCheck entries become coarse queue entries, '
    + 'and its moves do not', () => {
    const gs = new GameState();
    const calls = [];
    gs.clearActionsAt = () => {};
    gs.insertLocationCheckAt = (name) => calls.push(['check', name]);
    gs.insertCustomActionAt = (name) => calls.push(['custom', name]);
    const loopState = new LoopState({ eventBus: makeBus(), gameState: gs });
    loopState._gs = () => gs;
    loopState._applyCoarseReplacement('A', 1, {
      actions: [
        { actionType: 'move', actionId: 'E', substrate: 'maze', loops: 4 },
        { actionType: 'locationCheck', actionId: 'Sword Room', substrate: 'maze', loops: 1 },
        { actionType: 'wait', actionId: null, substrate: 'maze', loops: 2 },
      ],
    });
    expect(calls).toEqual([['check', 'Sword Room']]);
  });
});

/**
 * ⚖ user ruling 2026-09-06, model (A): *"advancing from the Menu costs no
 * mana"*. A `regionMove` whose SOURCE is a start region is priced
 * `START_REGION_MOVE_COST`, whatever the loaded block says and whatever the
 * no-block fallback says — which is what retires the 50 the twelve
 * hand-written EMPTY blocks bill for the first move out of Menu, with no preset
 * change.
 *
 * ⛓ These rows are about the site that CHARGES. The three DISPLAY pricers that
 * read the same constant have their own:
 * `shared/queueAnalysis.test.js` and `startRegionMoveCost.test.js`.
 */
describe('LoopState — the start-region move is free by rule', () => {
  let loopState, gs;

  /** The shape of the twelve hand-written EMPTY blocks: roots only, no entries. */
  function emptyBlockStore() {
    const cdm = new CostDataManager();
    cdm.setCostData({
      regions: {}, locations: {},
      defaultRegionCost: DEFAULT_REGION_COST, defaultLocationCost: 10,
    }, 'embedded:test');
    return cdm;
  }

  const move = (sourceRegion) => ({
    type: 'regionMove', sourceRegion, destinationRegion: 'A', exitUsed: 'to_a',
  });

  beforeEach(() => {
    ({ loopState, gs } = makeWiredLoopState());
    gs.setStartRegions(['Menu']);
  });

  it('leavesFree: a start region called "Menu", read off the injected gameState API', () => {
    expect(loopState.leavesFree('Menu')).toBe(true);
    expect(loopState.leavesFree('A')).toBe(false);
    expect(loopState.leavesFree('')).toBe(false);
    expect(loopState.leavesFree(undefined)).toBe(false);
  });

  it('charges for leaving a start with another name, by the block and by the fallback', () => {
    gs.setStartRegions(['Entry']);
    expect(gs.isStartRegion('Entry')).toBe(true);
    expect(loopState._calculateActionCost(move('Entry'))).toBe(DEFAULT_REGION_COST);
    loopState.setCostDataManager(emptyBlockStore());
    expect(loopState._calculateActionCost(move('Entry'))).toBe(DEFAULT_REGION_COST);
  });

  it('a region called "Menu" that is not the start is not free', () => {
    gs.setStartRegions(['Entry']);
    expect(loopState.leavesFree('Menu')).toBe(false);
  });

  it('overrides a LOADED block that prices the start region 50', () => {
    const cdm = emptyBlockStore();
    loopState.setCostDataManager(cdm);
    // The block really does say 50 — the store is not being lied to.
    expect(cdm.getRegionCost('Menu')).toBe(DEFAULT_REGION_COST);
    expect(loopState._calculateActionCost(move('Menu'))).toBe(0);
  });

  it('leaves a move out of a NON-start region priced by the block', () => {
    loopState.setCostDataManager(emptyBlockStore());
    expect(loopState._calculateActionCost(move('A'))).toBe(DEFAULT_REGION_COST);
  });

  it('applies the rule in the NO-COST-DATA fallback too', () => {
    expect(loopState.costDataManager?.isLoaded?.()).toBeFalsy();
    expect(loopState._calculateActionCost(move('Menu'))).toBe(0);
    expect(loopState._calculateActionCost(move('A'))).toBe(DEFAULT_REGION_COST);
  });

  it('prices it at the shared constant, not at a number typed here', () => {
    loopState.setCostDataManager(emptyBlockStore());
    expect(loopState._calculateActionCost(move('Menu'))).toBe(START_REGION_MOVE_COST);
  });

  it('is applied BEFORE the XP discount, so XP on the start region leaves 0 at 0', () => {
    loopState.setCostDataManager(emptyBlockStore());
    loopState.addRegionXP('Menu', 500);
    expect(loopState.getRegionXP('Menu').level).toBeGreaterThan(0);
    expect(loopState._calculateActionCost(move('Menu'))).toBe(0);
  });

  it('does NOT free an explore or a location check in the start region', () => {
    loopState.setCostDataManager(emptyBlockStore());
    expect(loopState._calculateActionCost({
      type: 'customAction', actionName: 'explore', sourceRegion: 'Menu',
    })).toBe(DEFAULT_REGION_COST * 2);
    expect(loopState._calculateActionCost({
      type: 'locationCheck', locationName: 'Loc', sourceRegion: 'Menu',
    })).toBe(10);
  });
});
