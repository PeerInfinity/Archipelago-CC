/**
 * A gift is reset with the loop like the game's own items (⚖ the maintainer 2026-12-28), also when the page was away or another
 * content was played at the new loop. The game saves when a gift is in the bag, and each saved run gets the resets it owes when it
 * is loaded. The real bridge, the real host module and the committed build of the game, without a page: a page that comes up again
 * is the game as it was built, with its saved run, and a new bridge.
 *
 * Mutants (each red): no save at a gift; the page begins in the app's loop; the content that comes in gets the loop of the one before
 * it; the loop is told before the reset; not remembered at an entry, a reset or a run the game ended; a gift before the host's state
 * goes in at once; a later state forgives the resets; the host or the bridge keeps the numbers for another world; a content without
 * a number is not given the resets that ran at a gift; a gift that the game saved outside is put in again, in the same content or
 * in the one an entry loads; the marks stay in the run.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadJtaEnv } from '../jtaBalance/headlessGameEnv.js';

const page = vi.hoisted(() => ({ handlers: new Map(), toHost: () => {} }));
const gs = vi.hoisted(() => ({ loop: 0, getCurrentMana: () => 100, getMaxMana: () => 100, getLoopResetCount: () => gs.loop, setSubstrateMaxManaBonus() {} }));
vi.mock('../gameState/singleton.js', () => ({ getGameStateSingleton: () => gs }));
vi.mock('./jtaSubstrateWrapperPanel.js', () => ({ JtaSubstrateWrapperPanel: class {} }));
vi.mock('../iframe-base/iframeClient.js', () => ({
    IframeClient: class {
        async connect() { return true; }
        subscribeEventBus(name, fn) { page.handlers.set(name, fn); }
        publishEventBus(name, data) { page.toHost(name, data); }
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
const NORMAL = { item: 'Food', world: {} };
const own = (id) => ({ item: DATASET.items[0].name, world: { jta_dataset: { ...structuredClone(DATASET), dataset_id: id } } });
const [A, B] = [own('A'), own('B')];
const slotOf = (id) => `incrementalGameSave_substrate${id ? `__${id}` : ''}`;

const onHost = new Map();
let win, putBack, slots, up, confirmed, number = 0, pages = 0;
const bus = { subscribe: (name, fn) => { onHost.set(name, [...(onHost.get(name) ?? []), fn]); return () => {}; }, publish: (name, data) => toBoth(name, data) };
/** On the app's bus: its own modules hear it, and the page if it is there. */
const toBoth = (name, data) => { (onHost.get(name) ?? []).forEach((fn) => fn(data)); if (up) page.handlers.get(name)?.(structuredClone(data)); };

const closePage = () => { toBoth('gameState:regionChanged', { newRegion: 'Menu' }); up = false; };
/** `first`: what the page hears before the app has told it its state. */
const openPage = async (first = () => {}) => {
    putBack(win);
    page.handlers.clear();
    pages += 1;
    await import(/* @vite-ignore */ `${new URL('./bridge.js', import.meta.url).href}?page=${pages}`); // the bridge anew, the game's modules stay
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(0);
    up = true;
    first();
    toBoth('iframe:appReady', { iframeId: 'jtaSubstrateWrapper' });
};
const newLoop = () => { gs.loop += 1; toBoth('gameState:loopReset', { resetCount: gs.loop, mana: { current: 100, max: 100 } }); };
const enter = ({ world }) => { toBoth('jta:loadRegion', { region_id: 'Room', world: { jtaZone: 0, manaEnabled: true, exits: [], ...world } }); win.pauseGameLoop(); };
const leave = () => toBoth('gameState:regionChanged', { newRegion: 'Menu' });
const loadWorld = () => { gs.loop = 0; toBoth('stateManager:rulesLoaded', {}); leave(); };
const give = (count, { item } = NORMAL) => { number += 1; toBoth('crossSubstrate:itemGranted', { to: 'jta', from: 'maze', itemType: item, count, id: number }); return number; };
/** An item of the game's own: it saves when a task is done. */
const earn = (count, { item } = NORMAL) => { win.grantItem(item, count); win.saveGame(); };
const held = ({ item } = NORMAL) => { const type = win.getAllItems().find((i) => i.name === item)?.type; return win.getFullState().items.find((i) => i.type === type)?.count ?? 0; };
const saved = (id) => JSON.parse(slots.get(slotOf(id)) ?? '{"items":[]}').items.reduce((n, [, count]) => n + count, 0);
const resets = () => win.getFullState().energyResetCount;

beforeAll(async () => {
    vi.useFakeTimers();
    const every = globalThis.setInterval;
    globalThis.setInterval = (fn, ms, ...rest) => every(fn.name === 'gameLoop' ? () => {} : fn, Math.max(4, ms), ...rest);
    const at = (name) => new URL(`../journey-to-ascension/build/${name}`, import.meta.url).href;
    ({ win } = await loadJtaEnv(at));
    slots = new Map();
    globalThis.localStorage = { getItem: (k) => slots.get(k) ?? null, setItem: (k, v) => slots.set(k, v), removeItem: (k) => slots.delete(k) };
    win.setManagedMode(true);
    putBack = await (await import('./normalContent.js')).rememberNormalContent((name) => import(/* @vite-ignore */ at(`${name}.js`)));
    (await import('./index.js')).initialize('jtaSubstrateWrapper', 0, { getEventBus: () => bus, getModuleFunction: () => null });
    page.toHost = (name, data) => { if (name === 'substrate:itemArrived') confirmed.push(data.id); toBoth(name, data); };
});
afterAll(() => { win.pauseGameLoop(); vi.useRealTimers(); });
beforeEach(async () => { if (up) closePage(); slots.clear(); confirmed = []; loadWorld(); await openPage(); });

/** What is put in the bag: a gift, or the same number of an item of the game's own. */
const KINDS = [['a gift', give], ['an own item', earn]];

describe.each(KINDS)('%s, in the bag in the room, then the panel is closed', (_, put) => {
    beforeEach(() => { enter(NORMAL); put(3); closePage(); });
    it('no new loop: it is there again', async () => {
        await openPage(); enter(NORMAL);
        expect([held(), resets()]).toEqual([3, 0]);
    });
    it.each([[1], [2], [5]])('%i new loops while it is closed: gone, by as many resets as with the panel open', async (loops) => {
        for (let i = 0; i < loops; i++) newLoop();
        await openPage(); enter(NORMAL);
        expect([held(), resets(), saved('')]).toEqual([0, loops, 0]);
    });
    it('a new loop, and a gift of that loop before the page knows the app\'s state: only that one, once', async () => {
        newLoop();
        await openPage(() => give(2));
        expect([held(), confirmed.at(-1) === number]).toEqual([2, false]);
        enter(NORMAL);
        expect([held(), confirmed.at(-1) === number]).toEqual([2, true]);
        closePage(); await openPage(); enter(NORMAL);
        expect([held(), resets()]).toEqual([2, 1]);
    });
    it('opened outside in the new loop, closed and opened again: the reset ran once', async () => {
        newLoop();
        await openPage(); enter(NORMAL); leave();
        closePage(); await openPage(); enter(NORMAL);
        expect([held(), resets()]).toEqual([0, 1]);
    });
});

describe.each(KINDS)('%s and the content of the room', (_, put) => {
    it('saved in one, a new loop, an entry that loads the other, and back: each run gets its own reset, once', () => {
        enter(NORMAL); put(3); leave();
        enter(A); put(4, A); leave();
        newLoop();
        enter(NORMAL);
        expect([held(), resets()]).toEqual([0, 1]);
        leave(); enter(A);
        expect([held(A), resets()]).toEqual([0, 1]);
        leave(); enter(NORMAL);
        expect([held(), resets()]).toEqual([0, 1]);
    });
    it('the same with the loop begun while the panel is closed', async () => {
        enter(NORMAL); put(3); leave();
        enter(A); put(4, A); closePage();
        newLoop(); newLoop();
        await openPage(); enter(A);
        expect([held(A), resets()]).toEqual([0, 2]);
        leave(); enter(NORMAL);
        expect([held(), resets()]).toEqual([0, 2]);
    });
    it('there and back in one loop: both are kept, no reset', () => {
        newLoop();
        enter(A); put(3, A); leave();
        enter(B); put(4, B); leave();
        enter(A);
        expect([held(A), resets()]).toEqual([3, 1]);
        leave(); enter(B);
        expect(held(B)).toBe(4);
    });
    it('a gift of the new loop, given before the entry that loads the content: only that one', () => {
        enter(A); put(3, A); leave(); enter(B); leave();
        newLoop(); give(2, A);
        enter(A);
        expect([held(A), resets(), saved('A')]).toEqual([2, 1, 2]);
    });
});

describe('the number belongs to what is saved', () => {
    it('told after the game has saved: the page that goes away right then comes back without the old items', async () => {
        enter(NORMAL); give(3); leave();
        const atTheMessage = [];
        const send = page.toHost;
        page.toHost = (name, data) => { if (name === 'jta:savedLoop') atTheMessage.push([data.loop, saved('')]); send(name, data); };
        newLoop(); enter(NORMAL);
        page.toHost = send;
        expect(atTheMessage[0]).toEqual([1, 0]);
        closePage(); await openPage(); enter(NORMAL);
        expect([held(), resets()]).toEqual([0, 1]);
    });
    it('a run the game ended itself: the app\'s new loop does not reset it a second time after the page was away', async () => {
        enter(NORMAL); give(3);
        win.doEnergyReset();
        closePage(); newLoop();
        await openPage(); enter(NORMAL);
        expect([held(), resets()]).toEqual([0, 1]);
    });
    it('the page of another game comes up, or a setting changes, while a reset is owed: it stays owed', () => {
        enter(NORMAL); give(3); leave();
        newLoop();
        toBoth('iframe:appReady', { iframeId: 'another' });
        enter(NORMAL);
        expect([held(), resets()]).toEqual([0, 1]);
    });
});

describe('what else counts as applied', () => {
    it('the reset that a gift outside has run: not again after the page was away', async () => {
        enter(NORMAL); give(3); leave();
        newLoop(); give(2); closePage();
        await openPage(); enter(NORMAL);
        expect([held(), resets()]).toEqual([0, 1]); // the router offers the gift again, which is not here
    });
    it('a content not played in this world yet gets the resets of the run before it, those at a gift too', () => {
        enter(A); earn(3, A); leave(); enter(B); leave();
        loadWorld(); newLoop(); give(2, A);
        enter(A);
        expect([held(A), resets()]).toEqual([2, 1]);
    });
    it('a number of the world before does not count', () => {
        newLoop(); newLoop(); newLoop();
        enter(A); earn(3, A); leave(); enter(B); leave();
        loadWorld(); newLoop();
        const before = 3;
        enter(A);
        expect([held(A), resets()]).toEqual([0, before + 1]);
    });
});

describe('a gift given outside, and the game saves before the entry (its Save button)', () => {
    /** The router offers it again at each start of the page until it is confirmed. */
    const again = (id, count, { item } = NORMAL) => toBoth('crossSubstrate:itemGranted', { to: 'jta', from: 'maze', itemType: item, count, id, again: true });
    it('the panel closed and opened: there once, and confirmed at the entry', async () => {
        enter(NORMAL); leave();
        const id = give(3); win.saveGame(); closePage();
        await openPage(() => again(id, 3));
        expect([held(), confirmed]).toEqual([3, []]);
        enter(NORMAL);
        expect([held(), confirmed]).toEqual([3, [id]]);
        closePage(); await openPage(); enter(NORMAL);
        expect(held()).toBe(3);
    });
    it('not saved: put in again', async () => {
        enter(NORMAL); leave();
        const id = give(3); closePage();
        await openPage(() => again(id, 3)); enter(NORMAL);
        expect(held()).toBe(3);
    });
    it('in the saved run of the content that the entry loads: there once', async () => {
        enter(A); leave();
        const id = give(3, A); win.saveGame(); closePage();
        await openPage(() => again(id, 3, A)); enter(A);
        expect([held(A), confirmed]).toEqual([3, [id]]);
    });
    it('the app loaded anew: there once like an own item, and later gifts arrive', async () => {
        enter(NORMAL); leave();
        give(3); win.saveGame(); closePage();
        loadWorld();
        await openPage(); enter(NORMAL);
        expect(held()).toBe(3);
        leave(); give(2); closePage();
        await openPage(() => again(number, 2)); enter(NORMAL);
        expect(held()).toBe(5);
    });
    it('delivered in the room, and the game saves by itself when a task is done: there once', async () => {
        enter(NORMAL);
        const id = give(3);
        const before = saved('');
        win.setInstantMode(true);
        win.performTask(win.getFullState().tasks.find((t) => !t.completed && t.enabled !== false).id);
        win.stepTick();
        win.setInstantMode(false);
        expect([before, confirmed]).toEqual([3, [id]]);
        const now = held();
        closePage(); await openPage(); enter(NORMAL);
        expect([held(), now >= 3]).toEqual([now, true]);
    });
    it('what is marked in the run doesn\'t grow: nothing is left after the entry', () => {
        enter(NORMAL); leave(); give(1); give(2); win.saveGame();
        expect(JSON.parse(slots.get(slotOf(''))).host_gifts).toHaveLength(2);
        enter(NORMAL);
        expect(JSON.parse(slots.get(slotOf(''))).host_gifts).toBe(undefined);
    });
});

describe('another world: what the game does with its own items, for a gift too', () => {
    it.each(KINDS)('%s of the world before stays in the saved run until the new world\'s first loop', async (_, put) => {
        enter(NORMAL); newLoop(); put(3); leave();
        loadWorld(); enter(NORMAL);
        expect(held()).toBe(3);
        leave(); newLoop(); enter(NORMAL);
        expect(held()).toBe(0);
    });
    it.each(KINDS)('%s, the panel closed during the load, opened in the new world\'s second loop: still there, as a run without a number', async (_, put) => {
        newLoop(); enter(NORMAL); put(3); closePage();
        loadWorld(); newLoop();
        await openPage(); enter(NORMAL);
        expect([held(), resets()]).toEqual([3, 1]);
    });
});
