/**
 * A finished room starts where the author's does: at the room's entrance, not on its first floor cell. The export's
 * rules are worked out from there, and Reset Player goes there. Through the real `rulesJsonOf` and `compileRegionAtlas`.
 *
 * ⛓ EVERY CLAIM NAMES ITS MUTANT.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import stateManagerProxySingleton from '../stateManager/stateManagerProxySingleton.js';
import { _testOnly_resetModuleState } from './index.js';
import { emptyMazeOverlay, rulesJsonOf } from './mazeAtlasDerivation.js';
import { hazardReachCells } from './mazeHazardRule.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';
import { MazeRoomUI } from './mazeRoomUI.js';

/** `A..<.B`: exit A, floor, a one-way step the player can't take westwards, floor, exit B. */
const ROOM = (entrance, extra = {}) => ({
    width: 6, height: 3, tiles: [...Array(6).fill(1), ...Array(6).fill(0), ...Array(6).fill(1)], entrance,
    exits: [{ exit_id: 'A', x: 0, y: 1, side: 'W' }, { exit_id: 'B', x: 5, y: 1, side: 'E' }],
    obstacles: [], items: [], obstacleLib: {}, ...extra,
});
function finish(room) {
    const next = ROOM({ x: 3, y: 1 });
    const entries = [['r', room], ['n0', next], ['n1', next]].map(([id, payload]) => ({ entry_id: id, name: id, substrate: 'maze', payload }));
    const links = [{ from: [1, 'B'], to: [0, 'A'], one_way: false }, { from: [2, 'A'], to: [0, 'B'], one_way: false }];
    const record = { library: { library_id: 'x', name: 'x', entries }, overlay: { ...emptyMazeOverlay(), start: 0, links } };
    const { rules } = rulesJsonOf({ record: () => record }, {}, { compileRegionAtlas });
    return { payload: rules.preset_sidecars['1'].r.playable_payload, region: rules.regions['1'].r };
}
const reach = (payload, from) => hazardReachCells(deserializeMazeWorld(payload), from, new Map(), []).cells;

describe('the finished room starts at the entrance', () => {
    /** ⛔ MUTANT: `component.tiles[0]` always. The room with a one-way step takes the engine's rules, the other one does not. */
    it.each([['nothing but floor', {}], ['a one-way step', { entry_gates: [{ x: 2, y: 1, dir: 'W', gate: null }] }]])('in a room with %s', (_n, extra) => {
        expect(finish(ROOM({ x: 3, y: 1 }, extra)).payload.entrance).toEqual({ x: 3, y: 1 });
    });

    /** ⛔ MUTANT: an entrance on an exit falls back to the first floor cell. */
    it('also when that is an exit: the player steps off and on again to leave by it', () => {
        const { payload } = finish(ROOM({ x: 5, y: 1 }));
        expect(payload.entrance).toEqual({ x: 5, y: 1 });
        expect(reach(payload, payload.entrance).has('4,1')).toBe(true);
        expect(reach(payload, { x: 4, y: 1 }).has('5,1')).toBe(true);
    });
});

describe('Reset Player', () => {
    afterEach(() => vi.restoreAllMocks());

    /** ⛔ MUTANT: `component.tiles[0]` always. */
    it('goes back to the entrance the author set', () => {
        _testOnly_resetModuleState();
        const snapshot = () => ({ inventory: {}, checkedLocations: [] });
        vi.spyOn(stateManagerProxySingleton, 'getSnapshot').mockImplementation(snapshot);
        vi.spyOn(stateManagerProxySingleton, 'getLatestStateSnapshot').mockImplementation(snapshot);
        const panel = new MazeRoomUI(null, {});
        panel.rootElement = { focus() {}, querySelector: () => null };
        panel.render = () => {};
        const at = () => `${panel.state.player_pos.x},${panel.state.player_pos.y}`;
        panel.applyLoadedRegion({ region_id: 'r', world: deserializeMazeWorld(finish(ROOM({ x: 3, y: 1 })).payload) });
        expect(at()).toBe('3,1');
        panel._handleKeydown({ key: 'ArrowRight', preventDefault() {} });
        expect(at()).toBe('4,1');
        panel._onResetPlayerClick();
        expect(at()).toBe('3,1');
        panel.destroy();
    });
});
