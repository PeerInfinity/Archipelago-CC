/**
 * The Text Adventure wrapper's waiting state (sdc-waiting-screen-3): while this slot's rules are pending, the game
 * iframe is covered (visibility: it keeps its box and keeps running; nothing is posted into it) under the notice;
 * cleared, it shows again. The REAL constructor / onMount / destroy run against a fake DOM and a fake bus.
 *
 * Mutants run (each red, file restored and `cmp`-checked after):
 *  1. `_applyRulesPending` without its show branch            → rows (a), (b), (d), late-event red.
 *  2. `_applyRulesPending` without its clear branch           → rows (b), (d) red.
 *  3. `destroy()` without its `clearRulesPendingNotice`       → row (d) red (the old mount's iframe stays hidden).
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
vi.mock('../../app/core/centralRegistry.js', () => ({ centralRegistry: { getPublicFunction: () => null } }));
vi.mock('./textAdventureSubstrateWrapperLibrary.js', () => ({ substrateRegistryEntry: { panelComponentType: 'textAdventureSubstrateWrapperPanel' } }));
vi.mock('../shared/substrateInactiveOverlay.js', () => ({
  SubstrateInactiveOverlay: class {
    constructor() { this.root = globalThis.document.createElement('div'); this.root.className = 'substrate-inactive-overlay'; }
    setVisible() {}
    update() {}
  },
}));

const { TextAdventureSubstrateWrapperPanel } = await import('./textAdventureSubstrateWrapperPanel.js');
const { setSlotRulesPending, RULES_PENDING_EVENTS } = await import('../commonUI/rulesPendingNotice.js');
const { fakeDocument, notices, withFocusAndFrameWindows, keySwallowed } = await import('../commonUI/rulesPendingNotice.testkit.js');

const PENDING = { game: 'Baking Adventure', kind: 'wait' };
const [SHOW_EVENT, CLEAR_EVENT] = RULES_PENDING_EVENTS;

beforeEach(() => {
  const doc = fakeDocument();
  const make = doc.createElement;
  doc.createElement = (tag) => Object.assign(make(tag), { addEventListener() {}, removeChild(c) { c.remove(); } });
  globalThis.document = doc;
  bus.handlers.clear();
});
afterEach(() => { setSlotRulesPending(null); delete globalThis.document; });

function mount() {
  const panel = new TextAdventureSubstrateWrapperPanel(null, {});
  panel.onMount({ setTitle() {} });
  return panel;
}
const iframesOf = (root) => root.querySelectorAll('.tasw-iframe');

describe("Text Adventure wrapper while this slot's rules are pending", () => {
  it('(a) pending at mount: the iframe is covered under one notice', () => {
    setSlotRulesPending(PENDING);
    const panel = mount();
    expect(panel.iframe.style.visibility).toBe('hidden');
    const n = notices(panel.rootElement);
    expect(n).toHaveLength(1);
    expect(n[0].textContent).toContain('rules are not loaded yet');
    expect(n[0].style.position).toBe('absolute');
    expect(panel.rootElement.children).toContain(panel.iframe);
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

  it('a pending event after mount covers it', () => {
    const panel = mount();
    setSlotRulesPending(PENDING);
    bus.publish(SHOW_EVENT, PENDING);
    expect(panel.iframe.style.visibility).toBe('hidden');
    expect(notices(panel.rootElement)).toHaveLength(1);
  });

  it('(d) re-mount mid-wait, then clear: no notice and no hidden iframe, old mount or new', () => {
    setSlotRulesPending(PENDING);
    const a = mount();
    const oldRoot = a.rootElement;
    const oldIframe = a.iframe;
    expect(oldIframe.style.visibility).toBe('hidden');
    a.destroy();
    const b = mount();
    expect(b.iframe.style.visibility).toBe('hidden');
    // Only the live mount listens.
    expect(bus.count(CLEAR_EVENT)).toBe(1);

    setSlotRulesPending(null);
    bus.publish(CLEAR_EVENT, {});
    for (const root of [oldRoot, b.rootElement]) {
      expect(notices(root)).toHaveLength(0);
      for (const f of iframesOf(root)) expect(f.style.visibility || '').toBe('');
    }
    expect(oldIframe.style.visibility || '').toBe('');
    expect(b.iframe.style.visibility || '').toBe('');
  });
});

describe("Text Adventure wrapper: no keys under the cover (sdc-frame-cover-input)", () => {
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
    // At the clear the engine's input gets focus back the way onShow gives it.
    expect(shown).toBe(1);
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

  it('onShow (a tab re-show) does not refocus the engine while pending (measured live: 73 keys reached it); after the clear it does', () => {
    withFocusAndFrameWindows();
    let shown = 0;
    bus.subscribe('textAdventureSubstrateWrapper:panelShown', () => { shown++; });
    setSlotRulesPending(PENDING);
    const panel = mount();
    panel.onShow();
    expect(shown).toBe(0);
    setSlotRulesPending(null);
    bus.publish(CLEAR_EVENT, {});
    panel.onShow();
    expect(shown).toBe(1);
  });
});

describe("Text Adventure wrapper: no keys while the player is not in one of the game's regions", () => {
  it('covered: the game\'s window swallows keys and the focus is on the cover; back: both as before; a destroyed mount keeps no guard', () => {
    withFocusAndFrameWindows();
    const panel = mount();
    panel._procgenMode = true; // a world of rooms
    const { iframe } = panel, win = iframe.contentWindow;
    const tell = (payload) => bus.publish('procgen:activeSubstrateChanged', payload);
    globalThis.document.activeElement = iframe;
    let shown = 0;
    bus.subscribe('textAdventureSubstrateWrapper:panelShown', () => { shown++; }); // the page puts the focus into its text field then
    tell(null);
    expect([keySwallowed(win), keySwallowed(win, 'keyup'), globalThis.document.activeElement]).toEqual([true, false, panel._inactiveOverlay.root]);
    tell({ componentType: 'textAdventureSubstrateWrapperPanel' });
    expect([keySwallowed(win), shown]).toEqual([false, 1]);
    tell({ componentType: 'other', label: 'Other' });
    expect(keySwallowed(win)).toBe(true);
    panel.destroy();
    expect(win.ls).toEqual([]);
  });
});
