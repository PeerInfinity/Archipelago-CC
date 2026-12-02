/**
 * The Playback Bot panel's waiting state (sdc-waiting-screen-3 (a)). Before: while this slot's rules were pending,
 * the panel showed the bot's targets and regions from the LOADED rules (at boot the placeholder Adventure's), and
 * Play / Step drove the player through them. Now the REAL `_render` (initialization, sphere-log events, and the 2
 * pending events) hides everything in the panel under the notice; the clear restores exactly that and renders as
 * usual.
 *
 * Mutants (all red): drop the `getSlotRulesPending()` gate → the pending row renders the bot; drop
 * `clearRulesPendingNotice` → the notice and hidden bot survive the clear; drop RULES_PENDING_EVENTS from the
 * subscription list → the subscription row.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { setSlotRulesPending } from '../commonUI/rulesPendingNotice.js';
import { fakeDocument, el, notices } from '../commonUI/rulesPendingNotice.testkit.js';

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

function panel() {
  const doc = fakeDocument();
  const root = el(doc);
  const botEl = el(doc, '', root);
  botEl.className = 'playback-bot';
  let overlays = 0;
  const ui = Object.create(PlaybackBotPanel.prototype);
  Object.assign(ui, {
    rootElement: root,
    _bot: { refresh() {}, getElement: () => botEl },
    _renderEmptyOverlay: () => { overlays++; },
  });
  return { ui, root, botEl, overlays: () => overlays };
}

describe("Playback Bot panel while this slot's rules are pending (sdc-waiting-screen-3)", () => {
  afterEach(() => setSlotRulesPending(null));

  it('pending: the bot hidden under the notice, nothing rendered (twice: a sphere event during the wait)', () => {
    setSlotRulesPending({ game: 'Baking Adventure', kind: 'overlay' });
    const { ui, root, botEl, overlays } = panel();
    ui._render();
    ui._render();
    expect(notices(root)).toHaveLength(1);
    expect(notices(root)[0].hidden).toBe(false);
    expect(botEl.hidden).toBe(true);
    expect(overlays()).toBe(0);
  });

  it('cleared: the notice goes, the bot comes back, the panel renders', () => {
    setSlotRulesPending({ game: 'Baking Adventure', kind: 'overlay' });
    const { ui, root, botEl, overlays } = panel();
    ui._render();
    setSlotRulesPending(null);
    ui._render();
    expect(notices(root)).toHaveLength(0);
    expect(botEl.hidden).toBe(false);
    expect(overlays()).toBe(1);
  });

  it('_initialize subscribes _render to both pending events', () => {
    bus.subs.clear();
    const ui = Object.create(PlaybackBotPanel.prototype);
    Object.assign(ui, {
      rootElement: null, _sphereDataSubscriptions: [], _cachedRulesJson: {},
      _mountBot() {}, _placeMiniExtras() {}, _render: vi.fn(),
    });
    ui._initialize();
    ui._render.mockClear();
    bus.subs.get('client:slotRulesPending')();
    bus.subs.get('client:slotRulesPendingCleared')();
    expect(ui._render).toHaveBeenCalledTimes(2);
  });
});
