/**
 * The queue keeps entries that no longer fit and goes on at the next one that does (⚖ the maintainer 2026-12-25, 4773b4b5,
 * ae1ba0d8): a real GameState and LoopState over a bus that delivers. Rooms A–D are played by hand unless a test says
 * otherwise; `plain` ones have no game, so Loops' own timer runs them.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GameState } from '../gameState/state.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { analyzeFittingQueue } from '../loopStats/fittingAnalysis.js';
import { LoopState } from './loopState.js';
import { installRafShim, uninstallRafShim, makeStubStateManager } from './testHarness.js';

let gs, ls, told, plain, clock;

function wire() {
  installRafShim();
  told = [];
  plain = new Set(['Menu']);
  clock = 1000;
  const subs = new Map();
  const bus = {
    subscribe: (n, cb) => { subs.set(n, [...(subs.get(n) ?? []), cb]); return () => {}; },
    publish: (n, d) => {
      if (n === 'loopState:queueLeftPlan') told.push([d.actualRegion, d.expectedRegion, d.goesOnIn]);
      if (n === 'gameState:pathUpdated') d.path.forEach(Object.freeze); // as the region view does with what it is shown
      for (const cb of subs.get(n) ?? []) cb(d);
    },
  };
  gs = new GameState(bus);
  ls = new LoopState();
  const dispatcher = {
    publish: (n, d) => {
      if (n !== 'user:regionMove') return;
      gs.setCurrentRegion(d.targetRegion, { exitName: d.exitName, ...(d.fromLoop ? { fromLoop: true } : {}), ...(d.fromReset ? { fromReset: true } : {}) });
    },
    publishToNextModule: () => {},
  };
  const api = { getState: () => gs, getQueueEndRegion: () => gs.getLastRegionInPath() };
  for (const f of ['getPath', 'getCurrentRegion', 'getCurrentMana', 'getMaxMana', 'refillMana', 'clearPath', 'removePathEntry', 'removeMoveAt', 'addLocationCheck']) api[f] = (...a) => gs[f](...a);
  ls.setDependencies({ eventBus: bus, stateManager: makeStubStateManager(), dispatcher, gameState: api });
  ls.costDataManager = { isLoaded: () => true, getRegionCost: () => 1, getLocationCost: () => 1, getRegionXpEffect: () => null, getRegionXpGainScale: () => 1 };
  ls._resolveLoopStartRegion = () => 'Menu';
  substrateRegistry.clear();
  substrateRegistry.register({ id: 'game', label: 'Game', panelComponentType: 'p', loadRegionEvent: 'x:load', captureShape: 'coarse',
    loopSupport: { queueActions: ['regionMove', 'locationCheck'], manual: true, record: true, playback: true, customQueues: false } });
  centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getRegionInfo');
  centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', (r) => (plain.has(r) ? null : { substrate: 'game', manaEnabled: true }));
  gs.setQueueStartRule({ start: () => 'Menu', end: () => ls.queueRouteEnd() });
  gs.setStartRegions(['Menu']);
  gs.setCurrentRegion('Menu');
  gs.setLoopModeActive(true);
  gs.maxMana = gs.currentMana = 1e6;
  ls.defaultBlockMode = 'manual';
}
beforeEach(wire);
afterEach(() => { ls.stopProcessing(); substrateRegistry.clear(); uninstallRafShim(); });

/** 'A' = a move there from where the queue ends, by the door `>A`; 'B:2' by its second door; 'x!' = the check x. */
function queue(...steps) {
  for (const s of steps) {
    if (s.endsWith('!')) gs.addLocationCheck(s.slice(0, -1));
    else gs.updatePath(s.split(':')[0], `>${s}`, gs.getLastRegionInPath());
  }
}
/** Frames until the queue waits for the player or stops. */
function play(frames = 400) {
  for (let i = 0; i < frames && ls.isProcessing; i += 1) { clock += 100; ls._processFrame(clock); }
}
const start = () => { ls.startProcessing(); play(); };
const go = (s, extra = {}) => { gs.setCurrentRegion(s.split(':')[0], { exitName: `>${s}`, ...extra }); play(); };
const drop = (index) => gs.removeMoveAt(ls.getActionQueue()[index].pathIndex);
const at = () => [gs.getCurrentRegion(), ls.currentActionIndex, ls._offQueue !== null];
const ticked = () => ls.getActionQueue().map((a) => (a.completed ? 1 : 0)).join('');

describe('a room played by hand is left by another exit', () => {
  it('the queue goes on at the next entry that fits, and what lies between is not done', () => {
    queue('A', 'B', 'C', 'A', 'C', 'D'); // the second C is entered by the same door as from A
    start();
    expect(at()).toEqual(['A', 1, false]);
    go('C');
    expect([at(), told, ticked()]).toEqual([['C', 3, false], [['C', 'B', 'C']], '100000']);
    go('A');
    expect([at(), ticked()]).toEqual([['A', 4, false], '100100']);
  });

  it('forward only: a room the queue has passed is not gone back to', () => {
    queue('A', 'B', 'D');
    start();
    go('B');
    go('A');
    expect([at(), told]).toEqual([['A', 2, true], [['A', 'D', null]]]);
  });

  it('the way in counts: a later visit that starts at another door does not fit', () => {
    queue('A', 'B', 'C', 'D');
    start();
    go('C:2');
    expect([at(), told]).toEqual([['C', 1, true], [['C', 'B', null]]]);
  });

  it('nothing fits: manual, in every room entered, until one fits a later entry', () => {
    queue('A', 'B', 'C', 'D');
    start();
    go('X');
    expect([at(), ls.livePlayRegion(), ls.isOffQueue(), ls.handPlay(), ls.getProcessingState()]).toEqual([['X', 1, true], 'X', true, 'manual', 'idle']);
    go('Y');
    expect([at(), ls.livePlayRegion()]).toEqual([['Y', 1, true], 'Y']);
    ls.startProcessing(); // Start leaves the player alone
    expect(at()).toEqual(['Y', 1, true]);
    go('C');
    expect([at(), ls.livePlayRegion(), ls.isOffQueue(), ticked()]).toEqual([['C', 3, false], 'C', false, '1000']);
    go('D');
    expect([at(), ticked()]).toEqual([['D', 4, false], '1001']);
  });

  it('nothing fits in a room without a game: there is nothing to play by hand', () => {
    plain.add('X');
    queue('A', 'B');
    start();
    go('X');
    expect([at(), ls.livePlayRegion(), ls.handPlay()]).toEqual([['X', 1, true], null, null]);
  });

  it('a check made on manual ticks nothing off', () => {
    queue('A', 'spot!', 'B');
    start();
    go('X');
    ls.noteLocationChecked('spot'); // the check of the room that was left
    expect(ticked()).toBe('100');
  });

  it('the wanted room by another door: its entries do not fit, and the room left is done', () => {
    queue('A', 'B', 'C');
    start();
    go('B:2');
    expect([at(), ticked(), told]).toEqual([['B', 1, true], '110', [['B', 'B', null]]]);
  });

  it('the planned exit under the name its room reports: the queue goes on (exit ids that several regions have)', () => {
    for (const [to, exit, from] of [['A', 'go', 'Menu'], ['B', 'A__exit_1', 'A'], ['C', 'B__exit_1', 'B'], ['D', 'C__exit_1', 'C'], ['E', 'D__exit_1', 'D']]) gs.updatePath(to, exit, from);
    start();
    gs.setCurrentRegion('B', { exitName: 'exit_1' });
    play();
    expect([at(), told, ticked()]).toEqual([['B', 2, false], [], '11000']);
    gs.setCurrentRegion('D', { exitName: 'exit_1' }); // not planned from here, but the entry behind D's own entrance fits
    play();
    expect([at()[0], told]).toEqual(['D', [['D', 'C', 'D']]]);
  });

  it('... and another exit of the same room to the same place is still another one', () => {
    gs.updatePath('A', 'go', 'Menu');
    gs.updatePath('B', 'A__exit_1', 'A');
    gs.updatePath('C', 'B__exit_1', 'B');
    start();
    gs.setCurrentRegion('B', { exitName: 'exit_2' });
    play();
    expect([at(), told]).toEqual([['B', 1, true], [['B', 'B', null]]]);
  });

  it('a new loop begins at the first entry again', () => {
    queue('A', 'B', 'C');
    start();
    go('X');
    ls._resetLoop();
    ls.startProcessing();
    play();
    expect(at()).toEqual(['A', 1, false]);
  });
});

describe('a room without a game, run by the timer', () => {
  beforeEach(() => { plain = new Set(['Menu', 'A', 'B', 'C', 'D', 'X']); });
  const inA = () => { queue('A', 'spot!', 'B', 'C', 'D'); ls.startProcessing(); while (gs.getCurrentRegion() !== 'A') play(1); };

  it('left by another exit: the same rule', () => {
    inA();
    gs.setCurrentRegion('C', { exitName: '>C' });
    expect([at(), told]).toEqual([['C', 4, false], [['C', 'B', 'C']]]);
    play();
    expect(ls._queueCompleted).toBe(true);
  });

  it('left by the wanted exit: the queued move is done', () => {
    inA();
    gs.setCurrentRegion('B', { exitName: '>B' });
    expect([at(), told, ticked()]).toEqual([['B', 3, false], [], '11100']);
  });

  it('the queue\'s own moves, a planning click and a resync are no way out', () => {
    inA();
    gs.setCurrentRegion('X', { exitName: '>X', source: 'regionMap-path' });
    gs.setCurrentRegion('A', { exitName: '>A', resync: true });
    expect(told).toEqual([]);
    play();
    expect([told, ls._queueCompleted]).toEqual([[], true]);
  });
});

describe('the queue is changed', () => {
  it('✕ on a move takes out that move; what follows stays and does not fit', () => {
    queue('A', 'B', 'spot!', 'C');
    drop(1);
    expect(ls.getActionQueue().map((a) => a.destinationRegion ?? a.locationName)).toEqual(['A', 'spot', 'C']);
    expect(ls.queueRoute()).toEqual([0]);
  });

  it('in the middle, while a room before it plays: it counts when that room ends', () => {
    queue('A', 'B', 'C', 'D');
    start();
    drop(2); // B → C
    expect([at(), ls._manualActionEntered]).toEqual([['A', 1, false], true]);
    go('B');
    expect([at(), told]).toEqual([['B', 1, true], [['B', null, null]]]);
    go('C'); // by hand, through the door whose move was taken out
    expect(at()).toEqual(['C', 2, false]);
  });

  it('the move the room waits for is taken out: its door still leads to what follows it', () => {
    queue('A', 'B', 'C');
    start();
    drop(1);
    go('B');
    expect([at(), ticked()]).toEqual([['B', 1, false], '10']);
  });

  it('entries before the cursor taken out: cursor and marks stay with their entries', () => {
    queue('A', 'one!', 'B', 'C');
    start();
    go('B');
    expect([at(), ticked()]).toEqual([['B', 3, false], '1110']);
    gs.removePathEntry(1);
    expect([at(), ticked()]).toEqual([['B', 2, false], '110']);
    go('C');
    expect([at(), ticked()]).toEqual([['C', 3, false], '111']);
  });

  it('the entry behind a move that was taken out keeps its marks, though it is a new object', () => {
    queue('A', 'one!', 'B', 'C');
    start();
    go('B');
    drop(0);
    expect([at(), ticked()]).toEqual([['B', 2, false], '110']);
  });

  // The start's visit is the first of all and holds the first return to it: a way back that was taken out must not stand
  // for the move before it.
  it.each([
    ['the way back to the start', ['A', 'B', 'Menu', 'C'], [2], [0, 1], 'B'],
    ['the way back to the start from the first room', ['A', 'Menu', 'C'], [1], [0], 'A'],
    ['the way back to another earlier room', ['A', 'B', 'A', 'C'], [2], [0, 1], 'B'],
    ['two moves, the later one first', ['A', 'B', 'Menu', 'C', 'D'], [3, 2], [0, 1], 'B'],
    ['two moves, the earlier one first', ['A', 'B', 'Menu', 'C', 'D'], [1, 1], [0], 'A'],
  ])('%s taken out: what followed does not fit, and the player stays where the route ends', (_what, steps, taken, route, end) => {
    for (const standing of [false, true]) { // taken out before the start, and by a player who stands in the room
      wire();
      queue(...steps);
      const take = () => taken.forEach(drop);
      const walk = () => { start(); if (end === 'B') go('B'); };
      if (standing) { walk(); take(); if (ls.livePlayRegion() === null) play(); } else { take(); walk(); }
      const n = ls.getActionQueue().length;
      expect([ls.queueRoute(), [...ls.unfitEntries().keys()]]).toEqual([route, Array.from({ length: n }, (_, i) => i).slice(route.length)]);
      expect([gs.getCurrentRegion(), ls.livePlayRegion()]).toEqual([end, end]);
    }
  });

  // One block for several regions (`resolveLevelBlocks`). Coming back to a level begins another visit, so the first row was
  // right before `kept` too; the second needs it.
  it.each([
    ['the start is a level of two rooms', ['Menu', 'M2'], ['A', 'M2', 'C'], 'A'],
    ['the start is a room beside a level', ['A', 'A2'], ['A2', 'Menu', 'C'], 'A2'],
  ])('a world with levels, %s: the way back taken out', (_what, parts, steps, end) => {
    const keyOf = (r) => (parts.includes(r) ? 'L' : r);
    ls._setLevels({ groups: new Map([['L', parts]]), keyOf, poolKeyOf: keyOf, partsOf: (k) => (k === 'L' ? parts : [k]) });
    plain.add('M2');
    queue(...steps);
    expect(ls.queueRoute()).toEqual([0, 1, 2]);
    drop(1);
    expect([ls.queueRoute(), [...ls.unfitEntries().keys()]]).toEqual([[0], [1]]);
    start();
    expect([gs.getCurrentRegion(), ls.livePlayRegion()]).toEqual([end, end]);
  });

  it('a start room played by hand: after its way back was taken out, the player is not asked to play it from another room', () => {
    plain.clear();
    queue('A', 'Menu', 'C');
    drop(1);
    start();
    expect(ls.livePlayRegion()).toBe('Menu');
    go('A');
    expect([at(), ls.livePlayRegion()]).toEqual([['A', 0, true], 'A']);
    go('Menu'); // by the door the queue came back through
    expect([at(), ls.livePlayRegion()]).toEqual([['Menu', 1, false], 'Menu']);
  });

  it('an entry added after a move was taken out, and then the move into its room too: no loop begins with it', () => {
    plain.add('A').add('D');
    queue('A', 'B', 'C');
    drop(1);
    queue('D'); // from A, where the fitting part ends
    drop(0); // Menu > A
    drop(0); // B > C, which stood between them
    expect(ls.getActionQueue().map((e) => [e.sourceRegion, e.destinationRegion])).toEqual([['A', 'D']]);
    expect([ls.queueRoute(), [...ls.unfitEntries().keys()]]).toEqual([[], [0]]);
    start();
    expect(at()).toEqual(['Menu', 0, true]);
  });

  it('random edits: each entry on the route starts in the room the one before it leads to', () => {
    let seed = 1;
    const below = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    const rooms = ['Menu', 'A', 'B', 'C', 'D'];
    let [joined, unfit] = [0, 0];
    for (let round = 0; round < 300; round += 1) {
      wire();
      const done = [];
      for (let edit = 0; edit < 14; edit += 1) {
        const q = ls.getActionQueue();
        const moves = q.flatMap((e, i) => (e.type === 'regionMove' ? [i] : []));
        const what = edit < 5 ? below(4) : below(8);
        if (what === 0) queue(`c${round}-${edit}!`);
        else if (what < 4) { const to = rooms.filter((r) => r !== gs.getLastRegionInPath()); queue(to[below(to.length)]); }
        else if (moves.length > 0) drop(moves[below(moves.length)]);
        const now = ls.getActionQueue();
        done.push(now.map((e) => (e.type === 'regionMove' ? `${e.sourceRegion}>${e.destinationRegion}` : e.locationName)).join(' '));
        const route = ls.queueRoute();
        let room = 'Menu';
        for (const i of route) {
          expect([now[i].sourceRegion, i], done.join('\n')).toEqual([room, i]);
          if (now[i].type === 'regionMove') room = now[i].destinationRegion;
        }
        expect([...ls.unfitEntries().keys()], done.join('\n')).toEqual(now.map((_, i) => i).filter((i) => !route.includes(i)));
        joined += route.length;
        unfit += now.length - route.length;
      }
    }
    expect([joined > 5000, unfit > 5000], `${joined} on the route, ${unfit} off it`).toEqual([true, true]);
  });

  it('the first move taken out: manual from the start, picked up through its door', () => {
    queue('A', 'B');
    drop(0);
    start();
    expect(at()).toEqual(['Menu', 0, true]);
    go('A');
    expect(at()).toEqual(['A', 0, false]);
  });

  it('the first move taken out and another added: the loop begins with that one, though the queue came back to the start', () => {
    queue('A', 'Menu', 'B', 'C');
    drop(0);
    expect(ls.queueRoute()).toEqual([]);
    queue('D');
    expect(ls.queueRoute()).toEqual([3]);
    start();
    expect(at()[0]).toBe('D');
  });

  it('what is added goes on from where the fitting part ends', () => {
    queue('A', 'B', 'C');
    drop(1);
    expect(gs.getLastRegionInPath()).toBe('A');
    queue('spot!', 'D');
    expect(ls.queueRoute()).toEqual([0, 2, 3]);
    start();
    go('D');
    expect([at(), ticked()]).toEqual([['D', 4, false], '1011']);
  });

  it('a repaired queue with Auto-restart loops as ever; one that ends before entries that do not fit waits', () => {
    ls.setAutoRestartQueue(true);
    plain.add('D');
    queue('A', 'B', 'C');
    drop(1);
    queue('D', 'end!');
    start();
    expect(at()).toEqual(['A', 2, false]);
    const loops = gs.getLoopResetCount();
    go('D');
    expect([at(), gs.getLoopResetCount() - loops]).toEqual([['A', 2, false], 1]); // the next loop, already in A again
    wire();
    ls.setAutoRestartQueue(true);
    queue('A', 'B', 'C', 'D');
    drop(2);
    start();
    go('B');
    expect(at()).toEqual(['B', 1, true]);
  });

  it('an entry added where the player waits at the end of the fitting part: the queue goes on', () => {
    queue('A', 'B', 'C', 'D');
    drop(2);
    start();
    go('B');
    expect(at()).toEqual(['B', 1, true]);
    queue('X');
    expect([at(), ls.livePlayRegion()]).toEqual([['B', 3, false], null]);
    play();
    expect(ls.livePlayRegion()).toBe('B');
  });

  /** Every entry taken out, the last one first, while the player is in a room played by hand. */
  const empty = () => { for (let i = ls.getActionQueue().length - 1; i >= 0; i -= 1) drop(i); };

  it('every entry taken out, before or after a wrong exit: the next rooms are still looked at', () => {
    for (const before of [true, false]) {
      wire();
      queue('A', 'B', 'C', 'D');
      start();
      go('B');
      go('C'); // the queue is far along: what is added later begins at its front again
      if (before) empty();
      go('X');
      if (!before) empty();
      expect([at()[0], at()[2], ls.livePlayRegion()]).toEqual(['X', true, 'X']);
      queue('A', 'C');
      go('Y');
      expect([at()[0], at()[2], ls.livePlayRegion()]).toEqual(['Y', true, 'Y']);
      go('A');
      expect(at()).toEqual(['A', 1, false]);
    }
  });

  it('every entry taken out where the fitting part ends, and a new queue made: it is not gone on with from here', () => {
    queue('A', 'B', 'C', 'D');
    drop(2);
    start();
    go('B');
    empty();
    queue('C', 'D');
    play();
    expect(at()).toEqual(['B', 0, true]);
  });

  it('every entry taken out, then the last mana: a new loop', () => {
    queue('A', 'B');
    start();
    empty();
    go('X');
    const loops = gs.getLoopResetCount();
    gs.deductMana(gs.getCurrentMana());
    expect([gs.getLoopResetCount() - loops, gs.getCurrentRegion(), ls._offQueue]).toEqual([1, 'Menu', null]);
  });

  it('where the player stands: would an entry added now be played there?', () => {
    queue('A', 'B', 'C', 'D');
    drop(2);
    start();
    expect(ls.playsUnqueued()).toBe(false); // on the queue
    go('B'); // where the fitting part ends
    expect([ls.isOffQueue(), ls.playsUnqueued()]).toEqual([true, false]);
    wire();
    queue('A', 'B', 'C', 'D');
    drop(2);
    start();
    go('B:2'); // the same room by another door
    expect([gs.getLastRegionInPath(), ls.isOffQueue(), ls.playsUnqueued()]).toEqual(['B', true, true]);
    wire();
    queue('A', 'B', 'C', 'A', 'X', 'D');
    drop(4);
    drop(1);
    start();
    go('C'); // skipped to a later part that ends in A too, while the fitting part from the start ends in the first A
    go('A');
    expect([gs.getLastRegionInPath(), ls._offQueue?.atRouteEnd, ls.playsUnqueued()]).toEqual(['A', true, true]);
  });

  it('a move queued from the start is no way on from another room', () => {
    queue('A', 'B', 'C');
    drop(0);
    start();
    go('A');
    drop(1); // A's visit ends the fitting part, while the queue as a whole still begins at the start
    expect([at(), gs.getLastRegionInPath()]).toEqual([['A', 0, false], 'Menu']);
    queue('C');
    go('B');
    expect([gs.getCurrentRegion(), ls.isOffQueue(), ls.livePlayRegion(), ticked()]).toEqual(['B', true, 'B', '10']);
  });

  it('a room played unqueued becomes the end of the fitting part, and an entry is added: its move is done once', () => {
    queue('E', 'D', 'E', 'D', 'A', 'C', 'D');
    drop(1);
    drop(2);
    start();
    go('D');
    go('E');
    expect([ls.isOffQueue(), ls.playsUnqueued()]).toEqual([true, true]);
    drop(1);
    queue('C');
    play();
    expect([ls.isOffQueue(), ls.livePlayRegion(), ticked()]).toEqual([false, 'E', '10000']);
    go('C');
    expect([gs.getCurrentRegion(), ticked()]).toEqual(['C', '10001']);
  });

  it('a check put into a visit whose way in was taken out stands at its beginning', () => {
    queue('A', 'B', 'C');
    drop(1);
    expect(gs.insertLocationCheckAt('spot', 'B', 1)).toBe(true);
    start();
    go('B');
    expect(at()).toEqual(['B', 1, false]);
  });
});

describe('what the panel greys', () => {
  const marks = () => ls.getActionQueue().map((_a, i) => ls.unfitEntries().get(i) ?? '');
  const NOT = "doesn't fit";

  it('before a start: what follows a move that was taken out', () => {
    queue('A', 'B', 'C', 'D');
    expect(marks()).toEqual(['', '', '', '']);
    drop(2);
    expect(marks()).toEqual(['', '', NOT]);
    queue('X');
    expect(marks()).toEqual(['', '', NOT, '']);
  });

  it('passed entries are skipped; on manual the later ones do not fit; picked up, they are normal again', () => {
    queue('A', 'B', 'C', 'D');
    start();
    go('X');
    expect(marks()).toEqual(['', 'skipped', NOT, NOT]);
    go('C');
    expect(marks()).toEqual(['', 'skipped', 'skipped', '']);
  });

  it('the route is worked out once for each change of the queue, however often it is asked for', () => {
    queue('A', 'B', 'C');
    let walks = 0;
    const walk = ls._firstIndex.bind(ls);
    ls._firstIndex = (...a) => { walks += 1; return walk(...a); };
    marks();
    const before = walks;
    queue('D', 'spot!', 'A');
    marks();
    expect(walks - before).toBe(3);
    drop(1);
    expect([ls.queueRoute(), ls.queueRoute()]).toEqual([[0], [0]]); // and it is worked out again when an entry goes
    expect(walks - before).toBe(4);
  });

  it('they cost nothing, and the other rows keep their index', () => {
    queue('A', 'B', 'C', 'D');
    drop(2);
    queue('X');
    const { entries, totalCost } = analyzeFittingQueue(ls.getActionQueue(), ls, gs);
    expect(entries.map((e) => e.index)).toEqual([0, 1, 3]);
    expect(totalCost).toBe(entries.reduce((sum, e) => sum + e.finalCost, 0));
    expect(entries.at(-1).manaBeforeAction).toBe(entries[1].manaAfterAction);
  });
});
