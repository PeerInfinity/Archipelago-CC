/**
 * The Region Graph's waiting state (sdc-waiting-screen item 1): while this slot's rules are pending, the graph of the
 * loaded (boot) rules is covered (visibility: cytoscape's box keeps its size) under the notice; cleared, it shows
 * again (the slot's rulesLoaded rebuilds it as usual). The REAL `subscribeToEvents` wires both events and reads the
 * flag at once, so a panel mounted mid-wait is right too.
 *
 * Mutant: drop the two RULES_PENDING_EVENTS subscriptions and the event rows stay unchanged (red); drop the
 * immediate `applyRulesPendingState()` and the late-mount row is red.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('./index.js', () => ({
  getNodeLabelProvider: () => null,
  getEdgeVisibilityFilter: () => null,
  getAccessibilityVisibilityFilter: () => null,
  getModuleEventBus: () => ({ publish() {} }),
  moduleDispatcher: null,
}));
vi.mock('../stateManager/index.js', () => ({
  stateManagerProxySingleton: { getStaticData: () => null, getLatestStateSnapshot: () => null, getStartRegions: () => [] },
  getLastRawJsonData: () => null,
}));
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async (k, d) => d, updateSetting: async () => {} } }));
vi.mock('../gameState/singleton.js', () => ({ getGameStateSingleton: () => null }));
vi.mock('../discovery/singleton.js', () => ({ default: {} }));
vi.mock('../shared/ruleEngine.js', () => ({ evaluateRule: () => true }));
vi.mock('../shared/snapshotInterface.js', () => ({ createSnapshotInterface: () => ({}) }));

const { RegionGraphUI } = await import('./regionGraphUI.js');
const { setSlotRulesPending, RULES_PENDING_EVENTS } = await import('../commonUI/rulesPendingNotice.js');
const { fakeDocument, notices } = await import('../commonUI/rulesPendingNotice.testkit.js');

/** A bus that keeps its handlers, so the test can fire an event at the REAL subscriptions. */
function bus() {
  const handlers = new Map();
  return {
    handlers,
    subscribe(event, fn) {
      if (!handlers.has(event)) handlers.set(event, new Set());
      handlers.get(event).add(fn);
      return () => handlers.get(event).delete(fn);
    },
    publish(event, data) { for (const fn of handlers.get(event) ?? []) fn(data); },
  };
}

function panel() {
  const doc = fakeDocument();
  const ui = Object.create(RegionGraphUI.prototype);
  ui.rootElement = doc.createElement('div');
  ui.graphContainer = doc.createElement('div');
  ui.rootElement.appendChild(ui.graphContainer);
  ui.eventBus = bus();
  // The constructor's bot-plan layer (bot-plan-path), which the real subscribeToEvents now reads.
  ui.botPlanLayer = { setEnabled() {}, onPlanUpdated() {} };
  return ui;
}

afterEach(() => setSlotRulesPending(null));

describe("Region Graph while this slot's rules are pending", () => {
  it.each(['builder', 'overlay', 'wait'])('%s: the published event covers the graph under the notice; the clear shows it', (kind) => {
    const ui = panel();
    ui.subscribeToEvents();
    expect(notices(ui.rootElement)).toHaveLength(0);
    setSlotRulesPending({ game: 'Baking Adventure', kind });
    ui.eventBus.publish(RULES_PENDING_EVENTS[0], { game: 'Baking Adventure', kind });
    expect(notices(ui.rootElement)).toHaveLength(1);
    expect(ui.graphContainer.style.visibility).toBe('hidden');
    expect(ui.rootElement.children).toContain(ui.graphContainer);

    setSlotRulesPending(null);
    ui.eventBus.publish(RULES_PENDING_EVENTS[1], {});
    expect(notices(ui.rootElement)).toHaveLength(0);
    expect(ui.graphContainer.style.visibility).toBe('');
    ui.unsubscribeRulesPending();
  });

  it('a panel mounted mid-wait shows the notice at once', () => {
    setSlotRulesPending({ game: 'Baking Adventure', kind: 'wait' });
    const ui = panel();
    ui.subscribeToEvents();
    expect(notices(ui.rootElement)).toHaveLength(1);
  });
});
