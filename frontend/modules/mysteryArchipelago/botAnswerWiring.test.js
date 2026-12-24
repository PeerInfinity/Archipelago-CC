/**
 * The module's own wiring of "whose answer is it" (MYSTERY-BOT-PAGE-2): the page's solved question is the answer to the
 * Playback Bot's request while the module's controller has one open on the page, and the player's at any other time.
 * The bridge and the controller are the module's real ones, over a fake bus and dispatcher.
 */
import { expect, it, vi } from 'vitest';
import { getLastRawJsonData, stateManagerProxySingleton } from '../stateManager/index.js';
import { finishCase, initialize, solveQuestion, stopSolving } from './index.js';

// No rules file is loaded here: the bridge waits for one before it says what game this is.
vi.mock('../stateManager/index.js', async (original) => ({ ...await original(), getLastRawJsonData: vi.fn(() => ({})) }));

it('a check carries `fromBot` only while the page has a request of the bot\'s open', async () => {
  const block = { story: 's', version: 1, locations: { 'Question 1': 'q.1', 'Question 2': 'q.2', 'Question 3': 'q.3', 'Question 4': 'q.4' }, items: {} };
  vi.spyOn(stateManagerProxySingleton, 'getStaticData').mockReturnValue({ playerId: '1', world: { 1: { slot_data: { mystery: block } } } });
  vi.spyOn(stateManagerProxySingleton, 'getSnapshot').mockReturnValue({ inventory: {}, checkedLocations: [] });
  const handlers = new Map();
  const asked = [];
  const states = [];
  const bus = {
    publish: (event, data) => { if (event === 'mystery:autoSolve') asked.push(data.question); if (event === 'mystery:state') states.push(data.newGame); },
    subscribe: (event, handler) => handlers.set(event, [...(handlers.get(event) ?? []), handler]),
    unsubscribe: () => {},
  };
  const fire = (event, data) => { for (const h of handlers.get(event) ?? []) h(data); };
  const checks = [];
  const dispatcher = { publish: (event, data) => { if (event === 'user:locationCheck') checks.push([data.locationName, data.fromBot === true]); } };
  await initialize('mysteryArchipelago', 0, { getEventBus: () => bus, getDispatcher: () => dispatcher });
  expect(getLastRawJsonData()).not.toBeNull();
  fire('mystery:requestState', { story: 's', version: 1 });
  // The page may be asking the player now: the bot's request waits until it has started.
  expect(solveQuestion({ story: 's', question: 'q.4', instant: true })).toBe(true);
  expect(asked).toEqual([]);
  fire('mystery:requestState', { story: 's', version: 1, settled: true });
  expect(states).toEqual([true, false]);
  expect(asked).toEqual(['q.4']);
  fire('mystery:autoSolveStatus', { story: 's', question: 'q.4', state: 'done' });

  fire('mystery:questionSolved', { story: 's', questionId: 'q.1' });      // the player's
  expect(solveQuestion({ story: 's', question: 'q.2', instant: true })).toBe(true);
  fire('mystery:questionSolved', { story: 's', questionId: 'q.2' });      // the bot's
  fire('mystery:autoSolveStatus', { story: 's', question: 'q.2', state: 'done' });
  fire('mystery:questionSolved', { story: 's', questionId: 'q.3' });      // the player's again
  expect(finishCase({ story: 's' })).toBe(true);
  fire('mystery:questionSolved', { story: 's', questionId: 'q.4' });      // the finishing read's
  stopSolving();
  fire('mystery:autoSolveStatus', { story: 's', state: 'stopped' });
  expect(checks).toEqual([['Question 1', false], ['Question 2', true], ['Question 3', false], ['Question 4', true]]);
});
