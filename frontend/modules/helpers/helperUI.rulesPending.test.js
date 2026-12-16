/**
 * The Helpers panel's waiting state (sdc-waiting-screen-3 (a)). Before: while this slot's rules were pending, it
 * listed every helper of the LOADED rules evaluated against their state. Now the REAL `renderAllHelpers` (update:
 * rulesLoaded, snapshots, search, settings, and the 2 pending events) empties the list and hides the controls under
 * the notice; the clear restores the controls and renders the list as usual.
 *
 * Mutants (all red): drop the `getSlotRulesPending()` gate → the pending row renders the helpers; drop
 * `clearRulesPendingNotice` → the notice and hidden controls survive the clear; drop the subscription → the
 * subscription row; drop the unsubscribe handles → the destroy row.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { setSlotRulesPending } from '../commonUI/rulesPendingNotice.js';
import { fakeDocument, el, notices } from '../commonUI/rulesPendingNotice.testkit.js';

for (const m of ['log', 'info', 'warn', 'debug']) vi.spyOn(console, m).mockImplementation(() => {});

vi.mock('../stateManager/index.js', () => ({
  stateManagerProxySingleton: {
    getStaticData: () => ({ helpers: { 1: {} } }),
    getLatestStateSnapshot: () => ({}),
  },
}));
vi.mock('../commonUI/index.js', () => ({ default: {}, renderLogicTree: () => null, debounce: (f) => f }));
vi.mock('./index.js', () => ({ getModuleEventBus: () => null }));
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async (_k, d) => d } }));

const { HelperUI } = await import('./helperUI.js');

function panel() {
  const doc = fakeDocument();
  const root = el(doc);
  const controls = el(doc, '', root);
  controls.className = 'control-group helper-controls';
  const list = el(doc, 'helper-details-container', root);
  el(doc, '', list).textContent = 'can_reach_castle: true';
  const ui = Object.create(HelperUI.prototype);
  Object.assign(ui, { rootElement: root, helpersContainer: list, _getPlayerId: () => '1' });
  return { ui, root, controls, list };
}

describe("Helpers panel while this slot's rules are pending (sdc-waiting-screen-3)", () => {
  afterEach(() => setSlotRulesPending(null));

  it('pending: the list emptied, the controls hidden, the notice', () => {
    setSlotRulesPending({ game: 'Baking Adventure', kind: 'wait' });
    const { ui, root, controls, list } = panel();
    ui.renderAllHelpers();
    expect(notices(root)).toHaveLength(1);
    expect(list.textContent).toBe('');
    expect(controls.hidden).toBe(true);
  });

  it('cleared: the notice goes, the controls come back, the list renders', () => {
    setSlotRulesPending({ game: 'Baking Adventure', kind: 'wait' });
    const { ui, root, controls, list } = panel();
    ui.renderAllHelpers();
    setSlotRulesPending(null);
    ui.renderAllHelpers();
    expect(notices(root)).toHaveLength(0);
    expect(controls.hidden).toBe(false);
    expect(list.textContent).toBe('No helpers defined for this game.');
  });

  it('subscribes update to both pending events; destroy unsubscribes them', () => {
    const subs = new Map();
    const ui = Object.create(HelperUI.prototype);
    Object.defineProperty(ui, 'eventBus', {
      value: { subscribe: (e, cb) => subs.set(e, cb), unsubscribe: (e) => subs.delete(e) },
    });
    ui.unsubscribeHandles = [];
    ui.update = vi.fn();
    ui._subscribeToEvents();
    subs.get('client:slotRulesPending')();
    subs.get('client:slotRulesPendingCleared')();
    expect(ui.update).toHaveBeenCalledTimes(2);
    ui.onPanelDestroy();
    expect(subs.has('client:slotRulesPending')).toBe(false);
    expect(subs.has('client:slotRulesPendingCleared')).toBe(false);
  });
});
