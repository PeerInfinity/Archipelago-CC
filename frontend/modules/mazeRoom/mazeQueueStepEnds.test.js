// walker-queue-step-ends: a Bot block's step for a check is done when its walk is on the check's cell, also when nobody is told of
// the check there (it is given, or was told of before). Real LoopState, gameState module, panel, walker and event bus; the state
// manager is played here, and in the NES view the console is the made-up one.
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
import { createWorld, setTile, TILE_WALL } from './mazeRoomEngine.js';
import { makeRomConsole } from './romConsole.testkit.js';
const room = () => { const w = createWorld(9, 5, { entrance: { x: 1, y: 2 }, manaEnabled: true, exits: [{ exit_id: 'E', x: 8, y: 2, side: 'E', exitName: 'to B', targetRegion: 'B' }] });
    w.items.set('4,2', 'Gem'); w.items.set('6,1', 'Gem');
    w.itemLocationNames = new Map([['4,2', 'Spot'], ['6,1', 'Spot2']]); return w; };
let gs, ls, p, worlds, receive, log, offs, ap, holds;
const bus = { publish: (e, d) => { eventBus.registerPublisher(e, 'test'); eventBus.publish(e, d, 'test'); },
    subscribe: (e, h) => { eventBus.subscribe(e, h, 'test'); offs.push([e, h]); }, unsubscribe: (e, h) => eventBus.unsubscribe(e, h, 'test') };
const pub = (m, n, f) => { centralRegistry.publicFunctions.get(m)?.delete(n); centralRegistry.registerPublicFunction(m, n, f); };
const snapshot = () => ({ inventory: {}, checkedLocations: [...ap.checked], locationReachability: Object.fromEntries(['Spot', 'Spot2', 'SpotB'].map((n) => [n, ap.checked.includes(n) ? 'checked' : holds ? 'reachable' : 'unreachable'])) });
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
const go = (ms) => vi.advanceTimersByTimeAsync(ms);
const say = () => bus.publish('stateManager:snapshotUpdated', { snapshot: snapshot() });
const press = (n) => { for (let i = 0; i < n; i++) p._handleKeydown({ key: 'ArrowRight', preventDefault() {} }); };
const at = () => `${p.currentRegionId} ${p.state.player_pos.x},${p.state.player_pos.y}`;
/** What is left open: nothing, once a queue is done. */
const over = () => [ls.getProcessingState(), !!ls._delegatedAction, !!p._loopsDrivenAction, p._mazeQueue.length - p._mazeQueue.cursor];
const OVER = ['completed', false, false, 0];
const spot = (name = 'Spot') => gs.addLocationCheck(name, 'A'), wayOn = () => gs.updatePath('B', 'to B', 'A');
/** The steps begun and answered, in order: one answer each, before the next begins or right after it (the answer starts the next). */
const steps = () => ({ began: log.filter((l) => l.startsWith('began')).map((l) => l.slice(6)), answers: log.filter((l) => l.startsWith('answered')).map((l) => l.slice(9)) });
async function run() { ls.setBlockMode('A', 1, 'bot'); ls.startProcessing(); await go(20000); say(); }
const NEW_LOOP = {
    Restart: () => ls.restartFromStart({ autoStart: true }),
    'out of mana': () => { gs.currentMana = 0; p._fireLoopReset(); },
};
async function newLoop(how) { log.length = 0; NEW_LOOP[how](); await go(300); if (!ls.isProcessing) ls.startProcessing(); await go(20000); }
/** The walks the panel asks the walker for, and the times its clock is started from standing still. */
function count() {
    const v = p._visualizer, walks = [], starts = [], [walk, play] = [v.walkToTile.bind(v), v.play.bind(v)];
    v.walkToTile = (t, ...r) => { walks.push(`${t.x},${t.y}`); return walk(t, ...r); };
    v.play = (...r) => { if (!v.isRunning()) starts.push(at()); return play(...r); };
    return { walks, starts };
}

describe('a Bot block whose first step is a check given in an earlier loop', () => {
    const QUEUES = { 'the check alone': () => spot(), 'the check, then the way on': () => { spot(); wayOn(); }, 'two checks, then the way on': () => { spot(); spot('Spot2'); wayOn(); } };
    it.each(Object.keys(QUEUES).flatMap((q) => Object.keys(NEW_LOOP).map((n) => [q, n])))('%s, new loop by %s: the queue is done in every loop', async (q, n) => {
        holds = true; enter(); QUEUES[q]();
        await run();
        const end = at(), given = [...ap.checked];
        expect([over(), given.includes('Spot')]).toEqual([OVER, true]);
        for (let loop = 2; loop <= 4; loop++) {
            await newLoop(n);
            expect([loop, over(), at(), ap.checked]).toEqual([loop, OVER, end, given]);
            expect(steps().answers).toEqual(steps().began.map(() => 'true'));
        }
    });
});

describe('a Bot block for a check on the cell the player stands on', () => {
    it('stepped on by hand and given: done, without a step', async () => {
        holds = true; enter(); press(3); await go(500); say();
        expect([ap.checked, at()]).toEqual([['Spot'], 'A 4,2']);
        spot(); await run();
        expect([over(), at(), steps(), p._visualizer.isRunning()]).toEqual([OVER, 'A 4,2', { began: ['locationCheck'], answers: ['true'] }, false]);
    });
    it('on the cell the player arrives on, told to nobody yet: done, and given', async () => {
        worlds.A.itemLocationNames = new Map([['1,2', 'Spot']]); worlds.A.items = new Map([['1,2', 'Gem']]);
        holds = true; enter(); spot(); wayOn(); await run();
        expect([over(), at(), ap.checked]).toEqual([OVER, 'B 1,2', ['Spot']]);
    });
});

describe('a check the app refused', () => {
    it.each([[false, []], [true, ['Spot']]])('in the next loop, its rule then %s: the block is done, and the check given when it may be', async (later, given) => {
        enter(); spot(); wayOn(); await run();
        expect([over(), ap.checked]).toEqual([OVER, []]);
        holds = later; say(); await newLoop('Restart');
        expect([over(), at(), ap.checked]).toEqual([OVER, 'B 1,2', given]);
    });
});

describe('the answer may start the next step at once, from inside the walk that ends', () => {
    const inside = async (queue) => { // on the check's cell, given: the first step ends inside its own walkToTile
        holds = true; enter(); press(3); await go(500); say(); log.length = 0; const c = count(); spot(); queue(); await run(); return c;
    };
    const arriving = async (queue) => { // given in loop 1: in loop 2 the first step ends inside _onVisualizerChange
        holds = true; worlds.A.items.delete('6,1'); worlds.A.itemLocationNames.delete('6,1'); enter(); spot(); await run();
        worlds.A.items.set('6,1', 'Gem'); worlds.A.itemLocationNames.set('6,1', 'Spot2'); const c = count(); log.length = 0;
        queue(); await newLoop('Restart'); return c;
    };
    it.each([['started on the cell', inside, 'A 4,2'], ['arriving on it', arriving, 'A 1,2']])('%s, then the way on: one walk each, one clock start in all', async (_n, how, start) => {
        const c = await how(() => wayOn());
        expect([over(), at(), steps(), c.walks]).toEqual([OVER, 'B 1,2', { began: ['locationCheck', 'regionMove'], answers: ['true', 'true'] }, ['4,2', '8,2']]);
        expect(c.starts).toEqual([start]);
    });
    it.each([['started on the cell', inside], ['arriving on it', arriving]])('%s, then another check: that one is walked to and answered once', async (_n, how) => {
        const c = await how(() => spot('Spot2'));
        expect([over(), at(), ap.checked]).toEqual([OVER, 'A 6,1', ['Spot', 'Spot2']]);
        expect([steps().answers, c.walks]).toEqual([steps().began.map(() => 'true'), ['4,2', '6,1']]);
    });
    it.each([['started on the cell', inside], ['arriving on it', arriving]])('%s, then Explore: it explores to its end and is answered once', async (_n, how) => {
        p.fogEnabled = true;
        const c = await how(() => { gs.addCustomAction('explore', {}); wayOn(); });
        expect([over(), at(), steps()]).toEqual([OVER, 'B 1,2', { began: ['locationCheck', 'customAction', 'regionMove'], answers: ['true', 'true', 'true'] }]);
        expect(c.walks.length).toBe(new Set(c.walks).size); // no leg is planned twice
    });
    it('the same check three times, never given: each is answered once, and the way on is walked once', async () => {
        enter(); spot(); spot(); spot(); wayOn(); const c = count(); await run();
        const n = gs.getPath().filter((e) => e.type === 'locationCheck').length;
        expect([n > 1, over(), at()]).toEqual([true, OVER, 'B 1,2']);
        expect(steps()).toEqual({ began: [...Array(n).fill('locationCheck'), 'regionMove'], answers: Array(n + 1).fill('true') });
        expect(c.walks).toEqual([...Array(n).fill('4,2'), '8,2']);
    });
});

describe('a listener that starts the next step inside the answer (Loops waits for the next frame): the next step is whole', () => {
    const NEXT = { 'the way on': [{ type: 'regionMove', sourceRegion: 'A', destinationRegion: 'B' }, '8,2', 'B 1,2'],
        'another check': [{ type: 'locationCheck', sourceRegion: 'A', locationName: 'Spot2' }, '6,1', 'A 6,1'], 'the same check': [{ type: 'locationCheck', sourceRegion: 'A', locationName: 'Spot' }, '4,2', 'A 4,2'] };
    it.each(['on the cell', 'arriving on it'].flatMap((w) => Object.keys(NEXT).map((n) => [w, n])))('%s, then %s', async (where, n) => {
        const [next, goal, end] = NEXT[n]; holds = true; enter(); press(3); await go(500); say();
        if (where === 'arriving on it') p._resetPlayer();
        const c = count(), answers = [], open = [];
        bus.subscribe('loops:substrateActionCompleted', (d) => { answers.push(d.completed); if (answers.length > 1) return;
            p._onLoopsSubstrateActionBegan({ action: next }); open.push(p._loopsDrivenAction?.type ?? null, p._mazeQueue.length - p._mazeQueue.cursor); });
        p._onLoopsSubstrateActionBegan({ action: { type: 'locationCheck', sourceRegion: 'A', locationName: 'Spot' } });
        const left = p._mazeQueue.length - p._mazeQueue.cursor;
        if (where === 'on the cell') expect([p._loopsDrivenAction, left, p._visualizer.isRunning()]).toEqual(n === 'the same check' ? [null, 0, false] : [next, open[1], true]);
        await go(10000);
        expect([answers, c.walks, at(), !!p._loopsDrivenAction, c.starts.length]).toEqual([[true, true], ['4,2', goal], end, false, where === 'on the cell' && n === 'the same check' ? 0 : 1]);
        if (n !== 'the same check') expect([open[0], open[1] > 0]).toEqual([next.type, true]);
    });
});

describe('not before the walk is over', () => {
    it('a walk that ended somewhere else leaves the step open', async () => {
        enter(); spot(); ls.setBlockMode('A', 1, 'bot'); ls.startProcessing(); for (let i = 0; i < 50 && !p._loopsDrivenAction; i++) await go(4);
        p._visualizer.walkToTile({ x: 2, y: 2 }); await go(3000);
        expect([at(), !!p._loopsDrivenAction, steps().answers]).toEqual(['A 2,2', true, []]);
    });
    it('a block for a check further on goes over the cell of a given one', async () => {
        holds = true; enter(); press(3); await go(500); say(); p._resetPlayer(); spot('Spot2'); await run();
        expect([over(), at(), ap.checked]).toEqual([OVER, 'A 6,1', ['Spot', 'Spot2']]);
    });
    it("a walk over the check's own cell with its goal beyond: the step stays open on the cell", async () => {
        enter(); p._visualizer._checkedLocations.add('Spot'); spot(); ls.setBlockMode('A', 1, 'bot');
        ls.startProcessing(); for (let i = 0; i < 50 && !p._loopsDrivenAction; i++) await go(4);
        p._visualizer.walkToTile({ x: 6, y: 2 }); const seen = [];
        for (let i = 0; i < 400 && p.state.player_pos.x < 5; i++) { await go(16); if (p.state.player_pos.x === 4) seen.push(!!p._loopsDrivenAction); }
        expect([seen.length > 0, seen.every(Boolean)]).toEqual([true, true]);
    });
    it('no way to the cell: it fails before it, as ever', async () => {
        for (const [x, y] of [[3, 2], [5, 2], [4, 1], [4, 3]]) setTile(worlds.A, x, y, TILE_WALL);
        enter(); spot(); ls.setBlockMode('A', 1, 'bot'); ls.startProcessing(); await go(20000);
        expect([at(), steps().answers, !!p._loopsDrivenAction]).toEqual(['A 1,2', ['false'], false]);
    });
});

it('other rules are loaded: the walker forgets the checks it knew, and tells the app of the one of the same name', async () => {
    const walk = async () => { log.length = 0; p._visualizer.walkToTile({ x: 4, y: 2 }); p._visualizer.play(); await go(5000); p._visualizer.stop(); return log.filter((l) => /Check/.test(l)); };
    holds = true; enter();
    expect(await walk()).toEqual(['system:locationCheck Spot -> given']);
    enter();
    expect([await walk(), at()]).toEqual([[], 'A 4,2']);
    ap.checked = []; p._subscribeToRulesData();
    bus.publish('stateManager:rawJsonDataLoaded', { source: 'other', rawJsonData: null }); say(); enter();
    expect([await walk(), at()]).toEqual([['system:locationCheck Spot -> given'], 'A 4,2']);
    p._unsubRulesLoaded();
});

describe('in the NES view', () => {
    let rom;
    const ask = async (name) => { p._onLoopsSubstrateActionBegan({ action: { sourceRegion: 'A', type: 'locationCheck', locationName: name } });
        for (let i = 0; i < 60 && p._loopsDrivenAction; i++) p._visualizer.step(); p._visualizer.stop(); await go(100); say(); };
    beforeEach(() => {
        p.rootElement = { focus() {}, querySelector: () => null }; p.syncView = () => {}; p._viewSync = null;
        rom = makeRomConsole(worlds.A, 'A', { published: (_w, d) => check('view', d) }); rom.auto('now');
        Object.assign(rom.view, { follow() {}, _say() {}, destroy() {}, releaseKeys() {}, handleKey() {} });
        enter(); p._nesView = rom.view; rom.goTo(null, 'A', { x: 1, y: 2 });
    });
    const back = () => { p._onResetPlayerClick(); rom.goTo(null, 'A', { x: 1, y: 2 }); log.length = 0; };
    it.each([[true, 'given'], [false, 'refused']])('the walk goes to the check a second time (rule %s, %s before): answered once, on its cell', async (rule) => {
        holds = rule; await ask('Spot');
        expect(steps().answers).toEqual(['true']);
        for (let n = 0; n < 2; n++) {
            back(); await ask('Spot');
            expect([p._nesView === rom.view, steps().answers, !!p._loopsDrivenAction, rom.state.player_pos]).toEqual([true, ['true'], false, { x: 4, y: 2 }]);
        }
    });
    it.each([[true, 'already'], [false, 'refused']])('the ROM tells of the check again although the walker has it as done (rule %s): the app is told once, the step answered once', async (rule, what) => {
        holds = true; await ask('Spot');
        expect(p._visualizer._checkedLocations.has('Spot')).toBe(true);
        if (!rule) { ap.checked = []; holds = false; }
        for (let n = 0; n < 2; n++) {
            back(); rom.checked.clear(); await ask('Spot');
            expect([log.filter((l) => /Spot ->/.test(l)), steps().answers, !!p._loopsDrivenAction, rom.state.player_pos]).toEqual([[`view Spot -> ${what}`], ['true'], false, { x: 4, y: 2 }]);
        }
    });
    it.each([1, 2, 3])('press %i to a given check is read late: the step is answered once, on its cell', async (n) => {
        holds = true; await ask('Spot'); back(); rom.next = [...Array(n - 1).fill('made'), 'late']; await ask('Spot');
        expect([rom.next.length, steps().answers, !!p._loopsDrivenAction, rom.state.player_pos]).toEqual([0, ['true'], false, { x: 4, y: 2 }]);
    });
    it('asked for on the cell: answered at once, no key pressed', async () => {
        holds = true; await ask('Spot'); log.length = 0; const n = rom.pressed.length; await ask('Spot');
        expect([steps().answers, rom.pressed.length - n, !!p._loopsDrivenAction]).toEqual([['true'], 0, false]);
    });
});
