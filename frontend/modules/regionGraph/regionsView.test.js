/** regionsView — "bring these regions into view": what is fitted, when a held wish is applied, and when it is dropped. */
import { describe, it, expect, beforeEach } from 'vitest';
import { applyRegionsView, dropRegionsView, regionsViewAfterRebuild, viewRegions } from './regionsView.js';
import { centreGraphOn } from './regionGraphCentreAction.js';
import { GROUP_CLASS } from './subRegionGroups.js';

/** A graph of `boxOf` (region → its box, or null), as much of Cytoscape as the module reads. */
function fakeUi(boxOf, { width = 600, hidden = [] } = {}) {
    const none = { length: 0, id: () => undefined, empty: () => true };
    const coll = (ids) => ({ ids, length: ids.length, id: () => ids[0], union: (n) => coll([...ids, n.id()]) });
    const box = (id) => ({ length: 1, id: () => id, hasClass: (c) => c === GROUP_CLASS });
    const node = (id) => ({ length: 1, id: () => id, empty: () => false, visible: () => !hidden.includes(id), parent: () => (boxOf[id] ? box(boxOf[id]) : none) });
    const ui = { width, boxOf, fitted: [], isLayoutRunning: false, rootElement: { dataset: {} } };
    ui.cy = {
        width: () => ui.width, zoom: () => 1, stop() {}, collection: () => coll([]),
        getElementById: (id) => (id in ui.boxOf ? node(id) : none),
        animate: ({ fit, center }) => { if (fit) ui.fitted.push(fit.eles.ids ?? fit.eles.id()); else ui.centred = center.eles.id(); },
    };
    return ui;
}

describe('viewRegions', () => {
    let ui;
    beforeEach(() => { ui = fakeUi({ a: 'box', b: 'box', c: null, d: 'other' }); });

    it('fits the box the regions share, else the nodes themselves', () => {
        expect(viewRegions(ui, ['a', 'b'])).toBe(true);
        expect(viewRegions(ui, ['a', 'c'])).toBe(true);
        expect(viewRegions(ui, ['a', 'd'])).toBe(true);
        expect(ui.fitted).toEqual(['box', ['a', 'c'], ['a', 'd']]);
        expect(ui.rootElement.dataset.viewedRegions).toBe('a');
    });
    it('leaves out what is not drawn or not visible; with nothing left it moves nothing', () => {
        ui = fakeUi({ a: 'box', b: null }, { hidden: ['b'] });
        expect(viewRegions(ui, ['b', 'gone', 'a'])).toBe(true);
        expect(ui.fitted).toEqual(['box']);
        expect(viewRegions(ui, ['b'])).toBe(false);
        expect(viewRegions(ui, [])).toBe(false);
        expect(ui.fitted.length).toBe(1);
    });
    it('waits for a hidden graph and for a running layout, and is applied again after each later fit', () => {
        ui.width = 0;
        ui.isLayoutRunning = true;
        expect(viewRegions(ui, ['a'])).toBe(false);
        ui.width = 600;
        expect(applyRegionsView(ui)).toBe(false);
        ui.isLayoutRunning = false;
        expect(applyRegionsView(ui)).toBe(true);
        regionsViewAfterRebuild(ui);
        expect(ui.fitted).toEqual(['box', 'box']);
    });
    it('a dropped wish never fires late; a graph without the regions drops it', () => {
        ui.width = 0;
        viewRegions(ui, ['a']);
        dropRegionsView(ui);
        ui.width = 600;
        expect(applyRegionsView(ui)).toBe(false);
        viewRegions(ui, ['a']);
        ui.boxOf = { x: null };
        regionsViewAfterRebuild(ui);
        ui.boxOf = { a: 'box' };
        expect(applyRegionsView(ui)).toBe(false);
        expect(ui.fitted.length).toBe(1);
    });
    it('the last wish wins, over and under "centre on"', () => {
        ui.width = 0;
        centreGraphOn(ui, 'c');
        viewRegions(ui, ['a']);
        expect(ui.pendingCentreOn).toBeNull();
        centreGraphOn(ui, 'c');
        ui.width = 600;
        expect(applyRegionsView(ui)).toBe(false);
        expect(ui.pendingCentreOn).toBe('c');
    });
});
