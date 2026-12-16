/**
 * ⛓ sdc-graph-tidy — `worldKey()` (the open-group set's key) and `multiMemberGroups()` (the display-group fold's
 * sidecars) read the LOADED player through `_loadedPlayerId()`: selectedPlayerInfo → staticData.playerId, '1' only
 * when nothing names one. Both used to read `selectedPlayerInfo.playerId ?? '1'` alone, so a slot ≥2 document
 * loaded without selectedPlayerInfo keyed and folded as player 1.
 */
import { describe, it, expect, vi } from 'vitest';

const sm = { staticData: null, raw: null };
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
        getLatestStateSnapshot: () => null,
        getStartRegions: () => [],
    },
    getLastRawJsonData: () => sm.raw,
}));
// One substrate whose fold hook groups a region by its sidecar's `group`.
vi.mock('../shared/procgen/substrateRegistry.js', () => ({
    substrateRegistry: { get: (id) => (id === 'fold' ? { compositeMap: { displayRegionOf: (_n, sc) => sc?.group ?? null } } : null) },
}));
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async (_k, d) => d, updateSetting: async () => {} } }));
vi.mock('../gameState/singleton.js', () => ({ getGameStateSingleton: () => null }));
vi.mock('../discovery/singleton.js', () => ({
    default: { isRegionDiscovered: () => true, isExitDiscovered: () => true, isLocationDiscovered: () => true },
}));
vi.mock('../shared/ruleEngine.js', () => ({ evaluateRule: () => true }));
vi.mock('../shared/snapshotInterface.js', () => ({ createSnapshotInterface: () => ({}) }));

const { GraphDataManager } = await import('./graphDataManager.js');

const sc = (region_id, group) => ({ region_id, substrate: 'fold', group });
// Slot 1 folds a1+a2 into A; slot 2 folds b1+b2 into B.
const RULES = {
    seed_name: 'S', game_directory: 'g',
    preset_sidecars: { 1: [sc('a1', 'A'), sc('a2', 'A')], 2: [sc('b1', 'B'), sc('b2', 'B')] },
};
const REGIONS = new Map(['a1', 'a2', 'b1', 'b2'].map((n) => [n, { name: n }]));

function dm({ selected, staticPlayer } = {}) {
    sm.staticData = staticPlayer !== undefined ? { playerId: staticPlayer } : {};
    sm.raw = { rawJsonData: RULES, ...(selected !== undefined ? { selectedPlayerInfo: { playerId: selected } } : {}) };
    return new GraphDataManager({ ui: true });
}
const groups = (d) => Object.fromEntries([...d.multiMemberGroups(REGIONS)].map(([k, m]) => [k, m]));

describe('⛓ sdc-graph-tidy — worldKey reads the loaded player', () => {
    it('slot 2 named by staticData.playerId (no selectedPlayerInfo): key ends |2', () => {
        expect(dm({ staticPlayer: 2 }).worldKey()).toBe('S|g|2');
    });
    it('control: slot 1 / slot 2 via selectedPlayerInfo — the old key strings, byte for byte', () => {
        expect(dm({ selected: 1 }).worldKey()).toBe('S|g|1');
        expect(dm({ selected: 2 }).worldKey()).toBe('S|g|2');
        expect(dm({ selected: '2', staticPlayer: '1' }).worldKey()).toBe('S|g|2');
    });
    it('control: no player named — |1, as before', () => {
        expect(dm().worldKey()).toBe('S|g|1');
    });
});

describe('⛓ sdc-graph-tidy — multiMemberGroups reads the loaded player', () => {
    it('slot 2 named by staticData.playerId (no selectedPlayerInfo): slot 2\'s fold', () => {
        expect(groups(dm({ staticPlayer: '2' }))).toEqual({ B: ['b1', 'b2'] });
    });
    it('control: slot 1 / slot 2 via selectedPlayerInfo unchanged', () => {
        expect(groups(dm({ selected: 1 }))).toEqual({ A: ['a1', 'a2'] });
        expect(groups(dm({ selected: 2, staticPlayer: '1' }))).toEqual({ B: ['b1', 'b2'] });
    });
    it('control: no player named — slot 1\'s fold, as before', () => {
        expect(groups(dm())).toEqual({ A: ['a1', 'a2'] });
    });
});
