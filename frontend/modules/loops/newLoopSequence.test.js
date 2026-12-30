/**
 * A new loop as the app's parts see it (⚖ the maintainer 2026-12-21, 0abe1df1, 6dbfdb3c): the real LoopState, GameState,
 * EventCoordinator, Bot loop runner and `fireLoopResetTeleport` on one bus. "The games" here are listeners that keep what
 * JtA's, omsi's and Noiz2sa's bridges keep: the last reset count, the room loaded last and whether they are the one shown.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installRafShim, makeStubStateManager, uninstallRafShim } from './testHarness.js';
import { LoopState } from './loopState.js';
import loopStateSingleton from './loopStateSingleton.js';
import { register as registerLoops } from './index.js';
import { GameState } from '../gameState/state.js';
import { EventCoordinator } from './eventCoordinator.js';
import { LoopModeRunner } from '../playbackBot/loopModeRunner.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { fireLoopResetTeleport } from '../resourceChannels/resourceChannelsLibrary.js';
import * as gameStateSingleton from '../gameState/singleton.js';

beforeAll(installRafShim);
afterAll(uninstallRafShim);

let gs, loops, log, games, dispatcher, bus, checked;

/** Regions S (the start), A, B: each a room of a coarse game of its own. */
beforeEach(() => {
  substrateRegistry.clear();
  centralRegistry.publicFunctions.clear();
  gameStateSingleton._testOnly_resetGameStateSingleton();
  checked = [];
  log = [];
  const subs = new Map();
  bus = {
    subscribe: (n, cb) => { subs.set(n, [...(subs.get(n) ?? []), cb]); return () => subs.set(n, subs.get(n).filter((c) => c !== cb)); },
    publish: (n, d) => { log.push(n); for (const cb of [...(subs.get(n) ?? [])]) cb(d); },
  };
  gs = gameStateSingleton.createGameStateSingleton(bus);
  loops = new LoopState();
  dispatcher = {
    publish: (name, data) => {
      if (name !== 'user:regionMove') return;
      log.push(`move ${data.sourceRegion}>${data.targetRegion}`);
      bus.publish('load', data.targetRegion);
      gs.setCurrentRegion(data.targetRegion, { ...(data.fromReset ? { fromReset: true } : {}), ...(data.fromLoop ? { fromLoop: true } : {}), ...(data.exitName ? { exitName: data.exitName } : {}) });
    },
    publishToNextModule: () => {},
  };
  const stateManager = { ...makeStubStateManager(), getLatestStateSnapshot: () => ({ checkedLocations: checked, inventory: {} }) };
  loops.setDependencies({ eventBus: bus, stateManager, dispatcher,
    gameState: { getState: () => gs, getPath: () => gs.getPath(), getCurrentRegion: () => gs.getCurrentRegion(), clearPath: () => gs.clearPath(),
      removeLocationCheckAt: (...a) => gs.removeLocationCheckAt(...a) } });
  // The games' bridges subscribe after Loops, so they hear a region change after it.
  games = ['S', 'A', 'B'].map((region) => {
    const game = { region, resets: 0, active: false };
    bus.subscribe('gameState:loopReset', () => { game.resets += 1; });
    bus.subscribe('load', (r) => { if (r === region) game.active = true; });
    bus.subscribe('gameState:regionChanged', (d) => { if (d.newRegion !== region) game.active = false; });
    return game;
  });
  substrateRegistry.register({ id: 'coarse', label: 'Coarse', panelComponentType: 'p', loadRegionEvent: 'x:load', captureShape: 'coarse',
    loopSupport: { queueActions: ['regionMove', 'locationCheck'], manual: true, record: true, playback: true } });
  centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', () => ({ substrate: 'coarse', manaEnabled: true }));
  centralRegistry.registerPublicFunction('loops', 'getLoopStartRegion', () => 'S');
  centralRegistry.registerPublicFunction('loops', 'announceForeignNewLoop', (d) => loops.announceForeignNewLoop(d));
  gs.setStartRegions(['S']);
  gs.setCurrentRegion('S');
  gs.setLoopModeActive(true);
  gs.updatePath('A', 'to A', 'S');
  gs.addLocationCheck('Chest', 'A');
  gs.updatePath('B', 'to B', 'A');
  log.length = 0;
});
afterEach(() => vi.useRealTimers());

const seen = (...names) => log.filter((n) => names.some((x) => n === x || n.startsWith(x)));
const NEW_LOOP = ['gameState:loopReset', 'move', 'loopState:loopReset'];
const ownManaOut = () => fireLoopResetTeleport({ sourceRegion: gs.getCurrentRegion(), dispatcher });
/** The player stands in A, whose block they play by hand. */
function park(mode) {
  dispatcher.publish('user:regionMove', { sourceRegion: 'S', targetRegion: 'A' });
  loops.setBlockMode('A', 1, mode);
  loops.currentActionIndex = 1;
  loops.currentAction = loops.getActionQueue()[1];
  loops.isProcessing = true;
  loops._processFrame(1);
  loops._processFrame(20);
  expect(loops.livePlayRegion()).toBe('A');
  log.length = 0;
}

describe('the last mana goes on leaving a block by hand', () => {
  for (const mode of ['manual', 'record']) {
    it(`${mode}: one new loop, begun once the move was told: the start's game is the one shown, and every game reset once`, () => {
      park(mode);
      gs.currentMana = 0.001;
      dispatcher.publish('user:regionMove', { sourceRegion: 'A', targetRegion: 'B', exitName: 'to B' });
      expect(seen(...NEW_LOOP)).toEqual(['move A>B', 'gameState:loopReset', 'move B>S', 'loopState:loopReset']);
      expect(games.map((g) => [g.region, g.resets, g.active])).toEqual([['S', 1, true], ['A', 1, false], ['B', 1, false]]);
      expect([gs.getCurrentRegion(), gs.getCurrentMana(), loops._recordingBlock, loops._manualActionEntered]).toEqual(['S', gs.getMaxMana(), null, false]);
    });
  }
  it('with mana left the block is left as ever', () => {
    park('manual');
    dispatcher.publish('user:regionMove', { sourceRegion: 'A', targetRegion: 'B', exitName: 'to B' });
    expect([seen(...NEW_LOOP), gs.getCurrentRegion(), loops._manualActionEntered]).toEqual([['move A>B'], 'B', false]);
  });
});

describe('gameState:manaEmpty', () => {
  it('comes after `gameState:manaChanged` was heard by all, also by a listener that subscribed after Loops', () => {
    park('manual');
    const heard = [];
    bus.subscribe('gameState:manaChanged', (d) => heard.push(d.current));
    gs.deductMana(5000);
    // the empty pool first, the full one of the new loop after it
    expect(heard).toEqual([0, gs.getMaxMana()]);
    expect(seen(...NEW_LOOP)).toEqual(['gameState:loopReset', 'move A>S', 'loopState:loopReset']);
  });
  it('with the no-reset debug setting no new loop comes of it', () => {
    park('manual');
    gs.noManaDepletionReset = true;
    gs.deductMana(5000);
    expect(seen(...NEW_LOOP)).toEqual([]);
  });
});

describe('auto-remove at a new loop', () => {
  beforeEach(() => {
    loops.autoRemoveCompleted = true;
    checked.push('Chest');
    const coordinator = Object.create(EventCoordinator.prototype);
    coordinator.loopUI = { getLoopState: () => loops, _handleLoopReset: () => {}, _updateManaDisplay: () => {} };
    bus.subscribe('loopState:loopReset', (d) => coordinator._handleLoopReset(d));
  });
  const names = () => loops.getActionQueue().map((a) => a.locationName ?? a.destinationRegion);
  it('a stopped queue stays stopped after a game\'s own mana-out', () => {
    ownManaOut();
    expect([names(), loops.isProcessing]).toEqual([['A', 'B'], false]);
  });
  it('a removal by hand from a stopped queue starts it, as ever', () => {
    loops.removeAction(1);
    expect([names(), loops.isProcessing]).toEqual([['A', 'B'], true]);
  });
  it('auto-restart at the end: the finished check goes, and the queue runs from its first action', () => {
    loops.setAutoRestartQueue(true);
    loops.isProcessing = true;
    loops.currentActionIndex = 2;
    loops.currentAction = loops.getActionQueue()[2];
    loops._passManaSpent = 5;
    loops._completeCurrentAction();
    expect([names(), loops.isProcessing, loops.currentActionIndex, loops.currentAction.destinationRegion]).toEqual([['A', 'B'], true, 0, 'A']);
    expect(seen(...NEW_LOOP).filter((n) => n !== 'move A>B')).toEqual(['gameState:loopReset', expect.stringMatching(/>S$/), 'loopState:loopReset']);
  });
});

describe('a game runs out of mana', () => {
  it.each([[false, 0, ['A', 'Chest', 'B']], [true, 1, ['A', 'B']]])('with Loop mode %s: Loops says it %i times, and the queue is %j', (on, told, queue) => {
    const path = gs.getPath();
    gs.setLoopModeActive(on);
    gs.setPath(path); // off, the entries that weren't done went with it
    loops.setAutoRemoveCompleted(true);
    checked.push('Chest'); // checked since: an auto-remove at a new loop takes it out
    const loopUI = { isLoopModeActive: on, getLoopState: () => loops };
    for (const f of ['_updateManaDisplay', '_handleLoopReset', 'renderLoopPanel', '_scheduleRender', '_updateRegionsInQueue', '_updateLoopStats']) loopUI[f] = () => {};
    new EventCoordinator(bus, loopUI, loops).subscribeToEvents();
    log.length = 0;
    fireLoopResetTeleport({ sourceRegion: 'S', dispatcher });
    expect([seen('gameState:loopReset').length, seen('move').length, seen('loopState:loopReset').length]).toEqual([1, 1, told]);
    expect([loops.getActionQueue().map((a) => a.locationName ?? a.destinationRegion), loops.isProcessing]).toEqual([queue, false]);
  });
});

describe('the Playback Bot\'s loops', () => {
  function runner() {
    loops.costDataManager = { isLoaded: () => true };
    return new LoopModeRunner({ getLoopState: () => loops, getGameState: () => gs, getStartRegion: () => 'S',
      substrateLoopPlanner: () => ({ substrateId: 'coarse', planLoop: () => null }), isSubstrateRegion: () => true, subscribe: bus.subscribe,
      onStatus: () => {}, onFinished: () => {} });
  }
  it.each([['at the start', 'S'], ['elsewhere', 'A']])('the player %s: one reset, one move from where they really are, one end; after a mana-out the next plan starts in that new loop', async (_w, here) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const bot = runner();
    const planned = vi.spyOn(bot, '_substratePlan').mockImplementation(() => ({ kind: 'check', key: `k${planned.mock.calls.length}`, reason: 'r', region: 'A',
      path: [{ type: 'regionMove', sourceRegion: 'S', destinationRegion: 'A', exitUsed: 'to A', instanceNumber: 1 }] }));
    gs.setCurrentRegion(here);
    log.length = 0;
    bot.start();
    expect(seen(...NEW_LOOP)).toEqual(['gameState:loopReset', `move ${here}>S`, 'loopState:loopReset']);
    dispatcher.publish('user:regionMove', { sourceRegion: 'S', targetRegion: 'A', fromLoop: true });
    log.length = 0;
    ownManaOut();
    vi.advanceTimersByTime(0);
    expect(seen(...NEW_LOOP)).toEqual(['gameState:loopReset', 'move A>S', 'loopState:loopReset']);
    expect([planned.mock.calls.length, loops.isProcessing, loops.currentActionIndex, gs.getCurrentMana()]).toEqual([2, true, 0, gs.getMaxMana()]);
    // a loop whose queue ran out has no new loop yet: the next plan begins one
    log.length = 0;
    bus.publish('loopState:queueCompleted', {});
    vi.advanceTimersByTime(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(seen(...NEW_LOOP)).toEqual(['gameState:loopReset', 'move S>S', 'loopState:loopReset']);
    expect(planned).toHaveBeenCalledTimes(3);
    bot.stop();
  });
});

describe('a refused Bot walk with the loop runner on', () => {
  /** The runner plays a plan whose Bot block is refused at once (`loopState:botWalkFailed`), for ten seconds. */
  function refusedFor10s({ play = () => {} } = {}) {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    loops.costDataManager = { isLoaded: () => true };
    const bot = new LoopModeRunner({ getLoopState: () => loops, getGameState: () => gs, getStartRegion: () => 'S',
      substrateLoopPlanner: () => ({ substrateId: 'coarse', planLoop: () => null }), isSubstrateRegion: () => true, subscribe: bus.subscribe,
      onStatus: (t) => statuses.push(t), onFinished: () => {} });
    const statuses = [];
    vi.spyOn(bot, '_substratePlan').mockImplementation(() => ({ kind: 'check', key: 'k', reason: 'r', region: 'S',
      path: [{ type: 'locationCheck', sourceRegion: 'S', locationName: 'Chest', instanceNumber: 1 }] }));
    const refuse = () => bus.publish('loopState:botWalkFailed', { region: 'S', reason: 'no walk' });
    bus.subscribe('loopState:queueUpdated', () => { if (loops.isProcessing) queueMicrotask(refuse); });
    bot.start();
    log.length = 0;
    const newLoops = () => seen('gameState:loopReset').length;
    const counts = [];
    for (let s = 0; s < 10; s += 1) {
      refuse();
      play();
      vi.advanceTimersByTime(1000);
      counts.push(newLoops());
    }
    bot.stop();
    return { counts, statuses: [...new Set(statuses)] };
  }
  it('nothing played: it keeps trying every second with the same words, in ONE loop, and no game is reset again', () => {
    const { counts, statuses } = refusedFor10s();
    expect(counts.at(-1)).toBe(0);
    expect(statuses).toContain('waiting: the Bot block in S stopped — no walk');
  });
  it('the player played between two tries (mana spent): the next try begins a new loop, every time', () => {
    const { counts } = refusedFor10s({ play: () => gs.deductMana(5) });
    expect(counts).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
});

describe('the start room loaded again under the player', () => {
  it('a load that throws leaves no focus lock behind', () => {
    const { publish } = dispatcher;
    loops.dispatcher = { ...dispatcher, publish: () => { throw new Error('load'); } };
    expect(() => loops._movePlayerToLoopStart({ always: true })).toThrow('load');
    expect(loops.isStartReload()).toBe(false);
    loops.dispatcher = { publish };
  });
  it('no panel comes to the front for it: `loops.isFocusLocked` says so to every game', () => {
    const fns = {};
    vi.stubGlobal('document', { createElement: () => ({}), head: { appendChild: () => {} } }); // the module adds its stylesheet
    registerLoops(new Proxy({}, { get: (_t, k) => (k === 'registerPublicFunction' ? (_m, name, fn) => { fns[name] = fn; } : () => {}) }));
    const answers = [];
    const saved = loopStateSingleton._startReload;
    for (const reload of [false, true]) { loopStateSingleton._startReload = reload; answers.push(fns.isFocusLocked()); }
    loopStateSingleton._startReload = saved;
    // "Auto-open games" off holds everywhere, whatever panel is in front (⚖ the maintainer 2026-12-26).
    for (const on of [true, false]) { loopStateSingleton.autoOpenGames = on; answers.push(fns.isFocusLocked()); }
    loopStateSingleton.autoOpenGames = true;
    delete globalThis.document;
    expect(answers).toEqual([false, true, false, true]);
  });
  it('a start from the first action is no new loop: the player at the start is not sent there', () => {
    loops.setPaused(false);
    expect(seen(...NEW_LOOP)).toEqual([]);
  });
});
