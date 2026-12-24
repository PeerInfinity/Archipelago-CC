/**
 * Who pays for a maze step in Loop mode (⚖ the maintainer 2026-12-23, 105c8f91-6c5a-499e-9758-f5bd3821dc75: "Every step costs the
 * same, whoever makes it, and is paid in the room where it was made. If mana runs out during an Explore, a new loop begins, as
 * with keys. This covers Loop mode only."). Real LoopState, gate, gameState module, cost data, maze panel, walker and recorder
 * on one bus; procgenPlayer is played by `move`. The price itself: `mazeStepCharge.test.js`.
 *
 * A tile costs 7 in M, H, I and P, 10 in the level A|A2, 20 in B behind every exit; a check costs 11.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import * as gameStateModule from '../gameState/index.js';
import { getGameStateSingleton, _testOnly_resetGameStateSingleton } from '../gameState/singleton.js';
import { CostDataManager } from '../loops/costDataManager.js';
import { LoopState } from '../loops/loopState.js';
import { makeStubStateManager } from '../loops/testHarness.js';
import stateManagerProxySingleton from '../stateManager/stateManagerProxySingleton.js';
import { MazeRoomUI } from './mazeRoomUI.js';
import { substrateRegistryEntry as mazeProcgenEntry } from './mazeRoomLibrary.js';
import { _testOnly_resetModuleState } from './index.js';
import { _testOnly_clearAll } from '../loops/savedQueueStore.js';
import { createWorld, SHARED_WORLD_ALPHABET, TILE_WALL, checkPulls, setTile } from './mazeRoomEngine.js';
import { itemActionPicture, SWORD } from './mazeItemActions.fixtures.js';

const RICH = 1e6;
const HAVE = { 'Dark Suit': 1, [SWORD]: 1 };
let gs, ls, p, worlds, receive, log, offs, checked, pays, start;

/** A 9x5 open room, entrance 1,2. `exits`: exit id to `[x, y, the region behind it]`. */
const room = (exits, more = {}) => Object.assign(createWorld(9, 5, { entrance: { x: 1, y: 2 },
    exits: Object.entries(exits).map(([id, [x, y, to]]) => ({ exit_id: id, x, y, side: 'E', exitName: `to ${to}`, targetRegion: to })) }), more);
const withCheck = (world, cell, name) => { world.items.set(cell, 'gem'); world.itemLocationNames = new Map([[cell, name]]); return world; };

function makeWorlds() {
    const M = withCheck(room({ E: [8, 2, 'B'] }), '4,2', 'Spot');
    // one level world of two regions: A its west part, A2 its east part
    const L = withCheck(room({ E: [8, 2, 'B'] }, { sharedWorld: { regions: ['A', 'A2'], links: { 'A>A2': 'to A2', 'A2>A': 'to A' },
        rows: Array(5).fill([0, 0, 0, 0, 0, 1, 1, 1, 1].map((r) => SHARED_WORLD_ALPHABET[r]).join('')) } }), '6,2', 'chest');
    // a moving hazard in a one-cell gap: the way out has a wait in it
    const H = room({ E: [8, 2, 'B'] });
    for (const y of [0, 1, 3, 4]) setTile(H, 5, y, TILE_WALL);
    H.hazards = [{ id: 'h', shape: 'linear', tiles: [1, 2, 3].map((y) => ({ x: 6, y })), cycleLength: 4, phase: 0 }];
    // a rock in the only way: a turn and a use of the sword
    const I = itemActionPicture(['######', '#.r..X', '#.P..#', '######']);
    Object.assign(I.exits.get('exit'), { targetRegion: 'B', exitName: 'to B', side: 'E' });
    for (const x of [3, 4]) setTile(I, x, 2, TILE_WALL);
    // a trap that pulls
    const rows = ['#########', '#.......#', '###.#.###', '#########'];
    const P = createWorld(9, 4, { entrance: { x: 1, y: 1 }, exits: [{ exit_id: 'E', x: 7, y: 1, side: 'E', exitName: 'to B', targetRegion: 'B' }] });
    rows.forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') setTile(P, x, y, TILE_WALL); }));
    P.obstacleLib = { ...P.obstacleLib, a: { id: 'a', kind: 'pull', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'Dark Suit' } } } };
    const c = (x) => ({ x, y: 1 });
    P.pulls = checkPulls([{ x: 3, y: 2, from: [c(2), c(3), c(4)], gate: 'a', passes: [{ from: c(1), to: c(2) }], yields: [{ from: c(5), to: c(4) }] }], P, 'test');
    const all = { M, A: L, A2: L, H, I, P, B: room({ E: [8, 2, 'D'] }), C: room({ E: [8, 2, 'M'] }) };
    for (const w of Object.values(all)) Object.assign(w, { manaEnabled: true, longestShortestPath: 8 });
    return all;
}
const COSTS = { regions: { L: { moveCost: 80 }, B: { moveCost: 160 }, C: { moveCost: 8 }, H: { moveCost: 56 }, I: { moveCost: 56 }, P: { moveCost: 56 },
    M: { moveCost: 56, xpGainScale: 0.5 } }, locations: { chest: 11, Spot: 11 } };

const bus = {
    publish: (event, data) => { eventBus.registerPublisher(event, 'test'); eventBus.publish(event, data, 'test'); },
    subscribe: (event, handler) => { eventBus.subscribe(event, handler, 'test'); offs.push([event, handler]); },
    unsubscribe: (event, handler) => eventBus.unsubscribe(event, handler, 'test'),
};
const publicFunction = (module, name, fn) => { centralRegistry.publicFunctions.get(module)?.delete(name); centralRegistry.registerPublicFunction(module, name, fn); };

/** One `user:regionMove`, as the app plays it. */
function move(data) {
    const { sourceRegion, targetRegion } = data;
    if (!ls.evaluateActionGate({ kind: 'move', regionName: sourceRegion, data }).allowed) return;
    log.push(data.fromReset ? `new loop at ${targetRegion}` : `${sourceRegion}>${targetRegion}`);
    const world = worlds[targetRegion];
    const sameWorld = !data.fromReset && world === worlds[sourceRegion] && targetRegion !== sourceRegion;
    if (world) p.applyLoadedRegion({ region_id: targetRegion, world, arrivedFrom: null, ...(sameWorld ? { sameWorld } : {}) });
    receive['user:regionMove'](data);
}
function check({ locationName, regionName }) {
    log.push(`check ${locationName} in ${regionName}`);
    checked.add(locationName);
    ls.noteLocationChecked(locationName);
    ls._handleBotWake_locationCheck(locationName);
}
const go = (ms) => vi.advanceTimersByTimeAsync(ms);

/**
 * The player in `room`, its block on `mode`, the queue running (`loop: false`: Loop mode off). `queued`: 'explore' or 'check'
 * in front of the exit; `exit: false`: no exit after it; `home`: where a new loop starts (default: this room).
 */
async function begin(region, { mode = 'manual', loop = true, mana = RICH, queued = null, exit = true, flag = false, home = region, change = null } = {}) {
    end();
    start = home;
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (f) => setTimeout(() => f(Date.now()), 16));
    vi.stubGlobal('cancelAnimationFrame', clearTimeout);
    for (const m of ['log', 'info', 'warn', 'error']) vi.spyOn(console, m).mockImplementation(() => {});
    _testOnly_resetModuleState();
    _testOnly_resetGameStateSingleton();
    [log, offs, receive, checked, pays] = [[], [], {}, new Set(), []];
    substrateRegistry.clear();
    substrateRegistry.register({ ...mazeProcgenEntry, getPlaybackController: () => p.getPlaybackController() });
    const noop = () => {};
    await gameStateModule.register({ registerDispatcherReceiver: (_m, event, fn) => { receive[event] = fn; }, registerEventBusPublisher: noop,
        registerPublicFunction: noop, registerDispatcherSender: noop, registerSettingsSchema: noop, registerEventBusSubscriberIntent: noop });
    await gameStateModule.initialize('gameState', 0, { getEventBus: () => bus, getDispatcher: () => ({ publishToNextModule: noop }) });
    gs = getGameStateSingleton();
    worlds = makeWorlds();
    change?.(worlds);
    const snapshot = () => ({ inventory: HAVE, checkedLocations: [...checked], locationReachability: {}, flags: [], player: { slot: 1 } });
    const facts = { items: new Map(), groups: {}, regions: new Map(), exits: new Map(), locations: new Map(), progressionMapping: {}, playerId: '1' };
    vi.spyOn(stateManagerProxySingleton, 'getSnapshot').mockImplementation(snapshot);
    vi.spyOn(stateManagerProxySingleton, 'getLatestStateSnapshot').mockImplementation(snapshot);
    vi.spyOn(stateManagerProxySingleton, 'getStaticData').mockImplementation(() => facts);
    vi.spyOn(stateManagerProxySingleton, 'pingWorker').mockImplementation(() => Promise.resolve());
    const dispatcher = { publish: (event, data) => { if (event === 'user:regionMove') move(data); else if (/locationCheck$/.test(event)) check(data); }, publishToNextModule: noop };
    MazeRoomUI.moduleApis = { dispatcher };
    ls = new LoopState();
    ls.setDependencies({ eventBus: bus, dispatcher, stateManager: { ...makeStubStateManager(), getLatestStateSnapshot: snapshot,
        getStaticData: () => ({ regions: new Map(), locations: new Map([['chest', { parent_region: 'A2' }]]) }) },
    gameState: { getState: () => gs, getPath: () => gs.getPath(), getCurrentRegion: () => gs.getCurrentRegion(), getCurrentMana: () => gs.getCurrentMana(),
        getMaxMana: () => gs.getMaxMana(), refillMana: () => gs.refillMana(), getQueueEndRegion: () => gs.getLastRegionInPath() } });
    eventBus.registerPublisher('loops:substrateActionCompleted', 'mazeRoom');
    bus.subscribe('loops:substrateActionCompleted', (d) => log.push(d.completed ? 'done' : 'not done'));
    const costs = new CostDataManager(bus);
    costs.setCostData(COSTS);
    ls.setCostDataManager(costs);
    for (const [name, fn] of Object.entries({ getCostDataManager: () => costs, getLoopState: () => ls, livePlayRegion: () => ls.livePlayRegion(),
        gateSubstrateAction: (q) => ls.evaluateActionGate(q).allowed, announceForeignNewLoop: (d) => ls.announceForeignNewLoop(d) })) publicFunction('loops', name, fn);
    publicFunction('procgenPlayer', 'getRegionInfo', (r) => (worlds[r] ? { substrate: 'maze', manaEnabled: worlds[r].manaEnabled === true,
        loopModeMana: worlds[r].loopModeMana === true } : null));
    publicFunction('procgenPlayer', 'getResolvedStartRegion', () => start);
    const sidecars = Object.fromEntries(Object.keys(worlds).map((r) => [r, { substrate: 'maze', ...(r[0] === 'A' ? { shared_world: 'L' } : {}) }]));
    bus.publish('stateManager:rawJsonDataLoaded', { rawJsonData: { preset_sidecars: { 1: sidecars } }, selectedPlayerInfo: { playerId: '1' } });
    gs.setStartRegions([home]);
    gs.setCurrentRegion(home);
    gs.isLoopModeActive = loop;
    gs.noManaDepletionReset = flag;
    gs.maxMana = gs.currentMana = mana;
    p = new MazeRoomUI(null, {});
    p.render = noop;
    p.externalInventory = new Map(Object.entries(HAVE));
    p._isLoopModeActive = loop;
    p.applyLoadedRegion({ region_id: region, world: worlds[region], arrivedFrom: null });
    const deduct = gs.deductMana.bind(gs);
    const award = gs.addRegionXP.bind(gs);
    gs.deductMana = (mana) => { pays.push({ mana }); log.push(`pay ${+mana.toFixed(2)}`); return deduct(mana); };
    gs.addRegionXP = (r, xp) => { Object.assign(pays.at(-1) ?? {}, { region: r, xp }); return award(r, xp); };
    if (queued === 'explore') { fog(); gs.addCustomAction('explore', {}, region); }
    if (queued === 'check') gs.addLocationCheck('Spot', region);
    if (home !== region) gs.updatePath(region, `to ${region}`, home);
    if (exit) {
        if (region === 'A') gs.updatePath('A2', 'to A2', 'A');
        gs.updatePath('B', 'to B', region === 'A' ? 'A2' : region);
    }
    gs.setCurrentRegion(region);
    if (!loop) return;
    ls.setBlockMode(ls.blockNameOf(region), 1, mode);
    ls.setBlockMode('B', 1, 'manual');
    if (home === region) { ls.startProcessing(); await go(100); return; }
    // the loop starts elsewhere: the queue stands at this room's block
    ls.isProcessing = true;
    ls.currentActionIndex = 1;
    ls.currentAction = ls.getActionQueue()[1];
    ls._processFrame(1);
    ls._processFrame(20);
}
/** Nothing of a rig stays for the next one. */
function end() {
    if (!p) return;
    ls.stopProcessing();
    ls.stopTimeDrain();
    p.destroy();
    for (const [event, handler] of offs) eventBus.unsubscribe(event, handler, 'test');
    for (const name of ['gateSubstrateAction', 'livePlayRegion', 'getLoopState', 'getCostDataManager', 'announceForeignNewLoop']) centralRegistry.publicFunctions.get('loops')?.delete(name);
    MazeRoomUI.moduleApis = undefined;
    substrateRegistry.clear();
    _testOnly_clearAll();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    p = null;
}
afterEach(end);

const KEY = { N: 'ArrowUp', S: 'ArrowDown', E: 'ArrowRight', W: 'ArrowLeft', _: ' ', z: 'z' };
/** Key presses: `tN` turns, `_` waits, `z` swings the sword. */
const press = (keys) => { for (const k of keys.split(' ')) p._handleKeydown({ key: KEY[k.at(-1)], shiftKey: k[0] === 't', preventDefault() {} }); };
const WAY = { M: 'E E E E E E E', A: 'E E E E E E E', H: 'E E E E _ E E E', I: 'tN z N E E E', P: 'E _ N E E E E' };
const fog = () => { p.fogEnabled = true; p.seenTilesByRegion.clear(); p._expandFogVisibility(p._computeVisibleAt(p.state.player_pos)); };
const toExit = () => { const c = p.getPlaybackController(); c.walkTo({ kind: 'exit', name: 'to B' }); return c; };
const total = () => +pays.reduce((n, x) => n + x.mana, 0).toFixed(2);
/** What was paid, step by step: `mana region`. */
const steps = () => pays.map((x) => `${+x.mana.toFixed(2)} ${x.region}`);
const at = () => `${p.currentRegionId} ${p.state.player_pos.x},${p.state.player_pos.y}`;
const loops = () => gs.loopResetCount;

/** Every way through a room to its exit in a block the player plays. */
const BY = {
    keys: async (r) => { press(WAY[r]); },
    '▶ of the panel': async () => { p._playByHand('play', 100); await go(1500); },
    'Step of the panel': async () => { for (let i = 0; i < 20 && p.currentRegionId !== 'B'; i++) p._playByHand('step'); },
    'Instant of the panel': async () => { p._playByHand('instant', 100); },
    'the Playback Bot, playing': async () => { toExit().play(100); await go(1500); },
    'the Playback Bot, by steps': async () => { const c = toExit(); for (let i = 0; i < 20 && p.currentRegionId !== 'B'; i++) c.step(); },
    'the Playback Bot, at once': async () => { toExit().instant(); },
};
const WALKS = {
    M: ['7 M', '7 M', '11 M', '7 M', '7 M', '7 M', '7 M'],
    A: ['10 A', '10 A', '10 A', '10 A2', '11 A2', '10 A2', '10 A2'], // the step over the line: in the part it arrives in
    H: Array(8).fill('7 H'), // seven steps and a wait
    I: Array(6).fill('7 I'), // a turn, a use, four steps
    P: Array(7).fill('7 P'),
};

describe('the same way out costs the same, in the room where each step was made', () => {
    for (const [r, want] of Object.entries(WALKS)) {
        it.each(Object.keys(BY))(`${r}, in a block the player plays: %s`, async (who) => {
            await begin(r);
            await BY[who](r);
            expect([steps(), p.currentRegionId, loops()]).toEqual([want, 'B', 0]);
        });
        it(`${r}, in a Bot block`, async () => {
            await begin(r, { mode: 'bot' });
            await go(9000);
            expect([steps(), p.currentRegionId, loops()]).toEqual([want, 'B', 0]);
        });
    }
    it('the XP goes to the room, at its factor: the walker\'s steps, a wait and a turn', async () => {
        await begin('M', { mode: 'bot' });
        await go(9000);
        expect(pays.map((x) => x.xp)).toEqual([3.5, 3.5, 5.5, 3.5, 3.5, 3.5, 3.5]);
        await begin('M');
        press('_');
        expect(pays).toEqual([{ mana: 7, region: 'M', xp: 3.5 }]);
    });
    it('the queue\'s check costs its price in a Bot block, as by keys', async () => {
        await begin('M', { mode: 'bot', queued: 'check', exit: false });
        await go(5000);
        expect([steps(), [...checked]]).toEqual([['7 M', '7 M', '11 M'], ['Spot']]);
    });
    it('a check Archipelago already has costs a tile, also when the walker was not there', async () => {
        await begin('M', { mode: 'bot', exit: false });
        checked.add('Spot');
        p.externalCheckedLocations = new Set(checked);
        gs.updatePath('B', 'to B', 'M');
        ls.startProcessing();
        await go(9000);
        expect([new Set(steps()), p.currentRegionId]).toEqual([new Set(['7 M']), 'B']);
    });
    it('paid before it is told: the check, the crossing, the exit', async () => {
        await begin('A', { mode: 'bot' });
        await go(9000);
        expect(log.filter((l) => l !== 'done')).toEqual(['pay 10', 'pay 10', 'pay 10', 'pay 10', 'A>A2', 'pay 11', 'check chest in A2', 'pay 10', 'pay 10', 'A2>B']);
    });
});

describe('Explore', () => {
    it.each(['M', 'P'])('its steps in %s cost a tile each, by the button and from the queue', async (r) => {
        await begin(r);
        fog();
        p._onExploreButtonClick();
        await go(15000);
        const button = steps();
        expect(button.length).toBeGreaterThan(5);
        expect(new Set(pays.map((x) => x.region))).toEqual(new Set([r]));
        expect(at()).not.toMatch(/^B/);
        await begin(r, { mode: 'bot', queued: 'explore', exit: false });
        await go(20000);
        expect(steps()).toEqual(button);
    });
    it('the mana runs out during it: a new loop, and nothing walks on', async () => {
        await begin('M', { mana: 40 });
        fog();
        p._onExploreButtonClick();
        await go(8000);
        expect([total(), loops(), at(), p._directExploreActive, p._visualizer.isRunning()]).toEqual([46, 1, 'M 1,2', false, false]);
    });
});

describe('the last mana', () => {
    const LAST = {
        'a move': ['M', 10, 14, []],
        'the check': ['M', 19, 25, ['check Spot in M']],
        'the crossing': ['A', 35, 40, []],
        'the exit': ['M', 49, 53, ['check Spot in M']],
        'the exit of a level': ['A', 68, 71, ['A>A2', 'check chest in A2']],
    };
    for (const [what, [r, mana, paid, told]] of Object.entries(LAST)) {
        it.each(['keys', 'the Playback Bot, by steps', 'a Bot block'])(`on ${what}, by %s: one new loop, and the step is not told (a check is)`, async (who) => {
            await begin(r, { mana, mode: who === 'a Bot block' ? 'bot' : 'manual' });
            if (who === 'keys') for (const k of WAY[r].split(' ')) { if (loops()) break; press(k); }
            else if (who === 'a Bot block') for (let i = 0; i < 400 && !loops(); i++) await go(10);
            else { const c = toExit(); for (let i = 0; i < 9 && !loops(); i++) c.step(); }
            expect([total(), loops(), at()]).toEqual([paid, 1, `${r} 1,2`]);
            expect(log.filter((l) => !/^pay|^new loop|done$/.test(l))).toEqual(told);
        });
    }
    // the prototype told it but the walker forgot it: every later loop paid for the same check again
    it('a Bot block\'s check outside the start room counts, is told once, and costs a tile in the next loop', async () => {
        await begin('M', { mode: 'bot', mana: 19, home: 'C' });
        for (let i = 0; i < 400 && !loops(); i++) await go(10);
        expect([loops(), p.currentRegionId, log.filter((l) => l.startsWith('check'))]).toEqual([1, 'C', ['check Spot in M']]);
        ls.stopProcessing();
        pays.length = 0;
        gs.currentMana = RICH;
        p.applyLoadedRegion({ region_id: 'M', world: worlds.M, arrivedFrom: null });
        p._onLoopsSubstrateActionBegan({ action: { type: 'regionMove', sourceRegion: 'M', destinationRegion: 'B' } });
        for (let i = 0; i < 20 && p.currentRegionId === 'M'; i++) p._visualizer.step();
        expect([new Set(steps()), log.filter((l) => l.startsWith('check')).length]).toEqual([new Set(['7 M']), 1]);
    });
    it('with "no reset at zero mana" nothing begins a new loop: a wait, a use, a Bot block\'s exit', async () => {
        await begin('M', { mana: 5, flag: true });
        press('_');
        expect([gs.getCurrentMana(), loops()]).toEqual([-2, 0]);
        await begin('I', { mana: 10, flag: true });
        press('tN z');
        expect([gs.getCurrentMana(), loops()]).toEqual([-4, 0]);
        await begin('M', { mode: 'bot', mana: 49, flag: true });
        await go(9000);
        expect([gs.getCurrentMana(), loops(), p.currentRegionId]).toEqual([-4, 0, 'B']);
    });
});

describe('what stays free', () => {
    it.each(Object.keys(BY).slice(1))('Loop mode off: %s', async (who) => {
        await begin('M', { loop: false });
        await BY[who]('M');
        expect([p.currentRegionId, pays]).toEqual(['B', []]);
    });
    it('Loop mode off: Explore; a key press pays', async () => {
        await begin('M', { loop: false });
        fog();
        p._onExploreButtonClick();
        await go(8000);
        expect([p.seenTilesByRegion.size > 0, pays]).toEqual([true, []]);
        press('W');
        expect(steps()).toEqual(['7 M']);
    });
    it('Loop mode on, the queue not in this room: keys and Explore', async () => {
        await begin('M', { exit: false });
        ls.stopProcessing();
        press('E E');
        fog();
        p._onExploreButtonClick();
        await go(8000);
        expect(pays).toEqual([]);
    });
    it('a walk in the NES view: the ROM makes the steps, and the maze charges for none', async () => {
        await begin('M');
        const ticked = vi.spyOn(p._visualizer._romWalk, 'tick').mockImplementation(() => {});
        p._nesView = { stub: true };
        for (let i = 0; i < 3; i++) p._visualizer._tick();
        p._nesView = null;
        expect([ticked.mock.calls.length, pays]).toEqual([3, []]);
    });
});

/** The Seedling playthrough maze (⚖ the maintainer 2026-12-23, bf71e608-f61e-48cc-999f-2f3be28f16e5): mana in Loop mode only. */
describe('a world whose steps cost mana in Loop mode only', () => {
    const change = (all) => { for (const w of Object.values(all)) { delete w.manaEnabled; w.loopModeMana = true; } };
    const setLoopMode = (on) => { gs.isLoopModeActive = on; p._isLoopModeActive = on; };
    /** The NES view with its ROM (`session`) or without one. */
    const nes = (session) => { p._nesView = { session, destroy() {} }; };
    afterEach(() => { if (p) p._nesView = null; });

    for (const [r, want] of Object.entries(WALKS)) {
        it.each(['keys', '▶ of the panel', 'the Playback Bot, at once'])(`Loop mode on, ${r}, in a block the player plays: %s`, async (who) => {
            await begin(r, { change });
            await BY[who](r);
            expect([steps(), p.currentRegionId]).toEqual([want, 'B']);
        });
        it(`Loop mode on, ${r}, in a Bot block`, async () => {
            await begin(r, { change, mode: 'bot' });
            await go(9000);
            expect([steps(), p.currentRegionId]).toEqual([want, 'B']);
        });
    }
    it('a recording played back costs what its visit cost', async () => {
        await begin('M', { change, mode: 'record' });
        press(WAY.M);
        await go(500);
        const visit = steps();
        ls.stopProcessing();
        gs.regionXP.clear();
        checked.clear();
        p.externalCheckedLocations = new Set();
        pays.length = 0;
        ls.restartFromStart({ autoStart: true });
        await go(8000);
        expect([visit, steps(), p.currentRegionId]).toEqual([WALKS.M, WALKS.M, 'B']);
    });
    it.each(Object.keys(BY))('Loop mode off: free by %s', async (who) => {
        await begin('M', { change, loop: false });
        await BY[who]('M');
        expect([p.currentRegionId, pays]).toEqual(['B', []]);
    });
    it('Loop mode switched off, on and off again: only the steps made while it is on are paid', async () => {
        await begin('M', { change });
        press('E');
        setLoopMode(false);
        press('E');
        setLoopMode(true);
        press('W');
        // the game state is off, and the panel has not heard of it yet
        gs.isLoopModeActive = false;
        press('W E');
        expect(steps()).toEqual(['7 M', '7 M']);
    });
    it('a panel opened while Loop mode is on, which has not heard of it: paid in the block the player plays, free elsewhere', async () => {
        await begin('M', { change });
        p._isLoopModeActive = false;
        press('E');
        expect(steps()).toEqual(['7 M']);
        ls.stopProcessing();
        ls._manualActionEntered = false;
        press('E');
        expect(steps()).toEqual(['7 M']);
    });
    it('the NES view plays the room: no step is paid, and Loops gives no block to the walker', async () => {
        await begin('M', { change });
        expect([p._shouldDeductMazeMana(), ls.regionSolver('M')]).toEqual([true, 'delegation']);
        nes({});
        expect([p._shouldDeductMazeMana(), ls.regionSolver('M')]).toEqual([false, null]);
        nes(null); // Build ROM is at work, or the build failed
        expect([p._shouldDeductMazeMana(), ls.regionSolver('M')]).toEqual([false, null]);
        p._viewSync = Promise.resolve(); // the view is being switched, and has no ROM yet: it can still fall back to JS
        expect([p._shouldDeductMazeMana(), ls.regionSolver('M')]).toEqual([true, 'delegation']);
        nes({}); // it has its ROM
        expect([p._shouldDeductMazeMana(), ls.regionSolver('M')]).toEqual([false, null]);
        p._viewSync = null;
    });
    it('without a maze panel Loops gives no block to the walker', async () => {
        await begin('M', { change });
        substrateRegistry.clear();
        substrateRegistry.register({ ...mazeProcgenEntry, getPlaybackController: () => null });
        expect(ls.regionSolver('M')).toBe(null);
    });

    /** A Bot block's walk, three steps in, when the NES view stands. */
    async function romTakesTheRoom(session, more = {}) {
        await begin('M', { mode: 'bot', change, ...more });
        for (let i = 0; i < 400 && pays.length < 2; i++) await go(10);
        const entered = vi.fn();
        bus.subscribe('loopState:manualEntered', entered);
        nes(session);
        p._nesViewStands();
        return entered;
    }
    it.each([['the ROM takes the room', {}], ['the build failed']])('%s under a Bot block (`_handQueueWalkToPlayer`): the walk ends, and the block is the player\'s', async (_how, session = null) => {
        const entered = await romTakesTheRoom(session);
        const paid = steps();
        await go(5000);
        expect([p._loopsDrivenAction, p._visualizer.isRunning(), steps(), p.currentRegionId]).toEqual([null, false, paid, 'M']);
        expect(entered.mock.calls.map(([d]) => d)).toEqual([{ regionName: 'M', expectedNextRegion: 'B', manualRegion: true }]);
        expect(ls.livePlayRegion()).toBe('M');
        // the player leaves by the exit the queue wants: it goes on with the next block
        move({ sourceRegion: 'M', targetRegion: 'B', exitName: 'to B' });
        await go(100);
        expect(ls._queuePausedUntilReset).toBeFalsy();
        expect(ls.currentAction?.sourceRegion ?? 'done').not.toBe('M');
    });
    it('in a world with `manaEnabled` the walk is not ended there', async () => {
        await romTakesTheRoom({}, { change: null });
        expect(!!p._loopsDrivenAction).toBe(true);
    });
});

describe('a recording of a visit walked by Explore', () => {
    it('says what the visit cost', async () => {
        await begin('M', { mode: 'record' });
        fog();
        p._onExploreButtonClick();
        await go(15000);
        await BY['the Playback Bot, playing']();
        await go(500);
        const recording = ls._lookupBoundRecording('M', 1);
        expect(total()).toBeGreaterThan(53);
        expect([recording.manaAtEntry, +(RICH - recording.manaAtExit).toFixed(2)]).toEqual([RICH, total()]);
    });
});

/** ⚖ the maintainer 2026-12-23, e4774c5f-dcdb-4c6c-a5d6-64a007179d10: "playback pays too: each step costs the same as when it was made." */
describe.each([['at normal speed', false], ['Instant', true]])('Playback of a recording, %s', (_how, instant) => {
    /** The visit is recorded, then a new loop plays it back with `mana` in the pool. No XP and no checks from the visit. */
    async function record(r, make = async () => press(WAY[r])) {
        await begin(r, { mode: 'record' });
        await make();
        await go(500);
        const visit = steps();
        ls.stopProcessing();
        expect(ls.getBlockMode(ls.blockNameOf(r), 1)).toBe('playback');
        gs.regionXP.clear();
        checked.clear();
        p.externalCheckedLocations = new Set();
        if (instant) vi.spyOn(ls, '_currentBlockIsInstant').mockImplementation(() => p.currentRegionId !== 'B');
        return visit;
    }
    async function playBack(mana, autoRestart) {
        gs.defaultMaxMana = gs.maxMana = gs.currentMana = mana;
        ls.setAutoRestartQueue(autoRestart);
        pays.length = log.length = 0;
        ls.restartFromStart({ autoStart: true });
        await go(10);
        return loops();
    }
    const exploreThenOut = async () => { fog(); p._onExploreButtonClick(); await go(15000); await BY['the Playback Bot, playing'](); };

    it.each(Object.keys(WAY))('%s: it costs what its visit cost, in the same rooms', async (r) => {
        const visit = await record(r);
        const before = await playBack(RICH, false);
        await go(8000);
        expect([steps(), p.currentRegionId, loops() - before]).toEqual([visit, 'B', 0]);
    });
    // the queue ends with the step over the line inside the level: the visit is saved up to there
    describe.each([['', false], [', where that step also leads onto an exit', true]])('a visit up to a line%s', (_what, ontoExit) => {
        it.each(['keys', 'Step of the panel'])('by %s: it costs what its visit cost', async (who) => {
            await begin('A', { mode: 'record', exit: false, change: ontoExit ? ({ A }) => {
                A.exits.set('X', { exit_id: 'X', x: 5, y: 1, side: 'E', exitName: 'to B', targetRegion: 'B' });
                setTile(A, 5, 1, A.tiles[2 * A.width + 8]);
            } : null });
            gs.updatePath('A2', 'to A2', 'A');
            ls.startProcessing();
            await go(100);
            press('N E E E');
            if (who === 'keys') press('E');
            else { p._visualizer.walkToTile({ x: 5, y: 1 }); p._playByHand('step'); }
            await go(500);
            const visit = steps();
            const end = ontoExit ? 'A2 4,1' : 'A2 5,1';
            // the step onto the exit is refused, so it is not paid, then or now
            expect(visit).toHaveLength(ontoExit ? 4 : 5);
            ls.stopProcessing();
            expect(ls.getBlockMode('L', 1)).toBe('playback');
            gs.regionXP.clear();
            if (instant) vi.spyOn(ls, '_currentBlockIsInstant').mockReturnValue(true);
            const before = await playBack(RICH, false);
            await go(8000);
            expect([steps(), at(), loops() - before]).toEqual([visit, end, 0]);
        });
    });
    it('a visit walked by Explore too', async () => {
        const visit = await record('M', exploreThenOut);
        expect(visit.length).toBeGreaterThan(20);
        await playBack(RICH, false);
        await go(12000);
        expect([steps(), p.currentRegionId]).toEqual([visit, 'B']);
    });
    it('a check that is taken by then costs a tile, as for a key press', async () => {
        await record('M');
        checked.add('Spot');
        p.externalCheckedLocations = new Set(checked);
        await playBack(RICH, false);
        await go(8000);
        expect([steps(), p.currentRegionId]).toEqual([Array(7).fill('7 M'), 'B']);
    });
    it('dearer than the mana, auto-restart off: a new loop, and the queue stops at the start', async () => {
        await record('M');
        await playBack(40, false);
        await go(9000);
        // six steps of the seven; the check on the way counts
        expect([total(), at(), ls.isProcessing, gs.getCurrentMana(), [...checked]]).toEqual([46, 'M 1,2', false, 40, ['Spot']]);
        expect(log.filter((l) => l.startsWith('new loop') || l === 'M>B')).toEqual(['new loop at M', 'new loop at M']);
    });
    it('dearer than the mana, auto-restart on: it goes on until the XP makes it cheap enough', async () => {
        await record('M');
        const before = await playBack(40, true);
        await go(120000);
        expect([p.currentRegionId, log.at(-1)]).toEqual(['B', 'M>B']);
        expect(loops() - before).toBeGreaterThan(3);
        expect(total() / (loops() - before + 1)).toBeLessThanOrEqual(47);
    });
    it('dearer than the mana, auto-restart on: Pause ends it', async () => {
        await record('M', exploreThenOut);
        await playBack(40, true);
        await go(4000);
        ls.setPaused(true);
        await go(3000); // the playback under way walks to the end of its mana
        const then = [loops(), pays.length];
        expect(then[0]).toBeGreaterThan(2);
        await go(20000);
        expect([loops(), pays.length, at(), ls.getProcessingState()]).toEqual([...then, 'M 1,2', 'paused']);
    });
    it('one that stops before the exit is paid up to there', async () => {
        await record('M');
        setTile(worlds.M, 6, 2, TILE_WALL);
        vi.spyOn(p, '_refuseReplayPreconditions').mockReturnValue(null); // the changed room is let through
        await playBack(RICH, false);
        await go(8000);
        expect([steps(), at(), log.filter((l) => l === 'M>B')]).toEqual([['7 M', '7 M', '11 M', '7 M'], 'M 5,2', []]);
    });
});
