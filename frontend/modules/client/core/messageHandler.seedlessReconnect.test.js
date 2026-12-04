/**
 * sdc-seedless-reconnect (design accepted by planning-11, 2026-12-03): a reconnect to the SAME seedless room keeps
 * the loaded rules. A seedless server (RoomInfo.seed_name "") has no seed to compare, so before this every reconnect
 * re-applied the overlay, which SET the waiting state; since sdc-maze-cover-input that also stops an in-flight walk,
 * bot leg or loops action. Now the client records the room when its rules load (seedlessRoom.js) and, on a reconnect
 * that matches the record at RoomInfo, logs in with the loaded rules, holds Connected + the runtime packets (no
 * flag), and compares slot_data, the location set and the scouted placements. Equal → applied, no load. Different
 * (or no LocationInfo within the scout bound) → the build today's path makes, with the Connected in hand.
 *
 * Measured live (the slice's evidence, signals.json): two multidatas of one generated world with the same options
 * send the same checksum, slot_data and location set; only the placements differ. Every signal is stable across a
 * server restart of one multidata.
 *
 * Mutants (each red, file restored and `cmp`-checked after): listed in the slice's evidence (mutants.txt).
 */
import { getSlotRulesPending, setSlotRulesPending } from '../../commonUI/rulesPendingNotice.js';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { answerGets } from './fixtures/answerGets.js';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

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
vi.mock('./storage.js', () => ({ default: { getItem: () => null, setItem: () => {}, initialize: () => {} } }));

import messageHandlerSingleton, { MessageHandler, handleUserLocationCheckForClient } from './messageHandler.js';
import { WORLDGEN_RULES_KEY } from './localRulesOverlay.js';
import {
  connectedMismatch,
  connectedSignals,
  digestOf,
  placementsDigest,
  roomInfoMismatch,
  stableJson,
} from './seedlessRoom.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..', '..');
const readJson = (...parts) => JSON.parse(readFileSync(join(...parts), 'utf8'));

// ── The overlay room: P2 (Berry) of an APQuest + Cloudberry Sphere WorldGen room (localOverlay's fixture). ──
const LOCAL = readJson(ROOT, 'frontend', 'presets', 'cloudberry_sphere_worldgen', 'AP_14089154938208861744', 'AP_14089154938208861744_rules.json');
const ROOM = readJson(HERE, 'fixtures', 'localRulesOverlay', 'cloudberry_sphere_with_apquest_seed5_P2_rules.json');
const GAME = 'Cloudberry Sphere WorldGen';
const ENVELOPE = readJson(ROOT, 'worlds', 'cloudberry_sphere_worldgen', '_worldgen_rules.json');
const locations = Object.values(ROOM.regions['2']).flatMap((r) => r.locations).filter((l) => l.id !== null);
const ownItemIds = Object.fromEntries(
  Object.values(ROOM.items['2']).filter((i) => i.id !== null && i.groups.length > 0).map((i) => [i.name, i.id])
);
const apquestIds = { 'Health Upgrade': 5, 'Confetti Cannon': 6, Clouds: 1 };
const DATA_PACKAGE = {
  games: {
    [GAME]: { item_name_to_id: ownItemIds, location_name_to_id: Object.fromEntries(locations.map((l) => [l.name, l.id])) },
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
// Another multidata of the same world and options: two of the other slot's items trade places (the live A → B shape).
const LOCATION_INFO_B = {
  cmd: 'LocationInfo',
  locations: LOCATION_INFO.locations.map((n) =>
    n.location === 1001 ? { ...n, item: apquestIds['Confetti Cannon'] } : n.location === 1002 ? { ...n, item: apquestIds['Health Upgrade'] } : n
  ),
};
const CHECKSUM = 'c0ffee';

function connected({ slotData = {}, dropLast = false, slotGame = GAME, extraLocation = false } = {}) {
  const ids = [...locations.map((l) => l.id), ...(extraLocation ? [4242] : [])];
  return {
    cmd: 'Connected',
    slot: 2,
    team: 0,
    players: [
      { team: 0, slot: 1, alias: 'Questy', name: 'Questy' },
      { team: 0, slot: 2, alias: 'Berry', name: 'Berry' },
    ],
    missing_locations: dropLast ? ids.slice(0, -1) : ids,
    checked_locations: [],
    slot_data: slotData,
    slot_info: {
      1: { name: 'Questy', game: 'APQuest', type: 1, group_members: [] },
      2: { name: 'Berry', game: slotGame, type: 1, group_members: [] },
    },
  };
}
const roomInfo = ({ checksum = CHECKSUM, seed = '' } = {}) => ({
  cmd: 'RoomInfo',
  games: ['Archipelago', 'APQuest', GAME],
  seed_name: seed,
  datapackage_checksums: { [GAME]: checksum, APQuest: 'aaa' },
});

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
        setTimeout(() => {
          // The app now holds the loaded document (what getLastRawJsonData returns), as the stateManager does.
          loadInApp(data.jsonData, String(data.selectedPlayerId), data.sourceName);
          bus.publish('stateManager:rulesLoaded', { source: data.sourceName });
        }, 0);
      }
    }),
  };
  return bus;
}

let fakeTimers = false;
const flush = async (n = 5) => {
  for (let i = 0; i < n; i++) {
    if (fakeTimers) await vi.advanceTimersByTimeAsync(0);
    else await new Promise((resolve) => setTimeout(resolve, 0));
  }
};
const sent = (cmd) => connectionMock.send.mock.calls.flatMap(([packets]) => packets).filter((p) => p?.cmd === cmd);
const loads = (bus) => bus.published.filter((p) => p.event === 'files:jsonLoaded');
const kinds = (bus) => bus.published.filter((p) => p.event === 'client:slotRulesPending').map((p) => p.data.kind);
const consoleLines = (bus) => bus.published.filter((p) => p.event === 'ui:printToConsole').map((p) => p.data.message);

/** The app as if `doc` were loaded for `player` (static data + the raw payload, the same object). */
function loadInApp(doc, player = '1', source = 'userLoadedFile') {
  stateManagerMock.staticData = {
    game_name: doc.game_name,
    seed_name: doc.seed_name ?? null,
    playerId: player,
    world: doc.world,
    player_names: doc.player_names,
  };
  stateManagerMock.rawPayload = { source, rawJsonData: doc, selectedPlayerInfo: { playerId: player } };
}

function freshSingleton(slotName = 'Berry') {
  // The exported check handler and the held-check replay use the singleton: reset it to a new handler's state.
  Object.assign(messageHandlerSingleton, new MessageHandler());
  const bus = makeBus();
  messageHandlerSingleton.setEventBus(bus);
  messageHandlerSingleton.setDispatcher({ publishToNextModule: vi.fn() });
  messageHandlerSingleton._requestDataPackage = vi.fn();
  messageHandlerSingleton.clientSlotName = slotName;
  return { handler: messageHandlerSingleton, bus };
}

describe('seedlessRoom.js (pure)', () => {
  const record = {
    serverAddress: 'ws://a', slotName: 'Berry', game: GAME, checksum: CHECKSUM,
    ...connectedSignals(connected()), placements: 'p', doc: LOCAL,
  };
  const at = (over = {}) => ({ roomInfo: roomInfo(), serverAddress: 'ws://a', slotName: 'Berry', chosenGame: null, loadedDoc: LOCAL, ...over });

  it('stableJson / digestOf: key order does not matter; values do', () => {
    expect(stableJson({ b: 1, a: [2, { d: 3, c: null }] })).toBe('{"a":[2,{"c":null,"d":3}],"b":1}');
    expect(digestOf({ a: 1, b: 2 })).toBe(digestOf({ b: 2, a: 1 }));
    expect(digestOf({ a: 1 })).not.toBe(digestOf({ a: 2 }));
  });
  it('placementsDigest: order-free; an item, a receiver or the flags changing changes it', () => {
    const s = [{ locationId: 2, itemId: 5, player: 1, flags: 1 }, { locationId: 1, itemId: 6, player: 2, flags: 0 }];
    expect(placementsDigest(s)).toBe(placementsDigest([...s].reverse()));
    for (const change of [{ itemId: 7 }, { player: 3 }, { flags: 2 }]) {
      expect(placementsDigest([{ ...s[0], ...change }, s[1]])).not.toBe(placementsDigest(s));
    }
  });
  it('roomInfoMismatch: the same room → null; each difference is named', () => {
    expect(roomInfoMismatch(record, at())).toBe(null);
    expect(roomInfoMismatch(record, at({ roomInfo: roomInfo({ seed: '123' }) }))).toBe('the server has a seed now');
    expect(roomInfoMismatch(record, at({ serverAddress: 'ws://b' }))).toBe('another server address');
    expect(roomInfoMismatch(record, at({ serverAddress: null }))).toBe('another server address');
    expect(roomInfoMismatch(record, at({ slotName: 'Questy' }))).toBe('another slot name');
    expect(roomInfoMismatch(record, at({ chosenGame: 'APQuest' }))).toBe('another game was chosen');
    expect(roomInfoMismatch(record, at({ roomInfo: { ...roomInfo(), games: ['APQuest'] } }))).toBe(`the room no longer lists ${GAME}`);
    expect(roomInfoMismatch(record, at({ roomInfo: roomInfo({ checksum: 'other' }) }))).toBe(`${GAME}'s DataPackage checksum differs`);
    expect(roomInfoMismatch(record, at({ loadedDoc: structuredClone(LOCAL) }))).toBe('other rules are loaded now');
    // No checksum on one side (an old server): not a difference.
    expect(roomInfoMismatch(record, at({ roomInfo: { ...roomInfo(), datapackage_checksums: {} } }))).toBe(null);
  });
  it('connectedMismatch: slot game, slot_data and location set', () => {
    expect(connectedMismatch(record, connected())).toBe(null);
    expect(connectedMismatch(record, connected({ slotGame: 'APQuest' }))).toBe('the slot plays APQuest now');
    expect(connectedMismatch(record, connected({ slotData: { a: 1 } }))).toBe('the slot data differs');
    expect(connectedMismatch(record, connected({ dropLast: true }))).toBe("the slot's locations differ");
  });
});

describe('MessageHandler: a reconnect to the same SEEDLESS room (overlay)', () => {
  let handler;
  let bus;

  beforeEach(() => {
    fakeTimers = false;
    connectionMock.send.mockClear();
    connectionMock.serverAddress = 'ws://localhost:38281';
    calls.length = 0;
    stateManagerMock.staticData = { game_name: 'Adventure', playerId: '1', world: { 1: { game: 'Adventure' } } };
    stateManagerMock.rawPayload = null;
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })));
    for (const m of ['warn', 'error', 'log', 'debug', 'info']) vi.spyOn(console, m).mockImplementation(() => {});
    ({ handler, bus } = freshSingleton());
    answerGets(connectionMock, () => handler);
  });

  afterEach(() => {
    if (fakeTimers) vi.useRealTimers();
    fakeTimers = false;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    setSlotRulesPending(null);
  });

  /** RoomInfo → DataPackage → Connected + ReceivedItems (one batch); LocationInfo when given. */
  async function connectTo({ info = roomInfo(), packet = connected(), locationInfo = LOCATION_INFO } = {}) {
    handler.processMessage(info);
    handler.processMessage({ cmd: 'DataPackage', data: DATA_PACKAGE });
    await flush();
    handler.processMessage(packet);
    handler.processMessage({ cmd: 'ReceivedItems', index: 0, items: [] });
    await flush();
    if (locationInfo) {
      handler.processMessage(locationInfo);
      await flush(10);
    }
  }
  /** The first connect: the local seed-1 file overlaid with the room's placements, loaded once (and recorded). */
  async function firstConnect(packet = connected()) {
    loadInApp(LOCAL);
    await connectTo({ packet });
    expect(loads(bus)).toHaveLength(1);
    expect(getSlotRulesPending()).toBe(null);
    expect(handler._seedlessRoom).toMatchObject({ game: GAME, slotName: 'Berry', checksum: CHECKSUM, mode: 'overlay' });
    expect(handler._seedlessRoom.doc).toBe(stateManagerMock.rawPayload.rawJsonData);
  }
  /** A socket drop: the server goes away and the client reconnects by itself. */
  function drop() {
    bus.published.length = 0;
    calls.length = 0;
    connectionMock.send.mockClear();
    bus.publish('connection:close', {});
    bus.publish('connection:open', {});
  }

  it('the same room: no waiting state, no load, ONE Connect; the held packets apply after the scouts match', async () => {
    await firstConnect();
    const doc = stateManagerMock.rawPayload.rawJsonData;
    drop();
    await connectTo({ locationInfo: null });
    expect(sent('Connect')).toEqual([expect.objectContaining({ cmd: 'Connect', game: GAME, name: 'Berry' })]);
    expect(sent('LocationScouts')).toHaveLength(1);
    expect(calls).toEqual([]); // Connected + ReceivedItems held until the scouts answer
    expect(handler._seedlessVerify?.connected?.slot).toBe(2);
    handler.processMessage(LOCATION_INFO);
    await flush(10);
    expect(kinds(bus)).toEqual([]);
    expect(getSlotRulesPending()).toBe(null);
    expect(loads(bus)).toHaveLength(0);
    expect(stateManagerMock.rawPayload.rawJsonData).toBe(doc);
    expect(calls.map(([k]) => k)).toEqual(['applyRuntimeStateData', 'applyRuntimeStateData']);
    expect(handler._seedlessVerify).toBe(null);
    expect(handler._seedlessRoom?.doc).toBe(doc); // kept for the next drop
    expect(consoleLines(bus)).toContain(`The same ${GAME} room as before; the loaded rules are kept.`);
    // …and again: a second drop is the same.
    drop();
    await connectTo();
    expect(kinds(bus)).toEqual([]);
    expect(loads(bus)).toHaveLength(0);
  });

  it('the placements differ (another multidata, the same world): SET, rescout, ONE load of the local file with them', async () => {
    await firstConnect();
    drop();
    await connectTo({ locationInfo: LOCATION_INFO_B });
    expect(kinds(bus)).toEqual(['overlay']);
    expect(consoleLines(bus).some((m) => /room changed since the rules loaded \(the item placements differ\)/.test(m))).toBe(true);
    expect(sent('LocationScouts')).toHaveLength(2);
    handler.processMessage(LOCATION_INFO_B);
    await flush(10);
    expect(loads(bus)).toHaveLength(1);
    // The Connected and the ReceivedItems held during the verify are applied after the rebuild's load.
    expect(calls.map(([k]) => k)).toEqual(['files:jsonLoaded', 'applyRuntimeStateData', 'applyRuntimeStateData']);
    const doc = loads(bus)[0].data.jsonData;
    const itemAt = (id) => Object.values(doc.regions['2']).flatMap((r) => r.locations).find((l) => l.id === id).item.name;
    expect([itemAt(1001), itemAt(1002)]).toEqual(['Confetti Cannon', 'Health Upgrade']);
    expect(getSlotRulesPending()).toBe(null);
    expect(handler._seedlessRoom?.doc).toBe(doc); // the new room is recorded
  });

  it('the slot_data differs: SET at Connected, then a load', async () => {
    await firstConnect();
    drop();
    await connectTo({ packet: connected({ slotData: { goal: 2 } }) });
    expect(kinds(bus)).toEqual(['overlay']);
    expect(consoleLines(bus).some((m) => /\(the slot data differs\)/.test(m))).toBe(true);
    expect(loads(bus)).toHaveLength(1);
  });

  it("the location set differs: SET at Connected (the rebuild checks the file against the room as today)", async () => {
    await firstConnect();
    drop();
    await connectTo({ packet: connected({ dropLast: true }), locationInfo: null });
    expect(kinds(bus)).toEqual(['overlay']);
    expect(handler._serverBuild?.mode).toBe('overlay');
    expect(handler._serverBuild?.local?.doc).toBe(LOCAL); // the recorded local file, not the overlaid copy
    expect(consoleLines(bus).some((m) => /\(the slot's locations differ\)/.test(m))).toBe(true);
  });

  it('a rebuild that fails (the file does not fit the changed room) leaves no record: the next reconnect is today\'s', async () => {
    await firstConnect();
    drop();
    await connectTo({
      packet: connected({ extraLocation: true }),
      locationInfo: { ...LOCATION_INFO, locations: [...LOCATION_INFO.locations, { item: 1, location: 4242, player: 2, flags: 1 }] },
    });
    expect(kinds(bus)).toEqual(['overlay']);
    expect(consoleLines(bus).some((m) => /Could not use the local .* rules for this room/.test(m))).toBe(true);
    expect(handler._seedlessRoom).toBe(null);
    drop();
    handler.processMessage(roomInfo());
    await flush();
    expect(handler._seedlessVerify).toBe(null);
  });

  it("the slot's game differs: SET at Connected", async () => {
    await firstConnect();
    drop();
    await connectTo({ packet: connected({ slotGame: 'APQuest' }), locationInfo: null });
    expect(kinds(bus)).toEqual(['overlay']);
  });

  it("the DataPackage checksum differs: today's path at RoomInfo (SET overlay, a reload)", async () => {
    await firstConnect();
    drop();
    await connectTo({ info: roomInfo({ checksum: 'new' }) });
    expect(kinds(bus)).toEqual(['overlay']);
    expect(handler._seedlessVerify).toBe(null);
  });

  it("other rules loaded since (the same file loaded again is another document): today's path", async () => {
    await firstConnect();
    loadInApp(structuredClone(LOCAL));
    drop();
    await connectTo();
    expect(kinds(bus)).toEqual(['overlay']);
    expect(loads(bus)).toHaveLength(1);
  });

  it('no LocationInfo within the scout bound (30 s): the verify gives up and rebuilds', async () => {
    await firstConnect();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    fakeTimers = true;
    drop();
    await connectTo({ locationInfo: null });
    expect(kinds(bus)).toEqual([]);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(kinds(bus)).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(kinds(bus)).toEqual(['overlay']);
    expect(consoleLines(bus).some((m) => /\(no LocationInfo within 30 s\)/.test(m))).toBe(true);
    expect(sent('LocationScouts')).toHaveLength(2);
    handler.processMessage(LOCATION_INFO);
    await flush(10);
    expect(loads(bus)).toHaveLength(1);
  });

  it('a game check in the verify window is held (no flag) and sent ONCE when the verify applies', async () => {
    await firstConnect();
    drop();
    handler.processMessage(roomInfo());
    handler.processMessage({ cmd: 'DataPackage', data: DATA_PACKAGE });
    await flush();
    const gameCheck = (name) => handleUserLocationCheckForClient({ locationName: name, reportedByGame: true });
    await gameCheck('region_2_2__loc_0'); // before Connected: no slot yet (the loss frame-cover fixed for lookup)
    handler.processMessage(connected());
    await flush();
    await gameCheck('region_3_2__loc_0'); // after Connected, before the scouts
    expect(sent('LocationChecks')).toEqual([]);
    expect(handler._heldGameChecks.map((h) => [h.eventData.locationName, h.game, h.slotName])).toEqual([
      ['region_2_2__loc_0', GAME, 'Berry'],
      ['region_3_2__loc_0', GAME, 'Berry'],
    ]);
    expect(getSlotRulesPending()).toBe(null);
    handler.processMessage(LOCATION_INFO);
    await flush(10);
    expect(sent('LocationChecks').flatMap((c) => c.locations)).toEqual([1000, 1002]);
    expect(handler._heldGameChecks).toEqual([]);
    expect(loads(bus)).toHaveLength(0);
  });

  it("a check held in the verify window, then the room changed: kept through the rebuild, sent ONCE after its load", async () => {
    await firstConnect();
    drop();
    handler.processMessage(roomInfo());
    handler.processMessage({ cmd: 'DataPackage', data: DATA_PACKAGE });
    await flush();
    await handleUserLocationCheckForClient({ locationName: 'region_2_2__loc_0', reportedByGame: true });
    handler.processMessage(connected());
    await flush();
    handler.processMessage(LOCATION_INFO_B); // → the rebuild: the flag is set
    await flush();
    expect(getSlotRulesPending()?.kind).toBe('overlay');
    // A check now goes through the pending gate (sdc-frame-cover-input D): the loaded doc is this slot's → held.
    await handleUserLocationCheckForClient({ locationName: 'region_4_2__loc_0', reportedByGame: true });
    expect(sent('LocationChecks')).toEqual([]);
    handler.processMessage(LOCATION_INFO_B);
    await flush(10);
    expect(loads(bus)).toHaveLength(1);
    expect(sent('LocationChecks').flatMap((c) => c.locations)).toEqual([1000, 1003]);
  });

  it('a click (not the game) in the verify window is refused with its own line, nothing sent', async () => {
    await firstConnect();
    drop();
    handler.processMessage(roomInfo());
    await flush();
    await handleUserLocationCheckForClient({ locationName: 'region_2_2__loc_0' });
    expect(sent('LocationChecks')).toEqual([]);
    expect(consoleLines(bus)).toContain('Not checked: "region_2_2__loc_0". The client is reconnecting to this room; nothing was sent.');
  });

  it("another server address: today's path, and the held checks drop as today (the held-check identity)", async () => {
    await firstConnect();
    handler._heldGameChecks = [{
      eventData: { locationName: 'region_2_2__loc_0' }, eventName: 'system:locationCheck', seedName: '',
      serverAddress: 'ws://localhost:38281', slotName: 'Berry', game: GAME,
    }];
    connectionMock.serverAddress = 'ws://localhost:40000';
    drop();
    await connectTo();
    expect(kinds(bus)).toEqual(['overlay']);
    expect(handler._heldGameChecks).toEqual([]);
    expect(consoleLines(bus).some((m) => /the server is another room now/.test(m))).toBe(true);
  });

  it("another slot name: today's path", async () => {
    await firstConnect();
    drop();
    handler.clientSlotName = 'Questy';
    handler.processMessage(roomInfo());
    await flush();
    expect(handler._seedlessVerify).toBe(null);
    expect(handler._seedlessRoom).toBe(null);
  });

  it('a refused reconnect (InvalidGame) drops the record; the InvalidGame retry runs as today', async () => {
    await firstConnect();
    drop();
    handler.processMessage(roomInfo());
    await flush();
    expect(handler._seedlessVerify).not.toBe(null);
    handler.processMessage({ cmd: 'ConnectionRefused', errors: ['InvalidGame'] });
    await flush();
    expect(handler._seedlessVerify).toBe(null);
    expect(handler._seedlessRoom).toBe(null);
    expect(consoleLines(bus).some((m) => /does not play/.test(m))).toBe(true);
  });

  it('a player disconnect keeps the record (held checks still drop on it, as today)', async () => {
    await firstConnect();
    handler._heldGameChecks = [{ eventData: { locationName: 'x' }, seedName: '', serverAddress: 'ws://localhost:38281', slotName: 'Berry', game: GAME }];
    bus.publish('connection:close', { requested: true });
    expect(handler._heldGameChecks).toEqual([]);
    expect(handler._seedlessRoom).not.toBe(null);
    bus.published.length = 0;
    bus.publish('connection:open', {});
    await connectTo();
    expect(kinds(bus)).toEqual([]);
    expect(loads(bus)).toHaveLength(0);
  });

  it('a page reload (a new handler, the record is in memory only) connects as a first connect: SET, a load', async () => {
    await firstConnect();
    const overlaid = stateManagerMock.rawPayload.rawJsonData;
    ({ handler, bus } = freshSingleton());
    loadInApp(overlaid, '2', 'restored');
    calls.length = 0;
    connectionMock.send.mockClear();
    await connectTo();
    expect(kinds(bus)).toEqual(['overlay']);
    expect(sent('Connect')).toHaveLength(1);
    // (Today's path re-overlays the overlaid copy; in this two-game fixture its other-game items fail the ID check, so
    // it stays on the loaded rules: the same at main, measured before the change.)
  });

  it('the server-sent document (worldgen_rules, no local file): the same room is kept; a changed one reloads', async () => {
    handler.chosenGame = GAME;
    const withRules = () => connected({ slotData: { [WORLDGEN_RULES_KEY]: structuredClone(ENVELOPE) } });
    await connectTo({ packet: withRules() });
    expect(loads(bus)).toHaveLength(1);
    expect(handler._seedlessRoom).toMatchObject({ mode: 'overlay', local: null });
    drop();
    await connectTo({ packet: withRules() });
    expect(kinds(bus)).toEqual([]);
    expect(loads(bus)).toHaveLength(0);
    drop();
    await connectTo({ packet: withRules(), locationInfo: LOCATION_INFO_B });
    handler.processMessage(LOCATION_INFO_B);
    await flush(10);
    expect(kinds(bus)).toEqual(['overlay']);
    expect(loads(bus)).toHaveLength(1);
  });

  it("shape D: a document the player loaded during the wait is kept on the same room (today: the wait came back)", async () => {
    handler.chosenGame = GAME;
    await connectTo();
    expect(getSlotRulesPending()?.kind).toBe('wait');
    const unmarked = structuredClone(LOCAL);
    delete unmarked.world['1'].options.use_canonical_options;
    loadInApp(unmarked, '1', 'userLoadedFile');
    bus.publish('stateManager:rulesLoaded', { source: 'userLoadedFile' });
    await flush(10);
    expect(getSlotRulesPending()).toBe(null);
    expect(handler._seedlessRoom?.doc).toBe(unmarked);
    drop();
    await connectTo();
    expect(kinds(bus)).toEqual([]);
    // A changed room: the build today's path makes (overlay → no document → the wait).
    drop();
    await connectTo({ locationInfo: LOCATION_INFO_B });
    handler.processMessage(LOCATION_INFO_B);
    await flush(10);
    expect(kinds(bus)).toEqual(['overlay', 'wait']);
  });

  it('a SEEDED room is never recorded (the seeded reconnect is unchanged)', async () => {
    loadInApp(LOCAL);
    await connectTo({ info: roomInfo({ seed: ROOM.seed_name }) });
    expect(loads(bus)).toHaveLength(1);
    expect(handler._seedlessRoom).toBe(null);
  });

  // CHANGED PIN (sdc-seeded-gap-hold): this was the MEASURE row "on a SEEDED reconnect a game check before Connected
  // is LOST (no slot)" — held [], nothing sent. It is now held and sent ONCE after Connected (messageHandler.seededGapHold.test.js).
  it('on a SEEDED reconnect a game check before Connected is held, then sent ONCE after Connected', async () => {
    loadInApp(LOCAL);
    await connectTo({ info: roomInfo({ seed: ROOM.seed_name }) });
    drop();
    handler.processMessage(roomInfo({ seed: ROOM.seed_name }));
    await flush();
    expect(handler.clientSlot).toBe(null);
    await handleUserLocationCheckForClient({ locationName: 'region_2_2__loc_0', reportedByGame: true });
    expect(handler._heldGameChecks.map((h) => [h.eventData.locationName, h.seedName, h.slotName, h.atLogin]))
      .toEqual([['region_2_2__loc_0', ROOM.seed_name, 'Berry', true]]);
    handler.processMessage(connected());
    await flush(10);
    const id = locations.find((l) => l.name === 'region_2_2__loc_0').id;
    expect(sent('LocationChecks')).toEqual([{ cmd: 'LocationChecks', locations: [id] }]);
    handler.processMessage(connected());
    await flush(10);
    expect(sent('LocationChecks')).toHaveLength(1);
  });
});

// ── The builder (Metamath, built from slot_data + the scouts): serverBuild's fixture. ──
const FIXTURE = readJson(HERE, '..', '..', 'proofShared', 'fixtures', 'metamathRulesBuilder', 'mode3_2p2e4_with_apquest_P1.json');
const placements = Object.values(FIXTURE.regions['1']).flatMap((r) => r.locations).filter((l) => l.id !== null);
const metamathItems = Object.fromEntries(
  Object.values(FIXTURE.items['1']).filter((i) => /^Statement \d+$/.test(i.name)).map((i) => [i.name, i.id])
);
const mmApquest = { Sword: 2, 'Health Upgrade': 5, 'Confetti Cannon': 6 };
const MM_DATA_PACKAGE = {
  games: {
    Metamath: { item_name_to_id: metamathItems, location_name_to_id: Object.fromEntries(placements.map((l) => [l.name, l.id])) },
    APQuest: { item_name_to_id: mmApquest, location_name_to_id: {} },
  },
};
const MM_LOCATION_INFO = {
  cmd: 'LocationInfo',
  locations: placements.map((l) => ({
    item: l.item.player === 1 ? metamathItems[l.item.name] : mmApquest[l.item.name],
    location: l.id,
    player: l.item.player,
    flags: { progression: 1, useful: 2, trap: 4 }[FIXTURE.items['1'][l.item.name].classification] ?? 0,
  })),
};
const mmConnected = (slotData = FIXTURE.world['1'].slot_data) => ({
  cmd: 'Connected', slot: 1, team: 0,
  players: [{ team: 0, slot: 1, alias: 'Mathy', name: 'Mathy' }, { team: 0, slot: 2, alias: 'Questy', name: 'Questy' }],
  missing_locations: placements.map((l) => l.id), checked_locations: [], slot_data: slotData,
  slot_info: { 1: { name: 'Mathy', game: 'Metamath', type: 1, group_members: [] }, 2: { name: 'Questy', game: 'APQuest', type: 1, group_members: [] } },
});

describe('MessageHandler: a reconnect to the same SEEDLESS room (builder)', () => {
  let handler;
  let bus;
  beforeEach(() => {
    fakeTimers = false;
    connectionMock.send.mockClear();
    connectionMock.serverAddress = 'ws://localhost:38281';
    calls.length = 0;
    stateManagerMock.staticData = { game_name: 'Adventure', playerId: '1', world: { 1: { game: 'Adventure' } } };
    stateManagerMock.rawPayload = null;
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })));
    for (const m of ['warn', 'error', 'log', 'debug', 'info']) vi.spyOn(console, m).mockImplementation(() => {});
    ({ handler, bus } = freshSingleton('Mathy'));
    answerGets(connectionMock, () => handler);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    setSlotRulesPending(null);
  });
  async function connectTo(packet = mmConnected()) {
    handler.processMessage({ cmd: 'RoomInfo', games: ['Archipelago', 'Metamath'], seed_name: '', version: { major: 0, minor: 6, build: 9 } });
    handler.processMessage({ cmd: 'DataPackage', data: MM_DATA_PACKAGE });
    await flush();
    handler.processMessage(packet);
    await flush();
    handler.processMessage(MM_LOCATION_INFO);
    await flush(10);
  }
  const drop = () => {
    bus.published.length = 0;
    bus.publish('connection:close', {});
    bus.publish('connection:open', {});
  };

  it('the same room: no build, no load (as before); a CHANGED room now rebuilds (before: the stale rules were kept)', async () => {
    await connectTo();
    expect(loads(bus)).toHaveLength(1);
    expect(handler._seedlessRoom).toMatchObject({ game: 'Metamath', mode: 'builder' });
    drop();
    await connectTo();
    expect(kinds(bus)).toEqual([]);
    expect(loads(bus)).toHaveLength(0);
    drop();
    const changed = structuredClone(FIXTURE.world['1'].slot_data);
    changed.extra_option = 1;
    await connectTo(mmConnected(changed));
    expect(kinds(bus)).toEqual(['builder']);
    handler.processMessage(MM_LOCATION_INFO);
    await flush(10);
    expect(loads(bus)).toHaveLength(1);
  });
});
