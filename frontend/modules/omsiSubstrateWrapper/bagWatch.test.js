/** The bag and the budget, watched on a small stand-in for the engine: global functions over a bag that a wipe replaces. */
import { beforeEach, describe, expect, it } from 'vitest';
import { emptiesPool, missedSteps, watchBag } from './bagWatch.js';

let scope, bag, left, watch;
beforeEach(() => {
  bag = { gold: 10, reputation: 0, heart: 0, glasses: false };
  left = 100;
  scope = {
    addResource: (k, v) => { if (Number.isFinite(v)) bag[k] += v; else bag[k] = v; },
    resetResource: (k) => { bag[k] = 0; },
    resetResources: () => { bag = { gold: 0, reputation: 0, heart: 0, glasses: false }; },
    addMana: (n) => { left += n; },
  };
  watch = watchBag({ scope, bag: () => bag, manaLeft: () => left });
});

describe('the items', () => {
  it('in order: spent first and won after is a need', () => {
    scope.addResource('gold', -4);
    scope.addResource('gold', 9);
    scope.addResource('glasses', true);
    expect(watch.take()).toEqual({ changes: { gold: { net: 5, lowest: -4 } } });
    expect(watch.take()).toBeNull();
  });
  it('a reset takes what is there', () => {
    scope.addResource('gold', 5);
    scope.resetResource('gold');
    expect(watch.take().changes.gold).toEqual({ net: -10, lowest: -10 });
  });
  it('what an action writes itself is found, before the next change of the same resource', () => {
    bag.reputation = -1;
    expect(watch.take().changes.reputation).toEqual({ net: -1, lowest: -1 });
    bag.heart = -2; // stands for any lower value written between two changes
    scope.addResource('heart', 3);
    expect(watch.take().changes.heart).toEqual({ net: 1, lowest: -2 });
  });
  it('a wipe is told, and what came before it is not', () => {
    scope.addResource('gold', -4);
    scope.resetResources();
    scope.addResource('gold', 2);
    expect(watch.take()).toEqual({ wiped: true, changes: { gold: { net: 2, lowest: 0 } } });
  });
  it('a grant is not told', () => {
    scope.addResource('gold', -1);
    watch.untold(() => scope.addResource('gold', 5));
    expect(watch.take().changes).toEqual({ gold: { net: -1, lowest: -1 } });
  });
});

it('the least budget: before a gain, not only at the look', () => {
  watch.forgetMana();
  left = 20;
  scope.addMana(200);
  expect([watch.lowestMana(), left]).toEqual([20, 220]);
  watch.forgetMana();
  expect(watch.lowestMana()).toBe(220);
});

it('a step left over is missed, unless it can start and has nothing left to do', () => {
  const step = (name, loopsLeft, more = {}) => ({ name, loopsLeft, ...more });
  const steps = [
    step('made', 0, { canStart: () => false }),
    step('too dear', 2, { canStart: () => false }),
    step('done for good', 2, { canStart: () => true, canMakeProgress: () => false }),
    step('another place', 1),
  ];
  expect(missedSteps(steps).map((s) => s.name)).toEqual(['too dear', 'another place']);
});

it.each([
  ['mana is left', { pool: 50, last: 50, left: 20 }, false],
  ['the budget is gone', { pool: 50, last: 50, left: 0 }, true],
  ['the budget has a sliver left that the pool has not', { pool: 49.9995, last: 50, left: 0.0004 }, true],
  ['a gain, however low the pool', { pool: 0.0005, last: 1, left: 5 }, false],
  ['nothing sampled yet', { pool: 0, last: null, left: 5 }, false],
])('the last amount before a move empties the pool: %s', (_what, now, empties) => {
  expect(emptiesPool({ ...now, epsilon: 0.001 })).toBe(empties);
});
