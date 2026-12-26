/** Start/Pause/Resume and Step: one source for the Loops panel and row 2 of the Mana line. */
import { describe, expect, it } from 'vitest';
import { pressPause, pressStep, queueButtons } from './queueButtons.js';

const view = (over) => queueButtons({ loopMode: true, state: 'idle', length: 2, index: 0, pool: 'mana', ...over });
const seen = (over) => { const { pause, step } = view(over); return [pause, step].map((b) => b.text + (b.disabled ? ' (grey)' : '')).join(', '); };
const fake = (state, length = 2, index = 0) => {
  const calls = [];
  return { calls, currentActionIndex: index, getProcessingState: () => state, getActionQueue: () => Array(length).fill({}),
    setPaused: (v) => calls.push(`setPaused(${v})`), step: () => calls.push('step'), restartFromStart: (o) => calls.push(`restart ${JSON.stringify(o)}`) };
};

describe('what the two buttons say', () => {
  it.each([
    ['nothing runs', {}, 'Start, Step'],
    ['nothing runs, no entry', { length: 0 }, 'Start, Step (grey)'],
    ['the queue runs', { state: 'running' }, 'Pause, Step (grey)'],
    ['paused, and the step under way has not ended', { state: 'pausing' }, 'Pausing… (grey), Step (grey)'],
    ['paused', { state: 'paused' }, 'Resume, Step'],
    ['at the end', { state: 'completed', index: 2 }, 'Restart, Reset'],
    ['at the end, with a new entry after it', { state: 'completed', index: 1 }, 'Restart, Step'],
    ['waiting for a new entry', { state: 'waiting', index: 2 }, 'Waiting (grey), Reset'],
    ['Loop mode off', { loopMode: false, state: 'completed', index: 2 }, 'Restart (grey), Step (grey)'],
    ['a state it does not know', { state: 'other' }, 'Start, Step'],
  ])('%s', (_what, over, expected) => expect(seen(over)).toBe(expected));

  it('Pausing… says what it waits for', () => { // ⚖ the maintainer 2026-12-26, 09108ef6
    expect(view({ state: 'pausing' }).pause.title).toBe('The player stops after this step');
  });

  it('Reset names the world\'s own pool', () => {
    expect(view({ state: 'completed', index: 2, pool: 'time' }).step.title).toBe('Return to the start of the queue, refill time, and stay paused');
  });
});

describe('what a press does', () => {
  it.each([['running', 'setPaused(true)'], ['paused', 'setPaused(false)'], ['idle', 'setPaused(false)'], ['completed', 'setPaused(false)']])('the first button, %s', (state, call) => {
    const ls = fake(state);
    pressPause(ls);
    expect(ls.calls).toEqual([call]);
  });
  it.each([['paused', 0, 'step'], ['completed', 1, 'step'], ['completed', 2, 'restart {"autoStart":false}'], ['waiting', 2, 'restart {"autoStart":false}']])('Step, %s at entry %i of 2', (state, index, call) => {
    const ls = fake(state, 2, index);
    pressStep(ls);
    expect(ls.calls).toEqual([call]);
  });
});
