/**
 * nes-maze-rom S19 (⚖ the maintainer 2026-12-21 662fd934, f177db48): the Playback Bot and the Loops queue walk on the JS engine,
 * so while the NES view plays the room their walks stop once, by name, and a walk started by hand ends without a word.
 *
 * Real: `MazeRoomUI` with its walker, `LoopState`, `GameState`, `PlaybackBotUI` with its `LoopModeRunner`, the event bus.
 * Stand-ins: the NES view (`views`: its line, and a build the test can hold), and the chain that loads a room at a move.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const settings = vi.hoisted(() => ({ view: 'nes', async getSetting(_k, d) { return this.view ?? d; }, async updateSetting() { return true; } }));
vi.mock('../../app/core/settingsManager.js', () => ({ default: settings }));
const nes = vi.hoisted(() => ({ views: [], hold: null, refuse: null }));
vi.mock('../nesMaze/nesMazeView.js', () => ({
    NesMazeView: class {
        constructor(opts) { Object.assign(this, { opts, said: [], session: null, building: false, lastRefusal: null, followed: [] }); nes.views.push(this); }
        async buildRom() {
            this.building = true;
            await nes.hold;
            this.building = false;
            this.lastRefusal = nes.refuse;
            this.session = nes.refuse ? null : { finishStep() {} };
            return this.session;
        }
        follow(at) { this.followed.push(at); }
        _say(text, refusal) { this.said.push([text, refusal]); }
        destroy() {}
        releaseKeys() {}
        handleKey() {}
    },
}));

const { installRafShim, uninstallRafShim, makeStubStateManager } = await import('../loops/testHarness.js');
const { default: eventBus } = await import('../../app/core/eventBus.js');
const { centralRegistry } = await import('../../app/core/centralRegistry.js');
const { substrateRegistry } = await import('../shared/procgen/substrateRegistry.js');
const { createGameStateSingleton, _testOnly_resetGameStateSingleton } = await import('../gameState/singleton.js');
const { LoopState } = await import('../loops/loopState.js');
const { blockKeyOf, resolveQueueBlocks } = await import('../loops/blockIdentity.js');
const { PlaybackBotUI } = await import('../playbackBot/playbackBotUI.js');
const { PLAYBACK_WALK_FAILED_EVENT } = await import('../procgenCore/playbackEvents.js');
const { MazeRoomUI, NES_NEEDS_JS, NES_VIEW_REFUSAL, RULES_PENDING_REFUSAL } = await import('./mazeRoomUI.js');
const { _testOnly_resetModuleState } = await import('./index.js');
const { createWorld } = await import('./mazeRoomEngine.js');
const { moveEntry } = await import('./mazeKeys.js');
await import('../nesMaze/nesMazeView.js'); // the panel's first import of it must not outlast `settle`

beforeAll(installRafShim);
afterAll(uninstallRafShim);

const ROOMS = ['S', 'A', 'B'];
const NEXT = { S: 'A', A: 'B', B: 'S' };
/** A 9x5 open room: in at 1,2, out at 8,2 to the next room; B holds the one check. */
function room(id) {
    const w = createWorld(9, 5, { entrance: { x: 1, y: 2 }, exits: [{ exit_id: `${id}-E`, x: 8, y: 2, side: 'E', exitName: `to ${NEXT[id]}`, targetRegion: NEXT[id] }] });
    if (id === 'B') { w.items.set('4,2', 'Gem'); w.itemLocationNames = new Map([['4,2', 'Spot']]); }
    return w;
}

let p, gs, loops, bot, heard, offs, checked, mazes, worlds;
const on = (event, handler) => { eventBus.subscribe(event, handler, 'test'); offs.push(() => eventBus.unsubscribe(event, handler, 'test')); };
const PUBLISHERS = {
    gameState: ['gameState:regionChanged', 'gameState:loopReset', 'gameState:manaChanged'],
    loops: ['loops:substrateActionBegan', 'loops:actionRefused', 'loopState:botWalkFailed', 'loopState:loopReset', 'loopState:queueCompleted',
        'loopState:actionCompleted', 'loopState:manualEntered', 'loopState:pauseStateChanged', 'loopState:queuePausedUntilReset'],
    mazeRoom: ['loops:substrateActionCompleted', 'loops:canRecordChanged', PLAYBACK_WALK_FAILED_EVENT],
    playbackBot: ['playbackBot:loopRunFailed'],
};
const count = (event) => heard.filter(([e]) => e === event).length;
const of = (event) => heard.filter(([e]) => e === event).map(([, d]) => d);
const settle = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const at = () => `${p.state.player_pos.x},${p.state.player_pos.y}`;
const said = () => nes.views.flatMap((v) => v.said);

/** One `user:regionMove`, as the app plays it: the room is loaded first, then gameState takes the region. */
function move({ targetRegion, exitName = null, fromReset = false }) {
    heard.push(['move', targetRegion]);
    if (mazes.includes(targetRegion)) p.applyLoadedRegion({ region_id: targetRegion, world: worlds[targetRegion], arrivedFrom: null });
    gs.setCurrentRegion(targetRegion, { ...(fromReset ? { fromReset } : {}), ...(exitName ? { exitName } : {}) });
}

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    let clock = 1000;
    globalThis.requestAnimationFrame = (cb) => setTimeout(() => { clock += 16; cb(clock); }, 16);
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
    _testOnly_resetModuleState();
    _testOnly_resetGameStateSingleton();
    substrateRegistry.clear();
    centralRegistry.publicFunctions.clear();
    Object.assign(settings, { view: 'nes' });
    Object.assign(nes, { views: [], hold: null, refuse: null });
    [heard, offs, checked, mazes] = [[], [], [], [...ROOMS]];
    worlds = Object.fromEntries(ROOMS.map((id) => [id, room(id)]));
    for (const [module, events] of Object.entries(PUBLISHERS)) for (const e of events) { eventBus.registerPublisher(e, module); on(e, (d) => heard.push([e, d])); }
    const as = (module) => ({ subscribe: (e, h) => { eventBus.subscribe(e, h, module); offs.push(() => eventBus.unsubscribe(e, h, module)); return () => eventBus.unsubscribe(e, h, module); },
        unsubscribe: (e, h) => eventBus.unsubscribe(e, h, module), publish: (e, d) => { if (PUBLISHERS[module].includes(e)) eventBus.publish(e, d, module); } });
    gs = createGameStateSingleton(as('gameState'));
    const dispatcher = { publish: (e, d) => {
        if (e === 'user:regionMove') move(d);
        if (e.endsWith(':locationCheck') && !checked.includes(d.locationName)) checked.push(d.locationName);
    }, publishToNextModule: () => {} };
    MazeRoomUI.setModuleApis({ dispatcher, eventBus });
    p = new MazeRoomUI(null, {});
    p.render = () => {};

    substrateRegistry.register({ id: 'maze', label: 'Maze', panelComponentType: 'p', loadRegionEvent: 'x:load', sharing: { mana: { loopActionDelegation: true } },
        getPlaybackController: () => p.getPlaybackController(), takeLastRecording: () => null,
        loopSupport: { queueActions: ['regionMove', 'locationCheck'], manual: true, record: true, playback: true, customQueues: true } });
    const reg = (m, n, f) => centralRegistry.registerPublicFunction(m, n, f);
    reg('procgenPlayer', 'getRegionInfo', (r) => (mazes.includes(r) ? { substrate: 'maze', manaEnabled: true } : null));
    reg('loops', 'getLoopStartRegion', () => 'S');
    const stateManager = { ...makeStubStateManager(), getLatestStateSnapshot: () => ({ checkedLocations: [...checked], inventory: {} }) };
    loops = new LoopState();
    loops.setDependencies({ eventBus: as('loops'), stateManager, dispatcher,
        gameState: { getState: () => gs, getPath: () => gs.getPath(), getCurrentRegion: () => gs.getCurrentRegion(), getQueueEndRegion: () => gs.getLastRegionInPath(), clearPath: () => gs.clearPath() } });
    loops.costDataManager = { isLoaded: () => true, getCost: () => 1, getRegionMoveCost: () => 1 };
    vi.spyOn(loops, '_calculateActionCost').mockReturnValue(1);
    gs.setStartRegions(['S']);
    bot = new PlaybackBotUI({
        getSphereData: () => [{ sphereIndex: 0, fractionalIndex: 1, locations: ['Spot'] }],
        getStaticData: () => ({ regions: new Map([['B', { name: 'B', locations: [{ name: 'Spot' }], exits: [] }]]), locations: new Map([['Spot', { name: 'Spot', parent_region: 'B' }]]) }),
        getActiveController: () => p.getPlaybackController(),
        isLoopModeActive: () => gs.isLoopModeActive, getCurrentRegion: () => gs.getCurrentRegion(),
        loopRunnerDeps: {
            getLoopState: () => loops, getGameState: () => gs, getStartRegion: () => 'S',
            exitsOf: (r) => [{ name: `to ${NEXT[r]}`, to: NEXT[r] }], locationsOf: (r) => (r === 'B' ? ['Spot'] : []),
            isLocationCheckable: (l) => !checked.includes(l), discovery: null, isDiscoveryActive: () => false,
            isSubstrateRegion: (r) => mazes.includes(r), regionOfLocation: () => 'B', subscribe: as('playbackBot').subscribe,
            queueBlocks: () => resolveQueueBlocks(loops.getActionQueue()).visits, blockKeyOf, supportsQueueAction: () => true,
            getSnapshot: () => ({ checkedLocations: [...checked], inventory: {} }),
            onFailed: (plan) => eventBus.publish('playbackBot:loopRunFailed', plan, 'playbackBot'),
        },
    });
    vi.spyOn(bot, '_nextLoopTarget').mockImplementation(() => (checked.includes('Spot') ? null : { locationName: 'Spot', regionName: 'B' }));
});
afterEach(async () => {
    bot.getLoopRunner().stop();
    loops.stopProcessing();
    loops.stopTimeDrain();
    p.destroy();
    for (const off of offs) off();
    MazeRoomUI.moduleApis = undefined;
    vi.useRealTimers();
    vi.restoreAllMocks();
});

/** The player in `region`, the view `settings.view` settled there. */
async function enter(region) { move({ targetRegion: region }); await settle(); heard.length = 0; }
const MOVES = [{ type: 'regionMove', sourceRegion: 'S', destinationRegion: 'A', exitUsed: 'to A', instanceNumber: 1 },
    { type: 'regionMove', sourceRegion: 'A', destinationRegion: 'B', exitUsed: 'to B', instanceNumber: 1 }];
/** The queue S > A > B, every maze block in `mode`, started from the start room by the Loops panel. */
function startQueue(mode = 'bot') {
    gs.setLoopModeActive(true);
    gs.setPath(MOVES.map((m) => ({ ...m })));
    for (const r of ['S', 'A']) if (mazes.includes(r)) loops.setBlockMode(r, 1, mode);
    heard.length = 0;
    loops.restartFromStart({ autoStart: true });
}
/** Loops and the NES view say it once each, and nothing walks or waits for an answer. */
function refusedOnce(region) {
    expect(of('loops:actionRefused').map((d) => [d.region, d.reason])).toEqual([[region, NES_NEEDS_JS]]);
    expect(said()).toEqual([[NES_VIEW_REFUSAL, true]]);
    expect([loops.isProcessing, loops._delegatedAction, p._loopsDrivenAction, p._visualizer.isRunning()]).toEqual([false, null, null, false]);
}

describe('the Bot in Loop mode, real panel and real runner', () => {
    it.each([['the start room', 'S'], ['the next room', 'A']])('JS control, the first maze block in %s: the bot walks the loop and finishes', async (_n, first) => {
        mazes = ROOMS.slice(ROOMS.indexOf(first));
        settings.view = 'js';
        gs.setLoopModeActive(true);
        await enter('S');
        await bot._playLoops();
        await settle(60000);
        expect([checked, bot.getStatus(), count('gameState:loopReset'), count('loops:actionRefused')]).toEqual([['Spot'], 'finished — 1 loop', 1, 0]);
    });

    it.each([['the start room', 'S'], ['the next room', 'A']])('NES, refused in %s: one try, one new loop, the bot off with the reason, and nothing after it', async (_n, first) => {
        mazes = ROOMS.slice(ROOMS.indexOf(first));
        gs.setLoopModeActive(true);
        await enter('S');
        await bot._playLoops();
        await settle(3000);
        const once = () => {
            refusedOnce(first);
            expect([count('gameState:loopReset'), count('loopState:botWalkFailed'), count('playbackBot:loopRunFailed')]).toEqual([1, 1, 1]);
            expect([bot.getStatus(), bot._isActive, bot.getLoopRunner().isActive()]).toEqual([`stopped — the Bot block in ${first}: ${NES_NEEDS_JS}`, false, false]);
        };
        once();
        const moves = count('move');
        await settle(60000);
        once();
        expect([count('move'), checked]).toEqual([moves, []]);
    });
});

describe('the bot outside Loop mode', () => {
    const TO_NEXT = { kind: 'exit', name: 'to A' };
    it('walkTo, play, step and instant under the NES view: the JS player stays, the bot is told once, late and by name', async () => {
        await enter('S');
        const c = p.getPlaybackController();
        const answers = [];
        on(PLAYBACK_WALK_FAILED_EVENT, (d) => { answers.push(d); bot.onWalkFailed(d); });
        bot._currentRegion = 'S';
        expect([c.walkTo(TO_NEXT), answers]).toEqual([true, []]);
        c.play(4);
        c.step();
        c.instant();
        await settle(20000);
        expect(answers).toEqual([{ substrate: 'maze', target: TO_NEXT, reason: NES_NEEDS_JS }]);
        expect([at(), count('move'), p._visualizer.isRunning()]).toEqual(['1,2', 0, false]);
        expect(bot.getStatus()).toBe(`error: S: the bot cannot walk to exit "to A" — ${NES_NEEDS_JS}`);
        expect(said().every(([t, refusal]) => t === NES_VIEW_REFUSAL && refusal)).toBe(true);
    });

    it('JS control: the same walk goes out', async () => {
        settings.view = 'js';
        await enter('S');
        p.getPlaybackController().walkTo(TO_NEXT);
        p.getPlaybackController().play(4);
        await settle(20000);
        expect(of('move')[0]).toBe('A');
    });

    it('its walk through the exit is done: the NES view coming up in the next room has nothing to tell it', async () => {
        settings.view = 'js';
        await enter('S');
        p.getPlaybackController().walkTo(TO_NEXT);
        p.getPlaybackController().play(4);
        settings.view = 'nes';
        await settle(20000);
        expect([of('move'), count(PLAYBACK_WALK_FAILED_EVENT), said(), p._visualizer.isRunning()]).toEqual([['A'], 0, [], false]);
    });
});

describe('the NES view comes up at a region load: a walk ends once, with one answer', () => {
    /** `start` a walk in S in the JS view, then the NES setting, then `load`. */
    async function overtaken(start, load) {
        settings.view = 'js';
        await enter('S');
        start();
        await settle(700);
        expect([p._visualizer.isRunning(), at() === '1,2']).toEqual([true, false]);
        const ends = vi.spyOn(p._visualizer, 'endWalk');
        settings.view = 'nes';
        load();
        const atTheLoad = ends.mock.calls.length;
        await settle(20000);
        expect([p._visualizer.isRunning(), p._visualizer.getState().target]).toEqual([false, null]);
        return [atTheLoad, ends.mock.calls.length];
    }
    const elsewhere = () => move({ targetRegion: 'B' });
    const play = () => p._visualizerWalk('play', 4);

    it('a walk by hand (▶): leaving the room ends it (`_endWalkOfTheRoomLeft`), the NES view finds none, and no word', async () => {
        expect(await overtaken(play, elsewhere)).toEqual([1, 1]);
        expect([said(), of('loops:substrateActionCompleted'), count(PLAYBACK_WALK_FAILED_EVENT)]).toEqual([[], [], 0]);
    });

    it('the bot\'s walk, which leaving does not end: the NES view ends it. Its goal went with the room, so the bot is told at its next walk', async () => {
        const c = p.getPlaybackController();
        expect(await overtaken(() => { c.walkTo({ kind: 'exit', name: 'to A' }); c.play(4); }, elsewhere)).toEqual([0, 1]);
        expect([count(PLAYBACK_WALK_FAILED_EVENT), said()]).toEqual([0, []]);
        c.walkTo({ kind: 'location', name: 'Spot' });
        c.play(4);
        await settle(20000);
        expect(of(PLAYBACK_WALK_FAILED_EVENT).map((d) => [d.target.name, d.reason])).toEqual([['Spot', NES_NEEDS_JS]]);
        expect([at(), checked]).toEqual(['1,2', []]);
    });

    it('the bot begins while the ROM is built: told once, when it stands', async () => {
        let built;
        nes.hold = new Promise((r) => { built = r; });
        move({ targetRegion: 'B' });
        await settle();
        const c = p.getPlaybackController();
        c.walkTo({ kind: 'exit', name: 'to S' });
        c.play(4);
        await settle(500);
        expect([p._visualizer.isRunning(), said()]).toEqual([true, []]);
        built();
        await settle(20000);
        expect(of(PLAYBACK_WALK_FAILED_EVENT).map((d) => [d.target.name, d.reason])).toEqual([['to S', NES_NEEDS_JS]]);
        expect([said(), p._visualizer.isRunning()]).toEqual([[[NES_VIEW_REFUSAL, true]], false]);
        expect([p.message, p._queueRefusal].includes(RULES_PENDING_REFUSAL)).toBe(false); // the JS view keeps no word of it
    });

    it('the queue\'s walk: leaving the room drops it with no answer (Loops hears of the move itself), and the NES view has none to give', async () => {
        const drive = () => { gs.setLoopModeActive(true); loops.currentAction = { ...MOVES[0], pathIndex: 0 }; loops.isProcessing = true; loops._beginDelegatedAction(); };
        const load = () => p.applyLoadedRegion({ region_id: 'B', world: worlds.B, arrivedFrom: null });
        expect(await overtaken(drive, load)).toEqual([1, 1]);
        expect([of('loops:substrateActionCompleted'), count('loops:actionRefused'), said(), p._loopsDrivenAction]).toEqual([[], 0, [], null]);
    });

    /** The real queue walks in S, in the JS view; the NES setting; then `leave`, or its own way out. How the queue was answered, and where it stands. */
    async function queueLeaves(leave) {
        settings.view = 'js';
        await enter('S');
        startQueue();
        await settle(700);
        expect([p._visualizer.isRunning(), loops._delegatedAction?.sourceRegion, at() === '1,2']).toEqual([true, 'S', false]);
        settings.view = 'nes';
        heard.length = 0;
        leave?.();
        await settle(30000);
        const progress = loops.getActionQueue().map((a) => loops.actionQueueManager.getProgress(a.pathIndex));
        return [of('gameState:regionChanged').map((d) => d.newRegion), of('loops:substrateActionCompleted').map((d) => d.completed), loops.currentActionIndex, progress];
    }

    it('the queue\'s walk goes out by the exit its block wants: that block is done, and the next one is refused by name', async () => {
        expect(await queueLeaves()).toEqual([['A'], [true, false], 1, [100, 0]]);
        refusedOnce('A');
    });

    it('another panel moves the player to another room: the queue pauses until the next loop, and the NES view refuses nothing', async () => {
        expect(await queueLeaves(() => move({ targetRegion: 'B' }))).toEqual([['B'], [], 0, [0, 0]]);
        expect(of('loopState:queuePausedUntilReset').map((d) => [d.reason, d.actualRegion, d.expectedRegion])).toEqual([['botUnexpectedRegion', 'B', 'A']]);
        expect([count('loops:actionRefused'), said(), loops.isProcessing, loops._delegatedAction, p._loopsDrivenAction, p._visualizer.isRunning()]).toEqual([0, [], false, null, null, false]);
    });

    it('another panel moves the player to the room its block wants: that block is done, and the next one is refused by name', async () => {
        expect(await queueLeaves(() => move({ targetRegion: 'A', exitName: 'to A' }))).toEqual([['A'], [false], 1, [100, 0]]);
        expect(count('loopState:queuePausedUntilReset')).toBe(0);
        refusedOnce('A');
    });

    it('the queue\'s walk, its own room loaded again: that load ends it with today\'s answer, the NES view adds none', async () => {
        const drive = () => { gs.setLoopModeActive(true); loops.currentAction = { ...MOVES[0], pathIndex: 0 }; loops.isProcessing = true; loops._beginDelegatedAction(); };
        expect(await overtaken(drive, () => move({ targetRegion: 'S' }))).toEqual([1, 1]);
        expect(of('loops:substrateActionCompleted')).toEqual([{ completed: false }]);
        expect([count('loops:actionRefused'), count('loopState:botWalkFailed'), said()]).toEqual([0, 0, []]);
    });

    it('a walk by hand that began while the ROM was built: ended when it stands, and it does not go on in JS later', async () => {
        await enter('B');
        settings.view = 'js';
        await enter('S');
        let built;
        nes.hold = new Promise((r) => { built = r; });
        settings.view = 'nes';
        move({ targetRegion: 'A' });
        await settle();
        play();
        await settle(20000); // it walks out of the exit unseen, and waits there for a load that does not come
        expect(p._visualizer.isRunning()).toBe(true);
        built();
        await settle();
        expect([p._visualizer.isRunning(), said()]).toEqual([false, []]);
        settings.view = 'js';
        heard.length = 0;
        move({ targetRegion: 'B' });
        await settle(20000);
        expect([of('move'), checked, at()]).toEqual([['B'], [], '1,2']);
    });

    it('the queue begins while the ROM is built: answered once, when it stands', async () => {
        let built;
        nes.hold = new Promise((r) => { built = r; });
        move({ targetRegion: 'S' });
        await settle();
        startQueue();
        await settle(20000);
        expect(count('loops:actionRefused')).toBe(0);
        built();
        await settle(20000);
        refusedOnce('S');
    });

    it('a world the ROM cannot hold: the JS view is back, and the queue\'s walk goes on', async () => {
        nes.refuse = 'too big';
        settings.view = 'nes';
        await enter('S');
        startQueue();
        await settle(60000);
        expect([count('loops:actionRefused'), said(), gs.getCurrentRegion()]).toEqual([0, [], 'B']);
    });
});

describe('Explore, ▶ and the Bot\'s kept goal (slice maze-explore-then-play)', () => {
    const TO_NEXT = { kind: 'exit', name: 'to A' };
    /** Nothing seen but the exit and where the player stands. */
    const explore = () => { p.fogEnabled = true; p.seenTilesByRegion.set(p._seenSetKey(), new Set(['8,2', at()])); p._onExploreButtonClick(); };
    /** In the JS view: `start` a walk while the ROM of A is built; the ROM then stands, or the caller goes on. */
    async function whileBuilding(start) {
        settings.view = 'js';
        await enter('S');
        let built;
        nes.hold = new Promise((r) => { built = r; });
        settings.view = 'nes';
        move({ targetRegion: 'A' });
        await settle();
        start();
        await settle(700);
        expect([p._visualizer.isRunning(), at() === '1,2']).toEqual([true, false]);
        return async () => { built(); await settle(); };
    }

    it('an Explore that began while the ROM was built: it ends when the ROM stands, with no word, and its message goes', async () => {
        const stands = await whileBuilding(explore);
        await stands();
        const here = at();
        await settle(20000);
        expect([p._directExploreActive, p._visualizer.isRunning(), p.message, said(), at() === here]).toEqual([false, false, '', [], true]);
    });

    it('▶, Step, Instant and Explore under the NES view: nothing walks, and the walker keeps what it was doing', async () => {
        const stands = await whileBuilding(explore);
        await stands();
        const [here, own] = [at(), vi.spyOn(p._visualizer, 'pickOwnGoals')];
        for (const cmd of ['play', 'step', 'instant']) p._playByHand(cmd);
        p._onExploreButtonClick();
        await settle(20000);
        expect([at() === here, own.mock.calls.length, p._goalsFrom, p._directExploreActive, count('move')]).toEqual([true, 0, 'explore', false, 1]);
    });

    it('the Bot under the NES view: Play, Step and Instant take up no goal and make the walker pick none', async () => {
        const stands = await whileBuilding(explore);
        await stands();
        const [own, waits] = [vi.spyOn(p._visualizer, 'pickOwnGoals'), vi.spyOn(p._visualizer, 'awaitGoal')];
        const here = at();
        for (const leg of [null, { target: TO_NEXT, world: p.world, region: p.currentRegionId, over: false }]) {
            p._botLeg = leg;
            for (const cmd of ['play', 'step', 'instant']) p._botWalk(cmd);
            await settle(5000);
        }
        expect([own.mock.calls.length, waits.mock.calls.length, count(PLAYBACK_WALK_FAILED_EVENT), at() === here]).toEqual([0, 0, 0, true]);
    });

    it.each([['walking', false], ['stopped', true]])('the Bot\'s goal, %s, is over once the NES view stands: told once, and not taken up again', async (_n, stopped) => {
        const c = p.getPlaybackController();
        const stands = await whileBuilding(() => { c.walkTo({ kind: 'exit', name: 'to B' }); c.play(4); });
        if (stopped) c.stop();
        await stands();
        expect([p._botLeg.over, count(PLAYBACK_WALK_FAILED_EVENT), p._visualizer.isRunning()]).toEqual([true, 1, false]);
    });

    it.each([['the NES view', NES_NEEDS_JS], ['pending rules', RULES_PENDING_REFUSAL]])('the queue took an Explore over, then %s: the queue is answered once', async (_n, reason) => {
        settings.view = 'js';
        await enter('S');
        explore();
        await settle(300);
        startQueue();
        await settle(300);
        p._directExploreActive = true; // as when the queue's walk took it over
        expect(p._loopsDrivenAction).not.toBe(null);
        heard.length = 0;
        p._haltInputDrivers(reason);
        expect(of('loops:substrateActionCompleted').map((d) => d.completed)).toEqual([false]);
        expect([p._directExploreActive, p._visualizer.isRunning()]).toEqual([false, false]);
    });
});

describe('the Loops queue by itself', () => {
    it.each([['on', true], ['off', false]])('refused in the start room, Auto-restart %s: it stops and does not circle', async (_n, auto) => {
        await enter('S');
        loops.setAutoRestartQueue(auto);
        startQueue();
        await settle(60000);
        refusedOnce('S');
        expect(count('gameState:loopReset')).toBe(1);
    });

    it('a new loop takes the refusal away, and in the JS view Start walks the block', async () => {
        await enter('S');
        startQueue();
        await settle(1000);
        expect(loops.lastActionRefusal.reason).toBe(NES_NEEDS_JS);
        settings.view = 'js';
        loops.restartFromStart({ autoStart: false });
        expect(loops.lastActionRefusal).toBe(null);
        await settle(1000);
        loops.setPaused(false); // Start
        await settle(60000);
        expect([gs.getCurrentRegion(), count('loops:actionRefused')]).toEqual(['B', 1]);
    });

    it('Step: refused once, and it lands paused', async () => {
        await enter('S');
        gs.setLoopModeActive(true);
        gs.setPath(MOVES.map((m) => ({ ...m })));
        loops.setBlockMode('S', 1, 'bot');
        heard.length = 0;
        loops.stepForward?.() ?? loops.step();
        await settle(5000);
        refusedOnce('S');
        expect([loops.isPaused, loops._stepMode]).toEqual([true, false]);
    });

    it('a block played by hand is not refused: it waits for the player, who plays it on the pad', async () => {
        await enter('S');
        startQueue('manual');
        await settle(5000);
        expect([loops.livePlayRegion(), count('loops:actionRefused'), said()]).toEqual(['S', 0, []]);
        move({ targetRegion: 'A', sourceRegion: 'S', exitName: 'to A' }); // the ROM's exit
        await settle(1000);
        expect(loops.currentActionIndex).toBe(1);
    });
});

describe('a recorded walk (a Playback block)', () => {
    const RECORDING = { actions: Array.from({ length: 7 }, () => moveEntry('E')), departureExitId: 'S-E' };
    beforeEach(() => {
        vi.spyOn(loops, '_captureShapeForRegion').mockReturnValue('fine');
        vi.spyOn(loops, '_lookupBoundRecording').mockImplementation((r) => (r === 'S' ? RECORDING : null));
        vi.spyOn(loops, '_lookupSavedQueue').mockReturnValue(RECORDING);
        p.externalInventory = {};
        p.externalCheckedLocations = new Set();
    });
    const givenUp = () => expect([loops._manualActionEntered, loops._manualRegionName, loops._boundReplayCheckedIndex, loops.livePlayRegion(), loops._recordingBlock])
        .toEqual([false, null, -1, null, null]);

    it('refused before its first step: nobody is asked to play by hand, no Bot block is said to have failed', async () => {
        await enter('S');
        startQueue('playback');
        await settle(20000);
        refusedOnce('S');
        givenUp();
        expect([at(), count('loopState:manualEntered'), count('loopState:botWalkFailed'), count('move')]).toEqual(['1,2', 0, 0, 1]);
    });

    it('then the JS view, and Start: the replay runs and crosses its exit', async () => {
        await enter('S');
        startQueue('playback');
        await settle(1000);
        settings.view = 'js';
        await enter('S');
        loops.startProcessing();
        await settle(20000);
        expect([of('move'), count('loops:actionRefused')]).toEqual([['A'], 0]);
    });

    it('the NES view comes up while it runs: stopped by name, once', async () => {
        settings.view = 'js';
        await enter('S');
        startQueue('playback');
        await settle(500);
        expect(p._replayDriver).not.toBe(null);
        let built;
        nes.hold = new Promise((r) => { built = r; });
        settings.view = 'nes';
        p.syncView();
        await settle();
        built();
        await settle(20000);
        refusedOnce('S');
        givenUp();
        expect(count('loopState:botWalkFailed')).toBe(0);
    });

    it('its refusal is all the caller hears: a replay the NES view ends is not told as stopped, nor is one refused before', async () => {
        settings.view = 'js';
        await enter('S');
        const heardBy = { onStopped: vi.fn(), onRefused: vi.fn() };
        p.getPlaybackController().replayActions(RECORDING.actions, heardBy);
        await settle(500);
        settings.view = 'nes';
        p.syncView();
        await settle(1000);
        const calls = () => [heardBy.onStopped.mock.calls.length, heardBy.onRefused.mock.calls];
        expect([p._replayDriver, ...calls()]).toEqual([null, 0, [[NES_NEEDS_JS]]]);
        p.getPlaybackController().replayActions(RECORDING.actions, heardBy);
        expect(calls()).toEqual([0, [[NES_NEEDS_JS], [NES_NEEDS_JS]]]);
    });

    it('_stopReplay by itself tells nobody', async () => {
        settings.view = 'js';
        await enter('S');
        const onStopped = vi.fn();
        p.getPlaybackController().replayActions(RECORDING.actions, { onStopped });
        await settle(500);
        p._stopReplay();
        await settle(3000);
        expect([p._replayDriver, onStopped.mock.calls.length]).toEqual([null, 0]);
    });

    it('canRecord: not from the moment the NES view is up, its first ROM still being built; again when the build is refused', async () => {
        settings.view = 'js';
        await enter('S');
        const told = [];
        on('loops:canRecordChanged', () => told.push(p.getPlaybackController().canRecord()));
        expect(p.getPlaybackController().canRecord()).toBe(true);
        let built;
        nes.hold = new Promise((r) => { built = r; });
        settings.view = 'nes';
        expect(p.getPlaybackController().canRecord()).toBe(true); // the setting counts from the next room
        p.syncView();
        await settle();
        expect([nes.views[0].building, told]).toEqual([true, [false]]);
        nes.refuse = 'too big';
        built();
        await settle();
        expect(told).toEqual([false, true]);
    });

    it('a custom queue is refused the same way', async () => {
        await enter('S');
        gs.setLoopModeActive(true);
        loops.currentAction = { type: 'customQueue', sourceRegion: 'S', queueRef: { recordedAt: 1 }, pathIndex: 0 };
        loops.isProcessing = true;
        loops._handleCustomQueueEntry(loops.currentAction);
        refusedOnce('S');
        givenUp();
        expect(count('loopState:manualEntered')).toBe(0);
    });
});

describe('where a new ROM starts, and where its Reset goes', () => {
    it('the panel hands the NES view the player\'s room and cell, and Reset Player\'s spot, as they are when asked', async () => {
        await enter('S');
        const { getPlace, getResetPlace } = nes.views[0].opts;
        expect(getPlace()).toEqual({ region: 'S', x: 1, y: 2 });
        move({ targetRegion: 'A' });
        p.state.player_pos = { x: 5, y: 3 };
        expect(getPlace()).toEqual({ region: 'A', x: 5, y: 3 });
        const spot = { region: 'A', x: 7, y: 1 };
        vi.spyOn(p, '_resetSpot').mockReturnValue(spot);
        expect(getResetPlace()).toBe(spot);
        p.state = null;
        expect(getPlace()).toBe(null);
    });
});
