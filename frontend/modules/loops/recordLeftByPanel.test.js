/**
 * A room on Record that is left by a click in a panel (the Exits, Regions, Region Graph, Region Map or Menu panel) and not
 * through the game's own way out: nothing is saved, never the recording of another visit, the room stays on Record and the
 * Loops panel says so (⚖ the maintainer 2026-12-21, f53204c9-8bd0-4f27-9783-0ebe89f379af: "Save nothing, say so"). Through
 * the door everything is as it was.
 *
 * Real: LoopState and its gate, the gameState and procgenPlayer modules, the maze panel with its keys, the store of the
 * recordings. A panel's click is its `user:regionMove`, as that panel sends it.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installRafShim, makeStubStateManager, makeTicker, uninstallRafShim } from './testHarness.js';
import { LoopState } from './loopState.js';
import { LoopUI } from './loopUI.js';
import { LoopBlockBuilder } from './loopBlockBuilder.js';
import { isPanelMove } from './loopModeExemptions.js';
import { getSavedQueues, saveQueue, _testOnly_clearAll } from './savedQueueStore.js';
import { hashRulesData } from '../shared/rulesHash.js';
import * as gameState from '../gameState/index.js';
import { getGameStateSingleton, _testOnly_resetGameStateSingleton } from '../gameState/singleton.js';
import * as procgenPlayer from '../procgenPlayer/index.js';
import { START_HOP_SOURCE } from '../procgenPlayer/index.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import discoveryStateSingleton from '../discovery/singleton.js';
import { MazeRoomUI } from '../mazeRoom/mazeRoomUI.js';
import { substrateRegistryEntry as mazeEntry } from '../mazeRoom/mazeRoomLibrary.js';
import * as jta from '../jtaSubstrateWrapper/jtaSubstrateWrapperLibrary.js';
import * as omsi from '../omsiSubstrateWrapper/omsiSubstrateWrapperLibrary.js';
import { MOVE_SOURCE_EXIT } from '../menuPanel/menuPanelEngine.js';
import { pathSourceFor } from '../regionView/clickActions.js';
import { PANEL_ID as REGION_MAP } from '../regionMap/regionMapClickActions.js';

beforeAll(installRafShim);
afterAll(uninstallRafShim);

/** A corridor x = 1..5 entered at x = 3, with an exit at each end. */
const corridor = (name, west, east) => ({
  width: 7, height: 3, tiles: Array.from({ length: 21 }, (_, i) => (i > 7 && i < 13 ? 0 : 1)), entrance: { x: 3, y: 1 }, manaEnabled: true,
  exits: [[west, 1], [east, 5]].map(([to, x]) => ({ exit_id: `${name} -> ${to}`, exitName: `${name} -> ${to}`, targetRegion: to, x, y: 1 })),
});
const OWN = { jta: jta.substrateRegistryEntry, omsi: omsi.substrateRegistryEntry };
/** What the game's bridge sends before its own region move: a visit of `n` actions. */
const VISIT = {
  jta: (n) => jta.ingestVisitRecording({ region: 'B', departureExitId: 'B -> D', actions: Array.from({ length: n }, (_, i) => ({ type: 'task', task_id: i + 1, reps: 1 })) }),
  omsi: (n) => omsi.ingestVisitRecording({ departureExitId: 'B -> D', actions: Array.from({ length: n }, (_, i) => ({ name: `Act ${i}`, loops: 1, loopsType: 'actions' })) }),
};
const ROOMS = { A: ['C', 'B'], B: ['A', 'D'], C: ['A', 'D'], D: ['B', 'A'], Cave: ['A', 'D'] };
/** `east`: what kind of room is behind A's east door. */
const rulesFor = (east) => ({
  start_regions: { 1: ['Menu'] },
  regions: { 1: { Menu: { exits: [{ name: 'GameStart', connected_region: 'A' }] },
    ...Object.fromEntries(Object.entries(ROOMS).map(([r, tos]) => [r, { exits: tos.map((t) => ({ name: `${r} -> ${t}`, connected_region: t })), locations: [] }])) } },
  preset_sidecars: { 1: Object.fromEntries(Object.entries(ROOMS).map(([r, tos]) => [r, r === 'B' && east !== 'maze'
    ? { substrate: east, playable_payload: {} } : { substrate: 'maze', playable_payload: corridor(r, ...tos) }])) },
});

let w;
async function world(east = 'maze') {
  _testOnly_clearAll();
  _testOnly_resetGameStateSingleton();
  procgenPlayer._testOnly_resetModuleState();
  substrateRegistry.clear();
  centralRegistry.publicFunctions.clear();
  const subs = new Map();
  const told = [];
  const bus = {
    publish: (e, d) => { told.push([e, d]); for (const f of [...(subs.get(e) ?? [])]) f(d); },
    subscribe: (e, f) => { subs.set(e, [...(subs.get(e) ?? []), f]); return () => subs.set(e, subs.get(e).filter((g) => g !== f)); },
    unsubscribe: (e, f) => subs.set(e, (subs.get(e) ?? []).filter((g) => g !== f)), registerPublisher: () => {},
  };
  const receivers = {};
  const dispatcher = {
    publish: (name, d) => { if (name === 'user:regionMove') receivers.procgenPlayer(d); },
    publishToNextModule: (from, name, d) => { if (name === 'user:regionMove' && from === 'procgenPlayer') receivers.gameState(d); },
  };
  const registration = (id) => new Proxy({
    registerDispatcherReceiver: (...a) => { const i = a.indexOf('user:regionMove'); if (i >= 0) receivers[id] = a[i + 1]; },
    registerPublicFunction: (m, f, fn) => centralRegistry.registerPublicFunction(m, f, fn),
  }, { get: (o, k) => o[k] ?? (() => {}) });
  const loops = new LoopState();
  const api = { getEventBus: () => bus, getDispatcher: () => dispatcher, getModuleSettings: async () => ({}),
    getLogger: () => ({ warn() {}, info() {}, error() {}, debug() {} }),
    getModuleFunction: (m, f) => (f === 'gateSubstrateAction' ? (q) => loops.evaluateActionGate(q).allowed : null) };
  const panel = new MazeRoomUI(null, {});
  panel.render = () => {};
  substrateRegistry.register({ ...mazeEntry, takeLastRecording: () => panel._takeLastRecording(), getPlaybackController: () => null });
  if (east !== 'maze') substrateRegistry.register(OWN[east] ? { ...OWN[east], deserializeWorld: () => ({}) }
    : { id: east, label: east, panelComponentType: `${east}Panel`, loadRegionEvent: `${east}:loadRegion`, deserializeWorld: () => ({}), loopSupport: { manual: true } });
  await gameState.register(registration('gameState'));
  await gameState.initialize('gameState', 0, api);
  procgenPlayer.register(registration('procgenPlayer'));
  await procgenPlayer.initialize('procgenPlayer', 0, api);
  const gs = getGameStateSingleton();
  loops.setDependencies({ eventBus: bus, dispatcher, stateManager: makeStubStateManager(), gameState: {
    getState: () => gs, getPath: () => gs.getPath(), getCurrentRegion: () => gs.getCurrentRegion(), getCurrentMana: () => gs.getCurrentMana(),
    getMaxMana: () => gs.getMaxMana(), refillMana: () => gs.refillMana() } });
  MazeRoomUI.moduleApis = { dispatcher };
  // the queue's walks: the panel listens and answers on the app's own bus
  bus.subscribe('loops:substrateActionBegan', (d) => panel._onLoopsSubstrateActionBegan(d));
  panel._publishLoopsCompleted = (completed) => bus.publish('loops:substrateActionCompleted', { completed });
  bus.subscribe('maze:loadRegion', (p) => { panel.applyLoadedRegion(p); panel.externalInventory = new Map(); });
  const rules = rulesFor(east);
  bus.publish('stateManager:rawJsonDataLoaded', { rawJsonData: rules, selectedPlayerInfo: { playerId: '1' } });
  gs.setStartRegions(['Menu']);
  gs.reset();
  gs.maxMana = gs.currentMana = 10000; // enough for every walk here
  const press = (k, n = 1) => { for (let i = 0; i < n; i += 1) panel._handleKeydown({ key: k, shiftKey: false, preventDefault() {} }); };
  const go = (region, extra = {}) => dispatcher.publish('user:regionMove', { sourceRegion: gs.getCurrentRegion(), targetRegion: region, ...extra });
  /** The queue parks on its action `i`, the player standing there. */
  const park = (i) => {
    loops.currentActionIndex = i; loops.currentAction = loops.getActionQueue()[i]; loops.isProcessing = true; loops.isPaused = false;
    makeTicker()(loops);
  };
  const saved = (region, kind = 'maze') => getSavedQueues(hashRulesData(rules), region, kind).map((s) => [s.actions.reduce((n, a) => n + (a.loops ?? 1), 0), s.departureExitId]);
  w = { bus, told, loops, gs, panel, rules, press, go, park, saved, dispatcher, subs,
    message: () => told.filter(([e]) => e === 'loops:recordingNotSaved').map(([, d]) => d) };
  return w;
}

/** Queue Menu -> A -> B with A on Record, the player in A one step into the room, and the queue parked there. */
async function recordA({ leftover = null, east = 'maze', mode = 'record' } = {}) {
  await world(east);
  if (leftover) { // a visit by hand, out by its door: nobody pulls that recording
    w.go(leftover, { fromLoop: true });
    w.press('ArrowRight', 2);
    expect(w.panel._lastVisitRecording).toMatchObject({ regionName: leftover });
    w.go('Menu', { fromLoop: true });
  }
  w.gs.setLoopModeActive(true);
  w.gs.setPath?.([]);
  w.gs.updatePath('A', 'GameStart', 'Menu');
  w.gs.updatePath('B', 'A -> B', 'A');
  w.go('A', { fromLoop: true });
  w.loops.setBlockMode('A', 1, mode);
  w.park(1);
  expect(w.loops.livePlayRegion()).toBe(mode === 'bot' ? null : 'A');
}

const CLICKS = {
  'the Exits panel': { source: 'regionsModule:exitClicked', updatePath: true },
  'the Regions panel': { source: 'regionBlockBuilder', updatePath: true },
};
const DOOR = { B: 'ArrowRight', C: 'ArrowLeft' };

beforeEach(() => {
  for (const m of ['log', 'info', 'warn']) vi.spyOn(console, m).mockImplementation(() => {});
  discoveryStateSingleton.eventBus = { publish: () => {} };
});
afterEach(() => { MazeRoomUI.moduleApis = undefined; vi.useRealTimers(); vi.restoreAllMocks(); });

describe('a maze on Record', () => {
  for (const leftover of [null, 'Cave', 'A']) {
    const left = leftover === null ? 'no leftover' : `a leftover of ${leftover === 'A' ? 'an earlier visit to the room' : 'another room'}`;
    for (const [to, wanted] of [['B', true], ['C', false]]) {
      const exit = `${wanted ? 'the wanted' : 'another'} exit, ${left}`;
      for (const [name, tag] of Object.entries(CLICKS)) {
        it(`${name}, ${exit}: nothing saved, still on Record, told once`, async () => {
          await recordA({ leftover });
          w.press('ArrowRight');
          w.go(to, { exitName: `A -> ${to}`, ...tag });
          expect(w.gs.getCurrentRegion()).toBe(to);
          expect(w.saved('A')).toEqual([]);
          expect(w.loops.getBlockMode('A', 1)).toBe('record');
          expect(w.message()).toEqual([{ region: 'A', instance: 1, why: mazeEntry.loopSupport.recordingNotSavedWhy }]);
          expect(w.loops._offQueue !== null).toBe(!wanted);
          expect(w.told.some(([e]) => e === 'loopState:queueLeftPlan')).toBe(!wanted);
          expect(w.panel._takeLastRecording()).toBeNull();
        });
      }
      it(`the door, ${exit}: saved, plays from now on, and nothing told`, async () => {
        await recordA({ leftover });
        w.press(DOOR[to], 2);
        expect(w.gs.getCurrentRegion()).toBe(to);
        expect(w.saved('A')).toEqual([[2, `A -> ${to}`]]); // ⚖ the maintainer 2026-12-25, 26868368
        expect(w.loops.hasBoundRecording('A', 1)).toBe(true);
        expect(w.loops.getBlockMode('A', 1)).toBe('playback');
        expect(w.message()).toEqual([]);
        expect(w.loops._offQueue !== null).toBe(!wanted);
      });
    }
  }

  for (const east of ['flash_seedling', 'text_adventure']) {
    it(`the door into a ${east} room: saved`, async () => {
      await recordA({ leftover: 'Cave', east });
      w.press('ArrowRight', 2);
      expect(w.gs.getCurrentRegion()).toBe('B');
      expect(w.saved('A')).toEqual([[2, 'A -> B']]);
      expect(w.message()).toEqual([]);
    });
  }

  for (const [name, source] of [['the Region Graph', pathSourceFor('regionGraph')], ['the Region Map', pathSourceFor(REGION_MAP)], ['the Menu panel', MOVE_SOURCE_EXIT]]) {
    it(`a click in ${name}: nothing saved, and told`, async () => {
      await recordA({ leftover: 'Cave' });
      w.go('B', { exitName: 'A -> B', source });
      expect(w.saved('A')).toEqual([]);
      expect(w.loops.getBlockMode('A', 1)).toBe('record');
      expect(w.message()).toEqual([{ region: 'A', instance: 1, why: mazeEntry.loopSupport.recordingNotSavedWhy }]);
    });
  }

  it('a new loop in the middle of it: nothing saved, nothing told', async () => {
    await recordA({ leftover: 'Cave' });
    w.press('ArrowRight');
    w.loops.restartFromStart({ autoStart: false });
    expect(w.gs.getCurrentRegion()).not.toBe('B');
    expect(w.saved('A')).toEqual([]);
    expect(w.message()).toEqual([]);
  });

  it('a door that leaves no recording (a crossing in a shared level, the NES view) is not told as a panel', async () => {
    await recordA({ leftover: 'Cave' });
    w.go('B', { exitName: 'A -> B' });
    expect(w.saved('A')).toEqual([]);
    expect(w.loops.getBlockMode('A', 1)).toBe('record');
    expect(w.message()).toEqual([]);
  });

  it('a recording saved before is left alone, and the unsaved visit leaves nothing for the next block', async () => {
    await recordA();
    w.press('ArrowRight', 2);
    const before = getSavedQueues(hashRulesData(w.rules), 'A', 'maze');
    expect(before).toHaveLength(1);
    w.go('A', { fromLoop: true });
    w.gs.updatePath('D', 'B -> D', 'B');
    w.loops.setBlockMode('A', 1, 'record');
    w.loops.setBlockMode('B', 1, 'record');
    w.park(1);
    w.press('ArrowLeft');
    w.loops._annotationTracker.noteXp(99);
    w.go('B', { exitName: 'A -> B', ...CLICKS['the Exits panel'] });
    expect(getSavedQueues(hashRulesData(w.rules), 'A', 'maze')).toEqual(before);
    expect([w.loops._annotationTracker, w.loops._liveCaptureBuffer, w.loops._recordingBlock]).toEqual([null, [], null]);
    w.park(2);
    const { x } = w.panel.state.player_pos;
    w.press('ArrowRight', 5 - x);
    expect(w.gs.getCurrentRegion()).toBe('D');
    expect(w.saved('B')).toEqual([[5 - x, 'B -> D']]);
  });
});

describe.each(['jta', 'omsi'])('%s on Record', (kind) => {
  /** Queue Menu -> A -> B -> D, B being the game's room, parked in B on Record; `old`: actions of a visit nobody pulled. */
  async function recordB(old = 0) {
    await world(kind);
    OWN[kind].takeLastRecording();
    w.gs.setLoopModeActive(true);
    w.gs.updatePath('A', 'GameStart', 'Menu'); w.gs.updatePath('B', 'A -> B', 'A'); w.gs.updatePath('D', 'B -> D', 'B');
    w.go('B', { fromLoop: true });
    if (old) VISIT[kind](old);
    w.loops.setBlockMode('B', 1, 'record');
    w.park(2);
    expect(w.loops.livePlayRegion()).toBe('B');
  }
  const why = 'you left by a panel, not inside the game';

  for (const old of [0, 3]) for (const [name, tag] of Object.entries(CLICKS)) for (const [to, wanted] of [['D', true], ['A', false]]) {
    it(`${name}, ${wanted ? 'the wanted' : 'another'} exit, ${old ? 'a' : 'no'} leftover: nothing saved, still on Record, told`, async () => {
      await recordB(old);
      w.go(to, { exitName: `B -> ${to}`, ...tag });
      expect(w.saved('B', kind)).toEqual([]);
      expect(w.loops.getBlockMode('B', 1)).toBe('record');
      expect(w.message()).toEqual([{ region: 'B', instance: 1, why }]);
      expect(w.loops._offQueue !== null).toBe(!wanted);
    });
  }

  it("the game's own way out, a leftover present: this visit saved, nothing told", async () => {
    await recordB(3);
    VISIT[kind](1);
    w.go('D', { exitName: 'B -> D' });
    expect(w.saved('B', kind)).toEqual([[1, 'B -> D']]);
    expect(w.loops.getBlockMode('B', 1)).toBe('playback');
    expect(w.message()).toEqual([]);
  });

  it('a visit told only after the block parked is not saved by a panel, and gives way to this visit at its own way out', async () => {
    await recordB();
    VISIT[kind](3);
    w.go('D', { exitName: 'B -> D', ...CLICKS['the Exits panel'] });
    expect(w.saved('B', kind)).toEqual([]);
    await recordB();
    VISIT[kind](3);
    VISIT[kind](1);
    w.go('D', { exitName: 'B -> D' });
    expect(w.saved('B', kind)).toEqual([[1, 'B -> D']]);
  });
});

describe('the room after one that a walker left', () => {
  const step = () => { for (let i = 0; i < 40 && w.gs.getCurrentRegion() === 'A'; i += 1) w.panel._visualizer.step(); };
  const WALKS = {
    'the keys': { mode: 'manual', walk: () => w.press('ArrowRight', 2) },
    'a Bot block': { mode: 'bot', walk: step },
    'the Playback Bot': { mode: 'manual', walk: () => { w.panel.getPlaybackController().walkTo({ kind: 'exit', name: 'A -> B' }); step(); } },
'the play button': { mode: 'manual', walk: () => { for (let i = 0; i < 40 && w.gs.getCurrentRegion() === 'A'; i += 1) w.panel._playByHand('step'); } },
    // Explore stays in its room; the play button pressed after it leaves
    'Explore, then the play button': { mode: 'manual', walk: () => {
      w.panel.fogEnabled = true;
      w.panel._expandFogVisibility(w.panel._computeVisibleAt(w.panel.state.player_pos)); // what the room's load does with the fog on
      const from = w.panel.state.player_pos.x;
      w.panel._onExploreButtonClick();
      for (let i = 0; i < 40 && w.panel._directExploreActive; i += 1) w.panel._visualizer.step();
      expect([w.gs.getCurrentRegion(), w.panel._directExploreActive]).toEqual(['A', false]);
      expect(w.panel.state.player_pos.x).not.toBe(from);
      WALKS['the play button'].walk();
    } },
  };
  for (const [who, { mode, walk }] of Object.entries(WALKS)) {
    it(`${who}: the next room, walked by keys through its door, is saved as played`, async () => {
      await recordA({ mode });
      w.gs.updatePath('D', 'B -> D', 'B');
      walk();
      expect(w.gs.getCurrentRegion()).toBe('B');
      expect(w.saved('A')).toEqual([]);
      w.loops.setBlockMode('B', 1, 'record');
      w.park(2);
      const { x } = w.panel.state.player_pos;
      w.press('ArrowRight', 5 - x);
      expect(w.gs.getCurrentRegion()).toBe('D');
      expect(w.saved('B')).toEqual([[5 - x, 'B -> D']]);
      expect(w.message()).toEqual([]);
    });
  }

  it('the queue of keys is empty and takes a key, wherever the walk arrives', async () => {
    for (const spawn of [null, { x: 3, y: 1 }]) {
      await recordA({ mode: 'bot' });
      const load = w.panel.applyLoadedRegion.bind(w.panel);
      w.panel.applyLoadedRegion = (p) => {
        load(p);
        if (spawn && p.region_id === 'B') { w.panel.state.player_pos = { x: 1, y: 1 }; w.panel._visualizer.setWorld(w.panel.world, 'B', { spawnAt: spawn }); }
      };
      step();
      expect(w.gs.getCurrentRegion()).toBe('B');
      expect([w.panel._mazeQueue.cursor, w.panel._mazeQueue.length]).toEqual([0, 0]);
      const { x } = w.panel.state.player_pos;
      w.press('ArrowRight');
      expect(w.panel.state.player_pos.x).toBe(x + 1);
    }
  });

  it('an exit that leads back to its own room: the visit after it is a new one, and it is the one that is saved', async () => {
    await world();
    w.go('A', { fromLoop: true });
    const first = w.panel._visitRecording;
    w.panel._onVisualizerExitCross({ exit_id: 'round', exitName: 'round', targetRegion: 'A' }, 'A');
    expect(w.panel._visitRecording).not.toBeNull();
    expect(w.panel._visitRecording).not.toBe(first);
    w.press('ArrowRight', 2);
    expect(w.panel._takeLastRecording()).toMatchObject({ regionName: 'A', departureExitId: 'A -> B', actions: [{ actionId: 'E' }] });
  });
});

describe('a room whose substrate has no recorder of its own', () => {
  it('records the exit however it was taken: a panel is as good as a door', async () => {
    await world('text_adventure');
    substrateRegistry.get('text_adventure').loopSupport = { manual: true, record: true, playback: true };
    w.gs.setLoopModeActive(true);
    w.gs.updatePath('A', 'GameStart', 'Menu'); w.gs.updatePath('B', 'A -> B', 'A'); w.gs.updatePath('D', 'B -> D', 'B');
    w.go('B', { fromLoop: true });
    w.loops.setBlockMode('B', 1, 'record');
    w.park(2);
    w.go('D', { exitName: 'B -> D', ...CLICKS['the Exits panel'] });
    expect(w.loops.getBlockMode('B', 1)).toBe('playback');
    expect(w.message()).toEqual([]);
  });
});

describe('isPanelMove', () => {
  it('names the panels, not the presence of a source', () => {
    for (const source of ['regionsModule:exitClicked', 'regionBlockBuilder', MOVE_SOURCE_EXIT, pathSourceFor('regionGraph')]) {
      expect(isPanelMove({ source })).toBe(true);
      for (const own of ['fromLoop', 'fromReset', 'restart']) expect(isPanelMove({ source, [own]: true })).toBe(false);
    }
    for (const source of [undefined, null, '', 'seedlingRegionGlue', START_HOP_SOURCE, 'apcalc', 'gameState-init']) expect(isPanelMove({ source })).toBe(false);
    expect(isPanelMove(undefined)).toBe(false);
  });
});

describe('the sentence', () => {
  /** The panel's two banner lines, with the real handlers on them. */
  function banners(settings = {}) {
    const line = () => ({ style: { display: 'none' }, textContent: '' });
    const els = { '#loop-feedback-banner': line(), '#loop-state-banner': line() };
    const subs = {};
    const ui = Object.create(LoopUI.prototype);
    Object.assign(ui, { eventBus: { subscribe: (e, f) => { const also = subs[e]; subs[e] = (d) => { also?.(d); f(d); }; return () => { delete subs[e]; }; }, unsubscribe() {} },
      rootElement: { querySelector: (s) => els[s] ?? null, querySelectorAll: () => [] }, ...settings });
    ui.loopBlockBuilder = new LoopBlockBuilder(ui);
    ui.attachInternalListeners();
    return { ui, subs, feedback: els['#loop-feedback-banner'], state: els['#loop-state-banner'] };
  }

  it('word for word, 5 seconds, beside the paused line', () => {
    vi.useFakeTimers();
    const { subs, feedback, state } = banners();
    subs['loops:recordingNotSaved']({ region: 'Old Maze', instance: 1, why: mazeEntry.loopSupport.recordingNotSavedWhy });
    subs['loopState:queueLeftPlan']({ actualRegion: 'C', expectedRegion: 'B', reason: 'manualWrongRegion' });
    expect(feedback.textContent).toBe('Recording of Old Maze not saved: you left without walking through its door.');
    expect([feedback.style.display, state.style.display]).toEqual(['block', 'block']);
    vi.advanceTimersByTime(4999);
    expect(feedback.style.display).toBe('block');
    vi.advanceTimersByTime(1);
    expect([feedback.style.display, state.style.display]).toEqual(['none', 'block']);
  });

  it('left by a panel to a room the queue skips to: both lines in one, for 5 seconds; when the queue fits nowhere, the first stays', () => {
    vi.useFakeTimers();
    const lost = 'Recording of Old Maze not saved: you left without walking through its door.', skip = 'The queue skipped to C: you left by another exit.';
    const { subs, feedback } = banners();
    const lose = () => subs['loops:recordingNotSaved']({ region: 'Old Maze', instance: 1, why: mazeEntry.loopSupport.recordingNotSavedWhy });
    const skips = (goesOnIn) => subs['loopState:queueLeftPlan']({ actualRegion: 'C', expectedRegion: 'B', reason: 'manualWrongRegion', goesOnIn });
    const shown = () => (feedback.style.display === 'block' ? feedback.textContent : null);
    skips('C');
    expect(shown()).toBe(skip);
    skips(null);
    expect(shown()).toBeNull();
    lose();
    expect(shown()).toBe(lost);
    skips('C');
    expect(shown()).toBe(`${lost} ${skip}`);
    skips(null);
    expect(shown()).toBe(lost);
    lose();
    skips('C');
    vi.advanceTimersByTime(4999);
    expect(shown()).toBe(`${lost} ${skip}`);
    vi.advanceTimersByTime(1);
    expect(shown()).toBeNull();
    skips('C');
    expect(shown()).toBe(skip); // the first is over
    subs['loopState:queueLeftPlan']({ actualRegion: 'C', expectedRegion: 'B', reason: 'recordingLeft', goesOnIn: 'C' });
    expect(shown()).toBe('The queue skipped to C: the recording left by another exit.');
  });

  it("the room's name is the block header's: a second visit says so, an undiscovered region is not named", () => {
    vi.useFakeTimers();
    const { subs, feedback } = banners({ isDiscoveryModeActive: true, discoverySettings: {} });
    const known = vi.spyOn(discoveryStateSingleton, 'isRegionDiscovered').mockReturnValue(true);
    subs['loops:recordingNotSaved']({ region: 'Old Maze', instance: 2 });
    expect(feedback.textContent).toMatch(/^Recording of Old Maze \(2\) not saved:/);
    known.mockReturnValue(false);
    subs['loops:recordingNotSaved']({ region: 'Old Maze', instance: 1 });
    expect(feedback.textContent).toMatch(/^Recording of \?\?\? not saved:/);
  });
});
