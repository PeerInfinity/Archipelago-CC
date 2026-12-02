/**
 * The Inventory panel's waiting state (sdc-waiting-screen-2 (f)). Before: while this slot's rules were pending (a
 * build, an overlay, or the logged-in wait), the panel listed the LOADED rules' items — at boot the placeholder
 * Adventure catalog, behind "Show unowned items" — as if they were this slot's, and a click added one to the boot
 * inventory. Now the REAL `updateDisplay` (every render path ends there: initializeUI, a late mount, rulesLoaded,
 * snapshots) hides both lists and the controls that reveal them and shows the notice; once cleared, the same DOM
 * comes back.
 *
 * Mutants (all red): delete the `getSlotRulesPending()` gate in updateDisplay → the pending rows show the boot
 * items; drop `clearRulesPendingNotice` → the notice survives the clear; drop the RULES_PENDING_EVENTS subscription →
 * the subscription row is red.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { setSlotRulesPending } from '../commonUI/rulesPendingNotice.js';
import { fakeDocument, el, notices } from '../commonUI/rulesPendingNotice.testkit.js';

for (const m of ['log', 'info', 'warn', 'debug']) vi.spyOn(console, m).mockImplementation(() => {});

vi.mock('../stateManager/index.js', () => ({
  stateManagerProxySingleton: { getLatestStateSnapshot: () => ({ inventory: {} }), getStaticData: () => null },
}));
vi.mock('../client/core/messageHandler.js', () => ({ default: {} }));
vi.mock('./index.js', () => ({ getDispatcher: () => null, getModuleEventBus: () => null }));
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async (_k, d) => d } }));

const { InventoryUI } = await import('./inventoryUI.js');

/** A bare panel on the real prototype, its skeleton as createRootElement makes it, holding the boot items. */
function panel() {
  const doc = fakeDocument();
  const root = el(doc);
  root.className = 'inventory-panel-container panel-container';
  const header = el(doc, '', root);
  header.className = 'inventory-header';
  const controls = el(doc, '', root);
  controls.className = 'inventory-controls';
  const grouped = el(doc, 'inventory-groups', root);
  const flat = el(doc, 'inventory-flat', root);
  const bootItem = el(doc, '', flat);
  bootItem.className = 'item-container';
  bootItem.textContent = 'Left Difficulty Switch';
  const ui = Object.create(InventoryUI.prototype);
  // No rendered item buttons: the per-item loop needs only the keys; the boot catalog stands in the flat list.
  Object.assign(ui, { rootElement: root, groupedContainer: grouped, flatContainer: flat, itemData: {},
    showCategories: false, showUnowned: true });
  return { ui, root, controls, grouped, flat };
}

describe('Inventory panel while this slot\'s rules are pending (sdc-waiting-screen-2 (f))', () => {
  afterEach(() => setSlotRulesPending(null));

  it.each(['builder', 'overlay', 'wait'])('%s: the lists and controls hidden, the notice shown', (kind) => {
    setSlotRulesPending({ game: 'Baking Adventure', kind });
    const { ui, root, controls, grouped, flat } = panel();
    ui.updateDisplay();
    expect(notices(root)).toHaveLength(1);
    expect(notices(root)[0].textContent).toContain("This room's Baking Adventure rules are not loaded yet.");
    expect([controls.hidden, grouped.hidden, flat.hidden]).toEqual([true, true, true]);
    expect(flat.style.display).toBeUndefined(); // the render stopped at the gate
  });

  it('cleared: the notice goes, the same lists come back and render', () => {
    setSlotRulesPending({ game: 'Baking Adventure', kind: 'wait' });
    const { ui, root, controls, grouped, flat } = panel();
    ui.updateDisplay();
    setSlotRulesPending(null);
    ui.updateDisplay();
    expect(notices(root)).toHaveLength(0);
    expect([controls.hidden, grouped.hidden, flat.hidden]).toEqual([false, false, false]);
    expect(flat.style.display).toBe(''); // the flat list is shown (showCategories off)
    expect(grouped.style.display).toBe('none');
  });

  it('never pending: untouched (no notice, nothing hidden)', () => {
    const { ui, root, controls, flat } = panel();
    ui.updateDisplay();
    expect(notices(root)).toHaveLength(0);
    expect([controls.hidden, flat.hidden]).toEqual([false, false]);
  });

  it('subscribes to both pending events, which re-render', async () => {
    const subs = new Map();
    const { ui, root } = panel();
    Object.defineProperty(ui, 'eventBus', {
      value: { subscribe: (e, cb) => { subs.set(e, cb); return () => subs.delete(e); } },
    });
    ui.unsubscribeHandles = [];
    ui.attachEventBusListeners();
    expect(subs.has('client:slotRulesPending')).toBe(true);
    expect(subs.has('client:slotRulesPendingCleared')).toBe(true);
    setSlotRulesPending({ game: 'Baking Adventure', kind: 'wait' });
    subs.get('client:slotRulesPending')({});
    expect(notices(root)).toHaveLength(1);
    setSlotRulesPending(null);
    subs.get('client:slotRulesPendingCleared')({});
    expect(notices(root)).toHaveLength(0);
  });
});
