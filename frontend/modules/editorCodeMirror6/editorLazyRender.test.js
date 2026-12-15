/**
 * ⛓ THE EDITOR RENDERS A LOADED FILE ONLY WHEN SHOWN (⚖ the maintainer 2026-11-30, "Lazy editor now; compacting later").
 * Measured before: every rules load re-stringified the whole rules.json (indent 2) and replaced the Editor panel's
 * document even while the panel sat in a hidden tab — ~3 s a load for a world that carries its own level set (~6 MB
 * of text). Now:
 *   · editorDataService holds the loaded rules as a value (a snapshot) and makes the text only when it is READ — the
 *     same text the eager path made (the lab writer's text, stringifyLabRulesJson, of the rules as loaded), at most
 *     once per value;
 *   · the CodeMirror panel renders only while shown; a change while hidden is a note, rendered once on show; Apply and
 *     the legacy getContent flush first, so a stale document is never applied or written back.
 * Mutants: an eager stringify on load → "a load makes no text" reds; the panel renders while hidden → "hidden: no
 * render" reds; no render on show → "shown again: ONE render" reds; no snapshot → "as LOADED" reds; getContent without
 * a flush → "never written back" reds.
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
    return { handlers, bus, svc: null, dispatched: [], stringifyCalls: 0 };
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
vi.mock('./jsonEditorExtensions.js', () => ({ jsonEditorExtensions: () => [] }));
vi.mock('./codemirror6Imports.js', () => {
    const docOf = (s) => ({ length: s.length, toString: () => s });
    class EditorView {
        constructor({ state }) { this.state = { doc: docOf(state.doc) }; }
        dispatch({ changes }) {
            if (!changes) return; // a fold (effects only): the document is untouched (editorFoldDocuments.test.js)
            H.dispatched.push(changes.insert); this.state = { doc: docOf(changes.insert) };
        }
        destroy() {}
    }
    return {
        EditorView, EditorState: { create: ({ doc }) => ({ doc }) }, foldAll: () => {}, unfoldAll: () => {},
        foldEffect: { of: (v) => v }, foldedRanges: () => ({ size: 0, between() {} }),
    };
});
vi.mock('../shared/rulesJsonBuilder.js', async (importOriginal) => {
    const real = await importOriginal();
    return { ...real, stringifyRulesJson: (...a) => { H.stringifyCalls += 1; return real.stringifyRulesJson(...a); } };
});

const { EDITOR_EVENTS } = await import('../editorCore/editorEvents.js');
// ⛓ lab-rules-tile-rows-compact (lab-14 + js-31 re-pointed this expectation): the service's text is the LAB writer's,
// `stringifyLabRulesJson` (RULES carries a level_set_document whose `[[1, 2, 3]]` it writes on one line). It calls the
// (counted) shared writer once, so the expectation's own call is taken back out of the count.
const { stringifyLabRulesJson } = await import('../procgenCore/labRulesText.js');
const realStringify = (rules) => {
    const calls = H.stringifyCalls;
    try { return stringifyLabRulesJson(rules); } finally { H.stringifyCalls = calls; }
};
const { createShownRenderGate } = await import('./shownRenderGate.js');

/** A permissive stand-in for a DOM element: what the panel's controls touch, nothing more. */
const fakeElement = () => ({
    style: {}, classList: { add() {}, remove() {}, toggle() {} }, children: [],
    appendChild(c) { this.children.push(c); return c; }, addEventListener() {}, removeEventListener() {},
    setAttribute() {}, querySelector() { return null; },
});
const RULES = () => ({
    game_name: 'G', region_atlas: { 1: { atlas_id: 'x-0000abcd', level_set_document: { set_id: 's', rooms: [[1, 2, 3]] } } },
    regions: { 1: { R: { name: 'R', locations: [{ name: 'L' }] } } },
});
const load = (rules) => H.bus.publish(EDITOR_EVENTS.RAW_JSON_LOADED, { rawJsonData: rules, source: 'test' });

let svc;
beforeEach(async () => {
    vi.resetModules();
    H.handlers.clear();
    H.dispatched.length = 0;
    H.stringifyCalls = 0;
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

describe('editorDataService — the loaded rules\' text is made only when read', () => {
    it('a load makes no text: a change callback that does not read `text` costs no stringify', () => {
        const seen = [];
        svc.onContentChanged((content, key) => seen.push(key));
        load(RULES());
        expect(seen).toEqual(['rules']);
        expect(H.stringifyCalls).toBe(0);
        expect(svc.isTextPending('rules')).toBe(true);
        expect(svc.getContentSources().rules.loaded).toBe(true);
    });
    it('reading makes it ONCE, and it is the text the eager path made (the lab writer\'s text of the rules)', () => {
        const rules = RULES();
        load(rules);
        const a = svc.getContent().text;
        const b = svc.getContent('rules').text;
        expect(a).toBe(realStringify(rules));
        expect(b).toBe(a);
        expect(H.stringifyCalls).toBe(1);
        expect(svc.isTextPending('rules')).toBe(false);
    });
    it('a callback that reads `content.text` gets the text', () => {
        let text = null;
        svc.onContentChanged((content) => { text = content.text; });
        const rules = RULES();
        load(rules);
        expect(text).toBe(realStringify(rules));
        expect(H.stringifyCalls).toBe(1);
    });
    it('the text is the rules as LOADED: an edit to the object after the load does not reach it (a snapshot)', () => {
        const rules = RULES();
        const asLoaded = realStringify(rules);
        load(rules);
        rules.game_name = 'EDITED AFTER THE LOAD';
        expect(svc.getContent().text).toBe(asLoaded);
    });
    it('a newer load replaces a pending one; only the newest is ever stringified', () => {
        load(RULES());
        const second = { ...RULES(), game_name: 'second' };
        load(second);
        expect(svc.getContent().text).toBe(realStringify(second));
        expect(H.stringifyCalls).toBe(1);
    });
    it('setContent / a typed edit supersede a pending text (the newer text wins, nothing stringified)', () => {
        load(RULES());
        svc.setContent('rules', 'set by hand');
        expect(svc.getContent().text).toBe('set by hand');
        load(RULES());
        svc.updateCurrentContent('typed');
        expect(svc.getContent().text).toBe('typed');
        expect(H.stringifyCalls).toBe(0);
    });
    it('another source selected: a rules load notifies nobody and makes nothing until rules is selected', () => {
        const seen = [];
        svc.setCurrentSourceKey('localStorageMode');
        svc.onContentChanged((content, key) => seen.push([key, key === 'rules' ? content.text.length > 0 : null]));
        load(RULES());
        expect(seen).toEqual([]);
        expect(H.stringifyCalls).toBe(0);
        svc.setCurrentSourceKey('rules');
        expect(seen).toEqual([['rules', true]]);
        expect(H.stringifyCalls).toBe(1);
    });
    it('a value that cannot be cloned gets the error text at once (as the eager stringify did), never a throw', () => {
        load({ game_name: 'G', bad: () => 1 });
        expect(svc.isTextPending('rules')).toBe(false);
        expect(svc.getContent().text).toBe('Error: Could not display rules JSON.');
    });
    it('the boot rules (G_combinedModeData.rulesConfig) are lazy too', async () => {
        svc.dispose();
        vi.resetModules();
        const rules = RULES();
        globalThis.window.G_combinedModeData = { rulesConfig: rules };
        const fresh = (await import('../editorCore/editorDataService.js')).editorDataService;
        H.svc = fresh;
        H.stringifyCalls = 0;
        fresh.initialize();
        expect(H.stringifyCalls).toBe(0);
        expect(fresh.getContent('rules').text).toBe(realStringify(rules));
        expect(H.stringifyCalls).toBe(1);
        svc = fresh;
    });
});

describe('shownRenderGate — render while shown; a hidden change is a note, rendered once on show', () => {
    const gate = (shown) => {
        const s = { shown, renders: 0 };
        s.g = createShownRenderGate({ isShown: () => s.shown, render: () => { s.renders += 1; } });
        return s;
    };
    it('shown: every request renders', () => {
        const s = gate(true);
        expect([s.g.request(), s.g.request()]).toEqual([true, true]);
        expect(s.renders).toBe(2);
        expect(s.g.stale).toBe(false);
    });
    it('hidden: requests render nothing; shown again → ONE render; a second show renders nothing', () => {
        const s = gate(false);
        s.g.request(); s.g.request(); s.g.request();
        expect(s.renders).toBe(0);
        expect(s.g.stale).toBe(true);
        s.shown = true;
        expect(s.g.onShow()).toBe(true);
        expect(s.g.onShow()).toBe(false);
        expect(s.renders).toBe(1);
    });
    it('flush renders only when stale', () => {
        const s = gate(false);
        expect(s.g.flush()).toBe(false);
        s.g.request();
        expect(s.g.flush()).toBe(true);
        expect(s.g.flush()).toBe(false);
        expect(s.renders).toBe(1);
    });
});

describe('the CodeMirror panel — a load while hidden renders nothing and makes no text; shown, it shows the rules', () => {
    const mount = async (visible) => {
        const shows = [];
        const container = {
            element: fakeElement(), visible,
            on(ev, cb) { if (ev === 'show') shows.push(cb); },
            show() { this.visible = true; shows.forEach((cb) => cb()); },
        };
        const { default: CodeMirror6UI } = await import('./codeMirror6UI.js');
        const ui = new CodeMirror6UI(container, {});
        H.bus.publish(EDITOR_EVENTS.APP_READY, {});
        return { ui, container };
    };
    it('hidden: a load → no dispatch and no stringify; shown again → ONE render with the loaded rules', async () => {
        const { ui, container } = await mount(false);
        const rules = RULES();
        load(rules);
        load(rules);
        expect(H.dispatched).toEqual([]);
        expect(H.stringifyCalls).toBe(0);
        container.show();
        expect(H.dispatched).toEqual([realStringify(rules)]);
        expect(H.stringifyCalls).toBe(1);
        expect(ui.editorView.state.doc.toString()).toBe(realStringify(rules));
    });
    it('shown: a load renders at once (the old behaviour, unchanged)', async () => {
        await mount(true);
        const rules = RULES();
        load(rules);
        expect(H.dispatched).toEqual([realStringify(rules)]);
    });
    it('the legacy getContent flushes first: a stale document is never written back over newer content', async () => {
        const { ui } = await mount(true);
        load({ ...RULES(), game_name: 'first' });
        ui.container.visible = false;
        const second = { ...RULES(), game_name: 'second' };
        load(second);
        expect(ui.getContent().text).toBe(realStringify(second));
        expect(ui.editorView.state.doc.toString()).toBe(realStringify(second));
    });
});
