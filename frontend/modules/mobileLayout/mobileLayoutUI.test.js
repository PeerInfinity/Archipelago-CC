/**
 * frontend-mobile-layout-panel: the Mobile Layout panel (⚖ the maintainer 2026-12-10/11, liaison uuids 3822ab60, cbab8746,
 * a6381ff3, fb863981 Q2, ebb14898 + 5c0d5f63, 5ec189a4, 79813004; js-39 design OK).
 *
 * Pinned: every user-visible string byte-exact (the maintainer approved them, 79813004); the desktop edits the saved
 * arrangement only and links to the mobile view in a new tab (other parameters kept); a phone's change reaches the
 * live layout through the store's seam; the arrows' edges; the group count; the × option (groups untouched); Reset
 * asks first (Cancel changes nothing; Reset → the default groups, the × kept); an unreadable value shows its notice
 * and is not overwritten by showing it; "(no tab)" on a phone; no import of panelManager.js / mobileLayoutManager.js.
 *
 * Node environment: a small DOM stand-in (below) carries what the panel touches.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import {
    ARRANGEMENT_STORAGE_KEY, onArrangementSaved, serializeArrangement, setLiveMobileLayout,
} from '../../app/layout/mobileArrangement.js';
import {
    ARROWS, COMPONENT_TYPE, DESKTOP_EDITING, MobileLayoutUI, TEXT, mobileViewHref, smallPresetIdFor,
} from './mobileLayoutUI.js';
import { moduleInfo } from './index.js';

const presets = JSON.parse(readFileSync(new URL('../../layout-configs/layout_presets.json', import.meta.url), 'utf8'));

// ---- a DOM stand-in ---------------------------------------------------------------------------------------------
class Node0 extends EventTarget {
    constructor(tag) {
        super();
        this.tagName = tag.toUpperCase();
        this.children = [];
        this.parentNode = null;
        this.dataset = {};
        this.className = '';
        this._text = '';
        this.attrs = {};
        this.hidden = false;
        this.disabled = false;
        const node = this;
        this.classList = {
            add: (c) => { const s = new Set(node.className.split(' ').filter(Boolean)); s.add(c); node.className = [...s].join(' '); },
            contains: (c) => node.className.split(' ').includes(c),
        };
    }
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
    set textContent(t) { this._text = String(t); this.children = []; }
    appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
    append(...kids) { for (const k of kids) this.appendChild(k); }
    replaceChildren(...kids) { this.children = []; this.append(...kids); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    click() { if (!this.disabled) this.dispatchEvent(new Event('click')); }
    all(pred, out = []) {
        for (const c of this.children) {
            if (pred(c)) out.push(c);
            c.all(pred, out);
        }
        return out;
    }
    byClass(cls) { return this.all((n) => n.classList.contains(cls)); }
    one(cls) { return this.byClass(cls)[0] ?? null; }
}
/** Hidden itself or under a hidden ancestor. */
const isHidden = (node) => { for (let n = node; n; n = n.parentNode) if (n.hidden) return true; return false; };

function memoryStorage() {
    const map = new Map();
    return {
        map,
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => { map.set(k, String(v)); },
        removeItem: (k) => { map.delete(k); },
    };
}

const GLOBALS = ['document', 'window', 'localStorage', 'fetch'];
let saved;
let savedRegistry;
const PAGE = 'http://localhost:8123/index.html?mode=loops&layoutPreset=default';

beforeEach(() => {
    saved = Object.fromEntries(GLOBALS.map((k) => [k, globalThis[k]]));
    globalThis.document = { createElement: (t) => new Node0(t), createTextNode: (t) => { const n = new Node0('#text'); n._text = t; return n; } };
    globalThis.window = { location: { href: PAGE }, G_currentActiveMode: 'default' };
    globalThis.localStorage = memoryStorage();
    globalThis.fetch = async () => ({ ok: true, json: async () => presets });
    savedRegistry = centralRegistry.panelComponents;
    centralRegistry.panelComponents = new Map(
        presetGroups('default').flat().map((t) => [t, { moduleId: `m_${t}`, componentClass: class {}, moduleInfo: { title: `T:${t}` } }]),
    );
    setLiveMobileLayout(null);
});

afterEach(() => {
    for (const k of GLOBALS) globalThis[k] = saved[k];
    centralRegistry.panelComponents = savedRegistry;
    setLiveMobileLayout(null);
});

function presetGroups(id) {
    return presets[id].root.content.map((c) => c.content.map((p) => p.componentType));
}
const stored = () => {
    const raw = globalThis.localStorage.getItem(ARRANGEMENT_STORAGE_KEY);
    return raw == null ? null : JSON.parse(raw);
};
const groupsShown = (ui) => ui.groupsEl.byClass('mlp-group').map((g) => g.byClass('mlp-item').map((i) => i.dataset.componentType));
const item = (ui, type) => ui.groupsEl.byClass('mlp-item').find((i) => i.dataset.componentType === type);
const arrow = (ui, move) => ui.arrowButtons.get(move);

async function desktopPanel() {
    const ui = new MobileLayoutUI({ on() {} }, {});
    await ui.onMount();
    return ui;
}

/** A stand-in for the live mobile layout (the fields the panel reads), on a small preset. */
function fakeLive({ open = presetGroups('default').flat(), preset = 'default' } = {}) {
    const panels = new Map(presetGroups('full').flat().concat(presetGroups(preset).flat())
        .map((t) => [t, { title: `L:${t}`, open: open.includes(t) }]));
    const live = {
        isInitialized: true, startsSmall: true, activeLayoutId: preset, layoutPresets: presets, panels,
        columnCount: 3, columns: presetGroups(preset), applied: [],
        isPanelOpen: (t) => panels.get(t)?.open === true,
        openPanelsOf: (i) => (live.columns[i] ?? []).filter((t) => live.isPanelOpen(t)),
    };
    return live;
}

// ---- rows -------------------------------------------------------------------------------------------------------
describe('the wording (⚖ the maintainer 79813004: approved as written; byte-exact)', () => {
    it('every string of the panel', () => {
        expect({ ...TEXT, groupHeading: [1, 2, 6].map(TEXT.groupHeading) }).toEqual({
            help: 'Select a panel, then move it with the arrows.',
            desktop: 'You are using the desktop layout. Changes are saved in this browser only, and apply when this browser shows the mobile layout (for example through Open mobile view). They do not reach your phone or any other device.',
            openMobile: 'Open mobile view',
            groupsLabel: 'Groups:',
            groupHeading: ['Group 1', 'Group 2', 'Group 6'],
            empty: '(empty)',
            noTab: '(no tab)',
            moveUp: 'Move up',
            moveDown: 'Move down',
            moveLeft: 'Move to the previous group',
            moveRight: 'Move to the next group',
            showClose: 'Show close (×) on tabs',
            reset: 'Reset to default',
            resetConfirm: 'Reset the mobile arrangement to the default groups and order? Your changes will be lost. The close (×) setting is kept.',
            resetConfirmYes: 'Reset',
            resetConfirmNo: 'Cancel',
            unreadable: 'The saved mobile arrangement could not be read; showing the default.',
        });
        expect(ARROWS.map(([, glyph, title]) => [glyph, title])).toEqual([
            ['↑', 'Move up'], ['↓', 'Move down'], ['←', 'Move to the previous group'], ['→', 'Move to the next group'],
        ]);
    });

    it('the module: name, Quick Launch category, description, storage label', () => {
        expect(moduleInfo.title).toBe('Mobile Layout');
        expect(moduleInfo.componentType).toBe(COMPONENT_TYPE);
        expect(moduleInfo.category).toBe('Data and Configuration Panels');
        expect(moduleInfo.description).toBe("Arrange the mobile layout's tabs: how many groups, which group each panel is in, and the order.");
        expect(moduleInfo.storage).toEqual([
            { key: ARRANGEMENT_STORAGE_KEY, kind: 'user', label: 'Mobile Layout: panel groups and order, close (×) on tabs' },
        ]);
    });

    it('the rendered labels', async () => {
        const ui = await desktopPanel();
        expect(ui.helpEl.textContent).toBe(TEXT.help);
        expect(ui.linkEl.textContent).toBe('Open mobile view');
        expect(ui.showCloseEl.parentNode.textContent).toBe(' Show close (×) on tabs');
        expect(ui.resetEl.textContent).toBe('Reset to default');
        expect(ui.countEl.parentNode.children[0].textContent).toBe('Groups: ');
        expect(ui.countEl.children.map((o) => o.textContent)).toEqual(['1', '2', '3', '4', '5', '6']);
        expect(ui.groupsEl.byClass('mlp-group-heading').map((h) => h.textContent)).toEqual(['Group 1', 'Group 2', 'Group 3']);
        expect(ui.confirmEl.one('mlp-reset-confirm-text').textContent).toBe(TEXT.resetConfirm);
        expect([ui.confirmYesEl.textContent, ui.confirmNoEl.textContent]).toEqual(['Reset', 'Cancel']);
    });
});

describe('on the desktop (no live mobile layout)', () => {
    it('the note and the link (a new tab; layout=mobile; every other parameter kept); the editor shown', async () => {
        expect(DESKTOP_EDITING).toBe(true);
        const ui = await desktopPanel();
        expect(isHidden(ui.desktopEl)).toBe(false);
        expect(ui.desktopEl.textContent).toContain(TEXT.desktop);
        expect(ui.linkEl.target).toBe('_blank');
        expect(ui.linkEl.rel).toBe('noopener');
        const url = new URL(ui.linkEl.href);
        expect(url.searchParams.get('layout')).toBe('mobile');
        expect(url.searchParams.get('mode')).toBe('loops');
        expect(url.searchParams.get('layoutPreset')).toBe('default');
        expect(url.pathname).toBe('/index.html');
        expect(isHidden(ui.controlsEl)).toBe(false);
        expect(mobileViewHref('http://x/?layout=desktop&a=1')).toBe('http://x/?layout=mobile&a=1');
    });

    it('it shows this mode\'s small default: default+<mode> when it exists, else default', async () => {
        expect(smallPresetIdFor(presets, 'loops')).toBe('default+loops');
        expect(smallPresetIdFor(presets, 'discovery-fog')).toBe('default');
        const ui = await desktopPanel();
        expect(groupsShown(ui)).toEqual(presetGroups('default'));
        expect(item(ui, 'clientPanel').textContent).toBe('T:clientPanel');
    });

    it('a move edits the saved arrangement only (no live layout is called)', async () => {
        const ui = await desktopPanel();
        const heard = [];
        const off = onArrangementSaved((a) => heard.push(a));
        item(ui, 'inventoryPanel').click();
        arrow(ui, 'right').click();
        off();
        const expected = presetGroups('default');
        expected[0] = expected[0].filter((t) => t !== 'inventoryPanel');
        expected[1].push('inventoryPanel');
        expect(stored()).toEqual({ version: 1, groups: expected, showClose: false });
        expect(groupsShown(ui)).toEqual(expected);
        expect(heard).toHaveLength(1);
    });
});

describe('selecting and moving', () => {
    it('the arrows are disabled with nothing selected, and at each edge (no wrap)', async () => {
        const ui = await desktopPanel();
        for (const [, b] of ui.arrowButtons) expect(b.disabled).toBe(true);
        item(ui, 'quickLaunchPanel').click(); // first of the first group
        expect(['up', 'down', 'left', 'right'].map((m) => arrow(ui, m).disabled)).toEqual([true, false, true, false]);
        item(ui, 'exitsPanel').click(); // last of the last group
        expect(['up', 'down', 'left', 'right'].map((m) => arrow(ui, m).disabled)).toEqual([false, true, false, true]);
        expect(item(ui, 'exitsPanel').getAttribute('aria-selected')).toBe('true');
        item(ui, 'exitsPanel').click(); // a second click deselects
        expect(ui.selected).toBeNull();
    });

    it('↑ re-orders within the group; the selection follows the panel', async () => {
        const ui = await desktopPanel();
        item(ui, 'tutorialPanel').click();
        arrow(ui, 'up').click();
        expect(groupsShown(ui)[0].slice(0, 3)).toEqual(['quickLaunchPanel', 'tutorialPanel', 'inventoryPanel']);
        expect(ui.selected).toBe('tutorialPanel');
    });

    it('the group count: 5 adds empty groups ("(empty)"); 1 gathers them, in order', async () => {
        const ui = await desktopPanel();
        ui.countEl.value = '5';
        ui.countEl.dispatchEvent(new Event('change'));
        expect(stored().groups).toHaveLength(5);
        expect(ui.groupsEl.byClass('mlp-empty').map((e) => e.textContent)).toEqual(['(empty)', '(empty)']);
        ui.countEl.value = '1';
        ui.countEl.dispatchEvent(new Event('change'));
        expect(stored().groups).toEqual([presetGroups('default').flat()]);
    });
});

describe('the × option and Reset', () => {
    it('the × option saves showClose only: no saved groups stays none', async () => {
        const ui = await desktopPanel();
        expect(ui.showCloseEl.checked).toBe(false);
        ui.showCloseEl.checked = true;
        ui.showCloseEl.dispatchEvent(new Event('change'));
        expect(stored()).toEqual({ version: 1, groups: null, showClose: true });
    });

    it('Reset asks first: nothing changes until the confirm\'s Reset; Cancel changes nothing', async () => {
        const ui = await desktopPanel();
        item(ui, 'inventoryPanel').click();
        arrow(ui, 'right').click();
        ui.showCloseEl.checked = true;
        ui.showCloseEl.dispatchEvent(new Event('change'));
        const before = stored();
        expect(isHidden(ui.confirmEl)).toBe(true);

        ui.resetEl.click();
        expect(isHidden(ui.confirmEl)).toBe(false);
        expect(stored()).toEqual(before);
        ui.confirmNoEl.click();
        expect(isHidden(ui.confirmEl)).toBe(true);
        expect(stored()).toEqual(before);

        ui.resetEl.click();
        ui.confirmYesEl.click();
        expect(stored()).toEqual({ version: 1, groups: null, showClose: true });
        expect(groupsShown(ui)).toEqual(presetGroups('default'));
        expect(isHidden(ui.confirmEl)).toBe(true);
        // The confirm's Reset does nothing unless Reset was asked.
        item(ui, 'inventoryPanel').click();
        arrow(ui, 'right').click();
        const moved = stored();
        ui.reset();
        expect(stored()).toEqual(moved);
    });

    it('an unreadable saved value: the notice shows, the default is shown, and showing it writes nothing', async () => {
        globalThis.localStorage.setItem(ARRANGEMENT_STORAGE_KEY, '{oops');
        const ui = await desktopPanel();
        expect(isHidden(ui.noticeEl)).toBe(false);
        expect(ui.noticeEl.textContent).toBe(TEXT.unreadable);
        expect(groupsShown(ui)).toEqual(presetGroups('default'));
        expect(globalThis.localStorage.getItem(ARRANGEMENT_STORAGE_KEY)).toBe('{oops');
        globalThis.localStorage.setItem(ARRANGEMENT_STORAGE_KEY, serializeArrangement({ groups: null }));
        ui.render();
        expect(isHidden(ui.noticeEl)).toBe(true);
    });
});

describe('on a phone (a live mobile layout on a small preset)', () => {
    it('no desktop note; a move reaches the live layout through the store\'s seam', async () => {
        const live = fakeLive();
        setLiveMobileLayout(live);
        const heard = [];
        const off = onArrangementSaved((a) => heard.push(a));
        const ui = await desktopPanel();
        expect(isHidden(ui.desktopEl)).toBe(true);
        expect(item(ui, 'clientPanel').textContent).toBe('L:clientPanel');
        item(ui, 'clientPanel').click();
        arrow(ui, 'left').click();
        off();
        expect(heard).toHaveLength(1);
        expect(heard[0].groups[0].at(-1)).toBe('clientPanel');
    });

    it('"(no tab)" marks a listed panel that has no tab; an open panel the arrangement does not list is shown at the middle group\'s end', async () => {
        const open = [...presetGroups('default').flat().filter((t) => t !== 'presetsPanel'), 'eventsPanel'];
        const live = fakeLive({ open });
        live.columns[1] = [...live.columns[1], 'eventsPanel'];
        setLiveMobileLayout(live);
        const ui = await desktopPanel();
        expect(item(ui, 'presetsPanel').textContent).toBe('L:presetsPanel (no tab)');
        expect(item(ui, 'clientPanel').textContent).toBe('L:clientPanel');
        expect(groupsShown(ui)[1].at(-1)).toBe('eventsPanel');
    });

    it('an open panel the arrangement does not list is shown in its declared column\'s group, as its live tab is', async () => {
        const live = fakeLive({ open: [...presetGroups('default').flat(), 'eventsPanel', 'flashPanel'] });
        live.panels.get('eventsPanel').column = 1;
        live.panels.get('flashPanel').column = 3;
        live.columns[0] = [...live.columns[0], 'eventsPanel'];
        live.columns[2] = [...live.columns[2], 'flashPanel'];
        setLiveMobileLayout(live);
        const ui = await desktopPanel();
        expect(groupsShown(ui)).toEqual(live.columns);
    });
});

describe('until the presets load (⚖ the maintainer 2026-12-13, "Yes, fix it"; slice mobile-layout-presets-wait)', () => {
    /** fetch held until the returned release(ok) is called. */
    function heldFetch() {
        let release;
        const pending = new Promise((resolve) => { release = resolve; });
        globalThis.fetch = () => pending;
        return (ok = true) => release(ok ? { ok: true, json: async () => presets } : { ok: false });
    }
    const controls = (ui) => [ui.countEl, ui.showCloseEl, ui.resetEl, ...ui.arrowButtons.values()];
    const change = (el) => el.dispatchEvent(new Event('change'));

    it('every control is off and NOTHING can be saved, by any way in; once they load, the controls work', async () => {
        const release = heldFetch();
        const ui = new MobileLayoutUI({ on() {} }, {});
        const mounted = ui.onMount();
        const shown = ui.onShow();
        expect(ui.presetsReady).toBe(false);
        expect(controls(ui).map((c) => c.disabled)).toEqual(controls(ui).map(() => true));
        expect(groupsShown(ui)).toEqual([[]]);
        // The widgets' own events, and every handler called directly.
        ui.countEl.value = '4';
        change(ui.countEl);
        ui.showCloseEl.checked = true;
        change(ui.showCloseEl);
        ui.resetEl.click();
        ui.setCount(4);
        ui.setShowClose(true);
        ui.select('inventoryPanel');
        ui.move('right');
        ui.askReset();
        expect(ui.confirming).toBe(false);
        ui.confirming = true; // even with the question somehow up, the confirm's Reset saves nothing
        ui.reset();
        ui.confirming = false;
        expect(globalThis.localStorage.getItem(ARRANGEMENT_STORAGE_KEY)).toBeNull();
        expect(ui.selected).toBeNull();
        ui.render();
        expect([ui.countEl.value, ui.showCloseEl.checked]).toEqual(['1', false]); // the widgets show the truth again
        release();
        await Promise.all([mounted, shown]);
        expect(ui.presetsReady).toBe(true);
        expect([ui.countEl, ui.showCloseEl, ui.resetEl].map((c) => c.disabled)).toEqual([false, false, false]);
        expect(groupsShown(ui)).toEqual(presetGroups('default'));
        ui.countEl.value = '4';
        change(ui.countEl);
        expect(stored().groups).toEqual([...presetGroups('default'), []]);
    });

    it('a failed fetch leaves the controls off and saves nothing; showing the tab tries again', async () => {
        let calls = 0;
        globalThis.fetch = async () => (++calls === 1 ? { ok: false } : { ok: true, json: async () => presets });
        const ui = await desktopPanel();
        expect(ui.presetsReady).toBe(false);
        expect(controls(ui).map((c) => c.disabled)).toEqual(controls(ui).map(() => true));
        ui.setCount(4);
        expect(globalThis.localStorage.getItem(ARRANGEMENT_STORAGE_KEY)).toBeNull();
        await ui.onShow();
        expect(calls).toBe(2);
        expect(ui.presetsReady).toBe(true);
        expect(ui.countEl.disabled).toBe(false);
    });

    it('on a phone the live layout\'s presets make it ready with no fetch', async () => {
        globalThis.fetch = () => { throw new Error('no fetch on a phone'); };
        setLiveMobileLayout(fakeLive());
        const ui = new MobileLayoutUI({ on() {} }, {});
        await ui.onMount();
        expect(ui.presetsReady).toBe(true);
        expect(ui.countEl.disabled).toBe(false);
    });
});

describe('the seam in the source', () => {
    const src = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
    it('the module imports neither panelManager.js nor mobileLayoutManager.js (procgen CLIs), and the store imports nothing', () => {
        for (const f of ['./index.js', './mobileLayoutUI.js']) {
            const imports = src(f).split('\n').filter((l) => /^\s*(import|} from)\b|\bimport\(/.test(l));
            expect(imports.length).toBeGreaterThan(0);
            expect(imports.filter((l) => /panelManager\.js|mobileLayoutManager\.js/.test(l))).toEqual([]);
        }
        expect(src('../../app/layout/mobileArrangement.js')).not.toMatch(/^\s*import\s/m);
    });
    it('the live mobile layout subscribes to the store at initialise and applies a save', () => {
        const text = src('../../app/core/mobileLayoutManager.js');
        expect(text).toContain('setLiveMobileLayout(this);');
        expect(text).toContain('onArrangementSaved((arrangement) => this.applyArrangement(arrangement))');
    });
});
