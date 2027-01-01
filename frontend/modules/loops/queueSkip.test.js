/**
 * The queue keeps entries that no longer fit and goes on at the next one that does (⚖ the maintainer 2026-12-25, 4773b4b5,
 * ae1ba0d8): a real GameState and LoopState over a bus that delivers. Rooms A–D are played by hand unless a test says
 * otherwise; `plain` ones have no game, so Loops' own timer runs them.
 * An entry fits when the player is in its room, whichever way they came in (⚖ the maintainer 2026-12-28).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GameState } from '../gameState/state.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { analyzeFittingQueue } from '../loopStats/fittingAnalysis.js';
import { LoopModeRunner } from '../playbackBot/loopModeRunner.js';
import { dialogs } from './askNewLoop.js';
import { NO_LEVELS } from './levelBlocks.js';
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
  for (const f of ['getPath', 'getCurrentRegion', 'getCurrentMana', 'getMaxMana', 'refillMana', 'clearPath', 'removePathEntry', 'removeMoveAt', 'changeMoveAt', 'insertMoveAt', 'setWayOut', 'addLocationCheck']) api[f] = (...a) => gs[f](...a);
  ls.setDependencies({ eventBus: bus, stateManager: makeStubStateManager(), dispatcher, gameState: api });
  ls.costDataManager = { isLoaded: () => true, getRegionCost: () => 1, getLocationCost: () => 1, getRegionXpEffect: () => null, getRegionXpGainScale: () => 1 };
  ls._resolveLoopStartRegion = () => 'Menu';
  substrateRegistry.clear();
  substrateRegistry.register({ id: 'game', label: 'Game', panelComponentType: 'p', loadRegionEvent: 'x:load', captureShape: 'coarse',
    loopSupport: { queueActions: ['regionMove', 'locationCheck'], manual: true, record: true, playback: true } });
  centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getRegionInfo');
  centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', (r) => (plain.has(r) ? null : { substrate: 'game', manaEnabled: true }));
  gs.setQueueStartRule({ start: () => 'Menu', levels: () => ls.levels(), inner: (e) => ls.isInnerMove(e) });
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
const NOT = "doesn't fit";
const marks = () => ls.getActionQueue().map((_a, i) => ls.unfitEntries().get(i) ?? '');
const start = () => { ls.startProcessing(); play(); };
const go = (s, extra = {}) => { gs.setCurrentRegion(s.split(':')[0], { exitName: `>${s}`, ...extra }); play(); };
const drop = (index) => gs.removeMoveAt(ls.getActionQueue()[index].pathIndex);
const at = () => [gs.getCurrentRegion(), ls.currentActionIndex, ls._offQueue !== null];
const ticked = () => ls.getActionQueue().map((a) => (a.completed ? 1 : 0)).join('');

describe('a room is left by the planned exit', () => {
  it.each([['played by hand', false], ['run by the timer of Loops', true]])('%s: the queue is told as done, so that its rows are drawn again', (_what, timer) => {
    if (timer) plain.add('A');
    queue('A', 'one!', 'two!', 'B', 'C');
    const seen = [];
    ls.eventBus.subscribe('loopState:queueUpdated', ({ queue: q }) => seen.push(q.map((e) => (e.completed ? 1 : 0)).join('')));
    ls.startProcessing();
    for (let i = 0; i < 400 && gs.getCurrentRegion() !== 'A'; i += 1) play(1);
    if (!timer) play();
    expect([gs.getCurrentRegion(), ticked()]).toEqual(['A', '10000']);
    seen.length = 0;
    gs.setCurrentRegion('B', { exitName: '>B' });
    expect([seen.at(-1), ls.currentActionIndex]).toEqual(['11110', 4]);
  });
});

describe('a room played by hand is left by another exit', () => {
  it('the queue goes on at the next entry that fits, and what lies between is not done', () => {
    queue('A', 'B', 'C', 'A', 'C', 'D'); // the second A is entered by another door than the first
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

  it('the way in does not count: a later visit fits by any door', () => {
    queue('A', 'B', 'C', 'D');
    start();
    go('C:2');
    expect([at(), told]).toEqual([['C', 3, false], [['C', 'B', 'C']]]);
  });

  it('back in the room that was left: it goes on at the entry it stood at, as often as the player leaves', () => {
    queue('A', 'one!', 'two!', 'B', 'A', 'three!');
    start();
    for (const door of ['A', 'A:2']) {
      go('X');
      expect([at(), marks()]).toEqual([['X', 1, true], ['', NOT, NOT, NOT, NOT, NOT]]);
      go(door);
      expect([at(), ticked(), marks()]).toEqual([['A', 1, false], '100000', ['', '', '', '', '', '']]);
    }
    expect(told).toEqual([['X', 'B', null], ['X', 'B', null]]); // nothing was skipped: no line says so
  });

  it.each([['at once', []], ['by way of another room', ['Y']]])('... but not when that entry is taken out meanwhile: then forward only, not at the skipped one before it (%s)', (_what, rooms) => {
    queue('A', 'B', 'A', 'one!', 'C', 'A', 'two!');
    start();
    go('B');
    go('C'); // the way back to A and what the queue does there are skipped
    expect([at(), ticked()]).toEqual([['C', 5, false], '1100000']);
    go('X');
    drop(5);
    for (const room of rooms) go(room);
    go('A');
    expect([at(), ticked()]).toEqual([['A', 5, false], '110000']); // at 'two!'
  });

  it('... and when it was the first entry of all, the queue is looked at from its new first one', () => {
    plain.delete('Menu');
    queue('A', 'B', 'C');
    start();
    go('X');
    drop(0);
    go('Y');
    go('A');
    expect(at()).toEqual(['A', 0, false]);
  });

  it('... but not when the queue has gone on elsewhere meanwhile: then forward only', () => {
    queue('A', 'one!', 'B', 'C', 'two!', 'D');
    start();
    go('C');
    expect(at()).toEqual(['C', 4, false]);
    go('A');
    expect([at(), marks()]).toEqual([['A', 4, true], ['', 'skipped', 'skipped', 'skipped', NOT, NOT]]);
    go('C:2');
    expect(at()).toEqual(['C', 4, false]);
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

  it('the wanted room by another door: its entries fit, and the room left is done', () => {
    queue('A', 'B', 'C');
    start();
    go('B:2');
    expect([at(), ticked(), told]).toEqual([['B', 2, false], '110', []]);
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

  it('... and another exit of the same room to the same place does as well', () => {
    gs.updatePath('A', 'go', 'Menu');
    gs.updatePath('B', 'A__exit_1', 'A');
    gs.updatePath('C', 'B__exit_1', 'B');
    start();
    gs.setCurrentRegion('B', { exitName: 'exit_2' });
    play();
    expect([at(), told]).toEqual([['B', 2, false], []]);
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
    gs.setLoopModeActive(false); // in Loop mode a done move taken out begins a new loop
    expect(ticked()).toBe('111'); // the move to C, not done, went with Loop mode
    drop(0);
    expect(ticked()).toBe('11');
  });

  it('the way back to the start taken out: what followed it fits again when the player goes there', () => {
    queue('A', 'B', 'Menu', 'C');
    drop(2); // B > Menu
    expect(ls.queueRoute()).toEqual([0, 1]);
    start();
    go('B');
    expect([at(), ticked()]).toEqual([['B', 1, true], '110']);
    go('Menu');
    expect(at()).toEqual(['C', 3, false]); // it fits there: Menu, without a game, is left by the queue itself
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
    ls._setLevels({ ...NO_LEVELS, groups: new Map([['L', parts]]), keyOf, poolKeyOf: keyOf, partsOf: (k) => (k === 'L' ? parts : [k]) });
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
    drop(1); // B > C, which stands behind them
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
    expect([joined > 4000, unfit > 4000], `${joined} on the route, ${unfit} off it`).toEqual([true, true]);
  });

  it('the first move taken out: manual from the start, picked up in its room', () => {
    queue('A', 'B');
    drop(0);
    start();
    expect(at()).toEqual(['Menu', 0, true]);
    go('A');
    expect(at()).toEqual(['A', 0, false]);
  });

  it('the first move taken out: the loop begins with what the queue does in the start room later', () => {
    queue('A', 'Menu', 'B', 'C');
    drop(0);
    expect(ls.queueRoute()).toEqual([1, 2]);
    queue('D');
    expect(ls.queueRoute()).toEqual([1, 2, 3]);
    start();
    expect(at()[0]).toBe('B');
  });

  it('the first move taken out and another added: the loop begins with that one', () => {
    queue('A', 'B');
    drop(0);
    expect(ls.queueRoute()).toEqual([]);
    queue('D');
    expect(ls.queueRoute()).toEqual([0]); // in front of what does not fit
    start();
    expect(at()[0]).toBe('D');
  });

  it('an edit makes an entry fit where the player waits: the queue goes on there', () => {
    queue('A', 'B', 'D');
    start();
    go('X');
    gs.path.push({ type: 'locationCheck', locationName: 'x', sourceRegion: 'X', instanceNumber: 1 });
    gs.emitPathUpdated();
    expect([at(), told]).toEqual([['X', 3, false], [['X', 'B', null]]]);
  });

  it('what is added goes on from where the fitting part ends', () => {
    queue('A', 'B', 'C');
    drop(1);
    expect(gs.getLastRegionInPath()).toBe('A');
    queue('spot!', 'D');
    expect(ls.queueRoute()).toEqual([0, 1, 2]);
    start();
    go('D');
    expect([at(), ticked()]).toEqual([['D', 2, true], '1110']); // without Auto-restart: played on by hand (⚖ the maintainer 2027-01-01, 75c05ccd)
  });

  it('Auto-restart: a new loop at the end of the way, whatever stands behind it that does not fit, also when only an exit was taken out (⚖ the maintainer 2027-01-01, 75c05ccd)', () => {
    ls.setAutoRestartQueue(true);
    plain.add('D');
    queue('A', 'B', 'C');
    drop(1);
    queue('D', 'end!');
    start();
    expect(at()).toEqual(['A', 1, false]);
    const loops = gs.getLoopResetCount();
    go('D');
    expect([at(), gs.getLoopResetCount() - loops]).toEqual([['A', 1, false], 1]); // the next loop, already in A again
    wire();
    ls.setAutoRestartQueue(true);
    queue('A', 'B', 'C', 'D');
    drop(2);
    start();
    go('B');
    expect([at(), ls.livePlayRegion(), gs.getLoopResetCount()]).toEqual([['A', 1, false], 'A', 1]);
  });

  describe('the end of the way with Auto-restart, an entry that does not fit behind it', () => {
    const loops = () => gs.getLoopResetCount();
    /** A is the last room but one; D's check stands behind the way, grey. */
    const grey = (...steps) => { ls.setAutoRestartQueue(true); queue(...steps); gs.addLocationCheck('late', 'D'); expect(marks().filter(Boolean)).toEqual([NOT]); };

    it('the queue plays the last block itself: a new loop, and the next one', () => {
      plain = new Set(['Menu', 'A', 'B']);
      grey('A', 'B', 'end!');
      ls.startProcessing();
      for (let i = 0; i < 4000 && loops() < 2; i += 1) play(1);
      expect([loops(), ls.isProcessing, ls.isOffQueue()]).toEqual([2, true, false]);
    });

    it('left by an exit the queue did not expect, and nothing fits: by hand, no new loop', () => {
      grey('A', 'B');
      start();
      go('X');
      expect([at(), ls.livePlayRegion(), loops()]).toEqual([['X', 1, true], 'X', 0]);
    });

    it('a pass that cost nothing ends the queue, as at every end: no new loop at frame rate', () => {
      plain = new Set(['Menu', 'A', 'B']);
      ls.costDataManager = { ...ls.costDataManager, getRegionCost: () => 0, getLocationCost: () => 0 };
      const ended = [];
      ls.eventBus.subscribe('loopState:queueCompleted', (d) => ended.push(d.reason));
      grey('A', 'B');
      start();
      expect([loops(), ls.getProcessingState(), ls.isOffQueue(), ended]).toEqual([0, 'completed', false, ['zeroCostPass']]);
    });

    it('... and played by hand: the wait for the player is told as over, so that no line about it stands under a completed queue', () => {
      ls.costDataManager = { ...ls.costDataManager, getRegionCost: () => 0, getLocationCost: () => 0 };
      const said = [];
      for (const e of ['manualEntered', 'manualResumed', 'queueCompleted']) ls.eventBus.subscribe(`loopState:${e}`, () => said.push(e));
      plain.add('B');
      grey('A', 'B');
      start();
      expect(said).toEqual(['manualEntered']);
      go('B');
      expect([loops(), ls.getProcessingState(), said.at(-1), said.includes('queueCompleted')]).toEqual([0, 'completed', 'manualResumed', true]);
    });

    it.each([['played by the queue', true], ['by hand', false]])('a Step that ends there, the last block %s: a new loop, paused at its first entry, as at every end', (_what, timer) => {
      const ends = [];
      for (const behind of [false, true]) {
        wire();
        if (timer) plain = new Set(['Menu', 'A']);
        else plain.add('B'); // the way ends with B's check, or by the move out of A
        ls.setAutoRestartQueue(true);
        queue('A', 'B');
        if (!timer) { if (!behind) queue('end!'); }
        if (behind) gs.addLocationCheck('late', 'D');
        ls.step();
        play();
        ls.step();
        play();
        if (!timer) { go('B'); if (!behind) { ls.step(); play(); } }
        ends.push([ls.getProcessingState(), ls.currentActionIndex, gs.getCurrentRegion(), loops(), ls._stepMode]);
      }
      expect(ends[1]).toEqual(ends[0]);
      expect(ends[1]).toEqual(['paused', 0, 'Menu', 1, false]);
    });

    it.each([['nothing is left of its block', false], ['a finished entry is left', true]])('✕ on the entry under way, %s: an edit is not the end, and no loop starts; the shortened way loops from then on', (_what, done) => {
      plain = new Set(['Menu', 'A']);
      ls.setAutoRestartQueue(true);
      queue('A', ...(done ? ['one!'] : []), 'B', 'C');
      const last = done ? 2 : 1;
      ls.setGameSpeed(0.5); // an entry takes several frames
      ls.startProcessing();
      for (let i = 0; i < 400 && !(ls.currentActionIndex === last && ls.getActionQueue()[last].progress > 0); i += 1) play(1);
      expect([ls.currentActionIndex, ls.isProcessing]).toEqual([last, true]);
      drop(last);
      play();
      expect([gs.getCurrentRegion(), ls.isOffQueue(), loops()]).toEqual(['A', true, 0]);
      if (!done) return; // what is left costs nothing: no pass to go on with
      ls.stopProcessing();
      ls._resetLoop();
      ls.setGameSpeed(100);
      ls.startProcessing();
      for (let i = 0; i < 400 && loops() < 3; i += 1) play(1);
      expect([loops(), ls.isOffQueue()]).toEqual([3, false]);
    });

    it('the loop begins behind an entry that does not fit: it is not played, neither at the end nor out of mana', () => {
      for (const dry of [false, true]) {
        wire();
        plain = new Set(['Menu', 'A', 'B', 'C']);
        ls.setAutoRestartQueue(true);
        queue('A', 'Menu', 'B', 'c1!', 'c2!', 'c3!');
        drop(0);
        expect([marks()[0], ls.queueRoute()[0]]).toEqual([NOT, 1]);
        if (dry) gs.maxMana = gs.currentMana = 2; // it runs out before the end of the way
        const done = [];
        ls.eventBus.subscribe('gameState:loopReset', () => done.push(ticked()));
        ls.startProcessing();
        for (let i = 0; i < 4000 && loops() < 3; i += 1) { play(1); expect(ls.getActionQueue()[0].completed, `dry ${dry}`).toBe(false); }
        expect(loops()).toBe(3);
      }
    });

    describe('a new loop that begins elsewhere than at the end of the way: behind the entry that does not fit, too', () => {
      /** The first entry leads out of A, where the loop does not begin; then B, `rooms` of which the queue plays itself. */
      const greyFirst = (...rooms) => {
        plain = new Set(['Menu', ...rooms]);
        ls.setAutoRestartQueue(true);
        queue('A', 'Menu', 'B', 'b1!', 'b2!');
        drop(0);
        expect([marks()[0], ls.queueRoute()[0]]).toEqual([NOT, 1]);
      };
      /** A game's own new loop (`fireLoopResetTeleport`): the loop, the move to the start, then it is told. */
      const gameBeginsOne = () => {
        gs.triggerLoopReset();
        gs.setCurrentRegion('Menu', { fromReset: true });
        ls.announceForeignNewLoop({ moved: true });
      };
      /** From here on no frame may see the first entry begun or done; then the queue waits in B again. */
      const playsTheWay = (waits) => {
        for (let i = 0; i < 400 && ls.isProcessing && !waits(); i += 1) {
          play(1);
          const [first] = ls.getActionQueue();
          expect([first.completed, first.progress > 0, ls.currentActionIndex > 0]).toEqual([false, false, true]);
        }
        expect([at(), waits(), marks()[0]]).toEqual([['B', 2, false], true, 'skipped']);
      };

      it('the mana runs out in a room played by hand', () => {
        greyFirst();
        start();
        expect([at(), ls.livePlayRegion()]).toEqual([['B', 2, false], 'B']);
        gs.deductMana(gs.currentMana);
        expect([loops(), gs.getCurrentRegion(), ls.currentActionIndex]).toEqual([1, 'Menu', 1]);
        playsTheWay(() => ls.livePlayRegion() === 'B');
      });

      it('a game begins it, in a room played by hand', () => {
        greyFirst();
        start();
        gameBeginsOne();
        expect([loops(), gs.getCurrentRegion(), ls.currentActionIndex, ls.isProcessing]).toEqual([1, 'Menu', 1, true]);
        playsTheWay(() => ls.livePlayRegion() === 'B');
      });

      it('a game begins it, while the queue waits for a walk of the Bot', () => {
        substrateRegistry.clear();
        substrateRegistry.register({ id: 'game', label: 'Game', panelComponentType: 'p', loadRegionEvent: 'x:load', captureShape: 'coarse',
          getPlaybackController: () => ({ walkTo() {}, stop() {} }),
          loopSupport: { queueActions: ['regionMove', 'locationCheck'], manual: true, record: true, playback: true, bot: true, executeVia: 'solver' } });
        greyFirst();
        ls.setBlockMode('B', 1, 'bot');
        ls.startProcessing();
        for (let i = 0; i < 400 && !ls._botExecutedAction; i += 1) play(1);
        expect([at(), ls._botExecutedAction?.locationName]).toEqual([['B', 2, false], 'b1']);
        gameBeginsOne();
        expect([loops(), gs.getCurrentRegion(), ls.currentActionIndex, ls.isProcessing]).toEqual([1, 'Menu', 1, true]);
        playsTheWay(() => !!ls._botExecutedAction);
      });
    });

    it('a loop whose start fits no entry: the player plays on by hand there, and no further loop starts', () => {
      plain = new Set(['A']);
      ls.setAutoRestartQueue(true);
      queue('A', 'one!', 'two!');
      drop(0);
      expect(marks()).toEqual([NOT, NOT]);
      ls._resetLoop();
      expect(ls._standAtLoopBegin()).toBe(false);
      play(50);
      expect([at(), ls.livePlayRegion(), ticked(), loops()]).toEqual([['Menu', 0, true], 'Menu', '00', 1]);
    });
  });

  describe('the last move leaves a room played by hand, and nothing is queued in the next one (⚖ the maintainer 2027-01-01, b0fdf155)', () => {
    const loops = () => gs.getLoopResetCount();
    let said;
    const byHand = (auto, mode = 'manual') => {
      ls.defaultBlockMode = mode;
      ls.setAutoRestartQueue(auto);
      said = [];
      for (const e of ['manualEntered', 'manualResumed', 'queueCompleted', 'loopReset']) ls.eventBus.subscribe(`loopState:${e}`, () => said.push(e));
      queue('A', 'B');
      start();
      expect([at(), ls.livePlayRegion(), said]).toEqual([['A', 1, false], 'A', ['manualEntered']]);
    };

    it.each([['manual'], ['record']])('Auto-restart on, %s: a new loop, and the line about hand play has gone before it', (mode) => {
      byHand(true, mode);
      go('B');
      expect(ls.isOffQueue()).toBe(false);
      if (mode === 'record') expect(loops()).toBeGreaterThan(0); // the recording plays in the next loops
      else expect(loops()).toBe(1);
      expect(said.slice(0, 2)).toEqual(['manualEntered', 'loopReset']); // it hides the line, as `manualResumed` does
      if (mode === 'manual') expect([at(), ls.livePlayRegion()]).toEqual([['A', 1, false], 'A']);
    });

    it('a room that Loops runs by its timer, left by the player: the same', () => {
      plain.add('A');
      ls.setAutoRestartQueue(true);
      ls.setGameSpeed(0.5);
      queue('A', 'one!', 'B');
      ls.startProcessing();
      for (let i = 0; i < 400 && ls.currentActionIndex < 2; i += 1) play(1); // the check has cost mana
      gs.setCurrentRegion('B', { exitName: '>B' });
      expect([gs.getCurrentRegion(), ls.currentActionIndex, loops(), ls.isProcessing]).toEqual(['Menu', 0, 1, true]);
    });

    it('a Step ends with it: paused at the first entry of the new loop', () => {
      ls.setAutoRestartQueue(true);
      queue('A', 'B');
      ls.step();
      play();
      ls.step();
      play();
      go('B');
      expect([ls.getProcessingState(), at(), loops(), ls._stepMode]).toEqual(['paused', ['Menu', 0, false], 1, false]);
    });

    it('a pass that cost nothing: completed, no new loop, and the line has gone', () => {
      ls.costDataManager = { ...ls.costDataManager, getRegionCost: () => 0, getLocationCost: () => 0 };
      byHand(true);
      go('B');
      expect([loops(), ls.getProcessingState(), said.slice(1)]).toEqual([0, 'completed', ['queueCompleted', 'manualResumed']]);
    });

    it('Auto-restart off: the queue stands there, as ever', () => {
      byHand(false);
      go('B');
      expect([at(), loops(), ls.getProcessingState(), said.slice(1)]).toEqual([['B', 2, false], 0, 'idle', ['manualResumed']]);
    });

    it('it was an edit that made this the end: no new loop', () => {
      plain = new Set(['Menu', 'A']);
      ls.setAutoRestartQueue(true);
      queue('A', 'one!', 'B');
      ls.setGameSpeed(0.5);
      ls.startProcessing();
      for (let i = 0; i < 400 && !(ls.currentActionIndex === 2 && ls.getActionQueue()[2].progress > 0); i += 1) play(1);
      drop(2);
      play();
      expect([gs.getCurrentRegion(), loops()]).toEqual(['A', 0]);
    });
  });

  it('an entry added where the player waits at the end of the fitting part: the queue goes on', () => {
    queue('A', 'B', 'C', 'D');
    drop(2);
    start();
    go('B');
    expect(at()).toEqual(['B', 1, true]);
    queue('X');
    expect([at(), ls.livePlayRegion()]).toEqual([['B', 2, false], null]);
    play();
    expect(ls.livePlayRegion()).toBe('B');
  });

  /** Every entry taken out, the last one first, while the player is in a room played by hand. */
  const empty = () => { for (let i = ls.getActionQueue().length - 1; i >= 0; i -= 1) drop(i); };

  it('every entry taken out, before or after a wrong exit: the next rooms are still looked at', () => {
    for (const before of [true, false]) {
      wire();
      plain.clear(); // the start is played by hand too: no move is done, so taking all out begins no new loop
      queue('A', 'B', 'C', 'D');
      start();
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
    drop(0);
    start();
    empty();
    queue('C', 'D');
    play();
    expect(at()).toEqual(['Menu', 0, true]);
  });

  it('every entry taken out, then the last mana: a new loop', () => {
    plain.clear();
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
    expect([gs.getLastRegionInPath(), ls.isOffQueue(), ls.playsUnqueued()]).toEqual(['B', true, false]);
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
    drop(1); // B > C
    expect([at(), gs.getLastRegionInPath()]).toEqual([['A', 0, false], 'Menu']);
    queue('C'); // Menu > C, in front of A > B: that one is the queue's last
    expect(ls.currentActionIndex).toBe(1);
    go('B');
    expect([gs.getCurrentRegion(), ls.getProcessingState(), ticked()]).toEqual(['B', 'idle', '01']);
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
    expect([gs.getCurrentRegion(), ticked()]).toEqual(['C', '11000']);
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
  it('before a start: what follows a move that was taken out', () => {
    queue('A', 'B', 'C', 'D');
    expect(marks()).toEqual(['', '', '', '']);
    drop(2);
    expect(marks()).toEqual(['', '', NOT]);
    queue('X');
    expect(marks()).toEqual(['', '', '', NOT]);
  });

  it('passed entries are skipped; on manual the later ones do not fit; picked up, they are normal again', () => {
    queue('A', 'B', 'C', 'D');
    start();
    go('X');
    expect(marks()).toEqual(['', NOT, NOT, NOT]); // A's exit too: it was never passed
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

  it('they cost nothing, and every row keeps its index', () => {
    queue('A', 'B', 'C', 'D');
    drop(2);
    queue('X');
    const { entries, totalCost } = analyzeFittingQueue(ls.getActionQueue(), ls, gs);
    expect(entries.map((e) => e.index)).toEqual([0, 1, 2]);
    expect(totalCost).toBe(entries.reduce((sum, e) => sum + e.finalCost, 0));
    expect(entries.at(-1).manaBeforeAction).toBe(entries[1].manaAfterAction);
  });
});

describe('a block gets another exit (⚖ the maintainer 2026-12-25, 4773b4b5)', () => {
  const ROOMS = ['A', 'B', 'C', 'D'];
  /** Every room leads to every other one by two doors, `>X` and `>X:2`. */
  const doors = () => {
    const regions = new Map(['Menu', ...ROOMS].map((from) => [from, { exits: ROOMS.filter((to) => to !== from)
      .flatMap((to) => [`>${to}`, `>${to}:2`].map((name) => ({ name, connected_region: to }))) }]));
    ls.stateManager.getStaticData = () => ({ regions });
  };
  const visits = () => ls.queueBlocks().visits;
  const names = () => ls.getActionQueue().map((a) => (a.type === 'regionMove' ? `${a.sourceRegion}${a.exitUsed}` : `${a.locationName}!`)).join(' ');
  /** The queue rows that fit, as they read. */
  const fits = () => { const all = names().split(' '); return ls.queueRoute().map((i) => all[i]).join(' '); };
  beforeEach(doors);

  it('the plan leaves by it; what followed the old exit stays, does not fit, and fits again with the old exit', () => {
    queue('A', 'B', 'spot!', 'C');
    const before = visits().map((v) => v.key);
    expect(ls.setBlockExit('A', 1, '>D')).toBe(true);
    expect([names(), fits()]).toEqual(['Menu>A A>D spot! B>C', 'Menu>A A>D']);
    queue('E'); // what is added goes on from the new end
    expect(fits()).toBe('Menu>A A>D D>E');
    ls.setBlockExit('A', 1, '>B');
    expect(fits()).toBe('Menu>A A>B spot! B>C');
    expect(before.every((key) => visits().some((v) => v.key === key))).toBe(true); // so their modes are theirs still
  });

  it('the way out of a grey block: its game is told all that stands before it, for it knows best what has brought the player there', () => {
    const asked = [];
    ls._loopSupportFor = () => ({ movesBefore: (to, path, from) => { asked.push([to, path.map((e) => e.destinationRegion ?? e.locationName).join(' '), from]); return []; } });
    queue('A', 'B', 'C');
    drop(0);
    expect(marks()).toEqual([NOT, NOT]);
    asked.length = 0;
    ls.setBlockExit('B', 1, '>D');
    expect(asked).toEqual([['D', 'B', 'B']]);
  });

  it('... and for a block on the way: what fits, no more', () => {
    const asked = [];
    ls._loopSupportFor = () => ({ movesBefore: (_to, path) => { asked.push(path.map((e) => e.destinationRegion).join(' ')); return []; } });
    queue('A', 'B', 'C');
    ls.setBlockExit('Menu', 1, '>B');
    expect([names(), fits()]).toEqual(['Menu>B A>B B>C', 'Menu>B B>C']);
    asked.length = 0;
    ls.setBlockExit('C', 1, '>D');
    expect(asked).toEqual(['B C']);
  });

  it('a later visit of the room behind the new door goes on from there, by either door', () => {
    queue('A', 'B', 'C', 'end!', 'D');
    ls.setBlockExit('A', 1, '>C');
    expect(fits()).toBe('Menu>A A>C end! C>D');
    ls.setBlockExit('A', 1, '>C:2');
    expect(fits()).toBe('Menu>A A>C:2 end! C>D');
    start();
    go('C:2');
    expect([at(), told]).toEqual([['C', 3, false], []]);
  });

  it('two blocks of one room, the new one right behind the exit: a check goes into the block it is clicked in', () => {
    queue('A', 'B', 'one!', 'C', 'end!', 'D');
    ls.setBlockExit('A', 1, '>C');
    gs.insertLocationCheckAt('old', 'C', 1);
    gs.insertLocationCheckAt('new', 'C', 2);
    expect(names()).toBe('Menu>A A>C new! one! B>C end! old! C>D');
  });

  it('while the room is played: the queue waits for the new exit, and the cursor and the marks stay', () => {
    queue('A', 'one!', 'B', 'C');
    start();
    const was = [at(), ticked()];
    ls.setBlockExit('A', 1, '>D');
    expect([at(), ticked()]).toEqual(was);
    go('D');
    expect([told, ticked().slice(0, 3)]).toEqual([[['D', null, null]], '111']);
    expect(at()).toEqual(['D', 2, true]);
  });

  it('a block that nothing leaves gets the move', () => {
    queue('A', 'spot!');
    ls.setBlockExit('A', 1, '>B');
    expect([names(), fits()]).toEqual(['Menu>A spot! A>B', 'Menu>A spot! A>B']);
    queue('C', 'D');
    drop(3); // B > C
    ls.setBlockExit('B', 1, '>D');
    expect(fits()).toBe('Menu>A spot! A>B B>D');
    ls.setBlockExit('B', 1, '>C');
    expect(fits()).toBe('Menu>A spot! A>B B>C C>D');
  });

  it('a check added to a visit whose own way in is gone goes behind its entries, though an earlier move leads there too', () => {
    queue('A', 'B', 'spot!', 'C', 'end!', 'D');
    ls.setBlockExit('A', 1, '>C');
    ls.setBlockExit('B', 1, '>D');
    expect(names()).toBe('Menu>A A>C spot! B>D end! C>D');
    gs.insertLocationCheckAt('late', 'C', 1);
    expect([names(), fits()]).toEqual(['Menu>A A>C spot! B>D end! late! C>D', 'Menu>A A>C end! late! C>D']);
  });

  describe('with a level (A and B are one block)', () => {
    beforeEach(() => {
      const keyOf = (r) => (r === 'A' || r === 'B' ? 'L' : r);
      ls._setLevels({ ...NO_LEVELS, groups: new Map([['L', ['A', 'B']]]), keyOf, poolKeyOf: keyOf, partsOf: (k) => (k === 'L' ? ['A', 'B'] : [k]) });
    });
    const keys = () => visits().map((v) => v.key);

    it('left by another exit of the part it is left from', () => {
      queue('A', 'one!'); gs.updatePath('C', '>C', 'B'); queue('D');
      expect([ls.setBlockExit('L', 1, '>D'), names(), fits()]).toEqual([true, 'Menu>A one! B>D C>D', 'Menu>A one! B>D']);
      ls.setBlockExit('L', 1, '>C');
      expect(fits()).toBe('Menu>A one! B>C C>D');
    });

    it('a later visit of the level goes on from there, and the old exit restores the plan', () => {
      queue('C', 'D', 'spot!', 'A', 'end!'); gs.updatePath('C', '>C', 'B');
      ls.setBlockExit('C', 1, '>A'); // the level's visit starts at the door of that name
      expect([fits(), keys()]).toEqual(['Menu>C C>A end! B>C', ['Menu#1', 'C#1', 'L#2', 'D#1', 'L#1', 'C#2']]);
      ls.setBlockExit('C', 1, '>D');
      expect([names(), fits()]).toEqual(['Menu>C C>D spot! D>A end! B>C', 'Menu>C C>D spot! D>A end! B>C']);
    });

    it('the level\'s way in is changed and restored', () => {
      queue('C', 'A'); gs.updatePath('D', '>D', 'B');
      ls.setBlockExit('C', 1, '>D');
      expect(fits()).toBe('Menu>C C>D');
      ls.setBlockExit('C', 1, '>A');
      expect([fits(), keys()]).toEqual(['Menu>C C>A B>D', ['Menu#1', 'C#1', 'L#1', 'D#1']]);
    });

    it('a visit two moves led to is still found by the door of the one taken out', () => {
      queue('C', 'D', 'spot!', 'A', 'B', 'C');
      ls.setBlockExit('C', 1, '>A');
      ls.setBlockExit('D', 1, '>B'); // away from the level's visit
      start();
      go('D');
      go('A');
      expect(at()).toEqual(['A', 4, false]);
    });
  });

  it('an exit the room does not have, a block that is not there, the exit it has: nothing changes', () => {
    queue('A', 'B');
    const before = names();
    expect([ls.setBlockExit('A', 1, '>X'), ls.setBlockExit('A', 7, '>C'), ls.setBlockExit('A', 1, 'A__>B')]).toEqual([false, false, true]);
    expect(names()).toBe(before);
  });

  it('after "Trim Path" a new visit has a number of its own, though two moves led to one', () => {
    queue('C', 'A', 'B', 'C', 'D'); // C twice
    ls.setBlockExit('A', 1, '>C'); // into the second one
    gs.trimPath('A', 1);
    queue('C', 'end!');
    expect(visits().filter((v) => v.name === 'C').map((v) => v.instance)).toEqual([1, 2]);
    expect(fits()).toBe(names());
  });

  it('random edits: only that move changes, the way back restores the plan, and what fits is what the new door leads to', () => {
    let seed = 20261225;
    const random = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    let [linked, open, inserted] = [0, 0, 0];
    for (let round = 0; round < 150; round += 1) {
      wire();
      doors();
      let here = 'Menu';
      for (let i = 0, checks = 0; i < 4 + random(8); i += 1) {
        if (here !== 'Menu' && random(3) === 0) { queue(`${here.toLowerCase()}${checks += 1}!`); continue; }
        const to = ROOMS.filter((r) => r !== here)[random(here === 'Menu' ? 4 : 3)];
        queue(random(2) ? to : `${to}:2`);
        here = to;
      }
      for (let edit = 0; edit < 6; edit += 1) {
        const all = names().split(' ');
        const moves = ls.getActionQueue().map((a, i) => i).filter((i) => all[i].includes('>') && !all[i].startsWith('Menu'));
        if (moves.length < 2) break;
        if (random(5) === 0) { drop(moves[random(moves.length)]); continue; }
        const blocks = ls.queueBlocks();
        const { region, instance } = blocks.indexToBlock.get(moves[random(moves.length)]);
        const visit = blocks.visits.find((v) => v.name === region && v.instance === instance);
        const move = visit.actions.find((a) => a.pathEntry.type === 'regionMove');
        const to = ROOMS.filter((r) => r !== region)[random(3)];
        const door = random(2) ? `>${to}` : `>${to}:2`;
        const [wasFit, wasDoor, route] = [fits(), move.pathEntry.exitUsed, ls.queueRoute()];
        const label = `round ${round}, edit ${edit}: ${all.join(' ')} | ${region}#${instance} ${wasDoor} -> ${door}`;
        // What the new door leads to, told from the queue before the change: the first later entry of its room, and on from there.
        const tail = [];
        let place = to;
        ls.getActionQueue().forEach((e, i) => {
          if (i <= move.index || e.sourceRegion !== place) return;
          tail.push(i);
          if (e.type === 'regionMove') place = e.destinationRegion;
        });
        const next = tail[0] ?? null;
        expect(ls.setBlockExit(region, instance, door), label).toBe(true);
        const now = names().split(' ');
        expect(now.filter((x, i) => x !== all[i]).length, label).toBe(door === wasDoor ? 0 : 1);
        // Each entry on the route is played in the room the one before it leads to.
        const entries = ls.getActionQueue();
        ls.queueRoute().forEach((i, n, all) => {
          const last = entries[all[n - 1]];
          expect(entries[i].sourceRegion, label).toBe(!last ? 'Menu' : last.type === 'regionMove' ? last.destinationRegion : last.sourceRegion);
        });
        if (route.includes(move.index)) {
          if (next === null) open += 1; else linked += 1;
          if (door !== wasDoor) expect(ls.queueRoute(), label).toEqual([...route.slice(0, route.indexOf(move.index) + 1), ...tail]);
        } else expect(ls.queueRoute(), label).toEqual(route);
        if (random(2)) {
          ls.setBlockExit(region, instance, wasDoor);
          expect(names(), label).toBe(all.join(' '));
          expect(fits(), label).toBe(wasFit);
        }
      }
      // Play what fits, by hand, to its end.
      const route = ls.queueRoute();
      const queued = ls.getActionQueue();
      const { places, rooms } = ls.queueBlocks();
      // Two blocks of one room in a row are played by hand as two visits so far: what the second leaves by is not waited for in the first.
      if (route.some((i, n) => n > 0 && rooms[i] === rooms[route[n - 1]] && places[i] !== places[route[n - 1]] && queued[route[n - 1]].type !== 'regionMove')) continue;
      start();
      for (const i of route) {
        const a = queued[i];
        if (a.type === 'regionMove' && a.sourceRegion !== 'Menu') go(a.exitUsed.slice(1));
      }
      expect(ls.getActionQueue().map((a, i) => (a.completed ? i : -1)).filter((i) => i >= 0), `round ${round}: ${names()}`)
        .toEqual(route.slice(0, route.findLastIndex((i) => queued[i].type === 'regionMove') + 1)); // the last room is still the player's
      inserted += route.length;
    }
    expect(Math.min(linked, open, inserted)).toBeGreaterThan(20); // both kinds came up
  });
});


// ⚖ the maintainer 2026-12-27 (78d66532): whatever removes the entries that brought the player here starts a new loop at once.
describe('the way here is taken out', () => {
  const COST = 1e6;
  let news;
  /** Menu>A one A>B two B>C C>D, the player in C, which is played by hand unless `ran`: then every room ran by itself. */
  function inC({ ran = false } = {}) {
    if (ran) plain = new Set(['Menu', ...'ABCD']);
    queue('A', 'one!', 'B', 'two!', 'C', 'D');
    start();
    if (!ran) { go('B'); go('C'); }
    listen();
  }
  function listen() {
    news = [];
    for (const n of ['gameState:loopReset', 'loopState:loopReset']) ls.eventBus.subscribe(n, () => news.push(n));
  }
  const ONE = ['gameState:loopReset', 'loopState:loopReset'];
  const paid = () => COST - gs.currentMana;
  const names = () => ls.getActionQueue().map((a) => a.destinationRegion ?? a.locationName).join(' ');

  it.each([
    ['✕ on the last done move', () => drop(4), 'A one B two D', ['B', 3, false]],
    ['✕ on the first move', () => drop(0), 'one B two C D', ['Menu', 0, true]],
    ['Trim Path at an earlier room', () => gs.trimPath('A', 1), 'A', ['A', 1, false]],
    ['Trim Path at the start', () => gs.trimPath('Menu', 1), '', ['Menu', 0, false]],
    ['every entry, one by one', () => { while (ls.getActionQueue().length) { const e = ls.getActionQueue().at(-1); if (e.type === 'regionMove') gs.removeMoveAt(e.pathIndex); else gs.removePathEntry(e.pathIndex); } }, '', null],
  ])('%s: ONE new loop, told once, and nothing is charged on the way to it', (_what, act, left, where) => {
    inC();
    const pay = gs.deductMana.bind(gs);
    let charged = 0;
    gs.deductMana = (n) => { if (!news.length) charged += n; return pay(n); };
    act();
    play();
    if (where?.[0] === 'B') go('B');
    expect([news, charged, names()]).toEqual([ONE, 0, left]);
    if (where) expect(at()).toEqual(where);
  });

  it('a queue that waits for the player runs again from its first entry; a paused one stays paused, an ended one waits at the start', () => {
    inC();
    drop(4);
    play();
    expect([at(), ls.livePlayRegion(), news, ticked()]).toEqual([['A', 1, false], 'A', ONE, '10000']);
    wire();
    inC();
    ls.setPaused(true);
    drop(4);
    play();
    expect([at(), ls.getProcessingState(), news, ticked(), paid()]).toEqual([['Menu', 0, false], 'paused', ONE, '00000', 0]);
    wire();
    inC({ ran: true });
    expect(ls.getProcessingState()).toBe('completed');
    drop(5);
    play();
    expect([at(), ls.getProcessingState(), news, ticked(), paid()]).toEqual([['Menu', 0, false], 'idle', ONE, '00000', 0]);
  });

  it('a Step ends with it', () => {
    queue('A', 'B', 'C');
    ls.step(); play(); // Menu > A
    ls.step(); play(); // A waits for the player
    listen();
    drop(0);
    play();
    expect([gs.getCurrentRegion(), ls.getProcessingState(), news]).toEqual(['Menu', 'paused', ONE]);
  });

  it.each([
    ['a done check', () => gs.removePathEntry(1), ['C', 4, false]],
    ['a later move', () => drop(5), ['C', 4, true]],
    ['Trim Path where the player is', () => gs.trimPath('C', 1), ['C', 4, true]],
    ['adding', () => queue('A'), ['C', 5, false]],
  ])('%s is no way here: no new loop', (_what, act, where) => {
    inC();
    act();
    expect([news, at(), paid() > 0]).toEqual([[], where, true]);
  });

  it('a move that is not done yet, the one being made too: no new loop', () => {
    queue('A', 'B', 'C');
    listen();
    ls.startProcessing();
    play(1);
    drop(0);
    expect(news).toEqual([]);
  });

  it('a queued move the player did not take, though its room is done: no new loop; the moves before it still count', () => {
    ls.defaultBlockMode = 'record';
    queue('A', 'B', 'C', 'D');
    start();
    go('C'); // the recording is saved: A is done
    expect(ticked()).toBe('1100');
    listen();
    drop(1);
    expect([news, gs.getCurrentRegion()]).toEqual([[], 'C']);
    drop(0);
    expect(news).toEqual(ONE);
  });

  it('... and in the next loop, where it is taken, it counts', () => {
    ls.defaultBlockMode = 'record';
    queue('A', 'B', 'C');
    start();
    go('X');
    ls.restartFromStart(); play();
    ls.setBlockMode('A', 1, 'manual');
    ls.restartFromStart(); play();
    go('B');
    listen();
    drop(1);
    expect(news).toEqual(ONE);
  });

  it('off the plan too: the queue brought the player part of the way', () => {
    queue('A', 'B', 'C');
    start();
    go('X');
    listen();
    drop(0);
    play();
    expect([news, at()]).toEqual([ONE, ['Menu', 0, true]]);
  });

  it('a recording under way is thrown away: nothing of it is saved, and the block stays on Record', () => {
    queue('A', 'B', 'C');
    ls.setBlockMode('B', 1, 'record');
    start();
    go('B');
    expect(ls._recordingBlock?.region).toBe('B');
    const saved = [];
    ls._saveQueue = (...a) => saved.push(a);
    ls.observeParkedLiveAction({ type: 'locationCheck', locationName: 'z', regionName: 'B' });
    listen();
    drop(1);
    expect([news, saved, ls._recordingBlock, ls._liveCaptureBuffer, ls.getBlockMode('B', 1)]).toEqual([ONE, [], null, [], 'record']);
  });

  it('another world, Clear Queue, a plan put in after it, Load Game: no new loop but their own', () => {
    inC();
    gs.reset();
    expect(news).toEqual([]);
    wire();
    inC();
    ls.clearQueue();
    expect(news).toEqual(ONE);
    wire();
    inC();
    ls.clearQueue({ newLoop: false }); // the Playback Bot: its Restart follows
    gs.setPath([{ type: 'regionMove', sourceRegion: 'Menu', destinationRegion: 'A', exitUsed: '>A', instanceNumber: 1 }]);
    expect(news).toEqual([]);
    gs.setPath([...gs.getPath(), { type: 'regionMove', sourceRegion: 'A', destinationRegion: 'B', exitUsed: '>B', instanceNumber: 1 }]);
    expect(news).toEqual([]);
    wire();
    inC();
    ls.loadFromSerializedState(JSON.parse(JSON.stringify(ls.getSerializableState())));
    expect(news).toEqual([]);
  });

  it('with Loop mode off nothing happens to the player, and Trim Path moves them as ever', () => {
    inC();
    gs.setLoopModeActive(false);
    drop(4);
    expect([news, gs.getCurrentRegion()]).toEqual([[], 'C']);
    gs.trimPath('A', 1);
    expect([news, gs.getCurrentRegion()]).toEqual([[], 'A']);
  });

  it('a Step on a paused queue goes on at its entry, and looks for the place as Start does only once after that entry was taken out', () => {
    plain = new Set(['Menu', ...'ABCD']);
    queue('A', 'x!', 'B', 'C', 'D');
    let looked = 0;
    ls.eventBus.subscribe('loopState:processingStarted', () => { looked += 1; });
    ls.step(); play();
    ls.step(); play();
    expect([looked, ls.currentActionIndex, ticked()]).toEqual([1, 2, '11000']);
    drop(2); // B: the queue stands at it
    ls.step(); play();
    const after = looked;
    ls.step(); play();
    expect([after, looked]).toEqual([2, 2]);
  });

  it('Trim Path at a room not reached yet: the queue is cut, and the player stays where they are, for nothing', () => {
    queue('A', 'B', 'C', 'D');
    start();
    const mana = gs.currentMana;
    listen();
    gs.trimPath('C', 1);
    play();
    expect([at(), names(), news, mana - gs.currentMana, ls.livePlayRegion()]).toEqual([['A', 1, false], 'A B C', [], 0, 'A']);
    go('B');
    expect(at()).toEqual(['B', 2, false]);
  });

  describe('a saved queue is used in a room already left ("Use" → `setBlockExit`)', () => {
    beforeEach(() => {
      const regions = new Map(['Menu', ...'ABCD'].map((from) => [from, { exits: [...'ABCD'].filter((to) => to !== from)
        .flatMap((to) => [`>${to}`, `>${to}:2`].map((name) => ({ name, connected_region: to }))) }]));
      ls.stateManager.getStaticData = () => ({ regions });
    });
    it.each([['into another room', '>D', true], ['by the other door into the same room', '>B:2', true], ['as before', '>B', false]])(
      'it leaves %s', (_what, exit, anew) => {
        inC();
        const changed = ls.movesChangedBy('A', 1, exit);
        expect([changed.length, ls.removesWayHere(changed)]).toEqual([anew ? 1 : 0, anew]);
        ls.setBlockExit('A', 1, exit);
        play();
        expect([news, at()]).toEqual(anew ? [ONE, ['A', 1, false]] : [[], ['C', 5, false]]);
      });
    it('in the room being played: no new loop', () => {
      queue('A', 'B');
      start();
      listen();
      expect(ls.removesWayHere(ls.movesChangedBy('A', 1, '>D'))).toBe(false);
      ls.setBlockExit('A', 1, '>D');
      expect([news, at()]).toEqual([[], ['A', 1, false]]);
    });
  });

  describe('the question before it (⚖ the maintainer 2026-12-27, fc4584eb)', () => {
    const { open } = dialogs;
    let asked, windows;
    /** `reply` null: the window stays open, `windows` answers it. */
    const answer = (reply) => {
      [asked, windows] = [[], []];
      dialogs.open = (text, onAnswer) => {
        const w = { shown: true, close() { w.shown = false; }, say(yes) { if (w.shown) { w.shown = false; onAnswer(yes); } } };
        asked.push(text);
        windows.push(w);
        if (reply !== null) w.say(reply);
        return w;
      };
    };
    const went = (...args) => { let on = false; ls.askNewLoop(args[0], args[1] ?? {}, () => { on = true; }); return on; };
    afterEach(() => { dialogs.open = open; });
    const all = () => JSON.stringify([gs.getPath(), at(), ticked(), gs.currentMana, gs.loopResetCount, ls.getProcessingState(), [...ls.blockPicks]]);

    it('asks exactly when the click would start a new loop, and changes nothing itself', () => {
      for (const yes of [true, false]) {
        answer(yes);
        const was = (inC(), all());
        expect(went([4])).toBe(yes);
        expect(went([2], { changes: true })).toBe(yes);
        expect(asked.map((t) => t.split(' that ')[0])).toEqual(['This removes a move', 'This changes a move']);
        expect([went([1]), went([5]), went([]), asked.length]).toEqual([true, true, true, 2]);
        expect(all()).toBe(was);
        gs.setLoopModeActive(false);
        expect([went([4]), asked.length]).toEqual([true, 2]);
        wire();
      }
    });

    it('`trimmedBy` names what `trimPath` takes out, and it asks exactly when that starts a new loop', () => {
      answer(true);
      for (const [region, n] of [['A', 1], ['B', 1], ['C', 1], ['D', 1], ['Menu', 1], ['Menu', 0], [null, 1], ['X', 1]]) {
        wire();
        inC();
        const gone = gs.trimmedBy(region, n);
        const left = gs.getPath().length - gone.length;
        const asks = ls.removesWayHere(gone);
        if (region !== 'X') gs.trimPath(region, n);
        expect([gs.getPath().length, news.length > 0], String(region)).toEqual([left, asks]);
      }
    });

    /** A queue that runs by itself through Menu, A, B, C, D and A; the player is in A. */
    const running = () => {
      wire();
      plain = new Set(['Menu', ...'ABCD']);
      queue('A', 'B', 'C', 'D', 'A');
      ls.startProcessing();
      until('A');
      answer(null);
    };
    const until = (region) => { for (let i = 0; i < 4000 && gs.getCurrentRegion() !== region; i += 1) play(1); expect(gs.getCurrentRegion()).toBe(region); };
    const cut = (region, n) => ls.askNewLoop(gs.trimmedBy(region, n), {}, () => gs.trimPath(region, n));

    it('cut at the block the queue begins with: Cancel changes nothing, yes empties the queue and starts one new loop', () => {
      for (const yes of [false, true]) {
        wire();
        inC();
        answer(yes);
        const was = all();
        cut('Menu', 0);
        expect(asked).toHaveLength(1);
        if (yes) expect([gs.getPath(), gs.getCurrentRegion(), news]).toEqual([[], 'Menu', ONE]);
        else expect([all(), news]).toEqual([was, []]);
      }
    });
    const cross = (i) => ls.askNewLoop([i], {}, ([index]) => gs.removeMoveAt(index));

    it('a running queue goes on while it is open: Cancel leaves all as without the click, yes starts the new loop', () => {
      const story = (click, reply) => {
        running();
        if (click) cross(0);
        until('B');
        until('C');
        expect(windows.map((w) => w.shown)).toEqual(click ? [true] : []);
        windows[0]?.say(reply);
        const now = all();
        play();
        return [now, all(), gs.loopResetCount];
      };
      const without = story(false);
      expect(without[2]).toBe(0);
      expect(story(true, false)).toEqual(without);
      expect([story(true, true)[2], gs.getPath().length]).toEqual([1, 4]);
    });

    it('the yes is for the entry that was clicked, wherever it stands by then', () => {
      running();
      until('B');
      const [first, clicked] = gs.getPath();
      cross(1);
      const path = gs.getPath();
      gs.path = [{ type: 'locationCheck', locationName: 'x', sourceRegion: 'Menu' }, ...path]; // one more before it
      gs.emitPathUpdated();
      expect(windows[0].shown).toBe(true);
      windows[0].say(true);
      expect([gs.getPath().includes(first), gs.getPath().includes(clicked), gs.getPath().length]).toEqual([true, false, 5]);
    });

    it.each([
      ['mana ran out', () => { gs.currentMana = 0; gs._emitManaEmpty(); play(); }],
      ['Restart', () => ls.restartFromStart()],
      ['Loop mode off', () => gs.setLoopModeActive(false)],
      ['the entry is gone', () => gs.removeMoveAt(0)],
      ['Clear Queue', () => ls.clearQueue()],
      ['another world', () => { gs.path = []; gs.emitPathUpdated({ newWorld: true }); }],
    ])('it closes and does nothing: %s', (_what, change) => {
      running();
      let done = false;
      ls.askNewLoop([0], {}, () => { done = true; });
      change();
      expect([windows[0].shown, ls._question]).toEqual([false, null]);
      windows[0].say(true);
      expect(done).toBe(false);
    });

    it('never two: a second click takes the place of the first, one without a question closes it too', () => {
      running();
      const done = [];
      ls.askNewLoop([0], {}, () => done.push('first'));
      ls.askNewLoop(gs.trimmedBy(), {}, () => done.push('second'));
      expect(windows.map((w) => w.shown)).toEqual([false, true]);
      windows.forEach((w) => w.say(true));
      expect(done).toEqual(['second']);
      ls.askNewLoop([0], {}, () => done.push('third'));
      ls.askNewLoop([4], {}, (indexes) => done.push(indexes));
      expect([done, windows.at(-1).shown]).toEqual([['second', [4]], false]);
    });

    it('other words, and a click that starts a new loop without such an entry: as long as the player is in the room', () => {
      running();
      let done = 0;
      const ask = () => ls.askNewLoop([], { starts: true, text: 'Leave?' }, () => { done += 1; });
      ask();
      expect(asked).toEqual(['Leave? What you are doing in this room ends. Go on?']);
      windows[0].say(true);
      expect(done).toBe(1);
      ask();
      until('B');
      expect([windows[1].shown, done]).toEqual([false, 1]);
    });

    it('while a recording is under way it says that this is not saved', () => {
      running();
      const ask = () => ls.askNewLoop([0], {}, () => {});
      ask();
      ls._recordingBlock = { region: 'A', instance: 1 };
      ask();
      const rest = (more) => `This removes a move that brought you here, so a new loop starts now. What you are doing in this room ends. ${more}Go on?`;
      expect(asked).toEqual([rest(''), rest('The recording of this room is not saved. ')]);
    });

    it('Trim Path while the queue runs: the yes cuts at the same visit', () => {
      running();
      until('B');
      cut('A', 1);
      until('C');
      windows[0].say(true);
      expect([gs.getPath().map((e) => e.destinationRegion), gs.loopResetCount]).toEqual([['A'], 1]);
    });
  });

  it('the Playback Bot plays and the player takes out a done move: as with Restart, one new loop and a new plan', async () => {
    const story = async (act) => {
      wire();
      plain = new Set(['Menu', ...'ABCD']);
      const to = { Menu: 'A', A: 'B', B: 'C' };
      const plans = [];
      const setPath = gs.setPath.bind(gs);
      gs.setPath = (path) => { plans.push(path.length); return setPath(path); };
      const runner = new LoopModeRunner({
        getLoopState: () => ls, getGameState: () => gs, getStartRegion: () => 'Menu',
        nextTarget: () => ({ locationName: 'goal', regionName: 'C' }),
        exitsOf: (r) => (to[r] ? [{ name: `>${to[r]}`, to: to[r] }] : []),
        locationsOf: (r) => (r === 'C' ? ['goal'] : []), isLocationCheckable: () => true,
        discovery: { isExitDiscovered: () => true, isLocationDiscovered: () => true }, isDiscoveryActive: () => true, isSubstrateRegion: () => false,
        subscribe: (n, h) => { let on = true; ls.eventBus.subscribe(n, (d) => { if (on) h(d); }); return () => { on = false; }; },
        onStatus: () => {}, onFinished: () => {},
      });
      runner.start();
      for (let i = 0; i < 400 && gs.getCurrentRegion() !== 'B'; i += 1) play(1);
      const loop = gs.loopResetCount;
      const was = plans.length;
      act();
      for (let i = 0; i < 40; i += 1) { await new Promise((r) => { setTimeout(r, 5); }); }
      const seen = [was, gs.loopResetCount - loop, plans.length - was, gs.getCurrentRegion(), ls.isProcessing, names(), runner.isActive()];
      runner.stop();
      ls.stopProcessing();
      return seen;
    };
    const removed = await story(() => drop(0));
    expect(removed).toEqual(await story(() => ls.restartFromStart()));
    expect(removed).toEqual([1, 1, 1, 'Menu', true, 'A B C goal', true]);
  });

  it.each([['the first move, paused while it is under way', false], ['the first move, paused in the room after it', true]])(
    '%s, then Step: nothing is played from another room', (_what, moved) => {
      plain = new Set(['Menu', ...'ABCD']);
      queue('A', 'B', 'C');
      if (moved) { ls.step(); play(); } else { ls.startProcessing(); play(1); ls.setPaused(true); }
      drop(0);
      ls.step();
      play();
      expect([at(), ticked(), paid()]).toEqual([['Menu', 0, true], '00', 0]);
    });

  it('the entry a paused queue stands at is taken out, then Step: what is done is not played again', () => {
    plain = new Set(['Menu', ...'ABCD']);
    queue('B', 'c!', 'D');
    ls.step();
    play();
    gs.removePathEntry(1);
    ls.step();
    play();
    expect([gs.getCurrentRegion(), ticked(), gs.loopResetCount]).toEqual(['D', '11', 0]);
  });
});

// ⚖ the maintainer 2026-12-26 (65a1d37d): Start and Resume go on with the entry where the queue stands, if the player is in its room.
describe('Start and Resume go on where the queue stands', () => {
  const ROOMS = ['A', 'B', 'C', 'D'];
  const names = () => ls.getActionQueue().map((a) => (a.type === 'regionMove' ? `${a.sourceRegion}${a.exitUsed}` : `${a.locationName}!`)).join(' ');
  const press = () => { ls.setPaused(false); play(); }; // what the Start / Resume button does
  /** Every room run by Loops' own timer; frames until the queue stands at entry `n`, then the stop. */
  function standsAt(n, stop) {
    plain = new Set(['Menu', ...'ABCD']);
    ls.startProcessing();
    for (let i = 0; i < 9999 && ls.currentActionIndex < n; i += 1) { clock += 100; ls._processFrame(clock); }
    stop();
    expect([ls.currentActionIndex, ls.isProcessing]).toEqual([n, false]);
  }
  const stops = { 'a stop': () => ls.stopProcessing(), 'a pause': () => ls.setPaused(true) };

  it.each(Object.keys(stops))('%s in a later room: that entry is played next; no new loop, and what is done is not paid again', (stop) => {
    queue('A', 'B', 'C');
    standsAt(2, stops[stop]);
    const [mana, loopsBegun] = [gs.currentMana, gs.loopResetCount];
    press();
    expect([gs.getCurrentRegion(), ticked(), gs.loopResetCount - loopsBegun]).toEqual(['C', '111', 0]);
    expect(mana - gs.currentMana).toBeLessThanOrEqual(1 + 1e-6);
  });

  it('stopped at the first entry: Start is today\'s start, a new pass with a new spend tally', () => {
    queue('m1!', 'A');
    plain = new Set(['Menu', ...'ABCD']);
    ls.startProcessing();
    for (let i = 0; i < 9999 && ls._passManaSpent === 0; i += 1) { clock += 10; ls._processFrame(clock); }
    ls.stopProcessing();
    expect([ls.currentActionIndex, ls._passManaSpent > 0]).toEqual([0, true]);
    ls.setPaused(false);
    expect([ls.currentActionIndex, ls._passManaSpent]).toEqual([0, 0]);
  });

  it('Step into a later room, then Resume', () => {
    queue('A', 'B', 'C');
    plain = new Set(['Menu', ...'ABCD']);
    ls.step(); play();
    ls.step(); play();
    expect([at(), ls.getProcessingState()]).toEqual([['B', 2, false], 'paused']);
    press();
    expect([gs.getCurrentRegion(), ticked()]).toEqual(['C', '111']);
  });

  it('the queue has run to its end: Start begins a new loop, as ever', () => {
    queue('A', 'B');
    plain = new Set(['Menu', ...'ABCD']);
    start();
    expect([ls.getProcessingState(), ticked()]).toEqual(['completed', '11']);
    const before = gs.loopResetCount;
    ls.setPaused(false);
    expect([gs.loopResetCount - before, gs.getCurrentRegion(), ls.currentActionIndex, ls.isProcessing]).toEqual([1, 'Menu', 0, true]);
    play();
    expect(ticked()).toBe('11');
  });

  it.each([['taken out', 3, () => { gs.removePathEntry(ls.getActionQueue()[0].pathIndex); }], ['put in', 5, () => { gs.insertLocationCheckAt('m2', 'Menu', 1); }]])(
    'an entry before it is %s after the stop: the queue stays with its entry, not its number', (_what, length, edit) => {
      queue('m1!', 'A', 'B', 'C');
      standsAt(2, () => ls.stopProcessing());
      const stood = ls.getActionQueue()[2].destinationRegion;
      edit();
      expect([ls.getActionQueue().length, ls.getActionQueue()[ls.currentActionIndex].destinationRegion]).toEqual([length, stood]);
      press();
      expect(gs.getCurrentRegion()).toBe('C');
    });

  it('the entry it stands at is taken out: it goes on with the next one of the room', () => {
    queue('A', 'a1!', 'a2!', 'B');
    standsAt(1, () => ls.stopProcessing());
    gs.removePathEntry(ls.getActionQueue()[1].pathIndex);
    press();
    expect([gs.getCurrentRegion(), ticked(), gs.loopResetCount]).toEqual(['B', '111', 0]);
  });

  it('that entry was the last one: a new loop, as with every finished queue', () => {
    queue('A', 'a1!');
    standsAt(1, () => ls.stopProcessing());
    gs.removePathEntry(ls.getActionQueue()[1].pathIndex);
    press();
    expect([ls.getProcessingState(), gs.getCurrentRegion(), ticked(), gs.loopResetCount]).toEqual(['completed', 'A', '1', 1]);
  });

  it('random queues, stops, Steps and edits: after Start nothing done is played or paid again, and what is played is in the player\'s room', () => {
    let seed = 65137;
    const random = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    const seen = { on: 0, anew: 0, edits: 0, steps: 0, paid: 0 };
    for (let round = 0; round < 250; round += 1) {
      wire();
      plain = new Set(['Menu', ...'ABCD']);
      let checks = 0;
      for (let i = 0; i < 3 + random(6); i += 1) {
        const here = gs.getLastRegionInPath();
        if (here !== 'Menu' && random(3) === 0) { queue(`c${checks += 1}!`); continue; }
        const to = ROOMS.filter((r) => r !== here);
        queue(to[random(to.length)]);
      }
      const story = [names()];
      let [loop, asBefore] = [gs.loopResetCount, false];
      const frame = () => {
        const entry = ls.currentAction;
        const index = ls.currentActionIndex;
        const [mana, was] = [gs.currentMana, ls.getActionQueue()[index]?.completed === true];
        const room = gs.getCurrentRegion();
        clock += 1 + random(3000);
        ls._processFrame(clock);
        if (loop !== gs.loopResetCount) { loop = gs.loopResetCount; return; }
        if (!entry || gs.currentMana === mana || asBefore) return;
        seen.paid += 1;
        expect([was, entry.sourceRegion], `round ${round}: ${story.join(' / ')} | entry ${index}`).toEqual([false, room]);
      };
      for (let turn = 0; turn < 8 && ls.getActionQueue().length > 0; turn += 1) {
        const doneBefore = ls.getActionQueue().filter((e) => e.completed).length;
        const [loopsBefore, stands] = [gs.loopResetCount, ls._indexToGoOnAt()];
        const steps = random(3) === 0;
        // Step on a paused queue goes on at the entry it stands at, unless that one was taken out. Done already (an entry was added behind the last one): that Step does nothing.
        const stays = steps && ls.isPaused && !ls._standsAtGoneEntry;
        const from = stays ? ls.currentActionIndex : stands;
        if (steps) { ls.step(); seen.steps += 1; story.push('step'); } else { ls.setPaused(false); story.push('start'); }
        // From the first entry with the player elsewhere: as before this rule, nothing is promised until it goes on again.
        asBefore = (stands === null && gs.getCurrentRegion() !== 'Menu') || (stays && from !== stands);
        if (stands !== null && ls.isProcessing && !asBefore) {
          seen.on += 1;
          expect([gs.loopResetCount, ls.currentActionIndex, ls.getActionQueue().filter((e) => e.completed).length], story.join(' / ')).toEqual([loopsBefore, from, doneBefore]);
        } else seen.anew += 1;
        for (let n = random(40); n > 0 && ls.isProcessing; n -= 1) frame();
        if (ls.isProcessing) { if (random(2)) ls.setPaused(true); else ls.stopProcessing(); story.push(`stopped at ${ls.currentActionIndex} in ${gs.getCurrentRegion()}`); }
        const q = ls.getActionQueue();
        if (random(3) === 0 && q.length > 1) {
          const e = q[random(q.length)];
          if (e.type === 'regionMove') gs.removeMoveAt(e.pathIndex); else gs.removePathEntry(e.pathIndex);
          seen.edits += 1;
          story.push(`out ${e.type} ${e.pathIndex}: ${names()}`);
        } else if (random(4) === 0) { queue(`d${round}-${turn}!`); story.push(`in: ${names()}`); }
      }
      ls.stopProcessing();
    }
    expect(Object.entries(seen).filter(([, n]) => n < 100), JSON.stringify(seen)).toEqual([]);
  });
});

describe('a Bot puts its next plan behind the queue', () => {
  const move = (from, to) => ({ type: 'regionMove', sourceRegion: from, destinationRegion: to, exitUsed: `>${to}`, instanceNumber: 1 });
  const check = (name, region) => ({ type: 'locationCheck', locationName: name, sourceRegion: region, instanceNumber: 1 });
  const told = () => gs.getPath().map((e) => `${e.locationName ?? `${e.sourceRegion}>${e.destinationRegion}`}/${e.instanceNumber}`).join(' ');
  const ended = () => { plain = new Set(['Menu', ...'ABCD']); start(); expect(ls.getProcessingState()).toBe('completed'); };

  it.each([['nothing added in between', false], ['a grey block added in between', true]])('the queue has ended, %s: it goes on at the first entry of the plan', (_what, grey) => {
    queue('A', 'B');
    ended();
    if (grey) gs.addLocationCheck('late', 'D');
    gs.appendToPath([check('b', 'B'), move('B', 'C')]);
    expect(ls.getActionQueue()[ls.currentActionIndex]).toMatchObject({ locationName: 'b', completed: false });
    ls.resumeProcessing();
    play();
    expect([gs.getCurrentRegion(), ticked()]).toEqual(['C', grey ? '11110' : '1111']);
  });

  it('a plan that begins in the last block\'s room belongs to that block, which keeps its number and mode', () => {
    queue('A', 'B', 'A');
    ls.setBlockMode('A', 2, 'playback');
    gs.appendToPath([check('a', 'A'), move('A', 'C')]);
    expect(ls.queueBlocks().visits.map((v) => `${v.key} ${v.actions.length}`)).toEqual(['Menu#1 1', 'A#1 1', 'B#1 1', 'A#2 2', 'C#1 0']);
    expect([ls.getBlockMode('A', 1), ls.getBlockMode('A', 2)]).toEqual(['manual', 'playback']);
  });

  it('... also in a level, whichever of its parts the plan names', () => {
    const keyOf = (r) => ('AB'.includes(r) ? 'L' : r);
    ls._setLevels({ ...NO_LEVELS, groups: new Map([['L', ['A', 'B']]]), keyOf, poolKeyOf: keyOf, partsOf: (k) => (k === 'L' ? ['A', 'B'] : [k]) });
    queue('A');
    gs.appendToPath([check('b', 'B'), move('B', 'C')]);
    expect(ls.queueBlocks().visits.map((v) => `${v.key} ${v.actions.length}`)).toEqual(['Menu#1 1', 'L#1 2', 'C#1 0']);
  });

  it('the path of plans put behind each other: their order, and the number of each visit', () => {
    gs.setPath([move('Menu', 'A'), check('a', 'A'), move('A', 'B')]);
    gs.appendToPath([check('b', 'B'), move('B', 'A'), check('a2', 'A')]);
    gs.appendToPath([move('A', 'B'), check('b2', 'B')]);
    expect(told()).toBe('Menu>A/1 a/1 A>B/1 b/1 B>A/2 a2/2 A>B/2 b2/2');
  });

  it('a grey block keeps its number and mode when a plan brings another visit of its room', () => {
    queue('A', 'B', 'C');
    drop(1); // B is grey
    ls.setBlockMode('B', 1, 'playback');
    gs.appendToPath([move('A', 'B'), check('b', 'B')]);
    expect(ls.queueBlocks().visits.map((v) => v.key)).toEqual(['Menu#1', 'A#1', 'B#2', 'B#1', 'C#1']);
    expect([ls.getBlockMode('B', 1), ls.getBlockMode('B', 2)]).toEqual(['playback', 'manual']);
  });

  it('a grey block of the room the plan ends in: the plan is played as it is, and only then what the player had put there', () => {
    queue('A');
    ended();
    gs.addLocationCheck('mine', 'C');
    gs.appendToPath([move('A', 'B'), check('b', 'B'), move('B', 'C'), check('c', 'C')]);
    expect(ls.queueBlocks().visits.map((v) => `${v.key} ${v.actions.length}`)).toEqual(['Menu#1 1', 'A#1 1', 'B#1 2', 'C#2 1', 'C#1 1']);
    const order = [];
    ls.eventBus.subscribe('loopState:newActionStarted', ({ action }) => order.push(action.locationName ?? action.destinationRegion));
    ls.resumeProcessing();
    play();
    expect(order.slice(-4)).toEqual(['b', 'C', 'c', 'mine']);
    expect([gs.getCurrentRegion(), ls.getProcessingState()]).toEqual(['C', 'completed']);
  });
});

describe('the Playback Bot at the end of its plan (⚖ the maintainer 2027-01-01, 75c05ccd)', () => {
  const to = { Menu: 'A', A: 'B', B: 'C', C: 'D' };
  const move = (from, dest = to[from]) => ({ type: 'regionMove', sourceRegion: from, destinationRegion: dest, exitUsed: `>${dest}`, instanceNumber: 1 });
  const check = (name, region) => ({ type: 'locationCheck', locationName: name, sourceRegion: region, instanceNumber: 1 });
  let runner, asked, order, status, checked, answers;
  /** `plans`: the answers of a game that plans its own loops, in turn; an item is found in each, and it is asked once more at the end of the loop, then for the next loop. Without them the Bot goes to the check `goal` in C. */
  function bot(plans = null) {
    plain = new Set(['Menu', ...'ABCD']);
    [asked, order, status, checked, answers] = [0, [], [], new Set(), 1];
    ls.eventBus.subscribe('loopState:actionCompleted', ({ action }) => order.push(action.locationName ?? action.destinationRegion));
    const setPath = gs.setPath.bind(gs);
    if (!plans) gs.setPath = (path) => { asked += 1; return setPath(path); };
    const planLoop = ({ continueFrom }) => { asked += 1; const path = plans[asked - 1]; return path ? { kind: 'checks', path, reason: `plan ${asked}${continueFrom ? ', goes on' : ''}` } : { kind: 'done' }; };
    runner = new LoopModeRunner({
      getLoopState: () => ls, getGameState: () => gs, getStartRegion: () => 'Menu',
      nextTarget: () => (checked.has('goal') ? null : { locationName: 'goal', regionName: 'C' }),
      exitsOf: (r) => (to[r] ? [{ name: `>${to[r]}`, to: to[r] }] : []),
      locationsOf: (r) => (r === 'C' ? ['goal'] : []), isLocationCheckable: () => true,
      discovery: { isExitDiscovered: () => true, isLocationDiscovered: () => true }, isDiscoveryActive: () => true, isSubstrateRegion: () => false,
      subscribe: (n, h) => { let on = true; ls.eventBus.subscribe(n, (d) => { if (on) h(d); }); return () => { on = false; }; },
      getSnapshot: () => ({ inventory: { Key: order.length }, checkedLocations: [] }), flush: () => new Promise((r) => { setTimeout(r, answers); }), // the worker answers later
      substrateLoopPlanner: () => (plans ? { substrateId: 'game', planLoop } : null),
      onStatus: (t) => status.push(t), onFinished: () => status.push('FINISHED'),
    });
    ls.setGameSpeed(0.5);
    runner.start();
  }
  /** Frames, with time for the runner's own waits in between. */
  const run = async (holds, turns = 60) => {
    for (let i = 0; i < turns && !holds?.(); i += 1) { play(20); await new Promise((r) => { setTimeout(r, 1); }); }
    return !!holds?.();
  };
  const underWay = (name) => { for (let i = 0; i < 2000 && !((ls.currentAction?.locationName ?? ls.currentAction?.destinationRegion) === name && ls.currentAction.progress > 0); i += 1) play(1); };
  const two = [[move('Menu'), check('a', 'A')], [move('A'), check('b', 'B')]];
  afterEach(() => runner.stop());

  it.each([['nothing', null], ['an entry added during its first plan', 'first'], ['one added when that had ended', 'gap']])(
    'a game\'s plan, and %s that does not fit behind it: the loop goes on with the next plan, each entry played once', async (_what, when) => {
      let ends = 0;
      if (when === 'gap') ls.eventBus.subscribe('loopState:queueCompleted', () => { if (ends++ === 0) gs.addLocationCheck('mine', 'D'); });
      bot(two);
      if (when === 'first') gs.addLocationCheck('mine', 'D');
      expect(await run(() => status.at(-1) === 'FINISHED')).toBe(true);
      expect([asked, order, gs.loopResetCount, runner.getReplanCount()]).toEqual([4, ['A', 'a', 'B', 'b'], 1, 1]);
      if (when) expect([marks().at(-1), ticked()]).toEqual([NOT, '11110']);
    });

  it('the Bot\'s own plan, an entry that does not fit behind it: a new loop and a new plan, as at every end', async () => {
    bot();
    gs.addLocationCheck('mine', 'D');
    expect(await run(() => asked === 2)).toBe(true);
    expect([order, runner.isActive()]).toEqual([['A', 'B', 'C', 'goal'], true]);
  });

  it('✕ on the last entry of the plan, while it is under way: the Bot plans on from there', async () => {
    bot(two);
    underWay('a');
    gs.removePathEntry(1);
    expect(await run(() => status.at(-1) === 'FINISHED')).toBe(true);
    expect([asked, order]).toEqual([4, ['A', 'B', 'b']]);
  });

  it('an entry of the plan no longer fits: it waits as ever, and asks for no plan again and again', async () => {
    bot();
    underWay('B');
    drop(2); // B > C: the goal is in C
    expect(await run(() => asked > 1, 100)).toBe(false);
    expect([asked, order, ls.isOffQueue(), marks().at(-1)]).toEqual([1, ['A', 'B'], true, NOT]);
  });

  it('an entry of the plan was skipped, not left: the plan has ended all the same', async () => {
    bot();
    gs.addLocationCheck('mine', 'D');
    underWay('B');
    gs.setCurrentRegion('C', { exitName: '>C' }); // no click of a panel
    expect(marks()[2]).toBe('skipped');
    expect(await run(() => asked === 2)).toBe(true);
    expect(order).toEqual(['A', 'goal']);
  });

  it('an entry that fits, added before the next plan is made: played once, and one plan follows', async () => {
    bot(two);
    gs.addLocationCheck('mine', 'D');
    let added = false;
    ls.eventBus.subscribe('loopState:queueLeftPlan', () => { if (!added) { added = true; queueMicrotask(() => gs.addLocationCheck('late', 'A')); } });
    expect(await run(() => status.at(-1) === 'FINISHED')).toBe(true);
    expect([asked, order.toSorted()]).toEqual([4, ['A', 'B', 'a', 'b', 'late'].toSorted()]);
  });

  it('the queue ends a second time before the worker has answered: still one plan', async () => {
    bot(two);
    answers = 40;
    gs.addLocationCheck('mine', 'D');
    let ends = 0;
    ls.eventBus.subscribe('loopState:queueLeftPlan', () => { if (ends++ === 0) queueMicrotask(() => gs.addLocationCheck('late', 'A')); });
    expect(await run(() => order.includes('late'), 15)).toBe(true);
    expect([ends, asked]).toEqual([2, 1]);
    expect(await run(() => status.at(-1) === 'FINISHED', 300)).toBe(true);
    expect(asked).toBe(4);
  });

  it('an entry that the Bot planned in the middle of the loop no longer fits: it waits for that one too', async () => {
    bot(two);
    expect(await run(() => asked === 2)).toBe(true);
    underWay('B');
    drop(2); // A > B: b is in B
    expect(await run(() => asked > 2, 100)).toBe(false);
    expect([asked, marks().at(-1)]).toEqual([2, NOT]);
  });

  it('the plan is done, and the player leaves the room in the middle of an entry of their own: no new plan', async () => {
    bot();
    gs.addLocationCheck('mine', 'C');
    underWay('mine');
    gs.setCurrentRegion('A', { exitName: '>A' });
    expect(await run(() => asked > 1, 100)).toBe(false);
    expect([asked, order]).toEqual([1, ['A', 'B', 'C', 'goal']]);
  });

  it('left by an exit that no plan of the Bot took: as ever, no new plan', async () => {
    bot();
    underWay('C');
    gs.setCurrentRegion('A', { exitName: '>A' });
    expect(await run(() => asked > 1, 100)).toBe(false);
    expect([asked, told.at(-1)]).toEqual([1, ['A', 'C', null]]);
  });
});
