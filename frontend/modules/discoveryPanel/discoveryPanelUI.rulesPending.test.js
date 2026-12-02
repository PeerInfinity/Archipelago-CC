/**
 * The Discovery panel's waiting state (sdc-waiting-screen-3 (a)). Before: while this slot's rules were pending, its
 * Discovered Regions / Locations / Exits lists showed the LOADED rules' (at boot the placeholder Adventure's). Now
 * the REAL `updateDataDisplay` (rulesLoaded, discovery changes, a rebuild of the sections, and the 2 pending events)
 * hides the three lists under the notice; the settings stay; the clear restores them and fills them as usual.
 *
 * Mutants (all red): drop the `getSlotRulesPending()` gate → the pending row fills the lists; drop
 * `clearRulesPendingNotice` → the notice survives the clear; drop the RULES_PENDING_EVENTS subscription → the
 * subscription row.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { setSlotRulesPending } from '../commonUI/rulesPendingNotice.js';
import { fakeDocument, el, notices } from '../commonUI/rulesPendingNotice.testkit.js';

for (const m of ['log', 'info', 'warn', 'debug']) vi.spyOn(console, m).mockImplementation(() => {});

vi.mock('./index.js', () => ({ getModuleEventBus: () => null }));
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async (_k, d) => d } }));
vi.mock('../discovery/singleton.js', () => ({ default: {} }));
vi.mock('../stateManager/index.js', () => ({ stateManagerProxySingleton: { getStaticData: () => null } }));
vi.mock('../commonUI/index.js', () => ({ debounce: (f) => f }));

const { DiscoveryPanelUI } = await import('./discoveryPanelUI.js');

function panel() {
  const doc = fakeDocument();
  const debug = el(doc);
  const settings = el(doc, '', debug);
  const sections = [el(doc, '', debug), el(doc, '', debug), el(doc, '', debug)];
  const filled = [];
  const ui = Object.create(DiscoveryPanelUI.prototype);
  Object.assign(ui, {
    isInitialized: true, debugContainer: debug,
    regionSection: sections[0], locationSection: sections[1], exitSection: sections[2],
    updateRegionsDisplay: () => filled.push('regions'),
    updateLocationsDisplay: () => filled.push('locations'),
    updateExitsDisplay: () => filled.push('exits'),
  });
  return { ui, debug, settings, sections, filled };
}

describe("Discovery panel while this slot's rules are pending (sdc-waiting-screen-3)", () => {
  afterEach(() => setSlotRulesPending(null));

  it('pending: the three lists hidden under the notice, nothing filled, the settings stay', () => {
    setSlotRulesPending({ game: 'Baking Adventure', kind: 'builder' });
    const { ui, debug, settings, sections, filled } = panel();
    ui.updateDataDisplay();
    expect(notices(debug)).toHaveLength(1);
    expect(sections.map((s) => s.hidden)).toEqual([true, true, true]);
    expect(settings.hidden).toBe(false);
    expect(filled).toEqual([]);
  });

  it('cleared: the notice goes, the lists come back and are filled', () => {
    setSlotRulesPending({ game: 'Baking Adventure', kind: 'builder' });
    const { ui, debug, sections, filled } = panel();
    ui.updateDataDisplay();
    setSlotRulesPending(null);
    ui.updateDataDisplay();
    expect(notices(debug)).toHaveLength(0);
    expect(sections.map((s) => s.hidden)).toEqual([false, false, false]);
    expect(filled).toEqual(['regions', 'locations', 'exits']);
  });

  it('subscribeToEvents subscribes updateDataDisplay to both pending events (and keeps their unsubscribes)', () => {
    const subs = new Map();
    const ui = Object.create(DiscoveryPanelUI.prototype);
    Object.defineProperty(ui, 'eventBus', { value: { subscribe: (e, cb) => (subs.set(e, cb), () => subs.delete(e)) } });
    ui.unsubscribeHandles = [];
    ui.updateDataDisplay = vi.fn();
    ui.subscribeToEvents();
    subs.get('client:slotRulesPending')();
    subs.get('client:slotRulesPendingCleared')();
    expect(ui.updateDataDisplay).toHaveBeenCalledTimes(2);
    for (const off of ui.unsubscribeHandles) off();
    expect(subs.size).toBe(0);
  });
});
