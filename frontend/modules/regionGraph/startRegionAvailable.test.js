/**
 * ⛓ sdc-tidy-4 item 5 — the region graph's `start-region` class counts `start_regions[p].default` only, as the
 * reachability engine does. `.available` is the exporter's `can_start_at` list (`exporter.py`, objects
 * `{name, type, dungeon}`): regions that COULD be chosen as a start, not starts. Census 2026-11-28: no committed
 * preset carries a non-empty `.available`, so no drawn graph moves.
 */
import { describe, it, expect, vi } from 'vitest';

const sm = { staticData: null, snapshot: null };
vi.mock('./index.js', () => ({
    getNodeLabelProvider: () => null,
    getEdgeVisibilityFilter: () => null,
    getAccessibilityVisibilityFilter: () => null,
    getModuleEventBus: () => ({ publish() {} }),
    moduleDispatcher: null,
}));
vi.mock('../stateManager/index.js', () => ({
    stateManagerProxySingleton: {
        getStaticData: () => sm.staticData,
        getLatestStateSnapshot: () => sm.snapshot,
        getStartRegions: () => sm.snapshot?.startRegions?.default ?? [],
    },
    getLastRawJsonData: () => null,
}));
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async (_k, d) => d, updateSetting: async () => {} } }));
vi.mock('../gameState/singleton.js', () => ({ getGameStateSingleton: () => null }));
vi.mock('../discovery/singleton.js', () => ({
    default: { isRegionDiscovered: () => true, isExitDiscovered: () => true, isLocationDiscovered: () => true },
}));
vi.mock('../shared/ruleEngine.js', () => ({ evaluateRule: () => true }));
vi.mock('../shared/snapshotInterface.js', () => ({ createSnapshotInterface: () => ({}) }));

const { GraphDataManager } = await import('./graphDataManager.js');
const kit = await import('./regionGraphElements.testkit.js');
const cytoscape = kit.loadCytoscape();

const REGIONS = new Map([
    ['Menu', { name: 'Menu', exits: [{ name: 'Go', connected_region: 'Field', access_rule: { type: 'constant', value: true } }], locations: [] }],
    ['Field', { name: 'Field', exits: [{ name: 'Door', connected_region: 'Shop', access_rule: { type: 'constant', value: true } }], locations: [] }],
    ['Shop', { name: 'Shop', exits: [], locations: [] }],
]);

function startNodes(startRegions, playerId = '1') {
    sm.staticData = { regions: REGIONS, exits: null };
    sm.snapshot = { startRegions, playerId, regionReachability: { Menu: 'reachable', Field: 'reachable', Shop: 'reachable' } };
    const ui = kit.makeUi(cytoscape);
    ui.graphContainer = { clientWidth: 800, clientHeight: 600, style: {}, appendChild() {} };
    new GraphDataManager(ui).buildGraphFromRegions(REGIONS, null);
    return ui.cy.nodes('.start-region').map((n) => n.id()).sort();
}

describe('⛓ sdc-tidy-4 item 5 — region graph start-region class', () => {
    it('the exporter\'s object-shaped .available is not a start', () => {
        const sr = { default: ['Menu'], available: [{ name: 'Shop', type: 'Region', dungeon: null }] };
        expect(startNodes(sr)).toEqual(['Menu']);
    });
    it('a name-shaped .available is not a start either (default only)', () => {
        expect(startNodes({ default: ['Menu'], available: ['Shop'] })).toEqual(['Menu']);
    });
    it('slot 2 per-player wrapper: slot 2\'s default, not its .available, not slot 1\'s', () => {
        const sr = { 1: { default: ['Field'], available: [] }, 2: { default: ['Menu'], available: ['Shop'] } };
        expect(startNodes(sr, '2')).toEqual(['Menu']);
    });
    it('control: .default with an empty .available is unchanged', () => {
        expect(startNodes({ default: ['Menu'], available: [] })).toEqual(['Menu']);
        expect(startNodes(['Field'])).toEqual(['Field']);
    });
});
