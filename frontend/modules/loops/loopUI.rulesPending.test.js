/**
 * The Loops panel's waiting state (sdc-waiting-screen-3 (a)). Before: while this slot's rules were pending, the
 * panel rendered the LOADED rules' region blocks, queue, mana and "inactive / no cost data" messages, with the
 * controls that run the queue and generate costs on those rules. Now the REAL `renderLoopPanel` (every render path:
 * eventCoordinator's rulesLoaded / snapshot / queue handlers, and the 2 pending events) hides every child of the
 * panel under the notice and renders nothing; the clear restores exactly those and renders as usual.
 *
 * Mutants (all red): drop the `getSlotRulesPending()` gate → the renderer runs while pending; drop
 * `clearRulesPendingNotice` → the notice and the hidden areas survive the clear; let the helper hide its own notice
 * (drop `el === state.notice`) → the second pending render hides the notice.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { LoopUI } from './loopUI.js';
import { setSlotRulesPending } from '../commonUI/rulesPendingNotice.js';
import { fakeDocument, el, notices } from '../commonUI/rulesPendingNotice.testkit.js';

/** The panel's skeleton (createRootElement's three areas) and a renderer that records its calls. */
function panel() {
  const doc = fakeDocument();
  const root = el(doc);
  const controls = el(doc, '', root);
  controls.className = 'control-group loop-controls';
  const fixed = el(doc, 'loop-fixed-area', root);
  const regions = el(doc, 'loop-regions-area', root);
  const inactive = el(doc, '', root);
  inactive.className = 'loop-inactive-message';
  inactive.hidden = true; // hidden before the wait: must stay hidden after the clear
  const rendered = [];
  const ui = Object.create(LoopUI.prototype);
  Object.assign(ui, {
    rootElement: root,
    loopRenderer: { renderLoopPanel: (...args) => rendered.push(args) },
    _applyPoolName: () => {},
    getActionQueue: () => [],
  });
  return { ui, root, controls, fixed, regions, inactive, rendered };
}

describe("Loops panel while this slot's rules are pending (sdc-waiting-screen-3)", () => {
  afterEach(() => setSlotRulesPending(null));

  it('pending: every area hidden, the notice shown, nothing rendered — and a second render keeps the notice', () => {
    setSlotRulesPending({ game: 'Baking Adventure', kind: 'wait' });
    const { ui, root, controls, fixed, regions, rendered } = panel();
    ui.renderLoopPanel();
    ui.renderLoopPanel(); // a snapshot / queue event during the wait
    expect(notices(root)).toHaveLength(1);
    expect(notices(root)[0].hidden).toBe(false);
    expect(notices(root)[0].textContent).toContain("This room's Baking Adventure rules are not loaded yet.");
    expect([controls.hidden, fixed.hidden, regions.hidden]).toEqual([true, true, true]);
    expect(rendered).toHaveLength(0);
  });

  it('cleared: the notice goes, only what it hid comes back, and the renderer runs', () => {
    setSlotRulesPending({ game: null, kind: 'lookup' });
    const { ui, root, controls, fixed, regions, inactive, rendered } = panel();
    ui.renderLoopPanel();
    setSlotRulesPending(null);
    ui.renderLoopPanel();
    expect(notices(root)).toHaveLength(0);
    expect([controls.hidden, fixed.hidden, regions.hidden]).toEqual([false, false, false]);
    expect(inactive.hidden).toBe(true);
    expect(rendered).toHaveLength(1);
  });

  it('never pending: untouched, rendered', () => {
    const { ui, root, rendered } = panel();
    ui.renderLoopPanel();
    expect(notices(root)).toHaveLength(0);
    expect(rendered).toHaveLength(1);
  });
});

// The re-render on the 2 events is eventCoordinator.test.js's "registers all expected event names" row.
