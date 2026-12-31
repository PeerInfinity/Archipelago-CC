// The player moves while the Loops queue walks a maze (⚖ the maintainer 2026-12-21, b4fa8211): the wanted exit lets the queue go on,
// any other way out goes on at the next entry that fits, or leaves the player playing on. Real LoopState, gate, gameState module, maze panel and walker on one bus;
// procgenPlayer is played by `move`: the gate, then the room, then the region.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import * as gameStateModule from '../gameState/index.js';
import { getGameStateSingleton, _testOnly_resetGameStateSingleton } from '../gameState/singleton.js';
import { LoopState } from '../loops/loopState.js';
import { makeStubStateManager } from '../loops/testHarness.js';
import { MazeRoomUI } from './mazeRoomUI.js';
import { substrateRegistryEntry as mazeProcgenEntry } from './mazeRoomLibrary.js';
import { _testOnly_resetModuleState } from './index.js';
import { moveEntry } from './mazeKeys.js';
import { createWorld, SHARED_WORLD_ALPHABET, TILE_WALL } from './mazeRoomEngine.js';
import { applyEditOp } from './mazeRoomEditor.js';
import { stepPrice } from './mazeStepCharge.js';

/** A 9x5 open room, entrance 1,2. `exits`: exit id to `[x, y, the region behind it]`. */
const room = (exits, more = {}) => Object.assign(createWorld(9, 5, { entrance: { x: 1, y: 2 }, manaEnabled: true,
    exits: Object.entries(exits).map(([id, [x, y, to]]) => ({ exit_id: id, x, y, side: 'E', exitName: `to ${to}`, targetRegion: to })) }), more);
const EXITS_OF_A = { E: [8, 2, 'B'], S: [1, 4, 'C'] };
/** One level world of two regions: A is its west part, A2 its east part. */
const level = () => room(EXITS_OF_A, { sharedWorld: { regions: ['A', 'A2'], links: { 'A>A2': 'to A2', 'A2>A': 'to A' },
    rows: Array(5).fill([0, 0, 0, 0, 0, 1, 1, 1, 1].map((r) => SHARED_WORLD_ALPHABET[r]).join('')) } });

let gs, ls, p, worlds, substrateOf, receive, log, offs;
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
/** What the Regions and the Exits panel send for a click on an exit (`regionBlockBuilder.js`, `regions/index.js`). */
const click = (to) => move({ sourceRegion: gs.getCurrentRegion(), targetRegion: to, exitName: `to ${to}`, updatePath: true, source: 'regionsModule:exitClicked' });

beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (f) => setTimeout(() => f(Date.now()), 16));
    vi.stubGlobal('cancelAnimationFrame', clearTimeout);
    _testOnly_resetModuleState();
    _testOnly_resetGameStateSingleton();
    [log, offs, receive, substrateOf] = [[], [], {}, {}];
    substrateRegistry.clear();
    substrateRegistry.register({ ...mazeProcgenEntry, getPlaybackController: () => p.getPlaybackController() });
    const noop = () => {};
    await gameStateModule.register({ registerDispatcherReceiver: (_m, event, fn) => { receive[event] = fn; }, registerEventBusPublisher: noop,
        registerPublicFunction: noop, registerDispatcherSender: noop, registerSettingsSchema: noop, registerEventBusSubscriberIntent: noop });
    await gameStateModule.initialize('gameState', 0, { getEventBus: () => bus, getDispatcher: () => ({ publishToNextModule: noop }) });
    gs = getGameStateSingleton();
    worlds = { A: room(EXITS_OF_A), B: room({ E: [8, 2, 'D'] }), C: room({ W: [8, 2, 'A'] }), D: room({ W: [8, 2, 'B'] }) };
    publicFunction('procgenPlayer', 'getRegionInfo', (r) => (substrateOf[r] || worlds[r] ? { substrate: substrateOf[r] ?? 'maze', manaEnabled: true } : null));
    publicFunction('procgenPlayer', 'getResolvedStartRegion', () => 'A');
    ls = new LoopState();
    const dispatcher = { publish: (event, data) => { if (event === 'user:regionMove') move(data); }, publishToNextModule: noop };
    MazeRoomUI.moduleApis = { dispatcher };
    ls.setDependencies({ eventBus: bus, stateManager: makeStubStateManager(), dispatcher, gameState: { getState: () => gs, getPath: () => gs.getPath(),
        getCurrentRegion: () => gs.getCurrentRegion(), getCurrentMana: () => gs.getCurrentMana(), getMaxMana: () => gs.getMaxMana(),
        refillMana: () => gs.refillMana(), getQueueEndRegion: () => gs.getLastRegionInPath() } });
    eventBus.registerPublisher('loops:substrateActionCompleted', 'mazeRoom');
    bus.subscribe('loops:substrateActionBegan', (d) => log.push(`handed over ${d.action.sourceRegion}`));
    bus.subscribe('loops:substrateActionCompleted', (d) => log.push(`answered ${d.completed}`));
    bus.subscribe('loopState:queueLeftPlan', (d) => log.push(`paused: ${d.reason}, ${d.actualRegion} for ${d.expectedRegion}`));
    gs.setStartRegions(['A']);
    gs.setCurrentRegion('A');
    gs.isLoopModeActive = true;
    gs.maxMana = gs.currentMana = 1e6;
    p = new MazeRoomUI(null, {});
    p.render = noop;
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
    vi.restoreAllMocks();
});

const run = (ms) => vi.advanceTimersByTime(ms);
/** The queue A → B → D, the player in A. */
function queue({ mode = 'bot', explore = false } = {}) {
    p.applyLoadedRegion({ region_id: 'A', world: worlds.A, arrivedFrom: null });
    if (explore) {
        p.fogEnabled = true;
        p._computeVisibleAt = (c) => new Set([`${c.x},${c.y}`]);
        p.seenTilesByRegion.set(p._seenSetKey(), new Set(['1,2']));
        gs.addCustomAction('explore', {});
    }
    gs.updatePath('B', 'to B', 'A');
    gs.updatePath('D', 'to D', 'B');
    ls.setBlockMode('A', 1, mode);
    ls.setBlockMode('B', 1, 'bot');
}
/** The queue started, and its walk in A some cells on the way. */
function underWay(options) {
    queue(options);
    ls.startProcessing();
    run(500);
    expect([gs.getCurrentRegion(), !!ls._delegatedAction, !!p._loopsDrivenAction, p._visualizer.isWalking(), p.state.player_pos.x > 1]).toEqual(['A', true, true, true, true]);
    expect(log).toEqual(['handed over A']);
    log.length = 0;
}
const queueState = () => [gs.getCurrentRegion(), ls.getProcessingState(), ls.currentActionIndex, ls._offQueue !== null];
const mazeState = () => [!!p._loopsDrivenAction, p._visualizer.isRunning(), p._visualizer.getState().target];
const IDLE_MAZE = [false, false, null];

describe.each([['within one region', false], ['over the border of two regions of one level world', true]])('the hazards on the way to the exit, %s', (_n, shared) => {
    /** Forty cells of one corner: in nobody's way, and its place in the round counts the turns. */
    const counter = () => ({ shape: 'linear', length: 40, tiles: Array(40).fill({ x: 3, y: 0 }), cycleLength: 78, phase: 0 });
    /** The seventh step is the one onto the exit: it is no turn of the next room. */
    const turns = () => [gs.getCurrentRegion(), worlds.A.hazards[0].phase, worlds.B.hazards[0].phase];
    /** By hand with Loop mode off: with a queue waiting, the border is a way out it does not want. */
    const enter = () => { gs.isLoopModeActive = false; gs.setCurrentRegion('A'); p.applyLoadedRegion({ region_id: 'A', world: worlds.A, arrivedFrom: null }); };
    const byKeys = () => { enter(); for (let n = 0; n < 7; n++) p._handleKeydown({ key: 'ArrowRight', preventDefault() {} }); };
    const crossings = () => log.filter((l) => l.includes('A>A2')).length;
    beforeEach(() => { if (shared) worlds.A = worlds.A2 = level(); for (const w of [worlds.A, worlds.B]) w.hazards = [counter()]; });

    it('keys: one step a turn', () => {
        byKeys();
        expect([turns(), crossings()]).toEqual([['B', 6, 0], shared ? 1 : 0]);
    });

    it('the Bot block: one step a turn', () => {
        queue();
        ls.setBlockMode('B', 1, 'manual');
        ls.startProcessing();
        run(9000);
        expect([turns(), crossings()]).toEqual([['B', 6, 0], shared ? 1 : 0]);
    });

    it.each([['at normal speed', false], ['on Instant', true]])('a recording %s: one step a turn', (_how, instant) => {
        byKeys();
        const { actions } = p._lastVisitRecording;
        enter();
        log.length = 0;
        expect(worlds.A.hazards[0].phase).toBe(0);
        p._replaySavedActions(actions, { instant });
        run(9000);
        expect([turns(), crossings()]).toEqual([['B', 6, 0], shared ? 1 : 0]);
    });

    it('a walk by hand: one step a turn', () => {
        enter();
        p._visualizer.walkToTile({ x: 8, y: 2, name: null });
        p._ensureVisualizerPlaying();
        run(9000);
        expect([turns(), crossings()]).toEqual([['B', 6, 0], shared ? 1 : 0]);
    });
});

describe.each([['a plain maze', false], ['a maze whose level world two regions share', true]])('a click while the queue walks %s', (_n, shared) => {
    beforeEach(() => { if (shared) worlds.A = worlds.A2 = level(); });

    it('no click: the walk takes the player through, its own crossings are no click', () => {
        underWay();
        run(30000);
        expect(log).toEqual([...(shared ? ['walk A>A2', 'walk A2>B'] : ['walk A>B']), 'answered true', 'handed over B', 'walk B>D', 'answered true']);
        expect(queueState()).toEqual(['D', 'completed', 2, false]);
    });

    it('the wanted exit: the queue goes on with its next entry, and the maze says nothing', () => {
        underWay();
        click('B');
        expect([ls.currentActionIndex, log, mazeState()]).toEqual([1, ['click A>B'], IDLE_MAZE]);
        run(30000);
        expect(log).toEqual(['click A>B', 'handed over B', 'walk B>D', 'answered true']);
        expect(queueState()).toEqual(['D', 'completed', 2, false]);
    });

    it.each([['another exit', 'C'], ['the menu', 'Menu'], ...(shared ? [['a door inside the level', 'A2']] : [])])('%s: no later entry fits, and the player plays on there', (_way, to) => {
        underWay();
        click(to);
        const after = [`click A>${to}`, `paused: botUnexpectedRegion, ${to} for B`];
        expect([log, queueState(), mazeState()]).toEqual([after, [to, 'idle', 0, true], IDLE_MAZE]);
        run(30000);
        expect([log, queueState(), mazeState()]).toEqual([after, [to, 'idle', 0, true], IDLE_MAZE]);
    });

    it('an Explore entry wants no exit: B fits the entry after the move, and the queue goes on there', () => {
        underWay({ explore: true });
        click('B');
        run(30000);
        expect([log, queueState()]).toEqual([['click A>B', 'paused: botUnexpectedRegion, B for A', 'handed over B', 'walk B>D', 'answered true'], ['D', 'completed', 3, false]]);
    });

    it.each(['C', 'Menu'])('an Explore entry wants no exit: %s fits no later entry, and the player plays on', (to) => {
        underWay({ explore: true });
        click(to);
        run(30000);
        expect([log, queueState(), mazeState()]).toEqual([[`click A>${to}`, `paused: botUnexpectedRegion, ${to} for A`], [to, 'idle', 0, true], IDLE_MAZE]);
    });

    it('"Trim Path" up to the room the walk is in takes the row away, so its walk ends: the player stands there', () => {
        underWay();
        const mana = gs.getCurrentMana(), at = { ...p.state.player_pos };
        gs.trimPath('A', 1);
        expect([ls._delegatedAction, ...mazeState(), gs.getPath().length, ...queueState()]).toEqual([null, ...IDLE_MAZE, 0, 'A', 'idle', 0, false]);
        run(30000);
        expect([gs.getCurrentRegion(), p.state.player_pos, gs.getCurrentMana(), log]).toEqual(['A', expect.objectContaining(at), mana, []]);
    });

    it('the same in a later room, which the queue stays behind', () => {
        underWay();
        for (let i = 0; i < 400 && !(gs.getCurrentRegion() === 'B' && p._loopsDrivenAction && p.state.player_pos.x > 2); i++) run(50);
        expect([gs.getCurrentRegion(), !!p._loopsDrivenAction]).toEqual(['B', true]);
        const mana = gs.getCurrentMana(), at = { ...p.state.player_pos }, loops = gs.loopResetCount;
        gs.trimPath('B', 1);
        run(30000);
        expect([gs.getCurrentRegion(), p.state.player_pos, gs.getCurrentMana(), gs.loopResetCount]).toEqual(['B', expect.objectContaining(at), mana, loops]);
        expect([ls._delegatedAction, ...mazeState(), ls.getProcessingState(), gs.getPath().map((e) => e.destinationRegion)]).toEqual([null, ...IDLE_MAZE, 'idle', ['B']]);
    });

    it('"Trim Path" further on: the row under way stays, and so does its walk', () => {
        underWay();
        gs.trimPath('B', 1);
        expect([!!ls._delegatedAction, ...mazeState().slice(0, 2), gs.getPath().length]).toEqual([true, true, true, 1]);
        run(30000);
        expect([gs.getCurrentRegion(), log.filter((l) => l.startsWith('answered')), ls.getProcessingState()]).toEqual(['B', ['answered true'], 'completed']);
    });

    it('Restart after the pause: the new loop walks from the start', () => {
        underWay();
        click('C');
        ls.restartFromStart();
        run(30000);
        expect(queueState()).toEqual(['D', 'completed', 2, false]);
    });

    it.each([['Manual', 'manual'], ['Record', 'record']])('a %s block: the wanted exit goes on, another pauses, as ever', (_mode, mode) => {
        queue({ mode });
        ls.startProcessing();
        run(500);
        click(shared ? 'A2' : 'C');
        expect(queueState().slice(2)).toEqual([0, true]);
        ls.restartFromStart();
        run(500);
        click('B');
        run(30000);
        expect(queueState()).toEqual(['D', 'completed', 2, false]);
    });
});

it('in a shared level world, after the walk itself crossed into A2: the door back to A is another exit too', () => {
    worlds.A = worlds.A2 = level();
    underWay();
    for (let i = 0; i < 100 && gs.getCurrentRegion() === 'A'; i++) run(50);
    expect([gs.getCurrentRegion(), !!ls._delegatedAction]).toEqual(['A2', true]);
    click('A');
    expect([queueState(), mazeState()]).toEqual([['A', 'idle', 0, true], IDLE_MAZE]);
});

it('in a shared level world, the wanted exit is a door to its other part: the queue goes on there, from where the player stands', () => {
    worlds.A = worlds.A2 = Object.assign(room({ ...EXITS_OF_A, T: [8, 0, 'A2'] }), { sharedWorld: level().sharedWorld });
    p.applyLoadedRegion({ region_id: 'A', world: worlds.A, arrivedFrom: null });
    gs.updatePath('A2', 'to A2', 'A');
    gs.updatePath('B', 'to B', 'A2');
    ls.setBlockMode('A', 1, 'bot');
    ls.setBlockMode('A2', 1, 'bot');
    ls.startProcessing();
    run(500);
    expect([gs.getCurrentRegion(), !!p._loopsDrivenAction]).toEqual(['A', true]);
    const at = { ...p.state.player_pos };
    log.length = 0;
    click('A2');
    expect([ls.currentActionIndex, log, mazeState(), p.state.player_pos]).toEqual([1, ['click A>A2'], IDLE_MAZE, at]);
    run(30000);
    expect([log.filter((l) => !l.startsWith('walk A')), log.at(-2), queueState()]).toEqual([['click A>A2', 'handed over A2', 'answered true'], 'walk A2>B', ['B', 'completed', 2, false]]);
});

// The crossing, its room load and the answer are one synchronous call: a click can come between only from inside it.
describe.each([['a maze', true], ['no maze: its load is still awaited', false]])('a click from inside the walk\'s own crossing, into %s', (_n, maze) => {
    beforeEach(() => { if (!maze) { delete worlds.B; worlds.C = room({ W: [8, 2, 'A'] }); } });
    const inside = (act) => { let done = false; bus.subscribe('gameState:regionChanged', (d) => { if (!done && d.newRegion === 'B') { done = true; act(); } }); };

    it('no later entry fits, and the maze\'s late answer counts for nothing', () => {
        underWay();
        inside(() => click('C'));
        run(30000);
        expect(log).toEqual(['walk A>B', 'click B>C', 'paused: botUnexpectedRegion, C for B', 'answered true']);
        expect(queueState()).toEqual(['C', 'idle', 0, true]);
    });

    it('nor for the queue that Restart starts right after', () => {
        underWay();
        inside(() => { click('C'); ls.restartFromStart(); log.push('restarted'); });
        for (let i = 0; i < 400 && !log.includes('answered true'); i++) run(16);
        expect([log.slice(-2), ls.currentActionIndex, gs.getCurrentRegion()]).toEqual([['restarted', 'answered true'], 0, 'A']);
        run(500);
        expect([log.at(-1), ls.currentActionIndex, !!ls._delegatedAction, !!p._loopsDrivenAction]).toEqual(['handed over A', 0, true, true]);
    });
});

it('the walk\'s own way out into a room that is no maze: its last move stays on the list, as done', () => {
    delete worlds.B;
    underWay();
    const moves = p._mazeQueue.length;
    for (let i = 0; i < 100 && !log.includes('answered true'); i++) run(50);
    expect([log, p._mazeQueue.length, p._mazeQueue.isExhausted()]).toEqual([['walk A>B', 'answered true'], moves, true]);
});

it('the move of a reset is never a wrong exit', () => {
    underWay();
    gs.setCurrentRegion('C', { fromReset: true });
    expect([log, ls._offQueue !== null]).toEqual([[], false]);
});

it('the wanted exit leads to another game: its entry starts and is not touched by the maze', () => {
    const controller = { walkTo: vi.fn(), stop: vi.fn() };
    substrateRegistry.register({ id: 'other', label: 'Other', loopSupport: { executeVia: 'solver', queueActions: ['regionMove'], manual: true }, getPlaybackController: () => controller });
    delete worlds.B;
    substrateOf.B = 'other';
    underWay();
    click('B');
    expect(mazeState()).toEqual(IDLE_MAZE);
    run(5000);
    expect([controller.walkTo.mock.calls.length, controller.stop.mock.calls.length, ls._botExecutedAction?.sourceRegion, queueState()]).toEqual([1, 0, 'B', ['B', 'running', 1, false]]);
    expect(log).toEqual(['click A>B']);
});

it('Step: the wanted exit is the one entry, and the queue stands paused after it', () => {
    queue();
    ls.step();
    run(500);
    log.length = 0;
    click('B');
    run(30000);
    expect([log, queueState()]).toEqual([['click A>B'], ['B', 'paused', 1, false]]);
});

it.each(['B', 'C'])('a Playback block with a recording: a click on %s is refused, and the replay goes on', (to) => {
    vi.spyOn(ls, '_lookupBoundRecording').mockReturnValue({ actions: Array.from({ length: 7 }, () => moveEntry('E')), departureExitId: 'E' });
    queue({ mode: 'playback' });
    ls.startProcessing();
    run(700);
    expect([ls._manualActionEntered, p.state.player_pos.x > 1, !!ls._delegatedAction]).toEqual([true, true, false]);
    click(to);
    run(30000);
    expect(log).toEqual([`click A>${to} refused: playingRoom`, 'walk A>B', 'handed over B', 'walk B>D', 'answered true']);
    expect(queueState()).toEqual(['D', 'completed', 2, false]);
});

it('another world is loaded under the walk: nothing answers, and no pause outlives it', () => {
    underWay();
    gs.setStartRegions(['Menu']);
    gs.reset();
    ls.resetForNewRules();
    run(30000);
    expect([log.filter((l) => l.startsWith('answered')), ls._offQueue !== null, mazeState()]).toEqual([[], false, IDLE_MAZE]);
});

describe('an Explore block stays in its room (⚖ the maintainer 2026-12-22)', () => {
    /** The room A with its blocks: the player sees its cell and the four beside it. `seen`: cells seen before. */
    function blocks(list, { seen = [] } = {}) {
        p.fogEnabled = true;
        p._computeVisibleAt = ({ x, y }) => new Set([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => `${x + a},${y + b}`));
        p.applyLoadedRegion({ region_id: 'A', world: worlds.A, arrivedFrom: null });
        for (const k of seen) p._seenTilesForCurrentRegion().add(k);
        for (const b of list) { if (b === 'explore') gs.addCustomAction('explore', {}); else gs.updatePath(b, `to ${b}`, gs.getLastRegionInPath()); }
        ls.setBlockMode('A', 1, 'bot');
        ls.setBlockMode('B', 1, 'bot');
    }
    const cells = () => [...Array(45).keys()].map((i) => `${i % 9},${Math.floor(i / 9)}`);
    /** Only a corner and the two exits are unseen, and an exit is the nearest of them. */
    const EXIT_FIRST = { seen: cells().filter((k) => !['1,4', '8,2', '8,0'].includes(k)) };
    const unseen = () => cells().filter((k) => !p.seenTilesByRegion.get('A').has(k));
    const play = (ms = 60000) => { ls.startProcessing(); run(ms); };
    const EXPLORED = ['handed over A', 'answered true'];

    it('the last block: everything is seen, the exits too, and the player is still in the room', () => {
        blocks(['explore'], EXIT_FIRST);
        play();
        expect([log, queueState(), unseen()]).toEqual([EXPLORED, ['A', 'completed', 1, false], []]);
    });
    it('only an exit is unseen: it stops beside it', () => {
        blocks(['explore'], { seen: cells().filter((k) => k !== '8,2') });
        play();
        expect([log, p.state.player_pos, unseen()]).toEqual([EXPLORED, { x: 7, y: 2 }, []]);
    });
    it.each([['a move', ['explore', 'B'], ['walk A>B', 'answered true'], 'B'], ['a second Explore', ['explore', 'explore'], ['answered true'], 'A']])('the block after it, %s, runs', (_n, list, after, end) => {
        blocks(list, EXIT_FIRST);
        play();
        expect([log, queueState()]).toEqual([[...EXPLORED, 'handed over A', ...after], [end, 'completed', 2, false]]);
    });
    it.each([['a corner and the other exit are unseen: it sees both, and stops beside that exit', EXIT_FIRST.seen, { x: 1, y: 3 }], ['all is seen: it stays where it is', cells(), { x: 8, y: 2 }]])(
        'the player stands on an exit, %s; the move out after it steps onto the exit and leaves once', (_n, seen, end) => {
            worlds.A.entrance = { x: 8, y: 2 };
            blocks(['explore', 'B'], { seen });
            expect(p.state.player_pos).toEqual({ x: 8, y: 2 });
            const ended = [];
            bus.subscribe('loops:substrateActionCompleted', () => ended.push([gs.getCurrentRegion(), { ...p.state.player_pos }]));
            const after = new Set(); // where in the room the player was, once the Explore was over
            ls.startProcessing();
            for (let i = 0; i < 4000; i++) { run(15); if (ended.length === 1 && gs.getCurrentRegion() === 'A') after.add(`${p.state.player_pos.x},${p.state.player_pos.y}`); }
            expect([log, queueState()]).toEqual([[...EXPLORED, 'handed over A', 'walk A>B', 'answered true'], ['B', 'completed', 2, false]]);
            expect(ended[0]).toEqual(['A', end]);
            expect([...after].some((k) => k !== '8,2')).toBe(true);
        });
    it('the next loop: it explores again what is still unseen, and stays', () => {
        blocks(['explore', 'explore']);
        play();
        p.seenTilesByRegion.set('A', new Set(EXIT_FIRST.seen));
        log.length = 0;
        ls.restartFromStart({ autoStart: true });
        run(60000);
        expect([log.filter((l) => !l.startsWith('reset')), queueState(), unseen()]).toEqual([[...EXPLORED, ...EXPLORED], ['A', 'completed', 2, false], []]);
    });
    it('where every exit is seen it walks as before: to the nearest unseen tiles of the room', () => {
        const goals = () => {
            const list = [];
            const walkTo = p._visualizer.walkToTile.bind(p._visualizer);
            p._visualizer.walkToTile = (g) => { list.push(`${g.x},${g.y}`); walkTo(g); };
            p._onLoopsSubstrateActionBegan({ action: { type: 'customAction', actionName: 'explore', sourceRegion: 'A' } });
            run(60000);
            delete p._visualizer.walkToTile;
            return list;
        };
        blocks([], { seen: ['8,2', '1,4'] });
        const now = goals();
        blocks([]);
        p.seenTilesByRegion.set('A', new Set(['8,2', '1,4', '1,2', '0,2', '2,2', '1,1', '1,3']));
        p._resolveButtonExploreTarget = () => p._resolveExploreTarget();
        expect([now.length > 3, goals()]).toEqual([true, now]);
    });
    it('out of mana: a new loop, and the queue stops at the block', () => {
        worlds.A.manaEnabled = true; // `createWorld` takes no such option
        blocks(['explore', 'B']);
        play(500);
        expect([log, p.state.player_pos.x !== 1 || p.state.player_pos.y !== 2]).toEqual([['handed over A'], true]);
        gs.currentMana = 1.5 * stepPrice({ world: p.world, region: p.currentRegionId });
        run(60000);
        expect([log.filter((l) => !l.startsWith('reset')), queueState(), p.state.player_pos]).toEqual([['handed over A', 'answered false'], ['A', 'idle', 0, false], { x: 1, y: 2 }]);
    });
    it.each([
        [false, ['answered false', 'reset A>A', 'loopState:loopReset', 'loops:manaRanOut'], 'idle'],
        [true, ['answered false', 'reset A>A', 'loopState:loopReset'], 'running'],
    ])('out of mana, Auto-restart %j: Loops is told once, after the new loop, not that the Bot could not finish; with it on the queue goes on', (auto, told, state) => {
        publicFunction('loops', 'announceForeignNewLoop', (d) => ls.announceForeignNewLoop(d));
        worlds.A.manaEnabled = true;
        ls.setAutoRestartQueue(auto);
        for (const event of ['loopState:loopReset', 'loops:manaRanOut', 'loops:botStopped']) bus.subscribe(event, () => log.push(event));
        underWay();
        gs.currentMana = 1.5 * stepPrice({ world: p.world, region: p.currentRegionId });
        for (let i = 0; i < 4000 && !log.includes('loopState:loopReset'); i++) run(15);
        expect([log, queueState()]).toEqual([told, ['A', state, 0, false]]);
        gs.currentMana = 1e6;
        run(9000);
        centralRegistry.publicFunctions.get('loops')?.delete('announceForeignNewLoop');
        expect(log.slice(told.length, told.length + 3)).toEqual(auto ? ['handed over A', 'walk A>B', 'answered true'] : []);
    });
    it('a hazard that moves up and down in front of the exit: it waits for it, is not hit, and stays', () => {
        worlds.A.hazards = [{ id: 'h', shape: 'linear', tiles: [0, 1, 2, 3, 4].map((y) => ({ x: 6, y })), cycleLength: 8, phase: 0 }];
        for (const y of [0, 1, 3, 4]) worlds.A.tiles[y * 9 + 5] = TILE_WALL; // the way east is the row 2
        const hit = vi.spyOn(p, '_fireHazardTeleport');
        const phases = new Set();
        const tick = p._tickHazards.bind(p);
        p._tickHazards = (at) => { const trapped = tick(at); phases.add(worlds.A.hazards[0].phase); return trapped; };
        blocks(['explore', 'B']);
        play();
        expect([log, hit.mock.calls.length, phases.size]).toEqual([[...EXPLORED, 'handed over A', 'walk A>B', 'answered true'], 0, 8]);
    });
});

/** CLOSE in the maze lab: the same world object takes the edited room. */
const closeWithWalls = (cells) => {
    const { world } = p;
    const next = structuredClone(world);
    for (const [x, y] of cells) expect(applyEditOp(next, { op: 'setTile', x, y, tile: 'wall' }).ok).toBe(true);
    expect([p.adoptRoomFromLab(world, next), p.world === world]).toEqual([true, true]);
};

it('CLOSE in the maze lab cuts the queue\'s walk off: it ends, the queue is answered once, the player stays (S5 maze-panel-edit-in-lab)', () => {
    underWay();
    closeWithWalls([0, 1, 2, 3, 4].map((y) => [7, y]));
    run(30000);
    expect([log, queueState(), mazeState().slice(0, 2)]).toEqual([['answered false'], ['A', 'idle', 0, false], [false, false]]);
});
