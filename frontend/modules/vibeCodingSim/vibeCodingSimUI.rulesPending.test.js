/**
 * The Vibe Coding Sim panel's waiting state (sdc-waiting-screen-3): a builder game built from slot_data, not in the default
 * layout. While this slot's rules are pending, the panel's content is hidden (`hidden`) under an in-flow notice (the
 * panel has no positioned parent to lay one over); cleared, it shows again. `render()` rebuilds the content, so it
 * re-applies after every render. The REAL constructor / render / destroy run; the body renderer `_renderBody` (the
 * game's own DOM) is stubbed with two fresh elements per render.
 *
 * Mutants run (each red, file restored and `cmp`-checked after):
 *  1. `_applyRulesPending` without its show branch            → rows (a), (d1), late-event red.
 *  2. `_applyRulesPending` without its clear branch           → rows (b), (d1), (d2) red.
 *  3. `render()` without its trailing `_applyRulesPending()`  → rows (a), (d1) red (the rendered content shows mid-wait).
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
vi.mock('./index.js', () => ({ setPanelInstance() {}, getModuleApis: () => null }));

const { VibeCodingSimUI } = await import('./vibeCodingSimUI.js');
const { setSlotRulesPending, RULES_PENDING_EVENTS } = await import('../commonUI/rulesPendingNotice.js');
const { fakeDocument, notices } = await import('../commonUI/rulesPendingNotice.testkit.js');

const PENDING = { game: 'Vibe Coding Simulator', kind: 'builder' };
const [SHOW_EVENT, CLEAR_EVENT] = RULES_PENDING_EVENTS;

beforeEach(() => {
  const doc = fakeDocument();
  const make = doc.createElement;
  doc.createElement = (tag) => Object.assign(make(tag), { addEventListener() {}, removeEventListener() {} });
  globalThis.document = doc;
  bus.handlers.clear();
});
afterEach(() => { setSlotRulesPending(null); delete globalThis.document; });

/** The real constructor, with the game's own DOM stubbed: each render wipes the root and builds two new elements. */
function mount() {
  const ui = new VibeCodingSimUI(null, {});
  ui._renderBody = function renderBody() {
    this.rootElement.innerHTML = '';
    for (const cls of ['game-bar', 'game-main']) {
      const el = document.createElement('div');
      el.className = cls;
      this.rootElement.appendChild(el);
    }
  };
  ui.render();
  return ui;
}
const body = (ui) => ui.rootElement.children.filter((el) => el.className !== 'rules-pending-notice');
const anyHidden = (ui) => ui.rootElement.descendants().some((el) => el.hidden);

describe("Vibe Coding Sim panel while this slot's rules are pending", () => {
  it('(a) pending at mount: the content is hidden under one in-flow notice', () => {
    setSlotRulesPending(PENDING);
    const ui = mount();
    expect(body(ui)).toHaveLength(2);
    expect(body(ui).every((el) => el.hidden)).toBe(true);
    const n = notices(ui.rootElement);
    expect(n).toHaveLength(1);
    expect(n[0].textContent).toContain('rules are not loaded yet');
    expect(n[0].style.position).toBeUndefined();
    expect(ui.rootElement.children[0]).toBe(n[0]);
  });

  it('(b) the clear event shows the content again and removes the notice', () => {
    setSlotRulesPending(PENDING);
    const ui = mount();
    setSlotRulesPending(null);
    bus.publish(CLEAR_EVENT, {});
    expect(notices(ui.rootElement)).toHaveLength(0);
    expect(anyHidden(ui)).toBe(false);
  });

  it('(c) nothing pending at mount: untouched', () => {
    const ui = mount();
    expect(notices(ui.rootElement)).toHaveLength(0);
    expect(anyHidden(ui)).toBe(false);
  });

  it('a pending event after mount hides it', () => {
    const ui = mount();
    setSlotRulesPending(PENDING);
    bus.publish(SHOW_EVENT, PENDING);
    expect(body(ui).every((el) => el.hidden)).toBe(true);
    expect(notices(ui.rootElement)).toHaveLength(1);
  });

  it('(d1) re-rendered mid-wait (new content), then clear: the new content was hidden, nothing is left hidden', () => {
    setSlotRulesPending(PENDING);
    const ui = mount();
    const old = body(ui);
    ui.render();
    expect(body(ui)[0]).not.toBe(old[0]);
    expect(body(ui).every((el) => el.hidden)).toBe(true);
    expect(notices(ui.rootElement)).toHaveLength(1);
    setSlotRulesPending(null);
    bus.publish(CLEAR_EVENT, {});
    expect(notices(ui.rootElement)).toHaveLength(0);
    expect(anyHidden(ui)).toBe(false);
  });

  it('(d2) re-mount mid-wait (destroy, a new panel), then clear: nothing hidden, old mount or new', () => {
    setSlotRulesPending(PENDING);
    const a = mount();
    a.destroy();
    const b = mount();
    expect(bus.count(CLEAR_EVENT)).toBe(1);
    setSlotRulesPending(null);
    bus.publish(CLEAR_EVENT, {});
    for (const ui of [a, b]) {
      expect(notices(ui.rootElement)).toHaveLength(0);
      expect(anyHidden(ui)).toBe(false);
    }
  });
});
