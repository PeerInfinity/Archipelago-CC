/**
 * A maze recording holds the step onto the exit, and a playback that ends before the exit hands the room to the player
 * (⚖ the maintainer 2026-12-22: 02eac6b0, acaf802a, 252fd232, 769d9b82, 1c9b3747, 3ec23db6).
 *
 * Real: LoopState, its gate, the store of the recordings, the gameState module, the maze panel with its keys and its replay,
 * the Loops panel's lines. procgenPlayer is played by `move`: the gate, then the room, then the region. The queue is
 * A → B → D; A is left by hand, the block under test is B, at queue index 1.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flatStepPrices } from '../mazeRoom/mazeStepCharge.fixtures.js';

const held = vi.hoisted(() => ({ ls: null }));
vi.mock('./loopStateSingleton.js', () => ({ default: new Proxy({}, {
  get: (_t, k) => { const v = held.ls?.[k]; return typeof v === 'function' ? v.bind(held.ls) : v; },
  set: (_t, k, v) => { held.ls[k] = v; return true; },
}) }));

const { default: eventBus } = await import('../../app/core/eventBus.js');
const { centralRegistry } = await import('../../app/core/centralRegistry.js');
const { substrateRegistry } = await import('../shared/procgen/substrateRegistry.js');
const gameStateModule = await import('../gameState/index.js');
const { getGameStateSingleton, _testOnly_resetGameStateSingleton } = await import('../gameState/singleton.js');
const { LoopState } = await import('./loopState.js');
const { LoopUI } = await import('./loopUI.js');
const { LoopBlockBuilder } = await import('./loopBlockBuilder.js');
const { _testOnly_clearAll, saveQueue } = await import('./savedQueueStore.js');
const { makeStubStateManager } = await import('./testHarness.js');
const { MazeRoomUI, REPLAY_ENDED_IN_ROOM } = await import('../mazeRoom/mazeRoomUI.js');
const { substrateRegistryEntry: mazeEntry } = await import('../mazeRoom/mazeRoomLibrary.js');
const { _testOnly_resetModuleState } = await import('../mazeRoom/index.js');
const { moveEntry, waitEntry } = await import('../mazeRoom/mazeKeys.js');
const { createWorld, TILE_WALL } = await import('../mazeRoom/mazeRoomEngine.js');
const { applyEditOp } = await import('../mazeRoom/mazeRoomEditor.js');

/** A 9x5 open room, entrance 1,2. `exits`: exit id to `[x, y, the region behind it]`. */
const room = (exits) => Object.assign(createWorld(9, 5, { entrance: { x: 1, y: 2 },
  exits: Object.entries(exits).map(([id, [x, y, to]]) => ({ exit_id: id, x, y, side: 'E', exitName: `to ${to}`, targetRegion: to })) }), { manaEnabled: true });
const wall = (world, x, y) => { world.tiles[y * world.width + x] = TILE_WALL; };

let gs, ls, p, ui, els, worlds, receive, log, told, offs, instant;
const bus = {
  publish: (event, data) => { eventBus.registerPublisher(event, 'test'); eventBus.publish(event, data, 'test'); },
  subscribe: (event, handler) => { eventBus.subscribe(event, handler, 'test'); offs.push([event, handler]); return () => eventBus.unsubscribe(event, handler, 'test'); },
  unsubscribe: (event, handler) => eventBus.unsubscribe(event, handler, 'test'),
};
const publicFunction = (module, name, fn) => { centralRegistry.publicFunctions.get(module)?.delete(name); centralRegistry.registerPublicFunction(module, name, fn); };

/** One `user:regionMove`, as the app plays it. */
function move(data) {
  const { sourceRegion, targetRegion } = data;
  const verdict = ls.evaluateActionGate({ kind: 'move', regionName: sourceRegion, data });
  log.push(`${data.fromLoop ? 'queue' : data.fromReset ? 'reset' : 'player'} ${sourceRegion}>${targetRegion}${verdict.allowed ? '' : ` refused: ${verdict.reason}`}`);
  if (!verdict.allowed) return;
  if (worlds[targetRegion]) p.applyLoadedRegion({ region_id: targetRegion, world: worlds[targetRegion], arrivedFrom: null });
  receive['user:regionMove'](data);
}

/** An element as far as the Loops panel's lines need one. */
const element = (parts = {}) => ({ style: { display: 'none' }, textContent: '', clicks: [], querySelector: (s) => parts[s] ?? null,
  addEventListener(type, f) { if (type === 'click') this.clicks.push(f); }, click() { this.clicks.forEach((f) => f()); } });

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (f) => setTimeout(() => f(Date.now()), 16));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  for (const m of ['log', 'info', 'warn']) vi.spyOn(console, m).mockImplementation(() => {});
  _testOnly_clearAll();
  _testOnly_resetModuleState();
  _testOnly_resetGameStateSingleton();
  [log, told, offs, receive, instant] = [[], [], [], {}, false];
  substrateRegistry.clear();
  substrateRegistry.register({ ...mazeEntry, getPlaybackController: () => p.getPlaybackController() });
  const noop = () => {};
  await gameStateModule.register({ registerDispatcherReceiver: (_m, event, fn) => { receive[event] = fn; }, registerEventBusPublisher: noop,
    registerPublicFunction: noop, registerDispatcherSender: noop, registerSettingsSchema: noop, registerEventBusSubscriberIntent: noop });
  await gameStateModule.initialize('gameState', 0, { getEventBus: () => bus, getDispatcher: () => ({ publishToNextModule: noop }) });
  gs = getGameStateSingleton();
  worlds = { A: room({ E: [8, 2, 'B'] }), B: room({ E: [8, 2, 'D'], S: [1, 4, 'C'] }), C: room({ W: [8, 2, 'A'] }), D: room({ W: [8, 2, 'B'] }) };
  publicFunction('procgenPlayer', 'getRegionInfo', (r) => (worlds[r] ? { substrate: 'maze', manaEnabled: worlds[r].manaEnabled === true, loopModeMana: worlds[r].loopModeMana === true } : null));
  publicFunction('procgenPlayer', 'getResolvedStartRegion', () => 'A');
  held.ls = ls = new LoopState();
  const dispatcher = { publish: (event, data) => { if (event === 'user:regionMove') move(data); }, publishToNextModule: noop };
  MazeRoomUI.moduleApis = { dispatcher };
  ls.setDependencies({ eventBus: bus, stateManager: makeStubStateManager(), dispatcher, gameState: { getState: () => gs, getPath: () => gs.getPath(),
    getCurrentRegion: () => gs.getCurrentRegion(), getCurrentMana: () => gs.getCurrentMana(), getMaxMana: () => gs.getMaxMana(),
    refillMana: () => gs.refillMana(), getQueueEndRegion: () => gs.getLastRegionInPath(), addCustomAction: (...a) => gs.addCustomAction(...a) } });
  ls._cachedRulesData = { regions: { 1: {} }, seed: 'exit-step' };
  vi.spyOn(ls, '_currentBlockIsInstant').mockImplementation(() => instant);
  publicFunction('loops', 'gateSubstrateAction', (q) => ls.evaluateActionGate(q).allowed);
  publicFunction('loops', 'livePlayRegion', () => ls.livePlayRegion());
  for (const e of ['loops:canRecordChanged', 'loops:substrateActionCompleted']) eventBus.registerPublisher(e, 'mazeRoom');
  for (const e of ['loopState:manualEntered', 'loopState:manualResumed', 'loops:playbackStopped']) bus.subscribe(e, (d) => told.push(`${e.split(':')[1]} ${d.regionName ?? d.region ?? d.targetRegion}`));
  gs.setStartRegions(['A']);
  gs.setCurrentRegion('A');
  gs.isLoopModeActive = true;
  gs.maxMana = gs.currentMana = 1e6;
  p = new MazeRoomUI(null, {});
  p.render = noop;
  p._isLoopModeActive = true;
  flatStepPrices({ tile: 3 });

  const [text, button] = [element(), element()];
  els = { '#loop-feedback-banner': element(), '#loop-state-banner': element(), '#loop-playback-stopped': element({ span: text, button }), '#loop-playback-stopped button': button, text, button };
  ui = Object.create(LoopUI.prototype);
  Object.assign(ui, { eventBus: bus, _applyPoolName: noop, getActionQueue: () => ls.getActionQueue(), loopRenderer: { renderLoopPanel: noop },
    rootElement: { children: [], querySelector: (s) => els[s] ?? null, querySelectorAll: () => [] } });
  ui.loopBlockBuilder = new LoopBlockBuilder(ui);
  ui.attachInternalListeners();
});
afterEach(() => {
  ls.stopProcessing();
  ls.stopTimeDrain();
  p.destroy();
  for (const [event, handler] of offs) eventBus.unsubscribe(event, handler, 'test');
  MazeRoomUI.moduleApis = undefined;
  substrateRegistry.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const run = (ms) => vi.advanceTimersByTime(ms);
const press = (keys) => { for (const k of keys) p._handleKeydown({ key: { U: 'ArrowUp', D: 'ArrowDown', L: 'ArrowLeft', R: 'ArrowRight', _: ' ' }[k], preventDefault() {} }); };
const short = (actions) => (actions ?? []).map((a) => `${a.actionId}${a.loops > 1 ? a.loops : ''}${a.params?.refused ? '!' : ''}${a.params?.trapped ? '^' : ''}`).join(' ');
const at = () => `${gs.getCurrentRegion()} ${p.state.player_pos.x},${p.state.player_pos.y}`;
const recorded = () => short(ls._lookupBoundRecording('B', 1)?.actions);
/** The green line, or the line that no later entry fits. */
const banner = () => (els['#loop-state-banner'].style.display === 'block' ? els['#loop-state-banner'].textContent : null);
const REST = '; exit to D to resume the queue (any other exit skips to the next queue entry that fits, if there is one).';
const mode = () => ls.getBlockMode('B', 1);
const line = () => (els['#loop-playback-stopped'].style.display === 'none' ? null : `${els.text.textContent}${els.button.style.display === 'none' ? '' : ' [button]'}`);
const LINE = 'The recording of B stopped before the exit. Play the rest by hand; the next loop plays the recording again.';
/** A new loop, A left by hand: the queue is at B. */
const newLoop = () => { ls.restartFromStart(); run(300); log.length = told.length = 0; press('RRRRRRR'); };
/** The queue in B, its block on `m`. */
function atB(m) {
  p.applyLoadedRegion({ region_id: 'A', world: worlds.A, arrivedFrom: null });
  gs.updatePath('B', 'to B', 'A');
  gs.updatePath('D', 'to D', 'B');
  ls.setBlockMode('A', 1, 'manual');
  ls.setBlockMode('B', 1, m);
  ls.startProcessing();
  run(300);
  press('RRRRRRR');
  run(300);
  if (m !== 'bot') expect(at()).toBe('B 1,2');
}
/** B recorded by keys, then a new loop with the queue at B again. */
function record(keys = 'URRRRRRRD') {
  atB('record');
  press(keys);
  run(300);
  expect([gs.getCurrentRegion(), mode(), ls.getProcessingState()]).toEqual(['D', 'playback', 'idle']);
}
/** What is replayed in B instead of what was recorded, without its digest. */
const replays = (actions) => {
  ls._lookupBoundRecording.mockRestore?.();
  const real = ls._lookupBoundRecording.bind(ls);
  vi.spyOn(ls, '_lookupBoundRecording').mockImplementation((r, i) => (r === 'B' ? { ...real(r, i), actions: actions ?? real(r, i).actions, worldDigest: undefined, requires: undefined } : null));
};
/** A replay that meets a wall at 4,1. */
function stoppedAtAWall() {
  record();
  wall(worlds.B, 4, 1);
  replays();
  newLoop();
  run(6000);
  expect(at()).toBe('B 3,1');
}
const DONE = ['D', 'idle', 2, false]; // past its last entry (a walk by hand ends a queue so)
const queueState = () => [gs.getCurrentRegion(), ls.getProcessingState(), ls.currentActionIndex, ls._offQueue !== null];

describe.each([['at normal speed', false], ['Instant', true]])('a recording played %s', (_how, isInstant) => {
  beforeEach(() => { instant = isInstant; });

  it.each([['URRRRRRRD', 'U R7 D'], ['RRRRRRR', 'R7']])('%s: the step onto the exit is recorded, and it is the step that leaves', (keys, want) => {
    record(keys);
    expect(recorded()).toBe(want.replace('U', 'N').replace('R', 'E').replace('D', 'S'));
    newLoop();
    const mana = gs.getCurrentMana();
    run(6000);
    expect([log, queueState()]).toEqual([['player A>B', 'queue B>D'], DONE]);
    expect(mana - gs.getCurrentMana()).toBe(3 * keys.length); // every replayed step is paid, the exit's too
    expect([line(), mode()]).toEqual([null, 'playback']);
  });

  it('a wall in the way: the rest by hand, the wanted exit lets the queue go on, the next loop plays it again', () => {
    stoppedAtAWall();
    expect(p.message).toMatch(/^Replay stopped at action 3 \(move E\)/);
    expect([mode(), ls.livePlayRegion(), p._mazeQueue.isExhausted(), line()]).toEqual(['playback', 'B', true, `${LINE} [button]`]);
    const mana = gs.getCurrentMana();
    press('D');
    expect([at(), mana - gs.getCurrentMana()]).toEqual(['B 3,2', 3]);
    press('RRRRR');
    run(300);
    expect([log, queueState(), mode(), line()]).toEqual([['player A>B', 'player B>D'], DONE, 'playback', null]);
    newLoop();
    run(6000);
    expect([at(), line()]).toEqual(['B 3,1', `${LINE} [button]`]);
  });

  it('refused before its first step (another level): its own message, and the room is the player\'s', () => {
    record();
    wall(worlds.B, 4, 1);
    newLoop();
    run(3000);
    expect(p.message).not.toBe('Loaded region: B');
    expect([at(), ls.livePlayRegion(), mode(), line()]).toEqual(['B 1,2', 'B', 'playback', `${LINE} [button]`]);
    press('RRRRRRR');
    run(300);
    expect(queueState()).toEqual(DONE);
  });

  it('all steps done and still in the room (an old recording, without the step onto the exit): it says so', () => {
    record();
    replays([moveEntry('N'), moveEntry('E', 7)]);
    newLoop();
    run(6000);
    expect([p.message, at(), ls.livePlayRegion(), line(), log]).toEqual([REPLAY_ENDED_IN_ROOM, 'B 8,1', 'B', `${LINE} [button]`, ['player A>B']]);
    expect(REPLAY_ENDED_IN_ROOM).toBe('Replay stopped: all recorded steps are done, but the player is still in the room.');
  });

  it.each([
    ['the wanted one', [moveEntry('E', 7), moveEntry('W', 2), moveEntry('S')], 'D', false],
    ['the wanted one, inside a folded run', [moveEntry('E', 9)], 'D', false],
    ['another one', [moveEntry('S', 2), moveEntry('N', 2), moveEntry('E', 7)], 'C', true],
    ['another one, inside a folded run', [moveEntry('S', 7)], 'C', true],
  ])('a step onto an open exit in the middle of the recording leaves by it, as by hand: %s', (_what, actions, to, pauses) => {
    record();
    replays(actions);
    newLoop();
    run(8000);
    expect([log, gs.getCurrentRegion(), ls._offQueue !== null, line()]).toEqual([['player A>B', `queue B>${to}`], to, pauses, null]);
    expect([told.filter((t) => t.startsWith('playbackStopped')), mode()]).toEqual([[], 'playback']);
    expect([p._replayDriver, p._mazeQueue.isExhausted(), at()]).toEqual([null, true, `${to} 1,2`]); // the rest is not played in the next room
    press('L');
    expect(at()).toBe(`${to} 0,2`);
  });

  it('the last step onto another exit leaves by that one: no later entry fits', () => {
    record();
    replays([moveEntry('S', 2)]);
    newLoop();
    run(6000);
    expect([log, gs.getCurrentRegion(), ls._offQueue !== null, line()]).toEqual([['player A>B', 'queue B>C'], 'C', true, null]);
  });
});

it.each([['a key', () => press('L')], ['"Stop replay"', () => p._endReplayInRoom()]])('%s ends a replay: the room is the player\'s and the rest is gone', (_what, end) => {
  record();
  newLoop();
  run(700);
  expect(ls.livePlayRegion()).toBeNull();
  end();
  expect([ls.livePlayRegion(), p._mazeQueue.isExhausted(), mode(), line()]).toEqual(['B', true, 'playback', `${LINE} [button]`]);
  press('DRRRRRRRR');
  run(300);
  expect(queueState()).toEqual(DONE);
});

describe('no recording', () => {
  it('the block is the player\'s for this visit: no line, the setting stays, the wanted exit lets the queue go on', () => {
    atB('playback');
    const says = (r) => ls.evaluateActionGate({ kind: 'move', regionName: r, data: { sourceRegion: r, targetRegion: 'x', exitName: 'e' } });
    expect([says('B').reason, says('A').reason, line(), mode()]).toEqual(['parkedLivePlay', 'wrongRegion', null, 'playback']);
    press('RRRRRRR');
    run(300);
    expect([queueState(), mode(), recorded()]).toEqual([DONE, 'playback', '']);
  });

  it('a game that cannot be played by hand stays shut', () => {
    substrateRegistry.clear();
    substrateRegistry.register({ ...mazeEntry, loopSupport: { ...mazeEntry.loopSupport, manual: false }, getPlaybackController: () => p.getPlaybackController() });
    vi.spyOn(ls, 'getBlockMode').mockImplementation((r) => (r === 'A' ? 'manual' : 'playback'));
    atB('playback');
    expect([ls.livePlayRegion(), ls.evaluateActionGate({ kind: 'move', regionName: 'B', data: { sourceRegion: 'B', targetRegion: 'D', exitName: 'to D' } }).reason]).toEqual([null, 'notStarted']);
  });
});

it('while it plays, a click in another room is told which room the queue plays', () => {
  record();
  newLoop();
  run(700);
  const says = (r) => ls.evaluateActionGate({ kind: 'move', regionName: r, data: { sourceRegion: r, targetRegion: 'x', exitName: 'e' } });
  expect([says('B'), says('A')]).toEqual([{ allowed: false, reason: 'playingRoom', expectedRegion: null }, { allowed: false, reason: 'playingOtherRoom', expectedRegion: 'B' }]);
  bus.publish('loops:clickIgnored', { kind: 'exit', regionName: 'A', ...says('A') });
  expect(els['#loop-feedback-banner'].textContent).toMatch(/^Blocked exit click in A: the queue is playing B\. /);
});

describe('Start, Resume, Step and a new entry leave a waiting block alone', () => {
  const WAITING = {
    Manual: () => atB('manual'),
    Record: () => atB('record'),
    'Playback, stopped': stoppedAtAWall,
    'Playback, playing': () => { record(); newLoop(); run(700); },
    'Playback without a recording': () => atB('playback'),
  };
  const PRESS = {
    Start: () => ls.setPaused(false),
    startProcessing: () => ls.startProcessing(),
    'Pause, then Resume': () => { ls.setPaused(true); run(100); ls.setPaused(false); },
    Step: () => ls.step(),
    'Pause, then Step': () => { ls.setPaused(true); run(100); ls.step(); },
    'a new entry': () => ls.queueAction({ type: 'customAction', actionName: 'explore' }),
  };
  for (const [block, wait] of Object.entries(WAITING)) for (const [what, act] of Object.entries(PRESS)) {
    it(`${block}: ${what}`, () => {
      wait();
      ls._passManaSpent = 17;
      act();
      run(100);
      expect([ls.currentActionIndex, ls.isProcessing, ls._manualActionEntered, ls._stepMode === true, ls.isPaused, ls._passManaSpent, gs.getCurrentRegion()])
        .toEqual([1, false, true, /Step$/.test(what), false, 17, 'B']); // a Step ends with the block (⚖ the maintainer 2026-12-26)
      if (block !== 'Playback, playing') press(at() === 'B 3,1' ? 'DRRRRR' : 'RRRRRRR');
      run(6000);
      expect([gs.getCurrentRegion(), ls._offQueue !== null]).toEqual(['D', false]);
    });
  }

  it.each(Object.entries(WAITING))('%s: Restart begins a new loop', (_block, wait) => {
    wait();
    ls.restartFromStart();
    run(300);
    expect([gs.getCurrentRegion(), ls._manualRegionName, line()]).toEqual(['A', 'A', null]);
  });
});

describe('the line', () => {
  it('"Record next time": this visit is not recorded, the next one is, and the old recording stays until then', () => {
    stoppedAtAWall();
    const old = recorded();
    els.button.click();
    expect([mode(), line(), ls.livePlayRegion()]).toEqual(['record', null, 'B']);
    press('DRRRRR');
    run(300);
    expect([queueState(), mode(), recorded()]).toEqual([DONE, 'record', old]);
    newLoop();
    run(300);
    expect([ls.livePlayRegion(), line()]).toEqual(['B', null]);
    press('RRRRRRR');
    run(300);
    expect([mode(), recorded()]).toEqual(['playback', 'E7']);
  });

  it('stands while the queue is paused, goes when the block gets another mode and when a new loop begins', () => {
    stoppedAtAWall();
    ls.setPaused(true);
    ui.renderLoopPanel();
    expect(line()).toBe(`${LINE} [button]`);
    ls.setPaused(false);
    ls.setBlockMode('B', 1, 'manual');
    ui.renderLoopPanel();
    expect(line()).toBeNull();
    ls.setBlockMode('B', 1, 'playback');
    ui.renderLoopPanel();
    expect(line()).not.toBeNull();
    ls.restartFromStart();
    expect(line()).toBeNull();
  });

  it('is not there on a later visit whose block has no recording', () => {
    stoppedAtAWall();
    ls._lookupBoundRecording.mockReturnValue(null);
    newLoop();
    run(300);
    ui.renderLoopPanel();
    expect([at(), ls.livePlayRegion(), mode(), line()]).toEqual(['B 1,2', 'B', 'playback', null]);
  });

  it('goes when the player leaves by another exit', () => {
    stoppedAtAWall();
    press('LLDDD');
    expect([gs.getCurrentRegion(), ls._offQueue !== null, line()]).toEqual(['C', true, null]);
  });

  it('has no button while the substrate cannot record, and the button follows', () => {
    stoppedAtAWall();
    p.getPlaybackController().canRecord = () => false;
    p._tellCanRecord();
    expect(line()).toBe(LINE);
    delete p.getPlaybackController().canRecord;
    p._tellCanRecord();
    expect(line()).toBe(`${LINE} [button]`);
  });

  it('names the block as its header does', () => {
    stoppedAtAWall();
    vi.spyOn(ui.loopBlockBuilder, 'blockName').mockImplementation((r, i) => ({ displayName: `<${r} ${i}>` }));
    ui.renderLoopPanel();
    expect(line()).toMatch(/^The recording of <B 1> stopped/);
  });
});

describe('the line about hand play while the visit will not be kept', () => {
  const RECORDING = `Recording B — play it by hand${REST}`;
  const NOT = `Not recording B: you loaded a state — play it by hand${REST}`;
  const cut = () => p._cutVisit('you loaded a state', { moved: true });

  it('a Record block says Recording, and is recorded; once the visit is cut it says that it is not, and nothing is', () => {
    atB('record');
    expect(banner()).toBe(RECORDING);
    press('URRRRRRRD');
    run(300);
    expect([mode(), recorded()]).toEqual(['playback', 'N E7 S']);
    ls.setBlockMode('B', 1, 'record');
    ls.restartFromStart();
    run(300);
    const leave = (from, to) => { p._finalizeVisitOnExit('E'); move({ sourceRegion: from, targetRegion: to, exitName: `to ${to}` }); run(300); };
    leave('A', 'B');
    cut();
    expect([gs.getCurrentRegion(), banner()]).toEqual(['B', NOT]);
    leave('B', 'D');
    expect([queueState(), mode(), recorded()]).toEqual([DONE, 'record', 'N E7 S']); // the old one
  });

  it('the NES view comes up before the first step, and goes again (a ROM that is refused): nothing is lost', () => {
    atB('record');
    p._nesView = { destroy() {}, follow() {} };
    p._closeNesView();
    expect(banner()).toBe(RECORDING);
    press('RRRRRRR');
    run(300);
    expect(recorded()).toBe('E7');
  });

  it('Manual, and Playback that stopped before the exit, keep their line', () => {
    const MANUAL = `Manual region — play B by hand${REST}`;
    stoppedAtAWall();
    expect(banner()).toBe(MANUAL);
    cut();
    expect(banner()).toBe(MANUAL);
    ls.setBlockMode('B', 1, 'manual');
    newLoop();
    run(300);
    cut();
    expect(banner()).toBe(MANUAL);
  });

  it('it does not come back where another line stands, or none', () => {
    atB('record');
    press('DDRU'); // C is another exit
    press('LLD');
    expect([gs.getCurrentRegion(), ls._offQueue !== null]).toEqual(['C', true]);
    const nothingFits = banner();
    expect(nothingFits).toMatch(/^No later queue entry fits here\. Play C by hand;/);
    cut();
    expect(banner()).toBe(nothingFits);
    ls.restartFromStart();
    expect(banner()).toBeNull();
    cut();
    expect(banner()).toBeNull();
  });

  it('a start that is refused takes its place, and keeps it', () => {
    atB('record');
    bus.publish('loops:actionRefused', { label: 'Explore', region: 'B', reason: 'no' });
    const refused = banner();
    expect(refused).toMatch(/^Loop queue stopped/);
    cut();
    expect(banner()).toBe(refused);
  });

  it('a substrate that gives no reason: still a sentence', () => {
    p.getPlaybackController().canRecord = () => false;
    atB('record');
    expect(banner()).toBe(`Not recording B — play it by hand${REST}`);
  });

  it('a Reset that starts it over: Recording again', () => {
    atB('record');
    cut();
    expect(banner()).toBe(NOT);
    p._resetPlayer();
    expect(banner()).toBe(RECORDING);
  });
});

it('Record chosen while the recording still plays: kept, this visit is not recorded, no line', () => {
  record();
  wall(worlds.B, 4, 1);
  replays();
  const old = recorded();
  newLoop();
  run(300);
  ls.setBlockMode('B', 1, 'record');
  run(6000);
  expect([at(), mode(), ls.livePlayRegion(), line()]).toEqual(['B 3,1', 'record', 'B', null]);
  press('DRRRRR');
  run(300);
  expect([queueState(), mode(), recorded()]).toEqual([DONE, 'record', old]);
});

describe('a moving hazard traps the player: back to the arrival', () => {
  const patrol = (cells) => ({ shape: 'linear', length: cells.length, tiles: cells.map(([x, y]) => ({ x, y })), cycleLength: 2 * cells.length - 2, phase: 0 });
  // The visits begin with a wait: the hazards are at their start on arrival and after a trap, one phase on at the first key.
  /** Up and down between 1,0 and 1,1. */
  const beside = () => { worlds.B.hazards = [patrol([[1, 0], [1, 1]])]; };
  /** From 3,2 up into the dead end 3,0: `URRU` ends there with the hazard behind the player, and no way to move. */
  const deadEnd = () => { worlds.B.hazards = [patrol([[3, 2], [3, 1], [3, 0]])]; wall(worlds.B, 2, 0); wall(worlds.B, 4, 0); };
  const traps = () => { const hit = vi.spyOn(p, '_fireHazardTeleport'); return () => hit.mock.calls.length; };
  const tellings = () => told.filter((t) => t.startsWith('playbackStopped')).length;

  describe.each([['at normal speed', false], ['Instant', true]])('played %s', (_how, isInstant) => {
    beforeEach(() => { instant = isInstant; });

    it.each([
      ['a refused move', beside, '_UURRRRRRR', 'null N N!^ E7'],
      ['a wait', beside, '_U_RRRRRRR', 'null N null^ E7'],
      ['twice', beside, '_U_UUURRRRRRR', 'null N null^ N! N N!^ E7'],
      ['a move, with no way to move after it', deadEnd, '_URRURRRRRRR', 'null N E2 N^ E7'],
    ])('%s: the key is recorded with its mark, and the replay goes through the trap to the exit', (_what, hazard, keys, want) => {
      hazard();
      record(keys);
      expect(recorded()).toBe(want);
      const visit = ls._lookupBoundRecording('B', 1);
      newLoop();
      const [mana, hits] = [gs.getCurrentMana(), traps()];
      run(9000);
      expect([log, queueState(), line(), tellings(), hits()]).toEqual([['player A>B', 'queue B>D'], DONE, null, 0, want.split('^').length - 1]);
      expect(mana - gs.getCurrentMana(), 'what the visit cost').toBe(visit.manaAtEntry - visit.manaAtExit);
    });

    it('a trap the recording has not: the replay goes on with its next step, to the exit', () => {
      beside();
      record('_UURRRRRRR');
      replays([waitEntry(), moveEntry('N'), { ...moveEntry('N'), params: { refused: true } }, moveEntry('E', 7)]);
      newLoop();
      const hits = traps();
      run(6000);
      expect([log, queueState(), line(), tellings(), hits()]).toEqual([['player A>B', 'queue B>D'], DONE, null, 0, 1]);
      expect(short(p._lastVisitRecording.actions)).toBe('null N N!^ E7');
    });

    it('a trap the recording has not, and the steps end in the room: Loops is told once, the room is the player\'s', () => {
      beside();
      record('_UURRRRRRR');
      replays([waitEntry(), moveEntry('N'), { ...moveEntry('N'), params: { refused: true } }, moveEntry('E', 3)]);
      newLoop();
      const hits = traps();
      run(6000);
      expect([at(), hits(), p.message, ls.livePlayRegion(), mode(), line(), tellings()]).toEqual(['B 4,2', 1, REPLAY_ENDED_IN_ROOM, 'B', 'playback', `${LINE} [button]`, 1]);
      expect([p._mazeQueue.isExhausted(), p._mazeQueue.length, p._replayDriver]).toEqual([true, 6, null]);
      press('RRRR');
      run(300);
      expect([queueState(), short(p._lastVisitRecording.actions)]).toEqual([DONE, 'null N N!^ E7']);
    });

    it('no trap where the recording has one: the replay goes on with its next step, and the key loses its mark', () => {
      beside();
      record('_U_RRRRRRR');
      worlds.B.hazards = [];
      replays();
      newLoop();
      const hits = traps();
      run(6000);
      expect([at(), hits(), p.message, line(), tellings()]).toEqual(['B 8,1', 0, REPLAY_ENDED_IN_ROOM, `${LINE} [button]`, 1]);
      press('D');
      run(300);
      expect([queueState(), short(p._lastVisitRecording.actions)]).toEqual([DONE, 'null N null E7 S']);
    });

    it('played where every step costs: the replay costs what the recording cost', () => {
      deadEnd();
      atB('record');
      const full = gs.getCurrentMana();
      press('_URRURRRRRRR');
      const cost = full - gs.getCurrentMana();
      const { actions } = ls._lookupBoundRecording('B', 1);
      ls.setBlockMode('B', 1, 'manual');
      newLoop();
      run(300);
      const mana = gs.getCurrentMana();
      p._replaySavedActions(actions, { instant: isInstant });
      run(6000);
      expect([gs.getCurrentRegion(), cost, mana - gs.getCurrentMana()]).toEqual(['D', 36, 36]);
    });

    it('the last mana goes on the key with the mark: a new loop, no trap, nothing left in the list', () => {
      deadEnd();
      record('_URRURRRRRRR');
      const { actions } = ls._lookupBoundRecording('B', 1);
      ls.setBlockMode('B', 1, 'manual');
      newLoop();
      run(300);
      const hits = traps();
      gs.currentMana = 15;
      p._replaySavedActions(actions, { instant: isInstant });
      run(1200);
      expect([at(), hits(), p._mazeQueue.length, p._replayDriver]).toEqual(['A 1,2', 0, 0, null]);
    });
  });

  it('the last mana goes on the key that would trap: a new loop, no trap, an empty list; with one more it is a trap', () => {
    deadEnd();
    atB('record');
    const hits = traps();
    gs.currentMana = 15;
    press('_URRU');
    expect([at(), hits(), p._mazeQueue.length]).toEqual(['A 1,2', 0, 0]);
    newLoop();
    run(300);
    gs.currentMana = 16;
    press('_URRU');
    expect([at(), hits(), short(p._mazeQueue.getEntries())]).toEqual(['B 1,2', 1, 'null N E E N^']);
  });

  it('a new loop in the middle of a key takes that key off the list, also where no room is loaded', () => {
    atB('record');
    vi.spyOn(p, '_executeQueueAction').mockImplementation(() => { p._endWalkOfTheOldLoop(); return null; });
    press('U');
    expect(p._mazeQueue.length).toBe(0);
  });

  it('a trap by hand drops what was still pending, and keeps the key', () => {
    deadEnd();
    atB('manual');
    p._mazeQueue.add(waitEntry());
    for (const k of 'NEENEE') p._mazeQueue.add(moveEntry(k));
    for (let n = 0; n < 5; n++) p._mazeQueue.stepOne(p._runEntry);
    expect([at(), short(p._mazeQueue.getEntries())]).toEqual(['B 1,2', 'null N E E N^']);
  });
});

describe('the hazards stand at their start on arrival, whatever the way in (⚖ the maintainer 2026-12-23)', () => {
  const patrol = () => ({ shape: 'linear', length: 3, tiles: [4, 5, 6].map((x) => ({ x, y: 3 })), cycleLength: 4, phase: 3 });
  const walkOut = () => { p._visualizer.walkToTile({ x: 8, y: 2, name: null }); p._ensureVisualizerPlaying(); };
  const WAYS = {
    'a key': () => { atB('manual'); press('RRRRRRR'); },
    'a key, while recording': () => record(),
    'a recording at normal speed': () => { record(); worlds.D.hazards[0].phase = 3; newLoop(); },
    'a recording on Instant': () => { instant = true; record(); worlds.D.hazards[0].phase = 3; newLoop(); },
    'the Bot block': () => atB('bot'),
    'a walk by hand': () => { atB('manual'); walkOut(); },
    'the Play button': () => { atB('manual'); p._playByHand('play'); },
    'a move without a step': () => { atB('manual'); move({ sourceRegion: 'B', targetRegion: 'D', exitName: 'to D' }); },
  };
  it.each(Object.keys(WAYS).flatMap((way) => [[way, 'B', 'C', 'D'], [way, 'C', 'D']]))('%s (hazards in %s %s %s)', (way, ...rooms) => {
    for (const r of rooms) worlds[r].hazards = [patrol()];
    WAYS[way]();
    // Up to the arrival: a walk that goes on there moves them.
    for (let n = 0; n < 900 && !['C', 'D'].includes(p.currentRegionId); n++) run(10);
    const room = p.currentRegionId;
    expect(['C', 'D']).toContain(room);
    expect([gs.getCurrentRegion(), worlds[room].hazards[0].phase]).toEqual([room, 0]);
  });

  it('a new loop, and the turns in the room go on moving them', () => {
    for (const r of ['A', 'B']) worlds[r].hazards = [patrol()];
    atB('manual');
    press('__');
    expect(worlds.B.hazards[0].phase).toBe(2);
    ls.restartFromStart();
    run(300);
    expect([at(), worlds.A.hazards[0].phase]).toEqual(['A 1,2', 0]);
    press('U');
    expect(worlds.A.hazards[0].phase).toBe(1);
  });
});

describe('onStopped', () => {
  /** B's replays by a controller that only keeps what it was given. */
  function kept() {
    const calls = [];
    record();
    substrateRegistry.clear();
    substrateRegistry.register({ ...mazeEntry, getPlaybackController: () => ({ replayActions: (_a, opts) => { calls.push(opts); } }) });
    newLoop();
    run(300);
    return calls;
  }

  it('is told once, and no more after that', () => {
    const [first] = kept();
    expect(ls.livePlayRegion()).toBeNull();
    first.onStopped();
    first.onStopped();
    expect([told.filter((t) => t.startsWith('playbackStopped')), ls.livePlayRegion()]).toEqual([['playbackStopped B'], 'B']);
  });

  it('does nothing once the block was left, nor to the replay of the next loop', () => {
    const calls = kept();
    ls.restartFromStart();
    run(300);
    calls[0].onStopped();
    expect(told).not.toContain('playbackStopped A');
    press('RRRRRRR');
    run(300);
    calls[0].onStopped();
    expect([calls.length, ls.livePlayRegion(), line()]).toEqual([2, null, null]);
    calls[1].onStopped();
    expect(ls.livePlayRegion()).toBe('B');
  });

  it('is told once when new rules are being built while it plays', () => {
    record();
    newLoop();
    run(300);
    expect([p._replayDriver !== null, ls.livePlayRegion()]).toEqual([true, null]);
    vi.spyOn(p, '_inputBlockedByRulesPending').mockReturnValue(true);
    expect(() => p._haltInputDrivers()).not.toThrow();
    expect(() => p._haltInputDrivers()).not.toThrow();
    run(3000);
    expect([told.filter((t) => t.startsWith('playbackStopped')), p._replayDriver, ls.livePlayRegion(), gs.getCurrentRegion()])
      .toEqual([['playbackStopped B'], null, 'B', 'B']);
  });

  it('called during replayActions counts', () => {
    record();
    substrateRegistry.clear();
    substrateRegistry.register({ ...mazeEntry, getPlaybackController: () => ({ replayActions: (_a, opts) => opts.onStopped() }) });
    newLoop();
    run(300);
    expect([ls.livePlayRegion(), line()]).toEqual(['B', `${LINE} [button]`]);
  });
});

it('the queue\'s own walk: what the maze keeps of the visit holds the step onto the exit too, and plays out of the room', () => {
  atB('bot');
  const kept = vi.spyOn(p, '_finalizeVisitOnExit');
  run(6000);
  expect([log, kept.mock.calls.length]).toEqual([['player A>B', 'queue B>D'], 1]);
  const { actions, departureExitId } = p._lastVisitRecording;
  expect([short(actions), departureExitId]).toEqual(['E7', 'E']);
});

describe('the green line (⚖ the maintainer 2026-12-23: 265725e7, 6c7d3575)', () => {
  const PAUSED = /^No later queue entry fits here\. Play C by hand; the queue continues when you reach a room that fits a later entry\. Restart begins a new loop\.$/;

  it.each([['manual', `Manual region — play B by hand${REST}`], ['record', `Recording B — play it by hand${REST}`],
    ['playback', `Manual region — play B by hand${REST}`]])('a block on %s that the player plays: until the room is left, by either exit', (m, text) => {
    atB(m);
    expect(banner()).toBe(text);
    press('RRRRRRR');
    run(300);
    expect([gs.getCurrentRegion(), banner()]).toEqual(['D', null]);
    ls.setBlockMode('B', 1, m);
    newLoop();
    run(300);
    expect(banner()).toBe(text);
  });

  it.each([['manual'], ['record'], ['playback']])('a block on %s left by another exit, and no later entry fits: that line instead', (m) => {
    atB(m);
    press('DD');
    run(300);
    expect([gs.getCurrentRegion(), banner()]).toEqual(['C', expect.stringMatching(PAUSED)]);
  });

  /** The queue's first block, on Bot, with the NES view `rom` up before it starts. */
  function botInA(rom) {
    for (const w of Object.values(worlds)) { delete w.manaEnabled; w.loopModeMana = true; }
    p.applyLoadedRegion({ region_id: 'A', world: worlds.A, arrivedFrom: null });
    gs.updatePath('B', 'to B', 'A');
    ls.setBlockMode('A', 1, 'bot');
    // the view has been switched already; a switch would not end here, where no promise gets its turn
    vi.spyOn(p, 'syncView').mockResolvedValue();
    p._viewSync = null;
    p._nesView = { destroy() {}, follow() {}, endWalk() {}, ...rom };
    ls.startProcessing();
    run(3000);
  }
  // the approved words, whole (⚖ the maintainer 2026-12-24 07fa3add)
  it.each([
    ['does not answer', { session: { reader: () => ({ canRead: () => false }) }, startWalk: () => ({}), whenReady: (f) => setTimeout(() => f('scrolling'), 100) },
      'Loop queue stopped — Move to B in A was refused: the NES game does not answer. Press Reset under NES ROM. Fix the queue (or reset the loop) and press Start.'],
    ['did not start', { session: null, startWalk: () => null },
      'Loop queue stopped — Move to B in A was refused: the NES game did not start. Press Build ROM under NES ROM. Fix the queue (or reset the loop) and press Start.'],
  ])('a Bot block whose NES game %s: the queue stops, and says what happened and which button helps', (_what, rom, words) => {
    botInA(rom);
    expect([banner(), at(), ls.getProcessingState(), p._loopsDrivenAction]).toEqual([words, 'A 1,2', 'idle', null]);
    p._nesView = null;
  });

  it('at the end of the queue it names no room', () => {
    atB('record');
    vi.spyOn(ls, '_getExpectedNextRegion').mockImplementation((i) => (i === 1 ? null : 'B'));
    newLoop();
    run(300);
    expect(banner()).toBe('Recording B — play it by hand; cross an exit (any other exit skips to the next queue entry that fits, if there is one).');
  });

  it.each([['at normal speed', false], ['Instant', true]])('none while a recording plays %s, by the wanted exit or another; the Manual one when it stops', (_how, isInstant) => {
    record();
    instant = isInstant;
    newLoop();
    const seen = [];
    for (let i = 0; i < 40; i += 1) { run(100); if (gs.getCurrentRegion() === 'B') seen.push(banner()); }
    expect([[...new Set(seen)].filter(Boolean), gs.getCurrentRegion(), banner()]).toEqual([[], 'D', null]);

    replays([moveEntry('S', 2)]);
    newLoop();
    run(3000);
    expect([gs.getCurrentRegion(), banner()]).toEqual(['C', expect.stringMatching(PAUSED)]);

    replays([moveEntry('E', 2)]);
    newLoop();
    run(3000);
    expect([at(), banner(), line()]).toEqual(['B 3,2', `Manual region — play B by hand${REST}`, `${LINE} [button]`]);
    els.button.click(); // this visit is not recorded: still the Manual line
    expect([mode(), banner()]).toEqual(['record', `Manual region — play B by hand${REST}`]);
    press('RRRRR');
    run(300);
    expect([gs.getCurrentRegion(), banner()]).toEqual(['D', null]);
  });

  it('none in a game that cannot be played by hand and has no recording', () => {
    vi.spyOn(ls, '_regionSupportsManual').mockImplementation((r) => r !== 'B');
    atB('playback');
    expect([ls.livePlayRegion(), banner()]).toEqual([null, null]);
  });
});

describe('the maze walks by itself on a Record block (⚖ the maintainer 2026-12-23, e0500d8a)', () => {
  const recordedKeys = () => { const { actions } = ls._lookupBoundRecording('B', 1); return [actions.reduce((n, a) => n + a.loops, 0), short(actions)]; };
  const list = () => p._mazeQueue.getEntries().map((e) => `${e.actionId ?? e.actionType} ${p._mazeQueue.getStatus(e.entryId).state}`);
  const botWalk = (x, y) => { p._visualizer.walkToTile({ x, y }); p._ensureVisualizerPlaying(); };
  const explore = (x, y) => {
    vi.spyOn(p, '_resolveButtonExploreTarget').mockReturnValueOnce({ x, y }).mockReturnValue({ alreadyComplete: true });
    p._onExploreButtonClick();
  };

  describe.each([['normal speed', false], ['Instant', true]])('played back at %s', (_how, isInstant) => {
    it.each([['Explore', explore], ['a walk of the Playback Bot', botWalk]])('%s part of the way, keys before and after: every step is in the recording, and it leaves the room', (_who, walk) => {
      atB('record');
      press('R');
      walk(4, 1);
      run(3000);
      p._visualizer.stop();
      expect(at()).toBe('B 4,1');
      press('RRRRD');
      run(300);
      expect([gs.getCurrentRegion(), mode(), recordedKeys()[0]]).toEqual(['D', 'playback', 9]);
      instant = isInstant;
      newLoop();
      run(6000);
      expect([log, queueState(), line()]).toEqual([['player A>B', 'queue B>D'], DONE, null]);
    });

    it.each([
      ['the play button', () => { p._visualizer.play(); }],
      ['a walk of the Playback Bot', () => botWalk(8, 2)],
    ])('%s out through the exit: saved like a walk by hand, once, and it plays out of the room', (_who, walk) => {
      worlds.B = room({ E: [8, 2, 'D'] });
      atB('record');
      const kept = vi.spyOn(p, '_finalizeVisitOnExit');
      walk();
      run(3000);
      p._visualizer.stop();
      expect(kept.mock.calls.filter(([exit]) => exit === 'E')).toHaveLength(1);
      expect([log.at(-1), mode(), recordedKeys()]).toEqual(['player B>D', 'playback', [7, 'E7']]);
      instant = isInstant;
      newLoop();
      run(6000);
      expect([log, queueState(), line()]).toEqual([['player A>B', 'queue B>D'], DONE, null]);
    });
  });

  it.each([['by keys', () => press('DD')], ['by a walk', () => botWalk(1, 4)]])('out through another exit %s: saved like any other, no later entry fits', (_how, leave) => {
    atB('record');
    leave();
    run(2000);
    expect([gs.getCurrentRegion(), recorded(), mode(), ls._offQueue !== null]).toEqual(['C', 'S2', 'playback', true]);
  });

  it('a walked step is only written down: it runs once, costs what a key press costs, and a check on the way is told once', () => {
    atB('record');
    const stepped = vi.spyOn(p, '_executeMoveAction');
    const mana = gs.getCurrentMana();
    botWalk(4, 2);
    run(3000);
    const spent = mana - gs.getCurrentMana();
    expect([at(), list(), p._mazeQueue.cursor, stepped.mock.calls.length, spent]).toEqual(['B 4,2', Array(3).fill('E completed'), 3, 0, 3 * 3]);
  });

  it('a step the walker is refused is not written down', () => {
    wall(worlds.B, 4, 2);
    atB('record');
    botWalk(3, 2);
    p._visualizer._plan.push('E'); // into the wall
    run(3000);
    expect([at(), p._visualizer.isStuck(), list()]).toEqual(['B 3,2', true, Array(2).fill('E completed')]);
  });

  it('the steps of the queue\'s own walk, and of a recording that plays, are in the list once', () => {
    atB('bot');
    const longest = { n: 0 };
    for (let i = 0; i < 60; i += 1) { run(50); if (gs.getCurrentRegion() === 'B') longest.n = Math.max(longest.n, p._mazeQueue.length); }
    expect([gs.getCurrentRegion(), longest.n]).toEqual(['D', 7]);
    ls.setBlockMode('B', 1, 'record');
    newLoop();
    run(300);
    press('RRRRRRR');
    run(300);
    newLoop();
    run(300);
    expect([mode(), p._replayDriver !== null, p._mazeQueue.length]).toEqual(['playback', true, 7]);
  });

  it('the list goes on after a walk: a key press, an entry added and taken out, the list cleared', () => {
    atB('record');
    botWalk(3, 2);
    run(3000);
    press('U');
    expect([at(), list(), p._mazeQueue.cursor]).toEqual(['B 3,1', ['E completed', 'E completed', 'N completed'], 3]);
    const added = p._mazeQueue.add(moveEntry('S'));
    botWalk(4, 1); // the walked step goes before what still waits
    run(3000);
    expect([list(), p._mazeQueue.cursor]).toEqual([['E completed', 'E completed', 'N completed', 'E completed', 'S pending'], 4]);
    p._mazeQueue.remove(added.entryId);
    p._mazeQueue.clear();
    botWalk(5, 1);
    run(3000);
    press('R');
    expect([at(), list(), p._mazeQueue.cursor]).toEqual(['B 6,1', ['E completed', 'E completed'], 2]);
  });
});

describe.each([
  ['a text adventure room', { substrate: 'textAdventure', manaEnabled: true }],
  ['a room without a game of its own', null],
])('the exits lead to %s: nothing is loaded here', (_behind, info) => {
  const E7 = moveEntry('E', 7);
  const [OUT, IN_ROOM] = [/^Reached exit in \d+ steps\.$/, /still in the room/];
  /** C and D are no mazes from now on. */
  const noMazes = () => {
    delete worlds.C;
    delete worlds.D;
    publicFunction('procgenPlayer', 'getRegionInfo', (r) => (worlds[r] ? { substrate: 'maze', manaEnabled: true } : info));
  };
  /** Back in B, as from the room behind the exit. */
  const comeBack = () => {
    p.applyLoadedRegion({ region_id: 'B', world: worlds.B, arrivedFrom: null });
    gs.setCurrentRegion('B');
  };

  describe.each([['at normal speed', false], ['Instant', true]])('played %s', (_how, isInstant) => {
    it.each([
      ['by the last step', [E7], 'D'],
      ['by the wanted exit, in the middle', [E7, moveEntry('W', 3), moveEntry('E', 3)], 'D'],
      ['by the wanted exit, inside a folded run', [moveEntry('E', 9)], 'D'],
      ['by another exit, in the middle', [moveEntry('S', 2), moveEntry('N', 2), E7], 'C'],
    ])('%s: one move, the rest is dropped, no word of a stop, and the room is clean when the player comes back', (_what, actions, to) => {
      record('RRRRRRR');
      noMazes();
      replays(actions);
      instant = isInstant;
      newLoop();
      run(6000);
      expect(log).toEqual(['player A>B', `queue B>${to}`]);
      expect([gs.getCurrentRegion(), ls._offQueue !== null, p._replayDriver, p._mazeQueue.isExhausted()]).toEqual([to, to === 'C', null, true]);
      expect([p.message, line(), told.filter((t) => t.startsWith('playbackStopped'))]).toEqual([expect.stringMatching(OUT), null, []]);

      comeBack();
      press('R');
      run(3000);
      expect([at(), p._mazeQueue.length, p._mazeQueue.cursor, log.length]).toEqual(['B 2,2', 1, 1, 2]);
      expect(p.message).not.toMatch(IN_ROOM);
    });
  });

  it.each([
    ['keys', () => press('RRRRRRR')],
    ['keys, then a walk of its own', () => { press('RR'); p._visualizer.walkToTile({ x: 8, y: 2 }); p._ensureVisualizerPlaying(); }],
  ])('recorded by %s: saved once and whole, and it plays out of the room', (_who, go) => {
    noMazes();
    atB('record');
    const kept = vi.spyOn(p, '_finalizeVisitOnExit');
    go();
    run(4000);
    p._visualizer.stop();
    expect([gs.getCurrentRegion(), recorded(), mode(), kept.mock.calls.filter(([exit]) => exit === 'E').length]).toEqual(['D', 'E7', 'playback', 1]);
    newLoop();
    run(6000);
    expect([log, p.message]).toEqual([['player A>B', 'queue B>D'], expect.stringMatching(OUT)]);
  });

  it.each(['B', 'D'])('a room announced again (`resync`, %s) while it plays is no move: it plays on and out', (announced) => {
    record('RRRRRRR');
    noMazes();
    newLoop();
    run(300);
    expect(p._replayDriver).not.toBeNull();
    gs.eventBus.publish('gameState:regionChanged', { newRegion: announced, oldRegion: null, resync: true }, 'gameState');
    expect(p._replayDriver).not.toBeNull();
    run(6000);
    expect([log, p.message]).toEqual([['player A>B', 'queue B>D'], expect.stringMatching(OUT)]);
  });

  it('a new loop while it plays, and a move between two rooms that are not shown here, do what they did', () => {
    record('RRRRRRR');
    noMazes();
    newLoop();
    run(300);
    expect(p._replayDriver).not.toBeNull();
    ls.restartFromStart();
    run(300);
    expect([at(), p._replayDriver, p._mazeQueue.length, told.filter((t) => t.startsWith('playbackStopped'))]).toEqual(['A 1,2', null, 0, []]);

    newLoop();
    run(6000);
    const [before, message] = [p._mazeQueue.length, p.message];
    gs.setCurrentRegion('C'); // from D
    expect([p.currentRegionId, p._mazeQueue.length, p.message, p._replayDriver]).toEqual(['B', before, message, null]);
  });
});

it('a saved path played from the maze\'s own list ends with the room too', () => {
  delete worlds.C;
  atB('manual');
  p._appendEntries([...Array(2).fill('S'), ...Array(2).fill('N'), ...Array(7).fill('E')].map((d) => moveEntry(d)));
  p._startReplayDriver();
  run(6000);
  expect([log, at(), p._replayDriver, p._mazeQueue.isExhausted()]).toEqual([['player A>B', 'player B>C'], 'C 1,4', null, true]);
});

it('a Record room an automatic walk leaves', () => {
  atB('record');
  press('RRRRRR');
  const exit = [...worlds.B.exits.values()].find((e) => e.targetRegion === 'D');
  p._noteWalkedStep({ input: 'E', crossing: null });
  p._onVisualizerExitCross(exit, 'B');
  expect([gs.getCurrentRegion(), recorded(), mode()]).toEqual(['D', 'E7', 'playback']);
});

/** CLOSE in the maze lab: the same world object takes the edited room. */
const closeWithWalls = (cells) => {
  const { world } = p;
  const next = structuredClone(world);
  for (const [x, y] of cells) expect(applyEditOp(next, { op: 'setTile', x, y, tile: 'wall' }).ok).toBe(true);
  expect([p.adoptRoomFromLab(world, next), p.world === world]).toEqual([true, true]);
};

describe('CLOSE in the maze lab brings a changed room in under a replay (S5 maze-panel-edit-in-lab)', () => {
  /** B's recording goes along row 2 onto the exit at 8,2; the room changes with the player at 2,2 to 4,2. */
  function inMidReplay(change) {
    record('RRRRRRR');
    newLoop();
    run(500);
    expect([!!p._replayDriver, p.state.player_pos.x > 1, p.state.player_pos.x < 5]).toEqual([true, true, true]);
    change();
    run(8000);
  }

  it.each([['further on', [5, 2], 'B 4,2'], ['on the last cell before the exit', [7, 2], 'B 6,2']])('a wall %s: the replay stops before it, the rest is the player\'s', (_where, cell, stands) => {
    inMidReplay(() => closeWithWalls([cell]));
    expect(p.message).toMatch(/^Replay stopped at action /);
    expect([at(), log, ls.livePlayRegion(), line()]).toEqual([stands, ['player A>B'], 'B', `${LINE} [button]`]);
  });

  it('the exit is gone: all steps are played, nobody leaves, the room is the player\'s', () => {
    inMidReplay(() => {
      const next = structuredClone(p.world);
      expect([...next.exits].filter(([, e]) => e.exit_id === 'E').map(([k]) => next.exits.delete(k))).toEqual([true]);
      p.adoptRoomFromLab(p.world, next);
    });
    expect([p.message, at(), log, ls.livePlayRegion(), line()]).toEqual([REPLAY_ENDED_IN_ROOM, 'B 8,2', ['player A>B'], 'B', `${LINE} [button]`]);
  });
});

describe('the numbers of a saved queue: of its newest visit, whole or not at all', () => {
  const saved = () => ls._lookupBoundRecording('B', 1);
  const mana = () => saved().annotations?.mana ?? null;
  const LEFT = { net: -27, min: -27 }; // nine steps at 3
  const CHEAPER = { net: -18, min: -18 };
  /** Recorded at 3 a step; from now on a step costs 2; the queue plays it. */
  const playAgain = () => { record(); expect(mana()).toEqual(LEFT); vi.spyOn(p.getPlaybackController(), 'replayActions'); flatStepPrices({ tile: 2 }); newLoop(); };

  it('recorded, then played to its end: the new numbers, and the queue keeps its place and its steps', () => {
    record();
    const { recordedAt, actions } = saved();
    flatStepPrices({ tile: 2 });
    newLoop();
    run(6000);
    expect([gs.getCurrentRegion(), mana(), saved().recordedAt, saved().actions]).toEqual(['D', CHEAPER, recordedAt, actions]);
  });

  it('an old recording without them gets them the same way, and its old numbers are gone', () => {
    record();
    const old = { items: { 'maze/herb': { net: -1, min: -6 } }, xp: { net: 4 } };
    saveQueue(ls._rulesHash(), { ...saved(), annotations: old });
    newLoop();
    expect(saved().annotations).toEqual(old);
    run(6000);
    expect(saved().annotations).toEqual({ mana: LEFT, items: {}, xp: { net: 4 } });
  });

  it.each([
    ['ended by a key', () => { run(700); press('L'); press('DRRRRRRRR'); }, 'D'],
    ['left by another exit', () => { run(700); press('L'); while (p.state.player_pos.x > 1) press('L'); press('DDD'); }, 'C'],
    ['a new loop in the middle', () => { run(700); ls.restartFromStart(); run(300); }, 'A'],
    ['the step onto the exit spends the last mana', () => { gs.currentMana = 18; run(3000); }, 'A'],
    ['the visit started over', () => { run(700); bus.publish('loops:canRecordChanged', { region: 'B', startedOver: true }); run(6000); }, 'D'],
    ['a step that was missed', () => { run(700); p.getPlaybackController().replayActions.mock.lastCall[1].onStepMissed(); run(6000); }, 'D'],
    ['moved out by something else while it is held', () => {
      run(700);
      ls.setPaused(true);
      run(1000);
      expect(ls._hold.still).toBe(true);
      receive['user:regionMove']({ sourceRegion: 'B', targetRegion: 'D', exitName: 'to D' });
    }, 'D'],
  ])('%s: the old numbers stay', (_what, end, where) => {
    playAgain();
    end();
    run(300);
    expect([gs.getCurrentRegion(), mana()]).toEqual([where, LEFT]);
  });

  it.each([
    ['the recording itself leads out by another exit', () => run(6000), 'C'],
    ['a panel moves the player through its exit', () => { run(100); receive['user:regionMove']({ sourceRegion: 'B', targetRegion: 'D', exitName: 'to D', source: 'regionBlockBuilder' }); }, 'D'],
  ])('%s: the old numbers stay', (_what, end, where) => {
    record();
    replays([moveEntry('S', 2)]);
    flatStepPrices({ tile: 2 });
    newLoop();
    end();
    run(300);
    expect([gs.getCurrentRegion(), mana()]).toEqual([where, LEFT]);
  });

  it.each([
    ['a recording without an exit: its last step is its end', null, { net: -8, min: -8 }],
    ['one with an exit that ends in the room is not played to its end', undefined, LEFT],
  ])('%s', (_what, exit, numbers) => {
    record();
    const real = ls._lookupBoundRecording.bind(ls);
    vi.spyOn(ls, '_lookupBoundRecording').mockImplementation((r, i) => (r !== 'B' ? null : { ...real(r, i), actions: [moveEntry('N'), moveEntry('E', 3)],
      worldDigest: undefined, requires: undefined, ...(exit === null ? { leftBy: null, departureExitId: null } : {}) }));
    flatStepPrices({ tile: 2 });
    newLoop();
    run(6000);
    expect([at(), mana()]).toEqual(['B 4,1', numbers]);
  });

  it('`underWayIndex` is its entry while the recording plays or Pause holds it, in every loop, though the queue itself stands; not once the player has the room', () => {
    record();
    for (const loop of ['first', 'later']) {
      newLoop();
      run(700);
      expect([loop, gs.getCurrentRegion(), ls.isProcessing, ls.underWayIndex()]).toEqual([loop, 'B', false, ls.currentActionIndex]);
      ls.setPaused(true);
      run(1000);
      expect([ls._hold.still, ls.underWayIndex()]).toEqual([true, ls.currentActionIndex]);
      ls.setPaused(false);
      expect(ls.underWayIndex()).toBe(ls.currentActionIndex);
      run(6000);
      expect(gs.getCurrentRegion()).toBe('D');
    }
    newLoop();
    run(700);
    press('L');
    expect([ls.isProcessing, ls.underWayIndex()]).toEqual([false, null]);
    ls.setPaused(true);
    expect(ls.underWayIndex()).toBeNull();
  });

  it('`underWayIndex` of an entry the queue runs itself: also on Pause, but not before it has begun', () => {
    ls.isPaused = true;
    const { currentActionIndex: at } = ls;
    const queue = vi.spyOn(ls, 'getActionQueue').mockReturnValue([{ progress: 0 }]);
    ls.currentActionIndex = 0;
    expect([ls.isProcessing, ls._manualActionEntered, ls.underWayIndex()]).toEqual([false, false, null]);
    queue.mockReturnValue([{ progress: 40 }]);
    expect(ls.underWayIndex()).toBe(0);
    ls.isPaused = false; // stopped, not held
    expect(ls.underWayIndex()).toBeNull();
    ls.currentActionIndex = 1; // the queue is done
    ls.isPaused = true;
    expect(ls.underWayIndex()).toBeNull();
    ls.currentActionIndex = at;
  });

  it('Pause pressed during the step that leaves (the NES view ends its step first): it is played to its end', () => {
    playAgain();
    for (let i = 0; i < 400 && at() !== 'B 8,1'; i++) run(10);
    vi.spyOn(p.getPlaybackController(), 'hold').mockReturnValue(true); // the step is under way: nothing stands still yet
    ls.setPaused(true);
    expect([at(), ls._hold.still]).toEqual(['B 8,1', false]);
    run(3000);
    expect([gs.getCurrentRegion(), ls.isPaused, mana()]).toEqual(['D', true, CHEAPER]);
  });

  describe('a visit begins when the room before is paid', () => {
    it('charged by its clock at the way out (Seedling, Bounce)', () => {
      vi.spyOn(ls, '_regionDrainsTime').mockImplementation((r) => r === 'A');
      const settle = vi.spyOn(ls, '_settlePlayClockTail').mockImplementation((r) => { if (r === 'A') gs.deductMana(50); });
      record();
      expect(settle).toHaveBeenCalled();
      expect(mana()).toEqual(LEFT);
    });
    const chargesForTheMove = (mana) => {
      const shape = ls._captureShapeForRegion.bind(ls);
      vi.spyOn(ls, '_captureShapeForRegion').mockImplementation((r) => (r === 'A' ? 'coarse' : shape(r)));
      return vi.spyOn(ls, '_chargeLiveAction').mockImplementation((move) => { if (move.sourceRegion === 'A') gs.deductMana(mana); });
    };
    it('charged for the move itself (Text Adventure)', () => {
      const charge = chargesForTheMove(50);
      record();
      expect(charge).toHaveBeenCalled();
      expect(mana()).toEqual(LEFT);
    });
    it('that charge is the last mana: the new loop\'s visit begins with the full pool', () => {
      record();
      const charge = chargesForTheMove(gs.maxMana);
      newLoop();
      expect([charge.mock.calls.length, gs.getCurrentRegion(), gs.getCurrentMana()]).toEqual([1, 'A', gs.maxMana]);
      expect(ls._visit.numbers()).toEqual({ mana: { net: 0, min: 0 }, items: {} });
    });
  });
});
