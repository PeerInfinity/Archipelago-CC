/**
 * ⛓ F5 lab-maze-mechanisms — **WHAT THE LAB'S MECHANISMS REMEMBER IN PLAY**, on the Maze Room panel itself (`MazeRoomUI`), not in a browser:
 * a button that stays down and a one-sided lock stay open during the visit, and start afresh on the next one and on Reset Player
 * (⚖ the maintainer 2026-12-17, 1f216e17 Q1). Reset Player is also the way out for a player such a button's arrow trap shut in.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import smp from '../stateManager/stateManagerProxySingleton.js';
import discoveryStateSingleton from '../discovery/singleton.js';
import './mazeRoomLibrary.js';
import { _testOnly_resetModuleState } from './index.js';
import { room } from './mazeDerivationStatus.fixture.js';
import { applyEditOp } from './mazeRoomEditor.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';
import { MazeRoomUI } from './mazeRoomUI.js';
import { serializeMazeLevel } from './procgenMaze.js';

/** A room made with the tools' ops, saved and loaded again. */
function made(rows, ops) {
    const w = deserializeMazeWorld(room(rows, {}));
    for (const op of ops) { const r = applyEditOp(w, op); expect(r.ok, r.description).toBe(true); }
    const back = deserializeMazeWorld(JSON.parse(JSON.stringify(serializeMazeLevel(w))));
    back.itemLocationNames ??= new Map();
    return back;
}

beforeEach(() => {
    vi.spyOn(smp, 'getLatestStateSnapshot').mockReturnValue({ inventory: { Shield: 1 } });
    _testOnly_resetModuleState();
    for (const k of ['discoveredRegions', 'discoveredLocations', 'discoveredExits']) discoveryStateSingleton[k].clear();
    discoveryStateSingleton.eventBus = { publish: () => {} };
});

function panelOn(world) {
    const panel = new MazeRoomUI(null, {});
    panel.render = () => {};
    panel.rootElement = { focus() {} };
    const enter = () => {
        panel.externalInventory = new Set(['Shield']);
        panel._adoptLoadedRegion({ region_id: 'R', world, arrivedFrom: null }, { skipRender: true });
    };
    const walk = (keys) => {
        panel.externalInventory = new Map([['Shield', 1]]); // ⛓ the panel refreshes it when a room is entered
        for (const key of keys) panel._handleKeydown({ key, shiftKey: false, preventDefault: () => {} });
    };
    return { panel, enter, walk };
}
const RIGHT = 'ArrowRight';

describe('each visit starts afresh', () => {
    it('a button that stays down and a lock: kept during the visit, gone on re-entry and on Reset Player', () => {
        const world = made(['#########', 'P.......X', '#########'], [
            { op: 'setMechButton', x: 2, y: 1, latch: true, signal: null }, { op: 'setSidedLock', x: 5, y: 1, side: 'W', item: 'Shield' },
        ]);
        const { panel, enter, walk } = panelOn(world);
        for (const leave of [enter, () => panel._onResetPlayerClick()]) {
            enter();
            expect(panel.state.latched).toEqual([]);
            walk([RIGHT, RIGHT, RIGHT, RIGHT]);
            expect(panel.state.latched).toEqual(['2,1', '5,1']);
            leave();
            expect(panel.state.latched).toEqual([]);
        }
        expect(panel.state.player_pos).toEqual(world.entrance);
    });

    it('Reset Player frees a player shut in by an arrow trap that a button that stays down set off', () => {
        const world = made(['#######', 'P.....#', '#######'], [
            { op: 'setMechButton', x: 3, y: 1, latch: true, signal: null },
            { op: 'setArrowTrap', x: 2, y: 0, id: null, signal: 'button_1_held', fires: 'while_active', lane: ['2,1'] },
        ]);
        const { panel, enter, walk } = panelOn(world);
        enter();
        walk([RIGHT, RIGHT, RIGHT, 'ArrowLeft']);
        expect(panel.state.player_pos).toEqual({ x: 3, y: 1 });
        expect(panel.state.latched).toEqual(['3,1']);
        panel._onResetPlayerClick();
        expect([panel.state.player_pos, panel.state.latched]).toEqual([world.entrance, []]);
        walk([RIGHT, RIGHT]);
        expect(panel.state.player_pos).toEqual({ x: 2, y: 1 });
    });
});
