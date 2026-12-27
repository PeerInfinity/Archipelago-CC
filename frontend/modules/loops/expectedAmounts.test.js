/**
 * What a block is expected to begin with, and why a saved queue may not finish there (⚖ the maintainer 2026-12-26, eb0b63e9,
 * 8ce0e1c5).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { substrateRegistryEntry as omsiEntry } from '../omsiSubstrateWrapper/omsiSubstrateWrapperLibrary.js';
import { itemsAt, shortOf } from './expectedAmounts.js';

/** `keeps`: its bag lasts through the loop. `empties`: a recording of it begins with an empty bag. No room N: no game. */
beforeEach(() => {
  substrateRegistry.clear();
  for (const [id, more] of [['keeps', {}], ['empties', { startsEmpty: true, canOwe: ['fame'] }]]) {
    substrateRegistry.register({ id, label: id, panelComponentType: 'p', loadRegionEvent: `${id}:load`, savedQueue: more });
  }
});
afterEach(() => substrateRegistry.clear());

const numbers = (net, min = Math.min(0, net), items = {}) => ({ annotations: { mana: { net, min }, items } });
const item = (net, min = Math.min(0, net)) => ({ net, min });
describe('items at the start of a block', () => {
  const bags = { keeps: { 'keeps/Food': 2 }, empties: { 'empties/gold': 9 } };
  const maze = (items) => ({ game: 'maze', played: numbers(-5, -5, items) });
  it.each([
    ['what the loop starts with', [], 'keeps/Food', 'keeps', 2],
    ['and what recordings before it changed', [{ game: 'keeps', played: numbers(0, 0, { 'keeps/Food': item(-1) }) }], 'keeps/Food', 'keeps', 1],
    ['a gift from another game\'s recording', [maze({ 'keeps/Food': item(3) })], 'keeps/Food', 'keeps', 5],
    ['an item nobody has', [], 'keeps/Rope', 'keeps', 0],
    ['a game that begins with an empty bag: 0, whatever was brought', [maze({ 'empties/gold': item(4) })], 'empties/gold', 'empties', 0],
    ['after a game room without numbers: not known', [{ game: 'maze', played: null }], 'keeps/Food', 'keeps', null],
    ['so after a recording that has none yet', [{ game: 'keeps', played: { annotations: { items: { 'keeps/Food': item(-1, -4) } } } }], 'keeps/Food', 'keeps', null],
    ['but the emptied bag is known again', [{ game: 'maze', played: null }], 'empties/gold', 'empties', 0],
    ['a room without a game brings nothing', [{ game: null, played: null }], 'keeps/Food', 'keeps', 2],
  ])('%s', (_what, blocks, key, game, want) => expect(itemsAt(blocks, game, new Map(Object.entries(bags)))(key)).toBe(want));

  it('the bags given stay as they are', () => {
    const held = new Map(Object.entries(bags));
    itemsAt([maze({ 'keeps/Food': item(3) })], 'empties', held);
    expect(held).toEqual(new Map(Object.entries({ keeps: { 'keeps/Food': 2 }, empties: { 'empties/gold': 9 } })));
  });

  it('a bag its game has not told yet is not known', () => expect(itemsAt([], 'keeps', new Map())('keeps/Food')).toBe(null));
});

describe('why a queue may not finish: only what is known not to be enough', () => {
  const e = (m, { less = false, items = {} } = {}) => ({ mana: m, less, itemCount: (k) => (k in items ? items[k] : null) });
  it.each([
    ['enough', numbers(-59), e(60), []],
    ['exactly all of it: at 0 the loop is over', numbers(-60), e(60), [{ key: null, needs: 60, expected: 60 }]],
    ['too little', numbers(-95), e(60), [{ key: null, needs: 95, expected: 60 }]],
    ['the lowest point counts, not the change', numbers(20, -70), e(60), [{ key: null, needs: 70, expected: 60 }]],
    ['below zero is shown as 0', numbers(-5), e(-30), [{ key: null, needs: 5, expected: 0 }]],
    ['needs nothing: never short, not even at 0', numbers(5, 0), e(0), []],
    ['a limit that is too little', numbers(-95), e(60, { less: true }), [{ key: null, needs: 95, expected: 60, less: true }]],
    ['a limit that may be enough: no word', numbers(-50), e(60, { less: true }), []],
    ['mana not measured', { annotations: null }, e(1), []],
    ['an item: all of it is enough', numbers(0, 0, { 'keeps/Food': item(-2) }), e(9, { items: { 'keeps/Food': 2 } }), []],
    ['an item too few', numbers(0, 0, { 'keeps/Food': item(-2) }), e(9, { items: { 'keeps/Food': 1 } }), [{ key: 'keeps/Food', needs: 2, expected: 1 }]],
    ['an item not known', numbers(0, 0, { 'keeps/Food': item(-2) }), e(9), []],
    ['one that may go below zero', numbers(0, 0, { 'empties/fame': item(-2) }), e(9, { items: { 'empties/fame': 0 } }), []],
    ['old item numbers say too much: none', { manaAtEntry: 9, manaAtExit: 9, annotations: { items: { 'keeps/Food': item(0, -6) } } }, e(9, { items: { 'keeps/Food': 0 } }), []],
    ['two reasons, the mana first', numbers(-95, -95, { 'keeps/Food': item(-2) }), e(60, { items: { 'keeps/Food': 0 } }), [{ key: null, needs: 95, expected: 60 }, { key: 'keeps/Food', needs: 2, expected: 0 }]],
  ])('%s', (_what, queue, expected, want) => {
    const short = shortOf(queue, expected);
    expect(short).toHaveLength(want.length);
    expect(short).toMatchObject(want);
  });

  it('with "no reset at zero mana" the mana is no reason', () => expect(shortOf(numbers(-95), { ...e(60), manaEnds: false })).toEqual([]));
});

it('Idle Loops begins a playback with an empty bag', () => {
  substrateRegistry.register(omsiEntry);
  expect(itemsAt([{ game: 'maze', played: null }], omsiEntry.id, new Map())(`${omsiEntry.id}/gold`)).toBe(0);
});
