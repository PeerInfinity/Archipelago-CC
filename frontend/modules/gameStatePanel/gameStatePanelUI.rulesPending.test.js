/**
 * The Game State panel's waiting state (sdc-waiting-screen-3 (a)). Before: while this slot's rules were pending,
 * it showed the current region and path log of play in the LOADED rules (at boot the placeholder Adventure's). Now
 * the REAL `updateDisplay` (region / path / rulesLoaded events, and the 2 pending events) hides the content under
 * the notice; the clear restores it and fills it as usual.
 *
 * Mutants (all red): drop the `getSlotRulesPending()` gate → the pending row writes the region; drop
 * `clearRulesPendingNotice` → the notice survives the clear; drop the subscription → the subscription row.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { setSlotRulesPending } from '../commonUI/rulesPendingNotice.js';
import { fakeDocument, el, notices } from '../commonUI/rulesPendingNotice.testkit.js';

for (const m of ['log', 'info', 'warn', 'debug']) vi.spyOn(console, m).mockImplementation(() => {});

vi.mock('./index.js', () => ({ getModuleEventBus: () => null }));
vi.mock('../../app/core/centralRegistry.js', () => ({
  centralRegistry: {
    getPublicFunction: (_m, name) => (name === 'getCurrentRegion' ? () => 'Overworld' : null),
  },
}));

const { GameStatePanelUI } = await import('./gameStatePanelUI.js');

function panel() {
  const doc = fakeDocument();
  const root = el(doc);
  const heading = el(doc, '', root, 'h3');
  const content = el(doc, '', root);
  content.className = 'game-state-content';
  const region = el(doc, '', content, 'span');
  region.textContent = 'Loading...';
  const ui = Object.create(GameStatePanelUI.prototype);
  Object.assign(ui, { rootElement: root, currentRegionElement: region, pathEntriesElement: null,
    updateManaDisplay() {}, updateRegionXPDisplay() {} });
  return { ui, root, heading, content, region };
}

describe("Game State panel while this slot's rules are pending (sdc-waiting-screen-3)", () => {
  afterEach(() => setSlotRulesPending(null));

  it('pending: the content hidden under the notice, the region not written', () => {
    setSlotRulesPending({ game: 'Baking Adventure', kind: 'wait' });
    const { ui, root, heading, content, region } = panel();
    ui.updateDisplay();
    expect(notices(root)).toHaveLength(1);
    expect(content.hidden).toBe(true);
    expect(heading.hidden).toBe(false);
    expect(region.textContent).toBe('Loading...');
  });

  it('cleared: the notice goes, the content comes back and is filled', () => {
    setSlotRulesPending({ game: 'Baking Adventure', kind: 'wait' });
    const { ui, root, content, region } = panel();
    ui.updateDisplay();
    setSlotRulesPending(null);
    ui.updateDisplay();
    expect(notices(root)).toHaveLength(0);
    expect(content.hidden).toBe(false);
    expect(region.textContent).toBe('Overworld');
  });

  it('setupEventListeners subscribes updateDisplay to both pending events, with unsubscribe handles', () => {
    const subs = new Map();
    const ui = Object.create(GameStatePanelUI.prototype);
    Object.defineProperty(ui, 'eventBus', { value: { subscribe: (e, cb) => (subs.set(e, cb), () => subs.delete(e)) } });
    ui.unsubscribeHandles = [];
    ui.updateDisplay = vi.fn();
    ui.setupEventListeners();
    subs.get('client:slotRulesPending')();
    subs.get('client:slotRulesPendingCleared')();
    expect(ui.updateDisplay).toHaveBeenCalledTimes(2);
    for (const off of ui.unsubscribeHandles) off();
    expect(subs.has('client:slotRulesPending')).toBe(false);
  });
});
