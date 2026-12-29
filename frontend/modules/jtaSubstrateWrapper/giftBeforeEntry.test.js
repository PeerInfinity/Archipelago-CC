/**
 * An item another game gives while the zone is closed, in a new loop: the reset that loop owes the game empties the bag, so it
 * runs before the item goes in, and not again at the entry (⚖ the maintainer 2026-12-27, b37e1c0e). Drives the real bridge on
 * the committed build of the game, without a page; the host is a list of messages.
 *
 * Mutants (each red): no reset at the gift; the reset at every gift; the reset called without asking whether one is owed;
 * the game's clock left running in the closed zone.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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
const POOL = 100;
const POLL_MS = 50;
const ITEM = 'Food';

let win, game, loops;
let ticks = 0; // of the game's own clock, which draws: there is no page here
const say = (name, data) => host.handlers.get(name)(data);
const state = () => win.getFullState();
const held = () => { const { type } = win.getAllItems().find((i) => i.name === ITEM); return state().items.find((i) => i.type === type)?.count ?? 0; };
const give = (count = 3) => say('crossSubstrate:itemGranted', { to: 'jta', from: 'maze', itemType: ITEM, count });
const newLoop = () => { loops += 1; say('gameState:loopReset', { resetCount: loops, mana: { current: POOL, max: POOL } }); };
const enter = () => { say('jta:loadRegion', { region_id: 'Room', world: { jtaZone: 0, manaEnabled: true, exits: [{ exitName: 'out', targetRegion: 'Next' }] } }); vi.advanceTimersByTime(3 * POLL_MS); };
const leave = () => say('gameState:regionChanged', { newRegion: 'Menu' });
/** All but what is told for the host's books: the bag, and which loop is saved. */
const BOOKS = ['substrate:itemsChanged', 'jta:savedLoop'];
const sent = () => host.sent.map((m) => m.name).filter((n) => !BOOKS.includes(n));
const resets = () => state().energyResetCount;

beforeAll(async () => {
    vi.useFakeTimers();
    // The pump's interval is 0 ms. A browser never repeats faster than every 4 ms; the fake clock would never end.
    const every = globalThis.setInterval;
    globalThis.setInterval = (fn, ms, ...rest) => every(fn.name === 'gameLoop' ? () => { ticks += 1; } : fn, Math.max(4, ms), ...rest);
    ({ win, game } = await loadJtaEnv(buildUrl));
    await import('./bridge.js');
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(0);
});
afterAll(() => { win.pauseGameLoop(); vi.useRealTimers(); });

/** A visit has been made in loop 5, and the player is outside. */
beforeEach(() => {
    leave();
    win.initializeHeadless();
    loops = 5;
    say('jtaSubstrateWrapper:initialState', { currentMana: POOL, maxMana: POOL, loopResetCount: loops, energyBonusSync: true });
    enter();
    leave();
    host.sent.length = 0;
});

describe('an item given while the zone is closed', () => {
    it('in a new loop it is still there at the entry, and the loop\'s one reset has run once', () => {
        const before = resets();
        newLoop();
        give();
        expect([held(), resets() - before]).toEqual([3, 1]);
        enter();
        expect([held(), resets() - before]).toEqual([3, 1]);
    });
    it('two gifts in one loop: one reset, both are kept', () => {
        const before = resets();
        newLoop();
        give(); give(2);
        enter();
        expect([held(), resets() - before]).toEqual([5, 1]);
    });
    it('several loops without a visit: a reset each, all at the gift, none at the entry', () => {
        const before = resets();
        newLoop(); newLoop(); newLoop();
        give();
        enter();
        expect([held(), resets() - before]).toEqual([3, 3]);
    });
    it('a loop after the gift takes it by the game\'s own rule, as anything in the bag', () => {
        newLoop(); give();
        newLoop(); enter();
        expect(held()).toBe(0);
    });
    it('what was in the bag before the new loop goes, only the gift stays', () => {
        give(7);
        newLoop(); give(3);
        enter();
        expect(held()).toBe(3);
    });
    it('the zone stays closed: the clock stands, and nothing is sent, not by the readings after it either', () => {
        newLoop(); give();
        ticks = 0;
        vi.advanceTimersByTime(20 * POLL_MS);
        expect([win.isGameLoopPaused(), ticks, sent()]).toEqual([true, 0, []]);
        enter();
        expect([win.isGameLoopPaused(), ticks > 0]).toEqual([false, true]);
    });
    it('the energy at the entry is the pool\'s, and entering sends the same as without a gift', () => {
        const entry = (gift) => {
            newLoop();
            if (gift) give();
            say('gameState:manaChanged', { current: 63, max: POOL });
            host.sent.length = 0;
            enter();
            const told = host.sent.filter((m) => !BOOKS.includes(m.name)).map((m) => [m.name, JSON.stringify(m.data)]);
            const energy = state().currentEnergy;
            leave();
            return { told, energy };
        };
        const without = entry(false);
        expect(without.energy).toBe(63);
        expect(entry(true)).toEqual(without);
    });
    it('the maximum energy and the bonus grow by the reset once, as without a gift', () => {
        const grown = (gift) => {
            win.initializeHeadless();
            say('jtaSubstrateWrapper:initialState', { currentMana: POOL, maxMana: POOL, loopResetCount: loops, energyBonusSync: true });
            win.grantPerk('Energetic Memory');
            game.GAMESTATE.highest_zone_completed_this_run = 2; // what the perk pays for at the reset
            newLoop();
            if (gift) give();
            enter();
            const { jtaStartingEnergyBonus, energyResetCount } = state();
            leave();
            return [jtaStartingEnergyBonus, energyResetCount];
        };
        const without = grown(false);
        expect(without[0]).toBeGreaterThan(0);
        expect(grown(true)).toEqual(without);
    });
    it('a new world whose count begins again: no reset, the next loop resets once', () => {
        const before = resets();
        loops = 0; say('gameState:loopReset', { resetCount: 0, mana: { current: POOL, max: POOL } });
        give();
        expect([held(), resets() - before]).toEqual([3, 0]);
        enter(); leave();
        newLoop(); give();
        enter();
        expect([held(), resets() - before]).toEqual([3, 1]);
    });
});

describe('an item given while the zone is open', () => {
    it('no reset is owed: nothing but the item', () => {
        enter();
        newLoop();
        const before = resets();
        give();
        expect([held(), resets() - before]).toEqual([3, 0]);
    });
    it('between the end of a run in the game and the new loop the host makes of it: one reset, and the gift stays', () => {
        enter();
        const before = resets();
        win.doEnergyReset(); // the game's own; the host hears it and answers with its new loop
        expect(sent()).toContain('substrate:resourceReset');
        give();
        newLoop();
        expect([held(), resets() - before]).toEqual([3, 1]);
    });
});
