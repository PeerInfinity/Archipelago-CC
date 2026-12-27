import { expect, it } from 'vitest';
import { ChangesInOrder } from './changesInOrder.js';

it('sums each name and keeps how low it went, whatever came after', () => {
  const c = new ChangesInOrder();
  for (const n of [-3, 5, -1]) c.note('gold', n);
  c.note('herb', 2);
  expect(c.take()).toEqual({ gold: { net: 1, lowest: -3 }, herb: { net: 2, lowest: 0 } });
});

it('a use that is given back is told: it was needed', () => {
  const c = new ChangesInOrder();
  c.note('gold', -2);
  c.note('gold', 2);
  expect(c.take()).toEqual({ gold: { net: 0, lowest: -2 } });
});

it('what is no number and no change is left out; what is taken is gone', () => {
  const c = new ChangesInOrder();
  c.note('glasses', true);
  c.note('gold', 0);
  expect(c.take()).toBeNull();
  c.note('gold', 1);
  c.take();
  expect(c.take()).toBeNull();
});
