/**
 * A perk another player sends to a world with content of its own (a dataset, a content set). Before the first room of the world is
 * entered the game doesn't know that content, so a grant fails there: it has to come at the entry. And the game is told the perk's
 * number in the world's document, not its name. The real bridge on the committed build of the game, without a page.
 *
 * Mutants (each red): a perk counts as handled before the first entry; the bridge asks by name; a name the document doesn't hold is
 * asked for anyway.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadJtaEnv } from '../jtaBalance/headlessGameEnv.js';
import { nodePackIo } from '../contentPacks/nodePackIo.js';
import './jtaSubstrateWrapperLibrary.js';
import { jtaContentDocument } from './jtaContentSet.js';

const host = vi.hoisted(() => ({ handlers: new Map(), inventory: {}, staticData: {} }));
vi.mock('../iframe-base/iframeClient.js', () => ({
    IframeClient: class {
        async connect() { return true; }
        subscribeEventBus(name, fn) { host.handlers.set(name, fn); }
        publishEventBus() {}
        publishEventDispatcher() {}
        notifyAppReady() {}
        getStaticData() { return host.staticData; }
        getStateSnapshot() { return { inventory: host.inventory }; }
        requestStaticData() {}
        requestStateSnapshot() {}
    },
}));

const RULES = new URL('../../presets/jta_dataset_test/AP_14089154938208861744/AP_14089154938208861744_rules.json', import.meta.url);
const generated = Object.values(JSON.parse(readFileSync(RULES, 'utf8')).preset_sidecars['1']).map((e) => e.playable_payload.jta_dataset).find(Boolean);
const musician = await jtaContentDocument({ content: ['street-musician'], mode: 'shuffledSpiral' }, nodePackIo());

let win, asked, taskDone;
const say = (name, data) => host.handlers.get(name)(data);
const enter = (jta_dataset, more = {}) => { say('jta:loadRegion', { region_id: 'Room', world: { jtaZone: 0, exits: [], jta_dataset, ...more } }); vi.advanceTimersByTime(150); };
const arrives = (...names) => { host.inventory = Object.fromEntries(names.map((n) => [n, 1])); say('stateManager:snapshotUpdated', {}); };
const held = () => win.getFullState().perks;
/** A perk whose name only this document knows. */
const slotOf = (doc) => doc.perks.findIndex((p) => p.name && !win.getAllPerkNames.includes(p.name));

beforeAll(async () => {
    vi.useFakeTimers();
    const every = globalThis.setInterval;
    globalThis.setInterval = (fn, ms, ...rest) => every(fn.name === 'gameLoop' ? () => {} : fn, Math.max(4, ms), ...rest);
    const buildUrl = (name) => new URL(`../journey-to-ascension/build/${name}`, import.meta.url).href;
    ({ win } = await loadJtaEnv(buildUrl));
    win.getAllPerkNames = (await import(buildUrl('perks.js'))).PERKS.map((p) => p.name);
    const slots = new Map();
    globalThis.localStorage = { getItem: (k) => slots.get(k) ?? null, setItem: (k, v) => slots.set(k, v), removeItem: (k) => slots.delete(k), clear: () => slots.clear() };
    const grant = win.grantPerk;
    win.grantPerk = (perk) => { asked.push(perk); return grant(perk); };
    asked = [];
    const register = win.setTaskCompletionCallback;
    win.setTaskCompletionCallback = (fn) => { taskDone = fn; return register(fn); };
    await import('./bridge.js');
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(0);
});
afterAll(() => { win.pauseGameLoop(); vi.useRealTimers(); });
beforeEach(() => {
    enter(undefined); say('gameState:regionChanged', { newRegion: 'Menu' }); // the game's normal content
    localStorage.clear(); host.inventory = {}; host.staticData = {}; asked = [];
    say('stateManager:rulesLoaded', {});
});

describe.each([['a generated dataset (jta_dataset_test)', () => generated], ['the street musician', () => musician]])('%s', (_name, docOf) => {
    it('a perk that arrived before the first entry is held after it', () => {
        const slot = slotOf(docOf());
        expect(slot).toBeGreaterThan(-1);
        arrives(docOf().perks[slot].name);
        expect(held()).not.toContain(slot);
        enter(docOf());
        expect(held()).toContain(slot);
    });
    it('one that arrives in the room is asked for once, by its number', () => {
        const slot = slotOf(docOf());
        enter(docOf());
        asked = [];
        arrives(docOf().perks[slot].name, 'JtA Filler', 'Victory');
        say('stateManager:snapshotUpdated', {});
        expect(asked).toEqual([slot]);
        expect(held()).toContain(slot);
    });
    it('the perk of the world\'s own location comes with its task, by its number; filler asks nothing', () => {
        const slot = slotOf(docOf());
        const item = (name) => ({ name, player: 1 });
        host.staticData = { playerId: 1, locationItems: new Map([['Room__1', item(docOf().perks[slot].name)], ['Room__2', item('JtA Filler')]]) };
        enter(docOf(), { ap_locations: { 1: 'Room__1', 2: 'Room__2' } });
        asked = [];
        taskDone({ id: 2 });
        expect(asked).toEqual([]);
        taskDone({ id: 1 });
        expect(asked).toEqual([slot]);
        expect(held()).toContain(slot);
    });
});
