/**
 * A playback in Loops on its way out of a zone (⚖ the maintainer 2026-12-27): Pause, Resume and Step while it does the zone's
 * Travel task, and a recording whose own steps go on after Travel. Loops, the queue engine, the mana router, the wrapper and the
 * bridge are the real ones, on the committed build of the game; only the page is missing.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadJtaEnv } from '../jtaBalance/headlessGameEnv.js';
import { substrateRegistryEntry as jta } from './jtaSubstrateWrapperLibrary.js';

const bus = vi.hoisted(() => {
    const subs = new Map();
    return {
        sent: [],
        subscribe(name, fn) {
            subs.set(name, [...(subs.get(name) ?? []), fn]);
            return () => subs.set(name, subs.get(name).filter((f) => f !== fn));
        },
        unsubscribe() {},
        publish(name, data) { bus.sent.push({ name, data }); for (const fn of subs.get(name) ?? []) fn(data); },
        dispatch: null, // set below: the app's dispatcher
    };
});
vi.mock('../iframe-base/iframeClient.js', () => ({
    IframeClient: class {
        async connect() { return true; }
        subscribeEventBus(name, fn) { bus.subscribe(name, fn); }
        publishEventBus(name, data) { bus.publish(name, data); }
        publishEventDispatcher(name, data) { bus.dispatch(name, data); }
        notifyAppReady() {}
        getStaticData() { return {}; }
        getStateSnapshot() { return null; }
        requestStaticData() {}
        requestStateSnapshot() {}
    },
}));
vi.mock('./jtaSubstrateWrapperPanel.js', () => ({ JtaSubstrateWrapperPanel: class {} }));
vi.mock('../../app/core/settingsManager.js', () => ({ default: {} }));

const buildUrl = (name) => new URL(`../journey-to-ascension/build/${name}`, import.meta.url).href;
const POOL = 5000;
const TRAVEL = 10;
const REQUIRED = [11, 12];
const RULES = { regions: { 1: ['A', 'B', 'C'] } };
const DOORS = [{ exitName: 'out', targetRegion: 'B' }, { exitName: 'out2', targetRegion: 'C' }];
const OLD = { mana: { net: -7, min: -7 }, items: {} };

let win, gs, L, saved, clock;
let onItsWay = null; // called once, as soon as the playback has begun with Travel
const wait = (ms) => vi.advanceTimersByTimeAsync(ms);
const until = async (what, cond) => {
    for (let i = 0; i < 2000 && !cond(); i++) await wait(20);
    expect(cond(), what).toBe(true);
};
const travelling = () => win.getFullState().activeTaskId === TRAVEL;
const travelDone = () => bus.sent.some((m) => m.name === 'jta:zoneFinished');
const stops = () => bus.sent.filter((m) => m.name === 'jta:playbackControl' && m.data.method === 'stop').length;
const ways = () => bus.sent.filter((m) => m.name === 'user:regionMove' && !m.data.fromReset && m.data.sourceRegion === 'A').map((m) => m.data.exitName);
const numbers = () => saved.getSavedQueues(L._rulesHash(), 'A', 'jta')[0].annotations;

beforeAll(async () => {
    vi.useFakeTimers();
    const every = globalThis.setInterval;
    globalThis.setInterval = (fn, ms, ...rest) => every(fn, Math.max(4, ms), ...rest); // a browser's shortest
    ({ win } = await loadJtaEnv(buildUrl));
    globalThis.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16);
    globalThis.cancelAnimationFrame = clearTimeout;
    // The game's own clock draws: this one keeps its Pause and its Resume, and steps the game.
    const endOwnClock = win.pauseGameLoop;
    endOwnClock();
    let paused = true;
    win.resumeGameLoop = () => { paused = false; };
    win.pauseGameLoop = () => { paused = true; };
    win.isGameLoopPaused = () => paused;
    clock = setInterval(() => { if (!paused) win.stepTick(); }, 20);

    const { createGameStateSingleton } = await import('../gameState/singleton.js');
    const { substrateRegistry } = await import('../shared/procgen/substrateRegistry.js');
    const { centralRegistry } = await import('../../app/core/centralRegistry.js');
    const { LoopState } = await import('../loops/loopState.js');
    const { makeStubStateManager } = await import('../loops/testHarness.js');
    saved = await import('../loops/savedQueueStore.js');
    gs = createGameStateSingleton(bus);
    const world = (region) => ({ jtaZone: region === 'A' ? 0 : 1, manaEnabled: true, exits: region === 'A' ? win.doors : [{ exitName: 'back', targetRegion: 'A' }] });
    bus.dispatch = (name, data) => {
        if (name !== 'user:regionMove') return;
        bus.sent.push({ name, data });
        gs.setCurrentRegion(data.targetRegion, data);
        if (data.targetRegion !== 'Menu') bus.publish('jta:loadRegion', { region_id: data.targetRegion, world: world(data.targetRegion) });
    };
    const dispatcher = { publish: (name, data, more) => (typeof data === 'string' ? bus.dispatch(data, more) : bus.dispatch(name, data)), publishToNextModule() {} };
    const api = { getEventBus: () => bus, getDispatcher: () => dispatcher, getModuleFunction: () => null };
    for (const name of ['../resourceChannels/index.js', '../jtaQueueEngine/index.js', './index.js']) {
        await (await import(name)).initialize('test', 0, api);
    }
    substrateRegistry.clear();
    substrateRegistry.register(jta);
    centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', (r) => (r === 'Menu' ? null : { substrate: 'jta', manaEnabled: true }));
    centralRegistry.registerPublicFunction('procgenPlayer', 'getWarehouse', () => null);
    centralRegistry.registerPublicFunction('procgenPlayer', 'getResolvedStartRegion', () => 'Menu');
    centralRegistry.registerPublicFunction('loops', 'isFocusLocked', () => true);
    centralRegistry.registerPublicFunction('loops', 'announceForeignNewLoop', (data) => L.announceForeignNewLoop(data));
    L = new LoopState();
    L.setDependencies({ eventBus: bus, stateManager: makeStubStateManager(), dispatcher, gameState: {
        getState: () => gs, getPath: () => gs.getPath(), getCurrentRegion: () => gs.getCurrentRegion(), getCurrentMana: () => gs.getCurrentMana(),
        getMaxMana: () => gs.getMaxMana(), refillMana: () => gs.refillMana() } });
    L._cachedRulesData = RULES;
    gs.setStartRegions(['Menu']);
    gs.setLoopModeActive(true);
    await import('./bridge.js');
    await vi.dynamicImportSettled();
    for (const name of ['gameState:loopReset', 'jta:loadRegion']) bus.subscribe(name, endOwnClock); // a new run starts it
    bus.subscribe('jta:playbackControl', ({ method }) => {
        if (method !== 'crossExit') return;
        const press = onItsWay;
        onItsWay = null;
        press?.();
    });
    await wait(0);
});
afterAll(() => {
    clearInterval(clock);
    L?.stopTimeDrain();
    vi.useRealTimers();
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
});

/** A new game in the menu; the queue goes into zone A, plays `steps` there, and leaves by its first door to B. */
async function begin({ doors, instant = false, steps = REQUIRED, press = () => L.setPaused(false), then = null }) {
    onItsWay = then && (() => { expect([travelling(), travelDone()]).toEqual([true, false]); then(); });
    L.setPaused(true);
    gs.setCurrentRegion('Menu', { fromReset: true });
    gs.clearPath();
    win.initializeHeadless();
    win.doors = DOORS.slice(0, doors);
    gs.triggerLoopReset();
    gs.maxMana = gs.currentMana = POOL;
    bus.publish('gameState:manaChanged', { current: POOL, max: POOL });
    saved._testOnly_clearAll();
    gs.updatePath('A', 'in', 'Menu');
    gs.updatePath('B', 'out', 'A');
    gs.updatePath('C', 'on', 'B');
    saved.saveQueue(L._rulesHash(), { regionName: 'A', substrate: 'jta', ordinal: 0, arrivalExitId: L._recordingTagForBlock('A', 1).arrivalKey,
        departureExitId: 'out', annotations: OLD, actions: steps.map((actionId) => ({ substrate: 'jta', actionType: 'clickTask', actionId, loops: 1, disabled: false })) });
    L.setBlockMode('A', 1, 'playback');
    L.setBlockMode('B', 1, 'manual');
    L.setBlockInstant('A', 1, instant);
    L.setGameSpeed(10000);
    bus.sent.length = 0;
    press();
}

const pressed = () => until('the button was pressed during Travel', () => onItsWay === null);

describe.each([[1, false], [2, false], [1, true], [2, true]])('%i exit(s), Instant %s', (doors, instant) => {
    it('Pause and Resume while the playback does Travel: it leaves by its exit', async () => {
        await begin({ doors, instant, then: () => { L.setPaused(true); L.setPaused(false); } });
        await until('the queue waits in the next room', () => L.livePlayRegion() === 'B');
        expect([ways(), stops()]).toEqual([['out'], 0]);
    });
    it('Pause, and no Resume until Travel is over: it has left, and Resume goes on after the zone', async () => {
        await begin({ doors, instant, then: () => L.setPaused(true) });
        await pressed();
        await until('the player is out', () => gs.getCurrentRegion() === 'B');
        await wait(1000);
        expect([ways(), stops(), L.isPaused, L.livePlayRegion()]).toEqual([['out'], 0, true, null]);
        L.setPaused(false);
        await until('the queue waits in the next room', () => L.livePlayRegion() === 'B');
    });
    it('Step by Step, and one press too many during Travel: the zone\'s Step ends when the player is out', async () => {
        await begin({ doors, instant, press: () => L.step(), then: () => L.step() });
        await until('the first Step has gone in', () => gs.getCurrentRegion() === 'A' && L.isPaused);
        L.step();
        await pressed();
        await until('the player is out', () => gs.getCurrentRegion() === 'B');
        await wait(1000);
        expect([ways(), stops(), L.isPaused]).toEqual([['out'], 0, true]);
    });
    it('the Playback Bot\'s Stop, which stops the game\'s clock: once that runs again, the playback leaves by its exit', async () => {
        const game = jta.getPlaybackController();
        await begin({ doors, instant, then: () => game.stop() });
        await pressed();
        await wait(1000);
        expect([gs.getCurrentRegion(), travelDone(), stops()]).toEqual(['A', false, 1]);
        game.play();
        await until('the queue waits in the next room', () => L.livePlayRegion() === 'B');
        expect(ways()).toEqual(['out']);
        expect(bus.sent.findLast((m) => m.name === 'user:regionMove').data.fromLoop).toBe(true);
    });
});

describe('a recording whose steps go on after Travel (made by hand, several exits, before the rule)', () => {
    it.each([[false], [true]])('Instant %s: they are refused, it leaves by its exit, and its numbers stay', async (instant) => {
        await begin({ doors: 2, instant, steps: [...REQUIRED, TRAVEL, 13] });
        await until('the player is out', () => gs.getCurrentRegion() === 'B');
        expect(ways()).toEqual(['out']);
        expect(win.getCurrentRunActions().filter((a) => a.type === 'task').map((a) => a.task_id)).toEqual([...REQUIRED, TRAVEL]);
        expect(numbers()).toEqual(OLD);
    });
    it('the same recording without the step after Travel: its numbers are the visit\'s', async () => {
        await begin({ doors: 2, steps: [...REQUIRED, TRAVEL] });
        await until('the player is out', () => gs.getCurrentRegion() === 'B');
        expect(numbers().mana.net).toBeCloseTo(gs.getCurrentMana() - POOL, 6);
        expect(numbers().mana.net).toBeLessThan(0);
    });
});
