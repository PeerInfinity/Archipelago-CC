// A room loaded again under a walk of the Loops queue, with the REAL LoopState, panel, walker and event bus: the queue is answered once.
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { installRafShim, uninstallRafShim, makeWired } from '../loops/testHarness.js';
import eventBus from '../../app/core/eventBus.js';
import { createGameStateSingleton, _testOnly_resetGameStateSingleton } from '../gameState/singleton.js';
import { MazeRoomUI } from './mazeRoomUI.js';
import { _testOnly_resetModuleState } from './index.js';
import { createWorld } from './mazeRoomEngine.js';

beforeAll(installRafShim);
afterAll(uninstallRafShim);

let panel, loops, answers, unsubs;
const TO_B = () => ({ type: 'regionMove', sourceRegion: 'A', destinationRegion: 'B' });
const at = () => `${panel.state.player_pos.x},${panel.state.player_pos.y}`;
const load = (arrivedFrom = null) => panel.applyLoadedRegion({ region_id: 'A', world: panel.world, arrivedFrom });
/** Loops hands `action` to the panel by its own code. */
const begin = (action) => { loops.currentAction = action; loops.isProcessing = true; loops._beginDelegatedAction(); };

beforeEach(() => {
    vi.useFakeTimers();
    _testOnly_resetModuleState();
    _testOnly_resetGameStateSingleton();
    const gs = createGameStateSingleton({ subscribe: () => () => {}, unsubscribe: () => {}, publish: (e, d) => eventBus.publish(e, d, 'gameState') });
    gs.setCurrentRegion('A');
    loops = makeWired({ startRegion: 'A' }).loopState;
    loops._gs = () => gs; // the panel's own: a new loop is told on the bus they share
    loops.eventBus = { publish: (e, d) => eventBus.publish(e, d, 'loops'), subscribe: () => () => {} };
    answers = [];
    const events = { 'gameState:loopReset': 'gameState', 'loops:substrateActionBegan': 'loops', 'loopState:loopReset': 'loops', 'loops:substrateActionCompleted': 'mazeRoom' };
    for (const [event, module] of Object.entries(events)) eventBus.registerPublisher(event, module);
    const answered = (d) => { answers.push([d.completed, !!loops._delegatedAction]); loops._handleSubstrateActionCompleted(d); };
    eventBus.subscribe('loops:substrateActionCompleted', answered, 'loops');
    unsubs = () => eventBus.unsubscribe('loops:substrateActionCompleted', answered, 'loops');
    MazeRoomUI.moduleApis = { dispatcher: { publish: vi.fn() } };
    panel = new MazeRoomUI(null, {});
    panel.render = () => {};
    panel.applyLoadedRegion({
        region_id: 'A',
        world: createWorld(9, 5, { entrance: { x: 1, y: 2 }, exits: [{ exit_id: 'E', x: 8, y: 2, side: 'E', exitName: 'to B', targetRegion: 'B' }] }),
        arrivedFrom: null,
    });
});
afterEach(() => { unsubs(); panel.destroy(); MazeRoomUI.moduleApis = undefined; vi.useRealTimers(); vi.restoreAllMocks(); });

describe('the room loaded again under a walk of the real Loops queue', () => {
    it.each([['at the entrance', null], ['at the very door it walks to', { exit_id: 'E' }]])('%s: Loops is answered once, stops, and starts nothing', (_n, arrivedFrom) => {
        begin(TO_B());
        vi.advanceTimersByTime(700);
        expect(at()).not.toBe('1,2');
        const began = vi.spyOn(panel, '_onLoopsSubstrateActionBegan');
        load(arrivedFrom);
        load(arrivedFrom);
        vi.advanceTimersByTime(20000);
        expect(answers).toEqual([[false, true]]);
        expect([loops.isProcessing, loops._delegatedAction, began.mock.calls.length]).toEqual([false, null, 0]);
        expect(at()).toBe(arrivedFrom ? '8,2' : '1,2');
    });

    it('a new loop first, then the load: no walk, and no answer reaches the new queue; its own action is answered once', () => {
        begin(TO_B());
        vi.advanceTimersByTime(700);
        loops._resetLoop();
        const next = TO_B();
        loops._delegatedAction = next; // the new queue already waits for an answer
        load();
        vi.advanceTimersByTime(20000);
        expect([answers, loops._delegatedAction === next, at(), panel._visualizer.isRunning()]).toEqual([[], true, '1,2', false]);
        begin(next);
        vi.advanceTimersByTime(20000);
        expect(answers).toEqual([[true, true]]);
    });

    it('the load first, then the new loop, then another load: still the one answer', () => {
        begin(TO_B());
        vi.advanceTimersByTime(700);
        load();
        loops._resetLoop();
        const next = TO_B();
        loops._delegatedAction = next;
        load();
        vi.advanceTimersByTime(20000);
        expect([answers, loops._delegatedAction === next, at()]).toEqual([[[false, true]], true, '1,2']);
    });
});
