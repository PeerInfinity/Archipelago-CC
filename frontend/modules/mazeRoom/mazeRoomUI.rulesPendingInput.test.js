/**
 * sdc-maze-cover-input: while this slot's rules are pending, the covered Maze Room takes NO game input.
 *
 * sdc-waiting-screen-3 covered the canvas (visibility) but left the root focusable, so keys still walked the hidden
 * maze and its pickups were held as game checks. Now every path that moves the player or picks something up reads
 * the LIVE flag (`getSlotRulesPending()`) and does nothing while it is set, and `_executeQueueAction` refuses as the
 * backstop. At SET, whatever was already moving the player stops. At CLEAR nothing resumes; the next input works.
 *
 * Paths (mazeRoomUI.js): keys (`_handleKeydown`), the item-action buttons (`_pressEntry`), the saved-path Replay
 * (`_replayBestPath` → the replay driver), Explore (`_onExploreButtonClick`), the panel's own Playback bar (Step / Play /
 * Instant → `_visualizerWalk`; found in the live run's screenshot), the Playback Bot's controller (walkTo /
 * play / step / instant / replayActions), loops (`_onLoopsSubstrateActionBegan`). Reset Player is a DOM button
 * (not built under node); its guard is the same one-line `_inputBlockedByRulesPending` read.
 *
 * Mutants run (each red, file restored and `cmp`-checked after): 25/25 — every entry guard, the shared
 * `_visualizerWalk` guard and each of its six call sites (bar + controller), the backstop, the preventDefault, the
 * deferred walkFailed, the clear, and each halt-at-SET branch. List: the slice's evidence dir, `mutants.txt`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const bus = vi.hoisted(() => {
  const handlers = new Map();
  const published = [];
  return {
    handlers,
    published,
    subscribe(ev, fn) {
      if (!handlers.has(ev)) handlers.set(ev, new Set());
      handlers.get(ev).add(fn);
      return () => handlers.get(ev)?.delete(fn);
    },
    unsubscribe(ev, fn) { handlers.get(ev)?.delete(fn); },
    publish(ev, data) {
      published.push({ ev, data });
      for (const fn of [...(handlers.get(ev) ?? [])]) fn(data);
    },
  };
});
vi.mock('../../app/core/eventBus.js', () => ({ default: bus, eventBus: bus }));
// The panel's Playback bar: capture the actions it is handed (the real one builds DOM).
const barOptions = vi.hoisted(() => []);
vi.mock('../shared/playbackControlBar.js', () => ({
  PlaybackControlBar: class {
    constructor(opts) { barOptions.push(opts); }
    setRunning() {}
    setStatus() {}
    getElement() { return null; }
  },
}));

const { MazeRoomUI, RULES_PENDING_REFUSAL } = await import('./mazeRoomUI.js');
import { _testOnly_resetModuleState } from './index.js';
import discoveryStateSingleton from '../discovery/singleton.js';
import { setSlotRulesPending, RULES_PENDING_EVENTS } from '../commonUI/rulesPendingNotice.js';
import { moveEntry } from './mazeKeys.js';
import { createWorld } from './mazeRoomEngine.js';
import { saveQueue, _testOnly_clearAll as resetSavedQueues } from '../loops/savedQueueStore.js';
import { hashRulesData, clearRulesHashCache } from '../shared/rulesHash.js';
import { PLAYBACK_WALK_FAILED_EVENT } from '../procgenCore/playbackEvents.js';

const PENDING = { game: 'Maze Room WorldGen', kind: 'overlay' };
const [SHOW_EVENT, CLEAR_EVENT] = RULES_PENDING_EVENTS;
const ITEM_AT = { x: 2, y: 0 };
const LOCATION = 'Corridor Chest';

let dispatched;
const busPublished = bus.published;

beforeEach(() => {
  _testOnly_resetModuleState();
  discoveryStateSingleton.discoveredRegions.clear();
  discoveryStateSingleton.discoveredLocations.clear();
  discoveryStateSingleton.discoveredExits.clear();
  discoveryStateSingleton.eventBus = { publish: () => {} };
  dispatched = [];
  bus.handlers.clear();
  bus.published.length = 0;
  MazeRoomUI.setModuleApis({
    dispatcher: { publish: (topic, payload) => dispatched.push({ topic, payload }) },
    eventBus: { publish: () => {}, subscribe: () => {}, unsubscribe: () => {} },
  });
});

afterEach(() => {
  setSlotRulesPending(null);
  vi.restoreAllMocks();
});

/** A 5x1 floor corridor with a location item at (2,0), the player at (0,0), in playback mode (inventory known). */
function corridorPanel() {
  const panel = new MazeRoomUI(null, {});
  panel.world = {
    width: 5, height: 1, tiles: new Int8Array(5), entrance: { x: 0, y: 0 },
    exits: new Map(), obstacles: new Map(),
    items: new Map([[`${ITEM_AT.x},${ITEM_AT.y}`, 'sword']]),
    itemLocationNames: new Map([[`${ITEM_AT.x},${ITEM_AT.y}`, LOCATION]]),
  };
  panel.currentRegionId = 'Corridor';
  panel.state = { player_pos: { x: 0, y: 0 }, turn: 0, inventory: new Set() };
  panel.externalInventory = new Set();
  panel.render = () => {};
  return panel;
}

const key = (panel, k) => {
  const e = { key: k, preventDefault: vi.fn() };
  panel._handleKeydown(e);
  return e;
};
const checks = () => dispatched.filter((d) => d.topic === 'system:locationCheck' || d.topic === 'user:locationCheck');
const pend = () => { setSlotRulesPending(PENDING); bus.publish(SHOW_EVENT, PENDING); };
const clear = () => { setSlotRulesPending(null); bus.publish(CLEAR_EVENT, {}); };

describe('Maze Room: no game input while this slot\'s rules are pending', () => {
  it('control: with nothing pending, two arrows walk onto the chest and check it', () => {
    const panel = corridorPanel();
    key(panel, 'ArrowRight');
    key(panel, 'ArrowRight');
    expect(panel.state.player_pos).toEqual(ITEM_AT);
    expect(checks().map((c) => c.payload.locationName)).toEqual([LOCATION]);
  });

  it('keys: no move, no pickup, nothing queued; the game key is swallowed and the refusal is shown', () => {
    const panel = corridorPanel();
    pend();
    const e1 = key(panel, 'ArrowRight');
    key(panel, 'ArrowRight');
    key(panel, 'Backspace');
    expect(panel.state.player_pos).toEqual({ x: 0, y: 0 });
    expect(panel._mazeQueue.length).toBe(0);
    expect(checks()).toEqual([]);
    expect(e1.preventDefault).toHaveBeenCalled();
    expect(panel._queueRefusal).toBe(RULES_PENDING_REFUSAL);
    expect(panel.message).toBe(RULES_PENDING_REFUSAL);
    // A key the maze does not map is left to the page.
    expect(key(panel, 'q').preventDefault).not.toHaveBeenCalled();
  });

  it('after the clear the keys work at once (no reload), and the refusal text is gone', () => {
    const panel = corridorPanel();
    pend();
    key(panel, 'ArrowRight');
    clear();
    expect(panel._queueRefusal).toBe(null);
    expect(panel.message).toBe('');
    key(panel, 'ArrowRight');
    key(panel, 'ArrowRight');
    expect(panel.state.player_pos).toEqual(ITEM_AT);
    expect(checks().map((c) => c.payload.locationName)).toEqual([LOCATION]);
  });

  it('a panel mounted while pending (a re-mount) is blocked too; the clear unblocks it', () => {
    pend();
    const panel = corridorPanel();
    key(panel, 'ArrowRight');
    key(panel, 'ArrowRight');
    expect(panel.state.player_pos).toEqual({ x: 0, y: 0 });
    expect(checks()).toEqual([]);
    clear();
    key(panel, 'ArrowRight');
    expect(panel.state.player_pos).toEqual({ x: 1, y: 0 });
  });

  it('the item-action buttons (`_pressEntry`): nothing runs', () => {
    const panel = corridorPanel();
    pend();
    panel._pressEntry(moveEntry('E'));
    panel._pressEntry(moveEntry('E'));
    expect(panel.state.player_pos).toEqual({ x: 0, y: 0 });
    expect(panel._mazeQueue.length).toBe(0);
    expect(checks()).toEqual([]);
  });

  it('the backstop: an entry already queued does not run (refused by name)', () => {
    const panel = corridorPanel();
    panel._mazeQueue.add(moveEntry('E'));
    pend();
    expect(panel._executeQueueAction(moveEntry('E'))).toBe(RULES_PENDING_REFUSAL);
    expect(panel.state.player_pos).toEqual({ x: 0, y: 0 });
  });

  it('a replay driver running at SET stops; its ticks never step the player', () => {
    vi.useFakeTimers();
    try {
      const panel = corridorPanel();
      for (let i = 0; i < 2; i++) panel._mazeQueue.add(moveEntry('E'));
      panel._startReplayDriver();
      expect(panel._replayDriver).not.toBe(null);
      pend();
      expect(panel._replayDriver).toBe(null);
      vi.advanceTimersByTime(5000);
      expect(panel.state.player_pos).toEqual({ x: 0, y: 0 });
      expect(checks()).toEqual([]);
      expect(panel._queueRefusal).toBe(RULES_PENDING_REFUSAL);
      clear();
      vi.advanceTimersByTime(5000);
      expect(panel.state.player_pos).toEqual({ x: 0, y: 0 }); // nothing resumes
    } finally {
      vi.useRealTimers();
    }
  });

  it('Replay (a saved path) does nothing while pending, and starts after the clear', () => {
    resetSavedQueues();
    clearRulesHashCache();
    const rulesData = { regions: { 1: ['Corridor'] } };
    saveQueue(hashRulesData(rulesData), {
      regionName: 'Corridor', substrate: 'maze', arrivalExitId: 'entrance', departureExitId: 'e',
      actions: [moveEntry('E'), moveEntry('E')],
      manaAtEntry: 100, manaAtExit: 98, manaMin: 98, locationsChecked: [], itemsPickedUp: [], recordedAt: 5000,
    });
    const panel = corridorPanel();
    panel._cachedRulesData = rulesData;
    panel.arrivedFromExitId = null;
    pend();
    panel._replayBestPath('5000');
    expect(panel._replayDriver ?? null).toBe(null);
    expect(panel._mazeQueue.length).toBe(0);
    expect(panel._queueRefusal).toBe(RULES_PENDING_REFUSAL);
    clear();
    panel._replayBestPath('5000');
    expect(panel._replayDriver).not.toBe(null);
    panel._stopReplay();
  });

  it('Explore does nothing while pending (no explore chain starts)', () => {
    const panel = corridorPanel();
    const chain = vi.spyOn(panel, '_chainDirectExplore').mockImplementation(() => {});
    pend();
    panel._onExploreButtonClick();
    expect(chain).not.toHaveBeenCalled();
    expect(panel._directExploreActive).toBeFalsy();
    clear();
    panel._onExploreButtonClick();
    expect(chain).toHaveBeenCalledTimes(1);
  });

  it('Backspace does not edit the queue while pending (the key handler itself refuses)', () => {
    const panel = corridorPanel();
    panel._mazeQueue.add(moveEntry('E')); // pending, not run
    pend();
    key(panel, 'Backspace');
    expect(panel._mazeQueue.length).toBe(1);
    clear();
    key(panel, 'Backspace');
    expect(panel._mazeQueue.length).toBe(0);
  });

  it('a direct Explore in progress at SET ends, and the visualizer clock stops', () => {
    const panel = corridorPanel();
    panel._directExploreActive = true;
    let running = true;
    panel._visualizer.isRunning = () => running;
    panel._visualizer.stop = vi.fn(() => { running = false; });
    pend();
    expect(panel._directExploreActive).toBe(false);
    expect(panel._visualizer.stop).toHaveBeenCalledTimes(1);
  });

  it('Playback Bot controller: play / step / instant do nothing; replayActions is "not started"', () => {
    const panel = corridorPanel();
    const v = panel._visualizer;
    v.play = vi.fn(); v.step = vi.fn(); v.instant = vi.fn();
    const c = panel.getPlaybackController();
    pend();
    c.play(5); c.step(); c.instant();
    expect(v.play).not.toHaveBeenCalled();
    expect(v.step).not.toHaveBeenCalled();
    expect(v.instant).not.toHaveBeenCalled();
    expect(c.replayActions([moveEntry('E'), moveEntry('E')], { onComplete: vi.fn() })).toBe(false);
    expect(panel._mazeQueue.length).toBe(0);
    expect(panel.state.player_pos).toEqual({ x: 0, y: 0 });
    clear();
    c.step();
    expect(v.step).toHaveBeenCalledTimes(1);
  });

  it("the panel's own Playback bar (Step / Play / Instant) does not walk while pending; it does after the clear", () => {
    const panel = corridorPanel();
    const v = panel._visualizer;
    v.play = vi.fn(); v.step = vi.fn(); v.instant = vi.fn();
    try { panel._renderPlaybackBar(); } catch { /* the wrapper needs a DOM; the bar (and its actions) exists already */ }
    const { actions } = barOptions.at(-1);
    pend();
    actions.play(2); actions.step(); actions.instant();
    expect(v.play).not.toHaveBeenCalled();
    expect(v.step).not.toHaveBeenCalled();
    expect(v.instant).not.toHaveBeenCalled();
    expect(panel._queueRefusal).toBe(RULES_PENDING_REFUSAL);
    clear();
    actions.step();
    expect(v.step).toHaveBeenCalledTimes(1);
  });

  it('Playback Bot walkTo: no walk; the bot is told by name through playback:walkFailed (not `false`)', async () => {
    const panel = corridorPanel();
    const walk = vi.spyOn(panel._visualizer, 'walkToTile');
    pend();
    const out = panel.getPlaybackController().walkTo({ kind: 'tile', region: 'Corridor', x: 2, y: 0 });
    expect(out).toBe(true);
    expect(walk).not.toHaveBeenCalled();
    expect(busPublished.filter((p) => p.ev === PLAYBACK_WALK_FAILED_EVENT)).toEqual([]); // after the call returns
    await Promise.resolve();
    const failed = busPublished.filter((p) => p.ev === PLAYBACK_WALK_FAILED_EVENT);
    expect(failed).toHaveLength(1);
    expect(failed[0].data).toMatchObject({ substrate: 'maze', reason: RULES_PENDING_REFUSAL, target: { x: 2, y: 0 } });
  });

  it('a Playback Bot walk in flight at SET is reported failed by name, once', () => {
    const panel = corridorPanel();
    panel._botWalkTarget = { kind: 'tile', x: 2, y: 0 };
    pend();
    panel._applyRulesPending();
    const failed = busPublished.filter((p) => p.ev === PLAYBACK_WALK_FAILED_EVENT);
    expect(failed).toHaveLength(1);
    expect(failed[0].data.reason).toBe(RULES_PENDING_REFUSAL);
    expect(panel._botWalkTarget).toBe(null);
  });

  it('loops: a new substrate action answers completed:false with no walk (the loop queue stops at it)', () => {
    const panel = corridorPanel();
    const walk = vi.spyOn(panel._visualizer, 'walkToTile');
    pend();
    panel._onLoopsSubstrateActionBegan({
      action: { type: 'locationCheck', sourceRegion: 'Corridor', locationName: LOCATION },
    });
    expect(walk).not.toHaveBeenCalled();
    expect(panel._loopsDrivenAction ?? null).toBe(null);
    const done = busPublished.filter((p) => p.ev === 'loops:substrateActionCompleted');
    expect(done.map((p) => p.data)).toEqual([{ completed: false }]);
  });

  it('loops: a walk in flight at SET answers completed:false once and drops its pending entries', () => {
    const panel = corridorPanel();
    panel._loopsDrivenAction = { type: 'locationCheck', sourceRegion: 'Corridor', locationName: LOCATION };
    panel._mazeQueue.add(moveEntry('E'));
    panel._mazeQueue.add(moveEntry('E'));
    pend();
    panel._applyRulesPending();
    expect(panel._loopsDrivenAction).toBe(null);
    expect(panel._mazeQueue.length - panel._mazeQueue.cursor).toBe(0);
    const done = busPublished.filter((p) => p.ev === 'loops:substrateActionCompleted');
    expect(done.map((p) => p.data)).toEqual([{ completed: false }]);
  });

  it('control: with nothing pending, the loops action walks', () => {
    const panel = corridorPanel();
    const walk = vi.spyOn(panel._visualizer, 'walkToTile').mockImplementation(() => {});
    panel._onLoopsSubstrateActionBegan({
      action: { type: 'locationCheck', sourceRegion: 'Corridor', locationName: LOCATION },
    });
    expect(walk).toHaveBeenCalledTimes(1);
  });
});

describe('a walk that waits for Archipelago (its goal cannot be reached yet) when the rules go pending', () => {
  /** A 5x3 room walled down its middle: the exit (4,0) is out of reach, and a check has no answer yet, so a walk to it waits. */
  function waitingPanel() {
    const panel = new MazeRoomUI(null, {});
    panel.render = () => {};
    const world = createWorld(5, 3, { entrance: { x: 0, y: 0 }, exits: [{ exit_id: 'E', x: 4, y: 0, side: 'E', exitName: 'out', targetRegion: 'B' }] });
    for (const y of [0, 1, 2]) world.tiles[y * 5 + 2] = 1;
    panel.applyLoadedRegion({ region_id: 'Corridor', world, arrivedFrom: null });
    panel._visualizer._openChecks.add('a check with no answer yet');
    return panel;
  }
  const told = (ev) => busPublished.filter((p) => p.ev === ev).map((p) => p.data);

  // ⚖ the maintainer 2026-12-22 d485cf79 ("Yes, say it there too"): before, a waiting walk ended and the bot was told nothing.
  it('the bot\'s: it is told once, by name', () => {
    const panel = waitingPanel();
    const target = { kind: 'exit', name: 'out' };
    panel.getPlaybackController().walkTo(target);
    expect(panel._visualizer.isWaiting()).toBe(true);
    pend();
    panel._applyRulesPending();
    expect([panel._visualizer.isWaiting(), told(PLAYBACK_WALK_FAILED_EVENT)]).toEqual([false, [{ substrate: 'maze', target, reason: RULES_PENDING_REFUSAL }]]);
  });

  it.each([['a move', { type: 'regionMove', destinationRegion: 'B' }], ['an Explore with nothing left to see', null]])('the Loops queue\'s, %s: one answer', (_n, move) => {
    const panel = waitingPanel();
    if (move) panel._onLoopsSubstrateActionBegan({ action: { sourceRegion: 'Corridor', ...move } });
    else {
      panel._loopsDrivenAction = { type: 'customAction', actionName: 'explore', sourceRegion: 'Corridor' };
      vi.spyOn(panel, '_resolveExploreTarget').mockReturnValue({ alreadyComplete: true });
      panel._chainExploreOrComplete();
    }
    expect(panel._visualizer.isWaiting()).toBe(true);
    pend();
    panel._applyRulesPending();
    expect([panel._visualizer.isWaiting(), panel._loopsDrivenAction, told('loops:substrateActionCompleted')]).toEqual([false, null, [{ completed: false }]]);
  });
});
