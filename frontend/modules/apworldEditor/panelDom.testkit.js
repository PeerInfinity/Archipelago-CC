/**
 * apworldEditor/panelDom.testkit — **A NODE-SIDE DOM THE WHOLE WORLD EDITOR MOUNTS IN**, for `regionBlocks.test.js`.
 *
 * This repo's vitest has no DOM. These rows compare the page after an edit with a full fresh draw, so the fake keeps what a
 * draw leaves behind and writes it all down again (`written`): tags, text, every property and style set, in order. Events
 * run capture, target and bubble, because the panel listens for a press on the container before the control does. ⛔ It
 * lays nothing out: widths and the scroll position are the in-app row's.
 */

const VOID_PROPS = new Set(['parentNode', 'childNodes', 'listeners', 'ownText', 'scrollTop']);

class FakeNode {
    constructor(tag) {
        this.tagName = tag.toUpperCase();
        this.parentNode = null;
        this.childNodes = [];
        this.listeners = [];
        this.ownText = '';
        this.style = {};
        this.dataset = {};
        this.attributes = {};
        this.className = '';
        this.classList = {
            add: (...names) => { this.className = [...new Set([...this.className.split(/\s+/).filter(Boolean), ...names])].join(' '); },
            contains: (name) => this.className.split(/\s+/).includes(name),
        };
        if (tag === 'select') this.picked = null;
    }

    get children() { return this.childNodes.filter((n) => n.tagName !== '#TEXT'); }
    get firstChild() { return this.childNodes[0] ?? null; }
    get options() { return this.tagName === 'SELECT' ? this.all().filter((n) => n.tagName === 'OPTION') : undefined; }
    get selectedOptions() { const o = this.options.find((x) => x.value === this.value); return o ? [o] : []; }
    get value() {
        if (this.tagName !== 'SELECT') return this.typed ?? (this.tagName === 'OPTION' ? this.textContent : '');
        const has = (v) => this.options.some((o) => o.value === v);
        if (this.picked !== null && has(this.picked)) return this.picked;
        return (this.options.find((o) => o.selected) ?? this.options[0])?.value ?? '';
    }

    set value(v) { if (this.tagName === 'SELECT') this.picked = String(v); else this.typed = String(v); }
    get textContent() { return this.ownText + this.childNodes.map((n) => n.textContent).join(''); }
    set textContent(v) { this.empty(); this.ownText = String(v ?? ''); }
    get innerHTML() { return this.textContent; }
    set innerHTML(v) { if (v !== '') throw new Error('the fake DOM only empties through innerHTML'); this.empty(); this.ownText = ''; }

    empty() { for (const n of this.childNodes) n.parentNode = null; this.childNodes = []; }
    all() { return this.childNodes.flatMap((n) => [n, ...n.all()]); }
    remove() {
        if (!this.parentNode) return;
        this.parentNode.childNodes = this.parentNode.childNodes.filter((n) => n !== this);
        this.parentNode = null;
    }

    appendChild(n) { n.remove(); n.parentNode = this; this.childNodes.push(n); return n; }
    append(...ns) { for (const n of ns) this.appendChild(typeof n === 'string' ? textNode(n) : n); }
    insertBefore(n, before) {
        n.remove();
        n.parentNode = this;
        this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, n);
        return n;
    }

    replaceWith(n) {
        const at = this.parentNode;
        n.remove();
        at.childNodes[at.childNodes.indexOf(this)] = n;
        n.parentNode = at;
        this.parentNode = null;
    }

    setAttribute(k, v) { this.attributes[k] = String(v); }
    getAttribute(k) { return this.attributes[k] ?? null; }
    removeAttribute(k) { delete this.attributes[k]; }
    focus() { this.fire('focusin', { target: this }); this.fire('focus', { target: this, bubbles: false }); }
    blur() {}
    addEventListener(type, fn, capture = false) { this.listeners.push({ type, fn, capture: capture === true || !!capture?.capture }); }
    removeEventListener(type, fn) { this.listeners = this.listeners.filter((l) => l.type !== type || l.fn !== fn); }

    /** Capture from the root down, then this element, then up again. */
    fire(type, { bubbles = true } = {}) {
        const path = [];
        for (let n = this; n; n = n.parentNode) path.push(n);
        const e = { type, target: this, preventDefault() {}, stopPropagation() {} };
        const run = (n, capture) => n.listeners.filter((l) => l.type === type && l.capture === capture).forEach((l) => l.fn(e));
        for (const n of [...path].reverse()) run(n, true);
        for (const n of bubbles ? path : path.slice(0, 1)) run(n, false);
    }

    matches(sel) {
        if (sel.includes(',')) return sel.split(',').some((one) => this.matches(one.trim()));
        const m = /^([a-z]*)((?:\.[\w-]+)*)((?:\[[^\]]+\])*)$/.exec(sel);
        if (!m) throw new Error(`the fake DOM does not read the selector ${sel}`);
        return (!m[1] || m[1].toUpperCase() === this.tagName)
            && m[2].split('.').filter(Boolean).every((c) => this.classList.contains(c))
            && [...m[3].matchAll(/\[data-([\w-]+)="([^"]*)"\]/g)].every(([, k, v]) => (
                this.dataset[k.replace(/-(\w)/g, (_, c) => c.toUpperCase())] === v));
    }

    closest(sel) { for (let n = this; n; n = n.parentNode) if (sel.split(', ').some((s) => n.matches(s))) return n; return null; }
    querySelectorAll(sel) { return this.all().filter((n) => n.matches(sel)); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
}

function textNode(text) {
    const n = new FakeNode('#text');
    n.ownText = String(text);
    return n;
}

/** The stand-in for `document`. A canvas has no drawing context, so a picker measures names by their length. */
export const fakeDocument = {
    createElement: (tag) => new FakeNode(tag),
    createTextNode: textNode,
    addEventListener() {},
    removeEventListener() {},
};

/** Everything a draw left in `node`, as text: two draws are the same page exactly when these are equal. */
export function written(node) {
    const props = {};
    for (const [k, v] of Object.entries(node)) if (!VOID_PROPS.has(k) && typeof v !== 'function' && k !== 'classList') props[k] = v;
    const value = ['INPUT', 'SELECT', 'TEXTAREA'].includes(node.tagName) ? node.value : undefined;
    return JSON.stringify([props, node.ownText, value]) + node.childNodes.map((n) => `\n${written(n)}`).join('');
}
