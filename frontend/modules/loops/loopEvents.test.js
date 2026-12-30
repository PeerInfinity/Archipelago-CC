import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Stub the loops module's getters so the handlers can pick up our
// test doubles without booting the whole module.
const dispatcherCalls = [];
const dispatcher = {
  publish: (eventName, eventData, opts) => {
    dispatcherCalls.push({ method: 'publish', eventName, eventData, opts });
  },
  publishToNextModule: (moduleName, eventName, eventData, opts) => {
    dispatcherCalls.push({ method: 'publishToNextModule', moduleName, eventName, eventData, opts });
  },
};

const gameStateCalls = [];
let pathState = [];          // mutable view of gameState.path used by getPath()
let currentRegionValue = null;
// Loop-mode flag now lives on gameState; loopEvents reads it via
// getGameStateAPI().getState().isLoopModeActive. Tests flip this directly
// (was: publish 'loopUI:modeChanged').
let mockLoopModeActive = false;
const gameStateAPI = {
  updatePath: (target, exit, source) => {
    gameStateCalls.push({ method: 'updatePath', target, exit, source });
    pathState.push({ type: 'regionMove', sourceRegion: source, destinationRegion: target, exitName: exit });
  },
  addLocationCheck: (loc, region) => {
    gameStateCalls.push({ method: 'addLocationCheck', loc, region });
  },
  addCustomAction: (name, params) => {
    gameStateCalls.push({ method: 'addCustomAction', name, params });
  },
  getPath: () => pathState,
  getCurrentRegion: () => currentRegionValue,
  // gameState's own answer (gameState/queueStart.test.js): the last move's end, else the start.
  getQueueEndRegion: () => pathState.findLast((e) => e.type === 'regionMove')?.destinationRegion ?? currentRegionValue,
  getState: () => ({ isLoopModeActive: mockLoopModeActive }),
};

const pathFinderResults = { value: null };
const pathFinder = {
  findDiscoveredPath: () => pathFinderResults.value,
};

const stateManagerStaticData = { regions: new Map() };
const stateManager = {
  getStaticData: () => stateManagerStaticData,
};

vi.mock('./index.js', () => ({
  getLoopsModuleDispatcher: () => dispatcher,
  getGameStateAPI: () => gameStateAPI,
  getPathFinder: () => pathFinder,
  moduleInfo: { name: 'loops' },
}));

// loopStateSingleton.clearQueue is called by the legacy rebuild branch
// but isn't the unit under test here. Stub it so we can observe whether
// it ran without booting the real loop state machinery. The M3b strict
// gate (evaluateActionGate) is stubbed with a settable verdict; its own
// decision matrix is unit-tested in loopGate.test.js against the real
// LoopState — here we test how the handlers ROUTE on each verdict class.
const loopStateCalls = [];
const gateCalls = [];
const observeCalls = [];
const editCalls = [];
let editAnswer = true; // null: the player says no, nothing is told
// Default: gate out of scope (AP-native region) — a click passes unless it
// carries `loopQueue`.
let mockGateVerdict = { allowed: true, reason: 'apNative' };
vi.mock('./loopStateSingleton.js', () => ({
  default: {
    clearQueue: () => loopStateCalls.push('clearQueue'),
    shortWay: (moves) => shortWay(moves),
    evaluateActionGate: (args) => {
      gateCalls.push(args);
      return mockGateVerdict;
    },
    editBlock: (region, instance, edit, done) => { editCalls.push([region, instance, edit]); if (editAnswer !== null) done(editAnswer); },
    observeParkedLiveAction: (action) => observeCalls.push(action),
    noteLocationChecked: () => {},
    _handleBotWake_locationCheck: () => {},
  },
}));

const shut = new Set(); // the exits nobody can walk to
vi.mock('./exitShut.js', () => ({ exitShutWhy: (region, exit) => (shut.has(`${region}/${exit}`) ? 'is shut' : null) }));

vi.mock('../stateManager/index.js', () => ({
  stateManagerProxySingleton: stateManager,
}));

const discoveryState = {
  isLocationDiscovered: () => true,
  isRegionDiscovered: () => true,
  isExitDiscovered: () => true,
};

vi.mock('../discovery/singleton.js', () => ({
  default: discoveryState,
}));

const {
  initializeLoopEvents,
  handleUserExitClickedForLoops: onExitClicked,
  handleUserLocationCheckForLoops: onLocationCheck,
  handleLoopExploreCompletedForLoops,
  _testOnly_resetLoopEvents,
} = await import('./loopEvents.js');

// What the clicking panel's "In Loop mode" row says: null = "Same as above", the event carries nothing.
let loopQueue = null;
let shortWay = (moves) => moves;
const marked = (data) => (loopQueue ? { ...data, loopQueue } : data);
const handleUserExitClickedForLoops = (data, ...rest) => onExitClicked(marked(data), ...rest);
const handleUserLocationCheckForLoops = (data, ...rest) => onLocationCheck(marked(data), ...rest);

function makeEventBus() {
  const subs = new Map();
  const published = [];
  return {
    subs,
    published,
    subscribe: (name, cb) => {
      if (!subs.has(name)) subs.set(name, []);
      subs.get(name).push(cb);
    },
    publish: (name, data) => {
      published.push({ name, data });
      (subs.get(name) ?? []).forEach((cb) => cb(data));
    },
  };
}

function setRegionWithExits(regionName, exits) {
  stateManagerStaticData.regions.set(regionName, { exits });
}

function setQueueEndRegion(regionName) {
  // Stand in for "the queue ends in region X" by appending a
  // regionMove path entry with that destination.
  pathState.push({ type: 'regionMove', sourceRegion: null, destinationRegion: regionName, exitName: null });
}

let bus;

beforeEach(() => {
  _testOnly_resetLoopEvents();
  loopQueue = null;
  dispatcherCalls.length = 0;
  gameStateCalls.length = 0;
  loopStateCalls.length = 0;
  gateCalls.length = 0;
  observeCalls.length = 0;
  editCalls.length = 0;
  editAnswer = true;
  mockGateVerdict = { allowed: true, reason: 'apNative' };
  stateManagerStaticData.regions.clear();
  pathFinderResults.value = null;
  pathState = [];
  currentRegionValue = null;
  bus = makeEventBus();
  initializeLoopEvents(bus);
  // Default for the test bed: loop mode on, "Same as above", gate out of
  // scope (AP-native) — clicks pass through. Describe blocks below opt into
  // 'append' / 'rebuild' and gate verdicts as needed.
  mockLoopModeActive = true;
});

describe('loopEvents — "Same as above" (default): pass-through', () => {
  it('user:locationCheck propagates up unchanged while loop mode is active', () => {
    handleUserLocationCheckForLoops({
      locationName: 'My Location',
      regionName: 'region_0_0',
    });

    // No queue mutation, no rebuild, no feedback — the click goes up.
    expect(gameStateCalls).toEqual([]);
    expect(loopStateCalls).toEqual([]);
    expect(bus.published.filter((p) => p.name === 'loops:clickIgnored')).toEqual([]);

    const propagations = dispatcherCalls.filter(
      (c) => c.method === 'publishToNextModule' && c.eventName === 'user:locationCheck',
    );
    expect(propagations).toHaveLength(1);
    expect(propagations[0].opts).toEqual({ direction: 'up' });
    expect(propagations[0].eventData).toEqual({
      locationName: 'My Location',
      regionName: 'region_0_0',
    });
  });

  it('user:exitClicked propagates up unchanged while loop mode is active', () => {
    handleUserExitClickedForLoops({
      exitName: 'east',
      sourceRegion: 'region_0_0',
      destinationRegion: 'region_1_0',
      isDiscovered: true,
    });

    expect(gameStateCalls).toEqual([]);
    expect(loopStateCalls).toEqual([]);

    const propagations = dispatcherCalls.filter(
      (c) => c.method === 'publishToNextModule' && c.eventName === 'user:exitClicked',
    );
    expect(propagations).toHaveLength(1);
    expect(propagations[0].opts).toEqual({ direction: 'up' });
  });

  it('an unknown `loopQueue` value is no queue choice (stays in pass-through)', () => {
    loopQueue = 'bogus';

    handleUserLocationCheckForLoops({
      locationName: 'My Location',
      regionName: 'region_0_0',
    });

    expect(gameStateCalls).toEqual([]);
    const propagations = dispatcherCalls.filter(
      (c) => c.method === 'publishToNextModule' && c.eventName === 'user:locationCheck',
    );
    expect(propagations).toHaveLength(1);
  });
});

describe('loopEvents — append-or-feedback (loopQueue "append")', () => {
  beforeEach(() => {
    loopQueue = 'append';
  });

  describe('handleUserLocationCheckForLoops', () => {
    it('appends a locationCheck when click region matches the queue end region', () => {
      setQueueEndRegion('region_0_0');

      handleUserLocationCheckForLoops({
        locationName: 'My Location',
        regionName: 'region_0_0',
      });

      expect(gameStateCalls).toEqual([
        { method: 'addLocationCheck', loc: 'My Location', region: 'region_0_0' },
      ]);
      // No queue-rebuild side effects: no clearQueue, no updatePath path.
      expect(loopStateCalls).toEqual([]);
      // No clickIgnored event.
      expect(bus.published.filter((p) => p.name === 'loops:clickIgnored')).toEqual([]);
    });

    it('appends an explore action when location is undiscovered but region matches', () => {
      setQueueEndRegion('region_0_0');
      discoveryState.isLocationDiscovered = () => false;

      handleUserLocationCheckForLoops({
        locationName: 'Hidden Location',
        regionName: 'region_0_0',
      });

      // Restore default for subsequent tests.
      discoveryState.isLocationDiscovered = () => true;

      expect(gameStateCalls).toEqual([
        { method: 'addCustomAction', name: 'explore', params: { regionName: 'region_0_0', repeatExplore: true } },
      ]);
    });

    it('drops the click and emits loops:clickIgnored when region does not match', () => {
      setQueueEndRegion('region_A');

      handleUserLocationCheckForLoops({
        locationName: 'My Location',
        regionName: 'region_B',
      });

      // No queue mutation.
      expect(gameStateCalls).toEqual([]);
      expect(loopStateCalls).toEqual([]);

      // loops:clickIgnored fired with the expected payload.
      const ignored = bus.published.filter((p) => p.name === 'loops:clickIgnored');
      expect(ignored).toHaveLength(1);
      expect(ignored[0].data).toMatchObject({
        kind: 'location',
        regionName: 'region_B',
        expectedRegion: 'region_A',
        payload: { locationName: 'My Location' },
      });
    });

    it('asks gameState where a queue without a move ends', () => {
      currentRegionValue = 'startRegion';

      handleUserLocationCheckForLoops({
        locationName: 'L',
        regionName: 'startRegion',
      });

      expect(gameStateCalls).toEqual([
        { method: 'addLocationCheck', loc: 'L', region: 'startRegion' },
      ]);
    });
  });

  describe('handleUserExitClickedForLoops', () => {
    it('appends a regionMove via updatePath when source region matches the queue end region', () => {
      setQueueEndRegion('region_0_0');
      pathState.length = 0; // re-seed so updatePath calls below are the only entries
      setQueueEndRegion('region_0_0');

      handleUserExitClickedForLoops({
        exitName: 'east',
        sourceRegion: 'region_0_0',
        destinationRegion: 'region_1_0',
        isDiscovered: true,
      });

      const updates = gameStateCalls.filter((c) => c.method === 'updatePath');
      expect(updates).toEqual([
        { method: 'updatePath', target: 'region_1_0', exit: 'east', source: 'region_0_0' },
      ]);
      expect(loopStateCalls).toEqual([]);
    });

    it('appends an explore action when the exit is undiscovered but source matches', () => {
      setQueueEndRegion('region_0_0');

      handleUserExitClickedForLoops({
        exitName: 'east',
        sourceRegion: 'region_0_0',
        destinationRegion: 'region_1_0',
        isDiscovered: false,
      });

      expect(gameStateCalls).toEqual([
        { method: 'addCustomAction', name: 'explore', params: { regionName: 'region_0_0', repeatExplore: true } },
      ]);
    });

    it('drops the click and emits loops:clickIgnored when source region does not match', () => {
      setQueueEndRegion('region_A');

      handleUserExitClickedForLoops({
        exitName: 'east',
        sourceRegion: 'region_B',
        destinationRegion: 'region_C',
        isDiscovered: true,
      });

      expect(gameStateCalls).toEqual([]);
      expect(loopStateCalls).toEqual([]);

      const ignored = bus.published.filter((p) => p.name === 'loops:clickIgnored');
      expect(ignored).toHaveLength(1);
      expect(ignored[0].data).toMatchObject({
        kind: 'exit',
        regionName: 'region_B',
        expectedRegion: 'region_A',
        payload: { exitName: 'east', destinationRegion: 'region_C', isDiscovered: true },
      });
    });
  });

  it('loop mode off → user:locationCheck propagates up unchanged', () => {
    mockLoopModeActive = false;

    handleUserLocationCheckForLoops({
      locationName: 'My Location',
      regionName: 'region_0_0',
    });

    expect(gameStateCalls).toEqual([]);
    const propagations = dispatcherCalls.filter(
      (c) => c.method === 'publishToNextModule' && c.eventName === 'user:locationCheck',
    );
    expect(propagations).toHaveLength(1);
  });
});

/** Mutants (each red): the block ignored; the click added at the end as well; "Rebuild" acting at the block; an unknown exit left by. */
describe('loopEvents — a click that names its block (Regions, ⚖ the maintainer 2026-12-29, 3a7db6e3)', () => {
  const loopBlock = { region: 'L', instance: 2 };
  const location = { locationName: 'Loc', regionName: 'L__a', loopBlock };
  const exit = { exitName: 'east', sourceRegion: 'L__a', destinationRegion: 'Z', isDiscovered: true, loopBlock };
  const ignored = () => bus.published.filter((p) => p.name === 'loops:clickIgnored').length;
  beforeEach(() => { loopQueue = 'append'; setQueueEndRegion('elsewhere'); });
  afterEach(() => { discoveryState.isLocationDiscovered = () => true; discoveryState.isRegionDiscovered = () => true; });

  it('acts there, wherever the queue ends, and nothing is added at the end', () => {
    handleUserLocationCheckForLoops(location);
    handleUserExitClickedForLoops(exit);
    expect(editCalls).toEqual([['L', 2, { location: 'Loc', part: 'L__a' }], ['L', 2, { exit: 'east', part: 'L__a' }]]);
    expect([gameStateCalls, ignored()]).toEqual([[], 0]);
  });

  it('what is undiscovered: an Explore in that block; a location of an undiscovered room: nothing', () => {
    discoveryState.isLocationDiscovered = () => false;
    handleUserLocationCheckForLoops(location);
    handleUserExitClickedForLoops({ ...exit, isDiscovered: false });
    discoveryState.isRegionDiscovered = () => false;
    handleUserLocationCheckForLoops(location);
    expect(editCalls).toEqual([['L', 2, { action: 'explore', part: 'L__a' }], ['L', 2, { action: 'explore', part: 'L__a' }]]);
  });

  it('the player says no: nothing more; the block can\'t take it: as a click without a block', () => {
    editAnswer = null;
    handleUserExitClickedForLoops(exit);
    expect([gameStateCalls, ignored()]).toEqual([[], 0]);
    editAnswer = false;
    handleUserExitClickedForLoops(exit);
    handleUserLocationCheckForLoops(location);
    expect([gameStateCalls, ignored()]).toEqual([[], 2]);
  });

  it('"Rebuild" and "Same as above" do not read it', () => {
    pathFinderResults.value = ['L__a'];
    loopQueue = 'rebuild';
    handleUserLocationCheckForLoops(location);
    handleUserExitClickedForLoops(exit);
    loopQueue = null;
    handleUserLocationCheckForLoops(location);
    handleUserExitClickedForLoops(exit);
    expect(editCalls).toEqual([]);
  });
});

describe('⚖ the maintainer 2026-12-30, 986eaa73: exits that nobody can walk to', () => {
  const ignored = [];
  beforeEach(() => {
    ignored.length = 0;
    initializeLoopEvents({ publish: (name, data) => { if (name === 'loops:clickIgnored') ignored.push(data); }, subscribe: () => () => {} });
    pathFinderResults.value = ['Menu', 'A', 'B'];
    setRegionWithExits('Menu', [{ name: 'start', connected_region: 'A' }]);
    setRegionWithExits('A', [{ name: 'pit 1', connected_region: 'B' }, { name: 'pit 2', connected_region: 'B' }]);
    shut.add('A/pit 1');
  });
  afterEach(() => shut.clear());
  const click = (more = {}) => handleUserExitClickedForLoops({ exitName: 'on', sourceRegion: 'B', destinationRegion: 'C', isDiscovered: true, ...more });
  const queued = () => gameStateCalls.filter((c) => c.method === 'updatePath').map((c) => c.exit);

  it('"Rebuild" goes by the next exit to the same region', () => {
    loopQueue = 'rebuild';
    click();
    expect(queued()).toEqual(['start', 'pit 2', 'on']);
  });
  it('"Rebuild" with no other way there leaves the queue as it is, for an exit and for a location', () => {
    shut.add('A/pit 2');
    const print = vi.fn();
    vi.stubGlobal('window', { consoleManager: { print } });
    loopQueue = 'rebuild';
    click();
    handleUserLocationCheckForLoops({ locationName: 'Chest', regionName: 'B' });
    vi.unstubAllGlobals();
    expect([loopStateCalls, gameStateCalls]).toEqual([[], []]);
    expect(print.mock.calls.map(([text]) => text)).toEqual(Array(2).fill('Cannot find a path to B in discovery mode.'));
    // and in the Loops panel, in the same words
    expect(ignored.map(({ kind, reason, payload }) => [kind, reason, payload.text])).toEqual(['exit', 'location'].map((kind) => [kind, 'noPath', 'Cannot find a path to B in discovery mode.']));
  });
  it('a click on such an exit queues nothing and says why; one still undiscovered explores, and says nothing', () => {
    for (loopQueue of ['append', 'rebuild']) click({ exitName: 'pit 1', sourceRegion: 'A', destinationRegion: 'B' });
    expect([loopStateCalls, gameStateCalls]).toEqual([[], []]);
    expect(ignored.map(({ reason, payload }) => [reason, payload.exitName, payload.why])).toEqual(Array(2).fill(['exitShut', 'pit 1', 'is shut']));
    currentRegionValue = 'A';
    loopQueue = 'append';
    click({ exitName: 'pit 1', sourceRegion: 'A', destinationRegion: 'B', isDiscovered: false });
    expect([gameStateCalls.map((c) => c.name), ignored.length]).toEqual([['explore'], 2]);
  });
});

describe('loopEvents — rebuild path (loopQueue "rebuild")', () => {
  beforeEach(() => {
    loopQueue = 'rebuild';
  });

  describe('handleUserExitClickedForLoops', () => {
    it('rebuilds the queue via updatePath, never dispatches user:regionMove', () => {
      pathFinderResults.value = ['Menu', 'region_0_0', 'region_1_0'];
      setRegionWithExits('Menu', [{ name: 'GameStart', connected_region: 'region_0_0' }]);
      setRegionWithExits('region_0_0', [{ name: 'east', connected_region: 'region_1_0' }]);

      handleUserExitClickedForLoops({
        exitName: 'east',
        sourceRegion: 'region_1_0',
        destinationRegion: 'region_2_0',
        isDiscovered: false,
      });

      const updates = gameStateCalls.filter((c) => c.method === 'updatePath');
      expect(updates).toEqual([
        { method: 'updatePath', target: 'region_0_0', exit: 'GameStart', source: 'Menu' },
        { method: 'updatePath', target: 'region_1_0', exit: 'east', source: 'region_0_0' },
      ]);
      expect(loopStateCalls).toEqual(['clearQueue']);
      const regionMoves = dispatcherCalls.filter(
        (c) => c.eventName === 'user:regionMove',
      );
      expect(regionMoves).toEqual([]);
    });

    it('discovered exit appends a final regionMove via updatePath', () => {
      pathFinderResults.value = ['Menu', 'region_0_0'];
      setRegionWithExits('Menu', [{ name: 'GameStart', connected_region: 'region_0_0' }]);

      handleUserExitClickedForLoops({
        exitName: 'east',
        sourceRegion: 'region_0_0',
        destinationRegion: 'region_1_0',
        isDiscovered: true,
      });

      const updates = gameStateCalls.filter((c) => c.method === 'updatePath');
      expect(updates.map((u) => `${u.source}->${u.target}`)).toEqual([
        'Menu->region_0_0',
        'region_0_0->region_1_0',
      ]);
    });

    it('the game may shorten the way first', () => {
      pathFinderResults.value = ['Menu', 'region_0_0'];
      setRegionWithExits('Menu', [{ name: 'GameStart', connected_region: 'region_0_0' }]);
      shortWay = (moves) => moves.slice(-1);
      try {
        handleUserExitClickedForLoops({ exitName: 'east', sourceRegion: 'region_0_0', destinationRegion: 'region_1_0', isDiscovered: true });
      } finally { shortWay = (moves) => moves; }
      expect(gameStateCalls.filter((c) => c.method === 'updatePath').map((u) => u.target)).toEqual(['region_1_0']);
    });
  });

  describe('handleUserLocationCheckForLoops', () => {
    it('rebuilds the queue and enqueues the location check', () => {
      pathFinderResults.value = ['Menu', 'region_0_0'];
      setRegionWithExits('Menu', [{ name: 'GameStart', connected_region: 'region_0_0' }]);

      handleUserLocationCheckForLoops({
        locationName: 'My Location',
        regionName: 'region_0_0',
      });

      const updates = gameStateCalls.filter((c) => c.method === 'updatePath');
      expect(updates).toEqual([
        { method: 'updatePath', target: 'region_0_0', exit: 'GameStart', source: 'Menu' },
      ]);
      expect(gameStateCalls.find(
        (c) => c.method === 'addLocationCheck' && c.loc === 'My Location',
      )).toBeDefined();
      expect(loopStateCalls).toEqual(['clearQueue']);
    });

    it('system:locationCheck still propagates without queue-building', () => {
      pathFinderResults.value = ['Menu', 'region_0_0'];
      setRegionWithExits('Menu', [{ name: 'GameStart', connected_region: 'region_0_0' }]);

      handleUserLocationCheckForLoops({
        locationName: 'My Location',
        regionName: 'region_0_0',
      }, 'system:locationCheck');

      expect(gameStateCalls).toEqual([]);
      expect(loopStateCalls).toEqual([]);
      const propagations = dispatcherCalls.filter(
        (c) => c.method === 'publishToNextModule'
          && c.eventName === 'system:locationCheck',
      );
      expect(propagations).toHaveLength(1);
      expect(propagations[0].opts).toEqual({ direction: 'up' });
    });
  });
});

describe('loopEvents — M3b strict action gate routing', () => {
  function propagationsOf(eventName) {
    return dispatcherCalls.filter(
      (c) => c.method === 'publishToNextModule' && c.eventName === eventName,
    );
  }
  function ignoredEvents() {
    return bus.published.filter((p) => p.name === 'loops:clickIgnored');
  }

  it('blocked verdict + "Same as above" → locationCheck is swallowed with feedback', () => {
    mockGateVerdict = { allowed: false, reason: 'emptyQueue', expectedRegion: null };

    handleUserLocationCheckForLoops({
      locationName: 'My Location',
      regionName: 'region_0_0',
    });

    expect(propagationsOf('user:locationCheck')).toHaveLength(0);
    expect(gameStateCalls).toEqual([]);
    const ignored = ignoredEvents();
    expect(ignored).toHaveLength(1);
    expect(ignored[0].data).toMatchObject({
      kind: 'location',
      regionName: 'region_0_0',
      reason: 'emptyQueue',
    });
  });

  it('blocked verdict + loopQueue "append" → the click still AUTHORS (planning is never gated)', () => {
    loopQueue = 'append';
    mockGateVerdict = { allowed: false, reason: 'notStarted', expectedRegion: null };
    setQueueEndRegion('region_0_0');

    handleUserLocationCheckForLoops({
      locationName: 'My Location',
      regionName: 'region_0_0',
    });

    expect(gameStateCalls).toEqual([
      { method: 'addLocationCheck', loc: 'My Location', region: 'region_0_0' },
    ]);
    expect(propagationsOf('user:locationCheck')).toHaveLength(0);
  });

  it('parkedLivePlay verdict → observes the action (charge/capture) and passes it through', () => {
    mockGateVerdict = { allowed: true, reason: 'parkedLivePlay' };

    handleUserLocationCheckForLoops({
      locationName: 'My Location',
      regionName: 'region_0_0',
    });

    expect(observeCalls).toEqual([
      { type: 'locationCheck', locationName: 'My Location', regionName: 'region_0_0' },
    ]);
    expect(propagationsOf('user:locationCheck')).toHaveLength(1);
    expect(ignoredEvents()).toEqual([]);
  });

  // ⛓ PANEL-CLICKS-2: the click's own field decides, never who else is at work.
  const LOC = { locationName: 'My Location', regionName: 'region_0_0' };
  const EXIT = { exitName: 'east', sourceRegion: 'region_0_0', destinationRegion: 'region_1_0', isDiscovered: true };

  for (const reason of ['parkedLivePlay', 'queueExecution', 'apNative', 'substrateNotGated', 'planningSource']) {
    it(`loopQueue + ${reason} → into the queue ONCE, and nothing is checked or moved (a bot at work included)`, () => {
      mockGateVerdict = { allowed: true, reason };
      loopQueue = 'append';
      setQueueEndRegion('region_0_0');
      handleUserLocationCheckForLoops(LOC);
      handleUserExitClickedForLoops(EXIT);
      expect(gameStateCalls.map((c) => c.method)).toEqual(['addLocationCheck', 'updatePath']);
      expect(dispatcherCalls).toEqual([]);
      expect(observeCalls).toEqual([]);
    });
  }

  for (const queue of ['append', 'rebuild']) {
    it(`loop mode off + loopQueue "${queue}" → the click acts, nothing is queued`, () => {
      mockLoopModeActive = false;
      loopQueue = queue;
      handleUserLocationCheckForLoops(LOC);
      handleUserExitClickedForLoops(EXIT);
      expect(dispatcherCalls).toHaveLength(2);
      expect([gameStateCalls, loopStateCalls]).toEqual([[], []]);
    });
  }

  it('⛓ a game\'s own check counts at once, after a click of a panel went to the queue', () => {
    mockGateVerdict = { allowed: true, reason: 'apNative' };
    loopQueue = 'append';
    setQueueEndRegion('region_0_0');
    handleUserLocationCheckForLoops(LOC);
    loopQueue = null;
    mockGateVerdict = { allowed: true, reason: 'noRegion' };
    // the mystery page's question (mysteryArchipelagoLogic.js), solved by hand
    const own = { locationName: 'Question 01', sourceModule: 'mysteryArchipelago', reportedByGame: true };
    handleUserLocationCheckForLoops(own);
    // … and one that names it (a maze pickup, a Flash game, an iframe game)
    const named = { ...LOC, sourceModule: 'iframe', reportedByGame: true };
    handleUserLocationCheckForLoops(named);
    expect(propagationsOf('user:locationCheck').map((c) => c.eventData)).toEqual([own, named]);
    expect(gameStateCalls).toHaveLength(1);
    expect(ignoredEvents()).toEqual([]);
  });

  it('exempt verdict (planningSource / queueExecution) → passes through without observation', () => {
    mockGateVerdict = { allowed: true, reason: 'queueExecution' };

    handleUserLocationCheckForLoops({
      locationName: 'My Location',
      regionName: 'region_0_0',
    });

    expect(observeCalls).toEqual([]);
    expect(propagationsOf('user:locationCheck')).toHaveLength(1);
  });

  it('fromLoop events never reach the gate at all', () => {
    mockGateVerdict = { allowed: false, reason: 'emptyQueue' };

    handleUserLocationCheckForLoops({
      locationName: 'My Location',
      regionName: 'region_0_0',
      fromLoop: true,
    });

    expect(gateCalls).toEqual([]);
    expect(propagationsOf('user:locationCheck')).toHaveLength(1);
  });

  it('blocked verdict + "Same as above" → exitClicked is swallowed with feedback', () => {
    mockGateVerdict = { allowed: false, reason: 'hardPause', expectedRegion: 'region_A' };

    handleUserExitClickedForLoops({
      exitName: 'east',
      sourceRegion: 'region_0_0',
      destinationRegion: 'region_1_0',
      isDiscovered: true,
    });

    expect(propagationsOf('user:exitClicked')).toHaveLength(0);
    const ignored = ignoredEvents();
    expect(ignored).toHaveLength(1);
    expect(ignored[0].data).toMatchObject({
      kind: 'exit',
      regionName: 'region_0_0',
      reason: 'hardPause',
      expectedRegion: 'region_A',
    });
  });

  it('parkedLivePlay verdict → exitClicked passes through (the move performs)', () => {
    mockGateVerdict = { allowed: true, reason: 'parkedLivePlay' };

    handleUserExitClickedForLoops({
      exitName: 'east',
      sourceRegion: 'region_0_0',
      destinationRegion: 'region_1_0',
      isDiscovered: true,
    });

    expect(propagationsOf('user:exitClicked')).toHaveLength(1);
  });

  describe('handleLoopExploreCompletedForLoops (new explore receiver)', () => {
    it('loop mode off → propagates to discovery untouched', () => {
      mockLoopModeActive = false;
      handleLoopExploreCompletedForLoops({ regionName: 'region_0_0' });
      expect(gateCalls).toEqual([]);
      expect(propagationsOf('loop:exploreCompleted')).toHaveLength(1);
    });

    it('fromLoop (queue execution) → propagates without gating or observation', () => {
      mockGateVerdict = { allowed: false, reason: 'emptyQueue' };
      handleLoopExploreCompletedForLoops({ regionName: 'region_0_0', fromLoop: true });
      expect(gateCalls).toEqual([]);
      expect(observeCalls).toEqual([]);
      expect(propagationsOf('loop:exploreCompleted')).toHaveLength(1);
    });

    it('parkedLivePlay → observes (charge + capture) and propagates to discovery', () => {
      mockGateVerdict = { allowed: true, reason: 'parkedLivePlay' };
      handleLoopExploreCompletedForLoops({ regionName: 'region_0_0' });
      expect(observeCalls).toEqual([
        { type: 'explore', regionName: 'region_0_0' },
      ]);
      expect(propagationsOf('loop:exploreCompleted')).toHaveLength(1);
    });

    it('blocked → swallowed with feedback; discovery never reveals anything', () => {
      mockGateVerdict = { allowed: false, reason: 'notStarted', expectedRegion: null };
      handleLoopExploreCompletedForLoops({ regionName: 'region_0_0' });
      expect(propagationsOf('loop:exploreCompleted')).toHaveLength(0);
      const ignored = ignoredEvents();
      expect(ignored).toHaveLength(1);
      expect(ignored[0].data).toMatchObject({ kind: 'explore', reason: 'notStarted' });
    });

    it('out-of-scope substrate (not mode-integrated) → propagates untouched', () => {
      mockGateVerdict = { allowed: true, reason: 'substrateNotGated' };
      handleLoopExploreCompletedForLoops({ regionName: 'jta_zone_1' });
      expect(observeCalls).toEqual([]);
      expect(propagationsOf('loop:exploreCompleted')).toHaveLength(1);
    });
  });
});
