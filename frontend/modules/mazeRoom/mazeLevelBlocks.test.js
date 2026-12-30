/**
 * LEVEL BLOCKS in play (⚖ the maintainer 2026-12-22, 9cbb9f2b, 6ade309b): a maze level of two parts is one block of the Loops queue.
 * Real LoopState, gate, gameState module, maze panel and walker on one bus; procgenPlayer is played by `move`. The world: C, the
 * level L with its parts A (west) and A2 (east, the chest), B, D. What a queue's blocks are: `loops/levelBlocks.test.js`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import * as gameStateModule from '../gameState/index.js';
import { getGameStateSingleton, _testOnly_resetGameStateSingleton } from '../gameState/singleton.js';
import { CostDataManager } from '../loops/costDataManager.js';
import { LoopState } from '../loops/loopState.js';
import { _testOnly_clearAll, getSavedQueues, saveQueue } from '../loops/savedQueueStore.js';
import { makeStubStateManager } from '../loops/testHarness.js';
import { MazeRoomUI } from './mazeRoomUI.js';
import { substrateRegistryEntry as mazeProcgenEntry } from './mazeRoomLibrary.js';
import { _testOnly_resetModuleState } from './index.js';
import { moveEntry } from './mazeKeys.js';
import { createWorld, SHARED_WORLD_ALPHABET, TILE_WALL } from './mazeRoomEngine.js';

/** A 9x5 open room, entrance 1,2. `exits`: exit id to `[x, y, the region behind it]`. */
const room = (exits, more = {}) => Object.assign(createWorld(9, 5, { entrance: { x: 1, y: 2 }, manaEnabled: true,
    exits: Object.entries(exits).map(([id, [x, y, to]]) => ({ exit_id: id, x, y, side: 'E', exitName: `to ${to}`, targetRegion: to })) }), more);
const EXITS_OF_A = { E: [8, 2, 'B'], S: [1, 4, 'C'] };
/** One level world of two regions: A is its west part, A2 its east part. */
const level = () => room(EXITS_OF_A, { sharedWorld: { regions: ['A', 'A2'], links: { 'A>A2': 'to A2', 'A2>A': 'to A' },
    rows: Array(5).fill([0, 0, 0, 0, 0, 1, 1, 1, 1].map((r) => SHARED_WORLD_ALPHABET[r]).join('')) } });

let gs, ls, p, worlds, receive, log, offs, made;
const bus = {
    publish: (event, data) => { eventBus.registerPublisher(event, 'test'); eventBus.publish(event, data, 'test'); },
    subscribe: (event, handler) => { eventBus.subscribe(event, handler, 'test'); offs.push([event, handler]); },
    unsubscribe: (event, handler) => eventBus.unsubscribe(event, handler, 'test'),
};
const publicFunction = (module, name, fn) => { centralRegistry.publicFunctions.get(module)?.delete(name); centralRegistry.registerPublicFunction(module, name, fn); };

/** One `user:regionMove`, as the app plays it. */
function move(data) {
    const { sourceRegion, targetRegion } = data;
    const verdict = ls.evaluateActionGate({ kind: 'move', regionName: sourceRegion, data });
    log.push(`${data.fromLoop ? 'walk' : data.fromReset ? 'reset' : 'click'} ${sourceRegion}>${targetRegion}${verdict.allowed ? '' : ` refused: ${verdict.reason}`}`);
    if (!verdict.allowed) return;
    const world = worlds[targetRegion];
    const sameWorld = !data.fromReset && world === worlds[sourceRegion] && targetRegion !== sourceRegion;
    if (world) p.applyLoadedRegion({ region_id: targetRegion, world, arrivedFrom: null, ...(sameWorld ? { sameWorld } : {}) });
    receive['user:regionMove'](data);
}
function check({ locationName, regionName }) {
    log.push(`check ${locationName}@${regionName}`);
    made.add(locationName);
    ls.noteLocationChecked(locationName);
    ls._handleBotWake_locationCheck(locationName);
}

beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (f) => setTimeout(() => f(Date.now()), 16));
    vi.stubGlobal('cancelAnimationFrame', clearTimeout);
    _testOnly_resetModuleState();
    _testOnly_resetGameStateSingleton();
    [log, offs, receive] = [[], [], {}];
    substrateRegistry.clear();
    substrateRegistry.register({ ...mazeProcgenEntry, getPlaybackController: () => p.getPlaybackController() });
    const noop = () => {};
    await gameStateModule.register({ registerDispatcherReceiver: (_m, event, fn) => { receive[event] = fn; }, registerEventBusPublisher: noop,
        registerPublicFunction: noop, registerDispatcherSender: noop, registerSettingsSchema: noop, registerEventBusSubscriberIntent: noop });
    await gameStateModule.initialize('gameState', 0, { getEventBus: () => bus, getDispatcher: () => ({ publishToNextModule: noop }) });
    gs = getGameStateSingleton();
    const L = level();
    worlds = { A: L, A2: L, B: room({ E: [8, 2, 'D'] }), C: room({ W: [8, 2, 'A'] }), D: room({ W: [8, 2, 'B'] }) };
    for (const w of Object.values(worlds)) Object.assign(w, { manaEnabled: true, longestShortestPath: 8 });
    L.itemLocationNames = new Map([['6,2', 'chest']]);
    L.items.set('6,2', 'gem');
    publicFunction('procgenPlayer', 'getRegionInfo', (r) => (worlds[r] ? { substrate: 'maze', manaEnabled: true } : null));
    publicFunction('procgenPlayer', 'getResolvedStartRegion', () => 'C');
    ls = new LoopState();
    const dispatcher = { publish: (event, data) => { if (event === 'user:regionMove') move(data); else if (/locationCheck$/.test(event)) check(data); }, publishToNextModule: noop };
    MazeRoomUI.moduleApis = { dispatcher };
    ls.setDependencies({ eventBus: bus, stateManager: makeStubStateManager(), dispatcher, gameState: { getState: () => gs, getPath: () => gs.getPath(),
        getCurrentRegion: () => gs.getCurrentRegion(), getCurrentMana: () => gs.getCurrentMana(), getMaxMana: () => gs.getMaxMana(),
        refillMana: () => gs.refillMana(), getQueueEndRegion: () => gs.getLastRegionInPath() } });
    eventBus.registerPublisher('loops:substrateActionCompleted', 'mazeRoom');
    bus.subscribe('loops:substrateActionBegan', (d) => log.push(`handed over ${d.action.sourceRegion}`));
    bus.subscribe('loops:substrateActionCompleted', (d) => log.push(`answered ${d.completed}`));
    bus.subscribe('loopState:queueLeftPlan', (d) => log.push(`paused: ${d.reason}, ${d.actualRegion} for ${d.expectedRegion}`));
    gs.setStartRegions(['C']);
    gs.setCurrentRegion('C');
    gs.isLoopModeActive = true;
    gs.setQueueStartRule({ inner: (e) => ls.isInnerMove(e), levels: () => ls.levels() }); // as loops/index.js: no moves between parts
    gs.maxMana = gs.currentMana = 1e6;
    p = new MazeRoomUI(null, {});
    p.render = noop;
    p.externalInventory = new Set();
    p._isLoopModeActive = true;
    made = new Set();
    ls.stateManager.getStaticData = () => ({ regions: new Map(), locations: new Map([['chest', { parent_region: 'A2' }]]) });
    ls.stateManager.getLatestStateSnapshot = () => ({ inventory: {}, checkedLocations: [...made] });
    publicFunction('loops', 'gateSubstrateAction', (q) => ls.evaluateActionGate(q).allowed);
    publicFunction('loops', 'livePlayRegion', () => ls.livePlayRegion());
    publicFunction('loops', 'getLoopState', () => ls);
    const costs = new CostDataManager(bus);
    costs.setCostData({ regions: { L: { moveCost: 80 }, A: { moveCost: 30 }, A2: { moveCost: 60 }, B: { moveCost: 7 }, C: { moveCost: 7 } }, locations: { chest: 11 } });
    publicFunction('loops', 'getCostDataManager', () => costs);
    ls.setCostDataManager(costs);
    const sidecars = Object.fromEntries(Object.keys(worlds).map((r) => [r, { substrate: 'maze', ...(r[0] === 'A' ? { shared_world: 'L' } : {}) }]));
    bus.publish('stateManager:rawJsonDataLoaded', { rawJsonData: { preset_sidecars: { 1: sidecars } }, selectedPlayerInfo: { playerId: '1' } });
});
afterEach(() => {
    ls.stopProcessing();
    ls.stopTimeDrain();
    p.destroy();
    for (const [event, handler] of offs) eventBus.unsubscribe(event, handler, 'test');
    MazeRoomUI.moduleApis = undefined;
    substrateRegistry.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    for (const name of ['gateSubstrateAction', 'livePlayRegion', 'getLoopState', 'getCostDataManager']) centralRegistry.publicFunctions.get('loops')?.delete(name);
    vi.restoreAllMocks();
});

const run = (ms) => vi.advanceTimersByTime(ms);
const keys = (name, n) => { for (let i = 0; i < n; i++) p._handleKeydown({ key: name, preventDefault() {} }); };
const east = (n) => keys('ArrowRight', n);
const west = (n) => keys('ArrowLeft', n);
/** The queue C → A → …; `[from, to]` hops, `check` for a check of the chest in A2. C and B by hand, the level in `mode`. */
function queue(mode, ...hops) {
    p.applyLoadedRegion({ region_id: 'C', world: worlds.C, arrivedFrom: null });
    for (const hop of [['C', 'A'], ...hops]) {
        if (hop === 'check') gs.addLocationCheck('chest', 'A2');
        else gs.updatePath(hop[1], `to ${hop[1]}`, hop[0]);
    }
    for (const n of [1, 2]) ls.setBlockMode('L', n, mode);
    for (const r of ['B', 'C']) ls.setBlockMode(r, 1, 'manual');
}
/** Start, and walk out of C into the level's part A. */
function intoTheLevel() {
    ls.startProcessing();
    run(300);
    east(7);
    run(300);
    expect([gs.getCurrentRegion(), p.currentRegionId]).toEqual(['A', 'A']);
    log.length = 0;
}
const spent = () => Math.round((1e6 - gs.currentMana) * 100) / 100;
const done = () => ls.getActionQueue().map((a) => (a.completed ? 1 : 0)).join('');
const FULL = [['A', 'A2'], ['A2', 'B'], ['B', 'D']];
const TILE = 80 / 8;

describe('a level played by hand is one block', () => {
    it('over the line and out: the line is no step of the queue, and the queue goes on with the way out', () => {
        queue('manual', ...FULL);
        intoTheLevel();
        expect(ls.livePlayRegion()).toBe('A');
        east(4);
        run(300);
        expect([done(), ls.livePlayRegion(), ls._offQueue !== null]).toEqual(['100', 'A2', false]);
        east(3);
        run(300);
        expect([done(), gs.getCurrentRegion(), ls._offQueue !== null]).toEqual(['110', 'B', false]);
        expect(ls.getActionQueue().length).toBe(3); // nothing was added for the line
    });

    it('over the line and back and over again: the same block, no pause', () => {
        queue('manual', ...FULL);
        intoTheLevel();
        east(4);
        west(2);
        expect([gs.getCurrentRegion(), ls.livePlayRegion(), ls._offQueue !== null]).toEqual(['A', 'A', false]);
        east(5);
        run(300);
        expect([done(), gs.getCurrentRegion()]).toEqual(['110', 'B']);
        expect(log.filter((l) => /paused|refused/.test(l))).toEqual([]);
    });

    it('a check of the other part, queued while the player stands in this one, is made there', () => {
        queue('manual', 'check', ['A2', 'B']);
        intoTheLevel();
        expect(ls.livePlayRegion()).toBe('A');
        east(7);
        run(300);
        expect([done(), gs.getCurrentRegion()]).toEqual(['111', 'B']);
        expect(log).toContain('check chest@A2');
    });

    it('another way out than planned, and no later entry fits: the player plays on by hand', () => {
        queue('manual', ...FULL);
        intoTheLevel();
        keys('ArrowDown', 2);
        run(300);
        expect([gs.getCurrentRegion(), ls._offQueue !== null]).toEqual(['C', true]);
        expect(log).toContain('paused: manualWrongRegion, C for B');
    });

    it('left and entered again: a second block with a mode of its own', () => {
        queue('manual', ['A', 'C'], ['C', 'A'], ['A', 'A2'], ['A2', 'B']);
        ls.setBlockMode('L', 2, 'record');
        intoTheLevel();
        expect(ls.handPlay()).toBe('manual');
        keys('ArrowDown', 2);
        run(300);
        east(7);
        run(300);
        expect([gs.getCurrentRegion(), ls.handPlay()]).toEqual(['A', 'record']);
    });

    it('the gate names the level, and lets a click in any part of it through', () => {
        queue('manual', ...FULL);
        intoTheLevel();
        const ask = (regionName) => ls.evaluateActionGate({ kind: 'location', regionName, data: {} });
        expect([ask('A').allowed, ask('A2').allowed]).toEqual([true, true]);
        expect(ask('B')).toEqual({ allowed: false, reason: 'wrongRegion', expectedRegion: 'L' });
    });
});

describe('what a walk over the line costs where the maze charges', () => {
    it('every cell of the level at the level\'s price, the step over the line too, and the check at its own; all XP is the level\'s', () => {
        queue('manual', ...FULL);
        intoTheLevel();
        const before = spent();
        east(7);
        run(300);
        expect(spent() - before).toBeCloseTo(6 * TILE + 11, 1); // seven steps, one of them the check's
        expect([...gs.regionXP.keys()].filter((r) => gs.regionXP.get(r).xp > 0).sort()).toEqual(['C', 'L']);
    });
});

describe('the numbers of a saved queue of a level', () => {
    const entry = () => getSavedQueues(ls._rulesHash(), 'L', 'maze').at(-1) ?? null;
    const net = () => entry()?.annotations?.mana?.net;
    /** The queue plays it once more, from the start. @returns {number} what the pool lost in the level */
    const again = (...hops) => {
        saveQueue(ls._rulesHash(), { ...entry(), annotations: null });
        expect(net()).toBeUndefined();
        ls.stopProcessing();
        ls._resetLoop();
        run(50);
        gs.setPath([]);
        gs.setCurrentRegion('C');
        queue('playback', ...hops);
        ls.startProcessing();
        run(300);
        east(7);
        const before = gs.currentMana;
        run(9000);
        return gs.currentMana - before;
    };
    beforeEach(() => { ls._cachedRulesData = { game_name: 'level' }; });
    afterEach(() => _testOnly_clearAll());

    it('the whole walk, both parts: recorded, and played to its end', () => {
        queue('record', ...FULL);
        intoTheLevel();
        const before = gs.currentMana;
        east(7);
        const cost = gs.currentMana - before;
        run(300);
        expect(cost).toBeLessThan(-3 * TILE);
        expect(net()).toBeCloseTo(cost, 6);
        expect(ls._visit.numbers().mana.net).toBeCloseTo(0, 6);
        const played = again(...FULL);
        expect(played).toBeLessThan(0);
        expect(net()).toBeCloseTo(played, 6);
    });
});

describe('recorded, played back, and played by the Bot', () => {
    let store;
    beforeEach(() => {
        store = {};
        vi.spyOn(ls, '_lookupBoundRecording').mockImplementation((r, n) => store[`${r}#${n}`] ?? null);
        vi.spyOn(ls, '_persistRecordingForBlock').mockImplementation((region, n) => {
            const rec = ls._takeRecording(region);
            if (rec) { store[`${region}#${n}`] = { ...rec, worldDigest: undefined, requires: undefined }; ls._autoSwitchAfterRecord(region, n); }
            return rec;
        });
    });

    for (const instant of [false, true]) it(`one recording of the whole walk, played back${instant ? ' (Instant)' : ''} to the next block`, () => {
        vi.spyOn(ls, '_currentBlockIsInstant').mockReturnValue(instant);
        queue('record', ...FULL);
        intoTheLevel();
        east(7);
        run(300);
        expect(Object.keys(store)).toEqual(['L#1']);
        expect(store['L#1'].actions.map((a) => a.actionType)).toEqual(['move', 'cross', 'move']);
        ls.stopProcessing();
        ls._resetLoop();
        run(50);
        p.applyLoadedRegion({ region_id: 'C', world: worlds.C, arrivedFrom: null });
        gs.setCurrentRegion('C');
        ls.startProcessing();
        run(300);
        log.length = 0;
        east(7);
        run(9000);
        expect([gs.getCurrentRegion(), done(), ls._offQueue !== null]).toEqual(['B', '110', false]);
        expect(log).toContain('walk A>A2');
        expect(log.filter((l) => /refused|paused/.test(l))).toEqual([]);
    });

    it('the queue after Record: a recorded check stands after the way in, whichever part it is in', () => {
        const entries = () => ls.getActionQueue().map((a) => a.locationName ?? `${a.sourceRegion}>${a.destinationRegion}`);
        const recorded = { actions: [{ actionType: 'locationCheck', actionId: 'chest' }] };
        queue('record', ...FULL);
        ls._applyCoarseReplacement('L', 1, recorded);
        expect(entries()).toEqual(['C>A', 'chest', 'A2>B', 'B>D']);
        gs.setPath([]);
        queue('record', 'check', ['A2', 'B']);
        ls._applyCoarseReplacement('L', 1, recorded);
        expect(entries()).toEqual(['C>A', 'chest', 'A2>B']);
        ls._applyCoarseReplacement('L', 1, { actions: [] });
        expect(entries()).toEqual(['C>A', 'A2>B']);
    });

    for (const [what, [hops, played]] of Object.entries({
        'a way out of the other part': [[['A2', 'B'], ['B', 'D']], '110'],
        'a check of the other part': [['check', ['A2', 'B']], '111'],
    })) it(`the Bot plays ${what}`, () => {
        queue('bot', ...hops);
        intoTheLevel();
        run(9000);
        expect([gs.getCurrentRegion(), done(), ls._offQueue !== null]).toEqual(['B', played, false]);
    });
});

describe('a visit on Record', () => {
    let saves;
    beforeEach(() => {
        const mem = {};
        vi.stubGlobal('localStorage', { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; }, removeItem: (k) => { delete mem[k]; } });
        _testOnly_clearAll();
        vi.spyOn(ls, '_rulesHash').mockReturnValue('level-blocks');
        saves = vi.spyOn(ls, '_persistRecordingForBlock');
    });
    afterEach(() => _testOnly_clearAll());

    const short = (actions) => actions.map((a) => `${a.actionType === 'cross' ? 'over ' : ''}${a.actionId}${a.loops > 1 ? a.loops : ''}`).join(', ');
    const saved = (name = 'L') => getSavedQueues('level-blocks', name, 'maze').map((q) => `${q.name}: ${short(q.actions)}`);

    it('nothing is saved at the line; the visit is saved whole at its exit, once', () => {
        queue('record', ...FULL);
        intoTheLevel();
        east(4);
        run(300);
        expect([gs.getCurrentRegion(), saved(), saves.mock.calls.length, p._visitRecording === null]).toEqual(['A2', [], 0, false]);
        east(3);
        run(300);
        expect(saved()).toEqual(['auto: to A→E: E3, over E, E3']);
        expect(saves).toHaveBeenCalledTimes(1);
    });

    it('a queue that ends inside the level, by the way in or by a check: what is walked after its end is not saved, and no line says so', () => {
        const told = [];
        bus.subscribe('loops:recordingNotSaved', (d) => told.push(d));
        queue('record');
        intoTheLevel();
        east(4);
        run(300);
        expect([gs.getCurrentRegion(), done(), ls.livePlayRegion(), ls.isProcessing, saved(), told]).toEqual(['A', '1', null, false, [], []]);
    });

    // Behind a queue that has ended the gate lets nobody leave, so there is no visit to save: a level is as a room of one region here.
    it.each([
        ['a level of two parts', [], () => {}, 'L', 'A', () => keys('ArrowDown', 2)],
        ['a room of one region', [['A2', 'B']], () => { ls.setBlockMode('L', 1, 'manual'); ls.setBlockMode('B', 1, 'record'); }, 'B', 'B', () => east(7)],
    ])('the queue ends with the way into %s, on Record: the way out is refused with its reason, and nothing is saved', (_what, hops, modes, block, region, leave) => {
        queue('record', ...hops);
        modes();
        intoTheLevel();
        if (region === 'B') { east(7); run(300); }
        expect([gs.getCurrentRegion(), ls.isProcessing, ls.livePlayRegion()]).toEqual([region, false, null]);
        log.length = 0;
        leave();
        run(300);
        expect([gs.getCurrentRegion(), saved(block)]).toEqual([region, []]);
        expect(ls.evaluateActionGate({ kind: 'move', regionName: region, data: { exitName: 'x', targetRegion: 'C' } })).toMatchObject({ allowed: false, reason: 'notStarted' });
    });

    it('the queue ends with a check in the level, and the player leaves by a door without it: the whole visit is saved, with that door', () => {
        queue('record', 'check');
        intoTheLevel();
        expect(ls.livePlayRegion()).toBe('A');
        keys('ArrowDown', 2);
        run(300);
        expect([gs.getCurrentRegion(), saved()]).toEqual(['C', ['auto: to A→S: S2']]);
    });

    for (const instant of [false, true]) it(`given straight to the panel${instant ? ', Instant' : ''}: a recording without an exit takes none, the same steps without that word take it`, () => {
        // an exit to B on the first cell behind the line, in row 1: one step crosses and lands on it
        const w = Object.assign(level(), { manaEnabled: true, longestShortestPath: 8 });
        w.exits.set('X', { exit_id: 'X', x: 5, y: 1, side: 'E', exitName: 'to B', targetRegion: 'B' });
        w.tiles[9 + 5] = w.tiles[2 * 9 + 8];
        worlds.A = worlds.A2 = w;
        queue('record', ['A2', 'B']); // through with the way out: nothing is played by hand behind it, which the replay would wait for
        intoTheLevel();
        keys('ArrowUp', 1);
        east(4);
        run(300);
        expect(saved()).toEqual(['auto: to A→X: N, E3, over E']);
        const [recording] = getSavedQueues('level-blocks', 'L', 'maze');
        ls.stopProcessing();
        for (const [given, end, stops] of [[{ ...recording, departureExitId: null }, 'A2', 1], [undefined, 'B', 0], [{ ...recording, departureExitId: undefined }, 'B', 0]]) {
            ls.clearQueue({ newLoop: false }); // `gs.setPath([])` with a move made would start a new loop
            gs.setCurrentRegion('A');
            p.applyLoadedRegion({ region_id: 'A', world: worlds.A, arrivedFrom: null });
            const onStopped = vi.fn();
            p.getPlaybackController().replayActions(recording.actions, { recording: given, instant, onStopped });
            run(9000);
            expect([p.currentRegionId, onStopped.mock.calls.length]).toEqual([end, stops]);
        }
    });
});
