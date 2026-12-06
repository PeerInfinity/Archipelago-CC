/**
 * A Playback Bot panel created AFTER boot initializes at once (maze-panel-bot-link-reopen).
 *
 * Before: the constructor deferred `_initialize` (which mounts the bot) to `app:readyForUiDataLoad`, which is published
 * ONCE, at boot. A panel recreated later (Quick Launch, or the Maze Room's "Whole world: Playback Bot ▸" link, after
 * the tab's × disabled the module) stayed at "Initializing…" with `getBot()` null — measured in CI: TT 47444741183,
 * `seedling-atlas-sphere-bot-completion` red after a row reopened the bot. Now: `window.moduleManagerApi` (set right
 * after that event, app/initialization Phase 13) present → `_initialize` runs in the constructor, once.
 *
 * Driven through the REAL constructor with `_initialize` spied.
 * Mutant (red): the `if (window.moduleManagerApi) onReady()` line removed → the after-boot row red.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fakeDocument } from '../commonUI/rulesPendingNotice.testkit.js';

for (const m of ['log', 'info', 'warn', 'debug']) vi.spyOn(console, m).mockImplementation(() => {});

const bus = vi.hoisted(() => {
  const subs = new Map();
  return {
    subs,
    subscribe: (e, cb) => subs.set(e, cb),
    unsubscribe: (e) => subs.delete(e),
    publish() {},
  };
});
vi.mock('../../app/core/eventBus.js', () => ({ default: bus }));
vi.mock('./playbackBotUI.js', () => ({ PlaybackBotUI: class {} }));
vi.mock('./index.js', () => ({ setActivePanel: () => {} }));
vi.mock('../sphereState/singleton.js', () => ({ getSphereStateSingleton: () => null }));
vi.mock('../stateManager/index.js', () => ({ stateManagerProxySingleton: {}, getLastRawJsonData: () => null }));
vi.mock('../shared/pathfinder.js', () => ({ PathFinder: class {} }));
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async (_k, d) => d } }));

const { PlaybackBotPanel } = await import('./playbackBotPanel.js');

let init;
beforeEach(() => {
  bus.subs.clear();
  globalThis.document = fakeDocument();
  init = vi.spyOn(PlaybackBotPanel.prototype, '_initialize').mockImplementation(function () { this._initialized = true; });
});
afterEach(() => {
  delete globalThis.document;
  delete globalThis.window;
  init.mockRestore();
});

describe('Playback Bot panel: created during boot vs after it', () => {
  it('during boot (no moduleManagerApi yet): waits for app:readyForUiDataLoad, then initializes once', () => {
    globalThis.window = {};
    new PlaybackBotPanel({}, {});
    expect(init).not.toHaveBeenCalled();
    expect(bus.subs.has('app:readyForUiDataLoad')).toBe(true);
    bus.subs.get('app:readyForUiDataLoad')();
    expect(init).toHaveBeenCalledTimes(1);
    expect(bus.subs.has('app:readyForUiDataLoad')).toBe(false);
  });

  it('after boot (moduleManagerApi set): initializes in the constructor, once, and leaves no ready listener', () => {
    globalThis.window = { moduleManagerApi: {} };
    new PlaybackBotPanel({}, {});
    expect(init).toHaveBeenCalledTimes(1);
    expect(bus.subs.has('app:readyForUiDataLoad')).toBe(false);
  });
});
