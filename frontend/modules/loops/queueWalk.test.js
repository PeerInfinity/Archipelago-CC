/**
 * An entry of the queue fits when the player is in its room, whichever way they came in; only a recording needs its entrance
 * (⚖ the maintainer 2026-12-28). The walk itself, on plain lists; then what asks it, over a real GameState and LoopState.
 * Playing by it: `queueSkip.test.js`.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GameState } from '../gameState/state.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { beginsIn, resolveQueueBlocks } from './blockIdentity.js';
import { LoopState } from './loopState.js';
import { _testOnly_clearAll as clearSavedQueues, getSavedQueues, saveQueue } from './savedQueueStore.js';
import { installRafShim, uninstallRafShim, makeStubStateManager } from './testHarness.js';

/** 'A>B:2' = a move by the door `>B:2`, `/3` its number; 'A.x' = the check x in A, of visit 1 or `/n`. */
const entry = (text) => {
  const [what, n] = text.split('/');
  const instanceNumber = Number(n ?? 1);
  if (what.includes('.')) return { type: 'locationCheck', sourceRegion: what.split('.')[0], locationName: what.split('.')[1], instanceNumber };
  const [from, door] = what.split('>');
  return { type: 'regionMove', sourceRegion: from, destinationRegion: door.split(':')[0], exitUsed: `>${door}`, instanceNumber };
};
/** Each entry as `block`, one that does not fit in brackets. */
const walk = (list, start = 'Menu') => {
  const { indexToBlock, fitting } = resolveQueueBlocks(list.split(' ').map(entry), null, start);
  return [...indexToBlock].map(([i, { key }]) => (fitting.has(i) ? key : `(${key})`)).join(' ');
};

describe('the walk through the queue', () => {
  it.each([
    ['one way, no detour', 'Menu>A A.x A>B B.y', 'Menu#1 A#1 A#1 B#1'],
    ['a move put in between two checks of a room: what stands behind it does not fit', 'Menu>A A.x A>D A.y A>B', 'Menu#1 A#1 A#1 (A#1) (A#1)'],
    ['... and with the way back it does, as a visit of its own', 'Menu>A A.x A>D D>A:2/2 A.y A>B', 'Menu#1 A#1 A#1 D#1 A#2 A#2'],
    ['the room is reached by another door than before', 'Menu>A A>D D>B:2/2 B.y B>C', 'Menu#1 A#1 D#1 B#2 B#2'],
    ['a move in the middle is gone: only what needed it', 'Menu>A A>B B.x C>B/2 B.y/2 B>D', 'Menu#1 A#1 B#1 (C#1) B#1 B#1'],
    ['an entry that does not fit does not change the place', 'Menu>A C>D D.x A.x', 'Menu#1 (C#1) (D#1) A#1'],
    ['the start and the first return to it are two visits', 'Menu>A A>Menu/2 Menu.x Menu>C', 'Menu#1 A#1 Menu#2 Menu#2'],
    ['... whatever number the move carries', 'Menu>A A>Menu Menu>C', 'Menu#1 A#1 Menu#2'],
    ['a queue may begin in another room than the start', 'A.x A>B', 'A#1 A#1'],
  ])('%s', (_what, list, blocks) => { expect(walk(list)).toBe(blocks); });

  it('a start that is not said is an error', () => {
    expect(() => resolveQueueBlocks([], null)).toThrow(/start room/);
  });
});

const HASH = 'h';
let gs, ls, told, ways;

function wire(captureShape) {
  installRafShim();
  clearSavedQueues();
  [told, ways] = [[], 0];
  const subs = new Map();
  const bus = {
    subscribe: (n, f) => { subs.set(n, [...(subs.get(n) ?? []), f]); return () => {}; },
    publish: (n, d) => { told.push(n); if (n === 'loopState:wayDrawnChanged') ways += 1; for (const f of subs.get(n) ?? []) f(d); },
  };
  gs = new GameState(bus);
  ls = new LoopState();
  const dispatcher = { publish: (n, d) => { if (n === 'user:regionMove') gs.setCurrentRegion(d.targetRegion, d); }, publishToNextModule: () => {} };
  const api = { getState: () => gs };
  for (const f of ['getPath', 'getCurrentRegion', 'getCurrentMana', 'getMaxMana', 'refillMana', 'clearPath', 'removePathEntry', 'changeMoveAt', 'insertMoveAt', 'setWayOut']) api[f] = (...a) => gs[f](...a);
  ls.setDependencies({ eventBus: bus, stateManager: makeStubStateManager(), dispatcher, gameState: api });
  ls.costDataManager = { isLoaded: () => true, getRegionCost: () => 1, getLocationCost: () => 1, getRegionXpEffect: () => null, getRegionXpGainScale: () => 1 };
  ls._resolveLoopStartRegion = () => 'Menu';
  ls._rulesHash = () => HASH;
  substrateRegistry.clear();
  substrateRegistry.register({ id: 'game', label: 'Game', panelComponentType: 'p', loadRegionEvent: 'x:load', captureShape, ...(captureShape === 'fine' ? { takeLastRecording: () => null } : {}),
    loopSupport: { queueActions: ['regionMove', 'locationCheck'], manual: true, record: true, playback: true } });
  centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getRegionInfo');
  centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', (r) => (r === 'Menu' ? null : { substrate: 'game', manaEnabled: true }));
  gs.setQueueStartRule({ start: () => 'Menu', end: () => ls.queueRouteEnd(), drawn: () => ls.drawnWay() });
  gs.setStartRegions(['Menu']);
  gs.setCurrentRegion('Menu');
  gs.setLoopModeActive(true);
  gs.maxMana = gs.currentMana = 1e6;
  ls.defaultBlockMode = 'manual';
}
afterEach(() => { ls?.stopProcessing(); substrateRegistry.clear(); clearSavedQueues(); uninstallRafShim(); });

const queue = (...doors) => { for (const d of doors) gs.updatePath(d.split(':')[0], `>${d}`, gs.getLastRegionInPath()); };
const play = () => { let clock = 1000; for (let i = 0; i < 400 && ls.isProcessing; i += 1) { clock += 100; ls._processFrame(clock); } };
const go = (door) => { gs.setCurrentRegion(door.split(':')[0], { exitName: `>${door}` }); play(); };
const start = () => { ls.startProcessing(); play(); };
const drawn = () => gs.getDrawnPath().path.map((e) => e.sourceRegion + e.exitUsed).join(' ');

describe('what the maps draw', () => {
  beforeEach(() => wire('coarse'));

  it('the moves that fit; once the queue runs, those that were made and those that still fit', () => {
    queue('A', 'B', 'C', 'D');
    expect(drawn()).toBe('Menu>A A>B B>C C>D');
    start();
    go('C:2'); // A's exit and B's are skipped
    expect(drawn()).toBe('Menu>A C>D');
    expect([...gs.getDrawnPath().regionCounts]).toEqual([['A', 1], ['D', 1]]);
  });

  it('it is told when it changes without an edit, and only then', () => {
    queue('A', 'B', 'C');
    start();
    const before = ways;
    ls.eventBus.publish('loopState:queueUpdated', {});
    expect(ways).toBe(before);
    go('X');
    expect([drawn(), ways]).toEqual(['Menu>A', before + 1]);
    go('A');
    expect([drawn(), ways]).toEqual(['Menu>A A>B B>C', before + 2]);
  });

  it('outside Loop mode the path as it is', () => {
    queue('A', 'B');
    gs.removeMoveAt(0);
    gs.setLoopModeActive(false);
    expect(gs.getDrawnPath().path).toEqual(gs.getPath());
  });
});

it('the path numbers a return to the start as its block does, so "Trim Path" there cuts behind that return and not the whole queue', () => {
  wire('coarse');
  queue('A', 'Menu', 'B', 'Menu', 'C');
  expect(ls.queueBlocks().visits.map((v) => v.key)).toEqual(['Menu#1', 'A#1', 'Menu#2', 'B#1', 'Menu#3', 'C#1']);
  expect(gs.getPath().map((e) => e.instanceNumber)).toEqual([1, 2, 1, 3, 1]);
  gs.trimPath('Menu', 2);
  expect(gs.getPath()).toHaveLength(2);
  queue('B', 'Menu');
  expect(ls.queueBlocks().visits.at(-1).key).toBe('Menu#3');
  gs.trimPath('Menu', 1);
  expect(gs.getPath()).toEqual([]);
});

describe('the number of a visit of the loop start', () => {
  const keys = () => ls.queueBlocks().visits.map((v) => v.key);
  const numbers = () => gs.getPath().map((e) => e.instanceNumber);
  /** The menu is skipped: a loop starts in A, and a queue may begin in either. */
  const skipped = () => {
    wire('coarse');
    ls._resolveLoopStartRegion = () => 'A';
    gs.setQueueStartRule({ start: () => 'A', end: () => ls.queueRouteEnd(), drawn: () => ls.drawnWay(), levels: () => ls.levels() });
  };
  const from = (first, ...doors) => { gs.updatePath(doors[0], `>${doors[0]}`, first); queue(...doors.slice(1)); };

  it('a queue that begins in a skipped menu comes to the start for the first time', () => {
    skipped();
    from('Menu', 'A', 'B', 'A', 'B');
    expect(numbers()).toEqual([1, 1, 2, 2]);
    expect(keys()).toEqual(['Menu#1', 'A#1', 'B#1', 'A#2', 'B#2']);
    gs.replacePath([['Menu', 'A'], ['A', 'B'], ['B', 'A']].map(([sourceRegion, targetRegion]) => ({ sourceRegion, targetRegion, exitName: `>${targetRegion}` })));
    expect(numbers()).toEqual([1, 1, 2]);
  });

  it('... and back to the skipped menu for the second time', () => {
    skipped();
    from('Menu', 'A', 'Menu', 'A');
    expect(numbers()).toEqual([1, 2, 2]);
    expect(keys()).toEqual(['Menu#1', 'A#1', 'Menu#2', 'A#2']);
  });

  it('one that begins in the start itself comes back to it as the second visit', () => {
    skipped();
    from('A', 'B', 'A', 'B');
    expect(numbers()).toEqual([1, 2, 2]);
    expect(keys()).toEqual(['A#1', 'B#1', 'A#2', 'B#2']);
  });

  it('the first way in is taken out: the queue begins at the start, and a return is a visit of its own', () => {
    skipped();
    from('Menu', 'A', 'B');
    gs.removeMoveAt(0);
    expect(beginsIn(gs.getPath()[0], 'A')).toBe('A');
    queue('A', 'C');
    expect(keys()).toEqual(['A#1', 'B#1', 'A#2', 'C#1']);
    expect(ls.unfitEntries().size).toBe(0);
  });

  it('... also where that way led elsewhere: what stood behind it waits, and a return to the start is the second visit', () => {
    skipped();
    from('Menu', 'B', 'C');
    gs.removeMoveAt(0); // the walk begins in A now
    gs.insertMoveAt(0, { sourceRegion: 'A', sourceInstance: 1 }, { destinationRegion: 'B', exitUsed: '>B', into: 1 });
    queue('A', 'D');
    expect(numbers()).toEqual([1, 1, 2, 1]);
    expect(keys()).toEqual(['A#1', 'B#1', 'C#1', 'A#2', 'D#1']);
  });

  it('a queue that is loaded: with its numbers as they are, without them counted alike', () => {
    for (const list of ['Menu>A A>B B>A/2', 'A>B B>A/2 A>B/2']) {
      const entries = list.split(' ').map(entry);
      for (const loaded of [entries, entries.map(({ instanceNumber: _, ...e }) => e)]) {
        skipped();
        gs.setPath(loaded);
        gs.updatePath('C', '>C', gs.getLastRegionInPath());
        gs.updatePath('A', '>A', 'C');
        expect(gs.getPath().at(-1).instanceNumber, list).toBe(3);
        expect(keys().at(-1), list).toBe('A#3');
      }
    }
  });

  it('whatever is queued and edited: no name for two stays, and an unedited queue is numbered as its blocks are', () => {
    let seed = 7;
    const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    const ROOMS = ['Menu', 'A', 'B', 'C'];
    const other = (room) => ROOMS.filter((r) => r !== room)[rnd(3)];
    let edited = 0;
    for (let run = 0; run < 300; run += 1) {
      skipped();
      if (run % 2) { ls._resolveLoopStartRegion = () => 'Menu'; gs.setQueueStartRule({ ...gs.queueStartRule, start: () => 'Menu' }); }
      let clean = true;
      const first = run % 2 ? 'Menu' : ['Menu', 'A'][rnd(2)];
      gs.updatePath(other(first), '>x', first);
      for (let step = 0; step < 14; step += 1) {
        const path = gs.getPath(), at = rnd(Math.max(path.length, 1)), kind = rnd(clean && run % 3 === 0 ? 2 : 6);
        const end = gs.getLastRegionInPath();
        if (kind === 0) gs.addLocationCheck(`c${step}`, end);
        else if (kind === 1) { const to = other(end); gs.updatePath(to, `>${to}`, end); }
        else {
          clean = false;
          edited += 1;
          if (kind === 2) gs.removeMoveAt(at);
          else if (kind === 3) gs.changeMoveAt(at, { destinationRegion: other(path[at]?.sourceRegion), exitUsed: '>y' });
          else if (kind === 4 && path[at]) gs.insertMoveAt(at, { sourceRegion: path[at].sourceRegion, sourceInstance: 1 }, { destinationRegion: other(path[at].sourceRegion), exitUsed: '>z' });
          else ls.setBlockExit(...((v) => [v?.name, v?.instance])(ls.queueBlocks().visits[at]), '>x');
        }
        const blocks = ls.queueBlocks(), queued = gs.getPath(), stays = [];
        let left = true;
        for (const i of blocks.fitting) {
          if (left) stays.push(blocks.indexToBlock.get(i).key);
          left = queued[i].type === 'regionMove';
        }
        expect(new Set(stays).size, `run ${run}: ${stays}`).toBe(stays.length);
        if (stays.length) expect(stays[0].split('#')[0], `run ${run}`).toBe(beginsIn(queued[0], ls._resolveLoopStartRegion()));
        if (!clean) continue;
        const led = queued.filter((e) => e.type === 'regionMove').map((e) => `${e.destinationRegion}#${e.instanceNumber}`);
        expect(blocks.visits.slice(1).map((v) => v.key), `run ${run}`).toEqual(led);
      }
    }
    expect(edited).toBeGreaterThan(500);
  });
});

it('a recording made behind a detour rewrites what the queue does in that visit, and nothing of the one before', () => {
  wire('fine');
  queue('A');
  for (const name of ['one', 'two']) gs.addLocationCheck(name, 'A');
  queue('B');
  gs.insertMoveAt(2, { sourceRegion: 'A', sourceInstance: 1 }, { destinationRegion: 'D', exitUsed: '>D' });
  gs.insertMoveAt(3, { sourceRegion: 'D', sourceInstance: 1 }, { destinationRegion: 'A', exitUsed: '>A:2' });
  const blocks = () => ls.queueBlocks().visits.map((v) => `${v.key} ${v.actions.map(({ pathEntry: e }) => e.locationName ?? e.exitUsed).join(' ')}`.trim());
  expect(blocks()).toEqual(['Menu#1 >A', 'A#1 one >D', 'D#1 >A:2', 'A#2 two >B', 'B#1']);
  ls._applyCoarseReplacement('A', 2, { actions: [{ type: 'locationCheck', locationName: 'three' }, { type: 'locationCheck', locationName: 'four' }] });
  expect(blocks()).toEqual(['Menu#1 >A', 'A#1 one >D', 'D#1 >A:2', 'A#2 three four >B', 'B#1']);
  ls._applyCoarseReplacement('A', 1, { actions: [] });
  expect(blocks()).toEqual(['Menu#1 >A', 'A#1 >D', 'D#1 >A:2', 'A#2 three four >B', 'B#1']);
  expect(ls.unfitEntries().size).toBe(0);
});

describe('a recording needs its entrance', () => {
  const save = (arrivalExitId, id, step = 'E') => saveQueue(HASH, { regionName: 'B', substrate: 'game', actions: [{ actionType: 'move', actionId: step }],
    arrivalExitId, departureExitId: '>C', leftBy: '>C', recordedAt: id });
  beforeEach(() => { wire('fine'); queue('A', 'B', 'C'); });
  const played = () => ls.savedQueuesOf('B', 1).played?.recordedAt ?? null;

  it('planned by another door: the block says that the queue will wait; without any recording it says nothing', () => {
    ls.setBlockMode('B', 1, 'playback');
    expect(ls.noRecordingFromHere('B', 1)).toBe(false);
    save('>B:2', 5);
    expect([ls.noRecordingFromHere('B', 1), played()]).toEqual([true, null]);
    ls.setBlockMode('B', 1, 'manual');
    expect(ls.noRecordingFromHere('B', 1)).toBe(false);
    ls.setBlockMode('B', 1, 'playback');
    save('>B', 6);
    expect([ls.noRecordingFromHere('B', 1), played()]).toEqual([false, 6]);
  });

  it('at play the door counts that the player really came in by, until a new loop', () => {
    save('>B', 6);
    start();
    go('B:2');
    ls.setBlockMode('B', 1, 'playback');
    expect([ls.entryInPlay(), played(), ls.noRecordingFromHere('B', 1), ls._manualActionEntered]).toEqual(['B#1', null, true, true]);
    save('>B:2', 7);
    save('>B', 8, 'W');
    ls.setBlockPick('B', 1, 6); // the player's pick, from the planned door, not the newest from there
    expect(played()).toBe(7);
    ls._resetLoop();
    expect(played()).toBe(6);
  });
});

describe('a block whose game keeps one result', () => {
  beforeEach(() => { wire('summary'); queue('A', 'B', 'A', 'B', 'C'); });
  const result = (instance, seconds) => ls._saveQueue(HASH, instance, { regionName: 'B', substrate: 'game', actions: [], arrivalExitId: '>B',
    ordinal: ls._recordingTagForBlock('B', instance).ordinal, summary: { durationSeconds: seconds } });
  const plays = (instance) => ls._lookupBoundSummary('B', instance)?.summary.durationSeconds ?? null;
  const all = () => getSavedQueues(HASH, 'B', 'game').map((q) => q.summary.durationSeconds);

  it('keeps its own when a visit is put in before it, and a new one replaces that alone', () => {
    result(1, 10);
    result(2, 20);
    gs.changeMoveAt(0, { destinationRegion: 'B', exitUsed: '>B' }); // the loop goes to B first now
    ls.setBlockExit('B', 3, '>A');
    expect(ls.queueBlocks().visits.map((v) => v.key)).toContain('B#3');
    expect([plays(1), plays(2)]).toEqual([10, 20]);
    result(3, 30);
    expect([plays(1), plays(2), plays(3), all().sort()]).toEqual([10, 20, 30, [10, 20, 30]]);
    result(1, 11);
    expect([plays(1), plays(2), plays(3), all().sort()]).toEqual([11, 20, 30, [11, 20, 30]]);
  });

  it('without a memory of its own the order counts, then the newest from the entrance', () => {
    result(1, 10);
    ls.blockPicks.clear();
    expect([plays(1), plays(2)]).toEqual([10, 10]);
    result(2, 20);
    ls.blockPicks.clear();
    expect([plays(1), plays(2), all()]).toEqual([10, 20, [10, 20]]);
  });
});
