/**
 * The Spoiler Checklist's waiting state (sdc-waiting-screen-3 (a)). Before: while this slot's rules were pending,
 * the panel listed the LOADED preset's spheres and locations (at boot the placeholder Adventure's), with
 * click-to-check. Now the REAL `updateDisplay` (every render path: snapshots, sphere events, rulesLoaded, settings,
 * and the 2 pending events) empties the list, hides the controls and the sync line, and shows the notice; once
 * cleared, the list renders again and the sync line follows its own rule.
 *
 * Mutants (all red): drop the `getSlotRulesPending()` gate → the pending row renders spheres; drop
 * `clearRulesPendingNotice` → the notice survives the clear; drop the RULES_PENDING_EVENTS subscription → the
 * subscription row; drop the `_updateSyncStatusLine` restore → the sync line stays hidden while simulating.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { setSlotRulesPending } from '../commonUI/rulesPendingNotice.js';
import { fakeDocument, el, notices } from '../commonUI/rulesPendingNotice.testkit.js';

for (const m of ['log', 'info', 'warn', 'debug']) vi.spyOn(console, m).mockImplementation(() => {});

vi.mock('../stateManager/index.js', () => ({
  stateManagerProxySingleton: { getStaticData: () => ({}), getLatestStateSnapshot: () => ({ checkedLocations: [] }) },
}));
vi.mock('../shared/ruleEngine.js', () => ({ evaluateRule: () => true }));
vi.mock('../shared/snapshotInterface.js', () => ({ createSnapshotInterface: () => ({}) }));
vi.mock('../commonUI/index.js', () => ({ default: {}, debounce: (f) => f }));
vi.mock('./index.js', () => ({ getModuleEventBus: () => null, getCrossPlayerItemSync: () => ({ findFrontierSphere: () => null }) }));
vi.mock('./crossPlayerItemSync.js', () => ({ compareSphereIndex: () => 0 }));
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async (_k, d) => d } }));

const { SpoilerChecklistUI } = await import('./spoilerChecklistUI.js');

/** A bare panel with the real skeleton's parts and one boot sphere; renderIntegerSphere records its calls. */
function panel({ simulating = false } = {}) {
  const doc = fakeDocument();
  const root = el(doc);
  const controls = el(doc, '', root);
  const sync = el(doc, '', root);
  sync.style.display = simulating ? 'block' : 'none';
  const list = el(doc, '', root);
  const bootRow = el(doc, '', list);
  bootRow.textContent = 'Sphere 1: Chalice Room';
  const rendered = [];
  const ui = Object.create(SpoilerChecklistUI.prototype);
  Object.assign(ui, {
    rootElement: root, controlsElement: controls, syncStatusLine: sync, checklistContainer: list,
    isInitialized: true, simulateReceivedItems: simulating,
    sphereState: {
      getMultiworldSphereData: () => [{ integerSphere: 1 }], getCurrentSphere: () => null,
      getPerSphereReceivedItems: () => ({}),
    },
    renderIntegerSphere: (i) => {
      rendered.push(i);
      return doc.createElement('div');
    },
    // Stands in for the real one's display rule (shown only while simulating): its sync bookkeeping needs the module.
    _updateSyncStatusLine() {
      this.syncStatusLine.style.display = this.simulateReceivedItems ? 'block' : 'none';
    },
  });
  return { ui, root, controls, sync, list, rendered };
}

describe("Spoiler Checklist while this slot's rules are pending (sdc-waiting-screen-3)", () => {
  afterEach(() => setSlotRulesPending(null));

  it.each(['wait', 'builder', 'overlay', 'lookup'])('%s: the list emptied, controls + sync line hidden, the notice', (kind) => {
    setSlotRulesPending({ game: 'Baking Adventure', kind });
    const { ui, root, controls, sync, list, rendered } = panel({ simulating: true });
    ui.updateDisplay();
    ui.updateDisplay(); // a snapshot during the wait
    expect(notices(root)).toHaveLength(1);
    expect(list.textContent).toBe('');
    expect(controls.hidden).toBe(true);
    expect(sync.style.display).toBe('none');
    expect(rendered).toEqual([]);
  });

  it('cleared: the notice goes, the controls come back, the list renders, the sync line follows its rule', () => {
    setSlotRulesPending({ game: 'Baking Adventure', kind: 'wait' });
    const { ui, root, controls, sync, rendered } = panel({ simulating: true });
    ui.updateDisplay();
    setSlotRulesPending(null);
    ui.updateDisplay();
    expect(notices(root)).toHaveLength(0);
    expect(controls.hidden).toBe(false);
    expect(sync.style.display).toBe('block');
    expect(rendered).toEqual([1]);
  });

  it('never pending: untouched, rendered', () => {
    const { ui, root, controls, rendered } = panel();
    ui.updateDisplay();
    expect(notices(root)).toHaveLength(0);
    expect(controls.hidden).toBe(false);
    expect(rendered).toEqual([1]);
  });

  it('initialize subscribes updateDisplay to both pending events', async () => {
    const subs = new Map();
    const ui = Object.create(SpoilerChecklistUI.prototype);
    Object.defineProperty(ui, 'eventBus', {
      value: { subscribe: (e, cb) => subs.set(e, cb), unsubscribe() {} },
    });
    ui.rootElement = null;
    ui.updateDisplay = vi.fn();
    ui._updateCurrentPlayerId = () => {};
    vi.doMock('../sphereState/singleton.js', () => ({ getSphereStateSingleton: () => ({}) }));
    vi.doMock('../locations/index.js', () => ({ getDispatcher: () => null }));
    await ui.initialize();
    ui.updateDisplay.mockClear();
    subs.get('client:slotRulesPending')();
    subs.get('client:slotRulesPendingCleared')();
    expect(ui.updateDisplay).toHaveBeenCalledTimes(2);
  });
});
