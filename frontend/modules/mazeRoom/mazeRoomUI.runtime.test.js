/**
 * The Maze panel's Runtime chooser and the NES view's layout (nes-maze-rom S6b; ⚖ the maintainer 2026-12-14 f8763ea4,
 * dba091b1).
 *
 *  - `mazeViewNotice`: the one line shown while the view setting differs from the view on screen, until the next
 *    region load (f8763ea4 Q2, dba091b1 Q1).
 *  - JS view: "Runtime" is the FIRST section, right under the status line, folded (dba091b1 Q3); the notice sits
 *    between the status line and it.
 *  - NES view: the screen is the panel's FIRST child; under it the notice, then "NES ROM" (open), "Keys" and
 *    "Runtime" (folded) (dba091b1 Q2); each fold is remembered as the JS view's are.
 *  - The chooser writes the SAME setting as Settings ▸ moduleSettings.mazeRoom.view, saved (not session-only), and
 *    switches nothing; a change from anywhere (`settings:changed`) brings the notice.
 *
 * Driven on a bare panel (`Object.create`) through the REAL `_renderNow`, `_renderCollapsibleSection`,
 * `_renderRuntimeChooser`, `_chooseView`, `_subscribeToViewSetting` and `_refreshViewSetting`.
 *
 * Mutants run on mazeRoomUI.js (each red, file restored and checked after; see the as-built):
 *  R1 the chooser calls syncView (switches at once)        → the chooser row red.
 *  R2 the settings:changed handler dropped                  → the Settings-panel row red.
 *  R3 "Runtime" appended after Rules as data in the JS view → the JS order row red.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

const bus = vi.hoisted(() => ({
    handlers: new Map(),
    subscribe(ev, fn) { (this.handlers.get(ev) ?? this.handlers.set(ev, []).get(ev)).push(fn); return () => {}; },
    unsubscribe(ev, fn) { this.handlers.set(ev, (this.handlers.get(ev) ?? []).filter((f) => f !== fn)); },
    publish(ev, data) { for (const fn of this.handlers.get(ev) ?? []) fn(data); },
}));
vi.mock('../../app/core/eventBus.js', () => ({ default: bus, eventBus: bus }));

const settings = vi.hoisted(() => ({
    base: new Map(),
    overrides: new Map(),
    writes: [],
    async getSetting(key, fallback) {
        if (this.overrides.has(key)) return this.overrides.get(key);
        return this.base.has(key) ? this.base.get(key) : fallback;
    },
    async updateSetting(key, value, { persist = true } = {}) {
        this.writes.push({ key, value, persist });
        if (persist) { this.overrides.delete(key); this.base.set(key, value); } else this.overrides.set(key, value);
        bus.publish('settings:changed', { key, value });
        return true;
    },
}));
vi.mock('../../app/core/settingsManager.js', () => ({ default: settings }));

const {
    MazeRoomUI, mazeViewNotice, MAZE_VIEW_SETTING, MAZE_SECTION_DEFAULT_OPEN, MAZE_NES_SECTIONS,
    MAZE_VIEW_PENDING_CLASS,
} = await import('./mazeRoomUI.js');

function fakeEl(tag) {
    const listeners = {};
    return {
        tagName: tag.toUpperCase(),
        children: [],
        dataset: {},
        style: {},
        className: '',
        textContent: '',
        value: '',
        parentNode: null,
        set innerHTML(_) { for (const c of this.children) c.parentNode = null; this.children = []; },
        appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
        addEventListener(ev, fn) { (listeners[ev] ||= []).push(fn); },
        fire(ev) { for (const fn of listeners[ev] ?? []) fn({}); },
        get classList() { const el = this; return { add(c) { el.className = `${el.className} ${c}`.trim(); } }; },
    };
}
const cls = (el) => (el.className || '').split(/\s+/);
const all = (el, pred, out = []) => {
    for (const c of el.children ?? []) { if (pred(c)) out.push(c); all(c, pred, out); }
    return out;
};
const byClass = (el, c) => all(el, (n) => cls(n).includes(c));
const flush = () => new Promise((r) => setTimeout(r, 0));

let store;
beforeEach(() => {
    globalThis.document = { createElement: fakeEl };
    store = new Map();
    globalThis.localStorage = {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
    };
    bus.handlers.clear();
    settings.base.clear();
    settings.overrides.clear();
    settings.writes.length = 0;
});
afterEach(() => { delete globalThis.document; delete globalThis.localStorage; });

/** A bare panel: the JS sub-renders that need a world are stubbed; the layout and the chooser are real. */
function panel({ nes = false } = {}) {
    const ui = Object.create(MazeRoomUI.prototype);
    ui.rootElement = fakeEl('div');
    ui.collapsedSections = new Set();
    ui.expandedSections = new Set();
    ui._viewSetting = nes ? 'nes' : 'js';
    ui._nesNotice = null;
    ui._viewSync = null;
    const marker = (name) => () => { const el = fakeEl('div'); el.className = `stub-${name}`; return el; };
    ui._renderMaze = marker('maze');
    ui._renderViewToggles = marker('toggles');
    ui._renderStatusLine = marker('status');
    ui._renderThingReading = () => null;
    ui._renderManaDisplay = () => null;
    ui._renderActionQueue = marker('queue');
    ui._renderPlaySection = marker('play');
    ui._renderEditSection = marker('edit');
    ui._renderRules = marker('rules');
    ui._applyRulesPending = () => {};
    ui.syncView = vi.fn(async () => {});
    ui.render = () => ui._renderNow();
    if (nes) {
        const screen = fakeEl('div'); screen.className = 'nes-maze-view';
        const controls = fakeEl('div'); controls.className = 'nes-maze-controls';
        const keys = fakeEl('div'); keys.className = 'nes-maze-keys';
        ui._nesView = { rootElement: screen, controlsElement: controls, keysElement: keys, asked: 0, showBuildButton() { this.asked += 1; } };
    } else {
        ui._nesView = null;
    }
    return ui;
}
const topLevel = (ui) => ui.rootElement.children.map((c) => c.dataset.sectionId ?? cls(c)[0]);
const section = (ui, id) => ui.rootElement.children.find((c) => c.dataset.sectionId === id);
const isOpen = (ui, id) => cls(section(ui, id)).includes('is-expanded');
const noticeText = (ui) => byClass(ui.rootElement, MAZE_VIEW_PENDING_CLASS).map((n) => n.textContent);
const chooser = (ui) => byClass(section(ui, 'runtime'), 'maze-room-runtime-select')[0];

describe('mazeViewNotice: the setting against the view on screen', () => {
    it('says what the next region load will do, and nothing when they agree', () => {
        expect(mazeViewNotice({ setting: 'js', showing: 'js' })).toBeNull();
        expect(mazeViewNotice({ setting: 'nes', showing: 'nes' })).toBeNull();
        expect(mazeViewNotice({ setting: 'nes', showing: 'js' })).toBe('NES view starts at the next region');
        expect(mazeViewNotice({ setting: 'js', showing: 'nes' })).toBe('NES view ends at the next region');
        // an unknown or missing value is the default, js
        expect(mazeViewNotice({ setting: undefined, showing: 'js' })).toBeNull();
        expect(mazeViewNotice({ setting: 'bogus', showing: 'nes' })).toBe('NES view ends at the next region');
    });
    it('is quiet while a region load switches, and when the NES build was refused (the fallback notice says why)', () => {
        expect(mazeViewNotice({ setting: 'nes', showing: 'js', syncing: true })).toBeNull();
        expect(mazeViewNotice({ setting: 'nes', showing: 'js', fallback: true })).toBeNull();
        // the fallback is about nes; going back to js while it shows needs no line (they agree)
        expect(mazeViewNotice({ setting: 'js', showing: 'js', fallback: true })).toBeNull();
    });
});

describe('JS view: "Runtime" is the first section, right under the status line', () => {
    it('order and default folds', () => {
        const ui = panel();
        ui._renderNow();
        expect(topLevel(ui)).toEqual([
            'stub-maze', 'stub-toggles', 'stub-status', 'runtime', 'actionQueue', 'play', 'edit', 'rules',
        ]);
        expect(isOpen(ui, 'runtime')).toBe(false);
        expect(MAZE_SECTION_DEFAULT_OPEN.runtime).toBe(false);
    });
    it('the notice sits between the status line and "Runtime"', () => {
        const ui = panel();
        ui._viewSetting = 'nes';
        ui._renderNow();
        expect(topLevel(ui).slice(2, 5)).toEqual(['stub-status', MAZE_VIEW_PENDING_CLASS, 'runtime']);
        expect(noticeText(ui)).toEqual(['NES view starts at the next region']);
    });
});

describe('NES view: the screen first, everything else in sections', () => {
    it('screen, then "NES ROM" (open: the controls), "Keys" and "Runtime" (folded)', () => {
        const ui = panel({ nes: true });
        ui._renderNow();
        expect(ui.rootElement.children[0]).toBe(ui._nesView.rootElement);
        expect(topLevel(ui)).toEqual(['nes-maze-view', ...MAZE_NES_SECTIONS]);
        expect(MAZE_NES_SECTIONS).toEqual(['nesRom', 'nesKeys', 'runtime']);
        expect(isOpen(ui, 'nesRom')).toBe(true);
        expect(isOpen(ui, 'nesKeys')).toBe(false);
        expect(isOpen(ui, 'runtime')).toBe(false);
        expect(byClass(section(ui, 'nesRom'), 'nes-maze-controls')).toHaveLength(1);
        // every top-level child but the screen is a section
        expect(ui.rootElement.children.slice(1).every((c) => cls(c).includes('maze-room-collapsible'))).toBe(true);
    });
    it('the notice sits right under the screen; the folds are remembered as the JS view\'s are', () => {
        const ui = panel({ nes: true });
        ui._viewSetting = 'js';
        ui._renderNow();
        expect(topLevel(ui).slice(0, 2)).toEqual(['nes-maze-view', MAZE_VIEW_PENDING_CLASS]);
        expect(noticeText(ui)).toEqual(['NES view ends at the next region']);
        section(ui, 'nesKeys').children[0].fire('click');
        section(ui, 'nesRom').children[0].fire('click');
        expect(isOpen(ui, 'nesKeys')).toBe(true);
        expect(byClass(section(ui, 'nesKeys'), 'nes-maze-keys')).toHaveLength(1);
        expect(isOpen(ui, 'nesRom')).toBe(false);
        const saved = JSON.parse(store.get('mazeRoom_view'));
        expect(saved.expandedSections).toEqual(['nesKeys']);
        expect(saved.collapsedSections).toEqual(['nesRom']);
        const { asked } = ui._nesView;
        ui._renderNow(); // a walk's start and end render the panel: Build ROM is off or on from then
        expect(ui._nesView.asked).toBe(asked + 1);
        const again = panel({ nes: true });
        again._loadFromLocalStorage();
        again._renderNow();
        expect(isOpen(again, 'nesKeys')).toBe(true);
        expect(isOpen(again, 'nesRom')).toBe(false);
    });
    it('a render with nothing new for it (a paid step, a walker\'s tick) takes nothing out of the panel; a new line, a fold, another view and the JS view between do', () => {
        const ui = panel({ nes: true });
        ui._renderNow();
        const drawn = () => [...ui.rootElement.children];
        const before = drawn();
        for (let i = 0; i < 3; i++) ui._renderNow();
        expect(ui._nesView.asked).toBe(4);
        expect(drawn().every((c, i) => c === before[i]) && drawn().length === before.length).toBe(true);
        ui._viewSetting = 'js';
        ui._renderNow();
        expect(noticeText(ui)).toEqual(['NES view ends at the next region']);
        const old = section(ui, 'nesKeys');
        old.children[0].fire('click');
        expect([section(ui, 'nesKeys') === old, isOpen(ui, 'nesKeys')]).toEqual([false, true]);
        const nes = ui._nesView;
        ui._nesView = null;
        ui._renderNow();
        expect(topLevel(ui)).toContain('stub-maze');
        ui._nesView = nes;
        ui._renderNow();
        expect(topLevel(ui)[0]).toBe('nes-maze-view');
        ui._nesView = { ...nes, rootElement: Object.assign(fakeEl('div'), { className: 'another-view' }) };
        ui._renderNow();
        expect(topLevel(ui)[0]).toBe('another-view');
    });
});

describe('the chooser and the setting', () => {
    for (const nes of [false, true]) {
        it(`${nes ? 'NES' : 'JS'} view: the chooser is in "Runtime", shows the setting, writes it SAVED and switches nothing`, async () => {
            const ui = panel({ nes });
            const view = ui._nesView;
            ui._viewSetting = nes ? 'nes' : 'js';
            ui.expandedSections.add('runtime');
            ui._renderNow();
            const select = chooser(ui);
            expect(select.children.map((o) => [o.value, o.textContent])).toEqual([['js', 'JS'], ['nes', 'NES']]);
            expect(select.value).toBe(nes ? 'nes' : 'js');
            const pick = nes ? 'js' : 'nes';
            select.value = pick;
            select.fire('change');
            await flush();
            expect(settings.writes).toEqual([{ key: MAZE_VIEW_SETTING, value: pick, persist: true }]);
            expect(ui.syncView).not.toHaveBeenCalled();
            expect(ui._nesView).toBe(view);
            expect(noticeText(ui)).toEqual([nes ? 'NES view ends at the next region' : 'NES view starts at the next region']);
            expect(chooser(ui).value).toBe(pick);
        });
    }

    it('a change made elsewhere (the Settings panel, a tutorial) brings the notice; changing back removes it', async () => {
        const ui = panel();
        ui._subscribeToViewSetting();
        await flush();
        ui._renderNow();
        expect(noticeText(ui)).toEqual([]);
        await settings.updateSetting(MAZE_VIEW_SETTING, 'nes', { persist: false });
        await flush();
        expect(noticeText(ui)).toEqual(['NES view starts at the next region']);
        expect(ui.syncView).not.toHaveBeenCalled();
        settings.overrides.delete(MAZE_VIEW_SETTING);
        bus.publish('settings:changed', { key: MAZE_VIEW_SETTING, value: 'js' });
        await flush();
        expect(noticeText(ui)).toEqual([]);
    });

    it('a persistent pick that only clears a session override (no event) is still re-read', async () => {
        const ui = panel();
        settings.overrides.set(MAZE_VIEW_SETTING, 'nes');
        ui._viewSetting = 'nes';
        ui.expandedSections.add('runtime');
        ui._renderNow();
        // updateSetting with the base already 'js' publishes nothing in the real settingsManager
        const real = settings.updateSetting;
        settings.updateSetting = vi.fn(async (key, value) => { settings.overrides.delete(key); settings.base.set(key, value); return true; });
        try { await ui._chooseView('js'); } finally { settings.updateSetting = real; }
        expect(ui._viewSetting).toBe('js');
        expect(noticeText(ui)).toEqual([]);
    });
});
