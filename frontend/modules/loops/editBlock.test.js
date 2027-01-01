/**
 * A click in a Loops block acts at that block (⚖ the maintainer 2026-12-28, 9b317dbc, b5f433af): `loopState.editBlock`, the ✕
 * (`removeEntry`) and the Explore that "Repeat" adds. Real GameState and LoopState; the timer, or the player, moves about.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameState } from '../gameState/state.js';
import { originalOf } from '../gameState/pathEntry.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { ALREADY_THROUGH, BOT_PLANS_ANEW, dialogs } from './askNewLoop.js';
import { setBotSender } from '../regionView/clickActions.js';
import { LoopState } from './loopState.js';
import { installRafShim, uninstallRafShim } from './testHarness.js';

const EXITS = { Menu: ['A', 'B'], A: ['B', 'D', 'Menu'], B: ['C', 'D', 'A'], C: ['D', 'A', 'B'], D: ['B', 'A', 'C'] };
let gs, ls, asked, answer, clock, spent;

/** `mode`: null for rooms without a game, which the timer plays. `levels`: as `levelBlocksOf` answers. */
function wire(mode = null, { levels = null, exits = EXITS } = {}) {
  [asked, answer, clock, spent] = [[], true, 1000, 0];
  const subs = new Map();
  const bus = { subscribe: (n, f) => { subs.set(n, [...(subs.get(n) ?? []), f]); return () => {}; }, publish: (n, d) => (subs.get(n) ?? []).forEach((f) => f(d)) };
  gs = new GameState(bus);
  ls = new LoopState();
  const api = { getState: () => gs };
  for (const f of ['getPath', 'getCurrentRegion', 'clearPath', 'removePathEntry', 'removeMoveAt', 'changeMoveAt', 'insertMoveAt', 'setWayOut', 'insertLocationCheckAt', 'insertCustomActionAt',
    'addCustomAction', 'addLocationCheck', 'updatePath', 'clearActionsAt']) api[f] = (...a) => gs[f](...a);
  const regions = new Map(Object.entries(exits).map(([name, to]) => [name, { name, exits: to.map((t) => ({ name: `to ${t}`, connected_region: t })), locations: [] }]));
  ls.setDependencies({ eventBus: bus, gameState: api,
    dispatcher: { publish: (n, d) => { if (n === 'user:regionMove') gs.setCurrentRegion(d.targetRegion, d); }, publishToNextModule: () => {} },
    stateManager: { getLatestStateSnapshot: () => ({ checkedLocations: [], inventory: {} }), getStaticData: () => ({ regions }), getStartRegions: () => ['Menu'] } });
  ls.costDataManager = { isLoaded: () => true, getRegionCost: () => 10, getLocationCost: () => 10, getRegionXpEffect: () => null, getRegionXpGainScale: () => 1 };
  ls._resolveLoopStartRegion = () => 'Menu';
  ls._rulesHash = () => 'h';
  if (levels) ls._levels = levels;
  substrateRegistry.clear();
  substrateRegistry.register({ id: 'game', label: 'Game', panelComponentType: 'p', loadRegionEvent: 'x', captureShape: 'coarse',
    loopSupport: { queueActions: ['regionMove', 'locationCheck', 'explore'], manual: true, record: true, playback: true } });
  centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getRegionInfo');
  centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', (r) => (mode && r !== 'Menu' ? { substrate: 'game', manaEnabled: true } : null));
  gs.setQueueStartRule({ start: () => 'Menu', drawn: () => ls.drawnWay(), levels: () => ls.levels(), inner: (e) => ls.isInnerMove(e) });
  gs.setStartRegions(['Menu']);
  gs.setCurrentRegion('Menu');
  gs.setLoopModeActive(true);
  gs.maxMana = gs.currentMana = 1e6;
  const deduct = gs.deductMana.bind(gs);
  gs.deductMana = (n, ...a) => { spent += n; return deduct(n, ...a); };
  ls.defaultBlockMode = mode ?? 'manual';
}

beforeEach(() => {
  installRafShim();
  for (const f of ['log', 'warn', 'info']) vi.spyOn(console, f).mockImplementation(() => {});
  vi.spyOn(dialogs, 'open').mockImplementation((text, onAnswer) => { asked.push(text); if (answer !== null) onAnswer(answer); return { close() {} }; });
});
afterEach(() => { ls?.stopProcessing(); substrateRegistry.clear(); uninstallRafShim(); vi.restoreAllMocks(); });

const queue = (...steps) => { for (const x of steps) x.startsWith('.') ? gs.addLocationCheck(x.slice(1), gs.getLastRegionInPath()) : gs.updatePath(x, `to ${x}`, gs.getLastRegionInPath()); };
const frame = (ms = 5) => { clock += ms; ls._processFrame(clock); };
const until = (done, ms) => { for (let i = 0; i < 20000 && ls.isProcessing && !done(); i += 1) frame(ms); expect(done()).toBe(true); };
const inRoom = (r) => () => gs.getCurrentRegion() === r;
const edit = (region, instance, what) => { let ok = 'not done'; ls.editBlock(region, instance, { part: region, ...what }, (x) => { ok = x; }); return ok; };
const nameOf = (e) => (e.type === 'regionMove' ? `>${e.destinationRegion}` : e.locationName ?? e.actionName);
/** Each entry as `block:entry`, a done one with *, one that doesn't fit in brackets, `<` where the queue stands. */
const shown = () => {
  const { indexToBlock } = ls.queueBlocks();
  const unfit = ls.unfitEntries();
  return ls.getActionQueue().map((a, i) => {
    const text = `${indexToBlock.get(i).key}:${nameOf(a)}${a.completed ? '*' : ''}${i === ls.currentActionIndex ? '<' : ''}`;
    return unfit.has(i) ? `(${text})` : text;
  }).join(' ');
};

describe('where a click acts', () => {
  beforeEach(() => { wire(); queue('A', 'B', '.b1', 'C', 'D'); });

  it('a check and an Explore: into the block, before its way out', () => {
    expect(edit('B', 1, { location: 'x' })).toBe(true);
    expect(edit('A', 1, { action: 'explore' })).toBe(true);
    expect(shown()).toBe('Menu#1:>A< A#1:explore A#1:>B B#1:b1 B#1:x B#1:>C C#1:>D');
  });

  it('an exit: it replaces the way out, and what stands behind it waits; the old one again, and all fits', () => {
    expect(edit('A', 1, { exit: 'to D' })).toBe(true);
    expect(shown()).toBe('Menu#1:>A< A#1:>D (B#1:b1) (B#1:>C) (C#1:>D)');
    expect(edit('A', 1, { exit: 'to B' })).toBe(true);
    expect(shown()).toBe('Menu#1:>A< A#1:>B B#1:b1 B#1:>C C#1:>D');
  });

  it('an exit to the room where the queue ends, or that is the way out already', () => {
    edit('B', 1, { exit: 'to D' });
    expect(gs.getPath()[3]).toMatchObject({ sourceRegion: 'B', destinationRegion: 'D' });
    expect(ls.visitBehind('B', 1)).toBe(gs.getPath()[3].instanceNumber);
    const before = gs.getPath();
    expect(edit('B', 1, { exit: 'to D' })).toBe(true);
    expect(gs.getPath()).toEqual(before);
  });

  it('a block without a way out gets one; the start block; an empty queue', () => {
    edit('D', 1, { exit: 'to A' });
    edit('Menu', 1, { location: 'm' });
    expect(shown()).toBe('Menu#1:m< Menu#1:>A A#1:>B B#1:b1 B#1:>C C#1:>D D#1:>A');
    for (const [what, is] of [[{ exit: 'to A' }, 'Menu#1:>A<'], [{ location: 'm' }, 'Menu#1:m<'], [{ action: 'explore' }, 'Menu#1:explore<']]) {
      wire();
      expect(edit('Menu', 1, what)).toBe(true);
      expect(shown()).toBe(is);
    }
  });

  it('the start block while nothing in the queue happens there: its exit leads into the queue again', () => {
    ls.removeEntry(0);
    expect(shown()).toBe('(A#1:>B<) (B#1:b1) (B#1:>C) (C#1:>D)');
    edit('Menu', 1, { exit: 'to A' });
    expect([shown(), asked, gs.loopResetCount]).toEqual(['Menu#1:>A< A#1:>B B#1:b1 B#1:>C C#1:>D', [], 0]);
  });

  it('a grey block and a played one of the same room: each click acts in its own', () => {
    const move = (from, to) => ({ type: 'regionMove', sourceRegion: from, destinationRegion: to, exitUsed: `to ${to}`, instanceNumber: 1 });
    gs.setPath([move('Menu', 'A'), { ...move('B', 'C'), sourceInstance: 1 }, move('A', 'B'), move('B', 'D')]);
    expect(shown()).toBe('Menu#1:>A< (B#1:>C) A#2:>B B#2:>D');
    edit('B', 2, { location: 'x' });
    edit('B', 2, { exit: 'to A' });
    expect(shown()).toBe('Menu#1:>A< (B#1:>C) A#2:>B B#2:x B#2:>A');
    edit('B', 1, { location: 'y' });
    expect(shown()).toBe('Menu#1:>A< (B#1:y) (B#1:>C) A#2:>B B#2:x B#2:>A');
  });

  it('a grey block: behind its entries, and grey with them', () => {
    edit('A', 1, { exit: 'to D' });
    edit('B', 1, { location: 'x' });
    expect(shown()).toBe('Menu#1:>A< A#1:>D (B#1:b1) (B#1:x) (B#1:>C) (C#1:>D)');
    edit('B', 1, { exit: 'to A' });
    expect(shown()).toBe('Menu#1:>A< A#1:>D (B#1:b1) (B#1:x) (B#1:>A) (C#1:>D)');
  });

  it('the queue has ended, and its last block gets a way out: that is what it stands at', () => {
    ls.startProcessing();
    until(() => ls.getActionQueue().every((a) => a.completed), 1000);
    expect(edit('D', 1, { exit: 'to A' })).toBe(true);
    expect([ls.currentActionIndex, ls.getActionQueue()[5].completed]).toEqual([5, false]);
  });

  it('a block that is not there: nothing', () => {
    const before = gs.getPath();
    expect(edit('B', 7, { location: 'x' })).toBe(false);
    expect(gs.getPath()).toEqual(before);
  });
});

it('⛓ whatever is clicked: it is in the clicked block, no other entry moved, and nobody is asked before a loop has begun', () => {
  let seed = 11;
  const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  let edits = 0, grey = 0, joined = 0;
  for (let run = 0; run < 150; run += 1) {
    wire();
    for (let i = 0; i < 6; i += 1) { const from = gs.getLastRegionInPath(); if (rnd(2)) queue(`.q${i}`); queue(EXITS[from][rnd(EXITS[from].length)]); }
    for (let step = 0; step < 12; step += 1) {
      const was = ls.queueBlocks();
      const { name, instance, key, actions } = was.visits[rnd(was.visits.length)];
      const before = gs.getPath().map(originalOf);
      const kind = rnd(3);
      edits += 1;
      const to = EXITS[name][rnd(EXITS[name].length)];
      const why = `run ${run}, step ${step}: ${['check', 'explore', `exit to ${to}`][kind]} in ${key}, ${shown()}`;
      expect(edit(name, instance, [{ location: `x${step}` }, { action: 'explore' }, { exit: `to ${to}` }][kind]), why).toBe(true);
      expect(asked, why).toEqual([]);
      const after = gs.getPath().map(originalOf);
      expect(after.filter((e) => before.includes(e)), why).toEqual(before);
      const added = after.filter((e) => !before.includes(e));
      expect(added.length, why).toBeLessThanOrEqual(1);
      const blocks = ls.queueBlocks();
      const at = after.indexOf(added[0]);
      const lands = blocks.indexToBlock.get(at)?.key ?? key;
      // A grey block without entries, of the room where the way ends just then: what is put in fits, so it is played there.
      if (lands !== key) {
        expect([actions.length, was.byKey.get(key).entrances.some((e) => was.fitting.has(e.index)), lands.split('#')[0], blocks.fitting.has(at)], why).toEqual([0, false, name, true]);
        if (kind === 2) expect(added[0].destinationRegion, why).toBe(to);
        joined += 1;
        continue;
      }
      if (kind < 2) {
        expect(added.length, why).toBe(1);
        const others = blocks.byKey.get(key).actions.map((a) => a.index).filter((i) => i !== at);
        if (others.some((i) => blocks.fitting.has(i))) expect(blocks.fitting.has(at), why).toBe(true); // it is played when the block is
        if (!blocks.fitting.has(at)) grey += 1;
      } else {
        const out = blocks.byKey.get(key).actions.filter((a) => a.pathEntry.type === 'regionMove');
        expect(out.some((a) => a.pathEntry.destinationRegion === to), why).toBe(true);
        if (out.some((a) => blocks.fitting.has(a.index))) expect(out.find((a) => blocks.fitting.has(a.index)).pathEntry.destinationRegion, why).toBe(to);
      }
    }
  }
  expect([edits, grey > 100, joined < 20]).toEqual([1800, true, true]);
});

describe('a block the queue has been through', () => {
  beforeEach(() => { wire(); queue('A', 'B', '.b1', 'C', 'D'); ls.startProcessing(); until(inRoom('C')); });

  it.each([
    ['a check', { location: 'x' }, 'Menu#1:>A< A#1:>B B#1:b1 B#1:x B#1:>C C#1:>D', true],
    ['an Explore', { action: 'explore' }, 'Menu#1:>A< A#1:>B B#1:b1 B#1:explore B#1:>C C#1:>D', true],
    ['its exit, a move that was made', { exit: 'to D' }, 'Menu#1:>A< A#1:>B B#1:b1 B#1:>D (C#1:>D)', false],
  ])('%s: asked, then one new loop, which runs', (_what, what, is, through) => {
    const loops = gs.loopResetCount;
    expect(edit('B', 1, what)).toBe(true);
    expect(asked).toEqual([expect.stringMatching(through ? new RegExp(`^${ALREADY_THROUGH}`) : /^This changes a move that brought you here/)]);
    expect([gs.loopResetCount - loops, gs.getCurrentRegion(), ls.isProcessing, shown()]).toEqual([1, 'Menu', true, is]);
  });

  it('the question says that the Playback Bot plans the queue anew, only while it plays loops', () => {
    answer = false;
    const told = (sender) => { setBotSender(sender); edit('B', 1, { location: 'x' }); edit('B', 1, { exit: 'to D' }); ls.removeEntry(2); return asked.splice(0).map((q) => q.includes(BOT_PLANS_ANEW)); };
    try {
      expect(told({ playsLoops: () => true })).toEqual([true, true, true]);
      for (const without of [{ playsLoops: () => false }, {}, null]) expect(told(without)).toEqual([false, false, false]);
    } finally { setBotSender(null); }
  });

  it('No: nothing', () => {
    answer = false;
    const before = [shown(), gs.loopResetCount];
    for (const what of [{ location: 'x' }, { exit: 'to D' }]) expect(edit('B', 1, what)).toBe('not done');
    ls.removeEntry(2);
    expect(asked).toHaveLength(3);
    expect([shown(), gs.loopResetCount]).toEqual(before);
  });

  it('✕ there asks for every entry; a later block, and the one being played, do not', () => {
    ls.removeEntry(2);
    expect([asked.length, gs.getCurrentRegion(), shown()]).toEqual([1, 'Menu', 'Menu#1:>A< A#1:>B B#1:>C C#1:>D']);
    until(inRoom('C'));
    edit('C', 1, { location: 'x' });
    edit('D', 1, { location: 'y' });
    ls.removeEntry(6);
    expect([asked.length, gs.getCurrentRegion()]).toEqual([1, 'C']);
  });

  it('"Use" of a saved queue there asks, whether it changes the exit or not; in the block being played it does not', () => {
    const saved = { queues: [{ recordedAt: 1, exit: null }, { recordedAt: 2, exit: { name: 'to D' } }] };
    vi.spyOn(ls, 'savedQueuesOf').mockReturnValue(saved);
    const use = vi.spyOn(ls, 'useSavedQueue').mockImplementation(() => {});
    edit('C', 1, { queue: 1 });
    expect([asked.length, use.mock.calls.length]).toEqual([0, 1]);
    edit('B', 1, { queue: 1 });
    expect([asked.length, asked[0].startsWith(ALREADY_THROUGH), gs.getCurrentRegion()]).toEqual([1, true, 'Menu']);
    until(inRoom('C'));
    edit('B', 1, { queue: 2 });
    expect([asked.length, asked[1].startsWith('This changes a move'), gs.getCurrentRegion(), use.mock.calls.at(-1)]).toEqual([2, true, 'Menu', ['B', 1, 2]]);
  });

  it('the question says by which exit the block is left then, where the exit has a name of that kind', () => {
    answer = false;
    const named = vi.spyOn(ls, 'exitLabel').mockImplementation(({ sourceRegion, name, to }) => `${to} (door of ${sourceRegion}, ${name})`);
    edit('B', 1, { exit: 'to D' });
    named.mockReturnValue(null);
    edit('B', 1, { exit: 'to A' });
    expect(asked.map((q) => /This block will then be left by .*?\./.exec(q)?.[0] ?? null)).toEqual(['This block will then be left by D (door of B, to D).', null]);
  });

  it('the exit it has already: nothing, not asked', () => {
    expect(edit('B', 1, { exit: 'to C' })).toBe(true);
    expect([asked, gs.getCurrentRegion()]).toEqual([[], 'C']);
  });

  it('a paused queue stays paused in the new loop', () => {
    ls.setPaused(true);
    edit('B', 1, { location: 'x' });
    expect([asked.length, ls.isPaused, ls.isProcessing, gs.getCurrentRegion()]).toEqual([1, true, false, 'Menu']);
  });

  it('an ended queue: its last block is not behind, the others are', () => {
    until(() => ls._queueCompleted);
    edit('D', 1, { location: 'x' });
    expect(asked).toEqual([]);
    edit('C', 1, { location: 'y' });
    expect([asked.length, gs.getCurrentRegion()]).toEqual([1, 'Menu']);
  });

  it('an ended queue whose last entry is a move: the block that it left is behind', () => {
    until(() => ls._queueCompleted);
    edit('C', 1, { location: 'y' });
    expect([asked.length, gs.getCurrentRegion()]).toEqual([1, 'Menu']);
  });

  it.each([
    ['its way out is gone', () => gs.removeMoveAt(3)],
    ['it has another way out in front', () => gs.insertMoveAt(3, { sourceRegion: 'B', sourceInstance: 1 }, { destinationRegion: 'A', exitUsed: 'to A' })],
  ])('the queue was edited while the question is open, %s: the answer does nothing', (_what, change) => {
    let say;
    dialogs.open.mockImplementation((_t, onAnswer) => { say = onAnswer; return { close() {} }; });
    edit('B', 1, { location: 'x' });
    change();
    const before = [shown(), gs.loopResetCount];
    say(true);
    expect([shown(), gs.loopResetCount]).toEqual(before);
  });
});

describe('the block being played, with only its way out left', () => {
  const progress = () => ls.getActionQueue().find((a) => a.type === 'regionMove' && a.sourceRegion === 'B').progress;

  it.each([['at normal speed', false], ['paused', true]])('%s: the new check has its turn, the move goes on where it was, and each is paid once', (_w, paused) => {
    const pays = (click) => {
      wire(); queue('A', 'B', 'C', 'D');
      ls.startProcessing(); until(inRoom('B')); until(() => progress() > 20);
      const [was, price] = [progress(), ls.actionQueueManager.getStartedPrice(2)];
      if (click) {
        if (paused) ls.setPaused(true);
        edit('B', 1, { location: 'x' });
        expect([asked, shown(), progress(), ls.actionQueueManager.getStartedPrice(3)]).toEqual([[], 'Menu#1:>A* A#1:>B* B#1:x< B#1:>C C#1:>D', was, price]);
        if (paused) ls.setPaused(false);
      }
      until(() => ls._queueCompleted);
      expect(gs.loopResetCount).toBe(0);
      return spent;
    };
    const [plain, more] = [pays(false), pays(true)];
    const check = ls._calculateActionCost({ type: 'locationCheck', sourceRegion: 'B', locationName: 'x' });
    expect(more - plain).toBeGreaterThan(0);
    expect(more - plain).toBeLessThanOrEqual(10.0001);
    expect(check).toBeGreaterThan(0);
  });

  it('its exit changes while the move is under way: the player goes out by the new one', () => {
    wire(); queue('A', 'B', 'C', 'D');
    ls.startProcessing(); until(inRoom('B')); until(() => progress() > 20);
    edit('B', 1, { exit: 'to A' });
    expect(asked).toEqual([]);
    until(() => gs.getCurrentRegion() !== 'B');
    expect(gs.getCurrentRegion()).toBe('A');
  });

  it('played by hand: the queue stands at the new check, the room stays the player\'s, nothing is paid', () => {
    wire('manual'); queue('A', 'B', 'C', 'D');
    ls.startProcessing(); for (let i = 0; i < 50 && ls.isProcessing; i += 1) frame();
    gs.setCurrentRegion('B', { exitName: 'to B' });
    for (let i = 0; i < 50 && ls.isProcessing; i += 1) frame();
    expect(ls.isPlayedByHand()).toBe(true);
    const paid = spent;
    edit('B', 1, { location: 'x' });
    expect([asked, shown(), ls.isPlayedByHand(), gs.getCurrentRegion(), spent]).toEqual([[], 'Menu#1:>A* A#1:>B* B#1:x< B#1:>C C#1:>D', true, 'B', paid]);
    gs.setCurrentRegion('C', { exitName: 'to C' });
    expect(ls.getActionQueue()[ls.currentActionIndex].sourceRegion).toBe('C');
  });

  it('left by hand for a room off the way: the block still has its turn', () => {
    wire('manual'); queue('A', 'B', 'C');
    ls.startProcessing(); for (let i = 0; i < 50 && ls.isProcessing; i += 1) frame();
    gs.setCurrentRegion('D', { exitName: 'to D' });
    expect(ls._offQueue).not.toBeNull();
    edit('A', 1, { location: 'x' });
    expect(asked).toEqual([]);
    gs.setCurrentRegion('A', { exitName: 'to A' });
    expect(shown()).toBe('Menu#1:>A* A#1:x< A#1:>B B#1:>C');
  });
});

it('Repeat adds the next Explore to the block whose Explore just ended, before its way out', () => {
  wire(); queue('A');
  gs.addCustomAction('explore', { regionName: 'A' });
  queue('B', 'C');
  ls.setRepeatExplore('A', true);
  ls.startProcessing();
  until(() => gs.getPath().length > 4);
  expect(shown()).toBe('Menu#1:>A* A#1:explore* A#1:explore< A#1:>B B#1:>C');
  ls.setRepeatExplore('A', false);
  until(() => ls._queueCompleted);
  expect([gs.getCurrentRegion(), gs.getPath().length]).toEqual(['C', 5]);
});

it('Repeat adds none when that Explore took the player out of the block to where no entry fits', () => {
  wire(); queue('A');
  gs.addCustomAction('explore', { regionName: 'A' });
  queue('B', 'C');
  ls.setRepeatExplore('A', true);
  ls.eventBus.subscribe('loopState:actionCompleted', ({ action }) => { if (action.actionName === 'explore') gs.setCurrentRegion('D', { exitName: 'to D' }); });
  ls.startProcessing();
  until(() => gs.getCurrentRegion() === 'D');
  expect([ls.isOffQueue(), gs.getPath().filter((e) => e.actionName === 'explore').length, gs.getPath().length]).toEqual([true, 1, 4]);
});

describe('a level of two parts, A and A2', () => {
  const PARTS = ['A', 'A2'];
  const levels = { groups: new Map([['L', PARTS]]), keyOf: (n) => (PARTS.includes(n) ? 'L' : n), poolKeyOf: (n) => (PARTS.includes(n) ? 'L' : n),
    partsOf: (k) => (k === 'L' ? PARTS : [k]), endsBlock: () => false, leadsTo: () => null, startsIn: (e) => e.sourceRegion };
  const exits = { Menu: ['A', 'B'], A: ['A2', 'B'], A2: ['A', 'D'], B: ['A', 'D'], D: ['B'] };
  beforeEach(() => { wire(null, { levels, exits }); queue('A', 'B', 'D'); });

  it('an exit to the other part is no way out and changes nothing; one that leads out, from whichever part, replaces the way out', () => {
    const before = shown();
    expect(edit('L', 1, { exit: 'to A2', part: 'A' })).toBe(false);
    expect(shown()).toBe(before);
    expect(edit('L', 1, { exit: 'to D', part: 'A2' })).toBe(true);
    expect(shown()).toBe('Menu#1:>A< L#1:>D (B#1:>D)');
  });

  it('a check in either part is in the level\'s block, also in a grey one that was not entered by that part', () => {
    edit('L', 1, { location: 'x', part: 'A2' });
    expect(shown()).toBe('Menu#1:>A< L#1:x L#1:>B B#1:>D');
    edit('Menu', 1, { exit: 'to B', part: 'Menu' });
    edit('L', 1, { location: 'y', part: 'A2' });
    expect(ls.queueBlocks().visits.filter((v) => v.name === 'L').map((v) => v.key)).toEqual(['L#1']);
    expect(shown()).toContain('(L#1:y)');
  });

  it('... and in front of all it has', () => {
    edit('Menu', 1, { exit: 'to B', part: 'Menu' });
    edit('L', 1, { location: 'y', part: 'A2' });
    expect(shown()).toBe('Menu#1:>B< (L#1:y) (L#1:>B) B#1:>D');
  });
});

it('outside Loop mode a click adds at the end, as before', () => {
  wire();
  gs.setLoopModeActive(false);
  queue('A', 'B', 'C');
  edit('A', 1, { location: 'x' });
  expect(gs.getPath().at(-1)).toMatchObject({ locationName: 'x', sourceRegion: 'A' });
});

describe('an edit while the queue plays: marks and cursor stay with their steps', () => {
  const at = () => [ls.getActionQueue().map((a) => `${nameOf(a)}${a.completed ? '*' : ''}`).join(' '), nameOf(ls.getActionQueue()[ls.currentActionIndex])];
  const nearly = () => ls.currentActionIndex === 3 && ls.getActionQueue()[3].progress > 20;

  it('a done check in front of the one under way is taken out, and nothing starts again', () => {
    wire(); queue('A', '.a1', '.a2', '.a3', 'B');
    ls.startProcessing(); until(nearly);
    const [progress, before] = [ls.getActionQueue()[3].progress, spent];
    gs.removePathEntry(1);
    expect(at()).toEqual(['>A* a2* a3 >B', 'a3']);
    expect(ls.getActionQueue()[2].progress).toBe(progress);
    until(() => ls._queueCompleted);
    expect(spent - before).toBeCloseTo(20 - progress / 10, 6); // the rest of a3, and the move
  });

  it('what the player did in a room takes over the marks at its places, and keeps them through the next edit', () => {
    wire(); queue('A', '.a1', '.a2', '.a3', 'B');
    ls.startProcessing(); until(nearly);
    ls.stopProcessing();
    ls._applyCoarseReplacement('A', 1, { actions: ['r1', 'r2', 'r3'].map((locationName) => ({ type: 'locationCheck', locationName })) });
    expect(at()).toEqual(['>A* r1* r2* r3 >B', 'r3']);
    gs.removePathEntry(1);
    expect(at()).toEqual(['>A* r2* r3 >B', 'r3']);
  });
});

describe('⚠ a FAULT, kept as it is until the queue is a list of blocks', () => {
  it('the queue became empty, and the done mark of its last entry lands on the next one that is added: it is passed over', () => {
    wire(); queue('.x');
    ls.startProcessing(); until(() => ls._queueCompleted);
    ls.removeEntry(0);
    queue('.y', '.z');
    expect(ls.getActionQueue().map((a) => a.completed)).toEqual([true, false]);
    spent = 0;
    ls.resumeProcessing(); until(() => ls._queueCompleted);
    expect(spent).toBeCloseTo(10, 6); // z alone
  });
});

it('⚖ the maintainer 2026-12-30, 986eaa73: an exit that nobody can walk to is not queued by a click, and nothing is asked', () => {
  wire('manual');
  queue('A', 'B', 'C');
  const support = substrateRegistry.get('game').loopSupport, path = JSON.stringify(gs.getPath()), done = vi.fn();
  vi.spyOn(substrateRegistry, 'get').mockReturnValue({ label: 'Game', loopSupport: { ...support, exitShut: (_, { exitUsed }) => (exitUsed === 'to D' ? 'shut' : null) } });
  centralRegistry.registerPublicFunction('procgenPlayer', 'getWarehouse', () => new Map([['B', { substrate: 'game', world: {} }]]));
  try {
    ls.editBlock('B', 1, { exit: 'to D', part: 'B' }, done);
    expect([done.mock.calls, JSON.stringify(gs.getPath()), asked]).toEqual([[[false]], path, []]);
    ls.editBlock('B', 1, { exit: 'to A', part: 'B' }, done);
    expect([done.mock.calls.at(-1), gs.getPath().some((e) => e.sourceRegion === 'B' && e.exitUsed === 'to A')]).toEqual([[true], true]);
  } finally { centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getWarehouse'); }
});
