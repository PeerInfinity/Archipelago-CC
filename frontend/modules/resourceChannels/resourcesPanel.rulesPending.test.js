/**
 * The Resources panel's waiting state (sdc-waiting-screen-3 (a)). Before: while this slot's rules were pending, it
 * listed the mana and the shared resources of the LOADED world's substrates. Now the REAL `render` (construction,
 * ledger / mana / rulesLoaded / substrate events, and the 2 pending events) shows the notice only; the clear renders
 * as usual.
 *
 * Mutants: drop the `getSlotRulesPending()` gate → red (the pending rows show the mana); drop the 2 events from the
 * subscription list → red (the event row). Dropping `clearRulesPendingNotice` stays GREEN by design: render()
 * rebuilds the root (replaceChildren), so the notice goes with it; the clear only drops the helper's WeakMap entry.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setSlotRulesPending } from '../commonUI/rulesPendingNotice.js';
import { FakeEl, notices } from '../commonUI/rulesPendingNotice.testkit.js';

for (const m of ['log', 'info', 'warn', 'debug']) vi.spyOn(console, m).mockImplementation(() => {});

const bus = vi.hoisted(() => {
  const subs = new Map();
  return {
    subs,
    subscribe(event, cb) {
      subs.set(event, cb);
      return () => subs.delete(event);
    },
    emit: (event) => subs.get(event)?.(),
  };
});
vi.mock('../../app/core/eventBus.js', () => ({ default: bus }));
vi.mock('../gameState/singleton.js', () => ({
  getGameStateSingleton: () => ({ getCurrentMana: () => 7, getMaxMana: () => 10 }),
}));

const { ResourcesPanel } = await import('./resourcesPanel.js');

class DomEl extends FakeEl {
  replaceChildren(...cs) {
    this.textContent = '';
    cs.forEach((c) => this.appendChild(c));
  }
}
function domDocument() {
  const doc = { createElement: (tag) => new DomEl(doc, tag) };
  return doc;
}
const mana = (root) => root.descendants().filter((d) => d.getAttribute('data-testid') === 'resources-mana');

describe("Resources panel while this slot's rules are pending (sdc-waiting-screen-3)", () => {
  let host;
  beforeEach(() => {
    vi.stubGlobal('document', domDocument());
    bus.subs.clear();
    host = { element: document.createElement('div'), on() {} };
  });
  afterEach(() => {
    setSlotRulesPending(null);
    vi.unstubAllGlobals();
  });

  it('opened mid-wait: the notice only, no mana', () => {
    setSlotRulesPending({ game: 'Baking Adventure', kind: 'wait' });
    const panel = new ResourcesPanel(host);
    expect(notices(panel.root)).toHaveLength(1);
    expect(mana(panel.root)).toHaveLength(0);
  });

  it('the events: a wait replaces the content with the notice, the clear renders it again', () => {
    const panel = new ResourcesPanel(host);
    expect(mana(panel.root)).toHaveLength(1);
    setSlotRulesPending({ game: null, kind: 'lookup' });
    bus.emit('client:slotRulesPending');
    expect(notices(panel.root)).toHaveLength(1);
    expect(mana(panel.root)).toHaveLength(0);
    setSlotRulesPending(null);
    bus.emit('client:slotRulesPendingCleared');
    expect(notices(panel.root)).toHaveLength(0);
    expect(mana(panel.root)).toHaveLength(1);
  });
});
