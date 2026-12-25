/**
 * nes-maze-rom S21 (⚖ the maintainer 2026-12-21 5dddbe40, f177db48): in the NES view the Playback Bot's and the Loops queue's walks
 * play the ROM and end as in the JS view; a walk started by hand ends there without a word, and a replay is still refused.
 *
 * Real: `MazeRoomUI` with its walker, `LoopState`, `GameState`, `PlaybackBotUI` with its `LoopModeRunner`, the event bus.
 * Stand-ins: the NES view (its line, a build the test can hold, the made-up console of romConsole.testkit.js), and the chain
 * that loads a room at a move.
 *
 * The rooms say `manaEnabled`, or Loops would give the maze no Bot block. The made-up console makes no steps to pay: what the
 * ROM's steps cost is in mazeStepsPaid.test.js and nesMaze/nesMazeSteps.test.js.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const settings = vi.hoisted(() => ({ view: 'nes', async getSetting(_k, d) { return this.view ?? d; }, async updateSetting() { return true; } }));
vi.mock('../../app/core/settingsManager.js', () => ({ default: settings }));
const nes = vi.hoisted(() => ({ views: [], hold: null, refuse: null, broken: false, worldOf: null, checked: null, next: [], silent: false }));
vi.mock('../nesMaze/nesMazeView.js', async () => {
    const { makeRomConsole } = await import('./romConsole.testkit.js');
    return { NesMazeView: class {
        constructor(opts) {
            Object.assign(this, { opts, said: [], session: null, building: false, lastRefusal: null, followed: [], rom: null, published: [] });
            nes.views.push(this);
        }
        async buildRom() {
            this.building = true;
            this._closeConsole();
            await nes.hold;
            this.building = false;
            this.lastRefusal = nes.refuse;
            if (!nes.refuse && !nes.broken) {
                const at = this.opts.getPlace();
                this.rom = makeRomConsole(nes.worldOf(at.region), at.region, { published: (...told) => this.published.push(told) });
                this.rom.goTo(null, at.region, at);
                this.rom.auto(30);
                Object.assign(this.rom, { next: nes.next, ready: !nes.silent, checked: new Set(nes.checked()) }); // the AP state tells a ROM what is done
                this.session = this.rom.view.session;
            }
            this.opts.onBuilt?.();
            return this.session;
        }
        _closeConsole() {
            const walk = this.rom?.view.walk;
            this.rom?.view.endWalk();
            this.rom = this.session = null;
            walk?.gone();
        }
        startWalk(walk) { return this.rom?.view.startWalk(walk) ?? null; }
        endWalk() { this.rom?.view.endWalk(); }
        whenReady(fn) { this.rom?.view.whenReady(fn); if (nes.silent) setTimeout(() => fn('scrolling'), 100); }
        instant() { return this.rom.view.instant(); }
        follow(at) { this.followed.push(at); this.rom?.goTo(nes.worldOf(at.region), at.region, at); }
        _say(text, refusal) { this.said.push([text, refusal]); }
        destroy() { this._closeConsole(); }
        releaseKeys() {}
        handleKey() {}
    } };
});

const { installRafShim, uninstallRafShim, makeStubStateManager } = await import('../loops/testHarness.js');
const { default: eventBus } = await import('../../app/core/eventBus.js');
const { centralRegistry } = await import('../../app/core/centralRegistry.js');
const { substrateRegistry } = await import('../shared/procgen/substrateRegistry.js');
const { createGameStateSingleton, _testOnly_resetGameStateSingleton } = await import('../gameState/singleton.js');
const { LoopState } = await import('../loops/loopState.js');
const { blockKeyOf, resolveQueueBlocks } = await import('../loops/blockIdentity.js');
const { PlaybackBotUI } = await import('../playbackBot/playbackBotUI.js');
const { PLAYBACK_WALK_FAILED_EVENT } = await import('../procgenCore/playbackEvents.js');
const { MazeRoomUI, NES_NEEDS_JS, RULES_PENDING_REFUSAL } = await import('./mazeRoomUI.js');
const { _testOnly_resetModuleState } = await import('./index.js');
const { ROM_NO_ANSWER, ROM_NOT_STARTED } = await import('./mazeRomWalk.js');
const { createWorld } = await import('./mazeRoomEngine.js');
const { moveEntry } = await import('./mazeKeys.js');
const { flatStepPrices } = await import('./mazeStepCharge.fixtures.js');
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

let p, gs, loops, bot, heard, offs, checked, mazes, worlds, mana, inLoopMode;
const on = (event, handler) => { eventBus.subscribe(event, handler, 'test'); offs.push(() => eventBus.unsubscribe(event, handler, 'test')); };
const PUBLISHERS = {
    gameState: ['gameState:regionChanged', 'gameState:loopReset', 'gameState:manaChanged'],
    loops: ['loops:substrateActionBegan', 'loops:actionRefused', 'loopState:botWalkFailed', 'loopState:loopReset', 'loopState:queueCompleted',
        'loopState:actionCompleted', 'loopState:manualEntered', 'loopState:pauseStateChanged', 'loopState:queueLeftPlan'],
    mazeRoom: ['loops:substrateActionCompleted', 'loops:canRecordChanged', PLAYBACK_WALK_FAILED_EVENT],
    playbackBot: ['playbackBot:loopRunFailed'],
};
const count = (event) => heard.filter(([e]) => e === event).length;
const of = (event) => heard.filter(([e]) => e === event).map(([, d]) => d);
const settle = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const at = () => `${p.state.player_pos.x},${p.state.player_pos.y}`;
const said = () => nes.views.flatMap((v) => v.said);
/** What the ROM was given to do, and what the NES view published itself instead of the walk. */
const pressed = () => nes.views.flatMap((v) => v.rom?.pressed ?? []).join('');
const published = () => nes.views.flatMap((v) => v.published);
/** App, panel and console have the player in the same room, and panel, walker and console on the same cell. */
function agreed(region) {
    const { rom } = nes.views.at(-1), cell = ({ x, y }) => `${x},${y}`;
    expect([gs.getCurrentRegion(), p.currentRegionId, rom.region]).toEqual([region, region, region]);
    expect([at(), cell(p._visualizer.getState().player_pos)]).toEqual([cell(rom.state.player_pos), cell(rom.state.player_pos)]);
}

/** One `user:regionMove`, as the app plays it: the room is loaded first, then gameState takes the region. */
function move({ targetRegion, exitName = null, fromReset = false, fromLoop = false }) {
    heard.push(['move', targetRegion]);
    if (mazes.includes(targetRegion)) p.applyLoadedRegion({ region_id: targetRegion, world: worlds[targetRegion], arrivedFrom: null });
    gs.setCurrentRegion(targetRegion, { ...(fromReset ? { fromReset } : {}), ...(fromLoop ? { fromLoop } : {}), ...(exitName ? { exitName } : {}) });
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
    Object.assign(nes, { views: [], hold: null, refuse: null, broken: false, next: [], silent: false, worldOf: (id) => worlds[id], checked: () => checked });
    [heard, offs, checked, mazes, mana, inLoopMode] = [[], [], [], [...ROOMS], true, false];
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
    reg('procgenPlayer', 'getRegionInfo', (r) => (mazes.includes(r) ? { substrate: 'maze', manaEnabled: mana, loopModeMana: inLoopMode } : null));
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
/** The NES view's line for a recording, written out: the player reads these words (⚖ the maintainer 2026-12-23). */
const RECORDINGS_NEED_JS = 'Recordings need the JS view for now. Pick JS under Runtime in the Maze panel; it takes over at the next room load '
    + '(go to another region, or in loop mode reset the loop). Then press Play or Start again.';
/** A replay: Loops and the NES view say it once each, and nothing walks or waits for an answer. */
function refusedOnce(region) {
    expect(of('loops:actionRefused').map((d) => [d.region, d.reason])).toEqual([[region, NES_NEEDS_JS]]);
    expect(said()).toEqual([[RECORDINGS_NEED_JS, true]]);
    expect([loops.isProcessing, loops._delegatedAction, p._loopsDrivenAction, p._visualizer.isRunning()]).toEqual([false, null, null, false]);
}

describe('the Bot in Loop mode, real panel and real runner', () => {
    const PRESSES = { S: 'EEEEEEE' + 'EEEEEEE' + 'EEE', A: 'EEEEEEE' + 'EEE' };
    it.each([['js', 'S'], ['js', 'A'], ['nes', 'S'], ['nes', 'A']])('%s view, the first maze block in %s: the bot walks the loop and finishes', async (view, first) => {
        mazes = ROOMS.slice(ROOMS.indexOf(first));
        settings.view = view;
        gs.setLoopModeActive(true);
        await enter('S');
        await bot._playLoops();
        await settle(60000);
        expect([checked, bot.getStatus(), count('gameState:loopReset'), count('loops:actionRefused')]).toEqual([['Spot'], 'finished — 1 loop', 1, 0]);
        expect([of('move'), pressed(), published(), said()]).toEqual([['S', 'A', 'B'], view === 'nes' ? PRESSES[first] : '', [], []]);
        expect(of('loops:substrateActionCompleted')).toEqual(Array(first === 'S' ? 3 : 2).fill({ completed: true }));
        if (view === 'nes') agreed('B');
    });
});

describe('the bot outside Loop mode', () => {
    const TO_NEXT = { kind: 'exit', name: 'to A' };
    /** The bot under the NES view, walking to the exit of S. What it was told, and its line. */
    async function walks(...cmds) {
        await enter('S');
        const c = p.getPlaybackController(), answers = [];
        on(PLAYBACK_WALK_FAILED_EVENT, (d) => { answers.push(d.reason); bot.onWalkFailed(d); });
        bot._currentRegion = 'S';
        expect([c.walkTo(TO_NEXT), pressed()]).toEqual([true, '']);
        for (const [cmd, ...args] of cmds) c[cmd](...args);
        await settle(20000);
        return answers;
    }

    it.each([['play', [['play', 4]]], ['instant', [['instant']]]])('%s under the NES view: the walk plays the ROM, out of the exit, and moves the app once', async (_n, cmds) => {
        expect(await walks(...cmds)).toEqual([]);
        expect([of('move'), pressed(), published(), said()]).toEqual([['A'], 'EEEEEEE', [], []]);
        agreed('A');
    });

    it('step under the NES view: one press', async () => {
        await walks(['step']);
        expect([pressed(), at(), of('move')]).toEqual(['E', '2,2', []]);
        agreed('S');
    });

    it('the player played on, on the pad: the walk goes on from the ROM\'s cell, and the panel has it before the goal is looked up', async () => {
        await enter('S');
        const { rom } = nes.views[0], c = p.getPlaybackController();
        rom.goTo(null, 'S', { x: 6, y: 3 });
        const from = [], resolve = p._resolveWalkToTile;
        p._resolveWalkToTile = function (...args) { from.push(at()); return resolve.apply(this, args); };
        c.walkTo(TO_NEXT);
        c.play(4);
        await settle(20000);
        expect([from, of('move'), [...pressed()].sort().join('')]).toEqual([['6,3'], ['A'], 'EEN']);
    });

    it.each([['a console', false, 'EEEEEEE', []], ['none', true, '', [ROM_NOT_STARTED]]])('the player presses Build ROM, then Play: the walk waits, and begins with the new console or says why; it gets %s', async (_n, broken, presses, told) => {
        await enter('S');
        let built;
        nes.hold = new Promise((r) => { built = r; });
        nes.broken = broken;
        nes.views[0].buildRom();
        const answers = walks(['play', 4]);
        await settle(1000);
        expect([at(), pressed()]).toEqual(['1,2', '']);
        built();
        expect(await answers).toEqual(told);
        expect([pressed(), said()]).toEqual([presses, []]);
    });

    it.each([
        ['does not answer', { silent: true }, ROM_NO_ANSWER],
        ['reads no press', { next: Array(99).fill('lost') }, ROM_NO_ANSWER],
        ['did not start', { broken: true }, ROM_NOT_STARTED],
    ])('the NES game %s: the bot stops with the reason, once', async (_n, how, reason) => {
        Object.assign(nes, how);
        expect(await walks(['play', 4])).toEqual([reason]);
        expect([at(), count('move'), p._visualizer.isRunning(), said()]).toEqual(['1,2', 0, false, []]);
        expect(bot.getStatus()).toBe(`error: S: the bot cannot walk to exit "to A" — ${reason}`);
    });

    it('JS control: the same walk goes out', async () => {
        settings.view = 'js';
        await enter('S');
        p.getPlaybackController().walkTo(TO_NEXT);
        p.getPlaybackController().play(4);
        await settle(20000);
        expect(of('move')[0]).toBe('A');
    });

    it('its walk through the exit is done: the NES view coming up in the next room has nothing to tell it, and the bot walks on there', async () => {
        settings.view = 'js';
        await enter('S');
        p.getPlaybackController().walkTo(TO_NEXT);
        p.getPlaybackController().play(4);
        settings.view = 'nes';
        await settle(20000);
        expect([of('move'), count(PLAYBACK_WALK_FAILED_EVENT), said(), pressed()]).toEqual([['A'], 0, [], '']);
        p.getPlaybackController().walkTo({ kind: 'exit', name: 'to B' }); // its clock still runs, as in the JS view
        await settle(20000);
        expect([of('move'), pressed()]).toEqual([['A', 'B'], 'EEEEEEE']);
        agreed('B');
    });
});

describe('the NES view comes up at a region load, or is still being built', () => {
    /** `start` a walk in S in the JS view, then the NES setting, then `load`. */
    async function overtaken(start, load, runs = false) {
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
        expect([p._visualizer.isRunning(), p._visualizer.getState().target]).toEqual([runs, null]);
        return [atTheLoad, ends.mock.calls.length];
    }
    const elsewhere = () => move({ targetRegion: 'B' });
    const play = () => p._visualizerWalk('play', 4);

    it('a walk by hand (▶): leaving the room ends it (`_endWalkOfTheRoomLeft`), the NES view finds none, and no word', async () => {
        expect(await overtaken(play, elsewhere)).toEqual([1, 1]);
        expect([said(), of('loops:substrateActionCompleted'), count(PLAYBACK_WALK_FAILED_EVENT)]).toEqual([[], [], 0]);
    });

    it('the bot\'s walk, which leaving does not end: it goes on in the NES view, with its next goal', async () => {
        const c = p.getPlaybackController();
        expect(await overtaken(() => { c.walkTo({ kind: 'exit', name: 'to A' }); c.play(4); }, elsewhere, true)).toEqual([0, 0]);
        expect([count(PLAYBACK_WALK_FAILED_EVENT), said(), pressed()]).toEqual([0, [], '']);
        c.walkTo({ kind: 'location', name: 'Spot' });
        await settle(20000);
        expect([count(PLAYBACK_WALK_FAILED_EVENT), at(), checked, pressed(), published()]).toEqual([0, '4,2', ['Spot'], 'EEE', []]);
        agreed('B');
    });

    it('the bot begins while the ROM is built: nobody moves until it stands, then the ROM is played', async () => {
        let built;
        nes.hold = new Promise((r) => { built = r; });
        move({ targetRegion: 'B' });
        await settle();
        const c = p.getPlaybackController();
        c.walkTo({ kind: 'exit', name: 'to S' });
        c.play(4);
        await settle(500);
        expect([p._visualizer.isRunning(), at(), said()]).toEqual([true, '1,2', []]);
        heard.length = 0;
        built();
        await settle(20000);
        expect([count(PLAYBACK_WALK_FAILED_EVENT), said(), of('move'), pressed(), published()]).toEqual([0, [], ['S'], 'EEEEEEE', []]);
        agreed('S');
    });

    // Neither has a clock that would ask again: only the word that the ROM stands begins them.
    it.each(['Build ROM', 'the view'].flatMap((by) => [[by, 'step', 'E'], [by, 'instant', 'EEEEEEE']]))('%s builds the ROM and the bot is asked for one %s meanwhile: it waits, and is made when the ROM stands', async (by, cmd, presses) => {
        let built;
        if (by === 'the view') { settings.view = 'js'; await enter('B'); settings.view = 'nes'; } else await enter('S');
        nes.hold = new Promise((r) => { built = r; });
        if (by === 'the view') { move({ targetRegion: 'S' }); await settle(); } else nes.views[0].buildRom();
        const c = p.getPlaybackController();
        c.walkTo({ kind: 'exit', name: 'to A' });
        c[cmd]();
        await settle(5000);
        expect([at(), pressed(), p._visualizer.isPlayingRom()]).toEqual(['1,2', '', true]);
        heard.length = 0;
        built();
        await settle(5000);
        expect([pressed(), of('move'), said(), p._visualizer.isPlayingRom()]).toEqual([presses, cmd === 'step' ? [] : ['A'], [], false]);
    });

    it('the queue\'s walk: leaving the room drops it with no answer (Loops hears of the move itself), and the NES view has none to give', async () => {
        const drive = () => { gs.setLoopModeActive(true); loops.currentAction = { ...MOVES[0], pathIndex: 0 }; loops.isProcessing = true; loops._beginDelegatedAction(); };
        const load = () => p.applyLoadedRegion({ region_id: 'B', world: worlds.B, arrivedFrom: null });
        expect(await overtaken(drive, load)).toEqual([1, 1]);
        expect([of('loops:substrateActionCompleted'), count('loops:actionRefused'), said(), p._loopsDrivenAction]).toEqual([[], 0, [], null]);
    });

    it('the queue\'s walk after play on the pad starts at the ROM\'s cell', async () => {
        await enter('S');
        nes.views[0].rom.goTo(null, 'S', { x: 6, y: 3 });
        gs.setLoopModeActive(true); loops.currentAction = { ...MOVES[0], pathIndex: 0 }; loops.isProcessing = true; loops._beginDelegatedAction();
        expect(p._loopsDrivenSteps).toEqual([{ x: 6, y: 3 }]);
        await settle(5000);
        expect([of('loops:substrateActionCompleted'), [...pressed()].sort().join('')]).toEqual([[{ completed: true }], 'EEN']);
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

    it('the queue\'s walk goes out by the exit its block wants: that block is done, and the next one plays the ROM', async () => {
        expect(await queueLeaves()).toEqual([['A', 'B'], [true, true], 2, [100, 100]]);
        expect([pressed(), published(), said(), count('loops:actionRefused')]).toEqual(['EEEEEEE', [], [], 0]);
    });

    it('another panel moves the player to another room: the queue pauses until the next loop, and the NES view refuses nothing', async () => {
        expect(await queueLeaves(() => move({ targetRegion: 'B' }))).toEqual([['B'], [], 0, [0, 0]]);
        expect(of('loopState:queueLeftPlan').map((d) => [d.reason, d.actualRegion, d.expectedRegion])).toEqual([['botUnexpectedRegion', 'B', 'A']]);
        expect([count('loops:actionRefused'), said(), loops.isProcessing, loops._delegatedAction, p._loopsDrivenAction, p._visualizer.isRunning()]).toEqual([0, [], false, null, null, false]);
    });

    it('another panel moves the player to the room its block wants: that block is done, and the next one plays the ROM', async () => {
        expect(await queueLeaves(() => move({ targetRegion: 'A', exitName: 'to A' }))).toEqual([['A', 'B'], [true], 2, [100, 100]]);
        expect([count('loopState:queueLeftPlan'), pressed(), published(), said()]).toEqual([0, 'EEEEEEE', [], []]);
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
        await settle(20000); // nobody moves until the console stands
        expect([p._visualizer.isRunning(), at()]).toEqual([true, '1,2']);
        built();
        await settle();
        expect([p._visualizer.isRunning(), said()]).toEqual([false, []]);
        settings.view = 'js';
        heard.length = 0;
        move({ targetRegion: 'B' });
        await settle(20000);
        expect([of('move'), checked, at()]).toEqual([['B'], [], '1,2']);
    });

    it('the queue begins while the ROM is built: nobody moves until it stands, then it plays both blocks', async () => {
        let built;
        nes.hold = new Promise((r) => { built = r; });
        move({ targetRegion: 'S' });
        await settle();
        startQueue();
        await settle(20000);
        expect([count('loops:substrateActionCompleted'), at()]).toEqual([0, '1,2']);
        built();
        await settle(20000);
        expect([of('loops:substrateActionCompleted'), gs.getCurrentRegion(), pressed(), said()]).toEqual([[{ completed: true }, { completed: true }], 'B', 'EEEEEEEEEEEEEE', []]);
    });

    it.each([['before the walk', false], ['while it waits', true]])('a world the ROM cannot hold, found out %s: the JS view is back, and the queue\'s walk goes on', async (_n, waits) => {
        nes.refuse = 'too big';
        let built;
        if (waits) nes.hold = new Promise((r) => { built = r; });
        await enter('S');
        startQueue();
        await settle(500);
        if (waits) expect([p._visualizer.isRunning(), at()]).toEqual([true, '1,2']);
        nes.hold = null;
        built?.();
        await settle(60000);
        expect([count('loops:actionRefused'), said(), gs.getCurrentRegion()]).toEqual([0, [], 'B']);
    });
});

describe.each([['in Loop mode only (`loopModeMana`)', true], ['in both modes', false]])('a Bot block of the queue, in a world whose steps cost mana %s', (_w, loopOnly) => {
    let built;
    beforeEach(() => {
        [mana, inLoopMode] = [!loopOnly, loopOnly];
        for (const w of Object.values(worlds)) Object.assign(w, { manaEnabled: !loopOnly, loopModeMana: loopOnly });
        flatStepPrices({ tile: 3 });
        built = null;
        gs.maxMana = gs.currentMana = 1e6;
    });
    const hold = () => { nes.hold = new Promise((r) => { built = r; }); };
    /** The queue has the block and nobody moves. */
    const waits = () => expect([!!p._loopsDrivenAction, at(), pressed(), count('loopState:manualEntered'), count('loops:actionRefused')]).toEqual([true, '1,2', '', 0, 0]);
    const NOT_STARTED = 'the NES game did not start. Press Build ROM under NES ROM', NO_ANSWER = 'the NES game does not answer. Press Reset under NES ROM';
    function ended(reason) {
        if (reason) stopped(reason);
        else expect([gs.getCurrentRegion(), pressed(), said(), count('loops:actionRefused'), count('loopState:manualEntered')]).toEqual(['B', 'EEEEEEEEEEEEEE', [], 0, 0]);
    }
    /** The queue stopped with the reason, once, and nobody tries again. */
    function stopped(reason) {
        expect(of('loops:actionRefused').map((d) => [d.region, d.reason])).toEqual([['S', reason]]);
        expect(of('loops:substrateActionCompleted')).toEqual([{ completed: false, reason, retry: false }]);
        expect(of('loopState:botWalkFailed').map((d) => [d.region, d.reason, d.retry])).toEqual([['S', reason, false]]);
        expect([at(), gs.getCurrentRegion(), loops.isProcessing, loops._delegatedAction, p._loopsDrivenAction, said()]).toEqual(['1,2', 'S', false, null, null, []]);
    }

    it.each([['stands', false, null], ['fails', true, NOT_STARTED]])('it comes up while Build ROM is at work: it waits, and when the build %s, it plays the ROM or says why not', async (_how, broken, reason) => {
        await enter('S');
        hold();
        nes.broken = broken;
        nes.views[0].buildRom();
        startQueue();
        await settle(1000);
        waits();
        nes.hold = null;
        built();
        await settle(20000);
        ended(reason);
    });

    it.each([['has its ROM', false, null], ['has none: the build failed', true, NOT_STARTED]])('it comes up while the view is being switched: it waits; then the view %s', async (_how, broken, reason) => {
        hold();
        nes.broken = broken;
        await enter('S');
        startQueue();
        await settle(1000);
        waits();
        expect(nes.views[0].opts.isWalked()).toBe(true); // the walk that waits keeps Build ROM off
        nes.hold = null;
        built();
        await settle(20000);
        ended(reason);
    });

    it('it comes up while the view is being switched, and the ROM cannot hold the world: the walk goes on in JS, and pays', async () => {
        let paid = 0;
        const deduct = gs.deductMana.bind(gs);
        gs.deductMana = (n) => { paid += 1; return deduct(n); };
        hold();
        nes.refuse = 'too big';
        await enter('S');
        startQueue();
        await settle(1000);
        waits();
        expect(paid).toBe(0);
        nes.hold = null;
        built();
        await settle(60000);
        expect([p._nesView, gs.getCurrentRegion(), count('loopState:manualEntered'), pressed(), paid]).toEqual([null, 'B', 0, '', 14]);
    });

    const DEAD = [
        ['does not answer', { silent: true }, NO_ANSWER],
        ['reads no press', { next: Array(99).fill('lost') }, NO_ANSWER],
        ['did not start', { broken: true }, NOT_STARTED],
    ];
    it.each(DEAD)('the NES game %s: the queue stops and says why, once', async (_n, how, reason) => {
        Object.assign(nes, how);
        await enter('S');
        startQueue();
        await settle(20000);
        stopped(reason);
    });

    it.each(DEAD)('the NES game %s: the Bot in Loop mode stops with the reason, after the one try', async (_n, how, reason) => {
        Object.assign(nes, how);
        gs.setLoopModeActive(true);
        await enter('S');
        await bot._playLoops();
        await settle(60000);
        // the approved line, whole (⚖ the maintainer 2026-12-24 07fa3add)
        expect(bot.getStatus()).toBe(`stopped — the Bot block in S: ${reason}`);
        expect([count('loops:actionRefused'), count('gameState:loopReset'), of('playbackBot:loopRunFailed').map((d) => d.reason)]).toEqual([1, 1, [reason]]);
    });

    it('a walk that is stuck in the room, not for the console: the queue stops without a word, as in JS', async () => {
        await enter('S');
        Object.assign(nes.views[0].rom, { next: Array(99).fill('refused') });
        startQueue();
        await settle(20000);
        expect([of('loops:substrateActionCompleted'), count('loops:actionRefused'), count('loopState:botWalkFailed'), at()]).toEqual([[{ completed: false }], 0, 0, '1,2']);
    });

    it('the same after a walk the NES game did not answer: the older failure is not given as the reason', async () => {
        nes.silent = true;
        await enter('S');
        startQueue();
        await settle(20000);
        stopped(NO_ANSWER);
        nes.silent = false;
        Object.assign(nes.views[0].rom, { ready: true, next: Array(99).fill('refused') });
        startQueue();
        await settle(20000);
        expect(p._visualizer.getState().log.some((e) => e.reason === 'noAnswer')).toBe(true); // the walker still has the older line
        expect([of('loops:substrateActionCompleted'), count('loops:actionRefused'), count('loopState:botWalkFailed'), at()]).toEqual([[{ completed: false }], 0, 0, '1,2']);
    });
});

describe('the view changes in the middle of a walk (⚖ the maintainer 2026-12-22: it goes on in the new view)', () => {
    /** The bot goes round, room after room. */
    function goRound() {
        const c = p.getPlaybackController();
        on('gameState:regionChanged', ({ newRegion }) => setTimeout(() => c.walkTo({ kind: 'exit', name: `to ${NEXT[newRegion]}` }), 50));
        c.walkTo({ kind: 'exit', name: `to ${NEXT[gs.getCurrentRegion()]}` });
        c.play(4);
    }
    const lap = () => settle(3000);

    it('Runtime from NES to JS and back again: each room is walked in the view it was entered in, and the walk never ends', async () => {
        const failed = [];
        on(PLAYBACK_WALK_FAILED_EVENT, (d) => failed.push(d.reason));
        await enter('S');
        goRound();
        await settle(700);
        const first = nes.views[0].rom;
        settings.view = 'js';
        await lap();
        expect([first.pressed.join(''), p._nesView]).toEqual(['EEEEEEE', null]); // the room it was in is played to its exit
        const [js, before] = [of('move').length, nes.views.length];
        expect(js).toBeGreaterThan(0);
        settings.view = 'nes';
        await settle(12000);
        expect([failed, published(), said(), nes.views.length]).toEqual([[], [], [], before + 1]);
        expect(of('move').length).toBeGreaterThan(js + 2);
        expect(nes.views.at(-1).rom.pressed.length).toBeGreaterThan(14);
    });

    it('a console that was closed while the walk waited for it leaves nothing behind that holds up the next one', async () => {
        await enter('S');
        goRound();
        await settle(400);
        nes.views[0].rom.ready = false; // on its way somewhere: the walk waits
        await settle(1000);
        expect(p._visualizer._romWalk.asked).toBe(true);
        settings.view = 'js';
        move({ targetRegion: 'A' });
        await settle(1000);
        settings.view = 'nes';
        await settle(8000);
        expect(nes.views.length).toBe(2);
        expect(nes.views[1].rom.pressed.length).toBeGreaterThan(7);
    });

    it('a new world is loaded: the walk is over without a word', async () => {
        eventBus.registerPublisher('stateManager:rawJsonDataLoaded', 'test');
        await enter('S');
        p.getPlaybackController().walkTo({ kind: 'exit', name: 'to A' });
        p.getPlaybackController().play(4);
        await settle(700);
        const n = pressed().length;
        expect(n).toBeGreaterThan(0);
        const rom = nes.views[0].rom;
        nes.views[0]._closeConsole(); // the view hears of it first
        eventBus.publish('stateManager:rawJsonDataLoaded', { rawJsonData: { preset_sidecars: { 1: { S: {} } } }, selectedPlayerInfo: { playerId: '1' } }, 'test');
        await settle(5000);
        expect([p._visualizer.isRunning(), p._visualizer.isStuck(), count(PLAYBACK_WALK_FAILED_EVENT), count('move'), rom.pressed.length]).toEqual([false, false, 0, 0, n]);
    });
});

describe('Build ROM is off while somebody walks for the player (⚖ the maintainer 2026-12-22)', () => {
    const off = () => nes.views.at(-1).opts.isWalked();
    const TO_NEXT = { kind: 'exit', name: 'to A' };
    /** The bot on its way in S. */
    async function walking(...cmd) {
        await enter('S');
        expect(off()).toBe(false);
        const c = p.getPlaybackController();
        c.walkTo(TO_NEXT);
        expect(off()).toBe(false); // it has not begun
        c[cmd[0]](...cmd.slice(1));
        return c;
    }

    it('the bot walks: off until it is there', async () => {
        await walking('play', 4);
        await settle(700);
        expect([off(), gs.getCurrentRegion()]).toEqual([true, 'S']);
        await settle(5000);
        expect([off(), gs.getCurrentRegion()]).toEqual([false, 'A']);
    });

    it('Stop, or Pause: on again, once the step under way is made', async () => {
        const c = await walking('play', 4);
        for (let i = 0; i < 100 && !nes.views[0].rom.flight; i++) await settle(5);
        c.stop();
        expect(off()).toBe(true);
        await settle(1000);
        expect([off(), pressed().length]).toEqual([false, 1]);
    });

    it('one Step: off while it is made', async () => {
        await walking('step');
        expect(off()).toBe(true);
        await settle(1000);
        expect([off(), pressed()]).toEqual([false, 'E']);
    });

    it.each([['does not answer', { silent: true }], ['did not start', { broken: true }]])('the NES game %s: on again', async (_n, how) => {
        Object.assign(nes, how);
        await walking('play', 4);
        await settle(5000);
        expect([off(), p._visualizer.isStuck()]).toEqual([false, true]);
    });

    it('the queue walks: off until it is done', async () => {
        await enter('S');
        startQueue();
        await settle(700);
        expect(off()).toBe(true);
        await settle(20000);
        expect([off(), gs.getCurrentRegion()]).toEqual([false, 'B']);
    });

    it('the queue is paused during a walk: the maze ends the action it is in, then Build ROM is on again', async () => {
        await enter('S');
        startQueue();
        await settle(700);
        expect(off()).toBe(true);
        loops.setPaused(true);
        await settle(20000);
        expect([off(), loops.isPaused, gs.getCurrentRegion()]).toEqual([false, true, 'A']);
    });

    it('a recording runs: off', async () => {
        await enter('S');
        p._replayDriver = setInterval(() => {}, 1000);
        expect(off()).toBe(true);
        p._stopReplay();
        expect(off()).toBe(false);
    });
});

describe('Explore, ▶ and the Bot\'s kept goal (slice maze-explore-then-play)', () => {
    const TO_NEXT = { kind: 'exit', name: 'to A' };
    /** Nothing seen but the exit and where the player stands. */
    const explore = () => { p.fogEnabled = true; p.seenTilesByRegion.set(p._seenSetKey(), new Set(['8,2', at()])); p._onExploreButtonClick(); };
    /** In the JS view: `start` a walk while the ROM of A is built; the ROM then stands, or the caller goes on. */
    async function whileBuilding(start) { // and nobody moves until then
        settings.view = 'js';
        await enter('S');
        let built;
        nes.hold = new Promise((r) => { built = r; });
        settings.view = 'nes';
        move({ targetRegion: 'A' });
        await settle();
        start();
        await settle(700);
        expect([p._visualizer.isRunning(), at()]).toEqual([true, '1,2']);
        return async () => { built(); await settle(); };
    }

    it('an Explore that began while the ROM was built: it ends when the ROM stands, with no word, and its message goes', async () => {
        const stands = await whileBuilding(explore);
        await stands();
        await settle(20000);
        expect([p._directExploreActive, p._visualizer.isRunning(), p.message, said(), at(), pressed()]).toEqual([false, false, '', [], '1,2', '']);
    });

    it('▶, Step, Instant and Explore under the NES view: nothing walks, and the walker keeps what it was doing', async () => {
        const stands = await whileBuilding(explore);
        await stands();
        const [here, own] = [at(), vi.spyOn(p._visualizer, 'pickOwnGoals')];
        for (const cmd of ['play', 'step', 'instant']) p._playByHand(cmd);
        p._onExploreButtonClick();
        await settle(20000);
        expect([at() === here, pressed(), own.mock.calls.length, p._goalsFrom, p._directExploreActive, count('move')]).toEqual([true, '', 0, 'explore', false, 1]);
    });

    it('the Bot under the NES view after an Explore: with no goal of its own it plays the room, with a kept one it goes on to that', async () => {
        const stands = await whileBuilding(explore);
        await stands();
        const [own, waits] = [vi.spyOn(p._visualizer, 'pickOwnGoals'), vi.spyOn(p._visualizer, 'awaitGoal')];
        p._botLeg = null;
        p._botWalk('step');
        await settle(5000);
        expect([own.mock.calls.length, pressed()]).toEqual([1, 'E']);
        p._goalsFrom = 'explore';
        p._botLeg = { target: { kind: 'exit', name: 'to B' }, world: p.world, region: p.currentRegionId, over: false };
        p._botWalk('play', 4);
        await settle(5000);
        expect([own.mock.calls.length, waits.mock.calls.length, pressed(), of('move').at(-1), count(PLAYBACK_WALK_FAILED_EVENT)]).toEqual([1, 0, 'EEEEEEE', 'B', 0]);
    });

    it.each([['walking', false], ['stopped', true]])('the Bot\'s goal, given while the ROM was built and %s: it lives on, and the ROM is played when the bot walks', async (_n, stopped) => {
        const c = p.getPlaybackController();
        const stands = await whileBuilding(() => { c.walkTo({ kind: 'exit', name: 'to B' }); c.play(4); });
        if (stopped) c.stop();
        await stands();
        expect([!!p._botLeg.over, count(PLAYBACK_WALK_FAILED_EVENT), p._visualizer.isRunning()]).toEqual([false, 0, !stopped]);
        await settle(5000);
        expect(pressed()).toBe(stopped ? '' : 'EEEEEEE');
        if (stopped) { c.play(4); await settle(5000); }
        expect([pressed(), of('move').at(-1)]).toEqual(['EEEEEEE', 'B']);
        agreed('B');
    });

    it.each([['the NES view stands: its walk goes on', false], ['pending rules: it is answered once', true]])('the queue took an Explore over, then %s', async (_n, pending) => {
        settings.view = 'js';
        await enter('S');
        explore();
        await settle(300);
        startQueue();
        await settle(300);
        p._directExploreActive = true; // as when the queue's walk took it over
        expect(p._loopsDrivenAction).not.toBe(null);
        heard.length = 0;
        if (pending) p._haltInputDrivers();
        else { settings.view = 'nes'; await p.syncView(); expect(p._visualizer.isRunning()).toBe(true); await settle(20000); }
        expect(of('loops:substrateActionCompleted').map((d) => d.completed)).toEqual(pending ? [false] : [true, true]);
        expect(p._directExploreActive).toBe(false);
        if (pending) expect(p._visualizer.isRunning()).toBe(false);
        else expect([gs.getCurrentRegion(), pressed().endsWith('EEEEEEE'), published()]).toEqual(['B', true, []]);
    });
});

describe('the Loops queue by itself', () => {
    it.each([['js', ''], ['nes', 'EEEEEEEEEEEEEE']])('%s view: Start plays both blocks, each answered once', async (view, presses) => {
        settings.view = view;
        await enter('S');
        startQueue();
        await settle(60000);
        expect([of('loops:substrateActionCompleted'), of('move'), pressed(), published(), said()])
            .toEqual([[{ completed: true }, { completed: true }], ['S', 'A', 'B'], presses, [], []]);
    });

    it.each([['on', true], ['off', false]])('the NES game does not answer, Auto-restart %s: the queue stops, once, does not circle, and says why', async (_n, auto) => {
        await enter('S');
        nes.views[0].rom.ready = false;
        nes.silent = true;
        loops.setAutoRestartQueue(auto);
        startQueue();
        await settle(60000);
        expect(of('loops:substrateActionCompleted')).toEqual([{ completed: false, reason: 'the NES game does not answer. Press Reset under NES ROM', retry: false }]);
        expect([count('gameState:loopReset'), count('loops:actionRefused'), count('move'), said()]).toEqual([1, 1, 1, []]);
        expect([loops.isProcessing, loops._delegatedAction, p._loopsDrivenAction, p._visualizer.isRunning()]).toEqual([false, null, null, false]);
    });

    it.each([['js', ''], ['nes', 'EEEEEEE']])('%s view, Step: one block, and it lands paused', async (view, presses) => {
        settings.view = view;
        await enter('S');
        gs.setLoopModeActive(true);
        gs.setPath(MOVES.map((m) => ({ ...m })));
        loops.setBlockMode('S', 1, 'bot');
        heard.length = 0;
        loops.stepForward?.() ?? loops.step();
        await settle(20000);
        expect([of('move'), pressed(), loops.isPaused, loops._stepMode, loops.currentActionIndex]).toEqual([['A'], presses, true, false, 1]);
    });

    const QUEUES = {
        moves: MOVES,
        'a check': [{ type: 'locationCheck', sourceRegion: 'S', locationName: 'Spot', instanceNumber: 1 }, ...MOVES],
        'an Explore': [{ type: 'customAction', actionName: 'explore', sourceRegion: 'S', instanceNumber: 1 }, ...MOVES],
    };
    it.each(['bot', 'manual', 'record'].flatMap((mode) => Object.keys(QUEUES).map((what) => [mode, what])))('a world without mana, the NES game silent, a %s block with %s: it waits for the player, nothing asks the ROM, no banner comes', async (mode, what) => {
        mana = false;
        await enter('S');
        nes.views[0].rom.ready = false;
        nes.silent = true;
        gs.setLoopModeActive(true);
        gs.setPath(QUEUES[what].map((m) => ({ ...m })));
        loops.setBlockMode('S', 1, mode);
        expect(loops.getBlockMode('S', 1)).toBe(mode);
        heard.length = 0;
        loops.restartFromStart({ autoStart: true });
        await settle(20000);
        expect([count('loops:substrateActionBegan'), count('loops:substrateActionCompleted'), count('loops:actionRefused'), count('loopState:botWalkFailed')]).toEqual([0, 0, 0, 0]);
        expect([loops.livePlayRegion(), pressed(), said(), loops.lastActionRefusal]).toEqual(['S', '', [], null]);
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
