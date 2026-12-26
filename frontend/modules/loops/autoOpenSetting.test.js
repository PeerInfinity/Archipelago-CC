/** "Auto-open games": the module itself follows the setting, so that it holds on a page without a Loops panel. */
import { afterAll, expect, it, vi } from 'vitest';
import { initialize } from './index.js';
import loopStateSingleton from './loopStateSingleton.js';

vi.useFakeTimers();
afterAll(() => vi.useRealTimers());

it('the saved choice at the start, a press, and a change of all settings at once', async () => {
  const subs = {};
  const bus = { subscribe: (event, handler) => { (subs[event] ??= []).push(handler); return () => {}; }, publish: () => {} };
  await initialize('loops', 0, new Proxy({}, {
    get: (_t, name) => ({ getEventBus: () => bus, getDispatcher: () => ({ publish: () => {} }), getModuleSettings: async () => ({ autoOpenGames: false }) }[name]
      ?? (() => undefined)),
  }));
  const seen = [loopStateSingleton.autoOpenGames];
  const change = (key, autoOpenGames) => {
    for (const handler of subs['settings:changed']) handler({ key, settings: { moduleSettings: { loops: { autoOpenGames } } } });
    seen.push(loopStateSingleton.autoOpenGames);
  };
  change('moduleSettings.loops.autoOpenGames', true);
  change('*', false);
  change('moduleSettings.loops.gameSpeed', true); // another setting's news is not this one's
  change('*', undefined); // all settings back to their defaults
  expect(seen).toEqual([false, true, false, false, true]);
});
