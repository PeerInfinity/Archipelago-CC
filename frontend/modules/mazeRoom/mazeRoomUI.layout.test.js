/**
 * The Maze Room panel's layout (slice maze-panel-s1-relayout): the map first, then the view row (Fog of war FIRST), the
 * status line (message, item buttons, inventory), the thing reading and Mana, then the folding sections, Action queue
 * open and Play this room / Edit this room / Rules as data / Generator folded. A folded section's content is NOT built:
 * `_renderNow` runs on every keypress. The view is stored under `mazeRoom_view`; the retired "Show generator controls"
 * toggle (`genControlsVisible`) is dropped on load.
 *
 * Driven on a bare panel (`Object.create`) through the REAL `_renderNow`, `_renderCollapsibleSection`,
 * `_renderStatusLine`, `_renderViewToggles`, `_renderPlaySection`, `_loadFromLocalStorage` and `_saveViewSettings`.
 *
 * Mutants run on mazeRoomUI.js (each red, file restored and `cmp`-checked after):
 *  M1 the message shown only with Generator open          → the status-line row red.
 *  M2 a folded section's builder called anyway            → the default-view and round-trip rows red.
 *  M3 an Edit mode label put first in the view row        → the view-row row red.
 *  M4 `_saveViewSettings` still writes genControlsVisible → the old-value migration row red.
 *  M5 `play` open by default                              → three rows red.
 *  M6 the bot link activating 'loopsPanel'                → the bot-link row red.
 *  M7 stored ids not filtered to the known sections       → the old-value migration row red.
 *  M8 the view row rendered above the map                 → the order row red.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

const bus = vi.hoisted(() => ({
    published: [],
    subscribe() { return () => {}; },
    unsubscribe() {},
    publish(ev, data, from) { this.published.push({ ev, data, from }); },
}));
vi.mock('../../app/core/eventBus.js', () => ({ default: bus, eventBus: bus }));

const { MazeRoomUI, MAZE_SECTION_DEFAULT_OPEN } = await import('./mazeRoomUI.js');

function fakeEl(tag) {
    const listeners = {};
    return {
        tagName: tag.toUpperCase(),
        children: [],
        dataset: {},
        style: {},
        className: '',
        textContent: '',
        title: '',
        type: '',
        checked: false,
        disabled: false,
        set innerHTML(_) { this.children = []; },
        appendChild(c) { this.children.push(c); return c; },
        addEventListener(ev, fn) { (listeners[ev] ||= []).push(fn); },
        fire(ev) { for (const fn of listeners[ev] ?? []) fn({}); },
        get classList() { const el = this; return { add(c) { el.className = `${el.className} ${c}`.trim(); } }; },
    };
}
const fakeDocument = { createElement: fakeEl, createTextNode: (t) => ({ tagName: '#text', textContent: t, children: [] }) };
const cls = (el) => (el.className || '').split(/\s+/);
const all = (el, pred, out = []) => {
    for (const c of el.children ?? []) { if (pred(c)) out.push(c); all(c, pred, out); }
    return out;
};
const byClass = (el, c) => all(el, (n) => cls(n).includes(c));
const text = (el) => (el.tagName === '#text' ? el.textContent : el.textContent + (el.children ?? []).map(text).join(''));

let store;
beforeEach(() => {
    globalThis.document = fakeDocument;
    store = new Map();
    globalThis.localStorage = {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
    };
    bus.published.length = 0;
});
afterEach(() => { delete globalThis.document; delete globalThis.localStorage; });

/** A bare panel whose sub-renders that need a real world are stubbed; the layout methods are real. */
function panel({ message = '', seedling = false } = {}) {
    const ui = Object.create(MazeRoomUI.prototype);
    ui.rootElement = fakeEl('div');
    ui.rootElement.className = 'maze-room-panel';
    ui.collapsedSections = new Set();
    ui.expandedSections = new Set();
    ui.fogEnabled = true;
    ui.editMode = false;
    ui.seedlingArtEnabled = true;
    ui.message = message;
    ui.world = { width: 3, height: 2, actionLib: null };
    ui.state = { player_pos: { x: 0, y: 0 } };
    const marker = (name) => () => { const el = fakeEl('div'); el.className = `stub-${name}`; return el; };
    ui._renderMaze = marker('maze');
    ui._renderThingReading = () => null;
    ui._renderManaDisplay = () => null;
    ui._currentInventory = () => new Map();
    ui._seedlingSkin = () => (seedling ? { level: 1 } : null);
    ui._seedlingArt = null;
    ui._applyRulesPending = () => {};
    // The section builders: real names, spied, so the test sees which ran.
    ui._renderActionQueue = vi.fn(marker('queue'));
    ui._renderEditor = vi.fn(marker('editor'));
    ui._renderPlaybackBar = vi.fn(marker('bar'));
    ui._renderPlaybackLogSection = vi.fn(marker('log'));
    ui._renderRules = vi.fn(marker('rules'));
    ui._renderParams = vi.fn(marker('params'));
    ui._renderActions = vi.fn(marker('actions'));
    ui._renderStats = vi.fn(marker('stats'));
    ui.render = () => ui._renderNow();
    return ui;
}
const topLevel = (ui) => ui.rootElement.children.map((c) => c.dataset.sectionId ?? cls(c)[0]);
const section = (ui, id) => ui.rootElement.children.find((c) => c.dataset.sectionId === id);
const isOpen = (ui, id) => cls(section(ui, id)).includes('is-expanded');

describe('Maze Room panel layout (maze-panel-s1-relayout)', () => {
    it('the map first, then the view row, the status line, then the sections in order', () => {
        const ui = panel();
        ui._renderNow();
        expect(topLevel(ui)).toEqual([
            'stub-maze', 'maze-room-view-toggles', 'maze-room-status',
            'actionQueue', 'play', 'edit', 'rules', 'generator',
        ]);
        expect(byClass(ui.rootElement, 'maze-room-top-toolbar')).toHaveLength(0);
    });

    it('default view: Action queue open, the other four folded, and their content NOT built', () => {
        const ui = panel();
        ui._renderNow();
        expect(isOpen(ui, 'actionQueue')).toBe(true);
        for (const id of ['play', 'edit', 'rules', 'generator']) expect(isOpen(ui, id)).toBe(false);
        expect(ui._renderActionQueue).toHaveBeenCalledTimes(1);
        for (const fn of ['_renderPlaybackBar', '_renderPlaybackLogSection', '_renderEditor', '_renderRules',
            '_renderParams', '_renderActions', '_renderStats']) {
            expect(ui[fn], fn).not.toHaveBeenCalled();
        }
        expect(MAZE_SECTION_DEFAULT_OPEN).toMatchObject({ actionQueue: true, mana: true, play: false, generator: false });
    });

    it('opening a section builds it; Play this room holds Explore, the bot link, the bar and the step log', () => {
        const ui = panel();
        ui._renderNow();
        section(ui, 'play').children[0].fire('click');
        expect(isOpen(ui, 'play')).toBe(true);
        const play = section(ui, 'play');
        expect(byClass(play, 'maze-room-explore-btn')).toHaveLength(1);
        expect(byClass(play, 'maze-room-bot-link')).toHaveLength(1);
        expect(byClass(play, 'stub-bar')).toHaveLength(1);
        expect(byClass(play, 'stub-log')).toHaveLength(1);
        section(ui, 'generator').children[0].fire('click');
        const gen = section(ui, 'generator');
        expect(['stub-params', 'stub-actions', 'stub-stats'].map((c) => byClass(gen, c).length)).toEqual([1, 1, 1]);
    });

    it('the view row: Fog of war FIRST, Seedling art keeps its data-toggle; no Edit mode, no Explore', () => {
        const ui = panel({ seedling: true });
        ui._renderNow();
        const row = ui.rootElement.children.find((c) => cls(c).includes('maze-room-view-toggles'));
        expect(row.children[0].tagName).toBe('LABEL');
        expect(text(row.children[0])).toContain('Fog of war');
        expect(row.children[1].dataset.toggle).toBe('seedling-art');
        expect(text(row)).not.toContain('Edit mode');
        expect(byClass(row, 'maze-room-explore-btn')).toHaveLength(0);
    });

    it('Edit this room holds the Edit mode checkbox; its header says (editing) while Edit mode is on', () => {
        const ui = panel();
        ui.editMode = true;
        ui._renderNow();
        expect(text(section(ui, 'edit').children[0])).toContain('Edit this room (editing)');
        expect(ui._renderEditor).not.toHaveBeenCalled();
        section(ui, 'edit').children[0].fire('click');
        expect(text(section(ui, 'edit'))).toContain('Edit mode');
        expect(ui._renderEditor).toHaveBeenCalled();
    });

    it('the message ("Loaded region: …") is on the status line with every section folded', () => {
        const ui = panel({ message: 'Loaded region: Maze 1' });
        ui._renderNow();
        const status = ui.rootElement.children.find((c) => cls(c).includes('maze-room-status'));
        const msg = byClass(status, 'maze-room-message');
        expect(msg.map((m) => m.textContent)).toEqual(['Loaded region: Maze 1']);
    });

    it('the bot link brings the Playback Bot forward with the registered ui:activatePanel', () => {
        const ui = panel();
        ui.expandedSections.add('play');
        ui._renderNow();
        byClass(section(ui, 'play'), 'maze-room-bot-link')[0].fire('click');
        expect(bus.published).toContainEqual({ ev: 'ui:activatePanel', data: { panelId: 'playbackBotPanel' }, from: 'mazeRoom' });
    });
});

describe('mazeRoom_view: default-folded sections and the genControlsVisible drop', () => {
    it('an OLD stored value loads cleanly: the toggle and the retired ids are dropped, actionQueue keeps its fold', () => {
        store.set('mazeRoom_view', JSON.stringify({
            fogEnabled: true, editMode: false, seedlingArt: false,
            genControlsVisible: false, collapsedSections: ['parameters', 'playback', 'editor', 'actionQueue'],
        }));
        const ui = panel();
        ui._loadFromLocalStorage();
        expect(ui.genControlsVisible).toBeUndefined();
        expect([...ui.collapsedSections]).toEqual(['actionQueue']);
        expect([...ui.expandedSections]).toEqual([]);
        ui._renderNow();
        expect(['actionQueue', 'play', 'edit', 'rules', 'generator'].map((id) => isOpen(ui, id)))
            .toEqual([false, false, false, false, false]);
        ui._saveViewSettings();
        const saved = JSON.parse(store.get('mazeRoom_view'));
        expect(saved).not.toHaveProperty('genControlsVisible');
        expect(saved).toEqual({
            fogEnabled: true, editMode: false, seedlingArt: false,
            collapsedSections: ['actionQueue'], expandedSections: [],
        });
    });

    it('opening a default-folded section persists it (expandedSections) and round-trips', () => {
        const ui = panel();
        ui._renderNow();
        section(ui, 'rules').children[0].fire('click');
        section(ui, 'actionQueue').children[0].fire('click');
        const saved = JSON.parse(store.get('mazeRoom_view'));
        expect(saved.expandedSections).toEqual(['rules']);
        expect(saved.collapsedSections).toEqual(['actionQueue']);
        const again = panel();
        again._loadFromLocalStorage();
        again._renderNow();
        expect(isOpen(again, 'rules')).toBe(true);
        expect(isOpen(again, 'actionQueue')).toBe(false);
        expect(again._renderRules).toHaveBeenCalledTimes(1);
    });
});
