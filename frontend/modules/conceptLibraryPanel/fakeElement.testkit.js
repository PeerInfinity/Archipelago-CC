/** A small stand-in for a DOM element, for the unit tests of the Concept Library and Lore panels (vitest has no DOM here). */
export class FakeElement {
    constructor(tag) { Object.assign(this, { tag, className: '', children: [], dataset: {}, listeners: {}, value: '', text: '' }); }
    set textContent(t) { this.text = t; this.children = []; }
    get textContent() { return this.text + this.children.map((c) => c.textContent).join(''); }
    append(...nodes) { this.children.push(...nodes); }
    prepend(...nodes) { this.children.unshift(...nodes); }
    replaceChildren(...nodes) { this.children = nodes; }
    setAttribute() {}
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
    fire(type) { for (const fn of this.listeners[type] ?? []) fn(); }
    all(cls) { return this.children.flatMap((c) => [...(c.className.split(' ').includes(cls) ? [c] : []), ...c.all(cls)]); }
}
