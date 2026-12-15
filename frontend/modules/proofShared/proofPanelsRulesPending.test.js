/**
 * The proof panels' waiting state (sdc-waiting-screen-3 (a)). Before: while this slot's rules were pending, Proof
 * Graph and Proof Queue kept showing the LOADED proof world (when one was loaded before the connect) with its Check
 * buttons and clickable nodes. Now `_applyRulesPending` (at _attachListeners, i.e. mount, and on the 2 pending
 * events): Proof Graph hides its header, toolbar and status and COVERS the graph (its box kept for Cytoscape); Proof
 * Queue hides every part; both under the notice. The clear restores exactly those.
 *
 * Mutants (all red): drop the show branch (either panel) → its pending row; drop the clear branch → its clear row;
 * drop the 2 subscriptions → the subscription row.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { setSlotRulesPending } from '../commonUI/rulesPendingNotice.js';
import { fakeDocument, el, notices } from '../commonUI/rulesPendingNotice.testkit.js';

for (const m of ['log', 'info', 'warn', 'debug']) vi.spyOn(console, m).mockImplementation(() => {});

vi.mock('../stateManager/index.js', () => ({
  stateManagerProxySingleton: { getLatestStateSnapshot: () => null, getStaticData: () => null },
}));

import { ProofGraphUI } from '../proofGraph/proofGraphUI.js';
import { ProofQueueUI } from '../proofQueue/proofQueueUI.js';

function graphPanel() {
  const doc = fakeDocument();
  const root = el(doc);
  const ui = Object.create(ProofGraphUI.prototype);
  Object.assign(ui, {
    rootElement: root,
    _headerEl: el(doc, '', root), _toolbarEl: el(doc, '', root), _graphContainer: el(doc, '', root), _statusEl: el(doc, '', root),
  });
  return { ui, root };
}

function queuePanel() {
  const doc = fakeDocument();
  const root = el(doc);
  const parts = [el(doc, '', root), el(doc, '', root), el(doc, '', root)];
  const ui = Object.create(ProofQueueUI.prototype);
  ui.rootElement = root;
  return { ui, root, parts };
}

afterEach(() => setSlotRulesPending(null));

describe("Proof Graph while this slot's rules are pending (sdc-waiting-screen-3)", () => {
  it('pending: header/toolbar/status hidden, the graph covered (box kept), the notice', () => {
    setSlotRulesPending({ game: 'Metamath', kind: 'builder' });
    const { ui, root } = graphPanel();
    ui._applyRulesPending();
    expect(notices(root)).toHaveLength(1);
    expect([ui._headerEl.hidden, ui._toolbarEl.hidden, ui._statusEl.hidden]).toEqual([true, true, true]);
    expect(ui._graphContainer.style.visibility).toBe('hidden');
    expect(ui._graphContainer.hidden).toBe(false);
  });

  it('cleared: exactly those come back', () => {
    setSlotRulesPending({ game: 'Metamath', kind: 'builder' });
    const { ui, root } = graphPanel();
    ui._applyRulesPending();
    setSlotRulesPending(null);
    ui._applyRulesPending();
    expect(notices(root)).toHaveLength(0);
    expect([ui._headerEl.hidden, ui._toolbarEl.hidden, ui._statusEl.hidden]).toEqual([false, false, false]);
    expect(ui._graphContainer.style.visibility).toBe('');
  });

  it('_attachListeners subscribes it to both pending events and applies it now', () => {
    const subs = new Map();
    const ui = Object.create(ProofGraphUI.prototype);
    Object.defineProperty(ui, 'eventBus', { value: { subscribe: (e, cb) => (subs.set(e, cb), () => {}) } });
    ui.unsubscribeHandles = [];
    ui.rootElement = null;
    ui._applyRulesPending = vi.fn();
    ui.destroy = () => {}; // _attachListeners clears old subscriptions first
    ui._attachListeners();
    expect(ui._applyRulesPending).toHaveBeenCalledTimes(1);
    subs.get('client:slotRulesPending')();
    subs.get('client:slotRulesPendingCleared')();
    expect(ui._applyRulesPending).toHaveBeenCalledTimes(3);
  });
});

describe("Proof Queue while this slot's rules are pending (sdc-waiting-screen-3)", () => {
  it('pending: every part hidden under the notice; cleared: they come back', () => {
    setSlotRulesPending({ game: 'Metamath', kind: 'builder' });
    const { ui, root, parts } = queuePanel();
    ui._applyRulesPending();
    ui._applyRulesPending();
    expect(notices(root)).toHaveLength(1);
    expect(notices(root)[0].hidden).toBe(false);
    expect(parts.map((p) => p.hidden)).toEqual([true, true, true]);
    setSlotRulesPending(null);
    ui._applyRulesPending();
    expect(notices(root)).toHaveLength(0);
    expect(parts.map((p) => p.hidden)).toEqual([false, false, false]);
  });

  it('_attachListeners subscribes it to both pending events and applies it now', () => {
    const subs = new Map();
    const ui = Object.create(ProofQueueUI.prototype);
    Object.defineProperty(ui, 'eventBus', { value: { subscribe: (e, cb) => (subs.set(e, cb), () => {}) } });
    ui.unsubscribeHandles = [];
    ui.rootElement = null;
    ui._applyRulesPending = vi.fn();
    ui.destroy = () => {}; // _attachListeners clears old subscriptions first
    ui._attachListeners();
    expect(ui._applyRulesPending).toHaveBeenCalledTimes(1);
    subs.get('client:slotRulesPending')();
    subs.get('client:slotRulesPendingCleared')();
    expect(ui._applyRulesPending).toHaveBeenCalledTimes(3);
  });
});
