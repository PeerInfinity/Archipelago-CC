/**
 * The `__swfBridge` iframe panels' waiting state (sdc-waiting-screen-3): one change in
 * `createSubstrateIframePanelClass` covers flash, bounce, cloudberry and noiz2sa. While this slot's rules are pending
 * the game iframe is covered (visibility: it keeps its box and keeps running; nothing is posted into it) under the
 * notice; cleared, it shows again. The REAL constructor / onMount / reload / destroy run against a fake DOM and bus.
 *
 * Mutants run (each red unless said, file restored and `cmp`-checked after):
 *  1. `_applyRulesPending` without its show branch                  → rows (a), (b), (d1), (d2), late-event red.
 *  2. `_applyRulesPending` without its clear branch                 → rows (b), (d1), (d2) red.
 *  3. `destroy()` without its `clearRulesPendingNotice`             → row (d1) red.
 *  3b. `_reloadIfChanged` without its `_applyRulesPending()`        → GREEN: the reload swaps the SAME element's src,
 *     so the cover already follows it; the call is belt-and-braces, and row (d2) pins the behaviour, not the call.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

const bus = vi.hoisted(() => {
  const handlers = new Map();
  return {
    handlers,
    subscribe(ev, fn) {
      if (!handlers.has(ev)) handlers.set(ev, new Set());
      handlers.get(ev).add(fn);
      return () => handlers.get(ev)?.delete(fn);
    },
    unsubscribe(ev, fn) { handlers.get(ev)?.delete(fn); },
    publish(ev, data) { for (const fn of [...(handlers.get(ev) ?? [])]) fn(data); },
    count(ev) { return handlers.get(ev)?.size ?? 0; },
  };
});

vi.mock('../../app/core/eventBus.js', () => ({ default: bus, eventBus: bus }));
vi.mock('../../app/core/centralRegistry.js', () => ({ centralRegistry: { getPublicFunction: (_m, f) => (f === 'getActiveSubstrate' ? () => active : null) } }));
vi.mock('./statusStrip.js', () => ({ SubstrateStatusStrip: class { constructor() { this.element = globalThis.document.createElement('div'); } destroy() {} } }));
vi.mock('../shared/substrateInactiveOverlay.js', () => ({
  SubstrateInactiveOverlay: class {
    constructor() { this.root = globalThis.document.createElement('div'); this.root.className = 'substrate-inactive-overlay'; }
    setVisible() {}
    update() {}
  },
}));

const { FlashSubstratePanel, createSubstrateIframePanelClass } = await import('./flashSubstratePanel.js');
const { setSlotRulesPending, RULES_PENDING_EVENTS } = await import('../commonUI/rulesPendingNotice.js');
const { fakeDocument, notices, withFocusAndFrameWindows, keySwallowed } = await import('../commonUI/rulesPendingNotice.testkit.js');

let active;
const HERE = { componentType: 'flashSubstratePanel' };
const PENDING = { game: 'Baking Adventure', kind: 'builder' };
const [SHOW_EVENT, CLEAR_EVENT] = RULES_PENDING_EVENTS;

// A cloudberry-shaped panel: a reload event swaps its page (waiting page -> build page), with a status strip above.
let page = 'waiting.html';
const SwappingPanel = createSubstrateIframePanelClass({
  componentType: 'swapPanel', title: 'Swap', iframeSrc: () => page, bridgeSrc: 'bridge.js',
  moduleName: 'swapTest', reloadEvent: 'swap:siteChanged', statusStrip: { loadRegionEvent: 'swap:loadRegion' },
});

beforeEach(() => {
  const doc = fakeDocument();
  const make = doc.createElement;
  doc.createElement = (tag) => Object.assign(make(tag), { addEventListener() {}, removeChild(c) { c.remove(); } });
  globalThis.document = doc;
  bus.handlers.clear();
  page = 'waiting.html';
  active = HERE;
});
afterEach(() => { setSlotRulesPending(null); delete globalThis.document; });

function mount(Cls = FlashSubstratePanel) {
  const panel = new Cls(null, {});
  panel.onMount({ setTitle() {} });
  return panel;
}
const iframesOf = (root) => root.querySelectorAll('.flashsub-iframe');

describe("Substrate iframe panels while this slot's rules are pending", () => {
  it('(a) pending at mount: the iframe is covered under one notice over the root', () => {
    setSlotRulesPending(PENDING);
    const panel = mount();
    expect(panel.iframe.style.visibility).toBe('hidden');
    const n = notices(panel.rootElement);
    expect(n).toHaveLength(1);
    expect(n[0].textContent).toContain('rules are not loaded yet');
    expect(n[0].style.position).toBe('absolute');
  });

  it('(b) the clear event restores the iframe and removes the notice', () => {
    setSlotRulesPending(PENDING);
    const panel = mount();
    setSlotRulesPending(null);
    bus.publish(CLEAR_EVENT, {});
    expect(notices(panel.rootElement)).toHaveLength(0);
    expect(panel.iframe.style.visibility).toBe('');
  });

  it('(c) nothing pending at mount: untouched', () => {
    const panel = mount();
    expect(notices(panel.rootElement)).toHaveLength(0);
    expect(panel.iframe.style.visibility).toBeUndefined();
  });

  it('a pending event after mount covers it (the status-strip panel too)', () => {
    const panel = mount(SwappingPanel);
    setSlotRulesPending(PENDING);
    bus.publish(SHOW_EVENT, PENDING);
    expect(panel.iframe.style.visibility).toBe('hidden');
    expect(notices(panel.rootElement)).toHaveLength(1);
    expect(panel.statusStrip.element.style.visibility).toBeUndefined();
  });

  it('(d1) re-mount mid-wait, then clear: no notice and no hidden iframe, old mount or new', () => {
    setSlotRulesPending(PENDING);
    const a = mount();
    const oldRoot = a.rootElement;
    const oldIframe = a.iframe;
    a.destroy();
    const b = mount();
    expect(b.iframe.style.visibility).toBe('hidden');
    expect(bus.count(CLEAR_EVENT)).toBe(1);

    setSlotRulesPending(null);
    bus.publish(CLEAR_EVENT, {});
    for (const root of [oldRoot, b.rootElement]) {
      expect(notices(root)).toHaveLength(0);
      for (const f of iframesOf(root)) expect(f.style.visibility || '').toBe('');
    }
    expect(oldIframe.style.visibility || '').toBe('');
  });

  it('(d2) the page swaps mid-wait (cloudberry: waiting page -> build page), then clear: nothing left covered', () => {
    setSlotRulesPending(PENDING);
    const panel = mount(SwappingPanel);
    page = 'build/index.html';
    bus.publish('swap:siteChanged', {});
    expect(panel.iframe.src).toBe('build/index.html');
    expect(panel.iframe.style.visibility).toBe('hidden');
    expect(notices(panel.rootElement)).toHaveLength(1);

    setSlotRulesPending(null);
    bus.publish(CLEAR_EVENT, {});
    expect(notices(panel.rootElement)).toHaveLength(0);
    for (const f of iframesOf(panel.rootElement)) expect(f.style.visibility || '').toBe('');
  });
});

describe("The iframe factory (flash / bounce / cloudberry / noiz2sa): no keys under the cover (sdc-frame-cover-input)", () => {
  it('the SET moves focus out of the game frame and its window swallows keydown/keypress; keyup passes', () => {
    withFocusAndFrameWindows();
    const panel = mount();
    globalThis.document.activeElement = panel.iframe;
    setSlotRulesPending(PENDING);
    bus.publish(SHOW_EVENT, PENDING);
    const [notice] = notices(panel.rootElement);
    expect(globalThis.document.activeElement).toBe(notice);
    expect(keySwallowed(panel.iframe.contentWindow, 'keydown')).toBe(true);
    expect(keySwallowed(panel.iframe.contentWindow, 'keypress')).toBe(true);
    expect(keySwallowed(panel.iframe.contentWindow, 'keyup')).toBe(false);
  });

  it('the clear lets keys through again and gives the game its focus back, with no reload', () => {
    withFocusAndFrameWindows();
    let shown = 0;
    bus.subscribe('textAdventureSubstrateWrapper:panelShown', () => { shown++; });
    const panel = mount();
    const src = panel.iframe.src;
    globalThis.document.activeElement = panel.iframe;
    setSlotRulesPending(PENDING);
    bus.publish(SHOW_EVENT, PENDING);
    setSlotRulesPending(null);
    bus.publish(CLEAR_EVENT, {});
    expect(keySwallowed(panel.iframe.contentWindow, 'keydown')).toBe(false);
    expect(panel.iframe.contentWindow.ls).toEqual([]);
    // At the clear the frame gets focus back.
    expect(globalThis.document.activeElement).toBe(panel.iframe);
    expect(panel.iframe.src).toBe(src);
  });

  it('a re-mount while pending is blocked at once; the destroyed mount keeps no guard', () => {
    withFocusAndFrameWindows();
    setSlotRulesPending(PENDING);
    const a = mount();
    const oldWindow = a.iframe.contentWindow;
    expect(keySwallowed(oldWindow)).toBe(true);
    a.destroy();
    const b = mount();
    expect(keySwallowed(b.iframe.contentWindow)).toBe(true);
    expect(oldWindow.ls).toEqual([]);
  });

  it('a swapped page (the cloudberry reload) is guarded while pending, at once and at its load', () => {
    withFocusAndFrameWindows();
    setSlotRulesPending(PENDING);
    const panel = mount(SwappingPanel);
    page = 'build.html';
    panel.iframe.contentWindow = { ls: [], addEventListener(t, f) { this.ls.push([t, f]); }, removeEventListener() {} };
    bus.publish('swap:siteChanged', {});
    expect(keySwallowed(panel.iframe.contentWindow)).toBe(true);
  });
});

describe('The iframe factory: no keys while the player is not in one of the game\'s regions', () => {
  const tell = (payload) => bus.publish('procgen:activeSubstrateChanged', payload);

  it.each([['the menu', null], ['another game', { componentType: 'other', label: 'Other' }]])(
    'to %s: the game\'s window swallows keys and the focus is on the cover; back: keys and focus as before', (_n, elsewhere) => {
      withFocusAndFrameWindows();
      const panel = mount();
      const { iframe } = panel;
      expect(keySwallowed(iframe.contentWindow)).toBe(false);
      globalThis.document.activeElement = iframe;
      tell(elsewhere);
      expect(globalThis.document.activeElement).toBe(panel._inactiveOverlay.root);
      iframe.focus(); // a tab shown again puts the focus back in: the keys still go nowhere
      expect([keySwallowed(iframe.contentWindow), keySwallowed(iframe.contentWindow, 'keyup')]).toEqual([true, false]);
      globalThis.document.activeElement = panel._inactiveOverlay.root;
      tell(HERE);
      expect([keySwallowed(iframe.contentWindow), globalThis.document.activeElement]).toEqual([false, iframe]);
      expect(iframe.contentWindow.ls).toEqual([]);
    });

  it('under both covers each holds the keys on its own', () => {
    withFocusAndFrameWindows();
    const panel = mount();
    const win = panel.iframe.contentWindow;
    tell(null);
    setSlotRulesPending(PENDING);
    bus.publish(SHOW_EVENT, PENDING);
    setSlotRulesPending(null);
    bus.publish(CLEAR_EVENT, {});
    expect(keySwallowed(win)).toBe(true);
    tell(HERE);
    expect(keySwallowed(win)).toBe(false);
  });
});
