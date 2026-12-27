import { beforeEach, expect, it } from 'vitest';
import { watchItems } from './itemsWatch.js';

let bag, watch;
const add = (type, n) => bag.set(type, (bag.get(type) ?? 0) + n);
beforeEach(() => {
  bag = new Map([[1, 2]]);
  watch = watchItems({ items: () => bag, nameOf: (t) => ['', 'Food', 'Fish'][t] });
});

it('used first and won after is a need; the count itself is written as ever', () => {
  add(1, -2);
  add(1, 3);
  add(2, 1);
  expect(watch.take()).toEqual({ Food: { net: 1, lowest: -2 }, Fish: { net: 1, lowest: 0 } });
  expect([bag.get(1), bag.get(2), watch.take()]).toEqual([3, 1, null]);
});

it('a grant is not told, and what comes after it is', () => {
  watch.untold(() => add(2, 5));
  add(2, -1);
  expect(watch.take()).toEqual({ Fish: { net: -1, lowest: -1 } });
});

it('a new run: what it wrote is no change', () => {
  add(1, -2);
  watch.forget();
  expect(watch.take()).toBeNull();
});

it('a game that was loaded has another bag: that one is watched, and coming with it is no change', () => {
  const old = bag;
  bag = new Map([[1, 9]]);
  expect(watch.take()).toBeNull();
  add(1, -1);
  old.set(1, 0);
  expect(watch.take()).toEqual({ Food: { net: -1, lowest: -1 } });
});

it('asks before each change: an item is taken out before it gives its energy', () => {
  const had = [];
  watch = watchItems({ items: () => bag, nameOf: String, beforeChange: () => had.push(bag.get(1)) });
  add(1, -1);
  expect([had, bag.get(1)]).toEqual([[2], 1]);
});
