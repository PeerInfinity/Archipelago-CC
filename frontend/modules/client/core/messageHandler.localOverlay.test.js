/**
 * The connect flow for a room of a GENERATED world whose rules.json the
 * player has (client/core/localRulesOverlay.js).
 *
 * ⚖ (user, 2026-11-05): the local file is the logic; the server's placements
 * and slot_data are laid over it after login, and ONE loadRules follows (the
 * same hold → scout → load → apply sequence as a build from server data).
 * Only documents with world_generator's marker option get this; any other
 * document connects as before. With no rules for the game anywhere, the client
 * connects and waits, logged in with the packets held, for the server's own
 * document or the player's (⚖ b1, 2026-11-06). The any-seed preset fallback is only for
 * games without a server-data builder.
 */

import { getSlotRulesPending, setSlotRulesPending } from '../../commonUI/rulesPendingNotice.js';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { answerGets } from './fixtures/answerGets.js';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSelectedPlayerInfo } from '../../stateManager/selectedPlayerInfo.js';

const connectionMock = vi.hoisted(() => ({
  isConnected: vi.fn(() => true),
  send: vi.fn(() => true),
  getPassword: vi.fn(() => null),
  serverAddress: 'ws://localhost:38281',
}));
vi.mock('./apClient.js', () => ({ default: connectionMock }));

const calls = vi.hoisted(() => []);
const stateManagerMock = vi.hoisted(() => ({
  staticData: null,
  rawPayload: null,
  getStaticData: vi.fn(() => stateManagerMock.staticData),
  getGameName: vi.fn(() => stateManagerMock.staticData?.game_name ?? null),
  getLatestStateSnapshot: () => null,
  applyRuntimeStateData: vi.fn((payload) => calls.push(['applyRuntimeStateData', payload])),
  beginBatchUpdate: vi.fn(async () => {}),
  commitBatchUpdate: vi.fn(async () => {}),
  addItemToInventory: vi.fn(async (name) => calls.push(['addItemToInventory', name])),
}));
vi.mock('../../stateManager/index.js', () => ({
  stateManagerProxySingleton: stateManagerMock,
  getLastRawJsonData: () => stateManagerMock.rawPayload ?? null,
}));

vi.mock('./storage.js', () => ({
  default: { getItem: () => null, setItem: () => {}, initialize: () => {} },
}));

import { MessageHandler } from './messageHandler.js';
import {
  overlayServerData,
  WORLDGEN_RULES_FORMAT,
  WORLDGEN_RULES_KEY,
  WORLDGEN_RULES_OMITTED_KEY,
} from './localRulesOverlay.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..', '..');
const readJson = (...parts) => JSON.parse(readFileSync(join(...parts), 'utf8'));
const LOCAL_PATH = './presets/cloudberry_sphere_worldgen/AP_14089154938208861744/AP_14089154938208861744_rules.json';
const LOCAL = readJson(ROOT, 'frontend', LOCAL_PATH);
// P2 (Berry) of an APQuest + Cloudberry Sphere WorldGen room, seed 5: the exporter's file.
const ROOM = readJson(HERE, 'fixtures', 'localRulesOverlay', 'cloudberry_sphere_with_apquest_seed5_P2_rules.json');
const GAME = 'Cloudberry Sphere WorldGen';
const SEED = ROOM.seed_name;

const locations = Object.values(ROOM.regions['2'])
  .flatMap((r) => r.locations)
  .filter((l) => l.id !== null);
const ownItemIds = Object.fromEntries(
  Object.values(ROOM.items['2']).filter((i) => i.id !== null && i.groups.length > 0).map((i) => [i.name, i.id])
);
const apquestIds = { 'Health Upgrade': 5, 'Confetti Cannon': 6, Clouds: 1 };
const DATA_PACKAGE = {
  games: {
    [GAME]: {
      item_name_to_id: ownItemIds,
      location_name_to_id: Object.fromEntries(locations.map((l) => [l.name, l.id])),
    },
    APQuest: { item_name_to_id: apquestIds, location_name_to_id: {} },
  },
};
const FLAGS = { progression: 1, useful: 2, trap: 4 };
const LOCATION_INFO = {
  cmd: 'LocationInfo',
  locations: locations.map((l) => ({
    item: l.item.player === 2 ? ownItemIds[l.item.name] : apquestIds[l.item.name],
    location: l.id,
    player: l.item.player,
    flags: FLAGS[ROOM.items['2'][l.item.name].classification] ?? 0,
  })),
};

function connected({ extraLocation = false } = {}) {
  return {
    cmd: 'Connected',
    slot: 2,
    team: 0,
    players: [
      { team: 0, slot: 1, alias: 'Questy', name: 'Questy' },
      { team: 0, slot: 2, alias: 'Berry', name: 'Berry' },
    ],
    missing_locations: [...locations.map((l) => l.id), ...(extraLocation ? [4242] : [])],
    checked_locations: [],
    slot_data: {},
    slot_info: {
      1: { name: 'Questy', game: 'APQuest', type: 1, group_members: [] },
      2: { name: 'Berry', game: GAME, type: 1, group_members: [] },
    },
  };
}

function makeBus() {
  const subscribers = new Map();
  const published = [];
  const bus = {
    published,
    subscribe: vi.fn((event, cb) => {
      if (!subscribers.has(event)) subscribers.set(event, new Set());
      subscribers.get(event).add(cb);
      return () => subscribers.get(event)?.delete(cb);
    }),
    publish: vi.fn((event, data) => {
      published.push({ event, data });
      if (event === 'files:jsonLoaded') calls.push(['files:jsonLoaded', data]);
      for (const cb of [...(subscribers.get(event) || [])]) cb(data);
      if (event === 'files:jsonLoaded') {
        setTimeout(() => bus.publish('stateManager:rulesLoaded', { source: data.sourceName }), 0);
      }
    }),
  };
  return bus;
}

const flush = async (n = 5) => {
  for (let i = 0; i < n; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};
const sent = (cmd) =>
  connectionMock.send.mock.calls.flatMap(([packets]) => packets).filter((packet) => packet?.cmd === cmd);
const consoleLines = (bus) =>
  bus.published.filter((p) => p.event === 'ui:printToConsole').map((p) => p.data.message);
const loads = (bus) => bus.published.filter((p) => p.event === 'files:jsonLoaded');

// sdc-server-item-groups: what a server answers for this game's groups, with one group the file lacks.
const GROUPS_KEY = `_read_item_name_groups_${GAME}`;
const SERVER_GROUPS = { Everything: Object.keys(ownItemIds), Blocks: ['Moving Blocks'] };
const answerWithGroups = (getHandler) =>
  answerGets(connectionMock, getHandler, (key) => (key === GROUPS_KEY ? structuredClone(SERVER_GROUPS) : null));
function expectServerGroups(doc, bus) {
  expect(Object.keys(doc.item_groups)).toEqual(['2']);
  expect(doc.item_groups['2']).toEqual(['Blocks', 'Everything']);
  expect(doc.items['2']['Moving Blocks'].groups).toEqual(['Blocks', 'Everything']);
  const differ = consoleLines(bus).filter((m) => /item groups differ/.test(m));
  expect(differ).toEqual([
    `The server's ${GAME} item groups differ from the rules' (group(s) only on the server: Blocks; ` +
      "1 item(s) in other groups: Moving Blocks); using the server's.",
  ]);
}

/** The app as if `doc` were loaded for `player` (static data + the raw payload). */
function loadInApp(doc, player = '1', source = 'userLoadedFile') {
  stateManagerMock.staticData = {
    game_name: doc.game_name,
    seed_name: doc.seed_name ?? null,
    playerId: player,
    world: doc.world,
  };
  stateManagerMock.rawPayload = { source, rawJsonData: doc, selectedPlayerInfo: { playerId: player } };
}

const PRESET_FILES = {
  cloudberry_sphere_worldgen: {
    name: GAME,
    folders: {
      AP_14089154938208861744: {
        seed: 1,
        games: [{ player: 1, name: 'Player1', game: GAME }],
        files: ['AP_14089154938208861744_rules.json'],
      },
    },
  },
  apquest: {
    name: 'APQuest',
    folders: {
      AP_14089154938208861744: {
        seed: 1,
        games: [{ player: 1, name: 'Player1', game: 'APQuest' }],
        files: ['AP_14089154938208861744_rules.json'],
      },
    },
  },
};

function stubFetch(files) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url) => {
      const key = String(url);
      if (!(key in files)) return { ok: false, status: 404 };
      return { ok: true, json: async () => structuredClone(files[key]) };
    })
  );
}

describe('MessageHandler: local generated-world rules + server placements', () => {
  let handler;
  let bus;

  beforeEach(() => {
    connectionMock.send.mockClear();
    answerGets(connectionMock, () => handler);
    calls.length = 0;
    stateManagerMock.staticData = { game_name: 'Adventure', playerId: '1', world: { 1: { game: 'Adventure' } } };
    stateManagerMock.rawPayload = null;
    stubFetch({});
    for (const m of ['warn', 'error', 'log', 'debug']) vi.spyOn(console, m).mockImplementation(() => {});
    handler = new MessageHandler();
    bus = makeBus();
    handler.setEventBus(bus);
    handler._requestDataPackage = vi.fn();
    handler.clientSlotName = 'Berry';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function roomInfoThenLogIn(connectedPacket = connected()) {
    handler.processMessage({ cmd: 'RoomInfo', games: ['Archipelago', 'APQuest', GAME], seed_name: SEED });
    handler.processMessage({ cmd: 'DataPackage', data: DATA_PACKAGE });
    await flush();
    handler.processMessage(connectedPacket);
    handler.processMessage({ cmd: 'ReceivedItems', index: 0, items: [] });
    await flush();
  }

  it('loaded seed-1 rules, a seed-5 room: ONE load of the local file with the server placements', async () => {
    loadInApp(LOCAL);
    await roomInfoThenLogIn();

    expect(sent('Connect')[0]).toMatchObject({ game: GAME, name: 'Berry' });
    expect(handler._serverBuild?.mode).toBe('overlay');
    expect(calls).toEqual([]); // held until the load
    handler.processMessage(LOCATION_INFO);
    await flush(10);

    expect(calls.map(([kind]) => kind)).toEqual(['files:jsonLoaded', 'applyRuntimeStateData', 'applyRuntimeStateData']);
    const load = calls[0][1];
    expect(load.selectedPlayerId).toBe(2);
    expect(load.sourceName).toBe(`server:${SEED}:P2`);
    // The slot travels with the name, and the stateManager's selectedPlayerInfo keeps it (slot 2+).
    expect(load.playerInfo).toEqual({ playerId: '2', playerName: 'Berry' });
    expect(buildSelectedPlayerInfo(load)).toEqual({ playerId: '2', playerName: 'Berry' });
    // The "slot-2 field": with the slot kept, the server-built load reads back as a loaded
    // generated world of the game (it was null when playerId was lost).
    const rawBefore = stateManagerMock.rawPayload;
    stateManagerMock.rawPayload = { source: load.sourceName, rawJsonData: load.jsonData, selectedPlayerInfo: buildSelectedPlayerInfo(load) };
    expect(handler._loadedGeneratedWorld(GAME)).toMatchObject({ player: '2', source: load.sourceName });
    stateManagerMock.rawPayload = { ...stateManagerMock.rawPayload, selectedPlayerInfo: { playerName: 'Berry' } };
    expect(handler._loadedGeneratedWorld(GAME)).toBe(null); // the old, name-only shape
    stateManagerMock.rawPayload = rawBefore;
    expect(load.jsonData.regions).toEqual(ROOM.regions);
    expect(load.jsonData.items).toEqual(ROOM.items);
    expect(load.jsonData.player_names).toEqual(ROOM.player_names);
    expect(load.jsonData.seed_name).toBe(SEED);
    expect(loads(bus)).toHaveLength(1);
    expect(consoleLines(bus).some((m) => /Loaded the local Cloudberry Sphere WorldGen rules with the server's placements \(4 locations/.test(m))).toBe(true);
    // No seed-mismatch warning: the overlay replaces it
    expect(consoleLines(bus).some((m) => /Warning: the server's seed/.test(m))).toBe(false);
  });

  // sdc-maze-cover-input (planning-11 (a)): the Maze Room stops a walk / a bot / a loops action when the waiting
  // state is SET, so a socket-drop reconnect of a room whose rules are ALREADY loaded must not set it.
  it('a socket-drop reconnect of the loaded room (same seed, same slot) never sets the waiting state', async () => {
    loadInApp(LOCAL);
    await roomInfoThenLogIn();
    handler.processMessage(LOCATION_INFO);
    await flush(10);
    const load = calls[0][1];
    expect(getSlotRulesPending()).toBe(null);
    // The app now holds the overlaid document for slot 2 (what files:jsonLoaded loads).
    loadInApp(load.jsonData, '2', load.sourceName);
    bus.published.length = 0;
    connectionMock.send.mockClear();
    bus.publish('connection:close', {});
    bus.publish('connection:open', {});
    await roomInfoThenLogIn();
    expect(getSlotRulesPending()).toBe(null);
    expect(bus.published.filter((p) => p.event === 'client:slotRulesPending')).toEqual([]);
    expect(handler._serverBuild).toBe(null);
    expect(sent('Connect')).toHaveLength(1);
    expect(loads(bus)).toHaveLength(0);
  });

  // CHANGED PIN (sdc-seedless-reconnect): this row was sdc-maze-cover-input's MEASURE "a seedless reconnect re-applies
  // the overlay (SETs the waiting state, kind overlay)". The same seedless room is now verified, not rebuilt.
  it('a socket-drop reconnect of the same SEEDLESS room keeps the loaded rules (no waiting state, no load)', async () => {
    loadInApp(LOCAL);
    const seedless = async () => {
      handler.processMessage({ cmd: 'RoomInfo', games: ['Archipelago', 'APQuest', GAME], seed_name: '' });
      handler.processMessage({ cmd: 'DataPackage', data: DATA_PACKAGE });
      await flush();
      handler.processMessage(connected());
      handler.processMessage({ cmd: 'ReceivedItems', index: 0, items: [] });
      await flush();
    };
    await seedless();
    handler.processMessage(LOCATION_INFO);
    await flush(10);
    const load = calls[0][1];
    expect(load.jsonData.seed_name).toBe('');
    loadInApp(load.jsonData, '2', load.sourceName);
    bus.published.length = 0;
    bus.publish('connection:close', {});
    bus.publish('connection:open', {});
    await seedless();
    handler.processMessage(LOCATION_INFO);
    await flush(10);
    expect(bus.published.filter((p) => p.event === 'client:slotRulesPending').map((p) => p.data.kind)).toEqual([]);
    expect(getSlotRulesPending()).toBe(null);
    expect(loads(bus)).toHaveLength(0);
    expect(handler._serverBuild).toBe(null);
    setSlotRulesPending(null);
  });

  it("the local file's groups give way to the server's (slot 2), with ONE console line", async () => {
    answerWithGroups(() => handler);
    loadInApp(LOCAL);
    await roomInfoThenLogIn();
    expect(sent('Get')).toEqual([{ cmd: 'Get', keys: [GROUPS_KEY] }]);
    handler.processMessage(LOCATION_INFO);
    await flush(10);
    expect(loads(bus)).toHaveLength(1);
    expectServerGroups(loads(bus)[0].data.jsonData, bus);
  });

  it("a room that isn't the file's world: console error, stays connected, no load", async () => {
    loadInApp(LOCAL);
    await roomInfoThenLogIn(connected({ extraLocation: true }));
    handler.processMessage({ ...LOCATION_INFO, locations: [...LOCATION_INFO.locations, { item: 1, location: 4242, player: 2, flags: 1 }] });
    await flush(10);

    expect(loads(bus)).toHaveLength(0);
    expect(calls.map(([kind]) => kind)).toEqual(['applyRuntimeStateData', 'applyRuntimeStateData']);
    expect(
      consoleLines(bus).some((m) =>
        /Could not use the local Cloudberry Sphere WorldGen rules for this room .*1 server location\(s\) are not in the file: 4242.*Staying connected/.test(m)
      )
    ).toBe(true);
    expect(handler._serverBuild).toBe(null);
  });

  it("rules of the room's own seed are used as they are", async () => {
    loadInApp({ ...LOCAL, seed_name: SEED });
    handler.processMessage({ cmd: 'RoomInfo', games: [GAME], seed_name: SEED });
    await flush();
    expect(sent('Connect')[0]).toMatchObject({ game: GAME });
    expect(handler._serverBuild).toBe(null);
  });

  it('seedless local rules are overlaid', async () => {
    const { seed_name: _, ...seedless } = LOCAL;
    loadInApp(seedless);
    handler.processMessage({ cmd: 'RoomInfo', games: [GAME], seed_name: SEED });
    await flush();
    expect(handler._serverBuild?.mode).toBe('overlay');
  });

  it('a document without the marker connects as before (the seed warning, no overlay)', async () => {
    const unmarked = structuredClone(LOCAL);
    delete unmarked.world['1'].options.use_canonical_options;
    loadInApp(unmarked);
    handler.processMessage({ cmd: 'RoomInfo', games: [GAME], seed_name: SEED });
    await flush();
    expect(sent('Connect')[0]).toMatchObject({ game: GAME });
    expect(handler._serverBuild).toBe(null);
    expect(consoleLines(bus).some((m) => /Warning: the server's seed/.test(m))).toBe(true);
  });

  it("a picked game's committed preset at another seed is the local file", async () => {
    stubFetch({ './presets/preset_files.json': PRESET_FILES, [LOCAL_PATH]: LOCAL });
    handler.chosenGame = GAME;
    await roomInfoThenLogIn();
    expect(sent('Connect')[0]).toMatchObject({ game: GAME });
    expect(handler._serverBuild?.local?.source).toBe(LOCAL_PATH);
    handler.processMessage(LOCATION_INFO);
    await flush(10);
    expect(loads(bus)).toHaveLength(1);
    expect(loads(bus)[0].data.jsonData.regions).toEqual(ROOM.regions);
  });

  it("an unmarked committed preset of the picked game at another seed: the wait for rules, not the boot rules", async () => {
    stubFetch({ './presets/preset_files.json': PRESET_FILES, './presets/apquest/AP_14089154938208861744/AP_14089154938208861744_rules.json': readJson(ROOT, 'frontend', 'presets', 'apquest', 'AP_14089154938208861744', 'AP_14089154938208861744_rules.json') });
    handler.chosenGame = 'APQuest';
    handler.processMessage({ cmd: 'RoomInfo', games: ['APQuest', GAME], seed_name: SEED });
    await flush(10);
    expect(sent('Connect')[0]).toMatchObject({ game: 'APQuest' });
    // sdc-no-preset-refusal: overlay mode with no local doc (server doc or the wait).
    expect(handler._serverBuild?.mode).toBe('overlay');
    expect(handler._serverBuild?.local).toBe(null);
    expect(handler._serverBuild?.presetsAtOtherSeeds).toHaveLength(1);
  });

  it('no rules for the game anywhere: connects, then waits LOGGED IN (packets held) until they load (⚖ b1)', async () => {
    // A puzzle-like world of the room's slot: the seed-5 room's Cloudberry slot, renamed.
    const PUZZLE = GAME;
    stubFetch({ './presets/preset_files.json': { apquest: PRESET_FILES.apquest } });
    handler.chosenGame = PUZZLE;
    await roomInfoThenLogIn();

    // ⚖ b1: Connect is sent at once (the server may send the rules).
    expect(sent('Connect')[0]).toMatchObject({ game: PUZZLE });
    expect(handler._serverBuild?.mode).toBe('overlay');
    expect(handler._serverBuild?.local).toBe(null);
    handler.processMessage(LOCATION_INFO);
    await flush(10);

    // No document anywhere: the wait, logged in, with every packet held.
    expect(handler.getAwaitedRulesGame()).toBe(PUZZLE);
    expect(bus.published.some((p) => p.event === 'client:rulesNeeded' && p.data.game === PUZZLE)).toBe(true);
    expect(consoleLines(bus).some((m) => /did not send them.*logged in/.test(m))).toBe(true);
    expect(calls).toEqual([]);
    expect(handler.clientSlot).toBe(2);

    // Rules of another game load first: still waiting.
    bus.publish('stateManager:rulesLoaded', { source: 'presets' });
    await flush();
    expect(calls).toEqual([]);

    // The player loads the world's rules (a marked document): ONE overlay load, then the held packets.
    loadInApp(LOCAL, '1', 'userLoadedFile');
    bus.publish('stateManager:rulesLoaded', { source: 'userLoadedFile' });
    await flush(10);
    expect(calls.map(([kind]) => kind)).toEqual(['files:jsonLoaded', 'applyRuntimeStateData', 'applyRuntimeStateData']);
    expect(calls[0][1].jsonData.regions).toEqual(ROOM.regions);
    expect(handler.getAwaitedRulesGame()).toBe(null);
    expect(handler._serverBuild).toBe(null);
  });

  it('a wait for rules: an UNMARKED document of the game is used as it loaded (no overlay)', async () => {
    stubFetch({ './presets/preset_files.json': { apquest: PRESET_FILES.apquest } });
    handler.chosenGame = GAME;
    await roomInfoThenLogIn();
    handler.processMessage(LOCATION_INFO);
    await flush(10);
    expect(handler.getAwaitedRulesGame()).toBe(GAME);
    const unmarked = structuredClone(LOCAL);
    delete unmarked.world['1'].options.use_canonical_options;
    loadInApp(unmarked, '1', 'userLoadedFile');
    bus.publish('stateManager:rulesLoaded', { source: 'userLoadedFile' });
    await flush(10);
    expect(loads(bus)).toHaveLength(0);
    expect(calls.map(([kind]) => kind)).toEqual(['applyRuntimeStateData', 'applyRuntimeStateData']);
    expect(handler._serverBuild).toBe(null);
  });

  it('a game with a server-data builder never takes the any-seed preset path', async () => {
    stubFetch({ './presets/preset_files.json': PRESET_FILES });
    handler.chosenGame = 'Metamath';
    handler.processMessage({ cmd: 'RoomInfo', games: ['Metamath', 'APQuest'], seed_name: SEED });
    await flush(10);
    expect(sent('Connect')[0]).toMatchObject({ game: 'Metamath' });
    expect(handler._serverBuild?.mode).toBeUndefined();
    expect(handler.getAwaitedRulesGame()).toBe(null);
  });

  it('a new RoomInfo or a disconnect ends a wait for rules', async () => {
    stubFetch({ './presets/preset_files.json': { apquest: PRESET_FILES.apquest } });
    handler.chosenGame = GAME;
    await roomInfoThenLogIn();
    handler.processMessage(LOCATION_INFO);
    await flush(10);
    expect(handler.getAwaitedRulesGame()).toBe(GAME);
    bus.publish('connection:close');
    expect(handler.getAwaitedRulesGame()).toBe(null);
    expect(handler._serverBuild).toBe(null);
    loadInApp(LOCAL, '1', 'userLoadedFile');
    bus.publish('stateManager:rulesLoaded', { source: 'userLoadedFile' });
    await flush(10);
    expect(loads(bus)).toHaveLength(0);
  });

  // sdc-waiting-screen item 1: the panels' waiting flag follows the overlay and the wait (commonUI/rulesPendingNotice.js).
  describe("the panels' waiting flag (sdc-waiting-screen)", () => {
    const events = () => bus.published.filter((p) => p.event.startsWith('client:slotRulesPending'));
    afterEach(() => setSlotRulesPending(null));

    it('an overlay: set (kind overlay); cleared only after the overlaid rules loaded', async () => {
      loadInApp(LOCAL);
      await roomInfoThenLogIn();
      expect(getSlotRulesPending()).toEqual({ game: GAME, kind: 'overlay' });
      handler.processMessage(LOCATION_INFO);
      await flush(10);
      expect(getSlotRulesPending()).toBe(null);
      expect(events().map((p) => p.event)).toEqual(['client:slotRulesPending', 'client:slotRulesPendingCleared']);
      const order = bus.published.map((p) => p.event);
      expect(order.indexOf('client:slotRulesPendingCleared')).toBeGreaterThan(order.indexOf('stateManager:rulesLoaded'));
    });

    it("the wait: the kind becomes wait (republished); the player's load during the wait clears it", async () => {
      stubFetch({ './presets/preset_files.json': { apquest: PRESET_FILES.apquest } });
      handler.chosenGame = GAME;
      await roomInfoThenLogIn();
      expect(getSlotRulesPending()).toEqual({ game: GAME, kind: 'overlay' });
      handler.processMessage(LOCATION_INFO);
      await flush(10);
      expect(getSlotRulesPending()).toEqual({ game: GAME, kind: 'wait' });
      expect(events().map((p) => p.data)).toEqual([{ game: GAME, kind: 'overlay' }, { game: GAME, kind: 'wait' }]);
      // Rules of another game load first: still pending.
      bus.publish('stateManager:rulesLoaded', { source: 'presets' });
      await flush();
      expect(getSlotRulesPending()).toEqual({ game: GAME, kind: 'wait' });
      loadInApp(LOCAL, '1', 'userLoadedFile');
      bus.publish('stateManager:rulesLoaded', { source: 'userLoadedFile' });
      await flush(10);
      expect(getSlotRulesPending()).toBe(null);
      expect(events().at(-1).event).toBe('client:slotRulesPendingCleared');
    });

    it('the wait: an unmarked document loaded (useLoaded) clears it', async () => {
      stubFetch({ './presets/preset_files.json': { apquest: PRESET_FILES.apquest } });
      handler.chosenGame = GAME;
      await roomInfoThenLogIn();
      handler.processMessage(LOCATION_INFO);
      await flush(10);
      expect(getSlotRulesPending()?.kind).toBe('wait');
      const unmarked = structuredClone(LOCAL);
      delete unmarked.world['1'].options.use_canonical_options;
      loadInApp(unmarked, '1', 'userLoadedFile');
      bus.publish('stateManager:rulesLoaded', { source: 'userLoadedFile' });
      await flush(10);
      expect(getSlotRulesPending()).toBe(null);
    });

    // sdc-waiting-screen-3 (d): the RoomInfo no longer clears it; it is carried as 'lookup' until the new room's
    // own state replaces it, with no clear in between (was: cleared at the RoomInfo, so the panels flashed).
    it('the wait: a new RoomInfo (the reconnect) carries it as lookup, then the new room sets its own', async () => {
      stubFetch({ './presets/preset_files.json': { apquest: PRESET_FILES.apquest } });
      handler.chosenGame = GAME;
      await roomInfoThenLogIn();
      handler.processMessage(LOCATION_INFO);
      await flush(10);
      expect(getSlotRulesPending()?.kind).toBe('wait');
      handler.processMessage({ cmd: 'RoomInfo', games: ['Archipelago', 'APQuest', GAME], seed_name: SEED });
      expect(getSlotRulesPending()).toEqual({ game: null, kind: 'lookup' }); // the cancel, synchronously at RoomInfo
      expect(events().at(-1).event).toBe('client:slotRulesPending');
      await flush(10);
      expect(getSlotRulesPending()).toEqual({ game: GAME, kind: 'overlay' });
      expect(events().map((e) => e.event)).not.toContain('client:slotRulesPendingCleared');
    });

    it('the wait: a disconnect clears it', async () => {
      stubFetch({ './presets/preset_files.json': { apquest: PRESET_FILES.apquest } });
      handler.chosenGame = GAME;
      await roomInfoThenLogIn();
      handler.processMessage(LOCATION_INFO);
      await flush(10);
      bus.publish('connection:close', { requested: true });
      expect(getSlotRulesPending()).toBe(null);
    });
  });

  it('the loaded document equals overlayServerData of the local file', async () => {
    loadInApp(LOCAL);
    await roomInfoThenLogIn();
    handler.processMessage(LOCATION_INFO);
    await flush(10);
    const expected = overlayServerData(LOCAL, '1', {
      slot: 2,
      names: { 1: 'Questy', 2: 'Berry' },
      seedName: SEED,
      slotData: {},
      scouts: handler.getScoutedLocations(),
    });
    expect(loads(bus)[0].data.jsonData).toEqual(expected);
  });
});

/**
 * The rules a world_generator world SENDS (slot_data.worldgen_rules, sdc-embedded-rules E3).
 * ⚖ (the maintainer, 2026-11-06): server doc → local doc → wait; a refused server doc (format stamp, a retired
 * shape, the ID check) falls back to the local doc with a console line. Exact-seed rules of the SAME world are
 * kept; of another world, the room's doc wins (⚖ the maintainer 2026-12-08, superseding "exact preset first":
 * messageHandler.roomRulesFirst.test.js).
 */
describe('MessageHandler: the rules the server sends (worldgen_rules)', () => {
  let handler;
  let bus;
  // The package's own shipped envelope: what its fill_slot_data sends.
  const ENVELOPE = readJson(ROOT, 'worlds', 'cloudberry_sphere_worldgen', '_worldgen_rules.json');
  const withRules = (slotData) => ({ ...connected(), slot_data: slotData });

  beforeEach(() => {
    connectionMock.send.mockClear();
    answerGets(connectionMock, () => handler);
    calls.length = 0;
    stateManagerMock.staticData = { game_name: 'Adventure', playerId: '1', world: { 1: { game: 'Adventure' } } };
    stateManagerMock.rawPayload = null;
    stubFetch({ './presets/preset_files.json': { apquest: PRESET_FILES.apquest } });
    for (const m of ['warn', 'error', 'log', 'debug']) vi.spyOn(console, m).mockImplementation(() => {});
    handler = new MessageHandler();
    bus = makeBus();
    handler.setEventBus(bus);
    handler._requestDataPackage = vi.fn();
    handler.clientSlotName = 'Berry';
    handler.chosenGame = GAME;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function logInWith(packet) {
    handler.processMessage({ cmd: 'RoomInfo', games: ['Archipelago', 'APQuest', GAME], seed_name: SEED });
    handler.processMessage({ cmd: 'DataPackage', data: DATA_PACKAGE });
    await flush();
    handler.processMessage(packet);
    handler.processMessage({ cmd: 'ReceivedItems', index: 0, items: [] });
    await flush();
    handler.processMessage(LOCATION_INFO);
    await flush(10);
  }

  it('no local rules anywhere: the server doc is laid over and loaded ONCE; the room plays', async () => {
    await logInWith(withRules({ [WORLDGEN_RULES_KEY]: structuredClone(ENVELOPE) }));
    expect(sent('Connect')[0]).toMatchObject({ game: GAME, name: 'Berry' });
    expect(calls.map(([kind]) => kind)).toEqual(['files:jsonLoaded', 'applyRuntimeStateData', 'applyRuntimeStateData']);
    const doc = calls[0][1].jsonData;
    expect(buildSelectedPlayerInfo(calls[0][1])).toEqual({ playerId: '2', playerName: 'Berry' });
    // The room's placements (= the exporter's file at this seed), from a document that carried none.
    for (const [name, region] of Object.entries(ROOM.regions['2'])) {
      expect(doc.regions['2'][name].locations.map((l) => [l.name, l.id, l.item?.name, l.item?.player]))
        .toEqual(region.locations.map((l) => [l.name, l.id, l.item?.name, l.item?.player]));
    }
    expect(Object.keys(doc.items['2']).sort()).toEqual(Object.keys(ROOM.items['2']).sort());
    expect(doc.world['2'].game).toBe(GAME);
    expect(doc.world['2'].slot_data?.[WORLDGEN_RULES_KEY]).toBeUndefined();
    expect(consoleLines(bus).some((m) => /Loaded the server-sent Cloudberry Sphere WorldGen rules with the server's placements/.test(m))).toBe(true);
    expect(handler.getAwaitedRulesGame()).toBe(null);
  });

  it('a doc from the Upstream Rules Addon (source): ONE "Loaded the server-sent" line names it', async () => {
    await logInWith(withRules({ [WORLDGEN_RULES_KEY]: { ...structuredClone(ENVELOPE), source: 'upstream_rules_addon' } }));
    expect(loads(bus)).toHaveLength(1);
    const loaded = consoleLines(bus).filter((m) => /^Loaded the server-sent/.test(m));
    expect(loaded).toHaveLength(1);
    expect(loaded[0]).toMatch(
      /^Loaded the server-sent Cloudberry Sphere WorldGen rules \(from the host's Upstream Rules Addon\) with the server's placements/
    );
  });

  it('a doc without source (a world_generator package): no add-on in the line', async () => {
    await logInWith(withRules({ [WORLDGEN_RULES_KEY]: structuredClone(ENVELOPE) }));
    expect(consoleLines(bus).some((m) => /Upstream Rules Addon/.test(m))).toBe(false);
  });

  it("the server-sent doc's groups give way to the server's data storage groups", async () => {
    answerWithGroups(() => handler);
    await logInWith(withRules({ [WORLDGEN_RULES_KEY]: structuredClone(ENVELOPE) }));
    expect(loads(bus)).toHaveLength(1);
    expectServerGroups(loads(bus)[0].data.jsonData, bus);
  });

  it('the server doc wins over a loaded local doc (and equals overlayServerData of it)', async () => {
    loadInApp(LOCAL);
    handler.chosenGame = null;
    await logInWith(withRules({ [WORLDGEN_RULES_KEY]: structuredClone(ENVELOPE) }));
    expect(loads(bus)).toHaveLength(1);
    const expected = overlayServerData(ENVELOPE.doc, ENVELOPE.player, {
      slot: 2,
      names: { 1: 'Questy', 2: 'Berry' },
      seedName: SEED,
      slotData: { [WORLDGEN_RULES_KEY]: ENVELOPE },
      scouts: handler.getScoutedLocations(),
    });
    expect(loads(bus)[0].data.jsonData).toEqual(expected);
  });

  it('exact-seed rules of the SAME world still win: the server doc is not used', async () => {
    loadInApp({ ...LOCAL, seed_name: SEED });
    handler.chosenGame = null;
    await logInWith(withRules({ [WORLDGEN_RULES_KEY]: structuredClone(ENVELOPE) }));
    expect(loads(bus)).toHaveLength(0);
    expect(handler._serverBuild).toBe(null);
  });

  it.each([
    ['an older format', { ...ENVELOPE, format: WORLDGEN_RULES_FORMAT - 1 }, /built by an older world generator \(rules format 0/],
    ['a newer format', { ...ENVELOPE, format: WORLDGEN_RULES_FORMAT + 1 }, /built by a newer world generator/],
    ['a retired shape', { ...ENVELOPE, doc: { ...ENVELOPE.doc, is_canonical: true } }, /built by an older world generator \(rules\.json carries a document-level `is_canonical`/],
    ['a doc that is not this world', { ...ENVELOPE, doc: { ...ENVELOPE.doc, world: { 1: { ...ENVELOPE.doc.world['1'], game: 'Other' } } } }, /don't match this room/],
  ])('%s: refused by name, the local doc is used instead', async (_label, envelope, why) => {
    loadInApp(LOCAL);
    handler.chosenGame = null;
    await logInWith(withRules({ [WORLDGEN_RULES_KEY]: structuredClone(envelope) }));
    expect(consoleLines(bus).some((m) => /^Not using the rules the server sent/.test(m) && why.test(m))).toBe(true);
    expect(loads(bus)).toHaveLength(1);
    expect(consoleLines(bus).some((m) => /Loaded the local Cloudberry Sphere WorldGen rules/.test(m))).toBe(true);
    expect(loads(bus)[0].data.jsonData.regions).toEqual(ROOM.regions);
  });

  it('over the cap (worldgen_rules_omitted): says so, and uses the local doc', async () => {
    loadInApp(LOCAL);
    handler.chosenGame = null;
    await logInWith(withRules({ [WORLDGEN_RULES_OMITTED_KEY]: { size_kb: 9, cap_kb: 4, reason: 'over_cap' } }));
    expect(consoleLines(bus).some((m) => /did not send this world's rules \(9 KB, over the slot's rules_in_slot_data_max_kb of 4 KB\)/.test(m))).toBe(true);
    expect(loads(bus)).toHaveLength(1);
    expect(loads(bus)[0].data.jsonData.world['2'].slot_data).toBeUndefined();
  });

  it('a refused server doc with no local doc: the connected wait', async () => {
    await logInWith(withRules({ [WORLDGEN_RULES_KEY]: { ...ENVELOPE, format: 0 } }));
    expect(loads(bus)).toHaveLength(0);
    expect(calls).toEqual([]);
    expect(handler.getAwaitedRulesGame()).toBe(GAME);
  });
});
