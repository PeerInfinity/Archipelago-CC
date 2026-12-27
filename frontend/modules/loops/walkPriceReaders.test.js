/**
 * Where the prices of the queue's walks are shown (`loopState.walkPrices`), and an Explore without a price (`loopState.hasNoPrice`): the
 * rows of the Loops list, the button beside a region, the line of the current action, and Loop Stats.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analyzeFittingQueue } from '../loopStats/fittingAnalysis.js';
import { LoopStatsUI } from '../loopStats/loopStatsUI.js';
import { LoopBlockBuilder } from './loopBlockBuilder.js';
import { queueProgressText } from '../resourceChannels/poolName.js';
import loopState from './loopStateSingleton.js';
import { LoopUI } from './loopUI.js';

const go = (from, to) => ({ type: 'regionMove', sourceRegion: from, destinationRegion: to, exitUsed: `${from}-${to}` });
const EXPLORE = { type: 'customAction', actionName: 'explore', sourceRegion: 'B' };
const QUEUE = [go('Maze', 'B'), EXPLORE, go('B', 'Maze'), go('Plain', 'Maze')].map((e, i) => ({ ...e, pathIndex: i, id: `action-${i}`, progress: 0, completed: false }));
const WALKS = [{ base: 40, cost: 30 }, null, { base: 7, cost: 7 }, null];
let byStep, unfit;
beforeEach(() => {
  byStep = true;
  unfit = new Map();
  vi.spyOn(loopState, 'walkPrices').mockImplementation(() => (a) => (byStep ? WALKS[a.pathIndex] : null));
  vi.spyOn(loopState, 'hasNoPrice').mockImplementation((a) => byStep && a.type === 'customAction');
  vi.spyOn(loopState, 'unfitEntries').mockImplementation(() => unfit);
  vi.spyOn(loopState, 'getRegionXP').mockReturnValue({ level: 3, xp: 0, xpForNextLevel: 1 });
  vi.stubGlobal('document', { createElement: () => ({ dataset: {}, classList: { add() {} }, querySelector: () => null }) });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const analysis = () => analyzeFittingQueue(QUEUE, loopState, { maxMana: 100 });
const text = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
/** Cost, mana left, time of the list's rows. */
const listRows = (withAnalysis = true) => {
  const entries = analysis().entries;
  return QUEUE.map((a, i) => {
    const html = new LoopBlockBuilder({}).createActionEntry(a, i, withAnalysis ? entries.find((e) => e.index === i) ?? null : null, false, unfit).innerHTML;
    return ['cost', 'remaining', 'time'].map((c) => html.match(new RegExp(`loop-action-${c}[^>]*>([^<]*)<`))[1]);
  });
};
const statsRow = (entry, prev = null, open = false) => text(LoopStatsUI.prototype._renderActionRow.call({ showManaCost: true, showRemainingMana: true }, entry, prev, open));
const plain = (a) => loopState._calculateActionCost(a);

describe('an entry whose walk is planned', () => {
  it('has that price in the list, with and without an analysis, and the mana left counts it', () => {
    expect(listRows()[0].slice(0, 2)).toEqual(['-30.0', '70.0']);
    expect(listRows(false)[0]).toEqual(['-30.0', '', '']);
  });
  it('and on the line of the current action', () => expect(LoopUI.prototype._estimateActionCost.call(null, QUEUE[0])).toBe(30));
  it('and in Loop Stats, with what it would be without XP', () => {
    const [first] = analysis().entries;
    expect(first).toMatchObject({ baseCost: 40, levelDiscount: 10, finalCost: 30, level: 3, unpriced: false });
    expect(statsRow(first)).toContain('30.0 / 70.0');
  });
  it('any other entry has the plain price, as before', () => {
    expect([analysis().entries[3].finalCost, LoopUI.prototype._estimateActionCost.call(null, QUEUE[3])]).toEqual([plain(QUEUE[3]), plain(QUEUE[3])]);
  });
  it('a step between two parts of a level shows what it costs, and 0.0 when nothing', () => {
    vi.spyOn(loopState, 'isInnerMove').mockImplementation((a) => a.pathIndex === 0);
    expect(listRows()[0][0]).toBe('-30.0');
    byStep = false;
    expect(listRows()[0][0]).toBe('0.0');
  });
  it('when an entry before it does not fit, it is still its own price', () => {
    unfit.set(0, "doesn't fit");
    expect(analysis().entries.map((e) => [e.index, e.finalCost])).toEqual([[1, 0], [2, 7], [3, plain(QUEUE[3])]]);
  });
});

it('Loop Stats compares the next loop with this one\'s own prices, though they came after it began', () => {
  let queue = QUEUE;
  const ui = Object.assign(Object.create(LoopStatsUI.prototype), { loopState, _loopStartAnalysis: null, _renderActionList() {}, _updateSummary() {} });
  vi.stubGlobal('window', {});
  vi.spyOn(loopState, 'getActionQueue').mockImplementation(() => queue);
  const start = () => ui._loopStartAnalysis.entries[0].finalCost;
  byStep = false;
  ui._handleQueueUpdated({});
  expect(start()).toBe(plain(QUEUE[0]));
  byStep = true;
  ui._handleQueueUpdated({});
  expect(start()).toBe(plain(QUEUE[0]));
  ui._handleQueueUpdated({ walksPriced: true });
  expect(start()).toBe(30);
  byStep = false; queue = [{ ...QUEUE[0], completed: true }, ...QUEUE.slice(1)];
  ui._handleQueueUpdated({ walksPriced: true });
  expect(start()).toBe(30);
});

describe('an Explore where a room is paid by the step: "–" for its numbers', () => {
  it('in the list, with and without an analysis', () => {
    expect([listRows()[1], listRows(false)[1]]).toEqual([['–', '–', '–'], ['–', '–', '–']]);
  });
  it('on the line of the current action', () => {
    const cost = LoopUI.prototype._estimateActionCost.call(null, EXPLORE);
    expect([cost, queueProgressText(0, cost)]).toEqual([null, 'Progress: –']);
  });
  it('in Loop Stats, in the row and in the opened one, now and before', () => {
    const e = analysis().entries[1];
    expect(statsRow(e, e, true)).toBe('▾ Explore: B – / – – / – Base cost: – Level 3 discount: – Final cost: – Remaining: –');
  });
  it('and it is left out of the sums', () => {
    const { totalCost, finalMana } = analysis(), sum = 30 + 7 + plain(QUEUE[3]);
    expect([totalCost, finalMana]).toEqual([sum, 100 - sum]);
  });
  it('where Loops itself charges it, its number stays', () => {
    byStep = false;
    const e = analysis().entries[1];
    expect([e.unpriced, e.finalCost, listRows()[1][0], LoopUI.prototype._estimateActionCost.call(null, QUEUE[1])]).toEqual([false, plain(EXPLORE), `-${plain(EXPLORE).toFixed(1)}`, plain(EXPLORE)]);
  });
});

describe('⚖ the maintainer 2026-12-27, ea6068ff: signs where an Explore was left out', () => {
  const summary = (a) => {
    const total = {}, mana = {};
    LoopStatsUI.prototype._updateSummary.call({ rootElement: { querySelector: (q) => (q.includes('total') ? total : mana) } }, a);
    return [total.textContent, mana.innerHTML.replace(/<[^>]*>/g, '')];
  };
  const last = 100 - 30 - 7;

  it('every later row\'s mana left "<", none before it, and not on the costs', () => {
    expect(listRows().map(([cost, left]) => [cost, left])).toEqual([['-30.0', '70.0'], ['–', '–'], ['-7.0', '&lt;&nbsp;63.0'], [`-${plain(QUEUE[3]).toFixed(1)}`, `&lt;&nbsp;${(last - plain(QUEUE[3])).toFixed(1)}`]]);
  });
  it('Loop Stats: the rows now and before, the opened one, the total ">" and the final mana "<"', () => {
    const a = analysis(), e = a.entries[2];
    expect(statsRow(e, e, true)).toBe('▾ Move: Maze via B-Maze 7.0 / &lt;&nbsp;63.0 7.0 / &lt;&nbsp;63.0 Base cost: 7.0 Level 3 discount: -0.0 Final cost: 7.0 Remaining: &lt;&nbsp;63.0');
    expect(statsRow(a.entries[0])).not.toContain('&lt;');
    expect(summary(a)).toEqual([`> ${a.totalCost.toFixed(1)}`, `&lt;&nbsp;${a.finalMana.toFixed(1)} / 100.0`]);
  });
  it('the marks are in the analysis: for a row, what comes before it', () => {
    const a = analysis();
    expect([a.entries.map((e) => e.costLeftOut), a.costLeftOut]).toEqual([[false, false, true, true], true]);
  });
  it('the colour goes by the number shown', () => {
    const html = (i) => new LoopBlockBuilder({ gameStateAPI: { getState: () => ({ maxMana: 100 }) } }).createActionEntry(QUEUE[i], i, analysis().entries[i], false, unfit).innerHTML;
    expect(html(2)).toMatch(/loop-action-remaining loop-mana-good/);
  });
  it('no sign where Loops itself charges the Explore, nor when the Explore does not fit', () => {
    byStep = false;
    expect([listRows().flat().join(''), ...summary(analysis())].join()).not.toMatch(/[<>]|&lt;/);
    byStep = true;
    unfit.set(1, 'skipped');
    expect([listRows().flat().join(''), ...summary(analysis())].join()).not.toMatch(/[<>]|&lt;/);
  });
});
