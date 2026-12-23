/**
 * rules-er-layout-to-client — a room whose staircases are shuffled is played with its own layout, or refused by name; it
 * is never played with the original one (`roomEntranceLayout.js`, the layout checks of `messageHandler.js`).
 *
 * The rooms are made from the committed Seedling Playthrough: what its package sends, and the layout in the shape
 * `_entrance_shuffle.py` writes (that side: test/test_seedling_staircase_shuffle.py).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { answerGets } from './fixtures/answerGets.js';

const connectionMock = vi.hoisted(() => ({
    isConnected: vi.fn(() => true), send: vi.fn(() => true), getPassword: vi.fn(() => null), serverAddress: 'ws://localhost:38281',
}));
vi.mock('./apClient.js', () => ({ default: connectionMock }));
const stateManagerMock = vi.hoisted(() => ({
    staticData: null,
    rawPayload: null,
    getStaticData: vi.fn(() => stateManagerMock.staticData),
    getGameName: vi.fn(() => stateManagerMock.staticData?.game_name ?? null),
    getLatestStateSnapshot: () => null,
    applyRuntimeStateData: vi.fn(),
    beginBatchUpdate: vi.fn(async () => {}),
    commitBatchUpdate: vi.fn(async () => {}),
    addItemToInventory: vi.fn(async () => {}),
}));
vi.mock('../../stateManager/index.js', () => ({
    stateManagerProxySingleton: stateManagerMock, getLastRawJsonData: () => stateManagerMock.rawPayload ?? null,
}));
vi.mock('./storage.js', () => ({ default: { getItem: () => null, setItem: () => {}, initialize: () => {} } }));

import { MessageHandler } from './messageHandler.js';
import { ENTRANCE_LAYOUT_FORMAT, ENTRANCE_LAYOUT_KEY, readRoomLayout, shuffledThings } from './roomEntranceLayout.js';
import { slotDataWithoutRules } from './localRulesOverlay.js';
import { hasLayout, layOutEntrances } from '../../procgenCore/entranceLayout.js';
import { getSlotRulesPending, rulesPendingText, setSlotRulesPending } from '../../commonUI/rulesPendingNotice.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const readJson = (...p) => JSON.parse(readFileSync(join(ROOT, ...p), 'utf8'));
const PRESET_INDEX = readJson('frontend', 'presets', 'preset_files.json');
const GAME = 'Seedling Playthrough';
const ENVELOPE = readJson('worlds', 'seedling_playthrough', '_worldgen_rules.json');
const AP1 = readJson('frontend', 'presets', 'seedling_playthrough', 'AP_1', 'AP_1_rules.json');
const ROOM_SEED = '01043188731678011336';

const EFFECT = ENVELOPE.doc.world['1'].option_effects.find((e) => e.kind === 'entrance_shuffle');
/** The pool's downs joined to its ups `by` further on, in the shape the room sends. */
function layoutBy(by) {
    const [downs, ups] = Object.keys(EFFECT.target_groups).map((g) => EFFECT.exits.filter((e) => e.group === g).map((e) => e.exit));
    const er = Object.fromEntries([...EFFECT.exits, ...EFFECT.fixed].map((e) => [e.exit, {
        group: e.group, type: 'two_way', reverse: e.reverse, shuffle: EFFECT.exits.includes(e) }]));
    return { format: ENTRANCE_LAYOUT_FORMAT, option: EFFECT.option, er, entrance_randomization: {
        algorithm: 'ger', coupled: true, target_group_lookup: EFFECT.target_groups, source: { ...EFFECT.source, option: EFFECT.option },
        placements: downs.flatMap((d, i) => { const u = ups[(i + by) % ups.length]; return [{ exit: d, target: u }, { exit: u, target: d }]; }) } };
}
const LAYOUT = layoutBy(3);
const laidOut = (doc, told) => layOutEntrances(doc, '1', { er: told.er, block: told.entrance_randomization });
const SERVED = laidOut(ENVELOPE.doc, LAYOUT);
SERVED.world['1'].options[EFFECT.option] = true;
const FULL = { [ENTRANCE_LAYOUT_KEY]: LAYOUT, worldgen_rules: { ...ENVELOPE, doc: SERVED } };
const OVER_CAP = { [ENTRANCE_LAYOUT_KEY]: LAYOUT, worldgen_rules_omitted: { size_kb: 430, cap_kb: 100, reason: 'over_cap' } };
/** What a package made before the layout was sent says (its text: worlds/seedling_playthrough at that time). */
const OLDER = { worldgen_rules_omitted: { reason: "shuffle_staircases is on, and this world's rules file has the entrances unshuffled" } };

const locations = Object.values(AP1.regions['1']).flatMap((r) => r.locations ?? []).filter((l) => l.id !== null && l.id !== undefined);
const itemIds = Object.fromEntries(Object.values(AP1.items['1']).filter((i) => i.id !== null && i.id !== undefined).map((i) => [i.name, i.id]));
const DATA_PACKAGE = { games: { [GAME]: { item_name_to_id: itemIds, location_name_to_id: Object.fromEntries(locations.map((l) => [l.name, l.id])) } } };
const LOCATION_INFO = { cmd: 'LocationInfo', locations: locations.map((l) => ({ item: itemIds[l.item?.name] ?? Object.values(itemIds)[0], location: l.id, player: 1, flags: 1 })) };
const connected = (slotData) => ({
    cmd: 'Connected', slot: 1, team: 0, players: [{ team: 0, slot: 1, alias: 'Player1', name: 'Player1' }],
    missing_locations: locations.map((l) => l.id), checked_locations: [], slot_data: slotData,
    slot_info: { 1: { name: 'Player1', game: GAME, type: 1, group_members: [] } },
});

let handler;
let bus;
function makeBus() {
    const subscribers = new Map();
    const published = [];
    const self = {
        published,
        subscribe: (event, cb) => {
            if (!subscribers.has(event)) subscribers.set(event, new Set());
            subscribers.get(event).add(cb);
            return () => subscribers.get(event)?.delete(cb);
        },
        publish: (event, data) => {
            published.push({ event, data });
            for (const cb of [...(subscribers.get(event) ?? [])]) cb(data);
            if (event === 'files:jsonLoaded') setTimeout(() => self.publish('stateManager:rulesLoaded', { source: data.sourceName }), 0);
        },
    };
    return self;
}
const flush = async (n = 12) => { for (let i = 0; i < n; i += 1) await new Promise((r) => { setTimeout(r, 0); }); };
const lines = () => bus.published.filter((p) => p.event === 'ui:printToConsole').map((p) => p.data.message);
const loads = () => bus.published.filter((p) => p.event === 'files:jsonLoaded').map((p) => p.data.jsonData);

const ADVENTURE = { game_name: 'Adventure', world: { 1: { game: 'Adventure' } } };
/** The app as if `doc` were loaded. */
function holdRules(doc) {
    stateManagerMock.staticData = { game_name: doc.game_name, seed_name: doc.seed_name ?? null, playerId: '1', world: doc.world };
    stateManagerMock.rawPayload = doc === ADVENTURE ? null
        : { source: 'loaded.json', rawJsonData: structuredClone(doc), selectedPlayerInfo: { playerId: '1' } };
}

/** `loaded`: the rules in the state manager; `presets`: whether the committed ones can be fetched. */
async function join_(slotData, { loaded = null, presets = true, seed = ROOM_SEED } = {}) {
    vi.stubGlobal('fetch', vi.fn(async (url) => {
        const key = String(url);
        if (presets && key === './presets/preset_files.json') return { ok: true, json: async () => structuredClone(PRESET_INDEX) };
        const file = join(ROOT, 'frontend', key.replace(/^\.\//, ''));
        return presets && existsSync(file) ? { ok: true, json: async () => JSON.parse(readFileSync(file, 'utf8')) } : { ok: false, status: 404 };
    }));
    holdRules(loaded ?? ADVENTURE);
    bus = makeBus();
    handler = new MessageHandler();
    handler.setEventBus(bus);
    handler._requestDataPackage = vi.fn();
    handler.clientSlotName = 'Player1';
    answerGets(connectionMock, () => handler);
    handler.processMessage({ cmd: 'RoomInfo', games: ['Archipelago', GAME], seed_name: seed });
    handler.processMessage({ cmd: 'DataPackage', data: DATA_PACKAGE });
    await flush();
    handler.processMessage(connected(slotData));
    handler.processMessage({ cmd: 'ReceivedItems', index: 0, items: [] });
    await flush();
    handler.processMessage(LOCATION_INFO);
    await flush();
}

beforeEach(() => {
    connectionMock.send.mockClear();
    for (const m of ['warn', 'error', 'log', 'debug', 'info']) vi.spyOn(console, m).mockImplementation(() => {});
});
afterEach(() => { setSlotRulesPending(null); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const REFUSED = /^This Seedling Playthrough room can't be played here\. Its staircases are shuffled, and /;
/** Refused by name: nothing loaded, the packets held, and the panels say the sentence the console printed. */
function expectRefused(why) {
    expect(loads()).toEqual([]);
    const said = lines().filter((l) => REFUSED.test(l));
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(why);
    expect(getSlotRulesPending()).toMatchObject({ kind: 'refused', why: said[0] });
    expect(rulesPendingText()).toBe(said[0]);
    expect(stateManagerMock.applyRuntimeStateData).not.toHaveBeenCalled();
}
/** Played: one load, with the room's layout. */
function expectLaidOut(told = LAYOUT) {
    expect(loads()).toHaveLength(1);
    const [doc] = loads();
    expect(hasLayout(doc, '1', told.entrance_randomization)).toBe(true);
    const want = laidOut(ENVELOPE.doc, told);
    const door = (d) => Object.fromEntries(Object.entries(d.preset_sidecars['1']).map(([r, s]) => [r, s.playable_payload.exits]));
    expect(door(doc)).toEqual(door(want));
    const to = (d) => Object.values(d.regions['1']).flatMap((r) => r.exits.map((e) => [e.name, e.connected_region])).sort();
    expect(to(doc)).toEqual(to(want));
    expect(doc.world['1'].options.shuffle_staircases ?? true).toBe(true);
    expect(lines().filter((l) => REFUSED.test(l))).toEqual([]);
    expect(getSlotRulesPending()).toBeNull();
    return doc;
}

describe('a shuffled room', () => {
    beforeEach(() => stateManagerMock.applyRuntimeStateData.mockClear());

    it('that sends its rules is played with them', async () => {
        await join_(FULL);
        expectLaidOut();
    });
    it.each([['the producer\'s preset (AP_1)', AP1], ['the package\'s own rules', ENVELOPE.doc], ['rules shuffled for another seed', laidOut(AP1, layoutBy(7))]])(
        'over the cap, with %s loaded: those rules are laid out as the room\'s', async (_, loaded) => {
            await join_(OVER_CAP, { loaded });
            expectLaidOut();
            expect(lines().some((l) => /did send where the staircases lead/.test(l))).toBe(true);
        });
    it('over the cap, with nothing loaded: the committed preset is laid out', async () => {
        await join_(OVER_CAP);
        expectLaidOut();
    });
    it('over the cap, with no rules anywhere: the client asks for them, and lays out what the player loads', async () => {
        await join_(OVER_CAP, { presets: false });
        expect(loads()).toEqual([]);
        expect(getSlotRulesPending()).toMatchObject({ kind: 'wait' });
        holdRules(AP1);
        bus.publish('stateManager:rulesLoaded', { source: 'mine.json' });
        await flush();
        handler.processMessage(LOCATION_INFO);
        await flush();
        expectLaidOut();
    });
    it('does not keep unshuffled rules that carry its own seed', async () => {
        await join_(FULL, { loaded: { ...AP1, seed_name: ROOM_SEED } });
        expectLaidOut();
        expect(lines().some((l) => /don't lead where this room's do/.test(l))).toBe(true);
    });
    it('of an older package is refused, whatever rules are at hand', async () => {
        for (const loaded of [null, AP1, { ...AP1, seed_name: ROOM_SEED }]) {
            // eslint-disable-next-line no-await-in-loop
            await join_(OLDER, { loaded });
            expectRefused(/made with an older version of the world\. The host can generate it again/);
            setSlotRulesPending(null);
        }
    });
    it('whose layout this client can\'t read is refused', async () => {
        await join_({ ...FULL, [ENTRANCE_LAYOUT_KEY]: { ...LAYOUT, format: ENTRANCE_LAYOUT_FORMAT + 1 } });
        expectRefused(/in a way this client can't read .*Reload the page/);
        await join_({ ...FULL, [ENTRANCE_LAYOUT_KEY]: { format: ENTRANCE_LAYOUT_FORMAT, option: 'shuffle_staircases', er: {} } });
        expectRefused(/is damaged/);
    });
    it('over the cap, with rules whose doors can\'t be moved (a maze build of the game): refused', async () => {
        const maze = structuredClone(AP1);
        for (const s of Object.values(maze.preset_sidecars['1'])) for (const d of s.playable_payload.exits) { delete d.target_level; delete d.target_spawn; }
        await join_(OVER_CAP, { loaded: maze });
        expectRefused(/can't be changed to match \(the door ".+" doesn't say where it lands/);
    });
    it.each([['with its rules', FULL], ['over the cap', OVER_CAP]])('a client playing the committed maze build, %s: the maze is another game, so the room\'s layout is played', async (_, slotData) => {
        const maze = readJson('frontend', 'presets', 'seedling_playthrough_maze', 'AP_1', 'AP_1_rules.json');
        expect(maze.world['1'].game).not.toBe(GAME);
        await join_(slotData, { loaded: maze });
        expectLaidOut();
    });
    it('whose rules don\'t lead where its layout says is played from the local ones, laid out', async () => {
        await join_({ ...FULL, worldgen_rules: ENVELOPE }, { loaded: AP1 });
        expectLaidOut();
    });
});

describe('an unshuffled room', () => {
    it('is not played with rules shuffled for another seed', async () => {
        const other = laidOut(AP1, LAYOUT);
        await join_({ worldgen_rules_omitted: { size_kb: 430, cap_kb: 100, reason: 'over_cap' } }, { loaded: other });
        expect(loads().every((d) => !d.entrance_randomization)).toBe(true);
        expect(lines().some((l) => /staircases/.test(l))).toBe(true);
    });
    it('plays the rules it sends, as before', async () => {
        await join_({ worldgen_rules: ENVELOPE });
        expect(loads()).toHaveLength(1);
        expect(loads()[0]).not.toHaveProperty('entrance_randomization');
        expect(lines().some((l) => /staircases/.test(l))).toBe(false);
    });
});

describe('roomEntranceLayout', () => {
    it('reads the key and format the generator writes', () => {
        const py = readFileSync(join(ROOT, 'world_generator', 'ext_template', '_entrance_shuffle.py'), 'utf8');
        expect(/^LAYOUT_KEY = "(.+)"$/m.exec(py)[1]).toBe(ENTRANCE_LAYOUT_KEY);
        expect(Number(/^LAYOUT_FORMAT = (\d+)$/m.exec(py)[1])).toBe(ENTRANCE_LAYOUT_FORMAT);
    });
    it('says nothing of a room that says nothing', () => {
        for (const d of [undefined, null, {}, { worldgen_rules_omitted: { reason: 'over_cap', cap_kb: 0 } }]) expect(readRoomLayout(d)).toBeNull();
    });
    it('is not the world\'s slot_data', () => expect(slotDataWithoutRules({ ...FULL, mine: 1 })).toEqual({ mine: 1 }));
    it('names what is shuffled in the player\'s words', () => expect([shuffledThings('shuffle_big_doors'), shuffledThings(null)]).toEqual(['big doors', 'entrances']));
});
