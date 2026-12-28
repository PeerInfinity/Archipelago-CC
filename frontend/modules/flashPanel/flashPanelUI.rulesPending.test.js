/**
 * The Flash panel's (Seedling's) waiting state (sdc-waiting-screen-3): while this slot's rules are pending, the game
 * box `.flash-panel-swf` is covered (visibility: it keeps its box and the embed keeps running; nothing is posted into
 * it) under the notice, which sits in the flow at the top of `.flash-panel-stage` (the stage clips and has no height
 * before a game is wired, so an overlay there could vanish); cleared, it shows again. Driven on a bare panel (the
 * constructor builds the whole embed) through the REAL `_subscribeToRulesPending` / `_applyRulesPending` / `destroy`.
 *
 * Mutants run (each red, file restored and `cmp`-checked after):
 *  1. `_applyRulesPending` without its show branch            → rows (a), (b), (d1), (d2), late-event red.
 *  2. `_applyRulesPending` without its clear branch           → rows (b), (d1), (d2) red.
 *  3. `destroy()` without its `clearRulesPendingNotice`       → row (d2) red (the dead mount's game box stays hidden).
 * There is no re-apply after a rebuild to mutate: the panel never replaces `.flash-panel-swf` (built once in
 * `_createBaseUI`); a re-initialized embed is a new CHILD of it and inherits the cover — row (d1) pins that.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';

// No worker under node: the panel reads nothing of the state manager in these rows.
vi.mock('../stateManager/index.js', () => ({
  stateManagerProxySingleton: { getStaticData: () => null, getLatestStateSnapshot: () => null },
  getLastRawJsonData: () => null,
}));

const { FlashPanelUI } = await import('./flashPanelUI.js');
const { openPanels } = await import('./index.js');
const { setSlotRulesPending, RULES_PENDING_EVENTS } = await import('../commonUI/rulesPendingNotice.js');
const { fakeDocument, notices, fakeKeyWindow, keySwallowed } = await import('../commonUI/rulesPendingNotice.testkit.js');

const PENDING = { game: 'Seedling', kind: 'overlay' };
const [SHOW_EVENT, CLEAR_EVENT] = RULES_PENDING_EVENTS;

/** The flashPanel module bus's shape: subscribe(event, fn) / unsubscribe(event, fn). */
function bus() {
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
}

/** The panel's stage + game box as `_createBaseUI` builds them, with an embed iframe inside the box. */
function panel(theBus = bus()) {
  const doc = fakeDocument();
  const ui = Object.create(FlashPanelUI.prototype);
  Object.defineProperty(ui, 'eventBus', { value: theBus, configurable: true });
  ui.rootElement = doc.createElement('div');
  ui.stageElement = doc.createElement('div');
  ui.stageElement.className = 'flash-panel-stage';
  ui.swfContainer = doc.createElement('div');
  ui.swfContainer.className = 'flash-panel-swf';
  ui.swfContainer.style.position = 'relative';
  ui.stageElement.appendChild(ui.swfContainer);
  ui.rootElement.appendChild(ui.stageElement);
  const embed = doc.createElement('iframe');
  ui.swfContainer.appendChild(embed);
  ui.unsubscribeHandles = [];
  ui._subscribeToRulesPending();
  return ui;
}
/** Visible = nothing from the stage down to the embed is visibility:hidden (visibility inherits). */
const visible = (ui) => [ui.stageElement, ...ui.stageElement.descendants()].every((el) => (el.style.visibility || '') !== 'hidden');

afterEach(() => setSlotRulesPending(null));

describe("Flash panel while this slot's rules are pending", () => {
  it('(a) pending at mount: the game box is covered under one notice at the top of the stage', () => {
    setSlotRulesPending(PENDING);
    const ui = panel();
    expect(ui.swfContainer.style.visibility).toBe('hidden');
    const n = notices(ui.rootElement);
    expect(n).toHaveLength(1);
    expect(n[0].textContent).toContain('rules are not loaded yet');
    expect(ui.stageElement.children[0]).toBe(n[0]);
    expect(n[0].style.position).toBeUndefined();
    expect(ui.stageElement.children).toContain(ui.swfContainer);
  });

  it('(b) the clear event restores the game box and removes the notice', () => {
    setSlotRulesPending(PENDING);
    const theBus = bus();
    const ui = panel(theBus);
    setSlotRulesPending(null);
    theBus.publish(CLEAR_EVENT, {});
    expect(notices(ui.rootElement)).toHaveLength(0);
    expect(ui.swfContainer.style.visibility).toBe('');
    expect(ui.swfContainer.style.position).toBe('relative');
  });

  it('(c) nothing pending at mount: untouched', () => {
    const ui = panel();
    expect(notices(ui.rootElement)).toHaveLength(0);
    expect(ui.swfContainer.style.visibility).toBeUndefined();
  });

  it('a pending event after mount covers it', () => {
    const theBus = bus();
    const ui = panel(theBus);
    setSlotRulesPending(PENDING);
    theBus.publish(SHOW_EVENT, PENDING);
    expect(ui.swfContainer.style.visibility).toBe('hidden');
    expect(notices(ui.rootElement)).toHaveLength(1);
  });

  it('(d1) the embed is rebuilt mid-wait (a re-initialize), then clear: nothing left covered', () => {
    setSlotRulesPending(PENDING);
    const theBus = bus();
    const ui = panel(theBus);
    ui.swfContainer.innerHTML = '';
    ui.swfContainer.appendChild(ui.stageElement.ownerDocument.createElement('iframe'));
    expect(ui.swfContainer.style.visibility).toBe('hidden'); // the new embed inherits it
    setSlotRulesPending(null);
    theBus.publish(CLEAR_EVENT, {});
    expect(notices(ui.rootElement)).toHaveLength(0);
    expect(visible(ui)).toBe(true);
  });

  it('(d2) re-mount mid-wait (destroy, a new panel), then clear: no notice, no hidden box, old mount or new', () => {
    setSlotRulesPending(PENDING);
    const theBus = bus();
    const a = panel(theBus);
    openPanels.add(a);
    a.destroy();
    expect(openPanels.has(a)).toBe(false);
    const b = panel(theBus);
    expect(b.swfContainer.style.visibility).toBe('hidden');
    expect(theBus.count(CLEAR_EVENT)).toBe(1);
    setSlotRulesPending(null);
    theBus.publish(CLEAR_EVENT, {});
    for (const ui of [a, b]) {
      expect(notices(ui.rootElement)).toHaveLength(0);
      expect(visible(ui)).toBe(true);
    }
  });
});

describe("Flash panel: no keys under the cover (sdc-frame-cover-input)", () => {
  /** The panel with a document that has focus, document-level listeners, and frames with windows. */
  function inputPanel(theBus = bus()) {
    const ui = panel(theBus);
    const doc = ui.stageElement.ownerDocument;
    Object.assign(doc, fakeKeyWindow());
    doc.activeElement = null;
    const make = doc.createElement;
    doc.createElement = (tag) => {
      const e = make(tag);
      e.focus = () => { doc.activeElement = e; };
      if (tag === 'iframe') Object.assign(e, { contentWindow: fakeKeyWindow(), addEventListener() {}, removeEventListener() {} });
      return e;
    };
    ui.swfContainer.innerHTML = '';
    ui.embed = doc.createElement('iframe');
    ui.swfContainer.appendChild(ui.embed);
    ui.swfContainer.getElementsByTagName = (t) => (t === 'iframe' ? ui.swfContainer.descendants().filter((d) => d.tagName === 'IFRAME') : []);
    return { ui, doc, theBus };
  }
  const docKey = (doc, target, type = 'keydown') => {
    const e = { type, target, defaultPrevented: false, stopped: false,
      preventDefault() { this.defaultPrevented = true; }, stopImmediatePropagation() { this.stopped = true; } };
    for (const [t, fn] of [...doc.ls]) if (t === type) fn(e);
    return e.defaultPrevented && e.stopped;
  };

  it('the SET moves focus out of the game; the embed\'s window swallows keys; so does the document for a runtime in the box', () => {
    const { ui, doc, theBus } = inputPanel();
    doc.activeElement = ui.embed;
    setSlotRulesPending(PENDING);
    theBus.publish(SHOW_EVENT, PENDING);
    const [notice] = notices(ui.rootElement);
    expect(doc.activeElement).toBe(notice);
    expect(keySwallowed(ui.embed.contentWindow, 'keydown')).toBe(true);
    expect(keySwallowed(ui.embed.contentWindow, 'keyup')).toBe(false);
    const inBox = doc.createElement('div');
    ui.swfContainer.appendChild(inBox);
    expect(docKey(doc, inBox)).toBe(true);
    expect(docKey(doc, ui.rootElement)).toBe(false);
  });

  it('focusGame (a tab re-show, the overlay closing) is a no-op while pending (measured live: it refocused the hidden canvas)', () => {
    const { ui, doc } = inputPanel();
    setSlotRulesPending(PENDING);
    ui._applyRulesPending();
    doc.getElementById = vi.fn(() => ui.embed);
    globalThis.document = doc;
    ui.focusGame('the panel was shown');
    delete globalThis.document;
    expect(doc.getElementById).not.toHaveBeenCalled();
    expect(ui._lastFocus).toMatchObject({ focused: false, why: "this slot's rules are pending", reason: 'the panel was shown' });
    expect(ui._focusTimer ?? null).toBe(null);
  });

  it('the clear lets keys through and gives the game its focus back through focusGame', () => {
    const { ui, doc, theBus } = inputPanel();
    doc.activeElement = ui.embed;
    setSlotRulesPending(PENDING);
    theBus.publish(SHOW_EVENT, PENDING);
    ui.focusGame = vi.fn();
    setSlotRulesPending(null);
    theBus.publish(CLEAR_EVENT, {});
    expect(keySwallowed(ui.embed.contentWindow, 'keydown')).toBe(false);
    expect(doc.ls).toEqual([]);
    expect(ui.focusGame).toHaveBeenCalledWith('rules loaded');
  });

  it('a frame embedded while pending (a re-initialize) is guarded: _embedWasmIframe and _embedSwf re-apply', () => {
    const { ui } = inputPanel();
    setSlotRulesPending(PENDING);
    ui._applyRulesPending();
    ui._fitStage = () => {};
    const apply = vi.spyOn(ui, '_applyRulesPending');
    ui._embedWasmIframe(480, 480);
    ui._embedSwf(480, 480);
    expect(apply).toHaveBeenCalledTimes(2);
    // …and the re-apply finds the new frame.
    apply.mockRestore();
    const late = ui.stageElement.ownerDocument.createElement('iframe');
    ui.swfContainer.appendChild(late);
    ui._applyRulesPending();
    expect(keySwallowed(late.contentWindow)).toBe(true);
  });

  it('nothing pending: an embed does not re-apply, focusGame tries the canvas', () => {
    const { ui, doc } = inputPanel();
    ui._fitStage = () => {};
    const apply = vi.spyOn(ui, '_applyRulesPending');
    ui._embedWasmIframe(480, 480);
    expect(apply).not.toHaveBeenCalled();
    doc.getElementById = vi.fn(() => null);
    globalThis.document = doc;
    ui.focusGame('x');
    delete globalThis.document;
    expect(doc.getElementById).toHaveBeenCalled();
    clearTimeout(ui._focusTimer);
  });
});
