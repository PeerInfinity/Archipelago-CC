/**
 * An item another game gives while the zone is closed, and the entry loads the zone's dataset: another state, from its own saved
 * slot. That state gets the loop's reset, as if no gift had come, and the item goes in after it (⚖ the maintainer 2026-12-27,
 * b37e1c0e). The real bridge on the committed build of the game, without a page; the datasets are copies of a committed world's.
 *
 * Mutants (each red): the saved state comes in without the reset; the gift isn't given again; it is given again without a swap; a
 * gift of an earlier loop is given again; the gift goes in before the reset.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadJtaEnv } from '../jtaBalance/headlessGameEnv.js';

const host = vi.hoisted(() => ({ handlers: new Map() }));
vi.mock('../iframe-base/iframeClient.js', () => ({
    IframeClient: class {
        async connect() { return true; }
        subscribeEventBus(name, fn) { host.handlers.set(name, fn); }
        publishEventBus() {}
        publishEventDispatcher() {}
        notifyAppReady() {}
        getStaticData() { return {}; }
        getStateSnapshot() { return null; }
        requestStaticData() {}
        requestStateSnapshot() {}
    },
}));

const RULES = new URL('../../presets/jta_dataset_test/AP_14089154938208861744/AP_14089154938208861744_rules.json', import.meta.url);
const DATASET = Object.values(JSON.parse(readFileSync(RULES, 'utf8')).preset_sidecars['1']).map((e) => e.playable_payload.jta_dataset).find(Boolean);
const POOL = 100;

let win, sim, resets, item, loops = 5;
const say = (name, data) => host.handlers.get(name)(data);
const newLoop = () => { loops += 1; say('gameState:loopReset', { resetCount: loops, mana: { current: POOL, max: POOL } }); };
const give = (count) => say('crossSubstrate:itemGranted', { to: 'jta', from: 'maze', itemType: item, count });
const enter = (id) => { say('jta:loadRegion', { region_id: `Room ${id}`, world: { jtaZone: 0, manaEnabled: true, exits: [], jta_dataset: { ...structuredClone(DATASET), dataset_id: id } } }); vi.advanceTimersByTime(150); };
const leave = () => say('gameState:regionChanged', { newRegion: 'Menu' });
const held = () => { const type = win.getAllItems().find((i) => i.name === item)?.type; return win.getFullState().items.find((i) => i.type === type)?.count ?? 0; };
/** The slot of `id` holds a run in its middle, with 7 of the item; another dataset is loaded, the player is outside. */
const savedRun = (id) => { enter(id); win.grantItem(item, 7); sim.saveGame(); leave(); enter(`${id}, another`); leave(); };

beforeAll(async () => {
    vi.useFakeTimers();
    const every = globalThis.setInterval; // the pump's 0 ms would never end; the game's own clock draws, and there is no page
    globalThis.setInterval = (fn, ms, ...rest) => every(fn.name === 'gameLoop' ? () => {} : fn, Math.max(4, ms), ...rest);
    ({ win, sim } = await loadJtaEnv((name) => new URL(`../journey-to-ascension/build/${name}`, import.meta.url).href));
    const slots = new Map();
    globalThis.localStorage = { getItem: (k) => slots.get(k) ?? null, setItem: (k, v) => slots.set(k, v), removeItem: (k) => slots.delete(k) };
    item = DATASET.items[0].name;
    const reset = win.doEnergyReset;
    win.doEnergyReset = (...a) => { resets += 1; return reset(...a); };
    await import('./bridge.js');
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(0);
    say('jtaSubstrateWrapper:initialState', { currentMana: POOL, maxMana: POOL, loopResetCount: loops, energyBonusSync: true });
});
afterAll(() => { win.pauseGameLoop(); vi.useRealTimers(); });

describe('a gift before the entry that loads the dataset', () => {
    it('the first one of the session: the game does not know the item yet; it is there at the entry', () => { // first: nothing is loaded
        expect(win.getLoadedDatasetId()).toBe(null);
        newLoop(); give(3);
        expect(held()).toBe(0);
        enter('first');
        expect(held()).toBe(3);
        leave();
    });
    it('a saved run comes in: the loop\'s reset empties its bag, once, and only the gift is in it', () => {
        savedRun('a');
        newLoop(); give(3);
        resets = 0;
        enter('a');
        expect([held(), resets, win.getFullState().energyResetCount]).toEqual([3, 1, 1]);
        leave();
    });
    it('the same without a gift, as a comparison', () => {
        savedRun('b');
        newLoop();
        resets = 0;
        enter('b');
        expect([held(), resets, win.getFullState().energyResetCount]).toEqual([0, 1, 1]);
        leave();
    });
    it('three loops and gifts in two of them: three resets, and only the gifts of this loop', () => {
        savedRun('c');
        newLoop(); give(5);
        newLoop(); newLoop(); give(1); give(2);
        resets = 0;
        enter('c');
        expect([held(), resets]).toEqual([3, 3]);
        leave();
    });
    it('no new loop: no reset, the saved bag stays and the gift is added', () => {
        savedRun('d');
        give(3);
        resets = 0;
        enter('d');
        expect([held(), resets]).toEqual([10, 0]);
        leave();
    });
    it('the dataset is loaded already: given once, and a later swap does not give it again', () => {
        enter('e'); leave();
        newLoop(); give(3);
        enter('e');
        expect(held()).toBe(3);
        leave();
        enter('e, next');
        expect(held()).toBe(0);
        leave();
    });
});
