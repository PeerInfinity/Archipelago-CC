/**
 * The mini strips on a real Golden Layout, in a page made of plain objects (fakePage.js; nothing is laid out there).
 * What is read is the layout tree (which stack holds what, each child's percent) and whether an element was put into
 * the page again, which is what reloads a game page in a browser.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GoldenLayout } from '../../libs/golden-layout/js/esm/golden-layout.js';
import { PanelManager } from '../../app/core/panelManager.js';
import { isMiniStack } from '../../app/core/miniStacks.js';
import { HEIGHT, installFakePage, page } from './fakePage.js';
import { transformLayoutConfigSizes } from '../../utils/dataApplicator.js';
import { STATE_KEY, setManaOn } from './index.js';
import { componentItem, createInMiniRow, fitColumn, fitRightColumnWidth, inMiniRow, moveToMiniRow, relock } from './miniRow.js';

const LINE = 26;
const comp = (componentType) => ({ type: 'component', componentType, title: componentType });
const stack = (id, size, types) => ({ type: 'stack', id, size: `${size}%`, content: types.map(comp) });
const ROOT = () => ({ root: { type: 'row', content: [
    stack('left-stack', 20, ['a']), stack('middle-stack', 35, ['b', 'b2']), stack('right-stack', 45, ['c', 'c2']),
] } });

let gl; let manager;
const line = () => LINE;
const hidden = () => null;
const kids = () => gl.rootItem.contentItems;
const right = () => kids()[kids().length - 1];
const fit = (measure = line) => { fitRightColumnWidth(); fitColumn(measure); return fitColumn(measure, 'right'); };
const strip = (type, where) => createInMiniRow(type, type, { locked: true, where });

let restore;
beforeEach(() => {
    restore = installFakePage();
    gl = new GoldenLayout(document.createElement('div'));
    for (const t of ['a', 'b', 'b2', 'c', 'c2', 'd', 'mana', 'checks']) gl.registerComponentFactoryFunction(t, () => {});
    gl.loadLayout(ROOT());
    window.goldenLayoutInstance = gl;
    manager = new PanelManager();
    manager.goldenLayout = gl;
    manager.isInitialized = true;
});
afterEach(() => restore());

const open = (type, column) => manager.createPanelForComponent(type, type, column);
const close = (type) => componentItem(type).remove();

describe('the strip above the right column', () => {
    it('gets a tabless stack of its own above the tabs, and the tab in front stays in front', () => {
        const tabs = right();
        tabs.setActiveComponentItem(componentItem('c2'), false);
        const item = strip('mana', 'right');
        expect(inMiniRow(item)).toBe(true);
        expect(right().isColumn).toBe(true);
        expect(right().contentItems.map(isMiniStack)).toEqual([true, false]);
        expect(right().contentItems[0].headerShow).toBe(false);
        expect(tabs.getActiveComponentItem().componentType).toBe('c2');
        expect(right().size).toBeCloseTo(45);
    });

    it('takes its content\'s height when shown, nothing when hidden, and never moves the tabs in the page', () => {
        strip('mana', 'right');
        const [mini, tabs] = right().contentItems;
        expect(fit()).toBe(true);
        const gap = right()._splitterSize;
        expect(mini.size).toBeCloseTo((100 * LINE) / (HEIGHT - gap));
        page.moved = [];
        const parent = tabs.element.parentNode;
        fit(hidden);
        expect(mini.size).toBe(0);
        expect(tabs.size).toBe(100);
        expect(right()._splitterSize).toBe(0);
        expect(mini.element.classList.contains('mini-strip-hidden')).toBe(true);
        fit();
        expect(mini.size).toBeGreaterThan(0);
        expect(right()._splitterSize).toBe(gap);
        expect(mini.element.classList.contains('mini-strip-hidden')).toBe(false);
        expect(right().element.querySelectorAll('.lm_splitter.mini-strip-hidden')).toHaveLength(0);
        const game = componentItem('c').container.element;
        expect(page.moved.filter((e) => e.contains(game))).toEqual([]);
        expect(tabs.element.parentNode).toBe(parent);
    });

    it('says "not yet" while the column has no height', () => {
        strip('mana', 'right');
        page.height = 0;
        expect(fitColumn(line, 'right')).toBe(false);
    });

    it('keeps the same panel when it becomes draggable and locked again', () => {
        const item = strip('mana', 'right');
        relock([item], { locked: false, where: 'right' });
        expect(right().contentItems[0].headerShow).not.toBe(false);
        relock([item], { locked: true, where: 'right' });
        expect(right().contentItems[0].headerShow).toBe(false);
        expect(componentItem('mana')).toBe(item);
        expect(right().contentItems).toHaveLength(2);
    });
});

describe('every tab of a column closed', () => {
    it('right: the column goes away with its strip, and a panel opened there brings both back', async () => {
        strip('mana', 'right');
        fit();
        close('c'); close('c2');
        fit();
        expect(right().size).toBe(0);
        expect(kids().slice(0, 2).reduce((n, k) => n + k.size, 0)).toBeCloseTo(100);
        expect(right().element.classList.contains('mini-strip-hidden')).toBe(true);

        await open('d', 3);
        fit();
        const home = componentItem('d').parentItem;
        expect(isMiniStack(home)).toBe(false);
        expect(home.id).toBe('right-stack');
        expect(home.headerShow).not.toBe(false);
        expect(right().contentItems.map(isMiniStack)).toEqual([true, false]);
        expect(right().size).toBeCloseTo(45);
        expect(right().element.classList.contains('mini-strip-hidden')).toBe(false);
        expect(componentItem('mana').parentItem.contentItems).toHaveLength(1);
        await open('c', 3);
        expect(componentItem('c').parentItem).toBe(home);
    });

    it('middle, under the Checks strip: a panel opened there gets a proper tab', async () => {
        moveToMiniRow(componentItem('b2'), { locked: true });
        close('b');
        await open('d', 2);
        const home = componentItem('d').parentItem;
        expect(isMiniStack(home)).toBe(false);
        expect(home.id).toBe('middle-stack');
        expect(kids()[1].contentItems.map(isMiniStack)).toEqual([true, false]);
        expect(right().id).toBe('right-stack');
    });

    it('a strip is never counted as a column: a layout without stack ids opens panels where it did', async () => {
        gl.loadLayout({ root: { type: 'row', content: [stack(undefined, 50, ['a']), stack(undefined, 50, ['b'])] } });
        strip('mana', 'right');
        await open('d', 2);
        expect(componentItem('d').parentItem).toBe(componentItem('b').parentItem);
    });
});

describe('a saved layout', () => {
    it('keeps the width of a column that holds a strip and tabs, and the heights in it', () => {
        strip('mana', 'right');
        fit();
        const before = right().contentItems.map((k) => k.size);
        gl.loadLayout(transformLayoutConfigSizes(JSON.parse(JSON.stringify(gl.saveLayout()))));
        expect(kids().map((k) => Math.round(k.size))).toEqual([20, 35, 45]);
        right().contentItems.forEach((k, i) => expect(k.size).toBeCloseTo(before[i], 1));
        expect(inMiniRow(componentItem('mana'))).toBe(true);
    });
});

describe('the stored Mana switch', () => {
    afterEach(() => vi.unstubAllGlobals());
    it('is what the player chose, and null again when it is put back to "never switched"', async () => {
        const store = new Map();
        vi.stubGlobal('localStorage', { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) });
        const stored = () => JSON.parse(store.get(STATE_KEY)).manaOn;
        for (const wish of [false, true, null]) {
            await setManaOn(wish);
            expect(stored()).toBe(wish);
        }
    });
});
