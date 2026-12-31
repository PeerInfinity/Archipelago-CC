/**
 * A block's turn comes and its game's panel is not open (⚖ the maintainer 2026-12-26, 65a1d37d): Loops opens it, unless the
 * player closed it. And the Loops panel's lines: a Bot entry that ended without its goal, a closed panel, and the 5-second
 * lines of Load Game and Import. A real GameState, LoopState and LoopUI over a bus that delivers; the panels are a stand-in.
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
const { LoopRenderer } = await import('./loopRenderer.js');

let gs, ls, ui, els, told, open, opened, answer, controller, shape, behind, bus, hasClock;
const el = () => ({ style: { display: 'none' }, textContent: '', addEventListener() {}, querySelector: () => null });
const line = (id = '#loop-state-banner') => (els[id].style.display === 'block' ? els[id].textContent : null);
const frames = async (n = 6) => { for (let i = 0; i < n; i += 1) { vi.advanceTimersByTime(20); await Promise.resolve(); await Promise.resolve(); } };

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (f) => setTimeout(() => f(Date.now()), 16));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  for (const m of ['log', 'info', 'warn', 'error']) vi.spyOn(console, m).mockImplementation(() => {});
  [told, open, opened, answer, shape, behind, hasClock] = [[], new Set(), [], 'opens', 'fine', false, false];
  const subs = new Map();
  bus = {
    subscribe: (n, cb) => { subs.set(n, [...(subs.get(n) ?? []), cb]); return () => {}; },
    publish: (n, d) => { told.push(n); for (const cb of subs.get(n) ?? []) cb(d); },
  };
  controller = { walks: [], walkTo(t) { this.walks.push(t.name); }, stop() {}, needsPanel: () => true, replayActions: vi.fn() };
  substrateRegistry.clear();
  substrateRegistry.register({ id: 'game', label: 'Game', panelComponentType: 'gamePanel', loadRegionEvent: 'x:load', getPlaybackController: () => controller,
    // The capture shape is read off the entry (`captureShapeOf`): a recorder makes it fine, a summary recording summary.
    get takeLastRecording() { return shape === 'fine' ? () => null : undefined; },
    loopSupport: { queueActions: ['regionMove', 'locationCheck'], executeVia: 'solver', manual: true, record: true, playback: true, get playClock() { return hasClock; }, get summaryRecording() { return shape === 'summary'; } } });
  centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getRegionInfo');
  centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', () => ({ substrate: 'game', manaEnabled: true }));
  centralRegistry.panelComponents.set('gamePanel', { moduleId: 'game', moduleInfo: { title: 'Game Room' } });
  setPanelOpener({
    hasPanel: (type) => open.has(type),
    isPanelBehind: (type) => open.has(type) && behind,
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
const CLOSED = 'The queue waits for the Game Room panel, which is closed. Open it in Quick Launch, then press Restart (under Controls).';
const TO_PLAY = ' Open the Game Room panel in Quick Launch to play it.';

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

  // Action Nodes: no Manual, no Record, no recorder and no walk of its own. The default block mode (Record) clamps to
  // Playback, which Loops plays by itself: nothing needs the panel, so nothing is opened.
  it('a game whose blocks Loops plays by itself (Action Nodes): at the default mode, no panel is opened', async () => {
    substrateRegistry.clear();
    substrateRegistry.register({ id: 'game', label: 'Game', panelComponentType: 'gamePanel', loadRegionEvent: 'x:load',
      loopSupport: { queueActions: ['regionMove', 'locationCheck'], manual: false } });
    ls.setGameSpeed(1000); // leaving A, a start that is no menu, costs mana and so takes time
    ls.setPaused(false);
    await frames(20);
    expect([ls.getBlockMode('A', 1), opened, gs.getCurrentRegion()]).toEqual(['playback', [], 'B']);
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

  it.each([['the player closed it', () => ls.notePanelClosed('gamePanel'), []], ['its module is switched off', () => { answer = 'refuses'; }, ['gamePanel']]])('%s: it stays closed, and the lines say so', async (_why, how, asked) => {
    how();
    await start('bot');
    expect([opened, line()]).toEqual([asked, CLOSED]);
    ls.restartFromStart({ autoStart: false });
    expect(line()).toBe(null);
    await start('playback');
    expect(line()).toBe(CLOSED);
    ls.restartFromStart({ autoStart: false });
    await start('manual');
    expect(line()).toBe(`Manual region — play A by hand; exit to B to resume the queue (any other exit skips to the next queue entry that fits, if there is one).${TO_PLAY}`);
    ls.restartFromStart({ autoStart: false });
    await start('record');
    expect(line().endsWith(TO_PLAY)).toBe(true);
  });

  it('on the phone a closed tab keeps its panel, and its game plays on: nothing is said', async () => {
    ls.notePanelClosed('gamePanel');
    setPanelOpener({ hasPanel: () => false, hasPanelInstance: () => true, ensurePanel: () => Promise.resolve() });
    await start('bot');
    expect([controller.walks, line()]).toEqual([['to B'], null]);
  });

  it('a game that plays on without its tab is not waited for', async () => {
    ls.notePanelClosed('gamePanel');
    delete controller.needsPanel;
    await start('bot');
    expect([opened, controller.walks, line()]).toEqual([[], ['to B'], null]);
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

// ⚖ the maintainer 2026-12-26 (6a3f81b5): one setting; off = "Your panel stays", also for a block played by hand.
describe('whose panel is in front', () => {
  let front, instant;
  beforeEach(() => {
    [front, instant] = [[], false];
    ls.eventBus.subscribe('ui:activatePanel', (d) => front.push(d));
    centralRegistry.publicFunctions.get('loops')?.delete('isFocusLocked');
    centralRegistry.registerPublicFunction('loops', 'isFocusLocked', () => instant || !ls.autoOpenGames);
  });
  afterEach(() => centralRegistry.publicFunctions.get('loops')?.delete('isFocusLocked'));
  const GAME = { panelId: 'gamePanel', ensure: false };

  it('Bot, a panel never opened before: once it is there it comes to the front, before the walk', async () => {
    controller.walkTo = (t) => { controller.walks.push(`${t.name}, ${front.length} asked`); };
    await start('bot');
    expect([opened, front, controller.walks]).toEqual([['gamePanel'], [GAME], ['to B, 1 asked']]);
  });

  it.each(['bot', 'manual', 'record', 'playback'])('auto-open off, %s: the panel is made behind the others, and the block goes on', async (mode) => {
    ls.autoOpenGames = false;
    await start(mode);
    expect([opened, front]).toEqual([['gamePanel'], []]);
    expect([controller.walks.length, ls.livePlayRegion(), controller.replayActions.mock.calls.length])
      .toEqual({ bot: [1, null, 0], manual: [0, 'A', 0], record: [0, 'A', 0], playback: [0, null, 1] }[mode]);
  });

  it('an Instant block stays behind; one the player plays by hand does not, whatever mark it still has', async () => {
    instant = true;
    await start('bot');
    expect(front).toEqual([]);
    ls.restartFromStart({ autoStart: false });
    await start('manual');
    expect(front).toEqual([GAME]);
  });

  it('a pause while the panel opens: it does not come up over what the player looks at', async () => {
    let ready;
    setPanelOpener({ hasPanel: (t) => open.has(t), ensurePanel: () => new Promise((f) => { ready = () => { open.add('gamePanel'); f(); }; }) });
    await start('bot');
    ls.setPaused(true);
    ready();
    await frames();
    expect(front).toEqual([]);
  });
});

// ⚖ the maintainer 2026-12-26 (d515a1c6): 15 seconds, the sentence, and "not after leaving the tab in the middle of a room".
describe('a game that has not begun, its tab behind another', () => {
  const WAITS = 'The queue waits for the Game Room panel. Open its tab.';
  const seconds = (n) => frames(n * 50 + 2);
  const clock = (running, gameSeconds) => bus.publish('substrate:playClock', { region: 'A', running, stats: gameSeconds === undefined ? null : { gameSeconds } });
  beforeEach(() => { [hasClock, behind] = [true, true]; open.add('gamePanel'); });

  it.each(['bot', 'playback'])('%s: the line comes 15 seconds after the block\'s turn began, once', async (mode) => {
    await start(mode);
    await seconds(13);
    expect(line()).toBe(null);
    await seconds(3);
    expect(line()).toBe(WAITS);
    await seconds(3);
    expect(told.filter((e) => e === 'loops:gameWaits').length).toBe(1);
  });

  it('it goes when the game plays: its clock has counted time; "running" alone is said without a frame too', async () => {
    await start('bot');
    clock(true, 0);
    await seconds(16);
    expect(line()).toBe(WAITS);
    clock(true, 0.5);
    expect(line()).toBe(null);
    await seconds(20); // the tab left in the middle of the room: known, no line
    expect(line()).toBe(null);
  });

  it('a clock that counts no seconds: "running" is all it can say', async () => {
    await start('bot');
    clock(true);
    await seconds(17);
    expect(line()).toBe(null);
  });

  it('it goes when the tab comes to the front, and comes again when it goes behind', async () => {
    await start('bot');
    await seconds(16);
    behind = false;
    await seconds(1);
    expect(line()).toBe(null);
    behind = true;
    await seconds(1);
    expect(line()).toBe(WAITS);
  });

  it('a pause takes it away at once, and does not count', async () => {
    await start('bot');
    await seconds(10);
    ls.setPaused(true);
    await seconds(30);
    ls.resumeProcessing();
    ls.isPaused = false;
    await seconds(1);
    expect(line()).toBe(null);
    await start('bot');
    await seconds(16);
    expect(line()).toBe(WAITS);
    ls.setPaused(true);
    expect(line()).toBe(null);
  });

  it('a new loop counts from nothing; Loop mode off takes the line away', async () => {
    await start('bot');
    await seconds(16);
    gs.loopResetCount += 1;
    await seconds(1);
    expect(line()).toBe(null);
    await seconds(15);
    expect(line()).toBe(WAITS);
    gs.setLoopModeActive(false);
    expect(line()).toBe(null);
  });

  it('no line for a game without a clock, for a block played by hand, or for a closed panel, which has its own', async () => {
    hasClock = false;
    await start('bot');
    await seconds(17);
    expect(line()).toBe(null);
    ls.stopProcessing();
    hasClock = true;
    await start('manual');
    await seconds(17);
    expect(line()).toMatch(/by hand/);
    expect(told).not.toContain('loops:gameWaits');
  });

  it('a closed panel keeps its own line', async () => {
    open.clear();
    ls.notePanelClosed('gamePanel');
    await start('bot');
    await seconds(17);
    expect(line()).toBe(CLOSED);
  });

  it('Playback, paused: no line while it is paused', async () => {
    await start('playback');
    await seconds(16);
    ls.isPaused = true;
    await seconds(1);
    expect(line()).toBe(null);
  });

  it('another line that came meanwhile stays when the wait is over', async () => {
    await start('bot');
    await seconds(16);
    bus.publish('loops:botStopped', { region: 'A', label: 'x' });
    const other = line();
    expect(other).toMatch(/^The queue stopped/);
    behind = false;
    await seconds(1);
    expect(line()).toBe(other);
  });

  it('a Loops panel opened later says it too', async () => {
    await start('bot');
    await seconds(16);
    els['#loop-state-banner'].style.display = 'none';
    ui._stateBannerUnsubscribes = null;
    ui.attachInternalListeners();
    expect(line()).toBe(WAITS);
  });
});

describe('a Bot entry that ended without its goal', () => {
  beforeEach(() => open.add('gamePanel'));
  const words = (why, button) => `The queue stopped: the Bot could not finish "Move to B" in A. ${why} Press ${button} to try again.`;

  it('no reason: perhaps something is still closed; Start takes the line away', async () => {
    await start('bot');
    ls._stopBotExecutedAction();
    ls._delegatedAction = ls.currentAction;
    ls._handleSubstrateActionCompleted({ completed: false });
    expect([line(), ls.getProcessingState()]).toEqual([words('Perhaps something there is still closed.', 'Start'), 'idle']);
    ls.setPaused(false);
    expect(line()).toBe(null);
  });

  it('after Step the button is Resume', async () => {
    ls.setBlockMode('A', 1, 'bot');
    ls.step();
    await frames();
    ls._stopBotExecutedAction();
    ls._delegatedAction = ls.currentAction;
    ls._handleSubstrateActionCompleted({ completed: false });
    expect(line()).toBe(words('Perhaps something there is still closed.', 'Resume'));
  });

  // Today's game reasons are written for developers: the line never gives them.
  it.each(['the lift is stuck', ''])('the game reports the walk failed (%j), or refuses it at once: its reason is not given', async (reason) => {
    await start('bot');
    ls._handleBotWalkFailed({ reason });
    expect(line()).toBe(words('Perhaps something there is still closed.', 'Resume'));
    ls.setPaused(false);
    await frames();
    controller.walkTo = () => false;
    controller.lastRefusal = 'no name → cell map';
    ls.restartFromStart({ autoStart: false });
    await start('bot');
    expect(line()).toBe(words('Perhaps something there is still closed.', 'Resume'));
  });

  // Ended, not failed: the maze's room loaded again ("Edit in Maze Lab", a new world); the player stays in the room.
  it('a walk the game says was ended: nothing is said, and the queue stops', async () => {
    await start('bot');
    ls._stopBotExecutedAction();
    ls._delegatedAction = ls.currentAction;
    ls._handleSubstrateActionCompleted({ completed: false, ended: true });
    expect([line(), ls.getProcessingState(), told.includes('loops:botStopped')]).toEqual([null, 'idle', false]);
  });

  it('a new loop at the end of the mana, and the player\'s own pause: nothing is said', async () => {
    await start('bot');
    ls._stopBotExecutedAction();
    ls._delegatedAction = ls.currentAction;
    ls._handleSubstrateActionCompleted({ completed: false });
    ls._resetLoop();
    expect(line()).toBe(null);
    await start('bot');
    ls.setPaused(true);
    ls._handleSubstrateActionCompleted({ completed: false });
    expect(line()).toBe(null);
  });

  it('a refusal with a reason keeps its own line, alone, and Start takes it away', async () => {
    await start('bot');
    ls._stopBotExecutedAction();
    ls._delegatedAction = ls.currentAction;
    ls._handleSubstrateActionCompleted({ completed: false, reason: 'the rope did not open' });
    expect(line()).toBe('Loop queue stopped — Move to B in A was refused: the rope did not open. Fix the queue (or reset the loop) and press Start.');
    ls.setPaused(false);
    expect(line()).toBe(null);
  });
});

// ⚖ the maintainer 2026-12-26 (65a1d37d): the status line names the entry the Bot plays. A Bot park runs no frames, so
// nothing else draws it: it kept "Queue idle".
describe('the status line while the Bot plays', () => {
  beforeEach(() => open.add('gamePanel'));
  const label = (byBot) => {
    const box = { innerHTML: '' };
    const r = new LoopRenderer(null, null, { querySelector: (q) => (q === '#current-action-container' ? box : null) }, null, null);
    r.updateCurrentActionDisplay({ progress: 0 }, { currentActionIndex: 0, isBotPlaying: () => byBot }, () => [{}, {}], () => 5, () => 'Move to B', true);
    return box.innerHTML.replace(/\s+/g, ' ');
  };

  it('the Bot taking the entry tells the status line, which names it without a mana cost or bar', async () => {
    await start('bot');
    expect([told.filter((n) => n === 'loopState:newActionStarted').length, ls.isBotPlaying()]).toEqual([1, true]);
    expect(label(true)).toContain('Action 1 of 2: Move to B');
    expect(label(true)).not.toContain('mana-cost');
    expect(label(true)).toContain('display: none');
    expect(label(false)).toContain('class="mana-cost"');
    expect(label(false)).not.toContain('display: none');
  });
});

describe('Load Game and Import', () => {
  it('nothing saved: the 5-second line', () => {
    vi.spyOn(ls, 'loadFromStorage').mockReturnValue(false);
    ui._handleLoadStateClick();
    expect(line('#loop-feedback-banner')).toBe('No saved game found.');
    vi.advanceTimersByTime(5001);
    expect(line('#loop-feedback-banner')).toBe(null);
  });

  it('a saved game: no line', () => {
    vi.spyOn(ls, 'loadFromStorage').mockReturnValue(true);
    ui._handleLoadStateClick();
    expect(line('#loop-feedback-banner')).toBe(null);
  });

  it.each([['no JSON', (r) => r.onload({ target: { result: 'x{' } })], ['cannot be read', (r) => r.onerror()]])('a file that %s', (_how, ends) => {
    vi.stubGlobal('FileReader', class { readAsText() { ends(this); } });
    ui._importState({});
    expect(line('#loop-feedback-banner')).toBe('The file could not be imported.');
  });
});

describe('Loop mode goes off: no line about the queue stays', () => {
  it.each([['manual', 'Manual region'], ['record', 'ecording A']])('a %s block that is played by hand', async (mode, says) => {
    ls.setBlockMode('A', 1, mode);
    ls.startProcessing();
    await frames();
    expect(line()).toContain(says);
    gs.setLoopModeActive(false);
    await frames();
    expect(line()).toBeNull();
    bus.publish('loops:canRecordChanged', {}); // what the line was made from is forgotten too
    expect(line()).toBeNull();
  });

  it('a line about a stop, and the one about a recording that stopped', () => {
    bus.publish('loops:botStopped', { region: 'A', label: 'a check' });
    els['#loop-playback-stopped'].style.display = 'block';
    gs.setLoopModeActive(true); // no change
    expect(line()).toContain('The queue stopped');
    gs.setLoopModeActive(false);
    expect([line(), line('#loop-playback-stopped')]).toEqual([null, null]);
  });
});
