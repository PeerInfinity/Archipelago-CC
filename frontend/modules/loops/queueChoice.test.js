/**
 * Which saved queue a block plays (⚖ the maintainer 2026-12-25, 619abbdd), and what a recording left by an exit the plan
 * did not expect does (80940270): a real GameState, LoopState and store, over a room whose recorder holds what a test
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
  ({ loopState: ls, gs, bus } = makeWired({ staticData: { regions: new Map([exits('A', 'b', 'c', 'c2'), exits('B', 'a')]) } }));
  ls._cachedRulesData = RULES;
  [stash, why] = [null, null];
  substrateRegistry.clear();
  substrateRegistry.register({ id: 'game', label: 'Game', panelComponentType: 'p', loadRegionEvent: 'x:load',
    loopSupport: { queueActions: ['regionMove', 'locationCheck'], manual: true, record: true, playback: true, customQueues: false },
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

describe('without a pick', () => {
  it('the newest that leaves by the planned exit, under either of its names; a newer one by another exit is not played', () => {
    save(1, 'b');
    save(2, 'A__b');
    save(3, 'c');
    expect([plays(), ls.hasBoundRecording('A', 1)]).toEqual([2, true]);
    save(1, 'b'); // the same again: the newest now
    expect([plays(), steps()]).toEqual([1, [2, 3, 1]]);
    expect(ls.savedQueuesOf('A', 1).queues.map((q) => q.actions[0].loops)).toEqual([1, 3, 2]); // the list has them all
  });

  it('the exit\'s name in the move that left goes before the substrate\'s own id', () => {
    save(1, 'EAST', { leftBy: 'b' });
    save(2, 'b', { leftBy: 'c' });
    expect(plays()).toBe(1);
  });

  it('none leaves by it: nothing is played, unless one ends in the room', () => {
    save(1, 'c');
    expect([plays(), ls.hasBoundRecording('A', 1)]).toEqual([null, false]);
    save(2, null);
    expect(plays()).toBe(2);
    save(3, 'b');
    save(4, null);
    expect(plays()).toBe(3);
  });

  it('a plan that does not leave: the newest of all; a queued move without an exit name: the newest that leaves', () => {
    save(1, 'c');
    save(2, null);
    gs.removeMoveAt(1);
    expect(plays()).toBe(2);
    gs.updatePath('B', null, 'A');
    expect(plays()).toBe(1);
  });

  it('another entrance is another list', () => {
    save(1, 'b', { arrivalExitId: 'side' });
    expect(ls.savedQueuesOf('A', 1)).toEqual({ queues: [], played: null });
  });

  it('what the badges read is what plays', () => {
    save(1, 'b', { annotations: { items: {}, xp: { net: 1 } } });
    save(2, 'c', { annotations: { items: {}, xp: { net: 2 } } });
    expect(ls.getBlockAnnotations('A', 1).xp.net).toBe(1);
    ls.setBlockExit('A', 1, 'c');
    expect(ls.getBlockAnnotations('A', 1).xp.net).toBe(2);
    ls.setBlockExit('A', 1, 'c2');
    expect(ls.getBlockAnnotations('A', 1)).toBeNull();
  });
});

describe('the pick', () => {
  it('is played while it leaves by the planned exit; with another exit the automatic choice, and it comes back with the old one', () => {
    const old = save(1, 'b');
    save(2, 'b');
    save(3, 'c');
    ls.setBlockPick('A', 1, old);
    expect(plays()).toBe(1);
    ls.setBlockExit('A', 1, 'c');
    expect(plays()).toBe(3);
    ls.setBlockExit('A', 1, 'b');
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

describe('a recording ends', () => {
  it('by the planned exit: saved beside the others and picked, and the block plays it', () => {
    ls.setBlockPick('A', 1, save(1, 'b'));
    visit(5, 'b', 'B');
    expect([steps(), plays(), ls.getBlockMode('A', 1)]).toEqual([[1, 5], 5, 'playback']);
    save(6, 'b'); // of another visit
    expect(plays()).toBe(5);
  });

  it('by another exit: saved, and nothing else changes; the plan that leaves so plays it', () => {
    gs.addLocationCheck('spot', 'A');
    const picked = save(1, 'b');
    ls.setBlockPick('A', 1, picked);
    const queue = JSON.stringify(gs.getPath());
    visit(5, 'c', 'C');
    expect([steps(), plays(), ls.getBlockMode('A', 1), JSON.stringify(gs.getPath()), ls.blockPicks.get('A#1')]).toEqual([[1, 5], 1, 'record', queue, picked]);
    expect(names('loopState:blockModeChanged')).toEqual([]);
    expect(ls._offQueue).toMatchObject({ region: 'C' });
    expect([ls._recordingBlock, ls._annotationTracker]).toEqual([null, null]);
    ls.setBlockExit('A', 1, 'c');
    expect(plays()).toBe(5);
  });

  it('the exit is kept under one spelling, whichever the move had', () => {
    visit(5, 'A__b', 'B');
    visit(6, 'b', 'B');
    expect(getSavedQueues(hash, 'A', 'game').map((q) => q.leftBy)).toEqual(['b', 'b']);
  });

  it('by another exit, without an action: nothing is saved, and the one result of its tag stays', () => {
    saveQueue(hash, { regionName: 'A', substrate: 'game', arrivalExitId: 'go', actions: [], annotations: { xp: { net: 9 } } });
    visit(0, 'c', 'C');
    expect(getSavedQueues(hash, 'A', 'game')).toMatchObject([{ annotations: { xp: { net: 9 } } }]);
  });

  it('cut, by another exit: the line that it is not saved, before the line that the queue left the plan', () => {
    why = 'it was reset';
    visit(null, 'c', 'C');
    expect([steps(), names('loop')]).toEqual([[], ['loops:recordingNotSaved', 'loopState:queueLeftPlan']]);
    expect(bus.events.find((e) => e.name === 'loops:recordingNotSaved').data).toEqual({ region: 'A', instance: 1, why });
  });
});
