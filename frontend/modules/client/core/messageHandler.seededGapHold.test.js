/**
 * sdc-seeded-gap-hold (design accepted by planning-11; ⚖ the maintainer 2026-12-03T16:37:03Z: the click "Hold and send it",
 * the offline window "Keep the offer", a first connect "Yes, cover both"). Between RoomInfo and Connected the socket
 * is open but the server has not logged the slot in: a check there had no slot and was LOST, game check and click
 * alike, with no line ("Client slot not defined"; measured live at main, a seeded TA room, s1 + s2, the slice's
 * evidence M_W2_s1 / M_W2_s2). Now both are held with the same record as a build's hold (seed, slot name, game) and
 * sent ONCE after Connected, through heldCheckFitsSlot (another slot → dropped with the warning), isHeldCheckRoom
 * (another seed → dropped at RoomInfo) and, for a click, the logic gate at the replay (a refusal there gets its line).
 * A Disconnect drops them. A click during a real pending state (wait / lookup / build) is still refused.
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

const stateManagerMock = vi.hoisted(() => ({
  staticData: null,
  rawPayload: null,
  snapshot: null,
  getStaticData: vi.fn(() => stateManagerMock.staticData),
  getGameName: vi.fn(() => stateManagerMock.staticData?.game_name ?? null),
  getLatestStateSnapshot: () => stateManagerMock.snapshot,
  applyRuntimeStateData: vi.fn(),
  beginBatchUpdate: vi.fn(async () => {}),
  commitBatchUpdate: vi.fn(async () => {}),
  addItemToInventory: vi.fn(async () => {}),
}));
vi.mock('../../stateManager/index.js', () => ({
  stateManagerProxySingleton: stateManagerMock,
  getLastRawJsonData: () => stateManagerMock.rawPayload ?? null,
}));
vi.mock('./storage.js', () => ({ default: { getItem: () => null, setItem: () => {}, initialize: () => {} } }));

import messageHandlerSingleton, { MessageHandler, handleUserLocationCheckForClient, RULES_PENDING } from './messageHandler.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const readJson = (...parts) => JSON.parse(readFileSync(join(...parts), 'utf8'));

// The room: P2 (Berry) of an APQuest + Cloudberry Sphere WorldGen room, seeded; this slot's own document loaded.
const ROOM = readJson(HERE, 'fixtures', 'localRulesOverlay', 'cloudberry_sphere_with_apquest_seed5_P2_rules.json');
const GAME = 'Cloudberry Sphere WorldGen';
const SEED = ROOM.seed_name;
const OTHER_SEED = '11111111111111111111';
const locations = Object.values(ROOM.regions['2']).flatMap((r) => r.locations).filter((l) => l.id !== null);
const [GAME_LOC, CLICK_LOC] = locations;
const DATA_PACKAGE = {
  games: {
    [GAME]: { item_name_to_id: {}, location_name_to_id: Object.fromEntries(locations.map((l) => [l.name, l.id])) },
    APQuest: { item_name_to_id: {}, location_name_to_id: { 'Quest Spot': 77 } },
  },
};

const roomInfo = (seed = SEED) => ({ cmd: 'RoomInfo', games: ['Archipelago', 'APQuest', GAME], seed_name: seed, datapackage_checksums: {} });
function connected({ slot = 2, name = 'Berry', checked = [] } = {}) {
  const ids = slot === 2 ? locations.map((l) => l.id) : [77];
  return {
    cmd: 'Connected', slot, team: 0,
    players: [{ team: 0, slot: 1, alias: 'Questy', name: 'Questy' }, { team: 0, slot: 2, alias: name, name }],
    missing_locations: ids.filter((id) => !checked.includes(id)), checked_locations: checked, slot_data: {},
    slot_info: {
      1: { name: 'Questy', game: 'APQuest', type: 1, group_members: [] },
      2: { name, game: GAME, type: 1, group_members: [] },
    },
  };
}

function makeBus() {
  const subscribers = new Map();
  const published = [];
  return {
    published,
    subscribe: vi.fn((event, cb) => {
      if (!subscribers.has(event)) subscribers.set(event, new Set());
      subscribers.get(event).add(cb);
      return () => subscribers.get(event)?.delete(cb);
    }),
    publish: vi.fn((event, data) => {
      published.push({ event, data });
      for (const cb of [...(subscribers.get(event) || [])]) cb(data);
    }),
  };
}

const flush = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
const sentChecks = () => connectionMock.send.mock.calls.flatMap(([p]) => p).filter((p) => p?.cmd === 'LocationChecks').map((p) => p.locations);
const sentConnects = () => connectionMock.send.mock.calls.flatMap(([p]) => p).filter((p) => p?.cmd === 'Connect');
const lines = (bus) => bus.published.filter((p) => p.event === 'ui:printToConsole').map((p) => p.data.message);
const refused = (bus) => bus.published.filter((p) => p.event === 'client:locationCheckRefused').map((p) => p.data);
const reachable = (status = 'reachable') => {
  stateManagerMock.snapshot = { locationReachability: Object.fromEntries(locations.map((l) => [l.name, status])) };
};

const gameCheck = () => handleUserLocationCheckForClient({ locationName: GAME_LOC.name, originator: 'textAdventureSubstrateWrapper', reportedByGame: true }, 'user:locationCheck');
const click = () => handleUserLocationCheckForClient({ locationName: CLICK_LOC.name, originator: 'locationUI' }, 'user:locationCheck');

describe('MessageHandler: a check between RoomInfo and Connected (seeded) is held and sent once', () => {
  let handler;
  let bus;
  beforeEach(() => {
    connectionMock.send.mockClear();
    connectionMock.isConnected.mockImplementation(() => true);
    connectionMock.serverAddress = 'ws://localhost:38281';
    stateManagerMock.staticData = {
      game_name: GAME, seed_name: SEED, playerId: '2', world: ROOM.world, player_names: ROOM.player_names,
    };
    stateManagerMock.rawPayload = null; // no document object: the connect flow uses the loaded rules as they are
    reachable();
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })));
    for (const m of ['warn', 'error', 'log', 'debug', 'info']) vi.spyOn(console, m).mockImplementation(() => {});
    Object.assign(messageHandlerSingleton, new MessageHandler());
    bus = makeBus();
    messageHandlerSingleton.setEventBus(bus);
    messageHandlerSingleton.setDispatcher({ publishToNextModule: vi.fn() });
    messageHandlerSingleton._requestDataPackage = vi.fn();
    messageHandlerSingleton.clientSlotName = 'Berry';
    handler = messageHandlerSingleton;
    answerGets(connectionMock, () => handler);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    setSlotRulesPending(null);
  });

  /** The socket open, RoomInfo handled (Connect sent), Connected not yet: the gap. */
  async function toGap(seed = SEED) {
    bus.publish('connection:open', {});
    handler.processMessage(roomInfo(seed));
    handler.processMessage({ cmd: 'DataPackage', data: DATA_PACKAGE });
    await flush();
    expect(handler.clientSlot).toBe(null);
    expect(getSlotRulesPending()).toBe(null); // nothing pending: the loaded rules are this slot's
  }
  async function login(packet = connected()) {
    handler.processMessage(packet);
    handler.processMessage({ cmd: 'ReceivedItems', index: 0, items: [] });
    await flush(10);
  }
  async function firstConnect() {
    await toGap();
    await login();
    connectionMock.send.mockClear();
    bus.published.length = 0;
  }
  const dropSocket = () => bus.publish('connection:close', {});

  for (const shape of ['reconnect', 'first connect']) {
    it(`${shape}: a game check AND a click in the gap are held (a line each), then each sent ONCE after Connected`, async () => {
      if (shape === 'reconnect') { await firstConnect(); dropSocket(); }
      await toGap();
      await gameCheck();
      await click();
      expect(sentChecks()).toEqual([]);
      expect(handler._heldGameChecks.map((h) => [h.eventData.locationName, h.seedName, h.slotName, h.game, h.atLogin]))
        .toEqual([[GAME_LOC.name, SEED, 'Berry', GAME, true], [CLICK_LOC.name, SEED, 'Berry', GAME, true]]);
      expect(lines(bus)).toEqual(expect.arrayContaining([
        `Holding "${GAME_LOC.name}" (made by the game) until the client is logged in to this room; it is sent then.`,
        `Holding "${CLICK_LOC.name}" (your click) until the client is logged in to this room; it is sent then.`,
      ]));
      expect(refused(bus)).toEqual([]);
      await login();
      expect(sentChecks()).toEqual([[GAME_LOC.id], [CLICK_LOC.id]]);
      expect(handler._heldGameChecks).toEqual([]);
      expect(lines(bus)).toContain(
        `Sending 2 check(s) made while the client was logging in to this room: "${GAME_LOC.name}", "${CLICK_LOC.name}".`
      );
      // Once: another drop and login sends nothing more.
      dropSocket();
      await toGap();
      await login();
      expect(sentChecks()).toEqual([[GAME_LOC.id], [CLICK_LOC.id]]);
    });

    it(`${shape}: another slot logs in (refused as Berry, then Questy): both dropped with the warning, nothing sent`, async () => {
      if (shape === 'reconnect') { await firstConnect(); dropSocket(); }
      await toGap();
      await gameCheck();
      await click();
      handler.processMessage({ cmd: 'ConnectionRefused', errors: ['InvalidSlot'] });
      await flush();
      handler.clientSlotName = 'Questy';
      dropSocket();
      await toGap();
      // The loaded game is tried for Questy first and refused, then APQuest is accepted (848cad4b).
      handler.processMessage({ cmd: 'ConnectionRefused', errors: ['InvalidGame'] });
      await login({ ...connected({ slot: 1 }) });
      expect(sentConnects().at(-1)).toMatchObject({ name: 'Questy', game: 'APQuest' });
      expect(sentChecks()).toEqual([]);
      // Questy's rules load (the wait for them ends), and the held checks are looked at.
      handler._cancelServerBuild();
      handler._cancelRulesWait();
      await handler._replayHeldGameChecks();
      expect(sentChecks()).toEqual([]);
      expect(handler._heldGameChecks).toEqual([]);
      expect(lines(bus).some((m) => m.startsWith(
        `Not sent: 2 check(s) made while the client was logging in to this room ("${GAME_LOC.name}", "${CLICK_LOC.name}"); ` +
          'the slot is Questy ('
      ) && m.endsWith('(APQuest) now, not Berry.'))).toBe(true);
    });

    it(`${shape}: a Disconnect drops both with a line; nothing is sent at the next login`, async () => {
      if (shape === 'reconnect') { await firstConnect(); dropSocket(); }
      await toGap();
      await gameCheck();
      await click();
      bus.publish('connection:close', { requested: true });
      expect(handler._heldGameChecks).toEqual([]);
      expect(lines(bus)).toContain(
        `Not sent: 2 check(s) made while the client was logging in to this room ("${GAME_LOC.name}", "${CLICK_LOC.name}"); ` +
          'the player disconnected first.'
      );
      await toGap();
      await login();
      expect(sentChecks()).toEqual([]);
    });

    it(`${shape}: ConnectionRefused, then the same slot's Connected: both kept, then sent once`, async () => {
      if (shape === 'reconnect') { await firstConnect(); dropSocket(); }
      await toGap();
      await gameCheck();
      await click();
      handler.processMessage({ cmd: 'ConnectionRefused', errors: ['InvalidPassword'] });
      await flush();
      expect(handler._heldGameChecks).toHaveLength(2);
      dropSocket();
      await toGap();
      await login();
      expect(sentChecks()).toEqual([[GAME_LOC.id], [CLICK_LOC.id]]);
    });
  }

  it('another seed behind the address: dropped at its RoomInfo with the warning, never sent', async () => {
    await firstConnect();
    dropSocket();
    await toGap();
    await gameCheck();
    await click();
    dropSocket();
    stateManagerMock.staticData = { ...stateManagerMock.staticData, seed_name: OTHER_SEED };
    await toGap(OTHER_SEED);
    expect(handler._heldGameChecks).toEqual([]);
    expect(lines(bus)).toContain(
      `Not sent: 2 check(s) made while the client was logging in to this room ("${GAME_LOC.name}", "${CLICK_LOC.name}"); ` +
        'the server is another room now.'
    );
    await login();
    expect(sentChecks()).toEqual([]);
  });

  it('a held click the logic gate refuses at the replay gets its line; the game check is still sent', async () => {
    await firstConnect();
    dropSocket();
    await toGap();
    await gameCheck();
    await click();
    reachable('unreachable');
    await login();
    expect(sentChecks()).toEqual([[GAME_LOC.id]]);
    expect(refused(bus)).toEqual([expect.objectContaining({ locationName: CLICK_LOC.name, reason: 'not_accessible' })]);
    expect(lines(bus)).toContain(`Out of logic: "${CLICK_LOC.name}" was not checked. Logic says it is not reachable yet.`);
  });

  it('logged in (after Connected): a check is sent at once, nothing held', async () => {
    await firstConnect();
    await gameCheck();
    await click();
    expect(sentChecks()).toEqual([[GAME_LOC.id], [CLICK_LOC.id]]);
    expect(handler._heldGameChecks).toEqual([]);
  });

  it('the socket down (offline): unchanged — passed up for the offline path, not held (⚖ "Keep the offer")', async () => {
    await firstConnect();
    dropSocket();
    connectionMock.isConnected.mockImplementation(() => false);
    await gameCheck();
    await click();
    expect(handler._heldGameChecks).toEqual([]);
    expect(handler.dispatcher.publishToNextModule.mock.calls.map((c) => c[2].locationName)).toEqual([GAME_LOC.name, CLICK_LOC.name]);
  });

  it('a real pending state in the gap (the wait): the click is still REFUSED, the game check held as before', async () => {
    await firstConnect();
    dropSocket();
    await toGap();
    setSlotRulesPending({ kind: 'wait', game: GAME });
    await click();
    await gameCheck();
    expect(refused(bus)).toEqual([expect.objectContaining({ locationName: CLICK_LOC.name, reason: RULES_PENDING })]);
    expect(handler._heldGameChecks.map((h) => [h.eventData.locationName, h.atLogin])).toEqual([[GAME_LOC.name, false]]);
  });

  it('in the gap, loaded rules of ANOTHER slot of this room: refused by the D gate (not held), nothing sent', async () => {
    await firstConnect();
    dropSocket();
    await toGap();
    // The player loads Questy's world of this room in the gap (the connect flow already chose its rules).
    stateManagerMock.staticData = { ...stateManagerMock.staticData, playerId: '1' };
    await gameCheck();
    expect(handler._heldGameChecks).toEqual([]);
    expect(lines(bus).some((m) => m.startsWith(`Not held: "${GAME_LOC.name}" was made in the loaded rules, which are not this slot's`))).toBe(true);
    await login();
    expect(sentChecks()).toEqual([]);
  });
});
