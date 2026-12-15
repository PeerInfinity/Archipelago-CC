/**
 * The Path Analyzer panel's waiting state (sdc-waiting-screen-3 (a)). Before: while this slot's rules were pending,
 * the panel analysed the LOADED rules (at boot the placeholder Adventure's) on demand, and an earlier analysis stayed
 * on screen. Now the REAL constructor applies the state at creation (a panel opened mid-wait) and on the 2 pending
 * events: the notice, the input row and the results hidden, the results dropped; `_performAnalysis` refuses; the
 * clear brings the input row and the prompt back.
 *
 * Mutants (all red): drop the `getSlotRulesPending()` branch of _applyRulesPending → the pending rows; drop
 * `clearRulesPendingNotice` → the clear row; drop the subscription → the event row; drop BOTH refusals in
 * _performAnalysis (at entry, and in its timeout for a wait that starts meanwhile; either alone holds) → the refusal
 * row; drop the unsubscribe in onUnmount → the unmount row.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { setSlotRulesPending } from '../commonUI/rulesPendingNotice.js';
import { FakeEl, notices } from '../commonUI/rulesPendingNotice.testkit.js';

for (const m of ['log', 'info', 'warn', 'debug']) vi.spyOn(console, m).mockImplementation(() => {});

const bus = vi.hoisted(() => {
  const subs = new Map();
  return {
    subs,
    subscribe(event, cb) {
      if (!subs.has(event)) subs.set(event, new Set());
      subs.get(event).add(cb);
    },
    unsubscribe(event, cb) {
      subs.get(event)?.delete(cb);
    },
    emit(event, data) {
      for (const cb of subs.get(event) || []) cb(data);
    },
  };
});
const analyses = vi.hoisted(() => []);
vi.mock('./index.js', () => ({
  getPathAnalyzerPanelModuleId: () => 'pathAnalyzerPanel',
  setPathAnalyzerPanelUIInstance: () => {},
  getModuleDispatcher: () => null,
  getModuleEventBus: () => bus,
}));
vi.mock('../pathAnalyzer/pathAnalyzerUI.js', () => ({
  PathAnalyzerUI: class {
    performPathAnalysis(region) {
      analyses.push(region);
    }
    dispose() {}
  },
}));

const { PathAnalyzerPanelUI } = await import('./pathAnalyzerPanelUI.js');

/** A document whose elements are the testkit's, plus the few DOM calls _createUI makes. */
function domDocument() {
  const doc = {
    createElement: (tag) => Object.assign(new FakeEl(doc, tag), { addEventListener() {}, dataset: {} }),
  };
  return doc;
}

function makePanel() {
  return new PathAnalyzerPanelUI({ on() {} }, {}, 'pathAnalyzerPanel');
}

describe("Path Analyzer panel while this slot's rules are pending (sdc-waiting-screen-3)", () => {
  beforeEach(() => {
    vi.stubGlobal('document', domDocument());
    bus.subs.clear();
    analyses.length = 0;
  });
  afterEach(() => {
    setSlotRulesPending(null);
    vi.unstubAllGlobals();
  });

  it('opened mid-wait: the notice; input row and results hidden', () => {
    setSlotRulesPending({ game: 'Baking Adventure', kind: 'wait' });
    const ui = makePanel();
    expect(notices(ui.rootElement)).toHaveLength(1);
    expect(notices(ui.rootElement)[0].textContent).toContain("This room's Baking Adventure rules are not loaded yet.");
    expect([ui.inputSection.hidden, ui.resultsContainer.hidden]).toEqual([true, true]);
  });

  it('an earlier analysis is dropped when the wait starts; the clear brings the prompt and the input back', () => {
    const ui = makePanel();
    ui.resultsContainer.innerHTML = '<p>Adventure: 3 paths to Chalice Room</p>';
    setSlotRulesPending({ game: null, kind: 'lookup' });
    bus.emit('client:slotRulesPending', {});
    expect(ui.resultsContainer.textContent).toBe('');
    setSlotRulesPending(null);
    bus.emit('client:slotRulesPendingCleared', {});
    expect(notices(ui.rootElement)).toHaveLength(0);
    expect([ui.inputSection.hidden, ui.resultsContainer.hidden]).toEqual([false, false]);
    expect(ui.resultsContainer.textContent).toContain('Enter a region name');
  });

  it('never pending: untouched', () => {
    const ui = makePanel();
    expect(notices(ui.rootElement)).toHaveLength(0);
    expect(ui.inputSection.hidden).toBe(false);
  });

  it('an analysis asked for during the wait is refused (nothing runs on the loaded rules)', async () => {
    const ui = makePanel();
    ui.regionInput.value = 'Chalice Room';
    setSlotRulesPending({ game: 'Baking Adventure', kind: 'wait' });
    ui._performAnalysis();
    await new Promise((r) => setTimeout(r, 150));
    expect(analyses).toEqual([]);
  });

  it('onUnmount unsubscribes both pending events', () => {
    const ui = makePanel();
    expect(bus.subs.get('client:slotRulesPending')?.size).toBe(1);
    ui.onUnmount();
    expect(bus.subs.get('client:slotRulesPending')?.size).toBe(0);
    expect(bus.subs.get('client:slotRulesPendingCleared')?.size).toBe(0);
  });
});
