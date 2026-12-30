/**
 * The Loops panel's line under the mana bar when the queue stops (⚖ the maintainer 2026-12-26, be6a84b2): why the Bot stopped, where
 * its game names a cause, and that the mana ran out. A real GameState, LoopState and LoopUI over a bus that delivers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameState } from '../gameState/state.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { setPanelOpener } from '../../app/core/panelOpener.js';
import { runNewLoop } from './newLoop.js';
import { makeStubStateManager } from './testHarness.js';

const held = vi.hoisted(() => ({ ls: null }));
vi.mock('./loopStateSingleton.js', () => ({ default: new Proxy({}, { get: (_t, k) => { const v = held.ls?.[k]; return typeof v === 'function' ? v.bind(held.ls) : v; }, set: (_t, k, v) => { held.ls[k] = v; return true; } }) }));
const { LoopState } = await import('./loopState.js');
const { default: LoopUI } = await import('./loopUI.js');

let gs, ls, els, banner, shown, delegated, pool;
const el = () => ({ style: { display: 'none' }, textContent: '', addEventListener() {}, querySelector: () => null });
const line = () => (banner.style.display === 'block' ? banner.textContent : null);
const frames = async (n = 6) => { for (let i = 0; i < n; i += 1) { vi.advanceTimersByTime(20); await Promise.resolve(); await Promise.resolve(); } };

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (f) => setTimeout(() => f(Date.now()), 16));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  for (const m of ['log', 'info', 'warn', 'error']) vi.spyOn(console, m).mockImplementation(() => {});
  [shown, delegated, pool] = [[], false, null];
  const subs = new Map();
  const bus = {
    subscribe: (n, cb) => { subs.set(n, [...(subs.get(n) ?? []), cb]); return () => {}; },
    publish: (n, d) => { for (const cb of subs.get(n) ?? []) cb(d); },
  };
  substrateRegistry.clear();
  substrateRegistry.register({ id: 'game', label: 'Game', panelComponentType: 'gamePanel', loadRegionEvent: 'x:load', getPlaybackController: () => ({ walkTo() {}, stop() {} }),
    loopSupport: { queueActions: ['regionMove'], executeVia: 'solver', manual: true, record: true, playback: true, summaryRecording: true, pool: () => pool } });
  centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getRegionInfo');
  centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', () => ({ substrate: 'game', manaEnabled: true }));
  setPanelOpener({ hasPanel: () => true, ensurePanel: () => Promise.resolve() });
  gs = new GameState(bus);
  held.ls = ls = new LoopState();
  const api = { getState: () => gs, getQueueEndRegion: () => gs.getLastRegionInPath() };
  for (const f of ['getPath', 'getCurrentRegion', 'getCurrentMana', 'getMaxMana', 'refillMana']) api[f] = (...a) => gs[f](...a);
  ls.setDependencies({ eventBus: bus, stateManager: makeStubStateManager(), gameState: api, dispatcher: { publish: (n, d) => { if (n === 'user:regionMove') gs.setCurrentRegion(d.targetRegion); }, publishToNextModule() {} } });
  ls._resolveLoopStartRegion = () => 'A';
  gs.setStartRegions(['A']);
  gs.setCurrentRegion('A');
  gs.setLoopModeActive(true);
  gs.updatePath('B', 'to B', 'A');
  banner = el();
  els = { '#loop-state-banner': banner, '#loop-feedback-banner': el(), '#loop-playback-stopped': el() };
  const ui = Object.create(LoopUI.prototype);
  Object.assign(ui, { eventBus: bus, _applyPoolName() {}, getActionQueue: () => ls.getActionQueue(), loopBlockBuilder: { blockName: (r) => ({ displayName: r }) },
    rootElement: { children: [], querySelector: (s) => els[s] ?? null, querySelectorAll: () => [] }, renderLoopPanel() {} });
  ui.attachInternalListeners();
  for (const e of ['loops:botStopped', 'loops:manaRanOut']) bus.subscribe(e, () => shown.push(line()));
});
afterEach(() => {
  ls.stopProcessing();
  ls.stopTimeDrain();
  setPanelOpener(null);
  substrateRegistry.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const run = async (mode) => { ls.setBlockMode('A', 1, mode); ls.setPaused(false); await frames(); };
const stopped = (why, button = 'Resume') => `The queue stopped: the Bot could not finish "Move to B" in A. ${why} Press ${button} to try again.`;
const GENERAL = 'Perhaps something there is still closed.';
const manaOut = (button) => `The mana ran out, so a new loop started. Press ${button} to go on.`;

describe('why the Bot stopped', () => {
  it.each([
    ['notRunning', 'The game is not running yet. Open the Flash Panel, and press ▶ Start there if you see it.'],
    ['noWay', 'It found no way. You may need an item first. You can also try it yourself: choose Manual in its block.'],
    [undefined, GENERAL], ['somethingElse', GENERAL], ['constructor', GENERAL], [{ text: 'x' }, GENERAL],
  ])('the cause %j', async (cause, why) => {
    await run('bot');
    ls._handleBotWalkFailed({ substrate: 'game', reason: 'seam 7 of tape 3 refused', ...(cause ? { cause } : {}) });
    expect(line()).toBe(stopped(why));
    ls.setPaused(false);
    expect(line()).toBe(null);
  });
});

it.each(['The maze found no way to X.', 'the door is shut'])('a game\'s own reason stands in the line, with one full stop: %s', async (reason) => {
  await run('bot');
  ls._stopBotExecutedAction();
  ls._delegatedAction = ls.currentAction;
  ls._handleSubstrateActionCompleted({ completed: false, reason, retry: false });
  expect(line()).toBe(`Loop queue stopped — Move to B in A was refused: ${reason.replace(/\.$/, '')}. Fix the queue (or reset the loop) and press Start.`);
});

/** The pool is empty, and Loops' own clock (a Bot block paid by time, or the frame of its own action) sees it. */
const spent = () => { gs.currentMana = 0; ls._maybeResetForOOM(); };
/** A game's walk for the queue took the last mana: it answers, then starts the new loop, as the maze does. */
const spentByWalk = (answer = { manaOut: true }) => {
  ls._stopBotExecutedAction();
  ls._delegatedAction = ls.currentAction;
  ls._handleSubstrateActionCompleted({ completed: false, ...answer });
  runNewLoop({ reset: () => gs.triggerLoopReset(), move: () => { gs.setCurrentRegion('A'); return true; }, announce: (moved) => ls.announceForeignNewLoop({ moved }) });
};

describe('the mana ran out', () => {
  it('a Bot block paid by time: the line, once, and Resume takes it away', async () => {
    await run('bot');
    spent();
    expect([line(), ls.getProcessingState(), shown]).toEqual([manaOut('Resume'), 'paused', [manaOut('Resume')]]);
    ls.setPaused(false);
    expect(line()).toBe(null);
  });
  it('with Auto-restart on it goes on: no line', async () => {
    ls.setAutoRestartQueue(true);
    await run('bot');
    spent();
    expect([line(), ls.getProcessingState(), shown]).toEqual([null, 'running', []]);
  });
  it.each([[true], [false]])('in a Step it stops, with Auto-restart on or off (%j): the line', async (auto) => {
    ls.setAutoRestartQueue(auto);
    ls.setBlockMode('A', 1, 'bot');
    ls.step();
    await frames();
    spent();
    expect([line(), ls.getProcessingState()]).toEqual([manaOut('Resume'), 'paused']);
  });

  it.each([['manual'], ['record'], ['playback']])('a room played by hand, or a recording that plays (%s): the button is called Start; with Auto-restart on it goes on', async (mode) => {
    await run(mode);
    expect(ls.livePlayRegion()).toBe('A');
    gs.deductMana(1e9);
    expect([line(), ls.getProcessingState(), shown]).toEqual([manaOut('Start'), 'idle', [manaOut('Start')]]);
    ls.setAutoRestartQueue(true);
    ls.restartFromStart({ autoStart: false });
    shown.length = 0;
    await run(mode);
    gs.deductMana(1e9);
    expect([line() === manaOut('Start'), ls.isProcessing, shown]).toEqual([false, true, []]);
  });
  it('a Step into a room played by hand: with Auto-restart on it stops too, and says so', async () => {
    ls.setAutoRestartQueue(true);
    ls.setBlockMode('A', 1, 'manual');
    ls.step();
    await frames();
    gs.deductMana(1e9);
    expect([ls.isProcessing, line(), shown.length]).toEqual([false, manaOut(ls.getProcessingState() === 'paused' ? 'Resume' : 'Start'), 1]);
  });
  it('a room played by hand while the player has paused the queue: the mana did not stop it, no line', async () => {
    await run('manual');
    ls.setPaused(true);
    gs.deductMana(1e9);
    expect(shown).toEqual([]);
  });

  it('a walk of the maze for a Bot block stops the queue: the line, never the Bot\'s', async () => {
    await run('bot');
    spentByWalk();
    expect([line(), ls.getProcessingState(), shown]).toEqual([manaOut('Start'), 'idle', [manaOut('Start')]]);
  });
  it('a walk of the maze for a Bot block, with Auto-restart on: the queue goes on from its first action, no line', async () => {
    ls.setAutoRestartQueue(true);
    await run('bot');
    spentByWalk();
    expect([line(), ls.getProcessingState(), ls.currentActionIndex, shown]).toEqual([null, 'running', 0, []]);
  });
  it('the same in a Step: it stops, with the line', async () => {
    ls.setAutoRestartQueue(true);
    ls.setBlockMode('A', 1, 'bot');
    ls.step();
    await frames();
    spentByWalk();
    expect([line(), ls.getProcessingState()]).toEqual([manaOut('Resume'), 'paused']);
    await frames();
    expect(ls.isProcessing).toBe(false);
  });
  it('whoever stops the queue at that new loop (the Playback Bot\'s runner) keeps it stopped', async () => {
    ls.setAutoRestartQueue(true);
    await run('bot');
    const off = ls.eventBus.subscribe('loopState:loopReset', () => ls.stopProcessing());
    spentByWalk();
    off();
    expect(ls.getProcessingState()).toBe('idle');
  });
  it('Auto-restart on, and a walk that stopped the queue for another reason: a new loop does not start it', async () => {
    ls.setAutoRestartQueue(true);
    await run('bot');
    spentByWalk({});
    await frames();
    expect(ls.getProcessingState()).toBe('idle');
  });
  it('a walk that ended otherwise, and a later new loop of a game: no line about mana', async () => {
    await run('bot');
    spentByWalk({});
    expect([line(), shown]).toEqual([null, [stopped(GENERAL, 'Start')]]);
    await run('bot');
    spentByWalk();
    shown.length = 0;
    runNewLoop({ reset: () => gs.triggerLoopReset(), move: () => true, announce: (moved) => ls.announceForeignNewLoop({ moved }) });
    expect([line(), shown]).toEqual([null, []]);
  });

  it('the walk said that the mana is gone, but its new loop never came: a later one, begun otherwise, says nothing', async () => {
    const answer = async () => {
      await run('bot');
      ls._stopBotExecutedAction();
      ls._delegatedAction = ls.currentAction;
      ls._handleSubstrateActionCompleted({ completed: false, manaOut: true });
    };
    const laterLoop = () => runNewLoop({ reset: () => gs.triggerLoopReset(), move: () => true, announce: (moved) => ls.announceForeignNewLoop({ moved }) });
    await answer();
    await frames();
    laterLoop();
    expect([line(), shown]).toEqual([null, []]);
    await answer();
    gs.isLoopModeActive = false; // off in between
    laterLoop();
    expect([line(), shown]).toEqual([null, []]);
  });

  it('the player\'s own pause and a finished Step: no line', async () => {
    await run('bot');
    ls.setPaused(true);
    expect([line(), shown]).toEqual([null, []]);
    ls.step();
    await frames();
    ls._completeBotExecutedAction();
    await frames();
    expect([line(), shown]).toEqual([null, []]);
  });
  it('the Bot stops with a cause, then the mana is empty: one line at a time, the Bot\'s, until the queue goes on', async () => {
    await run('bot');
    gs.currentMana = 1;
    ls._handleBotWalkFailed({ substrate: 'game', reason: 'x', cause: 'noWay' });
    const bots = line();
    ls._timeDrainTick(); // a stopped queue is charged nothing
    await frames();
    expect([bots, line(), gs.currentMana, shown.length]).toEqual([expect.stringContaining('It found no way.'), bots, 1, 1]);
    ls.setPaused(false);
    await frames();
    spent();
    expect(line()).toBe(manaOut('Resume'));
    ls._handleBotWalkFailed({ substrate: 'game', reason: 'late', cause: 'noWay' });
    expect(line()).toBe(manaOut('Resume'));
  });
  it('a world that calls the pool otherwise: its own word', async () => {
    pool = { name: 'Time', unit: 'h' };
    await run('bot');
    spent();
    expect(line()).toBe('The time ran out, so a new loop started. Press Resume to go on.');
  });
});
