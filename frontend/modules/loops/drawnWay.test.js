/**
 * What the panels draw of the Loops queue (⚖ the maintainer 2026-12-29, 3a7db6e3), over a real GameState and LoopState: the way,
 * and in grey exactly what Loops says does not fit. A row is written `D(2)`, a grey one `[C: doesn't fit]`, the number as Loops has it.
 *
 * Mutants (each red): a block grey by its first entry though another one was done; "skipped" on a block with an entry still to
 * come; the source of a grey move left out; a grey row put at the end; the exit a room is left by taken from the next row, or written on the row before; a grey
 * block drawn twice; the start left out when all is grey; a ticked move not taken drawn; a change of the word alone not told; the way's beginning unmarked, or a second row marked; a room listed where the way
 * comes to it, not where Loops has it; the last room listed taken for the way's end.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { originalOf } from '../gameState/pathEntry.js';
import { GameState } from '../gameState/state.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { greyOf } from '../regionView/queueGrey.js';
import { NO_LEVELS } from './levelBlocks.js';
import { LoopState } from './loopState.js';
import { installRafShim, uninstallRafShim } from './testHarness.js';

let gs, ls, told;
const ROOMS = ['Menu', 'A', 'B', 'C', 'D'];
/** C and D are the parts of one level L. */
const LEVELS = { ...NO_LEVELS, groups: new Map([['L', ['C', 'D']]]), keyOf: (n) => ('CD'.includes(n) ? 'L' : n), partsOf: (k) => (k === 'L' ? ['C', 'D'] : [k]) };
LEVELS.poolKeyOf = LEVELS.keyOf;

function wire({ start = 'Menu', levels = null, mode = 'manual' } = {}) {
  installRafShim();
  told = 0;
  const subs = new Map();
  const bus = {
    subscribe: (n, f) => { subs.set(n, [...(subs.get(n) ?? []), f]); return () => {}; },
    publish: (n, d) => { if (n === 'loopState:wayDrawnChanged') told += 1; for (const f of subs.get(n) ?? []) f(d); },
  };
  gs = new GameState(bus);
  ls = new LoopState();
  const dispatcher = { publish: (n, d) => { if (n === 'user:regionMove') gs.setCurrentRegion(d.targetRegion, d); }, publishToNextModule: () => {} };
  const api = { getState: () => gs };
  for (const f of ['getPath', 'getCurrentRegion', 'getCurrentMana', 'getMaxMana', 'refillMana', 'clearPath', 'removePathEntry', 'changeMoveAt', 'insertMoveAt', 'setWayOut']) api[f] = (...a) => gs[f](...a);
  const regions = new Map(ROOMS.map((n) => [n, { name: n, locations: [], exits: ROOMS.filter((t) => t !== n).map((t) => ({ name: `${n}>${t}`, connected_region: t })) }]));
  ls.setDependencies({ eventBus: bus, dispatcher, gameState: api,
    stateManager: { getLatestStateSnapshot: () => ({ checkedLocations: [], inventory: {} }), getStaticData: () => ({ regions }), getStartRegions: () => ['Menu'] } });
  ls.costDataManager = { isLoaded: () => true, getRegionCost: () => 1, getLocationCost: () => 1, getRegionXpEffect: () => null, getRegionXpGainScale: () => 1 };
  ls._resolveLoopStartRegion = () => start;
  ls._rulesHash = () => 'h';
  if (levels) ls.levels = () => levels;
  substrateRegistry.clear();
  substrateRegistry.register({ id: 'game', label: 'Game', panelComponentType: 'p', loadRegionEvent: 'x:load', captureShape: 'coarse',
    loopSupport: { queueActions: ['regionMove', 'locationCheck'], manual: true, record: true, playback: true } });
  centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getRegionInfo');
  centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', (r) => (r === 'Menu' ? null : { substrate: 'game', manaEnabled: true }));
  gs.setQueueStartRule({ start: () => start, drawn: () => ls.drawnWay(), levels: () => ls.levels(), inner: (e) => ls.isInnerMove(e) });
  gs.setStartRegions(['Menu']);
  gs.setCurrentRegion('Menu');
  gs.setLoopModeActive(true);
  gs.maxMana = gs.currentMana = 1e6;
  ls.defaultBlockMode = mode;
}
afterEach(() => { ls?.stopProcessing(); substrateRegistry.clear(); uninstallRafShim(); });

const move = (to, from = gs.getLastRegionInPath()) => gs.updatePath(to, `${from}>${to}`, from);
const queue = (...what) => { for (const x of what) x.startsWith('.') ? gs.addLocationCheck(x.slice(1), gs.getLastRegionInPath()) : move(x); };
const play = () => { let clock = 1000; for (let i = 0; i < 400 && ls.isProcessing; i += 1) { clock += 100; ls._processFrame(clock); } };
const go = (to) => { gs.setCurrentRegion(to, { exitName: `${gs.getCurrentRegion()}>${to}` }); play(); };
const rows = () => gs.getDrawnPath().rows;
const text = (r) => { const name = `${r.region}${r.block.instance > 1 ? `(${r.block.instance})` : ''}`; return r.grey ? `[${name}: ${r.grey}]` : name; };
const drawn = () => rows().map(text).join(' ');

describe('the rooms of the queue, in its order', () => {
  it('B leaves to D: C and the old D are grey, behind the new one', () => {
    wire(); queue('A', 'B', '.b', 'C', '.c', 'D');
    expect(drawn()).toBe('Menu A B C D');
    ls.setBlockExit('B', 1, 'B>D');
    expect(drawn()).toBe("Menu A B D(2) [C: doesn't fit] [D: doesn't fit]");
    expect(gs.getDrawnPath().path.filter((e) => e.type === 'regionMove').map((e) => e.destinationRegion)).toEqual(['A', 'B', 'D']);
    expect([...gs.getDrawnPath().regionCounts]).toEqual([['A', 1], ['B', 1], ['D', 1]]); // counts the way alone
  });

  it('a grey block of a room that is on the way too: a row of its own', () => {
    wire(); queue('A', '.a', 'B', 'A', '.a2');
    ls.setBlockExit('A', 1, 'A>D');
    expect(drawn()).toBe("Menu A D [B: doesn't fit] [A(2): doesn't fit]");
    expect(gs.getDrawnPath().grey).toHaveLength(2);
  });

  it('a grey check without a move: its room, which no move leads into', () => {
    wire(); queue('A', '.a', 'B', '.b');
    gs.removeMoveAt(2);
    expect(drawn()).toBe("Menu A [B: doesn't fit]");
    expect(rows().at(-1)).toMatchObject({ entered: false, exitUsed: null, leftBy: null });
  });

  it('a grey room stands where the queue has it, also between rooms of the way', () => {
    wire(); queue('A', 'B', 'C', 'D', 'A');
    ls.setBlockExit('A', 1, 'A>D');
    expect(drawn()).toBe("Menu A D(2) [B: doesn't fit] [C: doesn't fit] D A(2)");
  });

  it('a grey entry leads to a room before the way does: it stands where Loops lists it, and the way still ends in its own last room', () => {
    wire(); queue('C', 'A', 'D', 'B', 'A');
    ls.setBlockExit('C', 1, 'C>B');
    ls.setBlockExit('Menu', 1, 'Menu>A');
    expect(gs.getDrawnPath().path.map((e) => e.destinationRegion)).toEqual(['A', 'D', 'B', 'A']);
    expect(drawn()).toBe("Menu A(3) [C: doesn't fit] [B(2): doesn't fit] A D B A(2)");
    expect(rows().filter((r) => r.wayEnd).map(text)).toEqual(['A(2)']);
  });

  it('the first room is never grey, though what was queued there was skipped', () => {
    wire(); gs.addLocationCheck('m', 'Menu'); queue('A', 'B', '.b');
    ls.startProcessing();
    go('B');
    expect(drawn()).toBe('Menu [A: skipped] B');
    expect(rows()[0]).toMatchObject({ begins: true, grey: null });
  });

  it('an empty room that nothing leads into has the word of its place: in front of where the queue is it was skipped', () => {
    wire(); queue('A', 'B');
    gs.addLocationCheck('late', 'C');
    ls.setBlockExit('A', 1, 'A>C');
    expect(drawn()).toBe("Menu A C(2) [B: doesn't fit] C");
    ls.startProcessing(); play();
    go('C');
    expect(drawn()).toBe('Menu A C(2) [B: skipped] C');
  });

  it('all is grey: the start is drawn, where the player would be', () => {
    wire(); queue('A', 'B');
    gs.removeMoveAt(0);
    expect(drawn()).toBe("Menu [A: doesn't fit] [B: doesn't fit]");
  });

  it('a skipped menu: the queue begins in the first room', () => {
    wire({ start: 'A' }); move('B', 'A'); queue('A', 'B');
    ls.setBlockExit('B', 1, 'B>D');
    expect(drawn()).toBe("A B D [A(2): doesn't fit] [B(2): doesn't fit]");
  });

  it('a level: its parts belong to one block, and a grey visit of it is another one', () => {
    wire({ levels: LEVELS }); queue('A', 'B', 'C', 'D', '.d', 'B', 'C');
    ls.setBlockExit('B', 1, 'B>A');
    expect(rows().map((r) => `${text(r)}=${r.block.region}#${r.block.instance}`)).toEqual(['Menu=Menu#1', 'A=A#1', 'B=B#1', 'A(2)=A#2',
      "[C: doesn't fit]=L#1", "[B(2): doesn't fit]=B#2", "[C(2): doesn't fit]=L#2"]);
  });

  it.each([['plain', 'Menu'], ['a skipped menu', 'A']])('%s: an empty queue is the start alone, never filled and emptied again', (_name, start) => {
    wire({ start });
    const empty = { path: [], grey: [], rows: [{ region: start, instance: 1, exitUsed: null, leftBy: null, entered: false, begins: true, grey: null, block: { region: start, instance: 1 }, wayEnd: true }] };
    expect(gs.getDrawnPath()).toMatchObject(empty);
    move('B', start); move('C', 'B');
    expect(rows()).toHaveLength(3);
    gs.clearPath();
    expect(gs.getDrawnPath()).toEqual({ ...empty, regionCounts: new Map() });
  });

  it('nothing outside Loop mode', () => {
    wire();
    queue('A');
    gs.setLoopModeActive(false);
    expect([gs.getDrawnPath().rows, gs.getDrawnPath().grey]).toEqual([undefined, undefined]);
  });
});

describe('the exits', () => {
  it('a room is left by its own move, whatever stands next to it', () => {
    wire(); queue('A', '.a', 'B', 'C');
    ls.setBlockExit('A', 1, 'A>D');
    expect(rows().map((r) => [text(r), r.exitUsed, r.leftBy])).toEqual([['Menu', null, 'Menu>A'], ['A', 'Menu>A', 'A>D'], ['D', 'A>D', null],
      ["[B: doesn't fit]", null, 'B>C'], ["[C: doesn't fit]", 'B>C', null]]);
  });
});

describe('while the queue runs', () => {
  it('rooms passed over are "skipped"', () => {
    wire(); queue('A', 'B', 'C', 'D');
    ls.startProcessing(); play();
    go('C');
    expect(drawn()).toBe('Menu A [B: skipped] C D'); // C still leads to D
    expect(rows().map((r) => r.leftBy)).toEqual(['Menu>A', null, 'B>C', 'C>D', null]);
  });

  it('a room in which something was done has no word, though the plan\'s way into it was passed over', () => {
    wire(); queue('A', 'B', '.b', '.b2', 'C');
    for (const [words, expected] of [
      [{ 1: 'skipped', 3: 'skipped' }, 'Menu A B'], // `.b` was done
      [{ 1: 'skipped', 3: "doesn't fit", 4: "doesn't fit" }, "Menu A B [C: doesn't fit]"], // the same, and the rest waits
      [{ 1: 'skipped', 2: 'skipped', 3: 'skipped', 4: 'skipped' }, 'Menu A [B: skipped] [C: skipped]'],
      [{ 1: 'skipped', 2: 'skipped', 3: "doesn't fit", 4: "doesn't fit" }, "Menu A [B: doesn't fit] [C: doesn't fit]"],
    ]) {
      ls.unfitEntries = () => new Map(Object.entries(words).map(([i, word]) => [Number(i), word]));
      expect(drawn().replace(/ C$/, '')).toBe(expected);
    }
  });

  it('a move ticked as done though the player left by another exit is not grey; the empty block it leads to stays, grey', () => {
    wire(); queue('A', 'B');
    ls._movesNotTaken.add(originalOf(gs.getPath()[1]));
    expect(drawn()).toBe("Menu A [B: doesn't fit]");
    expect([gs.getDrawnPath().path.length, gs.getDrawnPath().grey]).toEqual([1, []]);
  });

  it('it is told when only the word changes', () => {
    wire(); queue('A', 'B');
    ls.eventBus.publish('loopState:queueUpdated', {});
    const before = told;
    ls.unfitEntries = () => new Map([[1, "doesn't fit"]]);
    ls.eventBus.publish('loopState:queueUpdated', {});
    ls.eventBus.publish('loopState:queueUpdated', {});
    expect(told).toBe(before + 1);
    ls.unfitEntries = () => new Map([[1, 'skipped']]);
    ls.eventBus.publish('loopState:queueUpdated', {});
    expect(told).toBe(before + 2);
  });
});

describe('whatever is queued and edited', () => {
  it.each([['plain', {}], ['a skipped menu', { start: 'A' }], ['levels', { levels: LEVELS }]])('%s: grey is what Loops says does not fit', (_name, options) => {
    let seed = 11, greyQueues = 0, wholeQueues = 0;
    const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    for (let run = 0; run < 200; run += 1) {
      wire(options);
      if (options.start) move('B', 'A');
      for (let i = 0; i < 9; i += 1) queue(rnd(3) ? ROOMS[1 + rnd(4)] : `.x${i}`);
      const edits = run % 4;
      for (let i = 0; i < edits; i += 1) {
        const { visits } = ls.queueBlocks(), v = visits[rnd(visits.length)];
        if (rnd(3)) { const part = ls.levels().partsOf(v.name)[0]; ls.setBlockExit(v.name, v.instance, `${part}>${ROOMS[1 + rnd(4)]}`); } else gs.removeMoveAt(rnd(gs.getPath().length));
      }
      const unfit = ls.unfitEntries(), { visits, indexToBlock } = ls.queueBlocks(), path = gs.getPath();
      const { rows: list, path: way, grey } = gs.getDrawnPath();
      const what = `run ${run}`;
      expect(grey, what).toEqual(path.filter((_, i) => unfit.has(i)));
      expect(way, what).toEqual(path.filter((_, i) => !unfit.has(i)));
      const keyOf = (r) => `${r.block.region}#${r.block.instance}`;
      const loopStart = options.start ?? 'Menu'; // one row is the room the way begins in, whatever its number, and no other says so
      expect(list.filter((r) => r.begins).map((r) => [r.region, r.entered, r.grey]), `${what}: the beginning`).toEqual([[loopStart, false, null]]);
      if (unfit.size === 0) { // the start and one row per move
        wholeQueues += 1;
        const moves = path.filter((e) => e.type === 'regionMove');
        // An empty block that no move leads into any more stays, grey.
        expect(list.filter((r) => r.grey && visits.find((v) => v.key === `${r.block.region}#${r.block.instance}`).actions.length > 0), what).toEqual([]);
        const own = list.filter((r) => !r.grey).filter((r, i, list) => i === 0 || r.entered || r.block.region !== list[i - 1].block.region); // two blocks in a row can be one stay
        expect(own.map((r) => [r.region, r.exitUsed, r.grey]), what).toEqual(moves.length === 0 ? [[path[0].sourceRegion, null, null]]
          : [[moves[0].sourceRegion, null, null], ...moves.map((e) => [e.destinationRegion, e.exitUsed, null])]);
        continue;
      }
      greyQueues += 1;
      // On the way by its own account: an entry of the block fits, or one that fits leads into it.
      const led = new Set(path.flatMap((e, i) => (unfit.has(i) || e.type !== 'regionMove' ? [] : visits.filter((v) => v.entrances.some((x) => x.index === i && !x.kept)).map((v) => v.key))));
      for (const v of visits) {
        const onWay = led.has(v.key) || [...indexToBlock].some(([i, b]) => b.key === v.key && !unfit.has(i));
        const mine = list.filter((r) => keyOf(r) === v.key);
        expect(mine.length, `${what}: ${v.key} is drawn`).toBeGreaterThan(0);
        expect(mine.every((r) => !r.grey === onWay), `${what}: ${v.key} is ${onWay ? 'not ' : ''}grey`).toBe(true);
        if (!options.levels) expect(mine, `${what}: ${v.key} is drawn once`).toHaveLength(1);
      }
      const known = visits.map((v) => v.key); // the start need not be one
      expect([...new Set(list.map(keyOf))].filter((k) => known.includes(k)), `${what}: the order of the Loops panel`).toEqual(known);
      const lastWay = way.at(-1), ends = list.filter((r) => r.wayEnd);
      expect(ends, `${what}: one end`).toHaveLength(1);
      const roomOf = (region) => ls.levels().keyOf(region); // in a level a check needs no step to its part
      if (lastWay) expect(roomOf(ends[0].region), `${what}: the end of the way`).toBe(roomOf(lastWay.destinationRegion ?? lastWay.sourceRegion));
      const wayRows = list.filter((r) => r.entered && way.some((e) => e.type === 'regionMove' && e.destinationRegion === r.region && e.instanceNumber === r.instance && e.exitUsed === r.exitUsed));
      expect(wayRows.map((r) => r.exitUsed).sort(), what).toEqual(way.filter((e) => e.type === 'regionMove').map((e) => e.exitUsed).sort());
      if (!options.levels) expect(list.filter((r) => r.leftBy && !r.leftBy.startsWith(`${r.region}>`)), `${what}: left by an exit of its own`).toEqual([]);
      // On the maps the way wins, and a room is grey only when a grey entry is in it or leads to it.
      const { rooms } = greyOf({ path: way, grey });
      const at = (entries) => new Set(entries.flatMap((e) => [e.sourceRegion, e.destinationRegion ?? e.sourceRegion]));
      expect(rooms, what).toEqual(at(grey).difference(at(way)));
    }
    expect(Math.min(greyQueues, wholeQueues)).toBeGreaterThan(40);
  });
});
