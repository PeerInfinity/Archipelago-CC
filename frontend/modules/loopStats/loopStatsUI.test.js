/**
 * The Loop Stats panel over a small stand-in for its elements: when it draws, and which numbers of the last loop it shows.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import loopState from '../loops/loopStateSingleton.js';
import { LoopStatsUI } from './loopStatsUI.js';
import { queueAnalyzer } from './queueAnalyzer.js';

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
