/**
 * The Region Graph over a level with one part (⚖ the maintainer 2026-12-30, 7118a745): the region's own node, no box and no
 * group, labelled with the level's name in every view but `separate`. The panel's own builder and label code on a
 * headless Cytoscape.
 *
 * Mutants (each red): the names worked out in `separate` too; not worked out again at a rebuild; a group of one drawn.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const sm = vi.hoisted(() => ({ staticData: null, snapshot: null, rules: null, label: null }));
vi.mock('./index.js', () => ({
    getNodeLabelProvider: () => sm.label,
    getEdgeVisibilityFilter: () => null,
    getAccessibilityVisibilityFilter: () => null,
    getModuleEventBus: () => ({ publish() {} }),
    moduleDispatcher: null,
}));
vi.mock('../stateManager/index.js', () => ({
    stateManagerProxySingleton: { getStaticData: () => sm.staticData, getLatestStateSnapshot: () => sm.snapshot, getStartRegions: () => ['Menu'] },
    getLastRawJsonData: () => ({ rawJsonData: sm.rules, selectedPlayerInfo: { playerId: '1' } }),
}));
vi.mock('../gameState/singleton.js', () => ({ getGameStateSingleton: () => null }));
vi.mock('../discovery/singleton.js', () => ({ default: { isRegionDiscovered: () => true, isExitDiscovered: () => true, isLocationDiscovered: () => true } }));
vi.mock('../shared/snapshotInterface.js', () => ({ createSnapshotInterface: () => ({}) }));
vi.mock('../shared/procgen/substrateRegistry.js', () => ({
    substrateRegistry: { get: () => ({ compositeMap: { displayRegionOf: (name) => name.replace(/__.*/, '') } }) },
}));

const { RegionGraphUI } = await import('./regionGraphUI.js');
const { GraphDataManager } = await import('./graphDataManager.js');
const { GraphInteractionManager } = await import('./graphInteractionManager.js');
const { NavigationManager } = await import('./navigationManager.js');
const { isRegionGroupNode } = await import('./subRegionGroups.js');
const kit = await import('./regionGraphElements.testkit.js');

const exits = (...to) => to.map((t) => ({ name: `to ${t}`, connected_region: t }));
const RULES = {
    regions: { 1: {
        Menu: { exits: exits('cave_1__a'), locations: [] },
        cave_1__a: { exits: exits('cave_1__b', 'cave_2__a'), locations: [] },
        cave_1__b: { exits: exits('cave_1__a'), locations: [] },
        cave_2__a: { exits: exits('cave_1__a'), locations: [{ name: 'Chest' }] },
    } },
    start_regions: { 1: { default: ['Menu'] } },
    preset_sidecars: { 1: Object.fromEntries(['Menu', 'cave_1__a', 'cave_1__b', 'cave_2__a'].map((n) => [n, { substrate: 's' }])) },
};

function graph(subRegionView) {
    const ui = kit.makeUi(kit.loadCytoscape(), { subRegionView, useSubstitutedNames: true, regionPathCounts: new Map(), highlightPathEdges() {}, isLayoutRunning: true });
    ui.getRegionDisplayText = RegionGraphUI.prototype.getRegionDisplayText;
    ui.build = () => new GraphDataManager(ui).buildGraphFromRegions(sm.staticData.regions, null);
    ui.build();
    return ui;
}
const label = (ui, id = 'cave_2__a') => ui.cy.getElementById(id).data('label');

beforeEach(() => {
    sm.label = null;
    sm.rules = RULES;
    const regions = kit.regionsOf(RULES);
    sm.staticData = { regions, exits: null };
    sm.snapshot = kit.threeStates(RULES, regions).at(-1).snapshot;
});

describe('a level with one part in the Region Graph', () => {
    for (const view of ['merged', 'nested', 'collapsible']) it(`${view}: the region's own node with the level's name; no group of one`, () => {
        const ui = graph(view);
        expect(label(ui).split('\n')[0]).toBe('cave_2');
        expect(ui.cy.nodes().filter((n) => isRegionGroupNode(n)).map((n) => n.data('groupKey'))).toEqual(['cave_1']);
        expect(ui.cy.getElementById('cave_2__a').data('parent')).toBeUndefined();
    });

    it('separate: every region by its own name', () => {
        expect(label(graph('separate')).split('\n')[0]).toBe('cave 2  a');
    });

    it('the names follow the view at the next rebuild', () => {
        const ui = graph('merged');
        ui.subRegionView = 'separate'; ui.build();
        expect(label(ui)).toMatch(/^cave 2 {2}a/);
        ui.subRegionView = 'nested'; ui.build();
        expect(label(ui)).toMatch(/^cave_2/);
    });

    it('a click on it acts on the region', () => {
        const ui = graph('merged');
        const clicks = new GraphInteractionManager(ui);
        clicks.handleRegionNodeClick = vi.fn();
        const node = ui.cy.getElementById('cave_2__a');
        clicks.onNodeTap(node);
        expect(clicks.handleRegionNodeClick).toHaveBeenCalledWith(node);
        expect(node.data('regionName')).toBe('cave_2__a');
    });

    it('the path writes its count behind the level\'s name', () => {
        const ui = graph('merged');
        new NavigationManager(ui).onPathUpdate({ path: [], regionCounts: new Map([['cave_2__a', 2]]) });
        expect(label(ui)).toBe('cave_2 (2)');
    });

    it('a label another module gives comes first', () => {
        sm.label = (name) => `<${name}>`;
        expect(label(graph('merged'))).toBe('<cave_2__a>');
    });
});
