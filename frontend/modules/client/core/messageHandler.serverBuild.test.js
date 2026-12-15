/**
 * Unit tests for building a slot's rules from server data at connect time.
 *
 * ⚖ Rulings (2026-10-30): when no preset matches the room and the game is
 * Metamath (picked, the room's only game, or the loaded rules' game at another
 * seed), the client connects, then on Connected: scout → wait for
 * LocationInfo → build → ONE loadRules → apply the runtime state (Connected,
 * then the ReceivedItems/RoomUpdate held meanwhile). The player sees console
 * lines only. On failure the client stays connected and applies the held
 * packets against the rules already loaded.
 */

import { getSlotRulesPending, setSlotRulesPending } from '../../commonUI/rulesPendingNotice.js';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { answerGets } from './fixtures/answerGets.js';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { buildSelectedPlayerInfo } from '../../stateManager/selectedPlayerInfo.js';

const connectionMock = vi.hoisted(() => ({
  isConnected: vi.fn(() => true),
  send: vi.fn(() => true),
  getPassword: vi.fn(() => null),
}));
vi.mock('./apClient.js', () => ({ default: connectionMock }));

const calls = vi.hoisted(() => []);
const stateManagerMock = vi.hoisted(() => ({
  staticData: null,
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

import { GROUPS_TIMEOUT_MS, MessageHandler } from './messageHandler.js';

const HERE = dirname(fileURLToPath(import.meta.url));
// Player 1 (Mathy, Metamath 2p2e4, entrance mode 3) of a Metamath + APQuest room.
const FIXTURE = JSON.parse(
  readFileSync(
    join(HERE, '..', '..', 'proofShared', 'fixtures', 'metamathRulesBuilder', 'mode3_2p2e4_with_apquest_P1.json'),
    'utf8'
  )
);

const SEED = '62126080856822086120';

// What the server knows about that room, recovered from the exporter's file.
const placements = Object.values(FIXTURE.regions['1'])
  .flatMap((region) => region.locations)
  .filter((location) => location.id !== null);
const metamathItems = Object.fromEntries(
  Object.values(FIXTURE.items['1'])
    .filter((item) => /^Statement \d+$/.test(item.name))
    .map((item) => [item.name, item.id])
);
const apquestItems = { Sword: 2, 'Health Upgrade': 5, 'Confetti Cannon': 6 };
const DATA_PACKAGE = {
  games: {
    Metamath: {
      item_name_to_id: metamathItems,
      location_name_to_id: Object.fromEntries(placements.map((l) => [l.name, l.id])),
    },
    APQuest: { item_name_to_id: apquestItems, location_name_to_id: {} },
  },
};
const itemIdOf = (item) => (item.player === 1 ? metamathItems[item.name] : apquestItems[item.name]);
const LOCATION_INFO = {
  cmd: 'LocationInfo',
  locations: placements.map((l) => ({
    item: itemIdOf(l.item),
    location: l.id,
    player: l.item.player,
    flags: { progression: 1, useful: 2, trap: 4 }[FIXTURE.items['1'][l.item.name].classification] ?? 0,
  })),
};

function connected(slotData = FIXTURE.world['1'].slot_data) {
  return {
    cmd: 'Connected',
    slot: 1,
    team: 0,
    players: [
      { team: 0, slot: 1, alias: 'Mathy', name: 'Mathy' },
      { team: 0, slot: 2, alias: 'Questy', name: 'Questy' },
    ],
    missing_locations: placements.map((l) => l.id),
    checked_locations: [],
    slot_data: slotData,
    slot_info: {
      1: { name: 'Mathy', game: 'Metamath', type: 1, group_members: [] },
      2: { name: 'Questy', game: 'APQuest', type: 1, group_members: [] },
    },
  };
}

// The start inventory (location -2) and one item sent by player 2.
const RECEIVED_ITEMS = {
  cmd: 'ReceivedItems',
  index: 0,
  items: [
    { item: metamathItems['Statement 1'], location: -2, player: 0, flags: 1 },
    { item: metamathItems['Statement 3'], location: 1, player: 2, flags: 1 },
  ],
};

function makeBus({ answerLoads = true } = {}) {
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
      if (event === 'files:jsonLoaded' && answerLoads) {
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
// The item-groups Get (the build's): the client-status watch's Get at every Connected
// (messageHandler.serverGoalStatus.test.js) is not one.
const groupGets = () => sent('Get').filter((f) => !f.keys.every((k) => k.startsWith('_read_client_status_')));
const consoleLines = (bus) =>
  bus.published.filter((p) => p.event === 'ui:printToConsole').map((p) => p.data.message);

describe('MessageHandler: rules built from server data', () => {
  let handler;
  let bus;

  beforeEach(() => {
    connectionMock.send.mockClear();
    answerGets(connectionMock, () => handler);
    calls.length = 0;
    stateManagerMock.staticData = { game_name: 'Adventure', playerId: '1', world: { 1: { game: 'Adventure' } } };
    // No preset_files.json match: the lookup fails, as for an unknown seed.
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'debug').mockImplementation(() => {});
    handler = new MessageHandler();
    bus = makeBus();
    handler.setEventBus(bus);
    handler._requestDataPackage = vi.fn();
    handler.clientSlotName = 'Mathy';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function connectAndLogIn(slotData) {
    handler.processMessage({ cmd: 'RoomInfo', games: ['Archipelago', 'Metamath'], seed_name: SEED, version: { major: 0, minor: 6, build: 8 } });
    handler.processMessage({ cmd: 'DataPackage', data: DATA_PACKAGE });
    await flush();
    // The server sends Connected and ReceivedItems in one batch.
    handler.processMessage(connected(slotData));
    handler.processMessage(RECEIVED_ITEMS);
    await flush();
  }

  it("connects as the room's only game and holds the runtime state until the rules load", async () => {
    await connectAndLogIn();

    expect(sent('Connect')[0]).toMatchObject({ game: 'Metamath', name: 'Mathy' });
    expect(sent('LocationScouts')[0].locations).toHaveLength(placements.length);
    // Nothing applied against the old (Adventure) rules
    expect(calls).toEqual([]);

    handler.processMessage(LOCATION_INFO);
    await flush(10);

    const kinds = calls.map(([kind]) => kind);
    expect(kinds).toEqual(['files:jsonLoaded', 'applyRuntimeStateData', 'applyRuntimeStateData']);
    const load = calls[0][1];
    expect(load.selectedPlayerId).toBe(1);
    expect(load.sourceName).toBe(`server:${SEED}:P1`);
    expect(load.playerInfo).toEqual({ playerId: '1', playerName: 'Mathy' });
    // The ONE load is the exporter-equivalent document
    expect(load.jsonData.regions).toEqual(FIXTURE.regions);
    expect(load.jsonData.items).toEqual(FIXTURE.items);
    expect(load.jsonData.seed_name).toBe(SEED);
    expect(load.jsonData.archipelago_version).toBe('0.6.8');
    expect(bus.published.filter((p) => p.event === 'files:jsonLoaded')).toHaveLength(1);
    // game:connected comes after the load, for the panels of the new rules
    const order = bus.published.map((p) => p.event);
    expect(order.indexOf('game:connected')).toBeGreaterThan(order.indexOf('files:jsonLoaded'));
    expect(order.lastIndexOf('game:locationsScouted')).toBeGreaterThan(order.indexOf('stateManager:rulesLoaded'));
    // ⚖ The plain rule: Connected re-adds only the ID-less starting items from the built rules,
    // and ReceivedItems index 0 REPLACES the inventory with the server's items.
    expect(calls[1][1]).toMatchObject({ startingItemsFromServer: true });
    expect(calls[2][1]).toMatchObject({ resetInventory: true, startingItemsFromServer: true, rederiveIdlessLocations: true });
    expect(calls[2][1].receivedItemsForProcessing.map((d) => d.itemName)).toEqual(['Statement 1', 'Statement 3']);
    expect(consoleLines(bus).some((m) => /Built Metamath rules for 2p2e4 \(10 statements, entrance mode 3\)/.test(m))).toBe(true);
    expect(sent('LocationScouts')).toHaveLength(1);
  });

  it('stays connected and applies the held packets when the build fails', async () => {
    await connectAndLogIn({ theorem: '2p2e4' }); // no proof_structure
    handler.processMessage(LOCATION_INFO);
    await flush(10);

    expect(bus.published.filter((p) => p.event === 'files:jsonLoaded')).toHaveLength(0);
    expect(calls.map(([kind]) => kind)).toEqual(['applyRuntimeStateData', 'applyRuntimeStateData']);
    expect(consoleLines(bus).some((m) => /Could not build Metamath rules .*proof_structure.*Staying connected/.test(m))).toBe(true);
    expect(handler._serverBuild).toBe(null);
  });

  it('gives up waiting for LocationInfo after 30 s and stays connected', async () => {
    vi.useFakeTimers();
    try {
      handler.processMessage({ cmd: 'RoomInfo', games: ['Metamath'], seed_name: SEED });
      handler.processMessage({ cmd: 'DataPackage', data: DATA_PACKAGE });
      await vi.runOnlyPendingTimersAsync();
      handler.processMessage(connected());
      await vi.advanceTimersByTimeAsync(30_000);
    } finally {
      vi.useRealTimers();
    }
    await flush(10);
    expect(consoleLines(bus).some((m) => /no LocationInfo within 30 s/.test(m))).toBe(true);
    expect(calls.map(([kind]) => kind)).toEqual(['applyRuntimeStateData']);
  });

  it('rebuilds when the loaded Metamath rules are for another seed', async () => {
    stateManagerMock.staticData = {
      game_name: 'Metamath',
      seed_name: '14089154938208861744',
      playerId: '1',
      world: { 1: { game: 'Metamath' } },
    };
    handler.processMessage({ cmd: 'RoomInfo', games: ['Archipelago', 'Metamath', 'APQuest'], seed_name: SEED });
    await flush();
    expect(sent('Connect')[0]).toMatchObject({ game: 'Metamath' });
    expect(handler._serverBuild?.game).toBe('Metamath');
  });

  it('uses loaded Metamath rules of the same seed as they are', async () => {
    stateManagerMock.staticData = { game_name: 'Metamath', seed_name: SEED, playerId: '1', world: { 1: { game: 'Metamath' } } };
    handler.processMessage({ cmd: 'RoomInfo', games: ['Metamath'], seed_name: SEED });
    await flush();
    expect(sent('Connect')[0]).toMatchObject({ game: 'Metamath' });
    expect(handler._serverBuild).toBe(null);
  });

  it('does not build for a game without a builder', async () => {
    handler.processMessage({ cmd: 'RoomInfo', games: ['APQuest'], seed_name: SEED });
    await flush();
    expect(sent('Connect')[0]).toMatchObject({ game: 'APQuest' });
    // Not a build: with no rules that fit, the overlay path's wait for rules (sdc-no-preset-refusal).
    expect(handler._serverBuild?.mode).toBe('overlay');
    expect(handler._serverBuild?.local).toBe(null);
  });

  it('a picked Metamath in a multi-game room means build', async () => {
    handler.chosenGame = 'Metamath';
    handler.processMessage({ cmd: 'RoomInfo', games: ['Metamath', 'APQuest'], seed_name: SEED });
    await flush();
    expect(sent('Connect')[0]).toMatchObject({ game: 'Metamath' });
    expect(handler._serverBuild?.game).toBe('Metamath');
  });

  it('without a build, Connected and ReceivedItems are handled at once, as before', async () => {
    // Usable rules (Metamath at this seed): the pre-existing Connected path.
    stateManagerMock.staticData = { game_name: 'Metamath', seed_name: SEED, playerId: '1', world: { 1: { game: 'Metamath' } } };
    handler.processMessage({ cmd: 'RoomInfo', games: ['Metamath'], seed_name: SEED });
    handler.processMessage({ cmd: 'DataPackage', data: DATA_PACKAGE });
    await flush();
    handler.processMessage(connected());
    handler.processMessage(RECEIVED_ITEMS);
    await flush(10);

    expect(handler._serverBuild).toBe(null);
    expect(bus.published.filter((p) => p.event === 'files:jsonLoaded')).toHaveLength(0);
    expect(calls.map(([kind]) => kind)).toEqual(['applyRuntimeStateData', 'applyRuntimeStateData']);
    expect(sent('LocationScouts')).toHaveLength(1);
    // The rules loaded before Connect: no groups are asked for (static data is never patched after load).
    expect(groupGets()).toEqual([]);
    // LocationInfo is only recorded: no build, no second scout, no load
    handler.processMessage(LOCATION_INFO);
    await flush(10);
    expect(bus.published.filter((p) => p.event === 'files:jsonLoaded')).toHaveLength(0);
    expect(handler.getScoutedLocations()).toHaveLength(placements.length);

    // An incremental ReceivedItems (index > 0) still ADDS, in one worker batch, as before the plain rule.
    calls.length = 0;
    stateManagerMock.beginBatchUpdate.mockClear();
    stateManagerMock.commitBatchUpdate.mockClear();
    handler.processMessage({
      cmd: 'ReceivedItems',
      index: 2,
      items: [{ item: metamathItems['Statement 4'], location: 2, player: 2, flags: 1 }],
    });
    await flush(10);
    expect(calls).toEqual([['addItemToInventory', 'Statement 4']]);
    expect(stateManagerMock.beginBatchUpdate).toHaveBeenCalledTimes(1);
    expect(stateManagerMock.commitBatchUpdate).toHaveBeenCalledTimes(1);
  });

  // ---- sdc-server-item-groups: the server's item groups (data storage) ----------------------------
  const GROUPS_KEY = '_read_item_name_groups_Metamath';
  const statements = Object.keys(metamathItems);
  const odd = statements.filter((name) => Number(name.split(' ')[1]) % 2 === 1);

  it("a builder world takes the server's groups; the disagreement is ONE console line", async () => {
    answerGets(connectionMock, () => handler, (key) =>
      key === GROUPS_KEY ? { Everything: statements, Statements: statements, Odd: odd } : null
    );
    await connectAndLogIn();
    expect(groupGets()).toEqual([{ cmd: 'Get', keys: [GROUPS_KEY] }]);
    handler.processMessage(LOCATION_INFO);
    await flush(10);

    const load = calls.find(([kind]) => kind === 'files:jsonLoaded')[1];
    expect(load.jsonData.item_groups).toEqual({ 1: ['Everything', 'Odd', 'Statements'] });
    const items = load.jsonData.items['1'];
    expect(items['Statement 1'].groups).toEqual(['Everything', 'Odd', 'Statements']);
    expect(items['Statement 2'].groups).toEqual(['Everything', 'Statements']);
    // The server has no say over an event's groups, nor over another game's item placed here.
    for (const item of Object.values(items)) {
      if (item.event || !(item.name in metamathItems)) expect(item.groups).toEqual(FIXTURE.items['1'][item.name].groups);
    }
    const differ = consoleLines(bus).filter((m) => /item groups differ/.test(m));
    expect(differ).toHaveLength(1);
    expect(differ[0]).toMatch(/only on the server: Odd/);
    expect(differ[0]).toMatch(/50 item\(s\) in other groups/);
    expect(differ[0]).toMatch(/using the server's/);
  });

  it("server groups equal to the builder's: no console line, the document unchanged", async () => {
    answerGets(connectionMock, () => handler, (key) =>
      key === GROUPS_KEY ? { Everything: statements, Statements: statements } : null
    );
    await connectAndLogIn();
    handler.processMessage(LOCATION_INFO);
    await flush(10);
    const load = calls.find(([kind]) => kind === 'files:jsonLoaded')[1];
    expect(load.jsonData.items).toEqual(FIXTURE.items);
    expect(load.jsonData.item_groups).toEqual(FIXTURE.item_groups);
    expect(consoleLines(bus).filter((m) => /item groups/.test(m))).toEqual([]);
  });

  it("a missing key (null, an old server): the builder's groups and ONE line", async () => {
    await connectAndLogIn(); // answerGets' default answer is null
    handler.processMessage(LOCATION_INFO);
    await flush(10);
    const load = calls.find(([kind]) => kind === 'files:jsonLoaded')[1];
    expect(load.jsonData.item_groups).toEqual(FIXTURE.item_groups);
    expect(load.jsonData.items).toEqual(FIXTURE.items);
    const lines = consoleLines(bus).filter((m) => /item groups/.test(m));
    expect(lines).toEqual(["The server did not send Metamath's item groups (the server has no such key); using the rules' own."]);
  });

  it('no answer at all: the build goes on after 10 s with its own groups (the connect does not hang)', async () => {
    connectionMock.send.mockImplementation(() => true); // a server that never answers Get
    vi.useFakeTimers();
    try {
      handler.processMessage({ cmd: 'RoomInfo', games: ['Metamath'], seed_name: SEED });
      handler.processMessage({ cmd: 'DataPackage', data: DATA_PACKAGE });
      await vi.advanceTimersByTimeAsync(0);
      handler.processMessage(connected());
      handler.processMessage(LOCATION_INFO);
      await vi.advanceTimersByTimeAsync(100);
      expect(calls).toEqual([]); // waiting for the groups
      await vi.advanceTimersByTimeAsync(GROUPS_TIMEOUT_MS);
      expect(calls.map(([kind]) => kind)).toEqual(['files:jsonLoaded', 'applyRuntimeStateData']);
      expect(calls[0][1].jsonData.item_groups).toEqual(FIXTURE.item_groups);
      expect(consoleLines(bus).filter((m) => /item groups/.test(m))).toEqual([
        "The server did not send Metamath's item groups (no answer within 10 s); using the rules' own.",
      ]);
      // A late answer changes nothing.
      handler.processMessage({ cmd: 'Retrieved', keys: { [GROUPS_KEY]: { Everything: [] } } });
      await vi.advanceTimersByTimeAsync(100);
      expect(bus.published.filter((p) => p.event === 'files:jsonLoaded')).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('the groups answering BEFORE the scouts: the build still waits for LocationInfo', async () => {
    answerGets(connectionMock, () => handler, (key) =>
      key === GROUPS_KEY ? { Everything: statements, Statements: statements, Odd: odd } : null
    );
    await connectAndLogIn();
    expect(calls).toEqual([]);
    handler.processMessage(LOCATION_INFO);
    await flush(10);
    const load = calls.find(([kind]) => kind === 'files:jsonLoaded')[1];
    expect(load.jsonData.item_groups['1']).toContain('Odd');
  });

  it('a disconnect abandons the build', async () => {
    handler.processMessage({ cmd: 'RoomInfo', games: ['Metamath'], seed_name: SEED });
    await flush();
    handler.processMessage(connected());
    bus.publish('connection:close');
    expect(handler._serverBuild).toBe(null);
  });

  // sdc-waiting-screen item 1: the panels' waiting flag follows the build (commonUI/rulesPendingNotice.js).
  describe("the panels' waiting flag (sdc-waiting-screen)", () => {
    const events = () => bus.published.map((p) => p.event).filter((e) => e.startsWith('client:slotRulesPending'));
    afterEach(() => setSlotRulesPending(null));

    it('a builder build: set (kind builder) at RoomInfo; cleared only AFTER the built rules loaded', async () => {
      handler.processMessage({ cmd: 'RoomInfo', games: ['Archipelago', 'Metamath'], seed_name: SEED, version: { major: 0, minor: 6, build: 8 } });
      await flush();
      expect(getSlotRulesPending()).toEqual({ game: 'Metamath', kind: 'builder' });
      expect(bus.published.find((p) => p.event === 'client:slotRulesPending').data).toEqual({ game: 'Metamath', kind: 'builder' });
      handler.processMessage({ cmd: 'DataPackage', data: DATA_PACKAGE });
      await flush();
      handler.processMessage(connected());
      handler.processMessage(RECEIVED_ITEMS);
      await flush();
      expect(getSlotRulesPending()).not.toBe(null);
      handler.processMessage(LOCATION_INFO);
      await flush(10);
      expect(getSlotRulesPending()).toBe(null);
      expect(events()).toEqual(['client:slotRulesPending', 'client:slotRulesPendingCleared']);
      const order = bus.published.map((p) => p.event);
      expect(order.indexOf('client:slotRulesPendingCleared')).toBeGreaterThan(order.indexOf('stateManager:rulesLoaded'));
    });

    it('a failed build clears it (the client stays connected with the rules loaded)', async () => {
      await connectAndLogIn({ theorem: '2p2e4' }); // no proof_structure
      expect(getSlotRulesPending()).not.toBe(null);
      handler.processMessage(LOCATION_INFO);
      await flush(10);
      expect(getSlotRulesPending()).toBe(null);
      expect(events().at(-1)).toBe('client:slotRulesPendingCleared');
    });

    it('a disconnect (the cancel) clears it', async () => {
      handler.processMessage({ cmd: 'RoomInfo', games: ['Metamath'], seed_name: SEED });
      await flush();
      handler.processMessage(connected());
      expect(getSlotRulesPending()).not.toBe(null);
      bus.publish('connection:close');
      expect(getSlotRulesPending()).toBe(null);
      expect(events()).toEqual(['client:slotRulesPending', 'client:slotRulesPendingCleared']);
    });

    // sdc-waiting-screen-3 (d): a socket reopen is followed at once by a RoomInfo, so it carries the state as
    // 'lookup' (was: cleared it). With nothing pending it does nothing.
    it('a socket reopen (connection:open, the reconnect) carries it as lookup; with nothing pending, no event', async () => {
      handler.processMessage({ cmd: 'RoomInfo', games: ['Metamath'], seed_name: SEED });
      await flush();
      bus.publish('connection:open');
      expect(getSlotRulesPending()).toEqual({ game: null, kind: 'lookup' });
      bus.publish('connection:close');
      expect(getSlotRulesPending()).toBe(null);
      bus.publish('connection:open');
      expect(getSlotRulesPending()).toBe(null);
      expect(events()).toEqual(['client:slotRulesPending', 'client:slotRulesPending', 'client:slotRulesPendingCleared']);
    });
  });
});

describe('MessageHandler: DepGraph rules built from server data', () => {
  // Player 1 (DG, DepGraph tech_tree, entrance mode 3, starting nodes 1 5 8) of a DepGraph + APQuest room.
  const DG = JSON.parse(
    readFileSync(
      join(HERE, '..', '..', 'proofShared', 'fixtures', 'depgraphRulesBuilder', 'mode3_with_apquest_P1.json'),
      'utf8'
    )
  );
  const dgPlacements = Object.values(DG.regions['1'])
    .flatMap((region) => region.locations)
    .filter((location) => location.id !== null);
  const dgItems = Object.fromEntries(
    Object.values(DG.items['1'])
      .filter((item) => /^Node \d+$/.test(item.name))
      .map((item) => [item.name, item.id])
  );
  const questItems = { Key: 1, 'Health Upgrade': 5 };

  let handler;
  let bus;

  beforeEach(() => {
    connectionMock.send.mockClear();
    answerGets(connectionMock, () => handler);
    calls.length = 0;
    stateManagerMock.staticData = { game_name: 'Adventure', playerId: '1', world: { 1: { game: 'Adventure' } } };
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })));
    for (const method of ['warn', 'error', 'log', 'debug']) vi.spyOn(console, method).mockImplementation(() => {});
    handler = new MessageHandler();
    bus = makeBus();
    handler.setEventBus(bus);
    handler._requestDataPackage = vi.fn();
    handler.clientSlotName = 'DG';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('a picked DepGraph in a multi-game room builds and loads the exporter-equivalent rules once', async () => {
    handler.chosenGame = 'DepGraph';
    handler.processMessage({
      cmd: 'RoomInfo',
      games: ['Archipelago', 'APQuest', 'DepGraph'],
      seed_name: DG.seed_name,
      version: { major: 0, minor: 6, build: 8 },
    });
    handler.processMessage({
      cmd: 'DataPackage',
      data: {
        games: {
          DepGraph: {
            item_name_to_id: dgItems,
            location_name_to_id: Object.fromEntries(dgPlacements.map((l) => [l.name, l.id])),
          },
          APQuest: { item_name_to_id: questItems, location_name_to_id: {} },
        },
      },
    });
    await flush();
    handler.processMessage({
      cmd: 'Connected',
      slot: 1,
      team: 0,
      players: [
        { team: 0, slot: 1, alias: 'DG', name: 'DG' },
        { team: 0, slot: 2, alias: 'Quester', name: 'Quester' },
      ],
      missing_locations: dgPlacements.map((l) => l.id),
      checked_locations: [],
      slot_data: DG.world['1'].slot_data,
      slot_info: {
        1: { name: 'DG', game: 'DepGraph', type: 1, group_members: [] },
        2: { name: 'Quester', game: 'APQuest', type: 1, group_members: [] },
      },
    });
    await flush();
    expect(sent('Connect')[0]).toMatchObject({ game: 'DepGraph', name: 'DG' });
    expect(calls).toEqual([]);

    handler.processMessage({
      cmd: 'LocationInfo',
      locations: dgPlacements.map((l) => ({
        item: l.item.player === 1 ? dgItems[l.item.name] : questItems[l.item.name],
        location: l.id,
        player: l.item.player,
        flags: { progression: 1, useful: 2, trap: 4 }[DG.items['1'][l.item.name].classification] ?? 0,
      })),
    });
    await flush(10);

    expect(bus.published.filter((p) => p.event === 'files:jsonLoaded')).toHaveLength(1);
    const load = calls.find(([kind]) => kind === 'files:jsonLoaded')[1];
    expect(load.jsonData.game_name).toBe('DepGraph');
    expect(load.jsonData.regions).toEqual(DG.regions);
    expect(load.jsonData.items).toEqual(DG.items);
    expect(load.jsonData.starting_items).toEqual(DG.starting_items);
    expect(consoleLines(bus).some((m) => /Built DepGraph rules for tech_tree \(\d+ nodes, entrance mode 3\)/.test(m))).toBe(true);
  });
  it('a DepGraph build at SLOT 2 loads with selectedPlayerInfo.playerId 2 (the slot-2 defect)', async () => {
    const dgNames = Object.keys(dgItems);
    const SERVER_DG = { Everything: dgNames, Nodes: dgNames, Slot2Only: ['Node 1'] };
    answerGets(connectionMock, () => handler, (key) => (key === '_read_item_name_groups_DepGraph' ? SERVER_DG : null));
    handler.chosenGame = 'DepGraph';
    handler.processMessage({
      cmd: 'RoomInfo',
      games: ['Archipelago', 'APQuest', 'DepGraph'],
      seed_name: DG.seed_name,
      version: { major: 0, minor: 6, build: 8 },
    });
    handler.processMessage({
      cmd: 'DataPackage',
      data: {
        games: {
          DepGraph: {
            item_name_to_id: dgItems,
            location_name_to_id: Object.fromEntries(dgPlacements.map((l) => [l.name, l.id])),
          },
          APQuest: { item_name_to_id: questItems, location_name_to_id: {} },
        },
      },
    });
    await flush();
    // The same room with the slots swapped: DG is player 2.
    handler.processMessage({
      cmd: 'Connected',
      slot: 2,
      team: 0,
      players: [
        { team: 0, slot: 1, alias: 'Quester', name: 'Quester' },
        { team: 0, slot: 2, alias: 'DG', name: 'DG' },
      ],
      missing_locations: dgPlacements.map((l) => l.id),
      checked_locations: [],
      slot_data: DG.world['1'].slot_data,
      slot_info: {
        1: { name: 'Quester', game: 'APQuest', type: 1, group_members: [] },
        2: { name: 'DG', game: 'DepGraph', type: 1, group_members: [] },
      },
    });
    await flush();
    handler.processMessage({
      cmd: 'LocationInfo',
      locations: dgPlacements.map((l) => ({
        item: l.item.player === 1 ? dgItems[l.item.name] : questItems[l.item.name],
        location: l.id,
        player: l.item.player === 1 ? 2 : 1,
        flags: { progression: 1, useful: 2, trap: 4 }[DG.items['1'][l.item.name].classification] ?? 0,
      })),
    });
    await flush(10);

    const load = calls.find(([kind]) => kind === 'files:jsonLoaded')[1];
    expect(load.selectedPlayerId).toBe(2);
    expect(load.sourceName).toBe(`server:${DG.seed_name}:P2`);
    expect(load.playerInfo).toEqual({ playerId: '2', playerName: 'DG' });
    expect(buildSelectedPlayerInfo(load)).toEqual({ playerId: '2', playerName: 'DG' });
    expect(Object.keys(load.jsonData.regions)).toEqual(['2']);
    // The groups asked for are the SLOT's game's, and land under the slot (never player 1).
    expect(groupGets()).toEqual([{ cmd: 'Get', keys: ['_read_item_name_groups_DepGraph'] }]);
    expect(Object.keys(load.jsonData.item_groups)).toEqual(['2']);
    expect(load.jsonData.item_groups['2']).toEqual(Object.keys(SERVER_DG).sort());
    expect(load.jsonData.items['2']['Node 1'].groups).toContain('Slot2Only');
  });
});

describe('MessageHandler: APCalc rules built from server data', () => {
  // Player 1 (Calc, APCalc 8 spheres) of an APCalc + APQuest room.
  const AC = JSON.parse(
    gunzipSync(
      readFileSync(join(HERE, '..', '..', 'apcalc', 'fixtures', 'apcalcRulesBuilder', 'with_apquest_P1.json.gz'))
    ).toString('utf8')
  );
  const acPlacements = Object.values(AC.regions['1'])
    .flatMap((region) => region.locations)
    .filter((location) => location.id !== null);
  const acItems = Object.fromEntries(
    Object.values(AC.items['1'])
      .filter((item) => item.groups.includes('Everything'))
      .map((item) => [item.name, item.id])
  );
  const questItems = Object.fromEntries(
    Object.values(AC.items['1'])
      .filter((item) => item.id !== null && !item.groups.includes('Everything'))
      .map((item) => [item.name, item.id])
  );

  let handler;
  let bus;

  beforeEach(() => {
    connectionMock.send.mockClear();
    answerGets(connectionMock, () => handler);
    calls.length = 0;
    stateManagerMock.staticData = { game_name: 'Adventure', playerId: '1', world: { 1: { game: 'Adventure' } } };
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })));
    for (const method of ['warn', 'error', 'log', 'debug']) vi.spyOn(console, method).mockImplementation(() => {});
    handler = new MessageHandler();
    bus = makeBus();
    handler.setEventBus(bus);
    handler._requestDataPackage = vi.fn();
    handler.clientSlotName = 'Calc';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('a picked APCalc in a multi-game room builds and loads the exporter-equivalent rules once', async () => {
    handler.chosenGame = 'APCalc';
    handler.processMessage({
      cmd: 'RoomInfo',
      games: ['Archipelago', 'APCalc', 'APQuest'],
      seed_name: AC.seed_name,
      version: { major: 0, minor: 6, build: 8 },
    });
    handler.processMessage({
      cmd: 'DataPackage',
      data: {
        games: {
          APCalc: {
            item_name_to_id: acItems,
            location_name_to_id: Object.fromEntries(acPlacements.map((l) => [l.name, l.id])),
          },
          APQuest: { item_name_to_id: questItems, location_name_to_id: {} },
        },
      },
    });
    await flush();
    handler.processMessage({
      cmd: 'Connected',
      slot: 1,
      team: 0,
      players: [
        { team: 0, slot: 1, alias: 'Calc', name: 'Calc' },
        { team: 0, slot: 2, alias: 'Quester', name: 'Quester' },
      ],
      missing_locations: acPlacements.map((l) => l.id),
      checked_locations: [],
      slot_data: AC.world['1'].slot_data,
      slot_info: {
        1: { name: 'Calc', game: 'APCalc', type: 1, group_members: [] },
        2: { name: 'Quester', game: 'APQuest', type: 1, group_members: [] },
      },
    });
    await flush();
    expect(sent('Connect')[0]).toMatchObject({ game: 'APCalc', name: 'Calc' });
    expect(calls).toEqual([]);

    handler.processMessage({
      cmd: 'LocationInfo',
      locations: acPlacements.map((l) => ({
        item: l.item.player === 1 ? acItems[l.item.name] : questItems[l.item.name],
        location: l.id,
        player: l.item.player,
        flags: { progression: 1, useful: 2, trap: 4 }[AC.items['1'][l.item.name].classification] ?? 0,
      })),
    });
    await flush(10);

    expect(bus.published.filter((p) => p.event === 'files:jsonLoaded')).toHaveLength(1);
    const load = calls.find(([kind]) => kind === 'files:jsonLoaded')[1];
    expect(load.jsonData.game_name).toBe('APCalc');
    expect(load.jsonData.regions).toEqual(AC.regions);
    expect(load.jsonData.items).toEqual(AC.items);
    expect(load.jsonData.starting_items).toEqual(AC.starting_items);
    const nodes = Object.keys(AC.world['1'].slot_data.nodes).length;
    expect(consoleLines(bus).some((m) => m.includes(`Built APCalc rules (${nodes} nodes, 8 spheres) and loaded them.`))).toBe(true);
  });
});
