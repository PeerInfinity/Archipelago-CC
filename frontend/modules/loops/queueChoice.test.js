/**
 * Which saved queue a block plays (⚖ the maintainer 2026-12-25, 619abbdd, 7c85eb2d), and what the end of a recording does,
 * by whichever exit (26868368): a real GameState, LoopState and store, over a room whose recorder holds what a test
 * puts there.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { hashRulesData } from '../shared/rulesHash.js';
import { _testOnly_clearAll, deleteSavedQueue, getSavedQueues, saveQueue } from './savedQueueStore.js';
import { installRafShim, makeTicker, makeWired, uninstallRafShim } from './testHarness.js';

const RULES = { seed: 'queue-choice', regions: { 1: {} } };
const hash = hashRulesData(RULES);
let ls, gs, bus, stash, why;

beforeEach(() => {
  installRafShim();
  _testOnly_clearAll();
  const exits = (region, ...names) => [region, { exits: names.map((n) => ({ name: `${region}__${n}`, connected_region: n[0].toUpperCase() })) }];
  ({ loopState: ls, gs, bus } = makeWired({ staticData: { regions: new Map([exits('A', 'b', 'b2', 'c', 'c2'), exits('B', 'a')]) } }));
  ls._cachedRulesData = RULES;
  gs.setQueueStartRule({ start: () => 'Menu', levels: () => ls.levels() });
  gs.setLoopModeActive(true);
  [stash, why] = [null, null];
  substrateRegistry.clear();
  substrateRegistry.register({ id: 'game', label: 'Game', panelComponentType: 'p', loadRegionEvent: 'x:load',
    loopSupport: { queueActions: ['regionMove', 'locationCheck'], manual: true, record: true, playback: true },
    takeLastRecording: () => { const s = stash; stash = null; return s; },
    getPlaybackController: () => ({ replayActions: () => true, notSavedWhy: () => why }) });
  centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getRegionInfo');
  centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getWarehouse');
  centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', (r) => (r === 'A' ? { substrate: 'game', manaEnabled: true } : null));
  gs.updatePath('A', 'go', 'Menu');
  gs.updatePath('B', 'A__b', 'A'); // the plan's names are the long ones, the room reports the short ones
});
afterEach(() => { substrateRegistry.clear(); uninstallRafShim(); });

const script = (n) => [{ actionType: 'move', actionId: 'E', loops: n }];
/** A queue of `n` steps saved in A, by the exit `leftBy`; its id. */
const save = (n, leftBy, more = {}) => saveQueue(hash, { regionName: 'A', substrate: 'game', arrivalExitId: 'go', departureExitId: leftBy, actions: script(n), ...more }).entry.recordedAt;
const plays = (instance = 1) => ls._lookupBoundRecording('A', instance)?.actions[0].loops ?? null;
const steps = () => getSavedQueues(hash, 'A', 'game').map((q) => q.actions[0]?.loops ?? 0);
const names = (event) => bus.events.map((e) => e.name).filter((n) => n.startsWith(event));

/** The queue parks in A on Record; the player leaves with `n` steps recorded. */
function visit(n, exitName, targetRegion) {
  ls.setBlockMode('A', 1, 'record');
  ls._offQueue = null;
  ls._manualActionEntered = false;
  ls.currentActionIndex = 1;
  ls.currentAction = ls.getActionQueue()[1];
  ls.isProcessing = true;
  makeTicker()(ls);
  expect(ls._recordingBlock).toEqual({ region: 'A', instance: 1 });
  if (n !== null) stash = { regionName: 'A', substrate: 'game', departureExitId: exitName, actions: n ? script(n) : [] };
  bus.events.length = 0;
  ls._handleManualWake_regionMove({ sourceRegion: 'A', targetRegion, exitName });
}

/** What stands in the queue, each entry that is passed over with its mark. */
const marks = () => { const unfit = ls.unfitEntries(); return ls.getActionQueue().map((e, i) => `${e.destinationRegion}${unfit.has(i) ? ` ${unfit.get(i)}` : ''}`); };

describe('without a pick', () => {
  it('the newest, by whichever exit it leaves, or by none', () => {
    save(1, 'b');
    save(2, 'A__b');
    expect([plays(), ls.hasBoundRecording('A', 1)]).toEqual([2, true]);
    save(3, 'c');
    expect([plays(), ls.savedQueuesOf('A', 1).played.exit]).toEqual([3, { sourceRegion: 'A', name: 'A__c', to: 'C' }]);
    save(1, 'b'); // the same again: the newest now
    expect([plays(), steps()]).toEqual([1, [2, 3, 1]]);
    save(4, null);
    expect([plays(), ls.savedQueuesOf('A', 1).played.exit]).toEqual([4, null]);
    expect(ls.savedQueuesOf('A', 1).queues.map((q) => q.actions[0].loops)).toEqual([4, 1, 3, 2]);
  });

  it('the exit\'s name in the move that left goes before the substrate\'s own id', () => {
    save(2, 'b', { leftBy: 'c' });
    expect(ls.savedQueuesOf('A', 1).played.exit.to).toBe('C');
  });

  it('the entries behind a block that leads elsewhere are marked, up to one that fits there; what is added goes by the plan', () => {
    gs.updatePath('A', 'B__a', 'B');
    gs.updatePath('C', 'A__c', 'A');
    gs.updatePath('D', 'C__d', 'C');
    save(1, 'c');
    expect(marks()).toEqual(['A', 'B', 'A', 'C', 'D']); // on Record nothing is known yet
    ls.setBlockMode('A', 1, 'playback');
    expect(marks()).toEqual(['A', 'B', "A doesn't fit", "C doesn't fit", 'D']);
    save(2, 'b');
    expect(marks()).toEqual(['A', 'B', 'A', 'C', 'D']);
  });

  it('another entrance is another list', () => {
    save(1, 'b', { arrivalExitId: 'side' });
    expect(ls.savedQueuesOf('A', 1)).toMatchObject({ queues: [], played: null });
  });

  it('what the badges read is what plays', () => {
    save(1, 'b', { annotations: { items: {}, xp: { net: 1 } } });
    save(2, 'c', { annotations: { items: {}, xp: { net: 2 } } });
    expect(ls.getBlockAnnotations('A', 1).xp.net).toBe(2);
    deleteSavedQueue(hash, 'A', 'game', ls.savedQueuesOf('A', 1).played.recordedAt);
    expect(ls.getBlockAnnotations('A', 1).xp.net).toBe(1);
    deleteSavedQueue(hash, 'A', 'game', ls.savedQueuesOf('A', 1).played.recordedAt);
    expect(ls.getBlockAnnotations('A', 1)).toBeNull();
  });
});

describe('the pick', () => {
  it('goes before the newest, also when the plan leaves by another exit', () => {
    const old = save(1, 'b');
    save(2, 'b');
    ls.setBlockPick('A', 1, old);
    expect(plays()).toBe(1);
    ls.setBlockExit('A', 1, 'c');
    expect(plays()).toBe(1);
    ls.setBlockPick('A', 1, null);
    expect(plays()).toBe(2);
  });

  it('is of one visit', () => {
    gs.updatePath('A', 'go', 'B');
    const old = save(1, 'b');
    save(2, 'b');
    ls.setBlockPick('A', 2, old);
    gs.updatePath('B', 'A__b', 'A');
    expect([plays(1), plays(2)]).toEqual([2, 1]);
  });

  it('stays in a new loop and in a saved game, goes with the world', () => {
    const old = save(1, 'b');
    save(2, 'b');
    ls.setBlockPick('A', 1, old);
    ls._resetLoop();
    expect(plays()).toBe(1);
    const saved = JSON.parse(JSON.stringify(ls.getSerializableState()));
    ls.setBlockPick('A', 1, null);
    ls.loadFromSerializedState(saved);
    expect(plays()).toBe(1);
    ls.resetForNewRules();
    expect(ls.blockPicks.size).toBe(0);
  });

  it('deleted: the automatic choice; none left: nothing is played', () => {
    const old = save(1, 'b');
    const other = save(2, 'b');
    ls.setBlockPick('A', 1, old);
    deleteSavedQueue(hash, 'A', 'game', old);
    expect(plays()).toBe(2);
    deleteSavedQueue(hash, 'A', 'game', other);
    expect(plays()).toBe(null);
  });
});

describe('deleted from a Playback block', () => {
  const replays = [];
  let given = null; // what the last of them was told
  /** The queue comes to A on Playback. */
  const reach = () => {
    replays.length = 0;
    substrateRegistry.get('game').getPlaybackController = () => ({ replayActions: (actions, opts) => { replays.push(actions[0].loops); given = opts; return true; } });
    ls.setBlockMode('A', 1, 'playback');
    ls._manualActionEntered = false;
    ls.currentActionIndex = 1;
    ls.currentAction = ls.getActionQueue()[1];
    ls.isProcessing = true;
    makeTicker()(ls);
  };

  it('the one that is being replayed: the replay goes on to its end; the next loop plays the next one', () => {
    save(1, 'b');
    const playing = save(2, 'b');
    reach();
    ls.deleteSavedQueue('A', playing);
    expect([replays, ls._manualRegionName, plays()]).toEqual([[2], 'A', 1]);
    ls._handleManualWake_regionMove({ sourceRegion: 'A', targetRegion: 'B', exitName: 'b' });
    expect([ls.getActionQueue()[1].completed, ls._offQueue]).toEqual([true, null]);
    reach();
    expect(replays).toEqual([1]);
  });

  it('a replay that leaves by another exit: the block is done; nothing fits, so the room is the player\'s, also with Auto-restart', () => {
    ls.setAutoRestartQueue(true);
    save(1, 'c');
    reach();
    bus.events.length = 0;
    ls._handleManualWake_regionMove({ sourceRegion: 'A', targetRegion: 'C', exitName: 'c', fromLoop: true });
    for (let i = 0; i < 5; i++) makeTicker()(ls);
    expect([replays, ls._offQueue?.region, ls.isProcessing, ls._manualRegionName, ls.getActionQueue()[1].completed]).toEqual([[1], 'C', false, 'C', true]);
    expect(names('loopState:loopReset')).toEqual([]);
    expect(bus.events.filter((e) => e.name === 'loopState:queueLeftPlan').map((e) => e.data.reason)).toEqual(['recordingLeft']);
  });

  it('a replay that stopped before the exit is over: it is the player who leaves by another one', () => {
    save(1, 'b');
    reach();
    given.onStopped();
    bus.events.length = 0;
    ls._handleManualWake_regionMove({ sourceRegion: 'A', targetRegion: 'C', exitName: 'c' });
    expect([bus.events.filter((e) => e.name === 'loopState:queueLeftPlan').map((e) => e.data.reason), ls.getActionQueue()[1].completed ?? false]).toEqual([['manualWrongRegion'], false]);
  });

  it('a replay as the last thing the queue can do: the next room is the player\'s, nothing replays there', () => {
    gs.updatePath('C', 'B__c', 'B');
    gs.updatePath('D', 'C__d', 'C');
    gs.removeMoveAt(ls.getActionQueue()[2].pathIndex); // nothing leads to C any more
    save(1, 'b');
    reach();
    ls._handleManualWake_regionMove({ sourceRegion: 'A', targetRegion: 'B', exitName: 'b', fromLoop: true });
    expect([ls._offQueue?.region, ls._playingRegion()]).toEqual(['B', null]);
  });

  it('... and a later entry that fits there: the queue goes on at it', () => {
    gs.updatePath('C', 'A__c', 'A');
    gs.updatePath('D', 'C__d', 'C');
    save(1, 'c');
    reach();
    ls._handleManualWake_regionMove({ sourceRegion: 'A', targetRegion: 'C', exitName: 'c', fromLoop: true });
    expect([ls._offQueue, ls.getActionQueue()[ls.currentActionIndex].destinationRegion]).toEqual([null, 'D']);
  });

  it('the last one: the block stays on Playback as "not recorded", and the queue leaves the room to the player', () => {
    ls.deleteSavedQueue('A', save(2, 'b'));
    reach();
    expect([ls.hasBoundRecording('A', 1), ls.getBlockMode('A', 1), replays, ls.livePlayRegion()]).toEqual([false, 'playback', [], 'A']);
  });
});

describe('"Use"', () => {
  it('picks, sets Playback, and the plan leaves as the queue does; its entries are what the queue does', () => {
    gs.insertLocationCheckAt('old spot', 'A', 1);
    const other = save(1, 'c');
    save(2, 'b');
    ls.useSavedQueue('A', 1, other);
    const move = ls.savedQueuesOf('A', 1).planned.pathEntry;
    expect([plays(), ls.getBlockMode('A', 1), move.destinationRegion]).toEqual([1, 'playback', 'C']);
    expect(gs.getPath().some((e) => e.locationName === 'old spot')).toBe(false);
    expect(names('loopState:queueUpdated').length).toBeGreaterThan(0);
  });

  it('of one that ends in the room leaves the way out as it is; of one that is gone does nothing', () => {
    const here = save(1, null);
    save(2, 'b');
    ls.useSavedQueue('A', 1, here);
    expect([plays(), ls.savedQueuesOf('A', 1).planned.pathEntry.destinationRegion]).toEqual([1, 'B']);
    ls.deleteSavedQueue('A', here);
    ls.setBlockMode('A', 1, 'record');
    ls.useSavedQueue('A', 1, here);
    expect([plays(), ls.getBlockMode('A', 1)]).toEqual([2, 'record']);
  });

  it('while the room is played: the cursor stays on the move that leaves it', () => {
    gs.insertLocationCheckAt('old spot', 'A', 1);
    const other = save(1, 'c');
    ls.currentActionIndex = 1;
    ls.currentAction = ls.getActionQueue()[1];
    ls.useSavedQueue('A', 1, other);
    expect(ls.getActionQueue()[ls.currentActionIndex]).toMatchObject({ type: 'regionMove', destinationRegion: 'C' });
  });
});

describe('a recording ends', () => {
  it('the browser refuses to store it: told so', () => {
    const refuse = { getItem: () => null, removeItem() {}, setItem() { throw new Error('full'); } };
    const had = globalThis.localStorage;
    globalThis.localStorage = refuse;
    try {
      visit(5, 'b', 'B');
      expect(bus.events.find((e) => e.name === 'loops:recordingNotStored').data).toEqual({ region: 'A', instance: 1 });
      expect(plays()).toBe(5);
    } finally { globalThis.localStorage = had; }
  });

  it('by the planned exit: saved beside the others and picked, and the block plays it', () => {
    ls.setBlockPick('A', 1, save(1, 'b'));
    visit(5, 'b', 'B');
    expect([steps(), plays(), ls.getBlockMode('A', 1)]).toEqual([[1, 5], 5, 'playback']);
    save(6, 'b'); // of another visit
    expect(plays()).toBe(5);
  });

  it.each([['another exit', 'c', 'C', { region: 'C' }], ['another door into the planned room', 'b2', 'B', null]])('by %s: the same; the plan leaves as before, and the queue goes by the skip rule', (_what, exit, to, off) => {
    gs.insertLocationCheckAt('spot', 'A', 1);
    ls.setBlockPick('A', 1, save(1, 'b'));
    visit(5, exit, to);
    expect([steps(), plays(), ls.getBlockMode('A', 1)]).toEqual([[1, 5], 5, 'playback']);
    expect(gs.getPath().map((e) => e.destinationRegion ?? e.locationName)).toEqual(['A', 'B']);
    expect([ls.savedQueuesOf('A', 1).planned.pathEntry.exitUsed, ls.getActionQueue()[1].completed]).toEqual(['A__b', true]);
    expect([ls._offQueue, ls._recordingBlock, ls._annotationTracker, names('loops:recordingNotStored')]).toMatchObject([off, null, null, []]);
  });

  it('the exit is kept under one spelling, whichever the move had', () => {
    visit(5, 'A__b', 'B');
    visit(6, 'b', 'B');
    expect(getSavedQueues(hash, 'A', 'game').map((q) => q.leftBy)).toEqual(['b', 'b']);
  });

  it('without an action, by another exit: the one result of its tag', () => {
    saveQueue(hash, { regionName: 'A', substrate: 'game', arrivalExitId: 'go', departureExitId: 'b', actions: [] });
    visit(0, 'c', 'C');
    expect(getSavedQueues(hash, 'A', 'game')).toMatchObject([{ actions: [], leftBy: 'c' }]);
  });

  it('cut, by another exit: the line that it is not saved, before the line that the queue left the plan', () => {
    why = 'it was reset';
    visit(null, 'c', 'C');
    expect([steps(), names('loop')]).toEqual([[], ['loops:recordingNotSaved', 'loopState:queueLeftPlan']]);
    expect(bus.events.find((e) => e.name === 'loops:recordingNotSaved').data).toEqual({ region: 'A', instance: 1, why });
  });
});
