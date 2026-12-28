/**
 * A world with Journey to Ascension content of its own, then a normal one, in the same page: the second has the game's normal
 * content and its own save (⚖ the maintainer 2026-12-28). The real bridge on the committed build of the game, without a page.
 *
 * Mutants (each red): nothing is put back; put back although the player imported the content; put back at every normal entry;
 * the tasks' own numbers are not put back; the game keeps the name of the content; the saved run is not loaded.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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
const POOL = 100, SAVE = 'incrementalGameSave_substrate';
const own = (id) => ({ jta_dataset: { ...structuredClone(DATASET), dataset_id: id } });

let win, sim, build, slots, asBuilt, start, runs;
const say = (name, data) => { host.handlers.get(name)(data); win.pauseGameLoop(); };
/** Another world is loaded, and its first zone entered. */
const world = (content = {}, before = () => {}) => {
    say('stateManager:rulesLoaded', {});
    say('gameState:regionChanged', { newRegion: 'Menu' });
    before();
    say('jta:loadRegion', { region_id: 'Room', world: { jtaZone: 0, manaEnabled: true, exits: [], ...content } });
};
const give = (itemType, count) => say('crossSubstrate:itemGranted', { to: 'jta', from: 'maze', itemType, count });
const bag = () => Object.fromEntries(win.getFullState().items.filter((i) => i.count).map((i) => [win.getAllItems().find((x) => x.type === i.type).name, i.count]));
/** All the game's tables, with the texts it makes. */
const tables = () => JSON.stringify([build.skills, build.perks, build.items, build.prestige, build.zones, sim.ECONOMY, sim.SKILL_ROLES, sim.PRESTIGE_DATA, sim.EFFECTS].map((m) => ({ ...m })),
    (key, v) => (v instanceof Map ? [...v] : typeof v === 'function' ? (/^get_/.test(key) && v.length === 0 ? v() : 'function') : v));

beforeAll(async () => {
    vi.useFakeTimers();
    const at = (name) => new URL(`../journey-to-ascension/build/${name}`, import.meta.url).href;
    ({ win, sim } = await loadJtaEnv(at));
    slots = new Map();
    globalThis.localStorage = { getItem: (k) => slots.get(k) ?? null, setItem: (k, v) => slots.set(k, v), removeItem: (k) => slots.delete(k) };
    win.resumeGameLoop = () => {};
    win.isGameLoopPaused = () => false;
    build = {};
    for (const [name, file] of Object.entries({ game: 'game', skills: 'skills', perks: 'perks', items: 'items', prestige: 'prestige_upgrades', zones: 'zones' })) build[name] = await import(/* @vite-ignore */ at(`${file}.js`));
    win.setManagedMode(true); // as the bridge does; a text depends on it
    asBuilt = tables();
    await import('./bridge.js');
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(0);
    say('jtaSubstrateWrapper:initialState', { currentMana: POOL, maxMana: POOL, loopResetCount: 0, energyBonusSync: true });
    start = build.game.GAMESTATE.constructor.prototype.start;
    build.game.GAMESTATE.constructor.prototype.start = function () { runs += 1; return start.call(this); };
});
afterAll(() => { win.pauseGameLoop(); vi.useRealTimers(); });
beforeEach(() => {
    if (win.getLoadedDatasetId() !== null) world();
    slots.clear();
    win.initializeHeadless();
    runs = 0;
});

describe('normal content after a world with its own', () => {
    it.each([['one', ['A']], ['two different ones', ['A', 'B']], ['there and back again', ['A', null, 'A']]])('%s: every table is as the game was built, and the tasks are the normal ones', (_, visits) => {
        world();
        const tasks = win.getFullState().tasks.map((t) => t.name);
        for (const id of visits) {
            world(id ? own(id) : {});
            expect(win.getLoadedDatasetId()).toBe(id);
            if (id) expect(win.getFullState().tasks[0].name).not.toBe(tasks[0]);
        }
        world();
        expect(win.getLoadedDatasetId()).toBe(null);
        expect(tables()).toBe(asBuilt);
        expect(win.getFullState().tasks.map((t) => t.name)).toEqual(tasks);
    });
    it('the normal save: the visit does not touch it, and the run goes on from it', () => {
        world({}, () => { slots.clear(); });
        win.grantItem('Food', 7);
        win.saveGame();
        const saved = slots.get(SAVE);
        world(own('A'));
        win.grantItem(DATASET.items[0].name, 2);
        win.saveGame();
        expect([...slots.keys()].sort()).toEqual([SAVE, `${SAVE}__A`]);
        expect(slots.get(SAVE)).toBe(saved);
        world({}, () => { expect(slots.get(SAVE)).toBe(saved); });
        expect(slots.get(SAVE)).toBe(saved);
        expect(bag()).toEqual({ Food: 7 });
    });
    it('a world\'s own costs, written into the normal tasks before, do not come back', () => {
        const id = build.zones.ZONES[0].tasks[0].id;
        world({ task_patches: [{ id, cost_multiplier: 777 }] });
        expect(tables()).not.toBe(asBuilt);
        world(own('A'));
        world();
        expect(tables()).toBe(asBuilt);
    });
    it('a gift that waits for the entry is there once, and not in the content before it', () => {
        world(own('A'));
        world({}, () => { give('Food', 3); expect(bag()).toEqual({}); });
        expect(bag()).toEqual({ Food: 3 });
        world();
        expect(bag()).toEqual({ Food: 3 });
    });
    it('normal after normal: the game is not started again', () => {
        world();
        const run = build.game.GAMESTATE;
        world();
        expect([build.game.GAMESTATE === run, runs]).toEqual([true, 0]);
    });
    it.each([['in a normal world', []], ['after a world\'s own content', ['A']]])('imported by hand %s: it stays, at an entry and in the next normal world', (_, visits) => {
        for (const id of visits) world(own(id));
        expect(win.loadGameData(own('by hand').jta_dataset).ok).toBe(true);
        runs = 0;
        world();
        world();
        expect([win.getLoadedDatasetId(), runs]).toEqual(['by hand', 0]);
        world(own('A2')); // so that the next test finds the normal content
    });
});
