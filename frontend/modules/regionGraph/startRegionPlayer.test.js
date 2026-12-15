/**
 * ⛓ sdc-graph-player-fallback — the region graph's `start-region` class reads the LOADED player's entry of
 * the shape-3 per-player `startRegions` wrapper. It used to take `snapshot.playerId ?? snapshot.player.id ?? '1'`
 * and, on a miss, union EVERY slot's `.default`: on a slot ≥2 document whose snapshot names no player, the
 * graph styled player 1's starts (or every slot's). It now also reads `selectedPlayerInfo.playerId` (as
 * `worldKey()` does) and `staticData.playerId`; a named player missing from the wrapper marks nothing; '1' and
 * then the union stay only for when no player is named at all.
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

const REGIONS = new Map([
    ['Menu', { name: 'Menu', exits: [{ name: 'Go', connected_region: 'Field', access_rule: { type: 'constant', value: true } }], locations: [] }],
    ['Field', { name: 'Field', exits: [{ name: 'Door', connected_region: 'Shop', access_rule: { type: 'constant', value: true } }], locations: [] }],
    ['Shop', { name: 'Shop', exits: [], locations: [] }],
]);
// Slot 1's start is Menu, slot 2's is Field.
const TWO = { 1: { default: ['Menu'], available: [] }, 2: { default: ['Field'], available: [] } };

function startNodes(startRegions, { snapPlayer, selected, staticPlayer } = {}) {
    sm.staticData = { regions: REGIONS, exits: null, ...(staticPlayer !== undefined ? { playerId: staticPlayer } : {}) };
    sm.snapshot = { startRegions, regionReachability: { Menu: 'reachable', Field: 'reachable', Shop: 'reachable' } };
    if (snapPlayer !== undefined) sm.snapshot.playerId = snapPlayer;
    sm.raw = selected !== undefined ? { rawJsonData: {}, selectedPlayerInfo: { playerId: selected } } : null;
    const ui = kit.makeUi(cytoscape);
    ui.graphContainer = { clientWidth: 800, clientHeight: 600, style: {}, appendChild() {} };
    new GraphDataManager(ui).buildGraphFromRegions(REGIONS, null);
    return ui.cy.nodes('.start-region').map((n) => n.id()).sort();
}

describe('⛓ sdc-graph-player-fallback — start-region reads the loaded player', () => {
    it('slot 2 named by selectedPlayerInfo (snapshot names none): ONLY slot 2\'s start', () => {
        expect(startNodes(TWO, { selected: 2 })).toEqual(['Field']);
    });
    it('slot 2 named by snapshot.playerId: ONLY slot 2\'s start', () => {
        expect(startNodes(TWO, { snapPlayer: '2' })).toEqual(['Field']);
    });
    it('slot 2 named by staticData.playerId: ONLY slot 2\'s start', () => {
        expect(startNodes(TWO, { staticPlayer: '2' })).toEqual(['Field']);
    });
    it('the snapshot\'s player wins over selectedPlayerInfo', () => {
        expect(startNodes(TWO, { snapPlayer: '2', selected: '1' })).toEqual(['Field']);
    });
    it('a named player missing from the wrapper marks nothing (no other slot\'s start)', () => {
        expect(startNodes(TWO, { selected: '3' })).toEqual([]);
    });
    it('control: slot 1 loaded is unchanged', () => {
        expect(startNodes(TWO, { selected: '1' })).toEqual(['Menu']);
        expect(startNodes(TWO, { snapPlayer: '1' })).toEqual(['Menu']);
    });
    it('control: no player named — slot 1\'s entry, as before', () => {
        expect(startNodes(TWO)).toEqual(['Menu']);
    });
    it('control: one-player doc with no player named is unchanged (incl. a non-"1" key → the union)', () => {
        expect(startNodes({ 1: { default: ['Shop'] } })).toEqual(['Shop']);
        expect(startNodes({ 5: { default: ['Shop'] } })).toEqual(['Shop']);
        expect(startNodes({ default: ['Menu'] })).toEqual(['Menu']);
        expect(startNodes(['Field'])).toEqual(['Field']);
    });
});
