import { expect, it } from 'vitest';
import { leftBehindText } from './leftBehind.js';

it('says what went, one or several, and nothing when nothing went', () => {
  expect([leftBehindText(), leftBehindText(0)]).toEqual(['', '']);
  expect(leftBehindText(1)).toBe("1 queue entry that wasn't done is gone. Your recordings and custom queues are still there.");
  expect(leftBehindText(3)).toBe("3 queue entries that weren't done are gone. Your recordings and custom queues are still there.");
});
