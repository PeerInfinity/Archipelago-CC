// The hand-over of the panel's room to the walker, and the walks that start from where the player stands.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MazeRoomUI } from './mazeRoomUI.js';
import { _testOnly_resetModuleState } from './index.js';
import { createWorld } from './mazeRoomEngine.js';

const at = (s) => `${s.player_pos.x},${s.player_pos.y}`;

/** A 9x5 open room: entrance 1,2, exit 8,2, a block at 3,1. */
function room() {
    const w = createWorld(9, 5, {
        entrance: { x: 1, y: 2 },
        exits: [{ exit_id: 'E', x: 8, y: 2, side: 'E', exitName: 'to B', targetRegion: 'B' }],
    });
    w.blocks = new Map([['3,1', 'block']]);
    return w;
}

function panelIn(world, regionId = 'A') {
    const p = new MazeRoomUI(null, {});
    p.render = () => {};
    MazeRoomUI.moduleApis = { dispatcher: { publish: vi.fn() } };
    p.applyLoadedRegion({ region_id: regionId, world, arrivedFrom: null });
    p._visualizer._clock.start = () => {};
    return p;
}

beforeEach(() => { _testOnly_resetModuleState(); });
afterEach(() => { MazeRoomUI.moduleApis = undefined; vi.restoreAllMocks(); });

describe('the hand-over function', () => {
    it('carries every field of the state but turn and inventory, a field added later included, and the region', () => {
        const p = panelIn(room());
        const v = p._visualizer;
        Object.assign(p.state, {
            player_pos: { x: 4, y: 3 }, blocks: ['5,1'], facing: 'W', broken: ['7,1'], latched: ['5,3'], pullArmed: ['2,3'],
            blockKinds: { '5,1': 'awake' }, addedLater: { deep: ['x'] }, turn: 12, inventory: new Set(['panel only']),
        });
        p.currentRegionId = 'A2';
        v._state.turn = 5;
        const inventory = v._state.inventory;
        expect(p._giveRoomStateToWalker()).toBe(true);
        const { turn, inventory: held, ...given } = v._state;
        const { turn: _t, inventory: _i, ...panel } = p.state;
        expect(given).toEqual(panel);
        expect([turn, held === inventory, v.regionId]).toEqual([5, true, 'A2']);
    });

    it('copies: neither side sees what the other does next', () => {
        const p = panelIn(room());
        p.state.addedLater = { deep: ['x'] };
        p._giveRoomStateToWalker();
        const s = p._visualizer._state;
        s.player_pos.x = 7;
        s.blocks.push('6,1');
        s.addedLater.deep.push('y');
        expect([at(p.state), p.state.blocks, p.state.addedLater]).toEqual(['1,2', ['3,1'], { deep: ['x'] }]);
    });

    it('reports nothing, and leaves the plan, the target, the log and the clock alone', () => {
        const p = panelIn(room());
        const v = p._visualizer;
        v.walkToTile({ x: 6, y: 2 });
        v.step();
        const before = { target: v._target, plan: v._plan, idx: v._planIdx, log: v._log.length, turn: p._lastVisualizerTurn };
        const heard = vi.spyOn(p, '_onVisualizerChange');
        p.state.player_pos = { x: 4, y: 3 };
        expect(p._giveRoomStateToWalker()).toBe(true);
        expect(heard).not.toHaveBeenCalled();
        expect({ target: v._target, plan: v._plan, idx: v._planIdx, log: v._log.length, turn: p._lastVisualizerTurn }).toEqual(before);
        expect(at(p.state)).toBe('4,3');
    });

    it('does nothing, and says so, on another world object or without a state or walker', () => {
        const p = panelIn(room());
        const v = p._visualizer;
        const state = v._state;
        p.world = room();
        p.state.player_pos = { x: 4, y: 3 };
        expect(p._giveRoomStateToWalker()).toBe(false);
        expect(v._state).toBe(state);
        expect(at(v._state)).toBe('1,2');
        p.state = null;
        expect(p._giveRoomStateToWalker()).toBe(false);
        p._visualizer = null;
        expect(p._giveRoomStateToWalker()).toBe(false);
    });
});
