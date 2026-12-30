import { expect, it } from 'vitest';
import { leftBehindText } from './leftBehind.js';

it('says what went, one or several, and nothing when nothing went', () => {
  expect(leftBehindText()).toBe('');
  expect(leftBehindText({ entries: 0, recording: false })).toBe('');
  expect(leftBehindText({ entries: 1 })).toContain("1 queue entry that wasn't done is gone.");
  expect(leftBehindText({ entries: 3 })).toContain("3 queue entries that weren't done are gone.");
  expect(leftBehindText({ entries: 3 })).not.toContain('recording that was running');
  expect(leftBehindText({ recording: true })).toContain('The recording that was running is gone.');
});
