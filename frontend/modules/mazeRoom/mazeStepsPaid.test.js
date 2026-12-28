/**
 * Who pays for a maze step in Loop mode (⚖ the maintainer 2026-12-23, 105c8f91-6c5a-499e-9758-f5bd3821dc75: "Every step costs the
 * same, whoever makes it, and is paid in the room where it was made. If mana runs out during an Explore, a new loop begins, as
 * with keys. This covers Loop mode only."). Real LoopState, gate, gameState module, cost data, maze panel, walker and recorder
 * on one bus; procgenPlayer is played by `move`. The price itself: `mazeStepCharge.test.js`.
 *
 * And the hazards of a room move once with every step, whoever makes it (⚖ the maintainer 2026-12-24, bf1b5245).
 *
 * A tile costs 7 in M, H, I and P, 10 in the level A|A2, 20 in B behind every exit; a check costs 11.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import discoveryStateSingleton from '../discovery/singleton.js';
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
/** `answers`: the check's name to the ms after which Archipelago answers it (`{ refused }`: with a refusal). Null: at once. */
let answers = null;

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
    if (!answers) checked.add(locationName);
    else {
        const { ms = answers[locationName], refused = false } = answers[locationName] ?? {};
        if (ms !== undefined) {
            setTimeout(() => {
                if (refused) bus.publish('stateManager:locationCheckRejected', { locationName, reason: 'not_accessible' });
                else checked.add(locationName);
                bus.publish('stateManager:snapshotUpdated', { snapshot: { inventory: HAVE, checkedLocations: [...checked] } });
            }, ms);
        }
    }
    ls.noteLocationChecked(locationName);
    ls._handleBotWake_locationCheck(locationName);
}
const go = (ms) => vi.advanceTimersByTimeAsync(ms);

/**
 * The player in `room`, its block on `mode`, the queue running (`loop: false`: Loop mode off). `queued`: 'explore' or 'check'
 * in front of the exit; `change(worlds)`: before anything is loaded; `exit: false`: no exit after it; `home`: where a new loop starts (default: this room).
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
    answers = null;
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
    it('a step by hand outside the block the player plays is free, also in a panel opened with Loop mode on already', async () => {
        await begin('M');
        ls.setPaused(true);
        press('E');
        expect([at(), steps()]).toEqual(['M 2,2', []]);
    });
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

/** ⚖ the maintainer 2026-12-25, c5da3003: "Every step counts, in both views, and only in the room where you made it." */
describe('what a step uncovers, in the JS view', () => {
    const cells = (...list) => list.sort(), around = (x, y) => [[x, y], [x, y - 1], [x, y + 1], [x - 1, y], [x + 1, y]]
        .filter(([a, b]) => a >= 0 && a < 9 && b >= 0 && b < 5).map((c) => c.join());
    const seen = (region) => [...(p.seenTilesByRegion.get(region) ?? [])].sort();
    const row = (from, to) => cells(...new Set(Array.from({ length: to - from + 1 }, (_, i) => around(from + i, 2)).flat()));
    // B's own exit lies where M's does, and a check beside it
    const change = (all) => { withCheck(all.B, '7,2', 'far'); for (const w of Object.values(all)) w.fogEnabled = true; };
    let exits, places;
    /** `begin` with the fog on from the first room; what is discovered goes to `exits` and `places`. */
    async function foggy(region, opts = {}) {
        await begin(region, { change, ...opts });
        [exits, places] = [[], []];
        vi.spyOn(discoveryStateSingleton, 'discoverExit').mockImplementation((r, name) => { exits.push(`${r} ${name}`); return true; });
        vi.spyOn(discoveryStateSingleton, 'discoverLocation').mockImplementation((name) => { places.push(name); return true; });
        if (opts.mode !== 'bot') fog(); // a Bot block is under way by now
    }
    const outOfM = () => {
        expect([p.currentRegionId, seen('M'), seen('B')]).toEqual(['B', row(1, 8), cells(...around(1, 2))]);
        expect([[...new Set(exits)], [...new Set(places)]]).toEqual([['M to B'], ['Spot']]);
    };
    it.each(Object.keys(BY))('out of the room by %s: nothing of the next one, and the exit\'s cells in the one left', async (who) => {
        await foggy('M');
        if (/^(▶|Instant)/.test(who)) { // they walk on in the next room: only the way out
            const load = p.applyLoadedRegion.bind(p);
            p.applyLoadedRegion = (...a) => { load(...a); p._visualizer.stop(); outOfM(); };
        }
        await BY[who]('M');
        if (!Object.hasOwn(p, 'applyLoadedRegion')) outOfM(); else expect(seen('B').length).toBeGreaterThan(0);
    });
    it('out of the room in a Bot block', async () => {
        await foggy('M', { mode: 'bot' });
        await go(9000);
        outOfM();
    });
    it.each([['at normal speed', false], ['Instant', true]])('out of the room by a recording, %s', async (_how, instant) => {
        await foggy('M', { mode: 'record' });
        press(WAY.M);
        await go(500);
        ls.stopProcessing();
        checked.clear();
        p.externalCheckedLocations = new Set();
        if (instant) vi.spyOn(ls, '_currentBlockIsInstant').mockImplementation(() => p.currentRegionId !== 'B');
        exits.length = places.length = 0;
        p.seenTilesByRegion.clear();
        ls.restartFromStart({ autoStart: true });
        await go(8000);
        outOfM();
    });
    it.each([...Object.keys(BY), 'a Bot block'].flatMap((who) => [[who, true], [who, false]]).filter(([who, loop]) => loop || who !== 'a Bot block'))('a check right beside the exit is discovered once on the way out by %s, Loop mode %s', async (who, loop) => {
        await foggy('M', { loop, mode: who === 'a Bot block' ? 'bot' : 'manual', change: (all) => {
            change(all);
            all.M.items.set('8,1', 'gem');
            all.M.itemLocationNames.set('8,1', 'beside');
        } });
        if (who === 'a Bot block') await go(9000); else await BY[who]('M');
        expect([p.currentRegionId, places.filter((n) => n === 'beside')]).toEqual(['B', ['beside']]);
        // the panel's own walks fetch it on the way; the others only see it from the exit
        expect(checked.has('beside')).toBe(who.endsWith('of the panel'));
    });
    it('over a line inside a level: in the part it arrives in', async () => {
        await foggy('A');
        press('E E E');
        const before = seen('A');
        press('E');
        expect([p.currentRegionId, seen('A'), seen('A2')]).toEqual(['A2', before, cells(...around(5, 2))]);
    });
    it('the step that ends the loop counts, in the room it was made in', async () => {
        await foggy('M', { mana: 10 });
        press('E E');
        expect([loops(), at(), seen('M')]).toEqual([1, 'M 1,2', row(1, 3)]);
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
    it('a walk in the NES view: the walker\'s tick pays nothing, because `_payRomStep` pays each step the ROM makes', async () => {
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
    it.each([['with its ROM', {}], ['without one: Build ROM is at work, or the build failed', null]])('the NES view plays the room, %s: steps cost there too, and Loops gives its blocks to the walker', async (_how, session) => {
        await begin('M', { change });
        expect([p._shouldDeductMazeMana(), ls.regionSolver('M')]).toEqual([true, 'delegation']);
        nes(session);
        expect([p._shouldDeductMazeMana(), ls.regionSolver('M')]).toEqual([true, 'delegation']);
        setLoopMode(false);
        expect(p._shouldDeductMazeMana()).toBe(false);
    });
    it('without a maze panel Loops gives no block to the walker', async () => {
        await begin('M', { change });
        substrateRegistry.clear();
        substrateRegistry.register({ ...mazeProcgenEntry, getPlaybackController: () => null });
        expect(ls.regionSolver('M')).toBe(null);
    });

    it.each([['mana in Loop mode only', change], ['`manaEnabled`', null]])('the NES view comes up under a Bot block, in a world with %s: the walk goes on, and the block stays the walker\'s', async (_what, how) => {
        await begin('M', { mode: 'bot', change: how });
        for (let i = 0; i < 400 && pays.length < 2; i++) await go(10);
        const entered = vi.fn();
        bus.subscribe('loopState:manualEntered', entered);
        nes({});
        p._nesViewStands();
        expect([!!p._loopsDrivenAction, p._visualizer.isRunning(), entered.mock.calls]).toEqual([true, true, []]);
    });
});

/** ⚖ the maintainer 2026-12-25, 4cbeface: "The maze remembers that you have paid for a check as soon as you step on it." */
describe('a check stepped on again before it is answered', () => {
    const ON = ['7 M', '7 M', '11 M'], told = () => log.filter((l) => l === 'check Spot in M').length;
    const setLoopMode = (on) => { gs.isLoopModeActive = on; p._isLoopModeActive = on; };
    const again = () => { pays.length = 0; press('W E'); return steps(); };
    /** The player steps onto the check, by keys unless `opts` says otherwise; `answer`: Archipelago's (null: never). */
    async function onto({ answer = null, keys = 'E E E', ...opts } = {}) {
        await begin('M', opts);
        answers = answer ? { Spot: answer } : {};
        press(keys);
    }

    it('costs an ordinary step, however often, and tells the check each time', async () => {
        await onto();
        expect(steps()).toEqual(ON);
        expect([again(), again(), told()]).toEqual([['7 M', '7 M'], ['7 M', '7 M'], 3]);
    });
    it.each(['Step of the panel', 'the Playback Bot, by steps'])('paid by %s, then by keys: an ordinary step', async (who) => {
        await onto({ keys: '_' });
        pays.length = 0;
        const c = who.startsWith('Step') ? { step: () => p._playByHand('step') } : toExit();
        for (let i = 0; i < 3; i++) c.step();
        expect([at(), steps()]).toEqual(['M 4,2', ON]);
        c.stop?.();
        expect(again()).toEqual(['7 M', '7 M']);
    });
    it('answered: an ordinary step, and nothing is kept', async () => {
        await onto({ answer: 50 });
        expect([...p._paidChecks]).toEqual(['Spot']);
        await go(60);
        expect([again(), told(), [...p._paidChecks]]).toEqual([['7 M', '7 M'], 1, []]);
    });
    const FULL = {
        'refused by Archipelago': [{ answer: { ms: 5, refused: true } }, () => go(10)],
        'other rules are loaded': [{}, () => {
            bus.publish('stateManager:rawJsonDataLoaded', { rawJsonData: { preset_sidecars: { 1: { M: { substrate: 'maze' } } } }, selectedPlayerInfo: { playerId: '1' } });
        }],
    };
    it.each(Object.entries(FULL))('%s: the full price again', async (_what, [opts, happens]) => {
        await onto(opts);
        await happens();
        if (at() !== 'M 4,2') { p.applyLoadedRegion({ region_id: 'M', world: worlds.M, arrivedFrom: null }); p.externalInventory = new Map(Object.entries(HAVE)); press('E E E'); }
        expect([at(), again()]).toEqual(['M 4,2', ['7 M', '11 M']]);
    });
    it.each([['a new loop', false], ['the connection closes: an ordinary step, and in the new loop', true]])('%s: the full price again', async (_what, closes) => {
        await onto();
        if (closes) {
            bus.publish('connection:close', {});
            expect([again(), again()]).toEqual([['7 M', '7 M'], ['7 M', '7 M']]);
        }
        ls.restartFromStart({ autoStart: true });
        await go(100);
        pays.length = 0;
        press('E E E');
        expect([steps(), told()]).toEqual([ON, closes ? 4 : 2]);
    });
    // 19 mana: 14 for two tiles, and less than its price for the check
    it('the mana ran out at that very step: a new loop, and the full price in it', async () => {
        await onto({ mana: 19, keys: '_' });
        gs.currentMana = 19;
        pays.length = 0;
        ls.setAutoRestartQueue(true); // the block is the player's in the new loop too
        press('E E E');
        expect([total(), loops(), at(), told(), [...p._paidChecks]]).toEqual([25, 1, 'M 1,2', 1, []]);
        gs.maxMana = gs.currentMana = RICH;
        await go(100);
        pays.length = 0;
        press('E E E');
        expect(steps().at(-1)).toMatch(/^1[01](\.\d+)? M$/); // 11, less what the XP saves
    });
    it('with "no reset at zero mana" there is no new loop: it is paid, and the next step an ordinary one', async () => {
        await onto({ mana: 19, flag: true });
        expect([steps(), gs.getCurrentMana(), loops()]).toEqual([ON, -6, 0]);
        expect(again()).toEqual(['7 M', '7 M']);
    });
    it('Loop mode off: each step onto it costs the full price, as ever', async () => {
        await onto({ loop: false });
        expect([steps(), again(), [...p._paidChecks]]).toEqual([ON, ['7 M', '11 M'], []]);
    });
    it('Loop mode switched off and on again in between: it is still paid; what was paid while it was off is not', async () => {
        await onto();
        setLoopMode(false);
        expect(again()).toEqual(['7 M', '11 M']);
        setLoopMode(true);
        expect(again()).toEqual(['7 M', '7 M']);
        await onto({ loop: false });
        setLoopMode(true);
        vi.spyOn(p, '_shouldDeductMazeMana').mockReturnValue(true); // no queue runs here
        expect(again()).toEqual(['7 M', '11 M']);
    });
    it('told by a step that was free: nobody has paid for it', async () => {
        await begin('M', { exit: false });
        ls.stopProcessing();
        answers = {};
        press('E E E');
        expect([steps(), told()]).toEqual([[], 1]);
        vi.spyOn(p, '_shouldDeductMazeMana').mockReturnValue(true);
        expect(again()).toEqual(['7 M', '11 M']);
    });
});

/** `_payRomStep`: a step the ROM made in M, on 2,2 (a tile), then onto 4,2 (the check). */
describe('a step of the ROM', () => {
    const WORLD = {
        'mana in both modes': null,
        'mana in Loop mode only': (all) => { for (const w of Object.values(all)) { delete w.manaEnabled; w.loopModeMana = true; } },
        'no mana': (all) => { for (const w of Object.values(all)) delete w.manaEnabled; },
    };
    const PAID = ['7 M', '11 M'];
    const rom = (pressing) => { p._nesView = { session: { drive: { pressing } }, destroy() {}, endWalk() {} }; };
    const make = () => [{ x: 2, y: 2 }, { x: 4, y: 2 }].map((c) => p._payRomStep({ kind: 'step', region: 'M', ...c, moved: true }));
    afterEach(() => { if (p) p._nesView = null; });

    it.each([
        // Loop mode on: by hand and by the Playback Bot in the block the player plays, a Bot block; off: by hand, by the bot
        ['mana in both modes', PAID, PAID, PAID, PAID, []],
        ['mana in Loop mode only', PAID, PAID, PAID, [], []],
        ['no mana', [], [], [], [], []],
    ])('in a world with %s', async (world, hand, walker, block, handOff, walkerOff) => {
        const got = [];
        for (const [mode, pressing, loop] of [['manual', false, true], ['manual', true, true], ['bot', true, true], ['manual', false, false], ['manual', true, false]]) {
            await begin('M', { change: WORLD[world], mode, loop });
            pays.length = 0;
            const driven = p._loopsDrivenAction != null;
            rom(pressing);
            expect(make()).toEqual(Array(2).fill({ newLoop: false, fromLoop: driven, lost: false }));
            got.push(steps());
            p._nesView = null;
        }
        expect(got).toEqual([hand, walker, block, handOff, walkerOff]);
    });
    it('a wait or a turn on the check\'s cell, and a step onto a check that is given, cost a tile', async () => {
        await begin('M');
        rom(false);
        p._payRomStep({ kind: 'step', region: 'M', x: 4, y: 2, moved: false });
        checked.add('Spot');
        p.externalCheckedLocations = new Set(checked);
        p._payRomStep({ kind: 'step', region: 'M', x: 4, y: 2, moved: true });
        expect(steps()).toEqual(['7 M', '7 M']);
    });
    it.each([['by hand', false], ['by a walk', true]])('the last mana onto a check, %s: a new loop, the ROM tells the check, and only the walker takes it for done', async (_who, pressing) => {
        await begin('M', { mana: 5 });
        rom(pressing);
        expect(p._payRomStep({ kind: 'step', region: 'M', x: 4, y: 2, moved: true })).toEqual({ newLoop: true, fromLoop: false, lost: false });
        expect([steps(), loops(), [...checked], p._visualizer._checkedLocations.has('Spot')]).toEqual([['11 M'], 1, [], pressing]);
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
            // a queue that goes on out of the level: the same, and the rest is paid as it is made
            gs.updatePath('B', 'to B', 'A2');
            await playBack(RICH, false);
            await go(8000);
            expect([steps(), at()]).toEqual([visit, end]);
            press(ontoExit ? 'E' : 'S E E E');
            await go(500);
            expect([steps().slice(0, visit.length), p.currentRegionId]).toEqual([visit, 'B']);
            expect(steps()).toHaveLength(visit.length + (ontoExit ? 1 : 4));
        });
    });
    // a hazard in the way to that line: the visit has waits in it, and the step over the line is in it once, as its last
    it.each([['', false], [', where that step also leads onto an exit', true]])('a visit up to a line past a moving hazard%s: it replays to the same place', async (_what, ontoExit) => {
        await begin('A', { mode: 'record', exit: false, change: ({ A }) => {
            for (const y of [0, 1, 3, 4]) setTile(A, 3, y, TILE_WALL);
            A.hazards = [{ id: 'h', shape: 'linear', tiles: [1, 2, 3].map((y) => ({ x: 4, y })), cycleLength: 4, phase: 0 }];
            if (!ontoExit) return;
            A.exits.set('X', { exit_id: 'X', x: 5, y: 2, side: 'E', exitName: 'to B', targetRegion: 'B' });
            setTile(A, 5, 2, A.tiles[2 * A.width + 8]);
        } });
        gs.updatePath('A2', 'to A2', 'A');
        const hits = vi.spyOn(p, '_fireHazardTeleport');
        ls.startProcessing();
        await go(100);
        p._visualizer.walkToTile({ x: 5, y: 2 });
        for (let i = 0; i < 20 && p.currentRegionId === 'A'; i++) { p._playByHand('step'); await go(50); }
        await go(500);
        const [visit, end, phase] = [steps(), at(), worlds.A.hazards[0].phase];
        expect([p.currentRegionId, hits.mock.calls.length]).toEqual(['A2', 0]);
        ls.stopProcessing();
        const kinds = ls._lookupBoundRecording('L', 1).actions.flatMap((e) => Array(e.loops ?? 1).fill(e.actionType));
        expect([kinds.includes('wait'), kinds.filter((k) => k === 'cross').length, kinds.at(-1)]).toEqual([true, 1, 'cross']);
        expect(kinds).toHaveLength(visit.length + (ontoExit ? 1 : 0)); // the step onto the exit is not made, so not paid
        gs.regionXP.clear();
        if (instant) vi.spyOn(ls, '_currentBlockIsInstant').mockReturnValue(true);
        const before = await playBack(RICH, false);
        await go(8000);
        expect([steps(), at(), worlds.A.hazards[0].phase, hits.mock.calls.length, loops() - before]).toEqual([visit, end, phase, 0, 0]);
    });
    // ⚖ the maintainer 2026-12-25, 589ab95d: "draw once, at the end"
    describe.runIf(instant)('is drawn once', () => {
        /** The panel draws for real from now on; `drawn`: what it says at each drawing. */
        const watched = () => {
            const drawn = [];
            p.render = MazeRoomUI.prototype.render;
            p._renderNow = () => drawn.push([at(), p.message]);
            return drawn;
        };
        /** How often one call of `_replaySavedActions` draws, the rooms it goes on to included. */
        const during = async (region, path) => {
            const visit = await record(region, async () => { press(path); });
            const drawn = watched(), replay = p._replaySavedActions;
            let n = null;
            p._replaySavedActions = function (...a) {
                const first = n === null, from = drawn.length;
                n ??= 0;
                try { return replay.apply(this, a); } finally { if (first) n = drawn.length - from; }
            };
            await playBack(RICH, false);
            await go(8000);
            expect([steps(), p.currentRegionId]).toEqual([visit, 'B']);
            return n;
        };
        it('however many steps are paid', async () => {
            expect([await during('M', WAY.M), await during('M', `${'E W '.repeat(30)}${WAY.M}`)]).toEqual([1, 1]);
        });
        it('over a line inside a level', async () => { expect(await during('A', WAY.A)).toBe(1); });
        it('also when the step out of the room starts the next recording at once', async () => {
            await record('M');
            const drawn = watched(), load = p.applyLoadedRegion, replay = p._replaySavedActions;
            let n = null, from = null, nested = false;
            p._replaySavedActions = function (...a) { from ??= drawn.length; return replay.apply(this, a); };
            p.applyLoadedRegion = function (...a) {
                load.apply(this, a);
                if (p.currentRegionId !== 'B' || nested) return;
                nested = true;
                expect(p._inInstant).toBe(true);
                p._replaySavedActions([{ actionType: 'move', actionId: 'E' }], { instant: true });
                n = drawn.length - from;
            };
            await playBack(RICH, false);
            await go(1000);
            expect([nested, n, at()]).toEqual([true, 0, 'B 2,2']);
            expect(drawn[from]).toEqual(['B 2,2', p.message]);
        });
        it('a refused step: with the message', async () => {
            await record('M');
            setTile(worlds.M, 6, 2, TILE_WALL);
            p.applyLoadedRegion({ region_id: 'M', world: worlds.M, arrivedFrom: null });
            const drawn = watched();
            p._replaySavedActions(Array(7).fill({ actionType: 'move', actionId: 'E' }), { instant: true });
            expect(drawn).toEqual([[expect.stringMatching(/ 5,2$/), expect.stringMatching(/^Replay stopped at action \d+ \(move E\): /)]]);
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
    describe('that steps onto the check, off it and on again', () => {
        const TWICE = 'E E E W E E E E E';
        const PAID = ['7 M', '7 M', '11 M', '7 M', '7 M', '7 M', '7 M', '7 M', '7 M'];
        const told = (name = 'Spot') => log.filter((l) => l === `check ${name} in M`).length;
        /** M, B and M again, each recorded; `keys` for each visit of M. */
        async function threeVisits(keys, change = null) {
            await begin('M', { mode: 'record', exit: false, change: (all) => {
                Object.assign(all.B.exits.get('E'), { targetRegion: 'M', exitName: 'to M' });
                change?.(all);
            } });
            for (const [to, from] of [['B', 'M'], ['M', 'B'], ['B', 'M']]) gs.updatePath(to, `to ${to}`, from);
            for (const [r, n] of [['B', 1], ['M', 2]]) ls.setBlockMode(r, n, 'record');
            ls.startProcessing();
            await go(100);
            for (const way of [keys[0], WAY.M, keys[1]]) { press(way); await go(500); }
            expect(log.filter((l) => l.includes('>'))).toEqual(['M>B', 'B>M', 'M>B']);
            ls.stopProcessing();
            gs.regionXP.clear();
            checked.clear();
            p.externalCheckedLocations = new Set();
            if (instant) vi.spyOn(ls, '_currentBlockIsInstant').mockReturnValue(true);
        }
        const inM = () => steps().filter((x) => x.endsWith(' M'));

        it.each([0, 50])('the check\'s price once, told once (answered after %i ms)', async (ms) => {
            await record('M', async () => { press(TWICE); });
            answers = { Spot: ms };
            await playBack(RICH, false);
            await go(9000);
            expect([steps(), told(), p.currentRegionId]).toEqual([PAID, 1, 'B']);
        });
        it('the room again before the answer is there: a tile, and not told again', async () => {
            await threeVisits([TWICE, TWICE]);
            answers = { Spot: instant ? 100 : 50 };
            await playBack(RICH, false);
            await go(15000);
            expect([inM(), told(), p.currentRegionId]).toEqual([[...PAID, ...Array(9).fill('7 M')], 1, 'B']);
        });
        it('two checks, and only the first is answered before the room comes again: neither is told twice', async () => {
            await threeVisits(['E E E E E E E', TWICE], ({ M }) => {
                M.items.set('6,2', 'gem');
                M.itemLocationNames.set('6,2', 'chest');
            });
            answers = { Spot: 1, chest: instant ? 5000 : 50 };
            await playBack(RICH, false);
            await go(15000);
            expect([told(), told('chest'), inM().filter((x) => x === '11 M').length]).toEqual([1, 1, 2]);
        });
        it('refused by Archipelago: told again when the room comes again', async () => {
            await threeVisits([WAY.M, WAY.M]);
            answers = { Spot: { ms: 1, refused: true } };
            await playBack(RICH, false);
            await go(15000);
            expect([told(), inM().filter((x) => x === '11 M').length]).toEqual([2, 2]);
        });
        it('never answered: open for a key, and again in the next loop', async () => {
            await record('M', async () => { press(TWICE); });
            answers = {};
            await playBack(RICH, false);
            await go(9000);
            const first = told(), paid = steps();
            await playBack(RICH, false);
            await go(9000);
            // the check's price once in each loop
            expect([paid, steps().map((x) => parseFloat(x) > 10)]).toEqual([PAID, PAID.map((x) => x === '11 M')]);
            expect([first, told()]).toEqual(instant ? [1, 1] : [2, 2]); // `playBack` empties the log
            expect(p._openCheckAt({ x: 4, y: 2 })).toBeNull(); // B has none
            p.applyLoadedRegion({ region_id: 'M', world: worlds.M, arrivedFrom: null });
            expect(p._openCheckAt({ x: 4, y: 2 })).toBe('Spot');
        });
        it('other rules are loaded: nothing of the old world is kept', async () => {
            await record('M', async () => { press(TWICE); });
            answers = {};
            await playBack(RICH, false);
            await go(9000);
            expect([...p._instantTold]).toEqual(instant ? ['Spot'] : []);
            bus.publish('stateManager:rawJsonDataLoaded', { rawJsonData: { preset_sidecars: { 1: {} } }, selectedPlayerInfo: { playerId: '1' } });
            expect([...p._instantTold]).toEqual([]);
        });
        it('a Bot block, the room again before the answer is there: a tile, and not told again', async () => {
            await begin('M', { mode: 'bot', exit: false, change: ({ B }) => { Object.assign(B.exits.get('E'), { targetRegion: 'M', exitName: 'to M' }); } });
            if (instant) vi.spyOn(ls, '_currentBlockIsInstant').mockReturnValue(true);
            for (const [to, from] of [['B', 'M'], ['M', 'B'], ['B', 'M']]) gs.updatePath(to, `to ${to}`, from);
            for (const [r, n] of [['B', 1], ['M', 2]]) ls.setBlockMode(r, n, 'bot');
            answers = { Spot: 60000 };
            ls.startProcessing();
            await go(20000);
            expect(log.filter((l) => l.includes('>'))).toEqual(['M>B', 'B>M', 'M>B']);
            expect([told(), steps().filter((x) => x.startsWith('11 ')).length]).toEqual([1, 1]);
        });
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
    it('dearer than the mana, auto-restart on: Pause holds it at the next step, and nothing more is paid', async () => {
        await record('M', exploreThenOut);
        await playBack(40, true);
        await go(4000);
        ls.setPaused(true);
        const then = [loops(), pays.length, at(), 'paused'];
        expect(then[0]).toBeGreaterThan(2);
        await go(20000);
        expect([loops(), pays.length, at(), ls.getProcessingState()]).toEqual(then);
        ls.setPaused(false);
        await go(4000);
        expect(pays.length).toBeGreaterThan(then[1]);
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

describe('the hazards move once with every step, whoever makes it, and a walk is not hit', () => {
    const hazard = (id, tiles, cycleLength = 2 * tiles.length - 2) => ({ id, shape: 'linear', tiles, cycleLength, phase: 0 });
    /** Forty cells of one corner: in nobody's way, and its place in the round counts the turns. */
    const counted = (region) => (all) => { (all[region].hazards ??= []).push(hazard('count', Array(40).fill({ x: 0, y: 0 }))); };
    const turns = (region = 'H') => worlds[region].hazards.at(-1).phase;
    /** A room with one way out along the row 2, whose cells x 5 and 6 are a gap, and a hazard there. */
    const gap = (tiles) => (all) => {
        for (const x of [5, 6]) for (const y of [0, 1, 3, 4]) setTile(all.M, x, y, tiles.some((t) => t.x === x && t.y === y) ? 0 : TILE_WALL);
        all.M.hazards = [hazard('h', tiles)];
        counted('M')(all);
    };
    const BLOCKED = gap([{ x: 5, y: 2 }, { x: 6, y: 2 }]); // to and fro in the gap: nobody gets past
    let hits, failed;
    async function watch(region, opts = {}) {
        await begin(region, { change: counted(region), ...opts });
        [hits, failed] = [vi.spyOn(p, '_fireHazardTeleport'), []];
        eventBus.registerPublisher('playback:walkFailed', 'mazeRoom');
        bus.subscribe('playback:walkFailed', (d) => failed.push(d.reason));
    }

    // seven steps and a wait; the last one leaves the room, which is no turn of its hazards
    it.each(Object.keys(BY).flatMap((who) => [[who, true], [who, false]]))('%s, Loop mode %s', async (who, loop) => {
        await watch('H', { loop });
        await BY[who]('H');
        expect([p.currentRegionId, turns(), hits.mock.calls.length]).toEqual(['B', 7, 0]);
    });
    it('a Bot block', async () => {
        await watch('H', { mode: 'bot' });
        await go(9000);
        expect([p.currentRegionId, turns(), hits.mock.calls.length]).toEqual(['B', 7, 0]);
    });
    it('the last step onto the check the queue wants: one turn, paid', async () => {
        await watch('M', { mode: 'bot', queued: 'check', exit: false });
        await go(5000);
        expect([steps(), turns('M')]).toEqual([['7 M', '7 M', '11 M'], 3]);
    });
    it('whoever plans the next walk when a check is told sees where the hazards are after that step', async () => {
        await watch('H', { change: (all) => { withCheck(all.H, '4,2', 'Spot'); counted('H')(all); } });
        const c = p.getPlaybackController();
        const tell = MazeRoomUI.moduleApis.dispatcher.publish;
        MazeRoomUI.moduleApis.dispatcher.publish = (event, data, ...more) => { tell(event, data, ...more); if (/locationCheck$/.test(event)) c.walkTo({ kind: 'exit', name: 'to B' }); };
        c.walkTo({ kind: 'location', name: 'Spot' });
        for (let i = 0; i < 20 && p.currentRegionId === 'H'; i++) c.step();
        expect([p.currentRegionId, turns(), hits.mock.calls.length]).toEqual(['B', 7, 0]);
    });

    describe.each([['the button', {}], ['the queue', { mode: 'bot', queued: 'explore', exit: false }]])('Explore from %s', (_how, opts) => {
        const explore = async () => { if (!opts.queued) { fog(); p._onExploreButtonClick(); } await go(30000); };
        it('waits where only a wait leads on', async () => {
            // in and out of the row every other turn: whoever never waits always comes at the wrong one
            await watch('M', { change: gap([{ x: 5, y: 2 }, { x: 5, y: 1 }]), ...opts });
            await explore();
            expect([p._seenInLevel().has('7,0'), p._seenInLevel().has('7,4'), hits.mock.calls.length]).toEqual([true, true, 0]);
            expect(turns('M') % 78).toBe(steps().length % 78);
        });
        it('ends where no safe way leads on, and stays there', async () => {
            await watch('M', { change: BLOCKED, ...opts });
            await explore();
            expect([p._seenInLevel().has('7,2'), at().startsWith('M'), p._directExploreActive, p._visualizer.isWalking(), hits.mock.calls.length]).toEqual([false, true, false, false, 0]);
            expect(opts.queued ? log.at(-1) : p.message).toBe(opts.queued ? 'done' : 'Explore complete: no reachable un-seen tiles.');
        });
    });
    it('no safe way to the exit: the Bot and a Bot block stop where they are and say so', async () => {
        await watch('M', { change: BLOCKED });
        toExit().play(100);
        await go(3000);
        expect([at(), turns('M'), failed]).toEqual(['M 1,2', 0, [expect.stringContaining('no path from (1,2) to (8,2)')]]);
        await watch('M', { change: BLOCKED, mode: 'bot' });
        await go(3000);
        expect([at(), turns('M'), log.at(-1)]).toEqual(['M 1,2', 0, 'not done']);
    });

    it.each([['a wait', '_'], ['a wall', 'N'], ['three waits', '_ _ _'], ['a step there and back', 'W E']])('stopped, then %s by hand: the walk plans again', async (_what, keys) => {
        await watch('H');
        const c = toExit();
        for (let i = 0; i < 4; i++) c.step();
        c.stop();
        expect(at()).toBe('H 5,2'); // in the gap, and the hazard goes up and down behind it
        press(keys);
        for (let i = 0; i < 20 && p.currentRegionId === 'H'; i++) c.step();
        expect([p.currentRegionId, hits.mock.calls.length]).toEqual(['B', 0]);
    });
    it('a lock whose rule turns false under way: the refused step is no turn, and once it is true again the walk goes through', async () => {
        const lock = { id: 'lock', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'Dark Suit' } } };
        await watch('H', { change: (all) => { all.H.obstacleLib = { ...all.H.obstacleLib, lock }; all.H.obstacles.set('5,2', 'lock'); counted('H')(all); } });
        const c = toExit();
        c.step(); c.step();
        const suit = HAVE['Dark Suit'];
        delete HAVE['Dark Suit'];
        try {
            p.externalInventory = new Map(Object.entries(HAVE));
            p._visualizer.onApSnapshot();
            for (let i = 0; i < 5; i++) c.step();
            expect([at(), turns(), steps().length, failed.length]).toEqual(['H 4,2', 3, 3, 1]);
        } finally { HAVE['Dark Suit'] = suit; }
        toExit().play(100);
        await go(3000);
        expect([p.currentRegionId, turns(), hits.mock.calls.length]).toEqual(['B', 7, 0]);
    });
    it.each(['the Playback Bot, by steps', 'a Bot block'])('the last mana goes on the wait, by %s: a new loop, the hazards at their start; without a reset it is one turn', async (who) => {
        for (const flag of [false, true]) {
            const byQueue = who === 'a Bot block';
            await watch('H', { mana: 30, flag, mode: byQueue ? 'bot' : 'manual' });
            const c = byQueue ? null : toExit();
            for (let i = 0; i < 900 && pays.length < 5; i++) { if (c) c.step(); else await go(5); }
            expect([total(), loops(), at(), turns(), hits.mock.calls.length]).toEqual([35, ...(flag ? [0, 'H 5,2', 5] : [1, 'H 1,2', 0]), 0]);
        }
    });
    // Steps of 7 (56 / 8) from 25 mana: three paid in full, the fourth takes the last 4 and begins a new loop. That step is no turn.
    it.each(['keys', 'the Playback Bot, by steps', 'a Bot block'])('the last mana goes on a step, by %s, where steps cost mana in Loop mode only: a new loop, and that step is no turn of the hazards', async (who) => {
        const change = (all) => { for (const w of Object.values(all)) { delete w.manaEnabled; w.loopModeMana = true; } counted('H')(all); };
        const ticks = vi.spyOn(MazeRoomUI.prototype, '_tickHazards'); // before the block begins: its first step comes at once
        await watch('H', { mana: 25, change, mode: who === 'a Bot block' ? 'bot' : 'manual' });
        if (who === 'keys') press('E E E E');
        else if (who === 'a Bot block') { for (let i = 0; i < 900 && loops() === 0; i++) await go(5); } else {
            const c = toExit();
            for (let i = 0; i < 20 && loops() === 0; i++) c.step();
        }
        expect([steps(), loops(), at(), ticks.mock.calls.length, turns(), hits.mock.calls.length]).toEqual([Array(4).fill('7 H'), 1, 'H 1,2', 3, 0, 0]);
    });

    it.each([['the Playback Bot', 'manual', () => BY['the Playback Bot, playing']()], ['a Bot block', 'bot', () => go(9000)],
        ['Explore, then the Bot', 'manual', async () => { fog(); p._onExploreButtonClick(); await go(20000); await BY['the Playback Bot, playing'](); }]])('the recording of a visit walked by %s replays right', async (_who, mode, walk) => {
        await watch('H', { mode });
        await walk();
        expect(p.currentRegionId).toBe('B');
        const [was, visit] = [turns(), structuredClone(p._lastVisitRecording)];
        for (const instant of [false, true]) {
            await watch('H');
            p._replaySavedActions(visit.actions, { instant });
            await go(30000);
            expect([p.currentRegionId, turns(), hits.mock.calls.length]).toEqual(['B', was, 0]);
        }
    });

    // ⚖ the maintainer (f278af1c): "I want the hazards to start consistently no matter how the room was entered."
    it.each([['Reset Player puts the hazards at their start too', () => p._resetPlayer(), true], ['the bar\'s ↺ leaves the hazards and the player where they are', () => p._onPlaybackResetClick(), false]])('%s, and the next walk is planned with them there', async (_what, reset, fresh) => {
        for (const loop of [true, false]) {
            for (const n of [0, 3]) { // from the entrance itself, after a wait, or from further on
                await watch('H', { loop });
                const c = toExit();
                for (let i = 0; i < n; i++) c.step();
                c.stop();
                if (!n) press('_');
                const now = () => [at(), worlds.H.hazards.map((h) => h.phase)], was = now();
                expect(was).not.toEqual(['H 1,2', [0, 0]]);
                reset();
                expect(now()).toEqual(fresh ? ['H 1,2', [0, 0]] : was);
                await BY['the Playback Bot, by steps']();
                expect([p.currentRegionId, hits.mock.calls.length]).toEqual(['B', 0]);
                if (fresh) expect(turns()).toBe(7);
            }
        }
    });
    it.each([['off', false], ['on', true]])('Reset Player during a walk that has only waited so far, Loop mode %s: it waits anew', async (_what, loop) => {
        await watch('H', { loop, change: (all) => {
            for (const y of [0, 1, 3, 4]) setTile(all.H, 2, y, y === 1 ? 0 : TILE_WALL);
            all.H.hazards.unshift(hazard('door', [{ x: 2, y: 1 }, { x: 2, y: 2 }]));
            counted('H')(all);
        } });
        const c = toExit();
        c.step();
        c.stop();
        expect([at(), turns()]).toEqual(['H 1,2', 1]);
        p._resetPlayer();
        p._visualizer.step();
        expect([at(), turns()]).toEqual(['H 1,2', 1]);
        for (let i = 0; i < 20 && p.currentRegionId === 'H'; i++) p._visualizer.step();
        expect([p.currentRegionId, hits.mock.calls.length]).toEqual(['B', 0]);
    });

    // no plan leads there: a hazard that appears once the walk is planned
    describe('a walk that is caught all the same', () => {
        const ambush = () => { worlds.H.hazards.unshift(hazard('new', [{ x: 3, y: 2 }, { x: 3, y: 1 }], 2)); worlds.H.hazards[0].phase = 1; };
        const caught = ['H 1,2', 1, [0, 0, 0], false];
        const now = () => [at(), hits.mock.calls.length, worlds.H.hazards.map((h) => h.phase), p._visualizer.isRunning()];
        it('the Bot: back at the arrival, the hazards at their start, and the Bot is told; the visit knows the step', async () => {
            await watch('H');
            const c = toExit();
            c.step();
            ambush();
            c.step();
            expect([now(), failed, p._mazeQueue.getEntries().map((e) => e.params?.trapped)]).toEqual([caught, [p.message], [undefined, true]]);
            for (let i = 0; i < 40 && p.currentRegionId === 'H'; i++) c.step(); // it plans from there, with the hazard it knows by now
            expect([p.currentRegionId, hits.mock.calls.length]).toEqual(['B', 1]);
        });
        it('the Bot on the last cell of its way: it is told as well', async () => {
            await watch('H');
            const c = p.getPlaybackController();
            c.walkTo({ kind: 'tile', x: 3, y: 2 });
            c.step();
            ambush();
            c.step();
            expect([now(), failed]).toEqual([caught, [p.message]]);
        });
        it('the check the queue wants, told on that step: it is answered done, and the exit behind it is walked from the arrival', async () => {
            await watch('H', { mode: 'bot', queued: 'check', change: (all) => { withCheck(all.H, '3,2', 'Spot'); counted('H')(all); } });
            for (let i = 0; i < 900 && at() !== 'H 2,2'; i++) await go(5);
            ambush();
            for (let i = 0; i < 900 && !hits.mock.calls.length; i++) await go(5);
            expect([at(), p._mazeQueue.getEntries().map((e) => e.params?.trapped)]).toEqual(['H 1,2', [undefined, undefined, true]]);
            await go(3000);
            expect([p.currentRegionId, log.filter((l) => l.endsWith('done')), hits.mock.calls.length]).toEqual(['B', ['done', 'done'], 1]);
        });
        it.each([['the Playback Bot', () => toExit().instant()], ['▶ of the panel', () => p._playByHand('instant')]])('%s on Instant stops there too', async (_who, walk) => {
            await watch('H');
            const step = p._visualizer._onStep;
            p._visualizer._onStep = (...a) => { if (at() === 'H 2,2' && worlds.H.hazards.length === 2) ambush(); step(...a); };
            walk();
            expect(now()).toEqual(caught);
            p._visualizer._onStep = step;
            for (let i = 0; i < 40 && p.currentRegionId === 'H'; i++) p._visualizer.step();
            expect([p.currentRegionId, hits.mock.calls.length]).toEqual(['B', 1]);
        });
        it('a new loop begins while the step is told: the player at the start is not taken back', async () => {
            await watch('H', { change: (all) => { withCheck(all.H, '3,2', 'Spot'); counted('H')(all); } });
            const c = toExit();
            c.step();
            ambush();
            const tell = MazeRoomUI.moduleApis.dispatcher.publish;
            MazeRoomUI.moduleApis.dispatcher.publish = (event, data, ...more) => { tell(event, data, ...more); if (/locationCheck$/.test(event)) { p._visualizer.resetCollectedConsumables(); p._endWalkOfTheOldLoop(); } };
            c.step();
            c.stop();
            expect([hits.mock.calls.length, p._walkTrapped]).toEqual([0, false]);
        });
        it('an Explore by the button is over, and can begin again', async () => {
            await watch('H');
            fog();
            p._onExploreButtonClick();
            for (let i = 0; i < 50 && at() !== 'H 2,2'; i++) p._visualizer.step();
            worlds.H.hazards.unshift(hazard('new', [{ x: 2, y: 2 }, { x: 3, y: 2 }], 2));
            for (let i = 0; i < 50 && !hits.mock.calls.length; i++) p._visualizer.step();
            expect([now().slice(0, 2), p._directExploreActive, p.message]).toEqual([['H 1,2', 1], false, 'Hazard-trapped — teleported to entrance.']);
        });
        it('an Explore, Reset Player on the way, and caught where its next leg ends: it is over, and nothing walks on', async () => {
            await watch('H');
            fog();
            p._resolveButtonExploreTarget = () => ({ x: 3, y: 2 });
            p._onExploreButtonClick();
            p._visualizer.step();
            p._resetPlayer();
            expect([at(), p._directExploreActive]).toEqual(['H 1,2', true]);
            const step = p._visualizer._onStep;
            p._visualizer._onStep = (...a) => { if (at() === 'H 2,2') ambush(); step(...a); };
            p._visualizer.step();
            p._visualizer.step();
            expect([now(), p._directExploreActive, p._visualizer.isWalking()]).toEqual([caught, false, false]);
        });
        it('a Bot block: the queue is answered once', async () => {
            await watch('H', { mode: 'bot' });
            for (let i = 0; i < 900 && at() !== 'H 2,2'; i++) await go(5);
            ambush();
            await go(3000);
            expect([now(), log.filter((l) => l.endsWith('done'))]).toEqual([caught, ['not done']]);
        });
    });
});

/**
 * ⚖ the maintainer 2026-12-28, 732b8dde: an Instant walk draws once, at its end; Play and Step draw as they go.
 * Mutants, each red here: the walker without `drawOnce`; the wrap around the Bot's or the button's call only.
 */
describe('an Instant walk is drawn once', () => {
    /** What the panel shows at a drawing. */
    const picture = () => ({ at: at(), message: p.message, status: p._buildPlaybackStatus(p._visualizer.getState()), log: p._visualizer.getState().log.length,
        queue: p._mazeQueue.length, holds: [...p.externalInventory.keys()].sort() });
    /** The panel draws for real from now on: every drawing. */
    const watched = () => {
        const drawn = [];
        p.render = MazeRoomUI.prototype.render;
        p._renderNow = () => drawn.push(picture());
        return drawn;
    };
    const INSTANT = { 'the Playback Bot': () => p.getPlaybackController().instant(), 'the panel\'s button': () => p._playByHand('instant') };
    const STEP = { 'the Playback Bot': () => p.getPlaybackController().step(), 'the panel\'s button': () => p._playByHand('step') };
    const who = Object.keys(INSTANT);
    const outcome = () => [steps(), [...log], picture(), Object.values(worlds).map((w) => w.hazards?.map((h) => h.phase))];

    // M, I, P: out by the exit; A: over the line first; H: with a wait
    it.each(who.flatMap((by) => Object.keys(WAY).flatMap((r) => [[by, r, true], [by, r, false]])))('by %s in %s, Loop mode %s: the end of the same walk by steps', async (by, r, loop) => {
        await begin(r, { loop });
        if (by === 'the Playback Bot') toExit();
        for (let i = 0; i < 40; i++) STEP[by](); // the button's walk goes on in B
        const byStep = outcome();
        await begin(r, { loop });
        const drawn = watched();
        if (by === 'the Playback Bot') { toExit(); drawn.length = 0; }
        INSTANT[by]();
        expect([p.currentRegionId, drawn.length]).toEqual(['B', 1]);
        expect(drawn[0]).toEqual(picture());
        expect(outcome()).toEqual(byStep);
    });

    it.each(who)('by %s: many steps inside a room', async (by) => {
        await begin('M', { change: ({ M }) => { for (let y = 1; y < 4; y++) setTile(M, 8, y, TILE_WALL); M.exits.clear(); } });
        const c = p.getPlaybackController();
        if (by === 'the Playback Bot') c.walkTo({ kind: 'tile', x: 7, y: 1 });
        const drawn = watched();
        if (by === 'the Playback Bot') c.instant(); else p._playByHand('instant');
        expect([drawn.length, steps().length]).toEqual([1, by === 'the Playback Bot' ? 7 : 3]);
        expect(drawn[0]).toEqual(picture());
    });

    /** The exit of M is behind a lock whose key comes with the answer to the check. */
    const locked = ({ M }) => {
        for (const y of [0, 1, 3, 4]) setTile(M, 6, y, TILE_WALL);
        M.obstacleLib = { ...M.obstacleLib, lock: { id: 'lock', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'Key' } } } };
        M.obstacles.set('6,2', 'lock');
    };
    it.each(who)('by %s, waiting for Archipelago in between: once up to there, once after the answer', async (by) => {
        await begin('M', { change: locked });
        answers = { Spot: { ms: 500 } };
        const drawn = watched(), v = p._visualizer, c = p.getPlaybackController(), during = [];
        const { instant } = v;
        v.instant = function (...a) { const n = drawn.length; try { return instant.apply(this, a); } finally { during.push(drawn.length - n); } };
        try {
            if (by === 'the Playback Bot') {
                c.walkTo({ kind: 'location', name: 'Spot' });
                c.instant();
                toExit().instant();
            } else p._playByHand('instant');
            expect([at(), v.isWaiting(), new Set(during)]).toEqual(['M 4,2', true, new Set([1])]);
            HAVE.Key = 1;
            during.length = 0;
            await go(499);
            const before = drawn.length;
            await go(10);
            // the news itself is drawn too, as ever, and shows the same
            expect([p.currentRegionId, during, drawn.length - before]).toEqual(['B', [1], 2]);
            expect(drawn.slice(before)).toEqual([picture(), picture()]);
        } finally { delete HAVE.Key; }
    });

    it('a room whose load starts the next Instant walk at once: one drawing, of the last room', async () => {
        await begin('M', { loop: false });
        const drawn = watched(), load = p.applyLoadedRegion;
        p.applyLoadedRegion = function (...a) {
            load.apply(this, a);
            if (p.currentRegionId !== 'B') return;
            p.getPlaybackController().walkTo({ kind: 'tile', x: 5, y: 2 });
            p.getPlaybackController().instant();
        };
        toExit();
        drawn.length = 0;
        p.getPlaybackController().instant();
        expect(drawn).toEqual([picture()]);
        expect(at()).toBe('B 5,2');
    });

    it('news from Archipelago in the middle of the walk is in the picture', async () => {
        await begin('M', { loop: false });
        const c = toExit(), drawn = watched(), step = p._visualizer._onStep;
        let n = 0;
        p._visualizer._onStep = (...a) => {
            step(...a);
            if (++n === 3) bus.publish('stateManager:snapshotUpdated', { snapshot: { inventory: { ...HAVE, Lamp: 1 }, checkedLocations: [] } });
        };
        c.walkTo({ kind: 'tile', x: 7, y: 2 });
        drawn.length = 0;
        c.instant();
        expect(drawn).toEqual([picture()]);
        expect([at(), drawn[0].holds.includes('Lamp')]).toEqual(['M 7,2', true]);
    });

    it.each(who)('by %s, stuck on the way: once, with the line that says so', async (by) => {
        await begin('M', { loop: false, change: ({ M }) => { M.items.clear(); M.itemLocationNames.clear(); } });
        const drawn = watched(), step = p._visualizer._onStep;
        let n = 0;
        p._visualizer._onStep = (...a) => { step(...a); if (++n === 2) for (let y = 0; y < 5; y++) setTile(worlds.M, 5, y, TILE_WALL); };
        if (by === 'the Playback Bot') { toExit(); drawn.length = 0; }
        INSTANT[by]();
        expect(drawn).toEqual([picture()]);
        expect(drawn[0].status).toMatch(/^Stuck\. /);
    });

    it.each([['"Done."', { _completed: true }], ['stuck', { _stuck: true }]])('nothing to do (%s): no drawing', async (_what, is) => {
        await begin('M', { loop: false });
        const drawn = watched();
        Object.assign(p._visualizer, is);
        p._visualizer.instant();
        expect(drawn).toEqual([]);
    });

    it('a walk that throws: what it did is drawn all the same, and the next drawing comes at once', async () => {
        await begin('M', { loop: false });
        const c = toExit(), drawn = watched(), step = p._visualizer._onStep;
        let n = 0;
        p._visualizer._onStep = (...a) => { step(...a); if (++n === 3) throw new Error('boom'); };
        expect(() => c.instant()).toThrow('boom');
        expect(drawn).toEqual([picture()]);
        p.render();
        expect(drawn).toHaveLength(2);
    });

    // green with and without the change
    it.each(who)('Play and Step by %s draw every cell', async (by) => {
        for (const play of [false, true]) {
            await begin('M', { loop: false });
            const drawn = watched();
            if (by === 'the Playback Bot') toExit();
            if (!play) for (let i = 0; i < 20 && p.currentRegionId !== 'B'; i++) STEP[by]();
            else {
                if (by === 'the Playback Bot') p.getPlaybackController().play(100); else p._playByHand('play', 100);
                await go(1500);
            }
            expect([...new Set(drawn.map((d) => d.at))].filter((c) => c !== 'M 1,2')).toEqual([2, 3, 4, 5, 6, 7].map((x) => `M ${x},2`).concat('B 1,2'));
        }
    });
});
