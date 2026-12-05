/**
 * The Maze panel's waiting state (sdc-waiting-screen-3): while this slot's rules are pending, the maze canvas is
 * covered (visibility: it keeps its box) under the notice, laid over the positioned outer wrapper; cleared, it shows
 * again. The canvas is REBUILT on every render, so `_renderNow` re-applies the cover to the new one. Driven on a bare
 * panel through the REAL `_subscribeToRulesPending` / `_applyRulesPending` / `_renderNow` / `destroy` (the
 * sub-renders other than the maze section are stubbed; the constructor builds the whole panel).
 *
 * Mutants run (each red, file restored and `cmp`-checked after):
 *  1. `_applyRulesPending` without its show branch            → rows (a), (b), (d1), (d2), late-event red.
 *  2. `_applyRulesPending` without its clear branch           → rows (b), (d1), (d2) red.
 *  3. `_renderNow` without its trailing `_applyRulesPending()` → rows (a), (b), (d1), (d2) red: the canvas is uncovered
 *     after every render, the first one included (the real constructor subscribes BEFORE its first render too).
 *  3b. `destroy()` without its `clearRulesPendingNotice`      → row (d2) red.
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

const { MazeRoomUI } = await import('./mazeRoomUI.js');
const { setSlotRulesPending, RULES_PENDING_EVENTS } = await import('../commonUI/rulesPendingNotice.js');
const { fakeDocument, notices } = await import('../commonUI/rulesPendingNotice.testkit.js');

const PENDING = { game: 'Baking Adventure', kind: 'builder' };
const [SHOW_EVENT, CLEAR_EVENT] = RULES_PENDING_EVENTS;

beforeEach(() => {
  const doc = fakeDocument();
  const make = doc.createElement;
  doc.createElement = (tag) => Object.assign(make(tag), { addEventListener() {}, classList: { add() {} } });
  globalThis.document = doc;
  bus.handlers.clear();
});
afterEach(() => { setSlotRulesPending(null); delete globalThis.document; });

/** The panel's outer wrapper (position: relative) + root, as the constructor builds them; a world to draw. */
function panel() {
  const ui = Object.create(MazeRoomUI.prototype);
  ui.outerWrapper = document.createElement('div');
  ui.outerWrapper.className = 'maze-room-outer-wrapper';
  ui.outerWrapper.style.position = 'relative';
  ui.rootElement = document.createElement('div');
  ui.rootElement.className = 'maze-room-panel';
  ui.outerWrapper.appendChild(ui.rootElement);
  ui.world = { width: 3, height: 2 };
  const stub = () => document.createElement('div');
  Object.assign(ui, {
    _renderStatusLine: stub, _renderPlaybackBar: stub, _renderActionQueue: stub, _renderViewToggles: stub,
    // A section's content is not built here (as a folded one in the real panel).
    _renderCollapsibleSection: () => stub(), _renderManaDisplay: () => null, _renderThingReading: () => null,
    _seedlingSkinView: () => null, _drawWorld() {},
  });
  ui._subscribeToRulesPending();
  ui._renderNow();
  return ui;
}
const canvasOf = (ui) => ui.rootElement.querySelector('.maze-room-canvas');
const anyHidden = (ui) => [ui.outerWrapper, ...ui.outerWrapper.descendants()].some((el) => el.style.visibility === 'hidden');

describe("Maze panel while this slot's rules are pending", () => {
  it('(a) pending at mount: the canvas is covered under one notice over the panel', () => {
    setSlotRulesPending(PENDING);
    const ui = panel();
    expect(canvasOf(ui).style.visibility).toBe('hidden');
    const n = notices(ui.outerWrapper);
    expect(n).toHaveLength(1);
    expect(n[0].textContent).toContain('rules are not loaded yet');
    expect(n[0].style.position).toBe('absolute');
  });

  it('(b) the clear event restores the canvas and removes the notice', () => {
    setSlotRulesPending(PENDING);
    const ui = panel();
    setSlotRulesPending(null);
    bus.publish(CLEAR_EVENT, {});
    expect(notices(ui.outerWrapper)).toHaveLength(0);
    expect(canvasOf(ui).style.visibility).toBe('');
  });

  it('(c) nothing pending at mount: untouched', () => {
    const ui = panel();
    expect(notices(ui.outerWrapper)).toHaveLength(0);
    expect(canvasOf(ui).style.visibility).toBeUndefined();
  });

  it('a pending event after mount covers it', () => {
    const ui = panel();
    setSlotRulesPending(PENDING);
    bus.publish(SHOW_EVENT, PENDING);
    expect(canvasOf(ui).style.visibility).toBe('hidden');
    expect(notices(ui.outerWrapper)).toHaveLength(1);
  });

  it('(d1) re-rendered mid-wait (a NEW canvas), then clear: the new canvas was covered, nothing is left covered', () => {
    setSlotRulesPending(PENDING);
    const ui = panel();
    const old = canvasOf(ui);
    ui._renderNow();
    const fresh = canvasOf(ui);
    expect(fresh).not.toBe(old);
    expect(fresh.style.visibility).toBe('hidden');
    expect(notices(ui.outerWrapper)).toHaveLength(1);
    setSlotRulesPending(null);
    bus.publish(CLEAR_EVENT, {});
    expect(notices(ui.outerWrapper)).toHaveLength(0);
    expect(anyHidden(ui)).toBe(false);
    expect(old.style.visibility || '').toBe('');
  });

  it('(d2) re-mount mid-wait (destroy, a new panel), then clear: no notice and no hidden canvas, old mount or new', () => {
    setSlotRulesPending(PENDING);
    const a = panel();
    a._stopReplay = () => {};
    a.destroy();
    const b = panel();
    expect(canvasOf(b).style.visibility).toBe('hidden');
    expect(bus.count(CLEAR_EVENT)).toBe(1);
    setSlotRulesPending(null);
    bus.publish(CLEAR_EVENT, {});
    for (const ui of [a, b]) {
      expect(notices(ui.outerWrapper)).toHaveLength(0);
      expect(anyHidden(ui)).toBe(false);
    }
  });
});
