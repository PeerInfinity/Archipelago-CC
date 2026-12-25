/**
 * The Maze Room panel's layout (slice maze-panel-s1-relayout): the map first, then the view row (Fog of war FIRST), the
 * status line (message, item buttons, inventory), the thing reading and Mana, then the folding sections, Action queue
 * open and Play this room / Edit this room / Rules as data folded. A folded section's content is NOT built:
 * `_renderNow` runs on every keypress. The view is stored under `mazeRoom_view`; the retired "Show generator controls"
 * toggle (`genControlsVisible`) is dropped on load.
 *
 * maze-panel-s3-remove-generator: the Generator section is gone (no `generator` section, no Generate control); a
 * stored `generator` fold and the retired `mazeRoom_params` key are dropped on load; Reset Player lives in Play this
 * room, beside Explore, and still resets the room's state.
 *
 * nes-maze-rom S6b: "Runtime" is the first section, right under the status line (its own file,
 * mazeRoomUI.runtime.test.js, holds the chooser, the pending notice and the NES view's layout).
 *
 * Driven on a bare panel (`Object.create`) through the REAL `_renderNow`, `_renderCollapsibleSection`,
 * `_renderStatusLine`, `_renderViewToggles`, `_renderPlaySection`, `_loadFromLocalStorage` and `_saveViewSettings`.
 *
 * Mutants run on mazeRoomUI.js (each red, file restored and `cmp`-checked after):
 *  M1 the message shown only with a section open           → the status-line row red.
 *  M2 a folded section's builder called anyway            → the default-view and round-trip rows red.
 *  M3 another label put first in the view row             → the view-row row red.
 *  M4 `_saveViewSettings` still writes genControlsVisible → the old-value migration row red.
 *  M5 `play` open by default                              → three rows red.
 *  M6 the bot link activating 'loopsPanel'                → the bot-link row red.
 *  M7 stored ids not filtered to the known sections       → the old-value migration row red.
 *  M8 the view row rendered above the map                 → the order row red.
 *  S3 mutants (maze-panel-s3-remove-generator; each red, file restored and `cmp`-checked after):
 *  S3a Reset Player's click handler dropped                → the Reset Player row red (1).
 *  S3b `generator: false` back in MAZE_SECTION_DEFAULT_OPEN → the default-view, no-generator and load rows red (3).
 *  S3c the load no longer removes `mazeRoom_params`        → the load row red (1).
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { ItemUnderWay } from './mazeReplayWait.js';

const bus = vi.hoisted(() => ({
    published: [],
    subscribe() { return () => {}; },
    unsubscribe() {},
    publish(ev, data, from) { this.published.push({ ev, data, from }); },
}));
vi.mock('../../app/core/eventBus.js', () => ({ default: bus, eventBus: bus }));

const { MazeRoomUI, MAZE_SECTION_DEFAULT_OPEN } = await import('./mazeRoomUI.js');
const { createState } = await import('./mazeRoomEngine.js');
const { itemActionPicture, ACTION_GADGETS } = await import('./mazeItemActions.fixtures.js');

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
    ui.rootElement.focus = vi.fn();
    ui.collapsedSections = new Set();
    ui.expandedSections = new Set();
    ui.fogEnabled = true;
    ui._labText = '';
    ui.seedlingArtEnabled = true;
    ui.message = message;
    ui._itemUnderWay = new ItemUnderWay();
    ui.world = { width: 3, height: 2, actionLib: null };
    ui.state = { player_pos: { x: 0, y: 0 } };
    ui._chestNames = new Set();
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
    ui._renderVerifier = vi.fn(marker('verifier'));
    ui._renderPlaybackBar = vi.fn(marker('bar'));
    ui._renderPlaybackLogSection = vi.fn(marker('log'));
    ui._renderRules = vi.fn(marker('rules'));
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
            'runtime', 'actionQueue', 'play', 'edit', 'rules',
        ]);
        expect(byClass(ui.rootElement, 'maze-room-top-toolbar')).toHaveLength(0);
    });

    it('default view: Action queue open, the other three folded, and their content NOT built', () => {
        const ui = panel();
        ui._renderNow();
        expect(isOpen(ui, 'actionQueue')).toBe(true);
        for (const id of ['play', 'edit', 'rules']) expect(isOpen(ui, id)).toBe(false);
        expect(ui._renderActionQueue).toHaveBeenCalledTimes(1);
        for (const fn of ['_renderPlaybackBar', '_renderPlaybackLogSection', '_renderVerifier', '_renderRules']) {
            expect(ui[fn], fn).not.toHaveBeenCalled();
        }
        expect(MAZE_SECTION_DEFAULT_OPEN).toEqual({
            runtime: false, nesRom: true, nesKeys: false, mana: true, actionQueue: true, play: false, edit: false, rules: false,
        });
    });

    it('opening a section builds it; Play this room holds Explore, Reset Player, the bot link, the bar and the step log', () => {
        const ui = panel();
        ui._renderNow();
        section(ui, 'play').children[0].fire('click');
        expect(isOpen(ui, 'play')).toBe(true);
        const play = section(ui, 'play');
        expect(byClass(play, 'maze-room-explore-btn')).toHaveLength(1);
        expect(byClass(play, 'maze-room-reset-player-btn')).toHaveLength(1);
        expect(byClass(play, 'maze-room-bot-link')).toHaveLength(1);
        expect(byClass(play, 'stub-bar')).toHaveLength(1);
        expect(byClass(play, 'stub-log')).toHaveLength(1);
        // Reset Player sits beside Explore, in the same row.
        const row = byClass(play, 'maze-room-play-row')[0];
        const rowCls = row.children.map((c) => cls(c));
        const at = (c) => rowCls.findIndex((k) => k.includes(c));
        expect(at('maze-room-reset-player-btn')).toBe(at('maze-room-explore-btn') + 1);
    });

    it('the view row: Fog of war FIRST, Seedling art keeps its data-toggle; no Explore', () => {
        const ui = panel({ seedling: true });
        ui._renderNow();
        const row = ui.rootElement.children.find((c) => cls(c).includes('maze-room-view-toggles'));
        expect(row.children[0].tagName).toBe('LABEL');
        expect(text(row.children[0])).toContain('Fog of war');
        expect(row.children[1].dataset.toggle).toBe('seedling-art');
        expect(byClass(row, 'maze-room-explore-btn')).toHaveLength(0);
    });

    it('Edit this room: the button first, what it said last under it, then the Verifier; its header is the plain title', () => {
        const ui = panel();
        ui._renderNow();
        expect(ui._renderVerifier).not.toHaveBeenCalled();
        section(ui, 'edit').children[0].fire('click');
        const parts = () => byClass(section(ui, 'edit'), 'maze-room-edit')[0].children.map((c) => cls(c).at(-1));
        expect(parts()).toEqual(['maze-room-edit-in-lab', 'stub-verifier']);
        ui._labText = 'what the lab said';
        ui._renderNow();
        expect(parts()).toEqual(['maze-room-edit-in-lab', 'maze-room-lab-text', 'stub-verifier']);
        expect(text(section(ui, 'edit').children[0])).toMatch(/Edit this room$/);
        expect(byClass(section(ui, 'edit'), 'maze-room-edit-in-lab')[0].textContent).toBe('Edit in Maze Lab ▸');
        expect(byClass(section(ui, 'edit'), 'maze-room-lab-text')[0].textContent).toBe('what the lab said');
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
            fogEnabled: true, editMode: true, seedlingArt: false,
            genControlsVisible: false, collapsedSections: ['parameters', 'playback', 'editor', 'actionQueue'],
        }));
        const ui = panel();
        ui._loadFromLocalStorage();
        expect(ui.genControlsVisible).toBeUndefined();
        expect([...ui.collapsedSections]).toEqual(['actionQueue']);
        expect([...ui.expandedSections]).toEqual([]);
        ui._renderNow();
        expect(['actionQueue', 'play', 'edit', 'rules'].map((id) => isOpen(ui, id)))
            .toEqual([false, false, false, false]);
        ui._saveViewSettings();
        const saved = JSON.parse(store.get('mazeRoom_view'));
        expect(saved).toEqual({
            fogEnabled: true, seedlingArt: false,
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

describe('maze-panel-s3-remove-generator: no Generator; Reset Player in Play this room', () => {
    const everyOpen = (ui) => { for (const id of Object.keys(MAZE_SECTION_DEFAULT_OPEN)) ui.expandedSections.add(id); };

    it('with every section open, there is no generator section and no Generate, Params or stats control anywhere', () => {
        const ui = panel();
        everyOpen(ui);
        ui._renderNow();
        expect(topLevel(ui)).not.toContain('generator');
        expect(Object.keys(MAZE_SECTION_DEFAULT_OPEN)).not.toContain('generator');
        const labels = all(ui.rootElement, () => true).map((n) => n.textContent);
        for (const gone of ['Generate', 'Generating…', 'Save Params', 'Load Params', 'Reset Defaults']) {
            expect(labels, gone).not.toContain(gone);
        }
        for (const c of ['maze-room-generator', 'maze-room-params', 'maze-room-actions', 'maze-room-stats']) {
            expect(byClass(ui.rootElement, c), c).toHaveLength(0);
        }
        for (const fn of ['_renderGeneratorSection', '_renderParams', '_renderActions', '_renderStats',
            '_runGeneration', '_saveToLocalStorage']) {
            expect(MazeRoomUI.prototype[fn], fn).toBeUndefined();
        }
    });

    it('a stored generator fold and the retired mazeRoom_params key are dropped on load', () => {
        store.set('mazeRoom_params', JSON.stringify({ seed: 9, width: 20 }));
        store.set('mazeRoom_view', JSON.stringify({ expandedSections: ['generator', 'rules'], collapsedSections: ['generator'] }));
        const ui = panel();
        ui._loadFromLocalStorage();
        expect(store.has('mazeRoom_params')).toBe(false);
        expect(ui.params).toBeUndefined();
        expect([...ui.collapsedSections]).toEqual([]);
        expect([...ui.expandedSections]).toEqual(['rules']);
        ui._saveViewSettings();
        expect(JSON.parse(store.get('mazeRoom_view')).expandedSections).toEqual(['rules']);
    });

    it('no world, no Reset Player (as before: there is nothing to reset)', () => {
        const ui = panel();
        ui.world = null;
        ui.expandedSections.add('play');
        ui._renderNow();
        expect(byClass(section(ui, 'play'), 'maze-room-reset-player-btn')).toHaveLength(0);
    });

    it('Reset Player restarts the visit to the room on screen: entrance, blocks, struck obstacles, latches', () => {
        // A room with a rock, a block, a button and a door (the item-action fixtures), standing in for a loaded room:
        // Reset Player reads only `this.world`, never how it arrived.
        const ui = panel();
        ui.world = itemActionPicture(ACTION_GADGETS);
        const fresh = createState(ui.world);
        expect(fresh.blocks?.length).toBeGreaterThan(0);
        expect(fresh.broken).toEqual([]);
        ui.state = {
            ...fresh,
            player_pos: { x: fresh.player_pos.x + 1, y: fresh.player_pos.y },
            blocks: ['0,0'],
            broken: ['9,9'],
            turn: 7,
        };
        ui.message = 'something earlier';
        ui.expandedSections.add('play');
        ui._renderNow();
        byClass(section(ui, 'play'), 'maze-room-reset-player-btn')[0].fire('click');
        expect(ui.state.player_pos).toEqual(ui.world.entrance);
        expect(ui.state.blocks).toEqual(fresh.blocks);
        expect(ui.state.broken).toEqual([]);
        expect(ui.state.turn).toBe(0);
        expect(ui.message).toBe('');
        expect(ui.rootElement.focus).toHaveBeenCalled();
        // The panel re-rendered: the button is still there, in Play this room.
        expect(byClass(section(ui, 'play'), 'maze-room-reset-player-btn')).toHaveLength(1);
    });
});
