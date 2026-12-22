/**
 * A replayed recording leaves its room only from where the player can step onto the recorded exit, or stands on it; else it
 * stops there and says so (⚖ the maintainer 2026-12-22). The real panel; the queue around it is in mazeQueueWalkClick.test.js.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MazeRoomUI } from './mazeRoomUI.js';
import { _testOnly_resetModuleState } from './index.js';
import { createState, createWorld, TILE_WALL, setTile } from './mazeRoomEngine.js';
import { moveEntry, waitEntry } from './mazeKeys.js';
import { wayOntoExit } from './mazeQueueExecutor.js';

const APART = 'Replay stopped at the exit: the player isn\'t next to "out".';
const BLOCKED = 'Replay stopped at the exit: "out" is blocked.';
const EXIT = { exit_id: 'x', x: 4, y: 1, side: 'E', exitName: 'out', targetRegion: 'B' };
const LOCK = { lock: { id: 'lock', name: 'lock', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'Key' } } } };
/** A 5x3 open room, in at 1,1, out at 4,1; `change` alters it. */
function room(change = () => {}) {
    const w = createWorld(5, 3, { entrance: { x: 1, y: 1 }, exits: [{ ...EXIT }] });
    change(w);
    return w;
}
const lockAt = (cell) => (w) => { w.obstacleLib = LOCK; w.obstacles.set(cell, 'lock'); };
/** Up and down between 3,1 and 4,1: at an odd turn it is on the exit's cell. */
const hazard = (phase) => ({ shape: 'linear', tiles: [{ x: 3, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 1 }], cycleLength: 4, phase });

let panel, moves, done;
function enter(world) {
    MazeRoomUI.setModuleApis({ dispatcher: { publish: (e, d) => { if (e === 'user:regionMove') moves.push(`${d.sourceRegion}>${d.targetRegion}`); } } });
    panel = new MazeRoomUI(null, {});
    panel.render = () => {};
    panel.applyLoadedRegion({ region_id: 'A', world, arrivedFrom: null });
    panel.externalInventory = new Map();
}
/** The replay, run to its end. */
function replay(actions, { instant = false, departureExitId = 'x' } = {}) {
    expect(panel._replaySavedActions(actions, { onComplete: done, departureExitId, instant })).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(panel._replayDriver).toBeNull();
}
const outcome = () => [moves, done.mock.calls.length, panel.message.startsWith('Replay stopped') ? panel.message : null];
const LEFT = [['A>B'], 1, null];

beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    _testOnly_resetModuleState();
    moves = [];
    done = vi.fn();
});
afterEach(() => { panel?.destroy(); panel = null; MazeRoomUI.moduleApis = undefined; vi.useRealTimers(); vi.restoreAllMocks(); });

describe.each([['ticked', false], ['instant', true]])('a replay, %s', (_name, instant) => {
    it('ends beside its exit: leaves, once', () => {
        enter(room());
        replay([moveEntry('E'), moveEntry('E')], { instant });
        expect(outcome()).toEqual(LEFT);
    });
    it('ends elsewhere: stays, says so, and is not complete', () => {
        enter(room());
        replay([moveEntry('E')], { instant });
        expect(outcome()).toEqual([[], 0, APART]);
        expect(panel.state.player_pos).toEqual({ x: 2, y: 1 });
        expect(panel._queueRefusal).toBeNull(); // one sentence, not two
    });
    it('ends cornerwise to its exit: that is not next to it', () => {
        enter(room());
        replay([moveEntry('E'), moveEntry('E'), moveEntry('N')], { instant });
        expect(outcome()).toEqual([[], 0, APART]);
    });
    it('ends beside its exit, which is locked: stays, and leaves with the key', () => {
        enter(room(lockAt('4,1')));
        replay([moveEntry('E'), moveEntry('E')], { instant });
        expect(outcome()).toEqual([[], 0, BLOCKED]);
        panel.message = '';
        panel.externalInventory = new Map([['Key', 1]]);
        replay([waitEntry()], { instant });
        expect(outcome()).toEqual(LEFT);
    });
    it('ends beside its exit with a hazard on its way there: stays', () => {
        enter(room((w) => { w.hazards = [hazard(0)]; }));
        replay([moveEntry('E'), moveEntry('S'), moveEntry('E'), moveEntry('N'), waitEntry()], { instant }); // 5 turns: it goes to the exit next
        expect(outcome()).toEqual([[], 0, BLOCKED]);
    });
    it('has no steps: leaves from beside the exit and from on it, and stops elsewhere', () => {
        for (const [entrance, want] of [[{ x: 3, y: 1 }, LEFT], [{ x: 4, y: 1 }, LEFT], [{ x: 2, y: 1 }, [[], 0, APART]]]) {
            [moves, done] = [[], vi.fn()];
            enter(room((w) => { w.entrance = entrance; }));
            replay([], { instant });
            expect(outcome()).toEqual(want);
        }
    });
    it('was refused before, and stops at the exit now: only this stop is shown', () => {
        enter(room((w) => setTile(w, 1, 0, TILE_WALL)));
        replay([moveEntry('N')], { instant });
        expect(panel._queueRefusal).toContain('blocked: wall');
        replay([], { instant }); // a step would clear it
        expect([panel.message, panel._queueRefusal]).toEqual([APART, null]);
    });
    it.each([['no such exit, the player beside where it was', 'back', 3], ['an exit of the same id, the player on it', 'x', 1]])('a step took the player to another room, with %s: the first room\'s exit counts', (_n, id, x) => {
        const other = room((w) => { w.entrance = { x, y: 1 }; w.exits = new Map([[id, { exit_id: id, x: 1, y: 1, side: 'W', exitName: 'back', targetRegion: 'A' }]]); });
        enter(room((w) => w.exits.set('y', { exit_id: 'y', x: 1, y: 0, side: 'N', exitName: 'shut before', targetRegion: 'C' })));
        const { publish } = panel.apis.dispatcher;
        panel.apis.dispatcher.publish = (event, data) => {
            publish(event, data);
            if (event === 'user:regionMove' && data.targetRegion === 'C') panel.applyLoadedRegion({ region_id: 'C', world: other, arrivedFrom: null });
        };
        replay([moveEntry('N'), moveEntry('E'), moveEntry('E')], { instant });
        // the load ends a ticked replay without a word, as before
        expect([outcome(), panel.currentRegionId]).toEqual([[['A>C'], 0, instant ? APART : null], 'C']);
    });
    it('names an exit this room has not: as before, nobody moves and it counts as done', () => {
        enter(room());
        replay([moveEntry('E')], { instant, departureExitId: 'elsewhere' });
        expect(outcome()).toEqual([[], 1, null]);
    });
});

it('stopped, the player goes out by hand', () => {
    enter(room());
    replay([moveEntry('E')]);
    for (const key of ['ArrowRight', 'ArrowRight']) panel._handleKeydown({ key, preventDefault() {} });
    expect(moves).toEqual(['A>B']);
});

describe('wayOntoExit', () => {
    const ask = (world, at, inventory = new Map()) => {
        const state = { ...createState(world), player_pos: at }, before = structuredClone([state, world.hazards ?? null]);
        const { way, entry } = wayOntoExit(world, state, world.exits.get('x'), { inventoryOverride: inventory });
        expect([state, world.hazards ?? null]).toEqual(before); // asking changes nothing
        return entry ? `${way} ${entry.actionId}` : way;
    };
    it('answers by the engine\'s own step from every cell of the room', () => {
        const w = room((r) => setTile(r, 4, 0, TILE_WALL));
        const all = Object.fromEntries([[1, 1], [2, 1], [3, 0], [3, 1], [4, 1], [4, 2], [3, 2]].map(([x, y]) => [`${x},${y}`, ask(w, { x, y })]));
        expect(all).toEqual({ '1,1': 'apart', '2,1': 'apart', '3,0': 'apart', '3,1': 'leaves E', '4,1': 'on', '4,2': 'leaves N', '3,2': 'apart' });
    });
    it('a lock on the exit, and its key', () => {
        const w = room(lockAt('4,1'));
        expect([ask(w, { x: 3, y: 1 }), ask(w, { x: 3, y: 1 }, new Map([['Key', 1]]))]).toEqual(['blocked', 'leaves E']);
    });
    it('a hazard counts from the turn it stands at', () => {
        expect([0, 1, 2, 3].map((phase) => ask(room((w) => { w.hazards = [hazard(phase)]; }), { x: 3, y: 1 }))).toEqual(['leaves E', 'blocked', 'leaves E', 'leaves E']);
    });
    it('another exit beside the player is not the recorded one', () => {
        const w = room((r) => r.exits.set('y', { exit_id: 'y', x: 0, y: 1, exitName: 'other', targetRegion: 'C' }));
        expect(ask(w, { x: 1, y: 1 })).toBe('apart');
    });
});
