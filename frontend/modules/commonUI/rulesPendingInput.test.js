/**
 * sdc-frame-cover-input (A): a covered game takes no keys while this slot's rules are pending.
 * Measured live at main (NewDocs/server-data-evidence/sdc-frame-cover-input-evidence): a `visibility: hidden` game
 * frame keeps its focus and keystrokes (Text Adventure 84 keydowns, Bounce 7, JtA 7), a tab re-show refocuses it
 * (flashPanel 5, TA 73), and `inert` stops neither (inert_probe.json). So `showRulesPendingNotice(host, { block })`:
 * focus inside a blocked element moves to the notice; keydown/keypress are swallowed at each blocked frame's window
 * (capture) while pending, keyup passes; a frame that loads again while pending is guarded again; a non-frame element
 * is guarded at the host document; the clear removes it all and hands focus back through `refocus`.
 *
 * Mutants: listed in the evidence's mutants.txt (each red, file restored and `cmp`-checked after).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { showRulesPendingNotice, clearRulesPendingNotice, setSlotRulesPending } from './rulesPendingNotice.js';
import { fakeDocument, el } from './rulesPendingNotice.testkit.js';

/** An event target that records listeners and runs them like the DOM's dispatch (capture listeners first). */
function target() {
  const listeners = [];
  return {
    listeners,
    addEventListener(type, fn, opts) { if (!listeners.some((l) => l.type === type && l.fn === fn)) listeners.push({ type, fn, capture: !!opts?.capture }); },
    removeEventListener(type, fn) { const i = listeners.findIndex((l) => l.type === type && l.fn === fn); if (i >= 0) listeners.splice(i, 1); },
    count(type) { return listeners.filter((l) => l.type === type).length; },
  };
}
/** A key event that records what was done to it, run through `win`'s listeners. */
function key(win, type = 'keydown', { repeat = false, targetEl = null } = {}) {
  const e = { type, repeat, target: targetEl, defaultPrevented: false, stopped: false,
    preventDefault() { this.defaultPrevented = true; }, stopImmediatePropagation() { this.stopped = true; } };
  for (const l of [...win.listeners]) { if (l.type !== type) continue; l.fn(e); if (e.stopped) break; }
  return e;
}
const swallowed = (e) => e.defaultPrevented && e.stopped;

function setup() {
  const doc = fakeDocument();
  const make = doc.createElement;
  Object.assign(doc, target());
  doc.body = make('body');
  doc.activeElement = doc.body;
  doc.createElement = (tag) => {
    const e = make(tag);
    e.focus = () => { doc.activeElement = e; };
    if (tag === 'iframe') { Object.assign(e, target()); e.contentWindow = target(); }
    return e;
  };
  const host = el(doc, 'host');
  return { doc, host };
}
const PENDING = { game: 'Baking Adventure', kind: 'wait' };
const pend = () => setSlotRulesPending(PENDING);
const unpend = () => setSlotRulesPending(null);

afterEach(() => unpend());

describe('a blocked game frame while this slot\'s rules are pending', () => {
  it('SET: focus in the frame moves to the notice; keydown/keypress (repeats too) are swallowed; keyup passes', () => {
    const { doc, host } = setup();
    const frame = el(doc, 'f', host, 'iframe');
    doc.activeElement = frame;
    pend();
    const notice = showRulesPendingNotice(host, { cover: [frame], block: [frame] });
    expect(doc.activeElement).toBe(notice);
    expect(notice.tabIndex).toBe(-1);
    const win = frame.contentWindow;
    expect(win.listeners.filter((l) => l.capture).map((l) => l.type).sort()).toEqual(['keydown', 'keypress']);
    expect(swallowed(key(win, 'keydown'))).toBe(true);
    expect(swallowed(key(win, 'keydown', { repeat: true }))).toBe(true);
    expect(swallowed(key(win, 'keypress'))).toBe(true);
    expect(swallowed(key(win, 'keyup'))).toBe(false);
  });

  it('focus elsewhere at the SET is left alone (and not handed to the game at the clear)', () => {
    const { doc, host } = setup();
    const frame = el(doc, 'f', host, 'iframe');
    const other = el(doc, 'other');
    doc.activeElement = other;
    pend();
    const refocus = vi.fn();
    showRulesPendingNotice(host, { cover: [frame], block: [frame], refocus });
    expect(doc.activeElement).toBe(other);
    unpend();
    clearRulesPendingNotice(host);
    expect(refocus).not.toHaveBeenCalled();
  });

  it('CLEAR: the guard is gone (keys reach the game) and focus comes back through refocus — no reload', () => {
    const { doc, host } = setup();
    const frame = el(doc, 'f', host, 'iframe');
    doc.activeElement = frame;
    pend();
    const refocus = vi.fn(() => { doc.activeElement = frame; });
    showRulesPendingNotice(host, { cover: [frame], block: [frame], refocus });
    unpend();
    clearRulesPendingNotice(host);
    expect(frame.contentWindow.listeners).toEqual([]);
    expect(frame.listeners).toEqual([]); // its load listener too
    expect(swallowed(key(frame.contentWindow, 'keydown'))).toBe(false);
    expect(refocus).toHaveBeenCalledTimes(1);
    expect(doc.activeElement).toBe(frame);
    expect(frame.getAttribute?.('src') ?? null).toBe(null); // nothing reloaded it
  });

  it('CLEAR after the player put focus somewhere else during the wait: refocus is NOT called', () => {
    const { doc, host } = setup();
    const frame = el(doc, 'f', host, 'iframe');
    doc.activeElement = frame;
    pend();
    const refocus = vi.fn();
    showRulesPendingNotice(host, { cover: [frame], block: [frame], refocus });
    doc.activeElement = el(doc, 'console-input');
    unpend();
    clearRulesPendingNotice(host);
    expect(refocus).not.toHaveBeenCalled();
  });

  it('a stale guard is a no-op once the flag is cleared (before the clear event reaches the host)', () => {
    const { doc, host } = setup();
    const frame = el(doc, 'f', host, 'iframe');
    pend();
    showRulesPendingNotice(host, { block: [frame] });
    unpend();
    expect(swallowed(key(frame.contentWindow, 'keydown'))).toBe(false);
  });

  it('a frame that loads AGAIN while pending (a new window: the factory swap, a reload) is guarded again', () => {
    const { doc, host } = setup();
    const frame = el(doc, 'f', host, 'iframe');
    pend();
    showRulesPendingNotice(host, { block: [frame] });
    const oldWin = frame.contentWindow;
    frame.contentWindow = target();
    for (const l of frame.listeners.filter((x) => x.type === 'load')) l.fn();
    expect(swallowed(key(frame.contentWindow, 'keydown'))).toBe(true);
    expect(oldWin.listeners).toEqual([]);
    // …and a re-render that finds a new window before its load fired guards it too.
    frame.contentWindow = target();
    showRulesPendingNotice(host, { block: [frame] });
    expect(swallowed(key(frame.contentWindow, 'keydown'))).toBe(true);
  });

  it('idempotent: a second render adds no second listener', () => {
    const { doc, host } = setup();
    const frame = el(doc, 'f', host, 'iframe');
    pend();
    showRulesPendingNotice(host, { block: [frame] });
    showRulesPendingNotice(host, { block: [frame] });
    expect(frame.contentWindow.count('keydown')).toBe(1);
    expect(frame.count('load')).toBe(1);
  });

  it('a frame whose window refuses listeners (cross-origin) does not throw: focus still moves out', () => {
    const { doc, host } = setup();
    const frame = el(doc, 'f', host, 'iframe');
    frame.contentWindow = { addEventListener() { throw new Error('SecurityError'); }, removeEventListener() { throw new Error('SecurityError'); } };
    doc.activeElement = frame;
    pend();
    const notice = showRulesPendingNotice(host, { block: [frame] });
    expect(doc.activeElement).toBe(notice);
    unpend();
    expect(() => clearRulesPendingNotice(host)).not.toThrow();
  });

  it('a re-mount while pending (a new host and frame) is blocked at once', () => {
    const { doc, host } = setup();
    const frame = el(doc, 'f', host, 'iframe');
    pend();
    showRulesPendingNotice(host, { block: [frame] });
    clearRulesPendingNotice(host); // the old mount's destroy
    const host2 = el(doc, 'host2');
    const frame2 = el(doc, 'f2', host2, 'iframe');
    doc.activeElement = frame2;
    const notice2 = showRulesPendingNotice(host2, { block: [frame2] });
    expect(doc.activeElement).toBe(notice2);
    expect(swallowed(key(frame2.contentWindow, 'keydown'))).toBe(true);
    expect(frame.contentWindow.listeners).toEqual([]);
  });
});

describe('a blocked BOX (flashPanel: the frames inside it, or a runtime in this document)', () => {
  function boxSetup() {
    const s = setup();
    const box = el(s.doc, 'swf', s.host);
    box.getElementsByTagName = (tag) => (tag === 'iframe' ? box.descendants().filter((d) => d.tagName === 'IFRAME') : []);
    return { ...s, box };
  }

  it('its frames are guarded; keys whose target is inside the box are swallowed at the document, others pass', () => {
    const { doc, host, box } = boxSetup();
    const frame = el(doc, 'game', box, 'iframe');
    const canvas = el(doc, 'ruffle', box);
    const outside = el(doc, 'console', host);
    pend();
    showRulesPendingNotice(host, { cover: [box], block: [box] });
    expect(swallowed(key(frame.contentWindow, 'keydown'))).toBe(true);
    expect(swallowed(key(doc, 'keydown', { targetEl: canvas }))).toBe(true);
    expect(swallowed(key(doc, 'keydown', { targetEl: outside }))).toBe(false);
    expect(swallowed(key(doc, 'keyup', { targetEl: canvas }))).toBe(false);
    unpend();
    clearRulesPendingNotice(host);
    expect(doc.listeners).toEqual([]);
    expect(frame.contentWindow.listeners).toEqual([]);
  });

  it('focus on a canvas inside the frame (the frame element is the document\'s activeElement) moves out', () => {
    const { doc, host, box } = boxSetup();
    const frame = el(doc, 'game', box, 'iframe');
    doc.activeElement = frame;
    pend();
    const notice = showRulesPendingNotice(host, { cover: [box], block: [box] });
    expect(doc.activeElement).toBe(notice);
  });

  it('a frame embedded into the box while pending is guarded by the re-apply', () => {
    const { doc, host, box } = boxSetup();
    pend();
    showRulesPendingNotice(host, { cover: [box], block: [box] });
    const late = el(doc, 'game2', box, 'iframe');
    expect(late.contentWindow.listeners).toEqual([]);
    showRulesPendingNotice(host, { cover: [box], block: [box] });
    expect(swallowed(key(late.contentWindow, 'keydown'))).toBe(true);
  });
});

describe('without `block`: unchanged (no listener, no focus move)', () => {
  it('a cover-only host touches neither focus nor any window', () => {
    const { doc, host } = setup();
    const frame = el(doc, 'f', host, 'iframe');
    doc.activeElement = frame;
    pend();
    showRulesPendingNotice(host, { cover: [frame] });
    expect(doc.activeElement).toBe(frame);
    expect(frame.contentWindow.listeners).toEqual([]);
    expect(doc.listeners).toEqual([]);
  });
});
