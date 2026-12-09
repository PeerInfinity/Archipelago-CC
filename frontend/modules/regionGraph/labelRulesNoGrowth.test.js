/**
 * ⛓ THE ZOOM LABEL RULES DO NOT GROW THE STYLESHEET (slice rg-click-default-slow).
 *
 * `updateLabelVisibility` runs on every `zoom`/`pan` event. It used to write its label rules with
 * `cy.style().selector().style().update()` each time, and Cytoscape APPENDS those blocks: the stylesheet grew without
 * bound (measured in the app: 85 blocks at boot, 3,427 after three Region Graph test rows), and every later restyle (a
 * world load's 239 ALTTP nodes, a tap, a layout frame) walked all of them. `applyLabelRules` now writes only when the
 * band's rules changed or the stylesheet moved since its last write.
 *
 * On a HEADLESS Cytoscape with its style on (the panel's vendored build, `regionGraphElements.testkit.js`):
 *   · many zoom events in one band add ONE set of blocks;
 *   · after any zoom sequence, every element's resolved `label` is the same as the old append-every-time code's;
 *   · another writer's blocks (the overlay manager's) make the next call write again.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('./index.js', () => ({
    getNodeLabelProvider: () => null,
    getEdgeVisibilityFilter: () => null,
    getAccessibilityVisibilityFilter: () => null,
    getModuleEventBus: () => ({ publish() {} }),
    moduleDispatcher: null,
}));
vi.mock('../stateManager/index.js', () => ({
    stateManagerProxySingleton: { getStaticData: () => null, getLatestStateSnapshot: () => null },
    getLastRawJsonData: () => null,
}));
vi.mock('../discovery/singleton.js', () => ({
    default: { isRegionDiscovered: () => true, isExitDiscovered: () => true, isLocationDiscovered: () => true },
}));

const kit = await import('./regionGraphElements.testkit.js');
const { GraphInteractionManager } = await import('./graphInteractionManager.js');
const { GROUP_CLASS } = await import('./subRegionGroups.js');

const ZOOM_LEVELS = { hideAllLabels: 0.3, showRegionNames: 0.5, showRegionCounts: 0.8, showRegionEdgeLabels: 1.0,
    showLocationNodes: 1.5, showLocationLabels: 2.0 };
const ELEMENTS = [
    { data: { id: 'A', label: 'A (1/2)' }, classes: 'region' },
    { data: { id: 'B', label: 'B' }, classes: 'region' },
    { data: { id: 'G', label: 'G' }, classes: GROUP_CLASS },
    { data: { id: 'P', label: 'Player' }, classes: 'player' },
    { data: { id: 'L', label: 'Loc' }, classes: 'location-node' },
    { data: { id: 'AB', source: 'A', target: 'B', label: 'door' } },
    { data: { id: 'AL', source: 'A', target: 'L' }, classes: 'region-location-edge' },
];
const BASE_STYLE = [
    { selector: 'node', style: { label: 'data(label)', width: 20 } },
    { selector: 'edge', style: { label: 'data(label)' } },
];

function makeGim(mode = 'hover') {
    const cytoscape = kit.loadCytoscape();
    const ui = kit.makeUi(cytoscape, { zoomLevels: ZOOM_LEVELS, locationVisibilityMode: mode, edgeLabelsHidden: false });
    ui.cy.destroy();
    ui.cy = cytoscape({ headless: true, styleEnabled: true, elements: ELEMENTS, style: BASE_STYLE });
    const gim = new GraphInteractionManager(ui);
    gim.highlightPathEdges = () => {};
    gim.updateRegionLabelsWithCounts = () => {};
    return { ui, gim, cy: ui.cy };
}
const labels = (cy) => Object.fromEntries(cy.elements().map((e) => [e.id(), e.style('label')]));

/** The old code: append the band's rules every call (the cascade the fix must keep). */
function appendAlways(gim) {
    gim.applyLabelRules = (rules) => {
        let s = gim.ui.cy.style();
        for (const [selector, label] of rules) s = s.selector(selector).style('label', label);
        s.update();
    };
}

describe('the zoom label rules do not grow the stylesheet', () => {
    it('many zoom events in one band write one set of blocks', () => {
        const { gim, cy } = makeGim();
        const base = cy.style().length;
        gim.updateLabelVisibility(1.2);
        const once = cy.style().length;
        expect(once).toBeGreaterThan(base);
        for (let i = 0; i < 200; i++) gim.updateLabelVisibility(1.2 + (i % 7) * 0.01);
        expect(cy.style().length).toBe(once);
    });

    it('a band change writes again; the labels resolve as the old code resolved them, over any zoom sequence', () => {
        // Deterministic zoom walk across every band, back and forth, in both location modes and with edge labels toggled.
        const zooms = [];
        let seed = 7;
        for (let i = 0; i < 120; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; zooms.push((seed % 2600) / 1000); }
        for (const mode of ['hover', 'force-show']) {
            const fixed = makeGim(mode);
            const old = makeGim(mode);
            appendAlways(old.gim);
            zooms.forEach((z, i) => {
                const hide = i % 17 === 0;
                fixed.ui.edgeLabelsHidden = hide; old.ui.edgeLabelsHidden = hide;
                fixed.gim.updateLabelVisibility(z);
                old.gim.updateLabelVisibility(z);
                expect(labels(fixed.cy), `${mode} step ${i} zoom ${z}`).toEqual(labels(old.cy));
            });
            expect(fixed.cy.style().length).toBeLessThan(old.cy.style().length);
        }
    });

    it('another writer\'s blocks make the next call write again', () => {
        const { gim, cy } = makeGim();
        gim.updateLabelVisibility(0.1); // hide-all band: node and edge labels ''
        expect(labels(cy).A).toBe('');
        // Another writer (as the overlay manager does) appends a block that sets the label back.
        cy.style().selector('node').style('label', 'data(label)').update();
        expect(labels(cy).A).not.toBe('');
        const after = cy.style().length;
        gim.updateLabelVisibility(0.1);
        expect(cy.style().length).toBeGreaterThan(after);
        expect(labels(cy).A).toBe('');
    });
});
