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
    it('over the line and out: the queue goes on, and each step is done when it is made', () => {
        queue('manual', ...FULL);
        intoTheLevel();
        expect(ls.livePlayRegion()).toBe('A');
        east(4);
        run(300);
        expect([done(), ls.livePlayRegion(), ls._offQueue !== null]).toEqual(['1100', 'A2', false]);
        east(3);
        run(300);
        expect([done(), gs.getCurrentRegion(), ls._offQueue !== null]).toEqual(['1110', 'B', false]);
    });

    it('over the line and back and over again: the same block, no pause', () => {
        queue('manual', ...FULL);
        intoTheLevel();
        east(4);
        west(2);
        expect([gs.getCurrentRegion(), ls.livePlayRegion(), ls._offQueue !== null]).toEqual(['A', 'A', false]);
        east(5);
        run(300);
        expect([done(), gs.getCurrentRegion()]).toEqual(['1110', 'B']);
        expect(log.filter((l) => /paused|refused/.test(l))).toEqual([]);
    });

    it('a queue with no step between the parts plays: the way out is in the other part', () => {
        queue('manual', ['A2', 'B'], ['B', 'D']);
        intoTheLevel();
        east(7);
        run(300);
        expect([done(), gs.getCurrentRegion(), ls._offQueue !== null]).toEqual(['110', 'B', false]);
        expect(ls.getActionQueue().length).toBe(3); // nothing was added for the line
    });

    it('a queue that ends with the step over the line is finished by it', () => {
        queue('manual', ['A', 'A2']);
        intoTheLevel();
        east(4);
        run(300);
        expect([done(), gs.getCurrentRegion(), ls.livePlayRegion(), ls.isProcessing, ls._offQueue !== null]).toEqual(['11', 'A2', null, false, false]);
        east(3); // and nobody waits for the way out any more: the gate refuses it
        expect(gs.getCurrentRegion()).toBe('A2');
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

    it.each([
        ['the whole walk, both parts', FULL, 7],
        ['a queue that ends with the step over the line', [['A', 'A2']], 4],
    ])('%s: recorded, and played to its end', (_what, hops, steps) => {
        queue('record', ...hops);
        intoTheLevel();
        const before = gs.currentMana;
        east(steps);
        const cost = gs.currentMana - before;
        run(300);
        expect(cost).toBeLessThan(-3 * TILE);
        expect(net()).toBeCloseTo(cost, 6);
        expect(ls._visit.numbers().mana.net).toBeCloseTo(hops === FULL ? 0 : cost, 6); // the player still stands in the level: one visit
        const played = again(...hops);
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
        expect([gs.getCurrentRegion(), done(), ls._offQueue !== null]).toEqual(['B', '1110', false]);
        expect(log).toContain('walk A>A2');
        expect(log.filter((l) => /refused|paused/.test(l))).toEqual([]);
    });

    for (const instant of [false, true]) it(`a recording that leaves, on a queue that ends with the step over the line${instant ? ' (Instant)' : ''}`, () => {
        vi.spyOn(ls, '_currentBlockIsInstant').mockReturnValue(instant);
        queue('record', ...FULL);
        intoTheLevel();
        east(7);
        run(300);
        ls.stopProcessing();
        ls._resetLoop();
        run(50);
        gs.setPath([]);
        gs.setCurrentRegion('C');
        queue('playback', ['A', 'A2']);
        ls.startProcessing();
        run(300);
        east(7);
        run(9000);
        // the queue is through at the line; the recording is played whole
        expect([done(), ls.isProcessing, ls.livePlayRegion(), ls._offQueue !== null, gs.getCurrentRegion()]).toEqual(['11', false, null, false, 'B']);
    });

    it('a queue that ends with the step over the line: the Bot plays it to its end', () => {
        queue('bot', ['A', 'A2']);
        intoTheLevel();
        run(9000);
        expect([gs.getCurrentRegion(), done(), ls.isProcessing, ls.livePlayRegion()]).toEqual(['A2', '11', false, null]);
    });

    it('the queue after Record: a recorded check stands after the step into its part, else after the way in', () => {
        const entries = () => ls.getActionQueue().map((a) => a.locationName ?? `${a.sourceRegion}>${a.destinationRegion}`);
        const recorded = { actions: [{ actionType: 'locationCheck', actionId: 'chest' }] };
        queue('record', ...FULL);
        ls._applyCoarseReplacement('L', 1, recorded);
        expect(entries()).toEqual(['C>A', 'A>A2', 'chest', 'A2>B', 'B>D']);
        gs.setPath([]);
        queue('record', 'check', ['A2', 'B']);
        ls._applyCoarseReplacement('L', 1, recorded);
        expect(entries()).toEqual(['C>A', 'chest', 'A2>B']);
        ls._applyCoarseReplacement('L', 1, { actions: [] });
        expect(entries()).toEqual(['C>A', 'A2>B']);
    });

    for (const [what, hops] of Object.entries({
        'the step over the line': FULL,
        'a way out of the other part, without the step': [['A2', 'B'], ['B', 'D']],
        'a check of the other part': ['check', ['A2', 'B']],
    })) it(`the Bot plays ${what}`, () => {
        queue('bot', ...hops);
        intoTheLevel();
        run(9000);
        expect([gs.getCurrentRegion(), done().slice(0, hops.length).includes('0'), ls._offQueue !== null]).toEqual(['B', false, false]);
    });
});

/** ⚖ the maintainer 2026-12-23 (105c8f91, bf71e608): the visit is saved up to the step over the line; the newest replaces an older one. */
describe('a queue that ends with the step over the line, on Record', () => {
    const LINE = ['A', 'A2'];
    let saves, notSaved;
    beforeEach(() => {
        const mem = {};
        vi.stubGlobal('localStorage', { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; }, removeItem: (k) => { delete mem[k]; } });
        _testOnly_clearAll();
        vi.spyOn(ls, '_rulesHash').mockReturnValue('level-blocks');
        [saves, notSaved] = [vi.spyOn(ls, '_persistRecordingForBlock'), []];
        bus.subscribe('loops:recordingNotSaved', (d) => notSaved.push(d.region));
    });
    afterEach(() => _testOnly_clearAll());

    const short = (actions) => actions.map((a) => `${a.actionType === 'cross' ? 'over ' : ''}${a.actionId}${a.loops > 1 ? a.loops : ''}`).join(', ');
    const saved = (name = 'L') => getSavedQueues('level-blocks', name, 'maze').map((q) => `${q.name}: ${short(q.actions)}`);
    const instant = (on) => vi.spyOn(ls, '_currentBlockIsInstant').mockReturnValue(on);
    /** Record `hops` with the hand play `play`, from the start of the level. */
    const record = (hops, play = () => east(4)) => { queue('record', ...hops); intoTheLevel(); play(); run(300); };
    /** The same or another queue in a new loop, the level in `mode`, up to where it waits or ends. */
    const again = (mode, ...hops) => {
        ls.stopProcessing();
        ls._resetLoop();
        run(50);
        gs.setPath([]);
        gs.setCurrentRegion('C');
        queue(mode, ...hops);
        ls.startProcessing();
        run(300);
        log.length = 0;
        east(7);
        run(9000);
    };
    const at = () => `${gs.getCurrentRegion()} ${p.state.player_pos.x},${p.state.player_pos.y}`;
    /** The level with an exit to B on the first cell behind the line, in row 1: one step crosses and lands on it. */
    const exitOnTheLine = () => {
        const w = Object.assign(level(), { manaEnabled: true, longestShortestPath: 8 });
        w.exits.set('X', { exit_id: 'X', x: 5, y: 1, side: 'E', exitName: 'to B', targetRegion: 'B' });
        w.tiles[9 + 5] = w.tiles[2 * 9 + 8];
        worlds.A = worlds.A2 = w;
    };

    it('its last step leads onto an exit, and the queue is made longer while it is played: the rest by hand', () => {
        exitOnTheLine();
        record([LINE], () => { keys('ArrowUp', 1); east(4); });
        ls.stopProcessing();
        ls._resetLoop();
        run(50);
        gs.setPath([]);
        gs.setCurrentRegion('C');
        queue('playback', LINE);
        ls.startProcessing();
        run(300);
        east(7);
        for (let i = 0; i < 500 && p.state.player_pos.x < 3; i++) run(20);
        expect([at(), p._loopsReplay !== null]).toEqual(['A 3,1', true]); // under way
        gs.updatePath('B', 'to B', 'A2');
        run(9000);
        expect([at(), done(), ls.livePlayRegion(), ls._offQueue !== null]).toEqual(['A2 4,1', '110', 'A2', false]);
        expect(ls.stoppedPlayback()).toMatchObject({ region: 'L', instance: 1 });
        east(1);
        run(500);
        expect([gs.getCurrentRegion(), done(), ls._offQueue !== null]).toEqual(['B', '111', false]);
    });

    it('the visit is saved once, up to that step, with no way out, and the block goes to Playback', () => {
        record([LINE]);
        expect(saved()).toEqual(['auto: to A→?: E3, over E']);
        expect(saves).toHaveBeenCalledTimes(1);
        expect(getSavedQueues('level-blocks', 'L', 'maze')[0].departureExitId).toBe(null);
        expect([at(), done(), ls.isProcessing, ls.livePlayRegion(), ls.getBlockMode('L', 1)]).toEqual(['A2 5,2', '11', false, null, 'playback']);
    });

    for (const on of [false, true]) describe(on ? 'played back, Instant' : 'played back', () => {
        it('with the same queue: to the line, and the queue is finished', () => {
            record([LINE]);
            instant(on);
            again('playback', LINE);
            expect([at(), done(), ls.isProcessing, ls.livePlayRegion(), ls._offQueue !== null, ls.stoppedPlayback()]).toEqual(['A2 5,2', '11', false, null, false, null]);
            expect(log).toEqual(['click C>A', 'walk A>A2']);
        });

        it('with a longer queue: to the line, the rest by hand, and the queue goes on', () => {
            record([LINE]);
            instant(on);
            again('playback', ...FULL);
            expect([at(), done(), ls.livePlayRegion()]).toEqual(['A2 5,2', '1100', 'A2']);
            expect(ls.stoppedPlayback()).toMatchObject({ region: 'L', instance: 1 }); // what the Loops panel's line is read from
            east(3);
            run(500);
            expect([gs.getCurrentRegion(), done(), ls._offQueue !== null]).toEqual(['B', '1110', false]);
            expect(saved()).toEqual(['auto: to A→?: E3, over E']);
        });

        it('over the line, back and over it again', () => {
            const hops = [LINE, ['A2', 'A'], LINE];
            record(hops, () => { east(4); west(1); east(1); });
            expect(saved()).toEqual(['auto: to A→?: E3, over E, over W, over E']);
            expect(saves).toHaveBeenCalledTimes(1);
            instant(on);
            again('playback', ...hops);
            expect([at(), done(), ls._offQueue !== null]).toEqual(['A2 5,2', '1111', false]);
        });

        it('a complete recording with a queue that ends at the line is played to its end', () => {
            record(FULL, () => east(7));
            expect(saved()).toEqual(['auto: to A→E: E3, over E, E3']);
            instant(on);
            again('playback', LINE);
            expect([gs.getCurrentRegion(), done(), ls._offQueue !== null]).toEqual(['B', '11', false]);
        });

        it('its last step leads onto an exit, and the queue ends with a check behind the line: the rest by hand', () => {
            exitOnTheLine();
            worlds.A.itemLocationNames = new Map([['6,2', 'chest']]);
            worlds.A.items.set('6,2', 'gem');
            record([LINE], () => { keys('ArrowUp', 1); east(4); });
            instant(on);
            again('playback', LINE, 'check');
            expect([at(), done(), ls.livePlayRegion(), ls._offQueue !== null]).toEqual(['A2 4,1', '110', 'A2', false]);
            expect(ls.stoppedPlayback()).toMatchObject({ region: 'L', instance: 1 });
            keys('ArrowDown', 1);
            east(2);
            run(500);
            expect([made.has('chest'), done(), ls._offQueue !== null]).toEqual([true, '111', false]);
        });

        for (const [who, last] of Object.entries({
            'a key press': () => east(1),
            'the walker': () => { p._visualizer.walkToTile({ x: 5, y: 1 }); p._playByHand('step'); },
        })) it(`its last step, by ${who}, leads onto an exit: no turn for a moving hazard when made or played, with a check behind the line next`, () => {
            exitOnTheLine();
            worlds.A.itemLocationNames = new Map([['6,2', 'chest']]);
            worlds.A.items.set('6,2', 'gem');
            // twelve turns there and back, so the phase tells how many passed
            const hazard = { id: 'h', shape: 'linear', tiles: [1, 2, 3, 4, 5, 6, 7].map((x) => ({ x, y: 4 })), cycleLength: 12, phase: 0 };
            worlds.A.hazards = [hazard];
            const now = () => [at(), hazard.phase, p.state.turn];
            record([LINE], () => { keys('ArrowUp', 1); east(3); last(); });
            expect(now()).toEqual(['A2 4,1', 4, 4]);
            instant(on);
            again('playback', LINE, 'check');
            expect(now()).toEqual(['A2 4,1', 4, 4]);
            keys('ArrowDown', 1);
            expect(now()).toEqual(['A 4,2', 5, 5]); // that cell is of the first part: a step back over the line, and a turn
        });

        it('given straight to the panel: a recording without an exit takes none, the same steps without that word take it', () => {
            exitOnTheLine();
            record([LINE], () => { keys('ArrowUp', 1); east(4); });
            const [recording] = getSavedQueues('level-blocks', 'L', 'maze');
            ls.stopProcessing();
            for (const [given, end, stops] of [[recording, 'A2', 1], [undefined, 'B', 0], [{ ...recording, departureExitId: undefined }, 'B', 0]]) {
                ls.clearQueue({ newLoop: false }); // `gs.setPath([])` with a move made would start a new loop
                gs.setCurrentRegion('A');
                p.applyLoadedRegion({ region_id: 'A', world: worlds.A, arrivedFrom: null });
                const onStopped = vi.fn();
                p.getPlaybackController().replayActions(recording.actions, { recording: given, instant: on, onStopped });
                run(9000);
                expect([p.currentRegionId, onStopped.mock.calls.length]).toEqual([end, stops]);
            }
        });

        for (const [who, play] of Object.entries({
            'a key press': () => { keys('ArrowUp', 1); east(4); },
            'the walker': () => { keys('ArrowUp', 1); p._visualizer.walkToTile({ x: 5, y: 1 }); p._playByHand('play', 60); run(2000); },
        })) it(`the last step crosses and lands on an exit, by ${who}: one recording, with that step`, () => {
            exitOnTheLine();
            record([LINE], play);
            expect(at()).toBe('A2 4,1'); // the crossing counts; the exit is refused, so the step is not made
            expect(saved()).toEqual(['auto: to A→?: N, E3, over E']);
            expect(saves).toHaveBeenCalledTimes(1);
            instant(on);
            for (let i = 0; i < 2; i++) {
                again('playback', LINE); // the queue ends at the line: the player stands where the recording left them
                expect([at(), done(), ls.isProcessing, ls.livePlayRegion(), ls._offQueue !== null, ls.stoppedPlayback()])
                    .toEqual(['A2 4,1', '11', false, null, false, null]);
                expect(log).toEqual(['click C>A', 'walk A>A2']);
                again('playback', ...FULL); // the queue goes on by that very exit: the player takes it by hand
                expect([at(), done(), ls.livePlayRegion(), ls._offQueue !== null]).toEqual(['A2 4,1', '1100', 'A2', false]);
                expect(ls.stoppedPlayback()).toMatchObject({ region: 'L', instance: 1 });
                expect(log).toEqual(['click C>A', 'walk A>A2']);
                log.length = 0;
                east(1);
                run(500);
                expect([gs.getCurrentRegion(), done(), ls._offQueue !== null, log]).toEqual(['B', '1110', false, ['click A2>B']]);
            }
        });
    });

    it('it stands beside a complete recording of the same visit; the same way again is the same queue (⚖ the maintainer 2026-12-25, ef119637)', () => {
        record(FULL, () => east(7));
        expect(saved()).toEqual(['auto: to A→E: E3, over E, E3']);
        again('record', LINE);
        east(4);
        run(300);
        expect(saved()).toEqual(['auto: to A→E: E3, over E, E3', 'auto: to A→?: E3, over E']);
        again('record', ...FULL);
        east(7);
        run(300);
        expect(saved()).toEqual(['auto: to A→?: E3, over E', 'auto: to A→E: E3, over E, E3']); // the newest last
    });

    it('in a queue that goes on nothing is saved at the line, and the visit is whole at its exit', () => {
        record(FULL);
        expect([saved(), saves.mock.calls.length, p._visitRecording === null]).toEqual([[], 0, false]);
        east(3);
        run(300);
        expect(saved()).toEqual(['auto: to A→E: E3, over E, E3']);
        expect(saves).toHaveBeenCalledTimes(1);
    });

    it('with "switch to Playback after a recording" off the block stays on Record', () => {
        ls.autoSwitchToPlaybackAfterRecord = false;
        record([LINE]);
        expect([saved().length, ls.getBlockMode('L', 1)]).toEqual([1, 'record']);
    });

    it('nothing is saved: the step took the last mana, a panel made the move', () => {
        record([LINE], () => { east(3); gs.currentMana = 5; east(1); });
        expect([saved(), at(), ls.getBlockMode('L', 1)]).toEqual([[], 'C 1,2', 'record']);
        again('record', LINE);
        move({ sourceRegion: 'A', targetRegion: 'A2', exitName: 'to A2', source: 'regionBlockBuilder' });
        run(300);
        expect([saved(), notSaved, ls.getBlockMode('L', 1)]).toEqual([[], ['L'], 'record']);
    });

    it('a substrate that declares no `closeVisitHere` saves nothing there, and the queue is finished all the same', () => {
        const { closeVisitHere, ...without } = substrateRegistry.get('maze');
        expect(typeof closeVisitHere).toBe('function');
        substrateRegistry.clear();
        substrateRegistry.register(without);
        record([LINE]);
        expect([saved(), done(), ls.currentActionIndex, ls.livePlayRegion(), ls.getBlockMode('L', 1)]).toEqual([[], '11', 2, null, 'record']);
    });

    it('an unsplit room is never closed this way', () => {
        const close = vi.spyOn(p, '_closeVisitHere');
        queue('manual', ...FULL);
        ls.setBlockMode('B', 1, 'record');
        intoTheLevel();
        east(7);
        run(300);
        east(7);
        run(300);
        expect([gs.getCurrentRegion(), close.mock.calls.length]).toEqual(['D', 0]);
        expect(saved('B')).toEqual(['auto: to B→E: E7']);
    });
});
