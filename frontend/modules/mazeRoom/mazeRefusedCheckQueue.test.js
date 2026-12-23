// walker-refused-check: the Loops queue's block for a check ends when the walk is on the check's cell, whatever the app says of it
// (⚖ the maintainer 2026-12-22). Real LoopState, gameState module, panel, walker and event bus; the state manager is played here.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import * as gameStateModule from '../gameState/index.js';
import { getGameStateSingleton, _testOnly_resetGameStateSingleton } from '../gameState/singleton.js';
import { LoopState } from '../loops/loopState.js';
import { makeStubStateManager } from '../loops/testHarness.js';
import stateManagerProxySingleton from '../stateManager/stateManagerProxySingleton.js';
import { MazeRoomUI } from './mazeRoomUI.js';
import { substrateRegistryEntry as entry } from './mazeRoomLibrary.js';
import { _testOnly_resetModuleState } from './index.js';
import { moveEntry } from './mazeKeys.js';
import { createWorld, setTile, TILE_WALL } from './mazeRoomEngine.js';
const room = () => { const w = createWorld(9, 5, { entrance: { x: 1, y: 2 }, manaEnabled: true, exits: [{ exit_id: 'E', x: 8, y: 2, side: 'E', exitName: 'to B', targetRegion: 'B' }] });
    w.items.set('4,2', 'Gem');
    w.itemLocationNames = new Map([['4,2', 'Spot']]); return w; };
let gs, ls, p, worlds, receive, log, offs, ap, holds;
const bus = { publish: (e, d) => { eventBus.registerPublisher(e, 'test'); eventBus.publish(e, d, 'test'); },
    subscribe: (e, h) => { eventBus.subscribe(e, h, 'test'); offs.push([e, h]); }, unsubscribe: (e, h) => eventBus.unsubscribe(e, h, 'test') };
const pub = (m, n, f) => { centralRegistry.publicFunctions.get(m)?.delete(n); centralRegistry.registerPublicFunction(m, n, f); };
const snapshot = () => ({ inventory: {}, checkedLocations: [...ap.checked], locationReachability: Object.fromEntries(['loc', 'Spot'].map((n) => [n, ap.checked.includes(n) ? 'checked' : holds ? 'reachable' : 'unreachable'])) });
const check = (e, d) => { log.push(`${e} ${d.locationName} -> ${ap.checked.includes(d.locationName) ? 'already' : holds ? 'given' : 'refused'}`);
    if (holds && !ap.checked.includes(d.locationName)) ap.checked.push(d.locationName);
    Promise.resolve().then(() => bus.publish('stateManager:snapshotUpdated', { snapshot: snapshot() })); };
function move(d) { log.push(`${d.fromReset ? 'reset' : 'move'} >${d.targetRegion}`); const w = worlds[d.targetRegion]; if (w) p.applyLoadedRegion({ region_id: d.targetRegion, world: w, arrivedFrom: null }); receive['user:regionMove'](d); }
beforeEach(async () => {
    vi.useFakeTimers(); vi.stubGlobal('requestAnimationFrame', (f) => setTimeout(() => f(Date.now()), 16)); vi.stubGlobal('cancelAnimationFrame', clearTimeout);
    _testOnly_resetModuleState(); _testOnly_resetGameStateSingleton();
    [log, offs, receive, ap, holds] = [[], [], {}, { checked: [] }, false];
    vi.spyOn(stateManagerProxySingleton, 'pingWorker').mockImplementation(() => Promise.resolve());
    vi.spyOn(stateManagerProxySingleton, 'getSnapshot').mockImplementation(snapshot);
    vi.spyOn(stateManagerProxySingleton, 'getLatestStateSnapshot').mockImplementation(snapshot);
    substrateRegistry.clear(); substrateRegistry.register({ ...entry, getPlaybackController: () => p.getPlaybackController() });
    const noop = () => {};
    await gameStateModule.register({ registerDispatcherReceiver: (_m, e, f) => { receive[e] = f; }, registerEventBusPublisher: noop, registerPublicFunction: noop, registerDispatcherSender: noop, registerSettingsSchema: noop, registerEventBusSubscriberIntent: noop });
    await gameStateModule.initialize('gameState', 0, { getEventBus: () => bus, getDispatcher: () => ({ publishToNextModule: noop }) });
    gs = getGameStateSingleton(); worlds = { A: room(), B: room() };
    pub('procgenPlayer', 'getRegionInfo', (r) => (worlds[r] ? { substrate: 'maze', manaEnabled: true } : null)); pub('procgenPlayer', 'getResolvedStartRegion', () => 'A');
    ls = new LoopState();
    const dispatcher = { publish: (e, d) => { if (e === 'user:regionMove') move(d); if (/:locationCheck$/.test(e)) check(e, d); }, publishToNextModule: (_m, e, d) => { if (/:locationCheck$/.test(e)) check(`loops ${e}`, d); } };
    MazeRoomUI.moduleApis = { dispatcher };
    ls.setDependencies({ eventBus: bus, stateManager: { ...makeStubStateManager(), getLatestStateSnapshot: snapshot }, dispatcher, gameState: { getState: () => gs, getPath: () => gs.getPath(), getCurrentRegion: () => gs.getCurrentRegion(), getCurrentMana: () => gs.getCurrentMana(), getMaxMana: () => gs.getMaxMana(), refillMana: () => gs.refillMana(), getQueueEndRegion: () => gs.getLastRegionInPath() } });
    eventBus.registerPublisher('loops:substrateActionCompleted', 'mazeRoom'); eventBus.registerPublisher('playback:snapshotUpdated', 'mazeRoom');
    bus.subscribe('loops:substrateActionBegan', (d) => log.push(`began ${d.action.type}`)); bus.subscribe('loops:substrateActionCompleted', (d) => log.push(`answered ${d.completed}`));
    bus.subscribe('loopState:queueCompleted', (d) => log.push(`queue completed (${d.reason})`));
    bus.subscribe('loops:actionRefused', (d) => log.push(`refused by loops: ${d.reason}`));
    gs.setStartRegions(['A']); gs.setCurrentRegion('A'); gs.isLoopModeActive = true; gs.maxMana = gs.currentMana = 1e6;
    p = new MazeRoomUI(null, {}); p.render = noop;
});
afterEach(() => { ls.stopProcessing(); ls.stopTimeDrain(); p.destroy(); for (const [e, h] of offs) eventBus.unsubscribe(e, h, 'test'); MazeRoomUI.moduleApis = undefined; substrateRegistry.clear(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const enter = () => p.applyLoadedRegion({ region_id: 'A', world: worlds.A, arrivedFrom: null });
/** The queue: the check in A, then (unless `alone`) the way to B. Started, and run to its end. */
async function first({ alone = false } = {}) {
    enter();
    gs.addLocationCheck('Spot', 'A');
    if (!alone) gs.updatePath('B', 'to B', 'A');
    ls.setBlockMode('A', 1, 'bot');
    ls.startProcessing();
    await vi.advanceTimersByTimeAsync(30000);
}
async function again() {
    log.length = 0;
    bus.publish('stateManager:snapshotUpdated', { snapshot: snapshot() });
    ls.restartFromStart({ autoStart: true });
    await vi.advanceTimersByTimeAsync(30000);
}
const over = () => [ls.getProcessingState(), !!ls._delegatedAction, !!p._loopsDrivenAction, p._mazeQueue.length - p._mazeQueue.cursor];
const OVER = ['completed', false, false, 0];
const REST = ['answered true', 'began regionMove', 'move >B', 'queue completed (queueEnd)', 'answered true'];
const WALK = 'system:locationCheck Spot -> ', LOOPS = 'loops user:locationCheck Spot -> ';

describe('a queue block for a check', () => {
    it('refused: it ends as done and the queue goes on; in the next loop, its rule still false, the same, and the walk sends nothing', async () => {
        await first();
        expect([log, over()]).toEqual([['began locationCheck', `${WALK}refused`, `${LOOPS}refused`, ...REST], OVER]);
        await again();
        expect([log, over()]).toEqual([['reset >A', 'began locationCheck', `${LOOPS}refused`, ...REST], OVER]);
    });
    it('refused, and its rule holds in the next loop: given, once', async () => {
        await first();
        holds = true;
        await again();
        expect([log, over(), ap.checked]).toEqual([['reset >A', 'began locationCheck', `${WALK}given`, `${LOOPS}already`, ...REST], OVER, ['Spot']]);
    });
    it('given already, and the first of the queue in a new loop: it ends on the cell', async () => {
        holds = true;
        await first();
        expect(ap.checked).toEqual(['Spot']);
        await again();
        expect([log, over(), ap.checked]).toEqual([['reset >A', 'began locationCheck', `${LOOPS}already`, ...REST], OVER, ['Spot']]);
    });
    it('started with the player on the cell: it is done, and Loops tells the app', async () => {
        await first({ alone: true });
        expect([p.state.player_pos, over()]).toEqual([{ x: 4, y: 2 }, OVER]);
        log.length = 0;
        holds = true;
        bus.publish('stateManager:snapshotUpdated', { snapshot: snapshot() });
        ls.currentAction = ls.getActionQueue()[ls.currentActionIndex = 0];
        ls.isProcessing = true;
        ls._beginDelegatedAction();
        await vi.advanceTimersByTimeAsync(5000);
        expect([log, over(), ap.checked]).toEqual([['began locationCheck', `${LOOPS}given`, 'queue completed (queueEnd)', 'answered true'], OVER, ['Spot']]);
    });
    it('started on the cell while a walk by hand is under way: that walk ends, as under any block', async () => {
        await first({ alone: true });
        p._visualizer.walkToTile({ x: 7, y: 2 });
        p._visualizer.play(4);
        expect(p._visualizer.isWalking()).toBe(true);
        ls.currentAction = ls.getActionQueue()[ls.currentActionIndex = 0];
        ls.isProcessing = true;
        ls._beginDelegatedAction();
        await vi.advanceTimersByTimeAsync(5000);
        expect([over(), p.state.player_pos, p._visualizer.isWalking()]).toEqual([OVER, { x: 4, y: 2 }, false]);
    });
    it.each([['played back', false], ['played back at once', true]])('a recording over a refused check, %s: all its steps, the app told at each step onto it, as by hand', async (_n, instant) => {
        enter();
        const [E, W] = [moveEntry('E'), moveEntry('W')];
        let done = 0;
        const play = async (actions) => {
            expect(p._replaySavedActions(actions, { instant, onComplete: () => { done += 1; } })).not.toBe(false);
            await vi.advanceTimersByTimeAsync(5000);
        };
        await play([{ ...E, loops: 3 }, { ...E, loops: 2 }]);
        expect([p.state.player_pos, log, done]).toEqual([{ x: 6, y: 2 }, [`${WALK}refused`], 1]);
        await play([{ ...W, loops: 2 }]);
        holds = true;
        await play([W, E, W]);
        expect([p.state.player_pos, log, done]).toEqual([{ x: 3, y: 2 },
            [`${WALK}refused`, `${WALK}refused`, `${WALK}given`], 3]);
    });
    it('no way to the cell: it fails before it, as ever', async () => {
        for (const [x, y] of [[3, 2], [5, 2], [4, 1], [4, 3]]) setTile(worlds.A, x, y, TILE_WALL);
        await first();
        expect([log, p.state.player_pos, ls.isProcessing, !!p._loopsDrivenAction]).toEqual([['began locationCheck', 'answered false'], { x: 1, y: 2 }, false, false]);
    });
    it('a walk to somewhere else over a refused check ends there, not on the check', async () => {
        enter();
        gs.updatePath('B', 'to B', 'A');
        ls.setBlockMode('A', 1, 'bot');
        ls.startProcessing();
        await vi.advanceTimersByTimeAsync(30000);
        await again();
        expect([log, over()]).toEqual([['reset >A', 'began regionMove', 'move >B', 'queue completed (queueEnd)', 'answered true'], OVER]);
    });
});
