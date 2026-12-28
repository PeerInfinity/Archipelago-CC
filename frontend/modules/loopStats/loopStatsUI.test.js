/**
 * The Loop Stats panel over a small stand-in for its elements: when it draws, and which numbers of the last loop it shows.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import loopState from '../loops/loopStateSingleton.js';
import { LoopStatsUI } from './loopStatsUI.js';
import { queueAnalyzer } from './queueAnalyzer.js';
import { setNameGate } from '../discovery/nameGate.js';
import discoveryState from '../discovery/singleton.js';
import * as discovery from '../discovery/index.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { placeEntries, sameBefore } from './statsRows.js';

const go = (from, to, more = {}) => ({ type: 'regionMove', sourceRegion: from, destinationRegion: to, exitUsed: `${from}-${to}`, ...more });
const asQueue = (path) => path.map((e, i) => ({ progress: 0, completed: false, ...e, pathIndex: i, id: `action-${i}` }));
vi.mock('../discovery/index.js', async (real) => ({ ...await real(), getDiscoverySettings: vi.fn(() => ({ enableDiscoveryMode: false })) }));

const text = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
let queue, parts;

/** The panel, made as GoldenLayout makes it. */
const open = () => new LoopStatsUI({ element: { appendChild() {} }, on() {} }, {});
const list = () => text(parts['#loop-stats-list'].innerHTML);
const summary = () => ['#loop-stats-total-cost', '#loop-stats-final-mana'].map((q) => text(parts[q].textContent ?? parts[q].innerHTML));

beforeEach(() => {
  parts = {};
  const part = () => ({ addEventListener(name, f) { this[name] = f; }, querySelectorAll: () => [] });
  vi.stubGlobal('document', { createElement: () => ({ style: {}, classList: { add() {} }, querySelectorAll: () => [], querySelector: (q) => (parts[q] ??= part()) }) });
  vi.stubGlobal('window', {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(loopState, 'getActionQueue').mockImplementation(() => queue);
  vi.spyOn(loopState, 'unfitEntries').mockImplementation(() => new Map());
  loopState.maxMana = 100;
  loopState.actionQueueManager = { getEntries: () => [] };
  queueAnalyzer.clearCache();
  queue = asQueue([go('A', 'B'), go('B', 'C')]);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); delete loopState.maxMana; loopState.actionQueueManager = null; queueAnalyzer.clearCache(); setNameGate(null); substrateRegistry.clear(); });

it('opened after the queue was built, it shows the queue and its sums at once', () => {
  open();
  expect(list()).toContain('Move: B via A-B');
  expect(list()).toContain('Move: C via B-C');
  const { totalCost, finalMana } = queueAnalyzer.currentAnalysis;
  expect(totalCost).toBeGreaterThan(0);
  expect(summary()).toEqual([totalCost.toFixed(1), `${finalMana.toFixed(1)} / 100.0`]);
});

it('made before Loops has its game state, as in the page\'s first layout, it waits', () => {
  loopState.actionQueueManager = null;
  const drawn = vi.spyOn(LoopStatsUI.prototype, '_renderPanel');
  open();
  expect(drawn).not.toHaveBeenCalled();
});

it('opened in the middle of a loop, it does not keep those numbers as the start of the loop', () => {
  queue[0].completed = true;
  const ui = open();
  expect(list()).toContain('Move: C via B-C');
  queue[0].completed = false;
  ui._handleLoopReset();
  expect(queueAnalyzer.previousAnalysis).toBeNull();
  ui._handleLoopReset();
  expect(queueAnalyzer.previousAnalysis.entries).toHaveLength(2);
});

it('a name with signs of HTML in it stays text', () => {
  queue = asQueue([go('A', 'B "<b>x</b>'), go('B', 'C')]);
  open();
  const html = parts['#loop-stats-list'].innerHTML;
  expect(html).not.toContain('<b>');
  expect(html).toContain('title="Move: B &#34;&#60;b&#62;x&#60;/b&#62; via');
});

describe('Prev is the number of the same action', () => {
  /** The panel, two loops into `queue`; then the queue is changed to `path`. Each row's text without its numbers, and its Prev. */
  const afterChange = (path) => {
    const ui = open();
    ui._handleLoopReset();
    ui._handleLoopReset();
    queue = asQueue(path);
    ui._handleQueueUpdated({});
    return [...parts['#loop-stats-list'].innerHTML.matchAll(/title="([^"]*)"[^]*?loop-stats-prev[^>]*>([^<]*)</g)].map((m) => [m[1], m[2] !== '—']);
  };
  const [ab, bc] = [go('A', 'B'), go('B', 'C')];

  it('the same queue: each row has one', () => expect(afterChange([ab, bc])).toEqual([['Move: B via A-B', true], ['Move: C via B-C', true]]));
  it('an entry added at the end leaves the others theirs', () => {
    expect(afterChange([ab, bc, go('C', 'A')]).map(([, has]) => has)).toEqual([true, true, false]);
  });
  it('an entry put in at the front takes them away: another action stood at each place', () => {
    const explore = { type: 'customAction', actionName: 'explore', sourceRegion: 'A' };
    expect(afterChange([explore, ab, bc]).map(([, has]) => has)).toEqual([false, false, false]);
  });
  it('another exit to the same room is another action', () => {
    expect(afterChange([ab, { ...bc, exitUsed: 'ladder' }]).map(([, has]) => has)).toEqual([true, false]);
  });
  it('the same action in the same place, but on another visit of the room', () => {
    const visit = (instance) => [{ key: 'A#1', actions: [{ index: 0 }] }, { key: `B#${instance}`, actions: [{ index: 1 }] }];
    const blocks = vi.spyOn(loopState, 'taggedBlocks').mockImplementation(() => visit(1));
    expect(afterChange([ab, bc]).map(([, has]) => has)).toEqual([true, true]);
    const ui = open();
    ui._handleLoopReset();
    ui._handleLoopReset();
    blocks.mockImplementation(() => visit(2));
    ui._handleQueueUpdated({});
    expect(parts['#loop-stats-list'].innerHTML.match(/loop-stats-prev[^>]*>([^<]*)</g).map((m) => m.endsWith('>—<'))).toEqual([false, true]);
  });
  it('a name that is told only now is still the same action', () => {
    const [entry] = placeEntries({ entries: [{ index: 0, description: 'Move: B' }] }, queue, loopState).entries;
    const [before] = placeEntries({ entries: [{ index: 0, description: 'Move: ???' }] }, queue, loopState).entries;
    expect(sameBefore(entry, { entries: [before] })).toBe(before);
  });
});

/** A line of the list: its text, its two numbers and its classes. */
const allLines = () => [...parts['#loop-stats-list'].innerHTML.matchAll(/<div class="(loop-stats-(?:row|room)[^"]*)"[^]*?<\/div>/g)].map(([html, classes]) => {
  const cell = (name) => text(html.match(new RegExp(`loop-stats-${name}[^>]*>([^]*?)</span>(?=\\s*(?:<span class="loop-stats-(?:prev|curr)|</div>))`))?.[1] ?? '');
  return { text: classes.includes('loop-stats-room') ? text(html) : cell('action').replace(/^[▸▾] /, ''), prev: cell('prev'), curr: cell('curr'), is: classes.split(' ').filter((c) => c && !['loop-stats-row'].includes(c)).join(' ') };
});
const lines = () => allLines().filter((l) => l.is !== 'loop-stats-room');

describe('a room that plays a measured saved queue', () => {
  const A = { recordedAt: 7, substrate: 'game', exit: { sourceRegion: 'A', name: 'A-B', to: 'B' }, annotations: { mana: { net: -30.5, min: -40 }, items: { 'game/gold': { net: -10, min: -10 }, 'game/herb': { net: 2, min: -3 } } } };
  const check = (room, more = {}) => ({ type: 'locationCheck', locationName: 'chest', sourceRegion: room, ...more });
  let played, ui;
  /** Rooms in the order of the queue, from `[name, number of entries]`; `played`: name → the saved queue it plays. */
  const rooms = (...sizes) => {
    let index = 0;
    const seen = {};
    const visits = sizes.map(([name, n]) => { const instance = seen[name] = (seen[name] ?? 0) + 1; return { key: `${name}#${instance}`, name, instance, actions: Array.from({ length: n }, () => ({ index: index++ })) }; });
    vi.spyOn(loopState, 'taggedBlocks').mockImplementation(() => visits.map((v) => ({ ...v, actions: v.actions.map((a) => ({ ...a, pathEntry: queue[a.index] })) })));
    vi.spyOn(loopState, 'savedQueuesOf').mockImplementation((name) => ({ played: played[name] ?? null, planned: null }));
    vi.spyOn(loopState, 'recordedVisits').mockImplementation(() => {
      const nets = new Map(visits.flatMap((v) => { const mana = played[v.name]?.annotations?.mana; const one = mana && { net: mana.net }; return one ? v.actions.map((a) => [a.index, one]) : []; }));
      return (action) => nets.get(action?.pathIndex) ?? null;
    });
  };
  beforeEach(() => {
    substrateRegistry.register({ id: 'game', label: 'A Game', panelComponentType: 'p', loadRegionEvent: 'x', savedQueue: { itemNames: { herb: 'healing herb' } } });
    vi.spyOn(loopState, 'exitsOfBlock').mockImplementation(() => [{ sourceRegion: 'A', name: 'A-B', to: 'B' }]);
    vi.spyOn(loopState, 'getBlockMode').mockImplementation(() => 'playback');
    played = { A };
    queue = asQueue([check('A'), go('A', 'B'), go('B', 'C')]);
    rooms(['A', 2], ['B', 1]);
    ui = open();
    ui.showManaCost = true;
    ui._renderPanel();
  });

  it('is one row with what it really cost and what else it changes, and the rows add up to the total', () => {
    const [saved, other] = lines();
    const price = Number(other.curr.split(' / ')[0]);
    expect(lines().map((l) => l.text)).toEqual(['Saved queue, leaves to B A Game: gold −10, healing herb +2 needs 3', 'Move: C via B-C']);
    expect(saved.curr).toBe('30.5 / 69.5');
    expect(summary()[0]).toBe((30.5 + price).toFixed(1));
  });
  it('is red and says what it needs, when the mana expected at its start is less', () => {
    expect([lines()[0].is, lines()[0].text]).toEqual(['loop-stats-saved', expect.not.stringContaining('leaves to B needs')]);
    loopState.maxMana = 40; // it needs 40 to begin with, and 9.5 would be left
    ui._renderPanel();
    expect([lines()[0].is, lines()[0].curr]).toEqual(['loop-stats-saved insufficient-mana', '30.5 / 9.5']);
    expect(lines()[0].text).toMatch(/^Saved queue, leaves to B needs 40 A Game/);
    loopState.maxMana = 40.5;
    ui._renderPanel();
    expect(lines()[0].is).toBe('loop-stats-saved');
  });
  it('"Show extra lines" off: no lines under it, and it stays red', () => {
    loopState.maxMana = 40;
    ui._renderPanel();
    parts['#loop-stats-show-extra'].change({ target: { checked: false } });
    expect(lines()[0]).toMatchObject({ text: 'Saved queue, leaves to B', is: 'loop-stats-saved insufficient-mana' });
  });
  it('an item that is missing does not make it red', () => {
    vi.spyOn(loopState, 'expectedAtBlock').mockImplementation(() => ({ mana: 100, itemCount: () => 0 }));
    ui._renderPanel();
    expect([lines()[0].is, lines()[0].text]).toEqual(['loop-stats-saved', expect.not.stringContaining('leaves to B needs')]);
  });
  it('one that ends in the room says so', () => {
    played.A = { ...A, exit: null };
    ui._renderPanel();
    expect(lines()[0].text).toMatch(/^Saved queue, ends in this room/);
  });
  it('never measured: its entries, with the usual prices', () => {
    played.A = { ...A, annotations: null };
    ui._renderPanel();
    expect(lines().map((l) => l.text)).toEqual(['Check: chest', 'Move: B via A-B', 'Move: C via B-C']);
  });
  it('Prev is what the same saved queue did there in the last loop; another one has none', () => {
    ui._handleLoopReset();
    ui._handleLoopReset();
    expect(lines()[0].prev).toBe('30.5 / 69.5');
    played.A = { ...A, recordedAt: 8 };
    ui._renderPanel();
    expect(lines().map((l) => l.prev === '—')).toEqual([true, false]);
    played.A = { ...A, annotations: null };
    ui._renderPanel();
    expect(lines().map((l) => l.prev === '—')).toEqual([true, true, false]);
  });
  it('is faded once all of it is done, and marked while an entry of it runs', () => {
    queue = queue.map((a, i) => ({ ...a, completed: i === 0 }));
    ui._renderPanel();
    expect(lines()[0].is).toBe('loop-stats-saved');
    const runs = vi.spyOn(loopState, 'underWayIndex').mockReturnValue(1);
    ui._renderPanel();
    expect(lines()[0].is).toBe('loop-stats-saved in-progress');
    runs.mockReturnValue(null);
    ui._renderPanel();
    expect(lines()[0].is).toBe('loop-stats-saved');
    queue = queue.map((a, i) => ({ ...a, completed: i <= 1 }));
    for (const at of [1, 2]) { // the queue moves on a little after its entry is done
      runs.mockReturnValue(at);
      ui._renderPanel();
      expect(lines()[0].is).toBe('loop-stats-saved completed');
    }
  });
  it('the numbers follow the two boxes', () => {
    ui.showManaCost = false;
    ui._renderPanel();
    expect(lines()[0].curr).toBe('69.5');
    ui.showRemainingMana = false;
    ui._renderPanel();
    expect(lines()[0].curr).toBe('—');
  });
  it('names go through the gates: an undiscovered room, a room and an item the world holds', () => {
    discovery.getDiscoverySettings.mockReturnValue({ enableDiscoveryMode: true });
    const known = vi.spyOn(discoveryState, 'isRegionDiscovered').mockImplementation(() => false);
    ui._renderPanel();
    expect(lines()[0].text).toMatch(/^Saved queue, leaves to \?\?\? /);
    known.mockImplementation(() => true);
    ui._renderPanel();
    expect(lines()[0].text).toMatch(/leaves to B .*gold/);
    setNameGate({ isOn: () => true, holdsRegion: (r) => r === 'B', holdsLocation: () => false, holdsExit: () => false, itemText: (i) => (i === 'gold' ? 'a thing' : i), earnedExits: () => [] });
    ui._renderPanel();
    expect(lines()[0].text).toMatch(/^Saved queue, leaves to \?\?\? A Game: a thing −10, healing herb/);
    discovery.getDiscoverySettings.mockReturnValue({ enableDiscoveryMode: false });
  });
  it('a name is shown as it is, never as HTML', () => {
    played.A = { ...A, exit: { ...A.exit, to: '<b>B</b>' } };
    ui._renderPanel();
    expect(parts['#loop-stats-list'].innerHTML).not.toContain('<b>');
  });
});

describe('the rooms', () => {
  const visits = (...of) => vi.spyOn(loopState, 'taggedBlocks').mockImplementation(() => of.map(([name, instance, ...at]) => ({ key: `${name}#${instance}`, name, instance, actions: at.map((index) => ({ index, pathEntry: queue[index] })) })));
  const texts = () => allLines().map((l) => (l.is === 'loop-stats-room' ? `[${l.text}]` : l.text));
  let unfit;
  beforeEach(() => {
    unfit = new Map();
    vi.spyOn(loopState, 'unfitEntries').mockImplementation(() => unfit);
    vi.spyOn(loopState, 'exitsOfBlock').mockImplementation(() => []);
    queue = asQueue([go('A', 'B'), go('B', 'A'), go('A', 'C'), go('A', 'B')]);
  });

  it('each has a heading, "(2)" on the second visit; an empty one only in the middle', () => {
    visits(['A', 1, 0, 3], ['E', 1], ['B', 1, 1], ['A', 2, 2], ['C', 1], ['D', 1]);
    open();
    expect(texts()).toEqual(['[A]', 'Move: B via A-B', 'Move: B via A-B', '[E]', '[B]', 'Move: A via B-A', '[A (2)]', 'Move: C via A-C']);
  });
  it('what the queue passes over stands there with its word and no numbers, and is not in the sum', () => {
    visits(['A', 1, 0, 3], ['B', 1, 1], ['A', 2, 2]);
    open();
    const all = Number(summary()[0]);
    unfit = new Map([[0, 'skipped'], [3, "doesn't fit"]]);
    open();
    const [, first, last] = allLines();
    expect([first, last]).toEqual(['skipped', "doesn't fit"].map((word) => ({ text: `Move: B via A-B (${word})`, prev: '–', curr: '–', is: 'loop-stats-passed' })));
    expect(Number(summary()[0])).toBe(all / 2);
  });
  it('a queue of which nothing fits is not "No actions in queue"', () => {
    visits(['A', 1, 0, 3], ['B', 1, 1], ['A', 2, 2]);
    unfit = new Map(queue.map((_a, i) => [i, 'skipped']));
    open();
    expect(lines()).toHaveLength(4);
    expect(summary()).toEqual(['0.0', '100.0 / 100.0']);
  });
  it('a room that plays a saved queue and is passed over is one grey row', () => {
    visits(['A', 1, 0, 3], ['B', 1, 1]);
    const planned = { index: 3, pathEntry: queue[3] };
    vi.spyOn(loopState, 'savedQueuesOf').mockImplementation(() => ({ planned, played: { recordedAt: 1, exit: { sourceRegion: 'A', name: 'A-B', to: 'B' }, annotations: { mana: { net: -5, min: -5 }, items: {} } } }));
    vi.spyOn(loopState, 'recordedVisits').mockImplementation(() => (a) => (a?.sourceRegion === 'A' ? { net: -5 } : null));
    unfit = new Map([[0, 'skipped'], [3, "doesn't fit"]]);
    open();
    expect(allLines().slice(0, 2)).toEqual([{ text: 'A', prev: '', curr: '', is: 'loop-stats-room' }, { text: "Saved queue, leaves to B (doesn't fit)", prev: '–', curr: '–', is: 'loop-stats-passed' }]);
  });
  it('"Show headings" off: the same rows in the order of the queue; "Show extra lines" off: no passed entries', () => {
    visits(['A', 1, 0, 3], ['B', 1, 1], ['A', 2, 2]);
    unfit = new Map([[3, "doesn't fit"]]);
    open();
    const tick = (id, checked) => parts[`#loop-stats-show-${id}`].change({ target: { checked } });
    const all = texts(), last = "Move: B via A-B (doesn't fit)";
    expect(all).toEqual(['[A]', 'Move: B via A-B', last, '[B]', 'Move: A via B-A', '[A (2)]', 'Move: C via A-C']);
    tick('headings', false);
    expect(texts()).toEqual(['Move: B via A-B', 'Move: A via B-A', 'Move: C via A-C', last]);
    tick('extra', false);
    expect(texts()).toEqual(['Move: B via A-B', 'Move: A via B-A', 'Move: C via A-C']);
    tick('headings', true);
    expect(texts()).toEqual(all.filter((t) => t !== last));
    tick('extra', true);
    expect(texts()).toEqual(all);
  });
  it('headings and passed entries tell no hidden name: an undiscovered room, a room the world holds', () => {
    visits(['A', 1, 0], ['B', 2, 1]);
    queue = queue.slice(0, 2);
    unfit = new Map([[1, 'skipped']]);
    discovery.getDiscoverySettings.mockReturnValue({ enableDiscoveryMode: true });
    vi.spyOn(discoveryState, 'isRegionDiscovered').mockImplementation((r) => r === 'A');
    open();
    expect(texts().filter((t) => t[0] === '[')).toEqual(['[A]', '[??? (2)]']);
    discovery.getDiscoverySettings.mockReturnValue({ enableDiscoveryMode: true, showUndiscoveredRegionNames: true });
    setNameGate({ isOn: () => true, holdsRegion: (r) => r === 'B', holdsLocation: () => false, holdsExit: () => false, itemText: (i) => i, earnedExits: () => [] });
    open();
    expect(texts().filter((t) => t[0] === '[')).toEqual(['[A]', '[??? (2)]']);
    expect(texts().at(-1)).toBe('Move: A via ??? (skipped)');
    discovery.getDiscoverySettings.mockReturnValue({ enableDiscoveryMode: false });
  });
});

it('a long text is not cut', () => {
  queue = asQueue([go('A', 'a room with a very long name, longer than thirty letters')]);
  open();
  expect(lines()[0].text).toBe(`Move: ${queue[0].destinationRegion} via ${queue[0].exitUsed}`);
});

it('it draws again, once a frame, when an entry comes, goes or turns grey, or a name may be told', async () => {
  const { default: eventBus } = await import('../../app/core/eventBus.js');
  const handlers = {}, frames = [];
  const cancelled = [];
  vi.stubGlobal('requestAnimationFrame', (f) => frames.push(f));
  vi.stubGlobal('cancelAnimationFrame', (id) => cancelled.push(id));
  vi.spyOn(eventBus, 'subscribe').mockImplementation((name, f) => { handlers[name] = f; return () => {}; });
  const ui = open();
  const drawn = vi.spyOn(ui, '_renderPanel');
  for (const name of ['gameState:pathUpdated', 'loopState:blockModeChanged', 'loopState:queueLeftPlan', 'loopState:pauseStateChanged', 'discovery:changed', 'discovery:modeChanged', 'discovery:settingsChanged']) {
    handlers[name]({});
    handlers[name]({});
    expect([name, frames.length, drawn.mock.calls.length]).toEqual([name, 1, 0]);
    frames.pop()();
    expect(drawn).toHaveBeenCalledTimes(1);
    drawn.mockClear();
  }
  handlers['discovery:changed']({});
  ui._onDestroy();
  expect(cancelled).toEqual([1]);
  frames.pop()(); // and one that comes all the same draws nothing
  expect(drawn).not.toHaveBeenCalled();
});
