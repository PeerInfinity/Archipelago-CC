/**
 * The last reading of the energy at a playback's way out (⚖ the maintainer 2026-12-26): what an item used as the
 * recording's last step gives reaches the shared pool before the move. Drives the real bridge on the committed
 * build of the game, without a page; the host is a list of messages.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadJtaEnv } from '../jtaBalance/headlessGameEnv.js';

const host = vi.hoisted(() => ({ handlers: new Map(), sent: [] }));
vi.mock('../iframe-base/iframeClient.js', () => ({
    IframeClient: class {
        async connect() { return true; }
        subscribeEventBus(name, fn) { host.handlers.set(name, fn); }
        publishEventBus(name, data) { host.sent.push({ name, data }); }
        publishEventDispatcher(name, data) { host.sent.push({ name, data }); }
        notifyAppReady() {}
        getStaticData() { return {}; }
        getStateSnapshot() { return null; }
        requestStaticData() {}
        requestStateSnapshot() {}
    },
}));

const buildUrl = (name) => new URL(`../journey-to-ascension/build/${name}`, import.meta.url).href;
const DELTA = 'substrate:resourceDelta';
const MOVE = 'user:regionMove';
const POOL = 100;
const POLL_MS = 50;

describe('the last reading of the energy when a playback leaves', () => {
    let win;
    let food;
    let gain;
    let travelDone;
    const say = (name, data) => host.handlers.get(name)(data);
    const control = (method, ...args) => say('jta:playbackControl', { method, args });
    const energy = () => win.getFullState().currentEnergy;
    const names = () => host.sent.map((m) => m.name);
    const amounts = () => host.sent.filter((m) => m.name === DELTA).map((m) => m.data.amount);
    const useFood = () => say('jta:queueAction', { method: 'useItem', args: [food, false] });

    beforeAll(async () => {
        vi.useFakeTimers();
        // The pump's interval is 0 ms. A browser never repeats faster than every 4 ms; the fake clock would never end.
        const every = globalThis.setInterval;
        globalThis.setInterval = (fn, ms, ...rest) => every(fn, Math.max(4, ms), ...rest);
        ({ win } = await loadJtaEnv(buildUrl));
        // The game's own loop draws, and there is no page: only the Instant pump steps it here.
        win.resumeGameLoop = () => {};
        win.isGameLoopPaused = () => false;
        const register = win.setTravelTaskCallback;
        win.setTravelTaskCallback = (fn) => { travelDone = fn; register(fn); };
        await import('./bridge.js');
        await vi.dynamicImportSettled(); // the bridge's own import of the game, for the items
        await vi.advanceTimersByTimeAsync(0);
        // An item that gives energy at once.
        for (const item of win.getAllItems().filter((i) => !i.isArtifact)) {
            win.grantItem(item.type, 1);
            const before = energy();
            win.useItem(item.type, false);
            if (energy() > before) { food = item.type; gain = energy() - before; break; }
        }
        expect(gain).toBeGreaterThan(0);
    });
    afterAll(() => {
        win.pauseGameLoop();
        vi.useRealTimers();
    });

    /** Stand in a fresh room with `pool` mana, the first readings done. */
    function enter({ pool = POOL, max = POOL, manaEnabled = true } = {}) {
        say('gameState:regionChanged', { newRegion: 'Menu' });
        win.initializeHeadless();
        say('jtaSubstrateWrapper:initialState', { currentMana: pool, maxMana: max, loopResetCount: 0, energyBonusSync: true });
        say('jta:loadRegion', {
            region_id: 'Room',
            world: { jtaZone: 0, manaEnabled, exits: [{ exitName: 'out', targetRegion: 'Next' }] },
        });
        travelDone(0, { id: 999, name: 'Travel' }); // finished in this loop: a playback goes straight out
        win.grantItem(food, 1);
        vi.advanceTimersByTime(3 * POLL_MS);
        expect(energy()).toBe(pool);
        host.sent.length = 0;
    }
    beforeEach(() => enter());
    afterEach(() => control('stopInstantPump'))

    it.each([['at normal speed', false], ['on Instant', true]])('sends the gain of the last item before the move, %s', (_, instant) => {
        if (instant) {
            control('startInstantPump');
            vi.advanceTimersByTime(POLL_MS / 2); // it runs, and no reading falls between the item and the exit
        }
        useFood();
        if (instant) control('stopInstantPump');
        control('crossExit', 'out');
        expect(names().filter((n) => n === DELTA || n === MOVE)).toEqual([DELTA, MOVE]);
        expect(amounts()).toEqual([gain]);
        expect(host.sent.at(-1).data).toMatchObject({ targetRegion: 'Next', exitName: 'out', fromLoop: true });
    });
    it('does not count the gain again at the next reading, nor take its echo for a change', () => {
        useFood();
        control('crossExit', 'out');
        say('gameState:manaChanged', { current: POOL + gain, max: POOL });
        vi.advanceTimersByTime(3 * POLL_MS);
        expect(amounts()).toEqual([gain]);
        expect(energy()).toBe(POOL + gain);
    });
    it('sends nothing but the move when a reading has already seen the gain', () => {
        useFood();
        vi.advanceTimersByTime(POLL_MS);
        host.sent.length = 0;
        control('crossExit', 'out');
        expect(names()).toEqual([MOVE]);
    });
    it('sends no energy from a room without mana', () => {
        enter({ manaEnabled: false });
        useFood();
        control('crossExit', 'out');
        expect(amounts()).toEqual([]);
        expect(names()).toContain(MOVE);
    });
    it('sends what was spent since the last reading too', () => {
        win.setEnergy(POOL - 3);
        useFood();
        control('crossExit', 'out');
        expect(amounts()).toEqual([gain - 3]);
    });
    it('tells how low the energy was before the item, and which item went, all before the move (what Loops counts a visit by)', () => {
        win.setEnergy(POOL - 3);
        useFood();
        control('crossExit', 'out');
        expect(host.sent.find((m) => m.name === DELTA).data.lowest).toBe(-3);
        const told = host.sent.find((m) => m.name === 'substrate:itemsChanged');
        expect(Object.values(told.data.changes)).toEqual([{ net: -1, lowest: -1 }]);
        expect(host.sent.at(-1).name).toBe(MOVE);
    });
    it('that low point is told once', () => {
        win.setEnergy(POOL - 3);
        useFood();
        vi.advanceTimersByTime(POLL_MS);
        host.sent.length = 0;
        win.setEnergy(energy() + 1);
        vi.advanceTimersByTime(POLL_MS);
        expect(host.sent.filter((m) => m.name === DELTA).map((m) => m.data)).toMatchObject([{ amount: 1, lowest: 0 }]);
    });
    it('starts no new loop on the way out: spending that would empty the pool is left out, as before', () => {
        win.setEnergy(0);
        control('crossExit', 'out');
        expect(names()).toEqual([MOVE]);
    });
    it('does nothing else of a reading: no bonus and no end of the run', () => {
        const real = win.getFullState;
        win.getFullState = () => ({ ...real(), currentEnergy: POOL + 1, isInEnergyReset: true, jtaStartingEnergyBonus: 77 });
        try {
            control('crossExit', 'out');
        } finally {
            win.getFullState = real;
        }
        expect(names()).toEqual([DELTA, MOVE]);
    });
    it('leaves a way out by hand as it is', () => {
        useFood();
        travelDone(0, { id: 999, name: 'Travel' }); // the game's own call when the Travel task is done
        expect(names()).toContain(MOVE);
        expect(names()).not.toContain(DELTA);
    });

    describe('what the bag will hold when the next loop begins', () => {
        const PERK = 'Understanding of the Reset'; // half is kept, rounded up
        const foodName = () => win.getAllItems().find((i) => i.type === food).name;
        const kept = () => host.sent.filter((m) => m.name === 'substrate:itemsChanged' && m.data.kept).map((m) => m.data);
        const give = (count) => say('crossSubstrate:itemGranted', { to: 'jta', from: 'maze', itemType: foodName(), count });

        it('is told when it changes, and not again; without the perk nothing stays', () => {
            give(4);
            vi.advanceTimersByTime(3 * POLL_MS);
            expect(kept()).toEqual([]); // still nothing, as Loops knows
            win.grantPerk(PERK);
            vi.advanceTimersByTime(3 * POLL_MS);
            expect(kept()).toEqual([{ substrateId: 'jta', kept: { [foodName()]: 3 } }]); // 5 held
            win.doEnergyReset();
            vi.advanceTimersByTime(POLL_MS);
            expect(kept().at(-1).kept).toEqual({ [foodName()]: 2 }); // 3 held
        });
        it('is told while the room is closed, alone: no change goes to another room\'s visit', () => {
            win.grantPerk(PERK);
            vi.advanceTimersByTime(POLL_MS);
            useFood();
            say('gameState:regionChanged', { newRegion: 'Menu' });
            host.sent.length = 0;
            give(6);
            expect(kept()).toEqual([{ substrateId: 'jta', kept: { [foodName()]: 3 } }]);
        });
        it('goes with a change in one message', () => {
            win.grantPerk(PERK);
            vi.advanceTimersByTime(POLL_MS);
            host.sent.length = 0;
            useFood();
            vi.advanceTimersByTime(POLL_MS);
            expect(kept()).toEqual([{ substrateId: 'jta', changes: { [foodName()]: { net: -1, lowest: -1 } }, kept: {} }]);
        });
    });
});
