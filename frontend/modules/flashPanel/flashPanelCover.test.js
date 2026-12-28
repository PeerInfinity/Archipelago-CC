/**
 * Seedling's cover (⚖ the maintainer 2026-12-27): no play while the player isn't in one of its regions. Driven on a bare panel through
 * the real `_updateCover` / `_setGameUp`, the teleports and `focusGame`; what is told is procgenPlayer's answer, set here.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../stateManager/index.js', () => ({
  stateManagerProxySingleton: { getStaticData: () => null, getLatestStateSnapshot: () => null },
  getLastRawJsonData: () => null,
}));
const glue = { substrateIds: new Set(['flash_seedling', 'flash_seedling_gen']) };
vi.mock('./index.js', async (original) => ({ ...await original(), getSeedlingRegionGlue: () => glue }));

const { FlashPanelUI } = await import('./flashPanelUI.js');
const { WasmBridgeAdapter } = await import('./wasmBridgeAdapter.js');
const { centralRegistry } = await import('../../app/core/centralRegistry.js');
const { ONLY_BY_THE_QUEUE } = await import('../regionView/clickActions.js');
const { fakeDocument, withFocusAndFrameWindows, keySwallowed } = await import('../commonUI/rulesPendingNotice.testkit.js');

const SENTENCE = "You aren't in one of this game's regions.";
const SEEDLING = { substrate: 'flash_seedling', componentType: 'flashPanel', label: 'Seedling' };
const MAZE = { substrate: 'maze', componentType: 'mazeRoomPanel', label: 'Maze' };
let active, warehouse, loop, doc;

beforeEach(() => {
  [active, warehouse, loop] = [null, new Map(), false];
  vi.spyOn(centralRegistry, 'getPublicFunction').mockImplementation((_m, f) => (
    { getActiveSubstrate: () => active, getWarehouse: () => warehouse, isLoopModeActive: () => loop }[f] ?? null));
  doc = globalThis.document = fakeDocument();
  const make = doc.createElement;
  doc.createElement = (tag) => {
    const e = Object.assign(make(tag), { addEventListener() {}, removeEventListener() {} });
    e.replaceChildren = (...k) => { e.textContent = ''; e.append(...k); };
    return e;
  };
  withFocusAndFrameWindows(doc);
});
afterEach(() => { vi.restoreAllMocks(); delete globalThis.document; });

function panel(componentState = {}) {
  const log = [];
  const asked = [];
  const ui = Object.create(FlashPanelUI.prototype);
  Object.defineProperty(ui, 'eventBus', { value: { publish() {}, subscribe() {}, unsubscribe() {} }, configurable: true });
  Object.assign(ui, {
    componentState, flashObjectId: 'game', _panelLog: (t) => log.push(t), _renderCheckpoints: (t) => { ui.resumed = t; }, log, asked,
    adapter: new Proxy({}, { get: (_, k) => { asked.push(k); return () => ({ ok: true }); } }),
    rootElement: Object.assign(doc.createElement('div'), { dataset: {}, querySelectorAll: () => ui.buttons, querySelector: () => ui.line }),
    buttons: [{ style: {} }], line: { style: {} }, swfContainer: doc.createElement('div'),
  });
  ui.game = doc.createElement('iframe');
  ui.swfContainer.appendChild(ui.game);
  doc.getElementById = (id) => (id === 'game' ? ui.game : null);
  return ui;
}
const shown = (ui) => !!ui._cover && ui._cover.root.style.display !== 'none' && ui._cover.root.parentNode === ui.swfContainer;

describe('when the cover is there', () => {
  it('not before the game is up: its Start button stays reachable; then at once', () => {
    const ui = panel();
    ui._updateCover();
    expect([shown(ui), keySwallowed(ui.game.contentWindow)]).toEqual([false, false]);
    ui._setGameUp(true);
    expect([shown(ui), keySwallowed(ui.game.contentWindow)]).toEqual([true, true]);
    expect(ui._cover.root.textContent).toBe(SENTENCE);
  });

  it('in another game\'s region it names that game; in both kinds of Seedling region it is gone', () => {
    const ui = panel();
    active = MAZE;
    ui._setGameUp(true);
    expect([shown(ui), ui._cover.root.textContent]).toEqual([true, 'Currently playing Maze.Open the Maze panel']);
    for (const substrate of glue.substrateIds) {
      active = { ...SEEDLING, substrate };
      ui._updateCover();
      expect([shown(ui), keySwallowed(ui.game.contentWindow)]).toEqual([false, false]);
    }
  });

  it('never in a world without regions of games, nor over a pinned game', () => {
    warehouse = null;
    const ui = panel();
    ui._setGameUp(true);
    expect(shown(ui)).toBe(false);
    warehouse = new Map();
    const pinned = panel({ wasmPath: 'x' });
    pinned._setGameUp(true);
    expect(shown(pinned)).toBe(false);
  });

  it('goes with its game, and comes back over the next one', () => {
    const ui = panel();
    ui._setGameUp(true);
    ui._setGameUp(false);
    ui.swfContainer.innerHTML = '';
    expect(shown(ui)).toBe(false);
    ui.swfContainer.appendChild(ui.game = doc.createElement('iframe'));
    ui._setGameUp(true);
    expect([shown(ui), keySwallowed(ui.game.contentWindow)]).toEqual([true, true]);
  });
});

describe('the game stands still exactly while it is covered', () => {
  /** A JS page's clock behind the panel, and the bot's walk; `told` = what they heard, in order. */
  const withClock = () => {
    const ui = panel(), told = [];
    glue.stopBotWalks = () => { told.push('walk stopped'); return 0; };
    ui.adapter = { _getWin: () => ({ __seedlingJsClock: { standStill: (on) => told.push(on ? 'still' : 'goes on') } }) };
    return { ui, told };
  };
  afterEach(() => { delete glue.stopBotWalks; });

  it('it stands once the game is up under the cover, after the walk is ended; it goes on in its region; each told once', () => {
    const { ui, told } = withClock();
    ui._updateCover();
    expect(told).toEqual([]);
    ui._setGameUp(true); ui._updateCover();
    expect(told).toEqual(['walk stopped', 'still']);
    active = MAZE; ui._updateCover();
    expect(told).toHaveLength(2);
    active = SEEDLING; ui._updateCover(); ui._updateCover();
    expect(told).toEqual(['walk stopped', 'still', 'goes on']);
  });

  it('the next game under the cover is told too', () => {
    const { ui, told } = withClock();
    ui._setGameUp(true); ui._setGameUp(false); ui._setGameUp(true);
    expect(told.at(-1)).toBe('still');
  });

  /** The original's page behind the panel: `game.held` as `botHold` leaves it. */
  const original = ({ sound = 'running', capable = true } = {}) => {
    const ui = panel(), calls = [];
    const game = { botReset() { calls.push('reset'); game.held = false; }, ...(capable ? { botHold(v) { calls.push(`hold ${v}`); game.held = v === 'on'; return 'ok'; } } : {}) };
    const audio = { state: sound, suspend() { audio.state = 'suspended'; }, resume() { audio.state = 'running'; } };
    glue.stopBotWalks = () => { game.botReset(); return 1; };
    ui.transport = 'wasm';
    const queue = [], win = { _swfAudioCtx: audio, __swfBridge: { game, queueItems: (items) => queue.push(...items) } };
    const adapter = new WasmBridgeAdapter({ config: { teleport: null }, flashObjectId: 'game', stateManager: {}, dispatcher: {}, eventBus: {} });
    ui.adapter = Object.assign(adapter, { _getWin: () => win });
    const frame = () => { for (const i of queue.splice(0)) if (i.method === 'botHold') game.botHold(...i.args); };
    return { ui, game, calls, audio, frame };
  };

  it('the original: held after the walk\'s own release, silent; let go once, and back at once nothing is left to hold it', () => {
    const { ui, game, calls, audio, frame } = original();
    ui._setGameUp(true);
    expect([calls, game.held, audio.state]).toEqual([['reset', 'hold on'], true, 'suspended']);
    active = SEEDLING; ui._updateCover(); ui._updateCover(); frame(); frame();
    expect([calls.slice(2), game.held, audio.state]).toEqual([['hold off'], false, 'running']);
  });

  it('the original: a hold that is not ours is never let go; sound that was off stays off; a load under the cover is held anew', () => {
    const { ui, game, calls, audio } = original({ sound: 'suspended' });
    active = SEEDLING; ui._setGameUp(true);
    game.held = true; // the playback's own, for an arrival
    ui._updateCover();
    expect([calls, game.held]).toEqual([[], true]);
    active = null; ui._updateCover();
    ui._setGameUp(false); game.held = false; // the level set comes in: it ends a hold
    calls.length = 0;
    ui._setGameUp(true);
    expect(calls).toEqual(['reset', 'hold on']);
    active = SEEDLING; ui._updateCover();
    expect(audio.state).toBe('suspended');
  });

  it('the original refuses the hold: nothing is ours, so nothing is let go', () => {
    const { ui, game, calls } = original();
    game.botHold = (v) => { calls.push(`hold ${v}`); return 'error: no world'; };
    ui._setGameUp(true);
    active = SEEDLING; ui._updateCover();
    expect(calls).toEqual(['reset', 'hold on']);
  });

  it('an original build without the hold, and a page that is gone: covered as before, and no throw', () => {
    const { ui, calls } = original({ capable: false });
    ui._setGameUp(true);
    ui.adapter = null;
    active = SEEDLING; ui._updateCover();
    expect([calls, ui._covered]).toEqual([['reset'], false]);
  });

  it('Ruffle: suspended under the cover and resumed after it; one the player paused stays paused', () => {
    const { ui } = withClock();
    ui.transport = 'flash';
    const player = { suspended: false, suspend() { player.suspended = true; }, resume() { player.suspended = false; } };
    ui.game.ruffle = () => player;
    ui._setGameUp(true);
    expect(player.suspended).toBe(true);
    active = SEEDLING; ui._updateCover();
    expect(player.suspended).toBe(false);
    player.suspended = true;
    active = null; ui._updateCover(); active = SEEDLING; ui._updateCover();
    expect(player.suspended).toBe(true);
  });

  it('a game that has the player, a pinned one and one in a world without regions of games are told nothing', () => {
    active = SEEDLING;
    const { ui, told } = withClock();
    ui._setGameUp(true);
    warehouse = null; active = null; ui._updateCover();
    expect(told).toEqual([]);
  });
});

describe('what it blocks', () => {
  it('the teleports and Resume, with the cover\'s sentence; in Loop mode the queue\'s reason stays', async () => {
    const ui = panel();
    ui._setGameUp(true);
    ui.asked.length = 0;
    ui._manualTeleport(); ui._teleportToRegion('R'); ui._teleportToLocation('L');
    expect([ui.asked, ui.log]).toEqual([[], Array(3).fill(`teleport: ${SENTENCE}`)]);
    expect([ui.buttons[0].disabled, ui.line.style.display, ui.line.textContent]).toEqual([true, '', SENTENCE]);
    expect((await ui.resumeCheckpoint(1)).reason).toBe(SENTENCE);
    loop = true;
    ui._showTeleportOff();
    expect(ui.line.textContent).toBe(ONLY_BY_THE_QUEUE);
    [loop, active] = [false, SEEDLING];
    ui._updateCover();
    expect([ui.buttons[0].disabled, ui.line.style.display, ui._refuseTeleport()]).toEqual([false, 'none', false]);
  });

  it('the focus: refused under the cover, and given when it goes', () => {
    const ui = panel();
    ui._setGameUp(true);
    ui.focusGame('a region was loaded');
    expect(ui._lastFocus).toMatchObject({ focused: false, why: SENTENCE });
    active = SEEDLING;
    ui._updateCover();
    expect(ui._lastFocus).toMatchObject({ reason: 'a region was loaded', attempt: 0 });
    expect(ui._lastFocus.why).not.toBe(SENTENCE);
    clearTimeout(ui._focusTimer);
  });

  it('a focus still being tried when the cover comes: stopped, and given when it goes', () => {
    const ui = panel();
    active = SEEDLING;
    ui._setGameUp(true);
    ui.focusGame('the panel was shown');
    expect(ui._focusTimer).toBeTruthy();
    active = null;
    ui._updateCover();
    expect([ui._focusTimer, ui._lastFocus.why]).toEqual([null, SENTENCE]);
    active = SEEDLING;
    ui._updateCover();
    expect(ui._lastFocus).toMatchObject({ reason: 'the panel was shown', attempt: 0 });
    clearTimeout(ui._focusTimer);
  });

  it('a game that goes takes the asked-for focus with it, also with the focus on the cover', () => {
    const ui = panel();
    ui.game.focus();
    ui._setGameUp(true);
    ui.focusGame('a region was loaded');
    const focusGame = vi.spyOn(ui, 'focusGame');
    ui._setGameUp(false);
    expect([focusGame.mock.calls, ui._focusTimer ?? null]).toEqual([[], null]);
  });
});
