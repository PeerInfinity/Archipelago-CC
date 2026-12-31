/**
 * A substrate that refuses with a reason (⚖ the maintainer 2026-12-21): the walk of a Bot block (`completed: false` with
 * `reason`) and the replay of a recording (`onRefused`). The queue stops by name; without a reason all is as it was.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_LEVELS } from './levelBlocks.js';
import { installRafShim, makeWired, uninstallRafShim } from './testHarness.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';

beforeAll(installRafShim);
afterAll(uninstallRafShim);

const MOVE = { type: 'regionMove', sourceRegion: 'A', destinationRegion: 'B', exitUsed: 'to B', pathIndex: 0 };
let loops, bus, replay;
const names = () => bus.events.map((e) => e.name);
const of = (name) => bus.events.filter((e) => e.name === name).map((e) => e.data);

beforeEach(() => {
  substrateRegistry.clear();
  centralRegistry.publicFunctions.clear();
  ({ loopState: loops, bus } = makeWired({ startRegion: 'A' }));
  replay = vi.fn(() => false);
  substrateRegistry.register({ id: 'game', label: 'Game', panelComponentType: 'p', loadRegionEvent: 'x:load', getPlaybackController: () => ({ replayActions: replay }) });
  centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', () => ({ substrate: 'game' }));
  loops.currentAction = { ...MOVE };
  loops.isProcessing = true;
});
afterEach(() => { loops.stopTimeDrain(); vi.restoreAllMocks(); });

describe('a Bot block\'s walk', () => {
  const answer = (data) => { loops._beginDelegatedAction(); bus.events.length = 0; loops._handleSubstrateActionCompleted(data); };

  it.each([[{ completed: false }], [{ completed: false, reason: '' }], [{ completed: false, retry: false }]])('%j, no reason: the queue stops as it always did, and only the Loops panel is told', (data) => {
    answer(data);
    expect([loops.isProcessing, loops.isPaused, loops.lastActionRefusal]).toEqual([false, false, null]);
    expect(names()).toEqual(['loopState:processingStopped', 'loopState:pauseStateChanged', 'loops:botStopped']);
    expect(of('loops:botStopped')).toEqual([{ region: 'A', label: 'Move to B' }]);
  });

  it('no reason, but no way: the same line, and then the block said to have failed, so that the Bot can put the exit aside', () => {
    answer({ completed: false, noWay: 'none' });
    expect(names()).toEqual(['loopState:processingStopped', 'loopState:pauseStateChanged', 'loops:botStopped', 'loopState:botWalkFailed']);
    expect(of('loops:botStopped')).toEqual([{ region: 'A', label: 'Move to B' }]);
    expect(of('loopState:botWalkFailed')).toEqual([{ region: 'A', action: MOVE, noWay: 'none' }]);
    expect(loops.lastActionRefusal).toBe(null);
  });

  it('no reason, and the player is in another room: whoever left it ended the walk, so nothing is said', () => {
    loops.gameState.getState().setCurrentRegion('B');
    answer({ completed: false });
    expect([loops.isProcessing, of('loops:botStopped')]).toEqual([false, []]);
  });

  it('no reason, and the player is in another part of the same level: the walk came no further, so the line is told', () => {
    loops._levels = { ...NO_LEVELS, groups: new Map([['L', ['A', 'A2']]]), keyOf: (r) => (r === 'A' || r === 'A2' ? 'L' : r), partsOf: (k) => (k === 'L' ? ['A', 'A2'] : [k]) };
    loops.gameState.getState().setCurrentRegion('A2');
    answer({ completed: false });
    expect(of('loops:botStopped').map((d) => d.region)).toEqual(['A']);
  });

  it.each([[{}, {}], [{ retry: true }, {}], [{ retry: false }, { retry: false }]])('a reason, with %j: one banner, and the block said to have failed', (more, told) => {
    answer({ completed: false, reason: 'no legs', ...more });
    expect(of('loops:actionRefused').map((d) => [d.label, d.region, d.reason, d.substrate])).toEqual([['Move to B', 'A', 'no legs', 'game']]);
    expect(of('loops:botStopped')).toEqual([]);
    expect(of('loopState:botWalkFailed')).toEqual([{ region: 'A', action: MOVE, reason: 'no legs', ...told }]);
    expect([loops.isProcessing, loops.isPaused, loops._delegatedAction]).toEqual([false, false, null]);
  });

  it('in Step mode both land paused', () => {
    for (const reason of [undefined, 'no legs']) {
      loops.isPaused = false;
      loops.isProcessing = true;
      loops._stepMode = true;
      answer({ completed: false, reason });
      expect([loops.isPaused, loops._stepMode]).toEqual([true, false]);
    }
  });

  it('a reason while nothing waits for an answer: nothing happens', () => {
    bus.events.length = 0;
    loops._handleSubstrateActionCompleted({ completed: false, reason: 'no legs', retry: false });
    expect([names(), loops.isProcessing, loops.lastActionRefusal]).toEqual([[], true, null]);
  });
});

describe('a replay', () => {
  const SAVED = { actions: [{}] };
  const enter = {
    'a Playback block': () => loops._handlePlaybackReplayEntry('A', SAVED),
  };
  const parked = () => [loops._manualActionEntered, loops.lastActionRefusal?.reason ?? null, names().filter((n) => n === 'loopState:manualEntered').length, of('loops:actionRefused').length];

  for (const [what, go] of Object.entries(enter)) {
    it(`${what} that is only not started: parked for the player, as it always was`, () => {
      go();
      expect(parked()).toEqual([true, null, 1, 0]);
    });

    it(`${what} refused at once: not parked, the reason once, and no Bot block said to have failed`, () => {
      loops._boundReplayCheckedIndex = 0;
      loops._recordingBlock = { region: 'A', instance: 1 };
      replay.mockImplementation((_a, { onRefused }) => { onRefused('no legs'); onRefused('no legs'); return false; });
      go();
      expect(parked()).toEqual([false, 'no legs', 0, 1]);
      expect([loops._manualRegionName, loops._boundReplayCheckedIndex, loops._recordingBlock, of('loopState:botWalkFailed')]).toEqual([null, -1, null, []]);
    });

    it(`${what} refused later: the park is given up then; after the park nothing happens`, () => {
      go();
      const { onRefused } = replay.mock.calls[0][1];
      onRefused('no legs');
      expect(parked()).toEqual([false, 'no legs', 1, 1]);
      loops.lastActionRefusal = null;
      loops._manualActionEntered = true;
      loops.currentAction = { ...MOVE, pathIndex: 1 };
      onRefused('no legs');
      expect(parked()).toEqual([true, null, 1, 1]);
    });
  }
});
