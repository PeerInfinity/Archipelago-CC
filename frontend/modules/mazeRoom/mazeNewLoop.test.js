/**
 * A new loop in the maze (⚖ the maintainer 2026-12-21, 0abe1df1, 6dbfdb3c), with the REAL LoopState, GameState, panel, walker
 * and one bus between them. S (the start) and A are maze rooms; the queue is S → A → B. The dispatcher does what the app's
 * does: a region move loads the room, then gameState has the player there.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { LoopState } from '../loops/loopState.js';
import { installRafShim, makeStubStateManager, uninstallRafShim } from '../loops/testHarness.js';
import { createGameStateSingleton, _testOnly_resetGameStateSingleton } from '../gameState/singleton.js';
import { fireLoopResetTeleport } from '../resourceChannels/resourceChannelsLibrary.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import stateManagerProxySingleton from '../stateManager/stateManagerProxySingleton.js';
import { PlaybackBotUI } from '../playbackBot/playbackBotUI.js';
import { MazeRoomUI } from './mazeRoomUI.js';
import { _testOnly_resetModuleState } from './index.js';
import { createWorld, setItem } from './mazeRoomEngine.js';
import { moveEntry, waitEntry } from './mazeKeys.js';

beforeAll(installRafShim);
afterAll(uninstallRafShim);

const OTHER = { S: 'A', A: 'B' };
let gs, loops, panel, log, sent, worlds, unsubs, hear;

/** A room 9 wide: the entrance (1,2), a mana tile (3,2), an exit at (8,2) and, in A, a check at (2,2) and one ON the exit. */
function room(id) {
    const world = createWorld(9, 5, { entrance: { x: 1, y: 2 },
        itemLib: { gem: { name: 'Gem' } },
        exits: [{ exit_id: 'E', x: 8, y: 2, side: 'E', exitName: `from ${id}`, targetRegion: OTHER[id] }] });
    world.manaEnabled = true;
    world.manaTiles.set('3,2', 5);
    world.itemLocationNames = new Map();
    for (const [x, name] of id === 'A' ? [[2, 'check'], [8, 'door check']] : []) {
        setItem(world, x, 2, 'gem');
        world.itemLocationNames.set(`${x},2`, name);
    }
    return world;
}

const at = () => `${gs.getCurrentRegion()} ${panel.currentRegionId} ${panel.state.player_pos.x}`;
const count = (name) => log.filter((n) => n === name).length;
const hand = (entry) => panel._executeQueueAction(entry);
const stand = (x) => { panel.state = { ...panel.state, player_pos: { x, y: 2 } }; };
/** The player drives the block A by hand (Manual or Record), with `mana` left. */
function drive(mode, mana) {
    gs.setCurrentRegion('A');
    load('A');
    loops.setBlockMode('A', 1, mode);
    loops.currentActionIndex = 1;
    loops.currentAction = loops.getActionQueue()[1];
    loops.isProcessing = true;
    loops._processFrame(1);
    loops._processFrame(20);
    expect(loops.livePlayRegion()).toBe('A');
    gs.currentMana = mana;
    log.length = 0;
}
/** Loops hands the queue's walk in A to the panel. */
function walk() {
    gs.setCurrentRegion('A');
    load('A');
    loops.currentActionIndex = 1;
    loops.currentAction = loops.getActionQueue()[1];
    loops.isProcessing = true;
    gs.currentMana = 5000; // the check on the way costs more than a loop holds
    loops._beginDelegatedAction();
    vi.advanceTimersByTime(700);
    expect([!!panel._loopsDrivenAction, panel.state.player_pos.x > 1]).toEqual([true, true]);
    log.length = 0;
}
const load = (id) => panel.applyLoadedRegion({ region_id: id, world: worlds[id] });

beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    _testOnly_resetModuleState();
    _testOnly_resetGameStateSingleton();
    substrateRegistry.clear();
    centralRegistry.publicFunctions.clear();
    log = [];
    sent = [];
    unsubs = [];
    hear = () => {};
    const bus = {
        publish: (e, d) => { log.push(e); eventBus.registerPublisher(e, 'test'); eventBus.publish(e, d, 'test'); },
        subscribe: (e, cb) => { eventBus.subscribe(e, cb, 'test'); unsubs.push(() => eventBus.unsubscribe(e, cb, 'test')); return () => {}; },
    };
    eventBus.registerPublisher('loops:substrateActionCompleted', 'mazeRoom');
    const answered = (d) => log.push(`answered ${d.completed}`);
    eventBus.subscribe('loops:substrateActionCompleted', answered, 'test');
    unsubs.push(() => eventBus.unsubscribe('loops:substrateActionCompleted', answered, 'test'));
    gs = createGameStateSingleton(bus);
    vi.spyOn(stateManagerProxySingleton, 'getLatestStateSnapshot').mockReturnValue({ inventory: {}, checkedLocations: [] });
    vi.spyOn(stateManagerProxySingleton, 'getSnapshot').mockReturnValue({ inventory: {}, checkedLocations: [] });
    vi.spyOn(stateManagerProxySingleton, 'pingWorker').mockReturnValue(new Promise(() => {}));
    worlds = { S: room('S'), A: room('A') };
    const dispatcher = {
        publish: (name, data) => {
            if (name === 'user:regionMove') {
                // procgenPlayer asks the loop-mode gate about every move
                if (!loops.evaluateActionGate({ kind: 'move', regionName: data.sourceRegion, eventName: name, data }).allowed) {
                    log.push(`refused ${data.targetRegion}`);
                    return;
                }
                log.push(`move ${data.targetRegion}`);
                if (worlds[data.targetRegion]) load(data.targetRegion);
                gs.setCurrentRegion(data.targetRegion, data.fromReset ? { fromReset: true } : {});
                hear(data);
            } else if (name === 'system:locationCheck') {
                log.push('check');
                sent.push({ ...data, playerAt: at(), gate: loops.evaluateActionGate({ kind: 'location', regionName: data.regionName, eventName: name, data }).allowed });
            }
        },
        publishToNextModule: () => {},
    };
    loops = new LoopState();
    loops.setDependencies({ eventBus: bus, stateManager: makeStubStateManager(), dispatcher,
        gameState: { getState: () => gs, getPath: () => gs.getPath(), getCurrentRegion: () => gs.getCurrentRegion(), clearPath: () => gs.clearPath() } });
    substrateRegistry.register({ id: 'maze', label: 'Maze', panelComponentType: 'mazeRoomPanel', loadRegionEvent: 'maze:loadRegion',
        captureShape: 'fine', loopSupport: { queueActions: ['regionMove', 'locationCheck'], manual: true, record: true, playback: true } });
    centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', (r) => (worlds[r] ? { substrate: 'maze', manaEnabled: true } : null));
    centralRegistry.registerPublicFunction('loops', 'gateSubstrateAction', (q) => loops.evaluateActionGate(q).allowed);
    centralRegistry.registerPublicFunction('loops', 'livePlayRegion', () => loops.livePlayRegion());
    centralRegistry.registerPublicFunction('loops', 'getLoopStartRegion', () => 'S');
    centralRegistry.registerPublicFunction('loops', 'announceForeignNewLoop', (d) => loops.announceForeignNewLoop(d));
    MazeRoomUI.moduleApis = { dispatcher };
    panel = new MazeRoomUI(null, {});
    panel.render = () => {};
    gs.setStartRegions(['S']);
    gs.setCurrentRegion('S');
    load('S');
    gs.setLoopModeActive(true);
    panel._isLoopModeActive = true;
    gs.updatePath('A', 'from S', 'S');
    gs.updatePath('B', 'from A', 'A');
    log.length = 0;
});
afterEach(() => { for (const u of unsubs) u(); panel.destroy(); MazeRoomUI.moduleApis = undefined; vi.useRealTimers(); vi.restoreAllMocks(); });

const WAYS = {
    Restart: () => loops.restartFromStart(),
    'Restart, paused': () => loops.restartFromStart({ autoStart: false }),
    'Clear Queue': () => loops.clearQueue(),
    'a finished queue run again': () => { loops.stopProcessing(); loops.currentActionIndex = 99; loops.isPaused = true; loops.setPaused(false); },
    'out of mana on the queue\'s own frame': () => { gs.currentMana = 0; loops._maybeResetForOOM(); },
    'a game\'s own mana-out': () => fireLoopResetTeleport({ sourceRegion: 'A', dispatcher: MazeRoomUI.moduleApis.dispatcher }),
    'auto-restart at the queue\'s end': () => {
        loops.setAutoRestartQueue(true);
        loops.currentActionIndex = 1;
        loops.currentAction = loops.getActionQueue()[1];
        loops._passManaSpent = 5;
        loops._completeCurrentAction();
    },
};

describe('every way in: one reset, one move, one end, and the maze is new', () => {
    for (const [way, act] of Object.entries(WAYS)) {
        for (const here of ['S', 'A']) {
            it(`${way}, the player in ${here}`, () => {
                gs.setCurrentRegion(here);
                load(here);
                gs.deductMana(10);
                panel._visualizer.claimConsumable(here, 3, 2);
                panel._visualizer.walkToTile({ x: 6, y: 2 }); // the player's own walk
                panel._visualizer.play();
                vi.advanceTimersByTime(700);
                expect([panel.state.player_pos.x > 1, panel._visualizer.isRunning()]).toEqual([true, true]);
                log.length = 0;
                act();
                expect(log.filter((n) => ['gameState:loopReset', 'move S', 'loopState:loopReset', 'loopState:processingStarted'].includes(n)).slice(0, 3))
                    .toEqual(['gameState:loopReset', 'move S', 'loopState:loopReset']);
                expect([count('gameState:loopReset'), count('move S'), count('loopState:loopReset')]).toEqual([1, 1, 1]);
                expect([at(), gs.getCurrentMana(), panel._visualizer.isConsumableCollected(here, 3, 2)]).toEqual(['S S 1', gs.getMaxMana(), false]);
                vi.advanceTimersByTime(20000);
                expect([at(), panel._visualizer.isRunning(), panel._visualizer.getState().target]).toEqual(['S S 1', false, null]);
            });
        }
    }
    for (const way of Object.keys(WAYS)) {
        it(`${way}: the player's own walk in A, taken out of the room by the new loop, is ended once`, () => {
            gs.setCurrentRegion('A');
            load('A');
            panel._visualizer.walkToTile({ x: 6, y: 2 });
            panel._visualizer.play();
            vi.advanceTimersByTime(700);
            const walker = panel._visualizer;
            const found = [];
            const real = walker.endWalk.bind(walker);
            vi.spyOn(walker, 'endWalk').mockImplementation(() => {
                found.push(walker.isRunning() || walker.getState().target !== null);
                real();
            });
            const left = vi.spyOn(panel, '_endWalkOfTheRoomLeft');
            const leaving = [];
            const under = panel._endWalkUnderWay.bind(panel);
            vi.spyOn(panel, '_endWalkUnderWay').mockImplementation(() => {
                leaving.push(walker.isRunning() || walker.getState().target !== null);
                under();
            });
            WAYS[way]();
            vi.advanceTimersByTime(20000);
            expect(left).toHaveBeenCalled(); // the room was left, and the leaving asked
            // The new loop ends it and leaving finds nothing; at the queue's end the completed move to B leaves first, and ends it.
            const byLeaving = way === 'auto-restart at the queue\'s end';
            expect([found.filter(Boolean), leaving.filter(Boolean)]).toEqual([[true], byLeaving ? [true] : []]);
        });
    }
    it('an own walk in the bar, an Explore and a replay are over too', () => {
        panel._directExploreActive = true;
        panel._replayDriver = setInterval(() => {}, 100);
        loops.restartFromStart();
        expect([panel._directExploreActive, panel._replayDriver]).toEqual([false, null]);
    });
});

describe('a walk the queue drives', () => {
    it('Restart: it is over and answers nothing; the queue runs on from its first action', () => {
        walk();
        loops.restartFromStart();
        expect([loops.isProcessing, loops.currentActionIndex]).toEqual([true, 0]);
        vi.advanceTimersByTime(20000);
        expect([log.filter((n) => n.startsWith('answered')), loops.livePlayRegion(), at()]).toEqual([[], 'S', 'S S 1']); // it reached the start room's own block
    });
    it('Restart: the new loop has ended it before the room is left, so leaving finds nothing to end or answer', () => {
        walk();
        const found = [];
        const real = panel._endWalkUnderWay.bind(panel);
        vi.spyOn(panel, '_endWalkUnderWay').mockImplementation(() => {
            found.push({ walks: panel._visualizer.isWalking(), target: panel._visualizer.getState().target, driven: panel._loopsDrivenAction ?? null });
            real();
        });
        loops.restartFromStart();
        expect(found.length).toBeGreaterThan(0); // the load of the start room asks
        for (const f of found) expect(f).toEqual({ walks: false, target: null, driven: null });
        expect(log.filter((n) => n.startsWith('answered'))).toEqual([]);
    });
    it('Restart: the new loop\'s own walk is not ended by the room it left; it goes on through its exit and is answered', () => {
        walk();
        const entry = substrateRegistry.get('maze'); // the start room's block is the Bot's: the queue hands its walk to the panel
        substrateRegistry.clear();
        substrateRegistry.register({ ...entry, sharing: { mana: { loopActionDelegation: true } } });
        loops.setBlockMode('S', 1, 'bot');
        gs.maxMana = 5000; // the walk to the exit costs less
        const found = [];
        const real = panel._endWalkUnderWay.bind(panel);
        vi.spyOn(panel, '_endWalkUnderWay').mockImplementation(() => {
            found.push(!!panel._loopsDrivenAction || panel._visualizer.isRunning());
            real();
        });
        loops.restartFromStart();
        vi.advanceTimersByTime(20000);
        expect(log.filter((n) => n.startsWith('move') || n.startsWith('answered') || n === 'loops:substrateActionBegan'))
            .toEqual(['move S', 'loops:substrateActionBegan', 'move A', 'answered true']);
        expect([at(), found.filter(Boolean)]).toEqual(['A A 1', []]);
    });
    it('Clear Queue: it answers nothing, and the queue stays empty and stopped', () => {
        walk();
        loops.clearQueue();
        vi.advanceTimersByTime(20000);
        expect([log.filter((n) => n.startsWith('answered')), loops.isProcessing, loops.getActionQueue().length, at()]).toEqual([[], false, 0, 'S S 1']);
    });
    it('its own mana-out: the one answer comes before the reset, none after, and nothing of the step reaches the new room', () => {
        walk();
        const spent = vi.spyOn(gs, 'deductMana');
        const ticked = vi.spyOn(panel, '_tickAndCheckHazards');
        gs.currentMana = 0.001;
        vi.advanceTimersByTime(20000);
        const order = log.filter((n) => n.startsWith('answered') || n === 'gameState:loopReset' || n === 'move S');
        expect(order).toEqual(['answered false', 'gameState:loopReset', 'move S']);
        expect([spent.mock.calls.length, ticked.mock.calls.length, at(), gs.getCurrentMana()]).toEqual([1, 0, 'S S 1', gs.getMaxMana()]);
    });
    it('another world is loaded (new rules): the walk ends once and nothing answers into it; an ordinary new loop clears once', () => {
        const ended = vi.spyOn(panel, '_endWalkOfTheOldLoop');
        walk();
        loops.resetForNewRules();
        vi.advanceTimersByTime(20000);
        expect([ended.mock.calls.length, log.filter((n) => n.startsWith('answered')), panel._visualizer.isRunning()]).toEqual([1, [], false]);
        loops.clearQueue();
        expect(ended).toHaveBeenCalledTimes(2);
    });
    it('the last action of an auto-restarting queue ends on a check: nothing more of that step happens in the new room', () => {
        loops.setAutoRestartQueue(true);
        gs.clearPath();
        gs.updatePath('A', 'from S', 'S');
        gs.addLocationCheck('door check', 'A'); // the cell is an exit too
        walk();
        const stopped = vi.spyOn(panel._visualizer, '_stopGated');
        loops._passManaSpent = 5;
        vi.advanceTimersByTime(20000);
        expect(log.filter((n) => n.startsWith('move') || n === 'check' || n.startsWith('answered') || n === 'gameState:loopReset'))
            .toEqual(['check', 'answered true', 'gameState:loopReset', 'move S']);
        expect([at(), gs.getCurrentMana()]).toEqual(['S S 1', gs.getMaxMana()]);
        expect(stopped).not.toHaveBeenCalled(); // the exit is not asked about any more: a refusal would stop the new loop's walk
    });
});

describe('the turn count starts at 0, so the first report is no wait and the first real wait is a turn', () => {
    it('after a new loop at the start, whatever the old loop had counted', () => {
        panel._visualizer._state.turn = 5;
        panel._onVisualizerChange();
        const turns = vi.spyOn(panel, '_advanceWalkedEntry'); // a turn ticks off a row of the queue
        loops.restartFromStart();
        panel._loopsDrivenAction = { type: 'regionMove', sourceRegion: 'S', destinationRegion: 'A' };
        panel._onVisualizerChange();
        expect([panel.state.turn, panel._visualizer._state.turn, turns.mock.calls.length]).toEqual([0, 0, 0]);
        panel._visualizer._state.turn += 1;
        panel._onVisualizerChange();
        expect(turns).toHaveBeenCalledTimes(1);
    });
});

describe('the Playback Bot goes on with its list after a new loop', () => {
    it.each([['S', 'far gem'], ['A', 'far gem']])('while it walks in %s to "%s"', async (region, target) => {
        gs.setLoopModeActive(false); // in Loop mode its runner plays the queue instead (`loops/newLoopSequence.test.js`)
        panel._isLoopModeActive = false;
        setItem(worlds[region], 6, 2, 'gem');
        worlds[region].itemLocationNames.set('6,2', target);
        const steps = [{ region: 'S', exitUsed: null }, { region: 'A', exitUsed: 'from S' }];
        const bot = new PlaybackBotUI({
            getSphereData: () => [{ sphereIndex: 0, fractionalIndex: 1, locations: [target] }],
            getStaticData: () => ({ regions: new Map(['S', 'A'].map((id) => [id, { locations: id === region ? [{ name: target }] : [] }])) }),
            getActiveController: () => panel.getPlaybackController(),
            pathFinder: { findPathWithExits: (from, to) => (from === 'S' && to === 'A' ? { steps, length: 1 } : null) },
        });
        hear = (data) => bot.onRegionMove(data);
        if (region === 'A') { load('A'); gs.setCurrentRegion('A'); }
        bot.onRegionMove({ targetRegion: region });
        bot.play();
        await vi.advanceTimersByTimeAsync(300);
        expect([panel._visualizer.isRunning(), sent.some((s) => s.locationName === target)]).toEqual([true, false]);
        log.length = 0;
        sent.length = 0;
        gs.currentMana = 0;
        fireLoopResetTeleport({ sourceRegion: region, dispatcher: MazeRoomUI.moduleApis.dispatcher });
        expect([count('gameState:loopReset'), at()]).toEqual([1, 'S S 1']);
        await vi.advanceTimersByTimeAsync(20000);
        expect(sent.map((s) => s.locationName).at(-1)).toBe(target);
    });
});

describe('the last mana by hand in a Loops block', () => {
    for (const mode of ['manual', 'record']) {
        it(`${mode}: a step on a check: the check counts once, told at the start, and the rest of the step is dropped`, () => {
            drive(mode, 0.001);
            const ticked = vi.spyOn(panel, '_tickAndCheckHazards');
            hand(moveEntry('E'));
            expect(sent).toEqual([{ locationName: 'check', regionName: 'A', playerAt: 'S S 1', gate: true }]);
            expect([count('gameState:loopReset'), count('move S'), count('loopState:loopReset')]).toEqual([1, 1, 1]);
            expect([at(), gs.getCurrentMana(), ticked.mock.calls.length, panel.state.turn]).toEqual(['S S 1', gs.getMaxMana(), 0, 0]);
            expect([loops._recordingBlock, loops._liveCaptureBuffer, panel._directWalkItems ?? []]).toEqual([null, [], []]);
        });
        it(`${mode}: a check ON an exit: the check counts, the exit is not taken`, () => {
            drive(mode, 0.001);
            stand(7);
            hand(moveEntry('E'));
            expect([sent.map((s) => s.locationName), log.filter((n) => n.startsWith('move')), at()]).toEqual([['door check'], ['move S'], 'S S 1']);
        });
        it(`${mode}: a wait: one new loop, and the XP goes to the room it was paid in`, () => {
            drive(mode, 0.001);
            const xp = vi.spyOn(gs, 'addRegionXP');
            hand(waitEntry());
            expect([count('gameState:loopReset'), at(), xp.mock.calls.map((c) => c[0])]).toEqual([1, 'S S 1', ['A']]);
        });
    }
    it('playback: a replayed step is a step by hand here: the check counts, once', () => {
        drive('manual', 0.001);
        expect(panel._replaySavedActions([moveEntry('E'), moveEntry('E')], {})).toBe(true);
        vi.advanceTimersByTime(20000);
        expect([sent.map((s) => [s.locationName, s.playerAt]), at(), count('gameState:loopReset')]).toEqual([[['check', 'S S 1']], 'S S 1', 1]);
    });
    describe('loop mode off: the maze starts the new loop itself', () => {
        let queued;
        beforeEach(() => {
            queued = gs.getPath();
            gs.setLoopModeActive(false);
            panel._isLoopModeActive = false;
            for (const x of [2, 8]) {
                setItem(worlds.S, x, 2, 'gem');
                worlds.S.itemLocationNames.set(`${x},2`, `start ${x}`);
            }
            gs.currentMana = 0.001;
            log.length = 0;
        });
        it.each([[1, 'start 2'], [7, 'start 8']])('in the start room, from x = %i: the check counts, an exit there is not taken', (x, name) => {
            stand(x);
            hand(moveEntry('E'));
            expect([sent.map((s) => s.locationName), log.filter((n) => n.startsWith('move')), at(), gs.getCurrentMana()])
                .toEqual([[name], ['move S'], 'S S 1', gs.getMaxMana()]);
        });
        it('a loop that the panel started itself says nothing about a later step, also when new rules count from 0 again', () => {
            hand(moveEntry('E')); // the panel's own new loop
            gs.setLoopModeActive(true);
            gs.setPath(queued); // it went with Loop mode
            panel._isLoopModeActive = true;
            gs.loopResetCount = 0;
            drive('manual', 0.001);
            sent.length = 0;
            hand(moveEntry('E'));
            expect([gs.loopResetCount, sent.map((s) => s.locationName)]).toEqual([1, ['check']]);
        });
        it('in another room: the room is gone before the check is told, as before', () => {
            gs.setCurrentRegion('A');
            load('A');
            hand(moveEntry('E'));
            expect([sent, at(), count('gameState:loopReset')]).toEqual([[], 'S S 1', 1]);
        });
    });
    it('control: with mana left the same step sends the check in its own room', () => {
        drive('manual', 90);
        hand(moveEntry('E'));
        expect([sent.map((s) => [s.locationName, s.playerAt]), at(), count('gameState:loopReset')]).toEqual([[['check', 'A A 2']], 'A A 2', 0]);
    });
});
