import { expect, it } from 'vitest';
import { leftBehindText } from './leftBehind.js';

it('says what went, one or several, and nothing when nothing went', () => {
  expect([leftBehindText(), leftBehindText(0)]).toEqual(['', '']);
  expect(leftBehindText(1)).toContain("1 queue entry that wasn't done is gone.");
  expect(leftBehindText(3)).toContain("3 queue entries that weren't done are gone.");
});
