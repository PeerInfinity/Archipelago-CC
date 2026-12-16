/**
 * ⛓ THE EDITOR OPENS A RULES TEXT WITH ITS EMBEDDED DOCUMENTS FOLDED (⚖ the maintainer 2026-11-30 "Yes, fold them by
 * default") — the panel glue, over a fake view that keeps a fold set the way CodeMirror's does (a fold is an effect;
 * replacing the whole document drops every fold; an unfold removes one).
 *
 * Pinned: a new load, shown, folds every `region_atlas[<p>]` set and atlas document, exactly their values; a text
 * without them folds nothing and every text is byte-equal (folding is view-only); a hidden panel folds nothing until
 * shown; the user's unfold survives the same content rendered again (a load while hidden, then a tab back) and the
 * panel's own Apply; a NEW load after an Apply folds everything again (no state outlives its render).
 * Mutants (the packet's table): fold every render → "survives" rows red; fold in the content callback (no shown
 * guard) → "hidden folds nothing" red; drop the identity check → "tab back" red; drop the Apply source → "Apply" red.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const H = vi.hoisted(() => {
    const handlers = new Map();
    const bus = {
        subscribe: (ev, cb) => {
            if (!handlers.has(ev)) handlers.set(ev, new Set());
            handlers.get(ev).add(cb);
            return () => handlers.get(ev)?.delete(cb);
        },
        unsubscribe: (ev, cb) => handlers.get(ev)?.delete(cb),
        publish: (ev, data) => [...(handlers.get(ev) ?? [])].forEach((cb) => cb(data)),
    };
    return { handlers, bus, svc: null, replaces: 0, foldDispatches: 0 };
});

vi.mock('../stateManager/index.js', () => ({ stateManagerProxySingleton: {} }));
vi.mock('../editorCore/index.js', async () => {
    const { EDITOR_EVENTS } = await import('../editorCore/editorEvents.js');
    return {
        getModuleEventBus: () => H.bus,
        EDITOR_EVENTS,
        get editorDataService() { return H.svc; },
    };
});
vi.mock('./index.js', () => ({ getModuleEventBus: () => H.bus }));
vi.mock('../../utils/dataApplicator.js', () => ({ applyLoadedData: vi.fn() }));
vi.mock('./jsonEditorExtensions.js', () => ({
    jsonEditorExtensions: ({ onDocChanged }) => { H.onDocChanged = onDocChanged; return []; },
}));
vi.mock('./codemirror6Imports.js', () => {
    const docOf = (s) => ({ length: s.length, toString: () => s });
    /** CodeMirror's fold set, as far as the panel can see it: `size` and `between`. */
    const setOf = (folds) => ({
        size: folds.length,
        between(from, to, f) { for (const r of folds) if (r.to >= from && r.from <= to) f(r.from, r.to); },
    });
    class EditorView {
        constructor({ state }) { this.state = { doc: docOf(state.doc), folds: [] }; }
        dispatch({ changes, effects }) {
            if (changes) {
                H.replaces += 1;
                this.state = { doc: docOf(changes.insert), folds: [] }; // a whole-document replace drops every fold
            }
            if (effects) {
                H.foldDispatches += 1;
                this.state = { ...this.state, folds: [...this.state.folds, ...effects.map((e) => e.fold)] };
            }
        }
        destroy() {}
    }
    return {
        EditorView, EditorState: { create: ({ doc }) => ({ doc }) }, foldAll: () => {}, unfoldAll: () => {},
        foldEffect: { of: (fold) => ({ fold }) },
        foldedRanges: (state) => setOf(state.folds),
    };
});

const { EDITOR_EVENTS } = await import('../editorCore/editorEvents.js');
const { stringifyRulesJson } = await import('../shared/rulesJsonBuilder.js');
const { findEmbeddedDocumentRanges } = await import('./embeddedDocumentFolds.js');

const fakeElement = () => ({
    style: {}, classList: { add() {}, remove() {}, toggle() {} }, children: [],
    appendChild(c) { this.children.push(c); return c; }, addEventListener() {}, removeEventListener() {},
    setAttribute() {}, querySelector() { return null; },
});
const slot = (p) => ({
    atlas_id: `x-${p}`, level_set: { set_id: `s${p}` },
    level_set_document: { set_id: `s${p}`, rooms: [{ id: 0, name: 'a "{" room' }, { id: 1 }] },
    atlas_document: { rooms: { a: { x: 1 } } },
});
const LAB = (players = ['1']) => ({
    game_name: 'G', region_atlas: Object.fromEntries(players.map((p) => [p, slot(p)])), regions: { 1: { R: { name: 'R' } } },
});
const PRESET = () => ({ game_name: 'G', regions: { 1: { R: { name: 'R' } } }, region_atlas: { 1: { atlas_id: 'x' } } });
const load = (rules, source = 'userLoadedFile') => H.bus.publish(EDITOR_EVENTS.RAW_JSON_LOADED, { rawJsonData: rules, source });

let svc;
beforeEach(async () => {
    vi.resetModules();
    H.handlers.clear();
    H.replaces = 0;
    H.foldDispatches = 0;
    globalThis.window = { logger: { info() {}, warn() {}, error() {}, debug() {} } };
    globalThis.document = { createElement: fakeElement };
    ({ editorDataService: svc } = await import('../editorCore/editorDataService.js'));
    H.svc = svc;
    svc.initialize();
});
afterEach(() => {
    svc.dispose();
    delete globalThis.window;
    delete globalThis.document;
});

const mount = async (visible) => {
    const shows = [];
    const container = {
        element: fakeElement(), visible,
        on(ev, cb) { if (ev === 'show') shows.push(cb); },
        show() { this.visible = true; shows.forEach((cb) => cb()); },
        hide() { this.visible = false; },
    };
    const { default: CodeMirror6UI } = await import('./codeMirror6UI.js');
    const ui = new CodeMirror6UI(container, {});
    H.bus.publish(EDITOR_EVENTS.APP_READY, {});
    return { ui, container };
};
const view = (ui) => ui.editorView.state;
const foldedKeys = (ui) => {
    const text = view(ui).doc.toString();
    const at = new Map(findEmbeddedDocumentRanges(text).map((r) => [`${r.from}:${r.to}`, `${r.player}/${r.key}`]));
    return view(ui).folds.map((f) => at.get(`${f.from}:${f.to}`) ?? `OTHER ${f.from}:${f.to}`).sort();
};
const unfold = (ui, id) => {
    const text = view(ui).doc.toString();
    const r = findEmbeddedDocumentRanges(text).find((x) => `${x.player}/${x.key}` === id);
    ui.editorView.state.folds = view(ui).folds.filter((f) => !(f.from === r.from && f.to === r.to));
};
const ALL1 = ['1/atlas_document', '1/level_set_document'];

describe('the Editor folds a rules text\'s embedded documents', () => {
    it('a new load, shown: both documents of the one player are folded, exactly their values; the text is byte-equal', async () => {
        const { ui } = await mount(true);
        const rules = LAB();
        load(rules);
        expect(foldedKeys(ui)).toEqual(ALL1);
        expect(view(ui).doc.toString()).toBe(stringifyRulesJson(rules));
        expect(ui.getContent().text).toBe(stringifyRulesJson(rules));
    });

    it('two players: all four documents are folded', async () => {
        const { ui } = await mount(true);
        load(LAB(['1', '2']));
        expect(foldedKeys(ui)).toEqual([...ALL1, '2/atlas_document', '2/level_set_document']);
    });

    it('a rules text without them (a preset) folds nothing and dispatches no fold', async () => {
        const { ui } = await mount(true);
        load(PRESET());
        expect(view(ui).folds).toEqual([]);
        expect(H.foldDispatches).toBe(0);
        expect(ui.getContent().text).toBe(stringifyRulesJson(PRESET()));
    });

    it('hidden: a load folds nothing (nothing is rendered); shown, it renders once, folded', async () => {
        const { ui, container } = await mount(false);
        load(LAB());
        expect([H.replaces, H.foldDispatches]).toEqual([0, 0]);
        container.show();
        expect(H.replaces).toBe(1);
        expect(foldedKeys(ui)).toEqual(ALL1);
    });

    it('the user\'s unfold survives the same content again: a second event for the load, and a tab back after a load while hidden', async () => {
        const { ui, container } = await mount(true);
        load(LAB());
        unfold(ui, '1/level_set_document');
        load(LAB()); // the same rules again, shown
        expect(foldedKeys(ui)).toEqual(['1/atlas_document']);
        container.hide();
        load(LAB()); // the same rules, while hidden: a note
        container.show(); // tab back: renders, the same content
        expect(foldedKeys(ui)).toEqual(['1/atlas_document']);
    });

    it('the user\'s unfold survives an edit-and-Apply (the reload is the panel\'s own)', async () => {
        const { ui } = await mount(true);
        load(LAB());
        unfold(ui, '1/level_set_document');
        H.onDocChanged({ state: { doc: view(ui).doc } }); // a typed edit
        const edited = { ...LAB(), game_name: 'edited' };
        load(edited, 'editorApply'); // what Apply's files:jsonLoaded comes back as
        expect(view(ui).doc.toString()).toBe(stringifyRulesJson(edited));
        expect(foldedKeys(ui)).toEqual(['1/atlas_document']);
    });

    it('a NEW load after an Apply folds everything again, even when the Apply\'s reload arrived while hidden', async () => {
        const { ui, container } = await mount(true);
        load(LAB());
        unfold(ui, '1/level_set_document');
        container.hide();
        load({ ...LAB(), game_name: 'applied' }, 'editorApply'); // hidden: no render
        load({ ...LAB(), game_name: 'a new file' }); // a new load, still hidden
        container.show();
        expect(foldedKeys(ui)).toEqual(ALL1);
        load({ ...LAB(), game_name: 'another' }); // shown, a new load
        expect(foldedKeys(ui)).toEqual(ALL1);
    });

    it('a different source and back is new content: everything is folded again', async () => {
        const { ui } = await mount(true);
        load(LAB());
        unfold(ui, '1/level_set_document');
        svc.setCurrentSourceKey('localStorageMode');
        expect(view(ui).folds).toEqual([]);
        svc.setCurrentSourceKey('rules');
        expect(foldedKeys(ui)).toEqual(ALL1);
    });
});
