/**
 * Which loop a report of spent energy belongs to (⚖ the maintainer 2026-12-28): the app drops one of an older loop, and pays one
 * of the loop the game has begun by itself. The real bridge on the committed build of the game, and the app's real router.
 *
 * Mutants (each red): no count is sent; the count without the game's own restart.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadJtaEnv } from '../jtaBalance/headlessGameEnv.js';
import { realRouter } from '../resourceChannels/realRouter.testkit.js';

const host = vi.hoisted(() => ({ handlers: new Map(), sent: [] }));
vi.mock('../iframe-base/iframeClient.js', () => ({
    IframeClient: class {
        async connect() { return true; }
        subscribeEventBus(name, fn) { host.handlers.set(name, fn); }
        publishEventBus(name, data) { host.sent.push({ name, data }); }
        publishEventDispatcher() {}
        notifyAppReady() {}
        getStaticData() { return {}; }
        getStateSnapshot() { return null; }
        requestStaticData() {}
        requestStateSnapshot() {}
    },
}));

const POOL = 200, DELTA = 'substrate:resourceDelta', RESET = 'substrate:resourceReset';
let win, app, loop = 3;
const say = (name, data) => { host.handlers.get(name)(data); win.pauseGameLoop(); };
const poll = () => { vi.advanceTimersByTime(60); win.pauseGameLoop(); };
const energy = () => win.getFullState().currentEnergy;
/** The game works for `ticks`; the energy it used. */
const work = (ticks) => { if (win.getFullState().activeTaskId == null) win.performTask(win.getAvailableTasks().at(-1).id); const had = energy(); for (let i = 0; i < ticks; i++) win.stepTick(); return had - energy(); };
/** What the game has said reaches the app. */
const arrive = () => host.sent.splice(0).filter((m) => [DELTA, RESET].includes(m.name)).map((m) => { app.tell(m.name, m.data); return m; });
/** The app's new loop reaches the game. */
const hear = () => { const [current] = app.now(); say('gameState:loopReset', { resetCount: app.gs.getLoopResetCount(), mana: { current, max: POOL } }); };

beforeAll(async () => {
    vi.useFakeTimers();
    ({ win } = await loadJtaEnv((name) => new URL(`../journey-to-ascension/build/${name}`, import.meta.url).href));
    win.resumeGameLoop = () => {};
    win.isGameLoopPaused = () => false;
    await import('./bridge.js');
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(0);
});
afterAll(() => { win.pauseGameLoop(); vi.useRealTimers(); });
beforeEach(() => {
    say('gameState:regionChanged', { newRegion: 'Menu' });
    win.initializeHeadless();
    loop += 2;
    app = realRouter({ substrateId: 'jta', pool: POOL, loop });
    say('jtaSubstrateWrapper:initialState', { currentMana: POOL, maxMana: POOL, loopResetCount: loop, energyBonusSync: false });
    say('jta:loadRegion', { region_id: 'Room', world: { jtaZone: 0, manaEnabled: true, exits: [] } });
    poll();
    host.sent.length = 0;
});

describe('Journey to Ascension', () => {
    it('spent before the app\'s new loop, told or not told by then: the new loop is full, for the app and for the game', () => {
        expect(work(5)).toBeGreaterThan(0);
        poll();
        app.gs.triggerLoopReset();
        work(3);
        poll(); // the game has not heard of it
        expect(arrive().filter((m) => m.name === DELTA).length).toBeGreaterThan(1);
        expect(app.now()).toEqual([POOL, loop + 1]);
        hear();
        expect(energy()).toBe(POOL);
        const used = work(4);
        poll();
        arrive();
        expect(app.now()[0]).toBeCloseTo(POOL - used, 6);
    });
    it('no new loop (Loop mode off): what comes late is paid', () => {
        const used = work(5);
        poll();
        say('gameState:regionChanged', { newRegion: 'Menu' });
        arrive();
        expect(app.now()[0]).toBeCloseTo(POOL - used, 6);
    });
    it('the game restarts itself and plays on before it hears the app\'s new loop: that is paid in the new loop', () => {
        work(5);
        poll();
        win.doEnergyReset();
        const used = work(4);
        poll();
        expect(used).toBeGreaterThan(0);
        expect(arrive().map((m) => m.name)).toEqual([DELTA, RESET, DELTA]);
        expect(app.now()[1]).toBe(loop + 1);
        expect(app.now()[0]).toBeCloseTo(POOL - used, 6);
        hear();
        const more = work(2);
        poll();
        arrive();
        expect(app.now()[0]).toBeCloseTo(POOL - used - more, 6);
    });
    it('the run ends in the game, which stands still until the app\'s new loop: nothing more is told of the old one', () => {
        win.setEnergy(1);
        poll();
        host.sent.length = 0;
        work(200);
        expect(win.getFullState().isInEnergyReset).toBe(true);
        poll();
        expect(arrive().at(-1).name).toBe(RESET);
        expect(app.now()).toEqual([POOL, loop + 1]);
        expect(work(50)).toBe(0);
        for (let i = 0; i < 30; i++) poll();
        expect(arrive()).toEqual([]);
        hear();
        expect([energy(), win.getFullState().isInEnergyReset]).toEqual([POOL, false]);
        const used = work(4);
        poll();
        arrive();
        expect(app.now()[0]).toBeCloseTo(POOL - used, 6);
    });
});
