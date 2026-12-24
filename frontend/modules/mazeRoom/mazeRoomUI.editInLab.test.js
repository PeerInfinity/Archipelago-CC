/**
 * "Edit in Maze Lab ▸" in the Maze Room panel (S5 maze-panel-edit-in-lab, ⚖ the maintainer 2026-12-23): what the panel says
 * after the press and after CLOSE, when it comes to the front, and when the Verifier is empty again. The door is played
 * here (`mazeLoadedRoomDoor.test.js` has the real one); its sentences are the real ones.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const door = vi.hoisted(() => ({ answer: null, onDone: null }));
vi.mock('./mazeLoadedRoomDoor.js', async (importOriginal) => ({
    ...await importOriginal(),
    pressEditInLab: async (_panel, { onDone }) => { door.onDone = onDone; return door.answer; },
}));
const { default: eventBus } = await import('../../app/core/eventBus.js');
const { centralRegistry } = await import('../../app/core/centralRegistry.js');
const { MazeRoomUI } = await import('./mazeRoomUI.js');
const { _testOnly_resetModuleState } = await import('./index.js');
const { createWorld } = await import('./mazeRoomEngine.js');
const { CHECK_KEEPS_ITEM_TEXT, VIEW_ONLY_ROOM_TEXT, changedText, openInLabText, otherWorldText, unchangedText } = await import('./mazeLoadedRoomDoor.js');

const room = () => createWorld(5, 3, { entrance: { x: 1, y: 1 }, exits: [{ exit_id: 'E', x: 4, y: 1, side: 'E', exitName: 'to B', targetRegion: 'B' }] });
let p, front;
const onFront = (d) => front.push(d.panelId);
const enter = (region, world) => p.applyLoadedRegion({ region_id: region, world, arrivedFrom: null });
const press = async (answer) => { door.answer = answer; await p._editInLab(); };

beforeEach(() => {
    _testOnly_resetModuleState();
    front = [];
    for (const [event, module] of [['ui:activatePanel', 'mazeRoom'], ['stateManager:rawJsonDataLoaded', 'stateManager']]) eventBus.registerPublisher(event, module);
    eventBus.subscribe('ui:activatePanel', onFront, 'test');
    p = new MazeRoomUI(null, {});
    p.render = vi.fn();
    enter('A', room());
});
afterEach(() => {
    eventBus.unsubscribe('ui:activatePanel', onFront, 'test');
    centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getWarehouse');
    p.destroy();
});

describe('the line under the button', () => {
    it.each([['open', { ok: true, text: openInLabText('A') }, openInLabText('A')], ['only shown', { ok: true, text: VIEW_ONLY_ROOM_TEXT }, VIEW_ONLY_ROOM_TEXT],
        ['not opened', { ok: false, why: 'the reason' }, 'the reason']])('the press, %s', async (_what, answer, says) => {
        await press(answer);
        expect([p._labText, front]).toEqual([says, []]);
        expect(p.render).toHaveBeenCalled();
    });

    it.each([
        ['with a change: the panel comes to the front', { ok: true, regionId: 'A', changed: true }, changedText('A'), ['mazeRoomPanel']],
        ['without one', { ok: true, regionId: 'A', changed: false }, unchangedText('A'), []],
        ['without one, but with something to say: the panel comes to the front', { ok: true, regionId: 'A', changed: false, says: [CHECK_KEEPS_ITEM_TEXT] }, CHECK_KEEPS_ITEM_TEXT, ['mazeRoomPanel']],
        ['another world was loaded', { ok: false, regionId: 'A', why: otherWorldText('A') }, otherWorldText('A'), []],
    ])('CLOSE, %s', async (_what, done, says, comes) => {
        await press({ ok: true, text: openInLabText('A') });
        p.render.mockClear();
        door.onDone(done);
        expect([p._labText, front, p.render.mock.calls.length > 0]).toEqual([says, comes, true]);
    });

    it('stays when the player walks into another room, and goes when a world is loaded', async () => {
        await press({ ok: true, text: openInLabText('A') });
        door.onDone({ ok: true, regionId: 'A', changed: true });
        enter('B', room());
        expect(p._labText).toBe(changedText('A'));
        eventBus.publish('stateManager:rawJsonDataLoaded', { rawJsonData: {}, selectedPlayerInfo: { playerId: '1' } }, 'stateManager');
        expect(p._labText).toBe('');
    });

    it('"This room comes from a Seedling level…" names no room, so it stays for this room only', async () => {
        const seedling = p.world;
        await press({ ok: true, text: VIEW_ONLY_ROOM_TEXT });
        enter('another region of the same room', seedling);
        expect(p._labText).toBe(VIEW_ONLY_ROOM_TEXT);
        enter('B', room());
        expect(p._labText).toBe('');
    });
});

describe('the Verifier', () => {
    it('runs by itself when a change comes in, stays for the same room, and is empty in another one', () => {
        const world = p.world;
        expect(p._verifierResult).toBeNull();
        p.adoptRoomFromLab(world, structuredClone(world));
        const result = p._verifierResult;
        expect(result.exits.length).toBe(1);
        enter('A', world);
        expect(p._verifierResult).toBe(result);
        enter('B', room());
        expect(p._verifierResult).toBeNull();
    });

    it('a change to a room the player has left leaves it empty', () => {
        const left = p.world;
        enter('B', room());
        p.adoptRoomFromLab(left, structuredClone(left));
        expect(p._verifierResult).toBeNull();
    });
});

it('holdsLoadedWorld: only a room object the loaded world still has', () => {
    const [mine, old] = [room(), room()];
    centralRegistry.registerPublicFunction('procgenPlayer', 'getWarehouse', () => ({ regions: new Map([['A', { world: mine }]]) }));
    expect([p.holdsLoadedWorld(mine), p.holdsLoadedWorld(old)]).toEqual([true, false]);
});
