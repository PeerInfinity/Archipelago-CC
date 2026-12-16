/**
 * ⛓ THE PRESETS FILE VIEW IS FOLDED (⚖ the maintainer 2026-11-30, "Fold the Presets file view"): a loaded file's JSON sits
 * behind a closed "Show the file's JSON" toggle and is built only when it is opened. Measured before: the whole file,
 * indented, went into a `<pre>` on every load (~6 MB for a world that carries its own level set) and every later page
 * layout paid for it — the lab-sets row +8.5 s, all of it this `<pre>`.
 * Mutants: the text built at wiring → "not built until opened" reds; filled on every toggle → "once" reds; no snapshot
 * → "as LOADED" reds; the panel puts the JSON back in its markup → "the panel's view" reds; the panel never wires the
 * toggle → "opened, it shows the file" reds.
 */
import { describe, expect, it, vi } from 'vitest';

import { FOLDED_JSON_CLASS, FOLDED_JSON_SUMMARY, foldedJsonViewHtml, wireFoldedJsonView } from './foldedJsonView.js';

/** A `<details>` stand-in: `open`, its `toggle` listeners, and one `<pre>`. */
const fakeDetails = () => {
    const listeners = new Set();
    const pre = { textContent: '' };
    return {
        open: false, pre,
        addEventListener: (ev, cb) => { if (ev === 'toggle') listeners.add(cb); },
        removeEventListener: (ev, cb) => { if (ev === 'toggle') listeners.delete(cb); },
        querySelector: (sel) => (sel === 'pre' ? pre : null),
        toggle(open) { this.open = open; [...listeners].forEach((cb) => cb()); },
        listeners,
    };
};
const DOC = () => ({ game_name: 'G', region_atlas: { 1: { level_set_document: { set_id: 's', rooms: [[1, 2]] } } } });

describe('foldedJsonView — the JSON is built only when the toggle is opened', () => {
    it('the markup is a CLOSED toggle named "Show the file\'s JSON" with an EMPTY <pre>', () => {
        const html = foldedJsonViewHtml();
        expect(html).toMatch(new RegExp(`^<details class="${FOLDED_JSON_CLASS}"><summary>`));
        expect(html).not.toMatch(/<details[^>]*\bopen\b/);
        expect(html).toContain(`<summary>${FOLDED_JSON_SUMMARY}</summary>`);
        expect(FOLDED_JSON_SUMMARY).toBe("Show the file's JSON");
        expect(html).toMatch(/<pre[^>]*><\/pre><\/details>$/);
    });
    it('not built until opened: wiring and a toggle that leaves it closed make no text', () => {
        const d = fakeDetails();
        const stringify = vi.fn((v) => JSON.stringify(v, null, 2));
        const w = wireFoldedJsonView(d, DOC(), { stringify });
        expect(stringify).not.toHaveBeenCalled();
        expect(d.pre.textContent).toBe('');
        d.toggle(false);
        expect(stringify).not.toHaveBeenCalled();
        expect(w.filled()).toBe(false);
    });
    it('opened: the <pre> holds the file\'s JSON at indent 2 (the old view\'s text), made ONCE', () => {
        const d = fakeDetails();
        const doc = DOC();
        const stringify = vi.fn((v) => JSON.stringify(v, null, 2));
        const w = wireFoldedJsonView(d, doc, { stringify });
        d.toggle(true);
        expect(d.pre.textContent).toBe(JSON.stringify(doc, null, 2));
        d.toggle(false);
        d.toggle(true);
        expect(stringify).toHaveBeenCalledTimes(1);
        expect(w.filled()).toBe(true);
        expect(d.listeners.size).toBe(0);
    });
    it('once even where the toggle cannot drop its listener (no removeEventListener): the flag alone holds it', () => {
        const d = fakeDetails();
        delete d.removeEventListener;
        const doc = DOC();
        const stringify = vi.fn((v) => JSON.stringify(v, null, 2));
        wireFoldedJsonView(d, doc, { stringify });
        d.toggle(true);
        d.toggle(false);
        d.toggle(true);
        expect(stringify).toHaveBeenCalledTimes(1);
        expect(d.pre.textContent).toBe(JSON.stringify(doc, null, 2));
    });
    it('the default text is JSON.stringify(doc, null, 2)', () => {
        const d = fakeDetails();
        const doc = DOC();
        wireFoldedJsonView(d, doc);
        d.toggle(true);
        expect(d.pre.textContent).toBe(JSON.stringify(doc, null, 2));
    });
    it('the text is the file as LOADED: an edit to the object after the load does not reach it', () => {
        const d = fakeDetails();
        const doc = DOC();
        const asLoaded = JSON.stringify(doc, null, 2);
        wireFoldedJsonView(d, doc);
        doc.game_name = 'EDITED AFTER THE LOAD';
        d.toggle(true);
        expect(d.pre.textContent).toBe(asLoaded);
    });
    it('a value that cannot be cloned is still shown; a stringify that throws says so; no toggle → null', () => {
        const d1 = fakeDetails();
        wireFoldedJsonView(d1, { a: 1, f: () => 1 });
        d1.toggle(true);
        expect(d1.pre.textContent).toBe(JSON.stringify({ a: 1 }, null, 2));
        const d2 = fakeDetails();
        wireFoldedJsonView(d2, DOC(), { stringify: () => { throw new Error('boom'); } });
        d2.toggle(true);
        expect(d2.pre.textContent).toBe("Could not display this file's JSON: boom");
        expect(wireFoldedJsonView(null, DOC())).toBeNull();
    });
});

describe('the Presets panel\'s "Loaded: <file>" view uses the fold (the real displayLoadedJsonFileDetails)', () => {
    const show = async (doc) => {
        const { PresetUI } = await import('./presetUI.js');
        const details = fakeDetails();
        const container = {
            innerHTML: '',
            querySelector: (sel) => (sel === `details.${FOLDED_JSON_CLASS}` ? details : null),
        };
        const host = {
            presetsListContainer: container, _ensureStylesInjected() {}, escapeHtml: (s) => String(s),
            _wireApworldEditorButton() {}, renderGamesList() {},
            // never settles: the view is under test, not the hand-off after it (a cancel there reaches `document`)
            resolvePlayerIdInteractive: () => new Promise(() => {}),
        };
        PresetUI.prototype.displayLoadedJsonFileDetails.call(host, doc, 'lab_rules.json', { isRules: true });
        await Promise.resolve();
        return { container, details };
    };
    it('the panel\'s view: the markup carries the closed toggle and NONE of the file\'s JSON', async () => {
        const doc = { ...DOC(), marker: 'A-STRING-ONLY-IN-THE-FILE' };
        const { container, details } = await show(doc);
        expect(container.innerHTML).toContain(foldedJsonViewHtml());
        expect(container.innerHTML).not.toContain('A-STRING-ONLY-IN-THE-FILE');
        expect(details.pre.textContent).toBe('');
    });
    it('opened, it shows the file', async () => {
        const doc = { ...DOC(), marker: 'A-STRING-ONLY-IN-THE-FILE' };
        const { details } = await show(doc);
        details.toggle(true);
        expect(details.pre.textContent).toBe(JSON.stringify(doc, null, 2));
    });
});
