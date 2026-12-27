/**
 * frontend-mobile-basics (⚖ the maintainer 2026-12-10, liaison-12 uuids cbab8746, fb863981, 457ffd2f; js-39 rulings): the
 * mobile layout starts with the small preset's panels, opens the rest on demand, closes a tab with its ×, and the
 * Modules checkbox takes a panel away and brings it back.
 *
 * - The start set per mode: `default`, `default+loops`, `default+flash` open only their panels; a test mode and
 *   automation (`full`) open every registered panel, as before.
 * - A late add: into its place (its declared column's tail, the middle's when it declares none, or after its `mobileAfter` anchor), its tab built, shown,
 *   the late-panel replay delivered once.
 * - × then Quick Launch: keep and hide — one instance, no second subscription, the module stays enabled.
 * - Modules off → the panel is DESTROYED (its container's 'destroy' runs its teardown), the tab goes; on → a new
 *   instance, set up once by the replay, and one subscription.
 *
 * Node environment: a small DOM stand-in (below) carries what the mobile layout touches.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import mobileLayoutManager, { MOBILE_TAB_CLOSE_CLASS, mobileTabCloseTitle } from './mobileLayoutManager.js';
import panelManager, { PANEL_MANUALLY_CLOSED_EVENT, PANEL_OPEN_REFUSALS, panelOpenRefusalFor } from './panelManager.js';
import eventBus, { subscribeWithReplay } from './eventBus.js';
import { centralRegistry } from './centralRegistry.js';
import { resolveLayoutPresetId } from '../layout/layoutPresetChoice.js';
import {
    ARRANGEMENT_STORAGE_KEY, effectiveGroups, getLiveMobileLayout, presetGroups, saveArrangement, serializeArrangement, setLiveMobileLayout,
} from '../layout/mobileArrangement.js';

const presets = JSON.parse(readFileSync(new URL('../../layout-configs/layout_presets.json', import.meta.url), 'utf8'));

// ---- a DOM stand-in: what mobileLayoutManager touches ------------------------------------------------------------
class FakeElement extends EventTarget {
    constructor(tag) {
        super();
        this.tagName = tag.toUpperCase();
        this.children = [];
        this.parentNode = null;
        this.style = { setProperty() {}, getPropertyValue: () => '' };
        this.dataset = {};
        this.className = '';
        this.textContent = '';
        this.attrs = {};
        const classes = new Set();
        this.classList = {
            add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c),
        };
        this.clientWidth = 360;
        this.clientHeight = 640;
        this.offsetLeft = 0;
    }
    appendChild(child) {
        child.remove();
        child.parentNode = this;
        this.children.push(child);
        return child;
    }
    remove() {
        if (!this.parentNode) return;
        const siblings = this.parentNode.children;
        siblings.splice(siblings.indexOf(this), 1);
        this.parentNode = null;
    }
    set innerHTML(html) {
        if (html === '') {
            for (const c of this.children) c.parentNode = null;
            this.children = [];
        }
        this.html = html;
    }
    get innerHTML() { return this.html ?? ''; }
    get isConnected() {
        let node = this;
        while (node.parentNode) node = node.parentNode;
        return node === ROOT;
    }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    getBoundingClientRect() { return { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }; }
    scrollTo() {}
    click() { this.dispatchEvent(new Event('click')); }
    find(pred) {
        for (const c of this.children) {
            if (pred(c)) return c;
            const deeper = c.find(pred);
            if (deeper) return deeper;
        }
        return null;
    }
}
const ROOT = new FakeElement('html');

const GLOBALS = ['document', 'window', 'HTMLElement', 'localStorage'];
let savedGlobals;
let savedBus;
let savedPm;
let savedRegistry;

// ---- fixtures ---------------------------------------------------------------------------------------------------
/** The bus subscriptions a fake panel of `type` holds (its module bus is named after it). */
const moduleOf = (type) => `mod_${type}`;
const subscriptions = (type) => (eventBus.events['app:readyForUiDataLoad'] ?? []).filter((s) => s.moduleName === moduleOf(type)).length;

/** A panel that sets up on the boot event through the late-panel replay and tears down on 'destroy', as the real ones do. */
function panelClass(type, created) {
    return class FakePanel {
        constructor(container) {
            created.push(this);
            this.type = type;
            this.setups = 0;
            this.destroyed = false;
            this.root = new FakeElement('div');
            const moduleBus = { subscribe: (event, handler) => eventBus.subscribe(event, handler, moduleOf(type)) };
            this.unsubscribe = subscribeWithReplay(moduleBus, 'app:readyForUiDataLoad', () => { this.setups += 1; });
            container.on('destroy', () => {
                this.unsubscribe();
                this.destroyed = true;
            });
        }
        getRootElement() { return this.root; }
    };
}

/** Every componentType a preset lists. */
function listed(id) {
    const out = [];
    for (const column of presets[id].root.content) for (const p of column.content ?? []) if (p.componentType) out.push(p.componentType);
    return out;
}

/**
 * A fresh mobile layout (the singleton's class, so its methods are the real ones), every type of `full` plus some
 * unlisted ones registered (in centralRegistry and the layout), booted on `presetId`. The module manager stand-in
 * mirrors app/initialization/index.js enableModule / disableModule (enable: import → register with the mobile layout
 * → createPanelForComponent; disable: destroyPanelByComponentType).
 */
function boot(presetId, { unlisted = ['eventsPanel', 'regionMapPanel'], extraInfo = {}, notImported = [] } = {}) {
    const created = [];
    // `full` and every small preset (Mobile Layout is in the small ones only, frontend-mobile-layout-panel).
    const types = [...new Set([...listed('full'), ...listed('default'), ...listed('default+loops'), ...listed('default+flash'), ...unlisted])];
    const definitions = {};
    const states = new Map();
    const info = (t) => ({ ...(extraInfo[t] ?? {}) });
    for (const t of types) {
        const moduleId = `m_${t}`;
        definitions[moduleId] = { enabled: true };
        if (notImported.includes(t)) continue;
        states.set(moduleId, { enabled: true });
        centralRegistry.registerPanelComponent(moduleId, t, panelClass(t, created), info(t));
    }
    const m = new mobileLayoutManager.constructor();
    for (const [t, entry] of centralRegistry.panelComponents) {
        if (types.includes(t)) m.registerPanel(t, entry.componentClass, t, entry.moduleInfo ?? {});
    }
    const manager = {
        states,
        calls: [],
        getModuleState: (id) => states.get(id) ?? { initialized: false, enabled: false },
        panelOpenRefusal: (id) => panelOpenRefusalFor(definitions[id], states.get(id)),
        async enableModule(id) {
            manager.calls.push(['enable', id]);
            const t = id.replace(/^m_/, '');
            if (!centralRegistry.panelComponents.has(t)) {
                centralRegistry.registerPanelComponent(id, t, panelClass(t, created), info(t));
                m.registerPanel(t, centralRegistry.panelComponents.get(t).componentClass, t, info(t));
            }
            if (states.get(id)?.enabled) {
                m.addPanel(t, { focus: true });
                return;
            }
            states.set(id, { enabled: true });
            await panelManager.createPanelForComponent(t, t, null);
        },
        async disableModule(id) {
            manager.calls.push(['disable', id]);
            states.set(id, { enabled: false });
            await panelManager.destroyPanelByComponentType(id.replace(/^m_/, ''));
        },
    };
    panelManager.moduleManager = manager;
    const container = new FakeElement('div');
    ROOT.appendChild(container);
    m.initialize(container, presets, presetId);
    return { m, created, manager, container };
}

const openTypes = (m) => [...m.panels.entries()].filter(([, p]) => p.open).map(([t]) => t).sort();
const tabTypes = (m) => m.tabBar.children.map((t) => t.dataset.componentType);
const instancesOf = (created, type) => created.filter((p) => p.type === type);

beforeEach(() => {
    savedGlobals = Object.fromEntries(GLOBALS.map((k) => [k, globalThis[k]]));
    globalThis.document = { createElement: (tag) => new FakeElement(tag), querySelector: () => null };
    globalThis.window = { addEventListener() {}, location: { search: '' } };
    globalThis.HTMLElement = FakeElement;
    const stored = new Map();
    globalThis.localStorage = {
        getItem: (k) => (stored.has(k) ? stored.get(k) : null), setItem: (k, v) => { stored.set(k, String(v)); },
        removeItem: (k) => { stored.delete(k); },
    };
    savedBus = {
        events: eventBus.events, publishers: eventBus.publishers, sticky: eventBus.stickyRecords, replays: eventBus.stickyReplays,
    };
    eventBus.events = {};
    eventBus.publishers = {};
    eventBus.stickyRecords = new Map();
    eventBus.stickyReplays = [];
    eventBus.registerPublisher('app:readyForUiDataLoad', 'boot');
    eventBus.registerPublisher(PANEL_MANUALLY_CLOSED_EVENT, 'panelManager');
    eventBus.registerPublisher('panelManager:initialized', 'mobileLayoutManager');
    eventBus.registerPublisher('ui:panelActivated', 'mobileLayoutManager');
    eventBus.registerPublisher('ui:panelReady', 'panelManager');
    savedPm = { mobileLayout: panelManager.mobileLayout, moduleManager: panelManager.moduleManager, goldenLayout: panelManager.goldenLayout };
    panelManager.goldenLayout = null;
    savedRegistry = { components: centralRegistry.panelComponents, byModule: centralRegistry.moduleIdToComponentType };
    centralRegistry.panelComponents = new Map();
    centralRegistry.moduleIdToComponentType = new Map();
    ROOT.children = [];
});

afterEach(() => {
    for (const k of GLOBALS) globalThis[k] = savedGlobals[k];
    eventBus.events = savedBus.events;
    eventBus.publishers = savedBus.publishers;
    eventBus.stickyRecords = savedBus.sticky;
    eventBus.stickyReplays = savedBus.replays;
    Object.assign(panelManager, savedPm);
    centralRegistry.panelComponents = savedRegistry.components;
    centralRegistry.moduleIdToComponentType = savedRegistry.byModule;
    setLiveMobileLayout(null);
});

/** Put an arrangement in the (fake) storage, as the Mobile Layout panel saves it, before a boot reads it. */
const store = (arrangement) => globalThis.localStorage.setItem(ARRANGEMENT_STORAGE_KEY, serializeArrangement(arrangement));
const closeOf = (tab) => tab.find((c) => c.className === MOBILE_TAB_CLOSE_CLASS);

// ---- rows -------------------------------------------------------------------------------------------------------
describe('the mobile start set, per mode (the preset resolves as on the desktop)', () => {
    const cases = [
        { label: 'the plain address', input: { activeMode: 'default' }, preset: 'default', small: true },
        { label: '?mode=loops', input: { activeMode: 'loops' }, preset: 'default+loops', small: true },
        { label: '?mode=flash', input: { activeMode: 'flash' }, preset: 'default+flash', small: true },
        { label: 'a test mode', input: { activeMode: 'test-substrates' }, preset: 'full', small: false },
        { label: 'automation (navigator.webdriver)', input: { activeMode: 'default', webdriver: true }, preset: 'full', small: false },
    ];
    it.each(cases)('$label → $preset', ({ input, preset, small }) => {
        const { id } = resolveLayoutPresetId({ settingId: 'default', mobile: true, presets, ...input });
        expect(id).toBe(preset);
        const { m, created } = boot(id);
        const registered = [...m.panels.keys()];
        const expected = small ? listed(preset).filter((t) => registered.includes(t)) : registered;
        expect(openTypes(m)).toEqual([...expected].sort());
        // Created = open: nothing else was built.
        expect([...new Set(created.map((p) => p.type))].sort()).toEqual([...expected].sort());
        // Every column's tabs are its open panels, in the preset's order.
        for (let i = 0; i < m.columnCount; i++) {
            m.currentColumn = i;
            m.createAllTabs();
            expect(tabTypes(m)).toEqual(m.columnPanels[i].filter((t) => expected.includes(t)));
        }
    });

    it('the mode extras are open on their preset, not on the plain one', () => {
        const loops = boot('default+loops').m;
        const plain = boot('default').m;
        const extras = listed('default+loops').filter((t) => !listed('default').includes(t));
        expect(extras.length).toBeGreaterThan(0);
        for (const t of extras) {
            expect(loops.isPanelOpen(t)).toBe(true);
            expect(plain.isPanelOpen(t)).toBe(false);
        }
    });

    it('the first panel shown is the ACTIVE preset\'s first middle-column panel', () => {
        for (const id of ['default', 'default+loops', 'full']) {
            const { m } = boot(id);
            const columns = presets[id].root.content;
            const first = columns[Math.floor(columns.length / 2)].content[0].componentType;
            expect(m.activePanel).toBe(first);
        }
    });

    it('?layoutPreset= still forces (mobile, test mode)', () => {
        expect(resolveLayoutPresetId({ settingId: 'default', activeMode: 'test', mobile: true, search: '?layoutPreset=default', presets }).id)
            .toBe('default');
    });
});

describe('a late add (ensurePanel on a panel outside the start set)', () => {
    it('(no declared column) goes to the end of the middle group, gets its tab, is shown at once, and gets the replay ONCE', async () => {
        const { m, created } = boot('default');
        eventBus.publish('app:readyForUiDataLoad', {}, 'boot');
        const middle = Math.floor(m.columnCount / 2);
        expect(m.isPanelOpen('eventsPanel')).toBe(false);
        expect(m.columnPanels[middle].at(-1) === 'eventsPanel' || m.columnPanels[middle].includes('eventsPanel')).toBe(true);
        expect(panelManager.hasPanel('eventsPanel')).toBe(false);

        await panelManager.ensurePanel('eventsPanel');

        expect(m.isPanelOpen('eventsPanel')).toBe(true);
        expect(panelManager.hasPanel('eventsPanel')).toBe(true);
        expect(m.activePanel).toBe('eventsPanel');
        expect(m.currentColumn).toBe(middle);
        const tabs = tabTypes(m);
        expect(tabs.at(-1)).toBe('eventsPanel');
        expect(tabs).toEqual(m.openPanelsOf(middle));
        const [panel] = instancesOf(created, 'eventsPanel');
        expect(instancesOf(created, 'eventsPanel')).toHaveLength(1);
        expect(panel.setups).toBe(1);
        expect(subscriptions('eventsPanel')).toBe(1);
        expect(m.panels.get('eventsPanel').element.style.display).toBe('block');
        // A second ensure is a show, not a second instance.
        await panelManager.ensurePanel('eventsPanel');
        expect(instancesOf(created, 'eventsPanel')).toHaveLength(1);
        expect(panel.setups).toBe(1);
    });

    it('mobileAfter is kept: the Region Map lands right after the Region Graph, in its column', async () => {
        const { m } = boot('default', { extraInfo: { regionMapPanel: { mobileAfter: 'regionGraphPanel' } } });
        const column = m.columnOf('regionGraphPanel');
        await panelManager.ensurePanel('regionMapPanel');
        m.currentColumn = column;
        m.createAllTabs();
        const tabs = tabTypes(m);
        expect(tabs[tabs.indexOf('regionGraphPanel') + 1]).toBe('regionMapPanel');
        expect(m.columnOf('regionMapPanel')).toBe(column);
    });

    it('focus: false adds the tab without bringing it forward', async () => {
        const { m } = boot('default');
        const before = m.activePanel;
        await panelManager.ensurePanel('eventsPanel', { focus: false });
        expect(m.isPanelOpen('eventsPanel')).toBe(true);
        expect(m.activePanel).toBe(before);
        expect([panelManager.isPanelBehind('eventsPanel'), panelManager.isPanelBehind(before)]).toEqual([true, false]);
    });

    it('ui:activatePanel with ensure: false (focus only) never opens a panel that has no tab', () => {
        const { m } = boot('default');
        eventBus.registerPublisher('ui:activatePanel', 'someone');
        eventBus.publish('ui:activatePanel', { panelId: 'eventsPanel', ensure: false }, 'someone');
        expect(m.isPanelOpen('eventsPanel')).toBe(false);
    });

    it('a module never imported: Quick Launch imports it through enableModule, then adds its panel', async () => {
        const { m, manager, created } = boot('default', { notImported: ['eventsPanel'] });
        expect(m.panels.has('eventsPanel')).toBe(false);
        await panelManager.ensurePanel('eventsPanel', { moduleId: 'm_eventsPanel', allowDisabled: true });
        expect(manager.calls).toEqual([['enable', 'm_eventsPanel']]);
        expect(m.isPanelOpen('eventsPanel')).toBe(true);
        expect(m.activePanel).toBe('eventsPanel');
        expect(instancesOf(created, 'eventsPanel')).toHaveLength(1);
    });
});

/** The `column` a module's `export const moduleInfo` declares, read as text (importing the module needs a browser). */
function declaredColumn(dir) {
    const text = readFileSync(new URL(`../../modules/${dir}/index.js`, import.meta.url), 'utf8');
    const start = text.indexOf('export const moduleInfo');
    const column = text.slice(start, text.indexOf('\n};', start)).match(/^\s*column\s*:\s*(\d+)/m);
    if (start === -1 || !column) throw new Error(`${dir}: no declared column`);
    return Number(column[1]);
}

describe('an unlisted panel goes to its declared column\'s group (⚖ the maintainer 2026-12-15, "Mobile uses declared column")', () => {
    const SIX = {
        flashPanel: 'flashPanel', tileMapAnalyzer: 'tileMapAnalyzer', regionMarkingTool: 'regionMarkingTool',
        loopsCostDebuggerPanel: 'loopsCostDebugger', spoilerChecklistPanel: 'spoilerChecklist', vibeCodingSimPanel: 'vibeCodingSim',
    };
    const types = Object.keys(SIX);
    const extraInfo = Object.fromEntries(types.map((t) => [t, { column: declaredColumn(SIX[t]) }]));
    const options = { unlisted: ['eventsPanel', 'regionMapPanel', 'vibeCodingSimPanel'], extraInfo };
    /** Five saved groups: the small default's three, then two more. */
    const FIVE = [...presetGroups(presets.default), ['storagePanel'], ['jsonPanel']];
    const sideOf = (m, t) => (extraInfo[t].column === 1 ? 0 : m.columnCount - 1);

    it('premise: the six declare the left or the right column', () => {
        for (const t of types) expect([1, 3]).toContain(extraInfo[t].column);
        expect(extraInfo.flashPanel.column).toBe(3);
    });

    it.each([[3, null], [5, FIVE]])('%i groups: the Flash Panel opens at the end of the last group; the other five on their side', async (n, groups) => {
        store({ groups, showClose: false });
        const { m } = boot('default', options);
        expect(m.columnCount).toBe(n);
        await panelManager.ensurePanel('flashPanel');
        expect(m.columnOf('flashPanel')).toBe(n - 1);
        expect(m.currentColumn).toBe(n - 1);
        expect(tabTypes(m).at(-1)).toBe('flashPanel');
        for (const t of types) expect([t, m.columnOf(t)]).toEqual([t, sideOf(m, t)]);
    });

    it('a saved place wins over the declared column', async () => {
        const groups = presetGroups(presets.default);
        groups[0].splice(1, 0, 'flashPanel');
        store({ groups, showClose: false });
        const { m } = boot('default', options);
        await panelManager.ensurePanel('flashPanel');
        expect(m.columnOf('flashPanel')).toBe(0);
        expect(m.openPanelsOf(0).indexOf('flashPanel')).toBe(1);
    });

    it('a mode\'s own panels a save from another mode does not list go to the groups the mode\'s preset gives them', () => {
        const modes = { 'default+loops': [['loopStats', 'loopStatsPanel'], ['loops', 'loopsPanel'], ['menuPanel', 'menuPanel']],
            'default+flash': ['flashPanel', 'tileMapAnalyzer', 'regionMarkingTool'].map((t) => [t, t]) };
        for (const [id, extras] of Object.entries(modes)) {
            store({ groups: presetGroups(presets.default), showClose: false });
            const { m } = boot(id, { extraInfo: Object.fromEntries(extras.map(([dir, t]) => [t, { column: declaredColumn(dir) }])) });
            for (const [, t] of extras) {
                expect(presetGroups(presets.default).flat()).not.toContain(t);
                expect(m.isPanelOpen(t)).toBe(true);
                expect([t, m.columnOf(t)]).toEqual([t, presetGroups(presets[id]).findIndex((g) => g.includes(t))]);
            }
        }
    });

    it('a placed mobileAfter anchor wins over the declared column; without the anchor the column decides', () => {
        const after = (anchor) => boot('default', { ...options, extraInfo: { ...extraInfo, flashPanel: { column: 3, mobileAfter: anchor } } }).m;
        const anchored = after('regionGraphPanel');
        const column = anchored.columnPanels[anchored.columnOf('regionGraphPanel')];
        expect(column[column.indexOf('regionGraphPanel') + 1]).toBe('flashPanel');
        const loose = after('notRegisteredPanel');
        expect(loose.columnOf('flashPanel')).toBe(loose.columnCount - 1);
    });

    it('a panel registered after boot goes to the same group', async () => {
        const { m } = boot('default', { ...options, notImported: types });
        for (const t of types) expect(m.panels.has(t)).toBe(false);
        for (const t of types) {
            await panelManager.ensurePanel(t, { moduleId: `m_${t}`, allowDisabled: true });
            expect([t, m.columnOf(t)]).toEqual([t, sideOf(m, t)]);
            expect(m.columnPanels[m.columnOf(t)].at(-1)).toBe(t);
        }
    });

    it.each([['no saved groups', null], ['five saved groups', FIVE]])('%s: the Mobile Layout panel\'s groups are the live tabs\' groups', async (_, groups) => {
        store({ groups, showClose: false });
        const { m } = boot('default', options);
        for (const t of [...types, 'eventsPanel']) await panelManager.ensurePanel(t);
        const live = [...Array(m.columnCount).keys()].map((i) => m.openPanelsOf(i));
        const shown = effectiveGroups(groups, presetGroups(presets.default), live.flat(), (t) => m.panels.get(t)?.column);
        expect(shown.map((g) => g.filter((t) => m.isPanelOpen(t)))).toEqual(live);
    });
});

describe('× closes a tab: keep and hide (⚖ S2, js-39 item 3a)', () => {
    it('the × is HIDDEN by default (⚖ the maintainer ebb14898 + 5c0d5f63): no tab renders one', () => {
        const { m } = boot('default');
        expect(m.tabBar.children.length).toBeGreaterThan(0);
        for (const tab of m.tabBar.children) expect(closeOf(tab)).toBeNull();
    });

    it('with "Show close (×) on tabs" on, every tab has a ×, titled "Close <title>", and it does not select the tab', () => {
        store({ groups: null, showClose: true });
        const { m } = boot('default');
        for (const tab of m.tabBar.children) {
            const close = tab.find((c) => c.className === MOBILE_TAB_CLOSE_CLASS);
            expect(close?.textContent).toBe('×');
            expect(close.title).toBe(mobileTabCloseTitle(m.panels.get(tab.dataset.componentType).title));
            expect(close.getAttribute('aria-label')).toBe(close.title);
        }
        expect(mobileTabCloseTitle('Regions')).toBe('Close Regions');
    });

    it('× then Quick Launch: one instance, no second subscription, the module stays ENABLED, ui:panelManuallyClosed once', async () => {
        store({ groups: null, showClose: true });
        const { m, created, manager } = boot('default');
        eventBus.publish('app:readyForUiDataLoad', {}, 'boot');
        const type = m.activePanel;
        const closed = [];
        eventBus.subscribe(PANEL_MANUALLY_CLOSED_EVENT, (p) => closed.push(p.moduleId), 'probe');
        const [panel] = instancesOf(created, type);
        const subsBefore = subscriptions(type);

        const tab = m.panels.get(type).tabElement;
        tab.find((c) => c.className === MOBILE_TAB_CLOSE_CLASS).click();

        expect(m.isPanelOpen(type)).toBe(false);
        expect(tabTypes(m)).not.toContain(type);
        expect(m.activePanel).not.toBe(type);
        expect(m.activePanel).toBeTruthy();
        expect(m.panels.get(type).element.style.display).toBe('none');
        expect(m.panels.get(type).instance).toBe(panel);
        expect(manager.states.get(`m_${type}`).enabled).toBe(true);
        expect(manager.calls).toEqual([]);
        expect(closed).toEqual([`m_${type}`]);
        expect(panelManager.hasPanel(type)).toBe(false);
        expect(panelManager.hasPanelInstance(type)).toBe(true); // its game plays on: Loops does not say it waits for it

        // Quick Launch's opener.
        await panelManager.ensurePanel(type, { moduleId: `m_${type}`, allowDisabled: true });
        expect(m.isPanelOpen(type)).toBe(true);
        expect(m.activePanel).toBe(type);
        expect(tabTypes(m)).toContain(type);
        expect(instancesOf(created, type)).toHaveLength(1);
        expect(m.panels.get(type).instance).toBe(panel);
        expect(subscriptions(type)).toBe(subsBefore);
        expect(panel.setups).toBe(1);
        expect(manager.calls).toEqual([]);
    });

    it('closing the last tab of a column shows another column\'s panel', () => {
        const { m } = boot('default');
        const column = m.columnOf(m.activePanel);
        for (const t of m.openPanelsOf(column)) m.closePanel(t);
        expect(m.openPanelsOf(column)).toEqual([]);
        expect(m.activePanel).toBeTruthy();
        expect(m.columnOf(m.activePanel)).not.toBe(column);
    });
});

describe('the Modules checkbox on mobile (js-39 item 3b: off DESTROYS, as on the desktop)', () => {
    it('off removes the tab and destroys the instance (its teardown runs); on re-adds ONE new instance, set up once', async () => {
        const { m, created, manager } = boot('default');
        eventBus.publish('app:readyForUiDataLoad', {}, 'boot');
        const type = m.activePanel;
        const moduleId = `m_${type}`;
        const [first] = instancesOf(created, type);
        const before = subscriptions(type);
        expect(before).toBe(1);

        await manager.disableModule(moduleId);
        expect(m.isPanelOpen(type)).toBe(false);
        expect(tabTypes(m)).not.toContain(type);
        expect(m.panels.get(type).instance).toBeNull();
        expect(m.panels.get(type).element).toBeNull();
        expect(first.destroyed).toBe(true);
        expect(first.root.isConnected).toBe(false);
        expect(subscriptions(type)).toBe(0);

        // A panel request that may not switch modules on is refused, as on the desktop.
        await expect(panelManager.ensurePanel(type)).rejects.toMatchObject({ code: PANEL_OPEN_REFUSALS.MODULE_DISABLED });
        expect(m.isPanelOpen(type)).toBe(false);

        await manager.enableModule(moduleId);
        expect(m.isPanelOpen(type)).toBe(true);
        expect(tabTypes(m)).toContain(type);
        const instances = instancesOf(created, type);
        expect(instances).toHaveLength(2);
        expect(m.panels.get(type).instance).toBe(instances[1]);
        expect(instances[1].setups).toBe(1);
        expect(subscriptions(type)).toBe(1);
    });

    it('Quick Launch on a module switched off switches it back on (allowDisabled), as on the desktop', async () => {
        const { m, manager } = boot('default');
        const type = m.activePanel;
        await manager.disableModule(`m_${type}`);
        await panelManager.ensurePanel(type, { moduleId: `m_${type}`, allowDisabled: true });
        expect(manager.states.get(`m_${type}`).enabled).toBe(true);
        expect(m.isPanelOpen(type)).toBe(true);
        expect(m.activePanel).toBe(type);
    });
});

describe('wiring in the source', () => {
    const source = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');
    it('enableModule registers a late module\'s panels with the mobile layout, and adds an enabled one\'s tab', () => {
        const text = source('app/initialization/index.js');
        expect(text).toContain('panelManagerInstance.mobileLayout.registerPanel(');
        expect(text).toContain('panelManagerInstance.mobileLayout.addPanel(componentType, { focus: true });');
    });
    it('the tutorial executor does not find a panel that has no tab', () => {
        expect(source('modules/tutorials/tutorialLayout.js')).toContain("if (!panel?.element || panel.open === false) return [];");
    });
});

// ---- frontend-mobile-layout-panel: the saved arrangement on the live layout ------------------------------------
// ⚖ the maintainer 3822ab60, cbab8746, a6381ff3 (js-39 design OK): one arrangement for every mode; a small preset only (tests
// and automation boot `full` and ignore it); a new panel → after its mobileAfter anchor, else the middle group's end;
// a missing panel keeps its place; on a phone a change applies at once (no instance made or destroyed).
const SAVED = [
    ['clientPanel', 'quickLaunchPanel'],
    ['regionsPanel', 'tutorialPanel', 'inventoryPanel', 'eventsPanel'],
    ['exitsPanel', 'locationsPanel'],
    ['presetsPanel', 'regionGraphPanel', 'optionsPanel'],
];

describe('the saved arrangement (frontend-mobile-layout-panel)', () => {
    it('a small boot takes its groups and order; the preset still decides what opens', () => {
        store({ groups: SAVED, showClose: false });
        const { m, created } = boot('default');
        expect(m.columnCount).toBe(4);
        expect(m.openPanelsOf(0)).toEqual(['clientPanel', 'quickLaunchPanel']);
        // eventsPanel is in the arrangement but not in the small preset: placed, not opened.
        expect(m.columnPanels[1].slice(0, 4)).toEqual(['regionsPanel', 'tutorialPanel', 'inventoryPanel', 'eventsPanel']);
        expect(m.isPanelOpen('eventsPanel')).toBe(false);
        expect(m.openPanelsOf(3)).toEqual(['presetsPanel', 'regionGraphPanel', 'optionsPanel']);
        expect(openTypes(m)).toEqual(listed('default').filter((t) => m.panels.has(t)).sort());
        expect(instancesOf(created, 'eventsPanel')).toHaveLength(0);
        // The first panel shown: the middle group's (index floor(4/2) = 2) first open one.
        expect(m.activePanel).toBe('exitsPanel');
    });

    it('a panel not in the arrangement → the middle group\'s end (4 groups: index 2), or after its mobileAfter anchor', () => {
        store({ groups: SAVED, showClose: false });
        const { m } = boot('default', { extraInfo: { regionMapPanel: { mobileAfter: 'regionGraphPanel' } } });
        // mobileLayoutPanel is in the default preset but not in SAVED: the middle group's end.
        expect(m.columnPanels[2].slice(0, 2)).toEqual(['exitsPanel', 'locationsPanel']);
        expect(m.columnPanels[2]).toContain('mobileLayoutPanel');
        expect(m.isPanelOpen('mobileLayoutPanel')).toBe(true);
        expect(m.columnPanels[3]).toEqual(['presetsPanel', 'regionGraphPanel', 'regionMapPanel', 'optionsPanel']);
    });

    it('3 groups: a new panel goes to group index 1 (odd count)', () => {
        store({ groups: [['clientPanel'], ['regionsPanel'], ['exitsPanel']], showClose: false });
        const { m } = boot('default');
        expect(m.columnPanels[1][0]).toBe('regionsPanel');
        expect(m.columnPanels[1]).toContain('quickLaunchPanel');
        expect(m.columnPanels[0]).toEqual(['clientPanel']);
        expect(m.columnPanels[2]).toEqual(['exitsPanel']);
    });

    it('`full` (tests, automation) ignores the saved groups; the × option still holds', () => {
        store({ groups: SAVED, showClose: true });
        const { m } = boot('full');
        expect(m.columnCount).toBe(presets.full.root.content.length);
        expect(m.columnPanels[0].slice(0, 3)).toEqual(['quickLaunchPanel', 'tutorialPanel', 'inventoryPanel']);
        expect(closeOf(m.tabBar.children[0])).not.toBeNull();
    });

    it('one arrangement for every mode: default+loops keeps the saved groups, its extras at the middle group\'s end', () => {
        store({ groups: SAVED, showClose: false });
        const { m } = boot('default+loops');
        expect(m.columnCount).toBe(4);
        expect(m.columnPanels[0]).toEqual(['clientPanel', 'quickLaunchPanel']);
        for (const t of ['loopStatsPanel', 'loopsPanel', 'menuPanel']) {
            expect(m.columnOf(t)).toBe(2);
            expect(m.isPanelOpen(t)).toBe(true);
        }
    });

    it('a missing panel keeps its place: registered late, it goes back between its saved neighbours', () => {
        store({ groups: [['quickLaunchPanel', 'eventsPanel', 'inventoryPanel'], ['clientPanel'], ['regionsPanel']], showClose: false });
        const { m } = boot('default', { notImported: ['eventsPanel'] });
        expect(m.columnPanels[0].slice(0, 2)).toEqual(['quickLaunchPanel', 'inventoryPanel']);
        m.registerPanel('eventsPanel', class {}, 'Events', {});
        expect(m.columnPanels[0].slice(0, 3)).toEqual(['quickLaunchPanel', 'eventsPanel', 'inventoryPanel']);
        // The saved value is untouched by the boot.
        expect(JSON.parse(globalThis.localStorage.getItem(ARRANGEMENT_STORAGE_KEY)).groups[0][1]).toBe('eventsPanel');
    });

    it('a corrupt saved value → the preset\'s groups, no throw, and the value is not overwritten at boot', () => {
        globalThis.localStorage.setItem(ARRANGEMENT_STORAGE_KEY, '{not json');
        const { m } = boot('default');
        expect(m.columnPanels[0].slice(0, 4)).toEqual(['quickLaunchPanel', 'inventoryPanel', 'tutorialPanel', 'mobileLayoutPanel']);
        expect(globalThis.localStorage.getItem(ARRANGEMENT_STORAGE_KEY)).toBe('{not json');
        for (const tab of m.tabBar.children) expect(closeOf(tab)).toBeNull();
    });

    it('the live layout registers itself with the store\'s seam at initialise', () => {
        const { m } = boot('default');
        expect(getLiveMobileLayout()).toBe(m);
    });

    it('a save re-groups the live tabs at once: no instance made or destroyed, the shown panel stays shown', () => {
        const { m, created } = boot('default');
        const shown = m.activePanel;
        const before = created.length;
        const instances = new Map([...m.panels].map(([t, p]) => [t, p.instance]));
        saveArrangement({ groups: [['regionsPanel'], [shown, 'quickLaunchPanel'], ['exitsPanel'], []], showClose: false });
        expect(m.columnCount).toBe(4);
        expect(m.activePanel).toBe(shown);
        expect(m.currentColumn).toBe(1);
        expect(tabTypes(m)).toEqual([shown, 'quickLaunchPanel', ...m.openPanelsOf(1).slice(2)]);
        expect(created.length).toBe(before);
        for (const [t, p] of m.panels) expect(p.instance).toBe(instances.get(t));
        expect(openTypes(m)).toEqual(listed('default').filter((t) => m.panels.has(t)).sort());
    });

    it('toggling the × option applies live; Reset (no groups) puts the preset\'s grouping back', () => {
        const { m } = boot('default');
        saveArrangement({ groups: [['clientPanel'], ['regionsPanel']], showClose: true });
        expect(m.columnCount).toBe(2);
        for (const tab of m.tabBar.children) expect(closeOf(tab)).not.toBeNull();
        saveArrangement({ groups: null, showClose: true });
        expect(m.columnCount).toBe(3);
        expect(m.columnPanels[0].slice(0, 4)).toEqual(['quickLaunchPanel', 'inventoryPanel', 'tutorialPanel', 'mobileLayoutPanel']);
        saveArrangement({ groups: null, showClose: false });
        for (const tab of m.tabBar.children) expect(closeOf(tab)).toBeNull();
    });

    it('◀ / ▶ skip an empty group', () => {
        store({ groups: [['quickLaunchPanel'], [], ['clientPanel'], [], ['regionsPanel']], showClose: false });
        const { m } = boot('default');
        m.showPanel('quickLaunchPanel');
        expect(m.navigationButtons.left.disabled).toBe(true);
        expect(m.navigationButtons.right.disabled).toBe(false);
        m.navigateColumn(1);
        expect(m.currentColumn).toBe(2);
        m.navigateColumn(1);
        expect(m.currentColumn).toBe(4);
        expect(m.navigationButtons.right.disabled).toBe(true);
        m.navigateColumn(-1);
        expect(m.currentColumn).toBe(2);
    });
});
