/**
 * ⛓ sdc-player1-leftovers item 1 — the edge-orientation BFS root reads the LOADED player's entry of the
 * shape-3 per-player `startRegions` wrapper, through the same `_startRegionNames` the start-region class uses.
 * It used to read `startRegions.default` only, so a wrapped document rooted at the FIRST region (whatever slot
 * was loaded). Layout only: it orients bidirectional edges shallower→deeper from the root.
 */
import { describe, it, expect, vi } from 'vitest';

const sm = { staticData: null, snapshot: null, raw: null };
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
        getStartRegions: () => [],
    },
    getLastRawJsonData: () => sm.raw,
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

const T = { type: 'constant', value: true };
// A bidirectional chain Menu ⇄ Field ⇄ Shop: every edge is oriented by BFS depth from the root.
const REGIONS = new Map([
    ['Menu', { name: 'Menu', exits: [{ name: 'Go', connected_region: 'Field', access_rule: T }], locations: [] }],
    ['Field', { name: 'Field', exits: [
        { name: 'Back', connected_region: 'Menu', access_rule: T },
        { name: 'Door', connected_region: 'Shop', access_rule: T },
    ], locations: [] }],
    ['Shop', { name: 'Shop', exits: [{ name: 'Out', connected_region: 'Field', access_rule: T }], locations: [] }],
]);
// Slot 1 starts at Menu (also the first region), slot 2 at Shop.
const TWO = { 1: { default: ['Menu'], available: [] }, 2: { default: ['Shop'], available: [] } };
const FROM_MENU = ['Field-Shop', 'Menu-Field'];
const FROM_SHOP = ['Field-Menu', 'Shop-Field'];

function edges(startRegions, { snapPlayer, selected, staticPlayer } = {}) {
    sm.staticData = { regions: REGIONS, exits: null, ...(staticPlayer !== undefined ? { playerId: staticPlayer } : {}) };
    sm.snapshot = { startRegions, regionReachability: { Menu: 'reachable', Field: 'reachable', Shop: 'reachable' } };
    if (snapPlayer !== undefined) sm.snapshot.playerId = snapPlayer;
    sm.raw = selected !== undefined ? { rawJsonData: {}, selectedPlayerInfo: { playerId: selected } } : null;
    const ui = kit.makeUi(cytoscape);
    ui.graphContainer = { clientWidth: 800, clientHeight: 600, style: {}, appendChild() {} };
    new GraphDataManager(ui).buildGraphFromRegions(REGIONS, null);
    return ui.cy.edges().map((e) => `${e.source().id()}-${e.target().id()}`).sort();
}

describe('⛓ sdc-player1-leftovers — edge orientation roots at the loaded player\'s start', () => {
    it('slot 2 named by snapshot.playerId: rooted at slot 2\'s start', () => {
        expect(edges(TWO, { snapPlayer: '2' })).toEqual(FROM_SHOP);
    });
    it('slot 2 named by selectedPlayerInfo: rooted at slot 2\'s start', () => {
        expect(edges(TWO, { selected: 2 })).toEqual(FROM_SHOP);
    });
    it('slot 2 named by staticData.playerId: rooted at slot 2\'s start', () => {
        expect(edges(TWO, { staticPlayer: '2' })).toEqual(FROM_SHOP);
    });
    it('control: slot 1 loaded is unchanged', () => {
        expect(edges(TWO, { snapPlayer: '1' })).toEqual(FROM_MENU);
        expect(edges(TWO, { selected: '1' })).toEqual(FROM_MENU);
    });
    it('control: no player named — slot 1\'s entry', () => {
        expect(edges(TWO)).toEqual(FROM_MENU);
    });
    it('control: shapes 1 and 2 and an empty doc are unchanged', () => {
        expect(edges(['Shop'])).toEqual(FROM_SHOP);
        expect(edges({ default: ['Shop'], available: [] })).toEqual(FROM_SHOP);
        expect(edges(undefined)).toEqual(FROM_MENU); // first region
        expect(edges({ available: [] })).toEqual(FROM_MENU);
    });
});
