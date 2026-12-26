/**
 * A block's turn comes and its game's panel is not open (⚖ the maintainer 2026-12-26, 65a1d37d): Loops opens it, unless the
 * player closed it. A real GameState, LoopState and LoopUI over a bus that delivers; the panels are a stand-in.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameState } from '../gameState/state.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { setPanelOpener } from '../../app/core/panelOpener.js';
import { makeStubStateManager } from './testHarness.js';

const held = vi.hoisted(() => ({ ls: null }));
vi.mock('./loopStateSingleton.js', () => ({ default: new Proxy({}, { get: (_t, k) => { const v = held.ls?.[k]; return typeof v === 'function' ? v.bind(held.ls) : v; }, set: (_t, k, v) => { held.ls[k] = v; return true; } }) }));
const { LoopState } = await import('./loopState.js');
const { default: LoopUI } = await import('./loopUI.js');

let gs, ls, ui, els, told, open, opened, answer, controller, shape;
const el = () => ({ style: { display: 'none' }, textContent: '', addEventListener() {}, querySelector: () => null });
const line = (id = '#loop-state-banner') => (els[id].style.display === 'block' ? els[id].textContent : null);
const frames = async (n = 6) => { for (let i = 0; i < n; i += 1) { vi.advanceTimersByTime(20); await Promise.resolve(); await Promise.resolve(); } };

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (f) => setTimeout(() => f(Date.now()), 16));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  for (const m of ['log', 'info', 'warn', 'error']) vi.spyOn(console, m).mockImplementation(() => {});
  [told, open, opened, answer, shape] = [[], new Set(), [], 'opens', 'fine'];
  const subs = new Map();
  const bus = {
    subscribe: (n, cb) => { subs.set(n, [...(subs.get(n) ?? []), cb]); return () => {}; },
    publish: (n, d) => { told.push(n); for (const cb of subs.get(n) ?? []) cb(d); },
  };
  controller = { walks: [], walkTo(t) { this.walks.push(t.name); }, stop() {}, needsPanel: () => true, replayActions: vi.fn() };
  substrateRegistry.clear();
  substrateRegistry.register({ id: 'game', label: 'Game', panelComponentType: 'gamePanel', loadRegionEvent: 'x:load', getPlaybackController: () => controller,
    // The capture shape is read off the entry (`captureShapeOf`): a recorder makes it fine, a summary recording summary.
    get takeLastRecording() { return shape === 'fine' ? () => null : undefined; },
    loopSupport: { queueActions: ['regionMove', 'locationCheck'], executeVia: 'solver', manual: true, record: true, playback: true, get summaryRecording() { return shape === 'summary'; } } });
  centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getRegionInfo');
  centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', () => ({ substrate: 'game', manaEnabled: true }));
  centralRegistry.panelComponents.set('gamePanel', { moduleId: 'game', moduleInfo: { title: 'Game Room' } });
  setPanelOpener({
    hasPanel: (type) => open.has(type),
    ensurePanel: (type, { focus = true } = {}) => { opened.push(focus ? `${type} (focused)` : type); if (answer === 'refuses') return Promise.reject(new Error('switched off')); if (answer === 'waits') return new Promise(() => {}); open.add(type); return Promise.resolve(); },
  });
  gs = new GameState(bus);
  held.ls = ls = new LoopState();
  const api = { getState: () => gs, getQueueEndRegion: () => gs.getLastRegionInPath() };
  for (const f of ['getPath', 'getCurrentRegion', 'getCurrentMana', 'getMaxMana', 'refillMana']) api[f] = (...a) => gs[f](...a);
  ls.setDependencies({ eventBus: bus, stateManager: makeStubStateManager(), gameState: api, dispatcher: { publish: (n, d) => { if (n === 'user:regionMove') gs.setCurrentRegion(d.targetRegion); }, publishToNextModule() {} } });
  ls._resolveLoopStartRegion = () => 'A';
  vi.spyOn(ls, '_lookupBoundRecording').mockReturnValue({ actions: [] });
  gs.setStartRegions(['A']);
  gs.setCurrentRegion('A');
  gs.setLoopModeActive(true);
  gs.maxMana = gs.currentMana = 1e6;
  gs.updatePath('B', 'to B', 'A');
  els = Object.fromEntries(['#loop-feedback-banner', '#loop-state-banner', '#loop-playback-stopped'].map((id) => [id, el()]));
  ui = Object.create(LoopUI.prototype);
  Object.assign(ui, { eventBus: bus, _applyPoolName() {}, getActionQueue: () => ls.getActionQueue(), loopBlockBuilder: { blockName: (r) => ({ displayName: r }) },
    rootElement: { children: [], querySelector: (s) => els[s] ?? null, querySelectorAll: () => [] }, renderLoopPanel() {} });
  ui.attachInternalListeners();
});
afterEach(() => {
  ls.stopProcessing();
  ls.stopTimeDrain();
  setPanelOpener(null);
  centralRegistry.panelComponents.delete('gamePanel');
  substrateRegistry.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const start = async (mode) => { ls.setBlockMode('A', 1, mode); ls.setPaused(false); await frames(); };

describe('the panel of the block whose turn comes', () => {
  it('Bot: it is opened, once, and the walk begins when it is there', async () => {
    await start('bot');
    expect([opened, controller.walks, line()]).toEqual([['gamePanel'], ['to B'], null]);
  });

  it.each(['manual', 'record'])('%s: it is opened, and the line says nothing of a panel', async (mode) => {
    await start(mode);
    expect([opened, ls.handPlay()]).toEqual([['gamePanel'], mode === 'manual' ? 'manual' : ls.handPlay()]);
    expect(line()).toMatch(/by hand; exit to B/);
    expect(line()).not.toContain('Quick Launch');
  });

  it('Playback: it is opened before the recording plays', async () => {
    answer = 'waits';
    await start('playback');
    expect([opened, controller.replayActions.mock.calls.length]).toEqual([['gamePanel'], 0]);
    ls.stopProcessing();
    answer = 'opens';
    await start('playback');
    expect([controller.replayActions.mock.calls.length, line()]).toEqual([1, null]);
  });

  it('Playback of a block that Loops plays by itself: no panel is opened', async () => {
    shape = 'coarse';
    await start('playback');
    expect(opened).toEqual([]);
  });

  it('already open: nothing is opened', async () => {
    open.add('gamePanel');
    await start('bot');
    expect([opened, controller.walks]).toEqual([[], ['to B']]);
  });

  it('a pause while it opens: the walk does not begin behind the player\'s back, and Resume begins it once', async () => {
    let ready;
    setPanelOpener({ hasPanel: (t) => open.has(t), ensurePanel: () => new Promise((f) => { ready = () => { open.add('gamePanel'); f(); }; }) });
    await start('bot');
    ls.setPaused(true);
    ready();
    await frames();
    expect(controller.walks).toEqual([]);
    ls.setPaused(false);
    await frames();
    expect(controller.walks).toEqual(['to B']);
  });

  it('closed by the player and opened again by them: Loops opens it again after that only if it was not closed since', async () => {
    ls.notePanelClosed('gamePanel');
    open.add('gamePanel');
    await start('bot');
    open.clear(); // gone without the player closing it: another layout
    ls.restartFromStart({ autoStart: false });
    await start('bot');
    expect(opened).toEqual(['gamePanel']);
  });
});
