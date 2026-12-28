/**
 * The clock of a closed zone stands, whatever reaches the game there (⚖ the maintainer 2026-12-27, "Cover it and stop it"): a perk that
 * arrives as an item of another world raises the energy, and the fork's `setTickRate` starts its clock. Drives the real bridge on the
 * committed build of the game, without a page, as `giftBeforeEntry.test.js` does.
 */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { loadJtaEnv } from '../jtaBalance/headlessGameEnv.js';

const host = vi.hoisted(() => ({ handlers: new Map(), inventory: {} }));
vi.mock('../iframe-base/iframeClient.js', () => ({
    IframeClient: class {
        async connect() { return true; }
        subscribeEventBus(name, fn) { host.handlers.set(name, fn); }
        publishEventBus() {}
        publishEventDispatcher() {}
        notifyAppReady() {}
        getStaticData() { return {}; }
        getStateSnapshot() { return { inventory: host.inventory }; }
        requestStaticData() {}
        requestStateSnapshot() {}
    },
}));

const buildUrl = (name) => new URL(`../journey-to-ascension/build/${name}`, import.meta.url).href;
let win, perk;
let ticks = 0;
const say = (name, data) => host.handlers.get(name)(data);
const enter = () => say('jta:loadRegion', { region_id: 'Room', world: { jtaZone: 0, exits: [{ exitName: 'out', targetRegion: 'Next' }] } });
const leave = () => say('gameState:regionChanged', { newRegion: 'Menu' });
/** Does the clock run? Over 5 s. */
const runs = () => { ticks = 0; vi.advanceTimersByTime(5000); return ticks > 0; };

beforeAll(async () => {
    vi.useFakeTimers();
    const every = globalThis.setInterval;
    globalThis.setInterval = (fn, ms, ...rest) => every(fn.name === 'gameLoop' ? () => { ticks += 1; } : fn, Math.max(4, ms), ...rest);
    ({ win } = await loadJtaEnv(buildUrl));
    const { PERKS, PerkType } = await import(buildUrl('perks.js'));
    perk = PERKS.find((p) => p.enum === PerkType.EnergySpell).name;
    await import('./bridge.js');
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(0);
});
afterAll(() => { win.pauseGameLoop(); vi.useRealTimers(); });
beforeEach(() => { host.inventory = {}; win.initializeHeadless(); say('stateManager:rulesLoaded', {}); enter(); });

it('a perk that raises the energy arrives while the zone is closed: the clock stands, and runs again at the entry', () => {
    expect([typeof perk, runs()]).toEqual(['string', true]);
    leave();
    expect(runs()).toBe(false);
    host.inventory = { [perk]: 1 };
    say('stateManager:snapshotUpdated', {});
    expect(runs()).toBe(false);
    enter();
    expect(runs()).toBe(true);
});

it.each(['play', 'startInstantPump', 'reset', 'stop'])('%s sent while the zone is closed starts nothing, and the entry still runs', (method) => {
    leave();
    say('jta:playbackControl', { method, args: [] });
    expect(runs()).toBe(false);
    enter();
    expect(runs()).toBe(true);
});
