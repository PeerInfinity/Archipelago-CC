/**
 * A minimal DOM for the waiting-state rows (sdc-waiting-screen): enough for rulesPendingNotice.js and the panels'
 * render entries — ids, classes, children, `hidden`, `style`, and an `innerHTML` setter that drops the children as
 * the real one does (the half of a skeleton defect a fake has to get right). Not a test file: imported by them.
 */
export class FakeEl {
  constructor(doc, tag = 'div') {
    this.ownerDocument = doc; this.tagName = tag.toUpperCase(); this.children = []; this.parent = null;
    this.attrs = new Map(); this.style = {}; this.className = ''; this._text = '';
  }
  get id() { return this.attrs.get('id') ?? ''; }
  set id(v) { this.attrs.set('id', v); }
  get hidden() { return this.attrs.has('hidden'); }
  set hidden(v) { if (v) this.attrs.set('hidden', ''); else this.attrs.delete('hidden'); }
  setAttribute(n, v) { this.attrs.set(n, String(v)); }
  getAttribute(n) { return this.attrs.get(n) ?? null; }
  hasAttribute(n) { return this.attrs.has(n); }
  removeAttribute(n) { this.attrs.delete(n); }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this.children.forEach((c) => { c.parent = null; }); this.children = []; this._text = String(v); }
  get innerHTML() { return this._text; }
  set innerHTML(v) { this.children.forEach((c) => { c.parent = null; }); this.children = []; this._text = String(v).replace(/<[^>]*>/g, ''); }
  appendChild(c) { if (c.parent instanceof FakeEl) c.parent.children.splice(c.parent.children.indexOf(c), 1); c.parent = this; this.children.push(c); return c; }
  append(...cs) { cs.forEach((c) => this.appendChild(c)); }
  prepend(c) { if (c.parent instanceof FakeEl) c.parent.children.splice(c.parent.children.indexOf(c), 1); c.parent = this; this.children.unshift(c); }
  remove() { if (this.parent) { this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; } }
  get parentNode() { return this.parent; }
  descendants() { return this.children.filter((c) => c instanceof FakeEl).flatMap((c) => [c, ...c.descendants()]); }
  querySelector(sel) {
    const m = /^([#.])([\w-]+)$/.exec(sel);
    if (!m) throw new Error(`fake querySelector: unsupported ${sel}`);
    return this.descendants().find((d) => (m[1] === '#' ? d.id === m[2] : d.className.split(/\s+/).includes(m[2]))) ?? null;
  }
  querySelectorAll(sel) {
    const m = /^\.([\w-]+)$/.exec(sel);
    if (!m) throw new Error(`fake querySelectorAll: unsupported ${sel}`);
    return this.descendants().filter((d) => d.className.split(/\s+/).includes(m[1]));
  }
}

export function fakeDocument() {
  const doc = { createElement: (tag) => new FakeEl(doc, tag) };
  return doc;
}

/** An element with an id, inside `parent` when given. */
export function el(doc, id = '', parent = null, tag = 'div') {
  const e = doc.createElement(tag);
  if (id) e.id = id;
  parent?.appendChild(e);
  return e;
}

export const NOTICE_CLASS = 'rules-pending-notice';
export const notices = (root) => [root, ...root.descendants()].filter((d) => d.className === NOTICE_CLASS);

// ---- sdc-frame-cover-input: keys and focus on the fake DOM ----

/** A fake window: records its listeners (`ls`: [type, fn]). */
export function fakeKeyWindow() {
  const ls = [];
  return {
    ls,
    addEventListener(type, fn) { ls.push([type, fn]); },
    removeEventListener(type, fn) { const i = ls.findIndex(([t, f]) => t === type && f === fn); if (i >= 0) ls.splice(i, 1); },
  };
}

/** From now on `document.createElement` gives elements `focus()` (it sets `document.activeElement`), and every
 * iframe a fake `contentWindow`. Call after the row's own createElement wrapper is in place. */
export function withFocusAndFrameWindows(doc = globalThis.document) {
  const make = doc.createElement;
  doc.activeElement = null;
  doc.createElement = (tag) => {
    const e = make(tag);
    e.focus = () => { doc.activeElement = e; };
    if (tag === 'iframe') e.contentWindow = fakeKeyWindow();
    return e;
  };
  return doc;
}

/** Fire a key event of `type` at a fake window; true when a listener swallowed it (preventDefault + stopImmediatePropagation). */
export function keySwallowed(win, type = 'keydown') {
  const e = { type, defaultPrevented: false, stopped: false,
    preventDefault() { this.defaultPrevented = true; }, stopImmediatePropagation() { this.stopped = true; } };
  for (const [t, fn] of [...(win?.ls ?? [])]) { if (t !== type) continue; fn(e); if (e.stopped) break; }
  return e.defaultPrevented && e.stopped;
}
