/**
 * The Loop Stats panel over a small stand-in for its elements: when it draws, and which numbers of the last loop it shows.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import loopState from '../loops/loopStateSingleton.js';
import { LoopStatsUI } from './loopStatsUI.js';
import { queueAnalyzer } from './queueAnalyzer.js';
import { placeEntries, sameBefore } from './statsRows.js';

const go = (from, to, more = {}) => ({ type: 'regionMove', sourceRegion: from, destinationRegion: to, exitUsed: `${from}-${to}`, ...more });
const asQueue = (path) => path.map((e, i) => ({ progress: 0, completed: false, ...e, pathIndex: i, id: `action-${i}` }));
const text = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
let queue, parts;

/** The panel, made as GoldenLayout makes it. */
const open = () => new LoopStatsUI({ element: { appendChild() {} }, on() {} }, {});
const list = () => text(parts['#loop-stats-list'].innerHTML);
const summary = () => ['#loop-stats-total-cost', '#loop-stats-final-mana'].map((q) => text(parts[q].textContent ?? parts[q].innerHTML));

beforeEach(() => {
  parts = {};
  const part = () => ({ addEventListener() {}, querySelectorAll: () => [] });
  vi.stubGlobal('document', { createElement: () => ({ style: {}, classList: { add() {} }, querySelectorAll: () => [], querySelector: (q) => (parts[q] ??= part()) }) });
  vi.stubGlobal('window', {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(loopState, 'getActionQueue').mockImplementation(() => queue);
  vi.spyOn(loopState, 'unfitEntries').mockImplementation(() => new Map());
  loopState.maxMana = 100;
  queueAnalyzer.clearCache();
  queue = asQueue([go('A', 'B'), go('B', 'C')]);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); delete loopState.maxMana; queueAnalyzer.clearCache(); });

it('opened after the queue was built, it shows the queue and its sums at once', () => {
  open();
  expect(list()).toContain('Move: B via A-B');
  expect(list()).toContain('Move: C via B-C');
  const { totalCost, finalMana } = queueAnalyzer.currentAnalysis;
  expect(totalCost).toBeGreaterThan(0);
  expect(summary()).toEqual([totalCost.toFixed(1), `${finalMana.toFixed(1)} / 100.0`]);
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
    const visit = (instance) => [{ key: `B#${instance}`, actions: [{ index: 1 }] }];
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
