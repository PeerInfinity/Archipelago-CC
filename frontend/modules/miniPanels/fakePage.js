/**
 * fakePage.js — for the unit tests: just enough of a page for the REAL Golden Layout to build its tree in node (this
 * repository's tests run without a DOM). Nothing is laid out: every element is `HEIGHT` px high. `moved` lists the
 * elements put into (or back into) the page; in a browser that reloads every iframe in them.
 */
export const HEIGHT = 1000;
export const page = { height: HEIGHT, moved: [] };

class FakeClassList {
    constructor() { this.names = new Set(); }
    add(...n) { n.forEach((x) => this.names.add(x)); }
    remove(...n) { n.forEach((x) => this.names.delete(x)); }
    contains(n) { return this.names.has(n); }
    toggle(n, force) { const on = force ?? !this.names.has(n); if (on) this.names.add(n); else this.names.delete(n); return on; }
}

export class FakeElement {
    constructor(tag = 'div') {
        this.tagName = tag.toUpperCase();
        this.children = [];
        this.parentNode = null;
        this.classList = new FakeClassList();
        this.style = { setProperty() {}, removeProperty() {}, getPropertyValue: () => '' };
        this.dataset = {};
        this.listeners = {};
        this.text = '';
    }
    get childNodes() { return this.children; }
    get parentElement() { return this.parentNode; }
    get firstElementChild() { return this.children[0] ?? null; }
    get firstChild() { return this.children[0] ?? null; }
    get nextElementSibling() { return this._sibling(1); }
    get previousElementSibling() { return this._sibling(-1); }
    get clientHeight() { return page.height; }
    get offsetHeight() { return page.height; }
    get offsetWidth() { return 1600; }
    get className() { return [...this.classList.names].join(' '); }
    set className(v) { this.classList.names = new Set(String(v).split(' ').filter(Boolean)); }
    get textContent() { return this.text + this.children.map((c) => c.textContent).join(''); }
    set textContent(v) { this.text = String(v); this.children.forEach((c) => { c.parentNode = null; }); this.children = []; }
    set innerHTML(v) { this.textContent = v; }
    get ownerDocument() { return globalThis.document; }
    _sibling(step) { const all = this.parentNode?.children ?? []; return all[all.indexOf(this) + step] ?? null; }
    _put(node, index) {
        node.remove();
        page.moved.push(node);
        this.children.splice(index, 0, node);
        node.parentNode = this;
        return node;
    }
    remove() {
        const all = this.parentNode?.children;
        if (all) all.splice(all.indexOf(this), 1);
        this.parentNode = null;
    }
    appendChild(node) { return this._put(node, this.children.length - (node.parentNode === this ? 1 : 0)); }
    append(...nodes) { nodes.forEach((n) => this.appendChild(n)); }
    removeChild(node) { node.remove(); return node; }
    insertBefore(node, ref) { node.remove(); return this._put(node, ref ? this.children.indexOf(ref) : this.children.length); }
    replaceChild(node, old) { const at = this.children.indexOf(old); old.remove(); return this._put(node, at) && old; }
    replaceChildren(...nodes) { [...this.children].forEach((c) => c.remove()); this.append(...nodes); }
    insertAdjacentElement(where, node) {
        const up = this.parentNode;
        node.remove();
        const at = up.children.indexOf(this);
        return up._put(node, where === 'afterend' ? at + 1 : at);
    }
    contains(node) { return node === this || this.children.some((c) => c.contains(node)); }
    all() { return this.children.flatMap((c) => [c, ...c.all()]); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
    /** Class selectors only: `.a.b`. */
    querySelectorAll(sel) {
        const names = sel.split('.').filter(Boolean);
        return this.all().filter((e) => names.every((n) => e.classList.contains(n)));
    }
    addEventListener(type, handler) { (this.listeners[type] ??= []).push(handler); }
    removeEventListener(type, handler) { this.listeners[type] = (this.listeners[type] ?? []).filter((h) => h !== handler); }
    dispatchEvent() { return true; }
    getBoundingClientRect() { return { left: 0, top: 0, right: 1600, bottom: page.height, width: 1600, height: page.height }; }
    setAttribute(k, v) { this[k] = v; }
    getAttribute(k) { return this[k] ?? null; }
}

/** Put the fake page's globals in place; returns the function that puts the old ones back. */
export function installFakePage() {
    const documentElement = new FakeElement('html');
    const document = new FakeElement('document');
    Object.assign(document, {
        location: { href: 'http://localhost/' }, body: new FakeElement('body'), documentElement, readyState: 'complete',
        createElement: (tag) => new FakeElement(tag),
        createDocumentFragment: () => new FakeElement('fragment'),
        createTextNode: (text) => { const n = new FakeElement('text'); n.text = text; return n; },
    });
    const window = new FakeElement('window');
    Object.assign(window, { document, innerWidth: 1600, innerHeight: page.height, location: { href: 'http://localhost/', search: '' } });
    const globals = {
        document, window, HTMLElement: FakeElement, Element: FakeElement, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true,
        requestAnimationFrame: (f) => setTimeout(f, 0), cancelAnimationFrame: (id) => clearTimeout(id),
        getComputedStyle: () => new Proxy({ height: `${page.height}px`, width: '1600px' }, { get: (o, k) => o[k] ?? '0px' }),
        ResizeObserver: class { observe() {} disconnect() {} unobserve() {} },
    };
    const old = Object.fromEntries(Object.keys(globals).map((k) => [k, globalThis[k]]));
    Object.assign(globalThis, globals);
    page.height = HEIGHT;
    page.moved = [];
    return () => Object.assign(globalThis, old);
}
