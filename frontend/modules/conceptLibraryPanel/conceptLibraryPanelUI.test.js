/**
 * conceptLibraryPanel/conceptLibraryPanelUI and entryCard — over a small stand-in for the DOM: nothing is read before the
 * panel is on the screen, a failed load can be tried again, and a card has a mark on every text. The real observer is the
 * in-app row's (`tests/testCases/conceptLibraryPanelTests.js`).
 */
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { nodePackIo } from '../contentPacks/nodePackIo.js';
import { MARKS, buildEntries, entryMarks, loadLibrary, textsOf } from './conceptLibrary.js';
import { createEntryCard } from './entryCard.js';
import { ConceptLibraryPanelUI, WORDS } from './conceptLibraryPanelUI.js';
import { moduleInfo } from './index.js';

class FakeElement {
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

let observers;
beforeEach(() => {
    observers = [];
    vi.stubGlobal('document', { createElement: (tag) => new FakeElement(tag) });
    vi.stubGlobal('IntersectionObserver', class {
        constructor(fn) { this.fn = fn; this.on = false; observers.push(this); }
        observe() { this.on = true; }
        disconnect() { this.on = false; }
        see(isIntersecting) { if (this.on) this.fn([{ isIntersecting }]); }
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

/** A panel over the committed packs; `broken(url)` files fail. */
function open(broken = () => false) {
    const reads = [];
    const io = nodePackIo();
    const state = { broken };
    const ui = new ConceptLibraryPanelUI(null, {}, 'x', { packIo: () => ({ base: io.base, readJson: async (url) => {
        reads.push(url);
        if (state.broken(url)) throw new Error('no');
        return io.readJson(url);
    } }) });
    const loads = vi.spyOn(ui, 'load');
    const settled = () => vi.waitFor(() => expect(ui.noticeEl.textContent).not.toContain(WORDS.loading));
    return { ui, reads, state, loads, settled, see: (v) => observers[0].see(v) };
}

describe('loading', () => {
    it('nothing is read at mount, nor while hidden; the first sight reads once', async () => {
        const p = open();
        p.see(false);
        await new Promise((r) => setTimeout(r, 20));
        expect(p.reads).toEqual([]);
        p.see(true);
        p.see(true);
        await p.settled();
        expect(p.loads).toHaveBeenCalledTimes(1);
        expect(p.reads.length).toBe(new Set(p.reads).size);
        expect(p.reads.filter((u) => /\/(art|sfx|music|structure|numbers|bindings)\//.test(u))).toEqual([]);
        expect(p.ui.countEl.textContent).toBe(WORDS.count(p.ui.entries.length, p.ui.entries.length));
    });
    it('mutant: a panel that reads at mount is seen by the row above', async () => {
        const file = fileURLToPath(new URL('./conceptLibraryPanelUI.js', import.meta.url));
        const src = readFileSync(file, 'utf8');
        const from = 'this.observer.observe(this.rootElement);';
        expect(src.split(from).length - 1).toBe(1);
        const copy = file.replace(/\.js$/, `.mutant-${process.pid}.mjs`);
        writeFileSync(copy, src.replace(from, 'this.load();'));
        try {
            const { ConceptLibraryPanelUI: Mutant } = await import(/* @vite-ignore */ pathToFileURL(copy).href);
            const reads = [];
            new Mutant(null, {}, 'x', { packIo: () => ({ ...nodePackIo(), readJson: async (url) => { reads.push(url); throw new Error('no'); } }) });
            await new Promise((r) => setTimeout(r, 20));
            expect(reads).not.toEqual([]);
        } finally { rmSync(copy); }
    });
    it('no list of packs: one line and Try again, which loads', async () => {
        const p = open((url) => url.endsWith('packs.json'));
        p.see(true);
        await p.settled();
        expect(p.ui.noticeEl.textContent).toBe(`${WORDS.failed}${WORDS.retry}`);
        p.state.broken = () => false;
        p.ui.noticeEl.all('cl-button')[0].fire('click');
        await vi.waitFor(() => expect(p.ui.listEl.all('cl-entry').length).toBeGreaterThan(0));
        expect(p.ui.noticeEl.textContent).toBe('');
    });
    it('one broken set: one line with its title, the rest is listed', async () => {
        const p = open((url) => url.includes('/meta/'));
        p.see(true);
        await p.settled();
        expect(p.ui.noticeEl.all('cl-failed').map((n) => n.text + n.children[0].text)).toEqual([WORDS.setFailed('Meta')]);
        expect(p.ui.listEl.all('cl-entry')).toHaveLength(p.ui.entries.length);
    });
});

describe('the list', () => {
    it('a filter with no result says so, and its button clears every filter', async () => {
        const p = open();
        p.see(true);
        await p.settled();
        p.ui.searchEl.value = 'no such thing at all';
        p.ui.describedEl.checked = true;
        p.ui.searchEl.fire('input');
        expect(p.ui.listEl.textContent).toBe(`${WORDS.nothing}${WORDS.clear}`);
        p.ui.listEl.all('cl-button')[0].fire('click');
        expect(p.ui.listEl.all('cl-entry')).toHaveLength(p.ui.entries.length);
    });
    it('an opened card and a folded group stay so when the list is drawn again', async () => {
        const p = open();
        p.see(true);
        await p.settled();
        const row = p.ui.listEl.all('cl-entry')[0];
        expect(row.all('cl-card')).toEqual([]);
        row.open = true;
        row.fire('toggle');
        const last = p.ui.listEl.all('cl-group').at(-1);
        last.open = false;
        last.fire('toggle');
        p.ui.draw();
        expect(p.ui.listEl.all('cl-entry')[0].all('cl-card')).toHaveLength(1);
        expect(p.ui.listEl.all('cl-group').map((g) => g.open)).toEqual(p.ui.listEl.all('cl-group').map((g, i, all) => i < all.length - 1));
    });
});

describe('the card', () => {
    it('every text of every committed entry has exactly one mark, and the note where a text has brackets', async () => {
        const { sets } = await loadLibrary(nodePackIo());
        for (const entry of buildEntries(sets)) {
            const card = createEntryCard(entry);
            const rows = card.all('cl-text');
            expect(rows).toHaveLength(textsOf(entry).length);
            const marks = rows.map((r) => r.all('cl-mark').filter((m) => m.dataset.mark));
            expect(marks.every((m) => m.length === 1 && Object.values(MARKS).includes(m[0].textContent)), entry.id).toBe(true);
            expect(card.all('cl-version').every((v) => v.all('cl-source').length > 0)).toBe(true);
            for (const m of entryMarks(entry)) expect(marks.flat().map((x) => x.dataset.mark)).toContain(m);
            expect(card.all('cl-note').length).toBe(textsOf(entry).some((t) => t.bracketed) ? 1 : 0);
        }
    });
});

describe('a text whose set did not load', () => {
    it('has its row, with no mark and no source line', () => {
        const source = { type: 'model', model: 'claude-opus-5-5', date: '2026-01-01' };
        const text = (over) => ({ slot: 'name', label: 'Name', text: 'A', source, bracketed: false, missing: false, ...over });
        const card = createEntryCard({ rules: [], versions: [{ set: 's', title: 'S', texts: [text(), text({ text: '(not loaded)', source: null, missing: true })] }] });
        expect(card.all('cl-text').map((r) => [r.children[1].textContent, r.all('cl-mark').length])).toEqual([['A', 2], ['(not loaded)', 0]]);
        expect(card.all('cl-source')).toHaveLength(1);
    });
});

describe('the code', () => {
    const FILES = ['conceptLibrary.js', 'entryCard.js', 'conceptLibraryPanelUI.js', 'index.js'];
    const source = (f) => readFileSync(new URL(`./${f}`, import.meta.url), 'utf8');
    it('⛔ names no pack, set or credit, and writes no HTML', async () => {
        const { sets } = await loadLibrary(nodePackIo());
        const games = sets.flatMap(({ pack }) => Object.values(pack.layers).flatMap((l) => Object.values(l.provenance.sources)).filter((s) => s.type === 'game').map((s) => s.name));
        const names = [...new Set([...games, ...sets.map((s) => `'${s.id}'`)])];
        for (const f of FILES) {
            for (const name of names) expect(source(f).includes(name), `${f}: ${name}`).toBe(false);
            expect(source(f)).not.toMatch(/innerHTML|insertAdjacentHTML/);
        }
    });
    it('the module is on in the app, off in the mystery mode, and its tab type is its own', () => {
        const config = (name) => JSON.parse(readFileSync(new URL(`../../module-configs/${name}`, import.meta.url), 'utf8'));
        for (const [name, on] of [['modules.json', true], ['modules-mystery.json', false]]) {
            expect(config(name).moduleDefinitions[moduleInfo.name].enabled, name).toBe(on);
            expect(config(name).loadPriority, name).toContain(moduleInfo.name);
        }
    });
});
