/**
 * Unit tests for the connect-time location scout.
 *
 * On Connected the client asks the server what is in every one of its
 * locations (LocationScouts, create_as_hint 0) and records the LocationInfo
 * answer. An item placed in our location can belong to another slot's game,
 * so its name must come from THAT game's DataPackage entry.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const connectionMock = vi.hoisted(() => ({
  isConnected: vi.fn(() => true),
  send: vi.fn(() => true),
  getPassword: vi.fn(() => null),
}));
vi.mock('./apClient.js', () => ({ default: connectionMock }));

const stateManagerMock = vi.hoisted(() => ({
  getStaticData: vi.fn(() => null),
  getGameName: vi.fn(() => null),
  getLatestStateSnapshot: () => null,
  applyRuntimeStateData: vi.fn(),
}));
vi.mock('../../stateManager/index.js', () => ({
  stateManagerProxySingleton: stateManagerMock,
  getLastRawJsonData: () => stateManagerMock.rawPayload ?? null,
}));

vi.mock('./storage.js', () => ({
  default: { getItem: () => null, setItem: () => {}, initialize: () => {} },
}));

import { MessageHandler } from './messageHandler.js';
import { initializeMappingsFromDataPackage } from '../utils/idMapping.js';
import { overlayServerData } from './localRulesOverlay.js';
import { hashRulesData } from '../../shared/rulesHash.js';

// Two games whose IDs overlap on purpose: item 1 is a different item in each.
const DATA_PACKAGE = {
  games: {
    APQuest: {
      item_name_to_id: { Sword: 1, Shield: 2 },
      location_name_to_id: { 'Top Left Chest': 100, 'Bottom Right Chest': 101 },
    },
    'A Short Hike': {
      item_name_to_id: { 'Golden Feather': 1 },
      location_name_to_id: { 'Somewhere Else': 100 },
    },
  },
};

const CONNECTED = {
  cmd: 'Connected',
  slot: 1,
  team: 0,
  players: [
    { team: 0, slot: 1, alias: 'Quester', name: 'Quester' },
    { team: 0, slot: 2, alias: 'Hiker', name: 'Hiker' },
  ],
  missing_locations: [101],
  checked_locations: [100],
  slot_data: {},
  slot_info: {
    1: { name: 'Quester', game: 'APQuest', type: 1, group_members: [] },
    2: { name: 'Hiker', game: 'A Short Hike', type: 1, group_members: [] },
  },
};

describe('MessageHandler location scouting', () => {
  let handler;
  let published;

  beforeEach(() => {
    connectionMock.send.mockClear();
    published = [];
    handler = new MessageHandler();
    handler.setEventBus({
      publish: (name, payload) => published.push({ name, payload }),
      subscribe: () => () => {},
    });
    handler.clientGameName = 'APQuest';
    initializeMappingsFromDataPackage(DATA_PACKAGE, 'APQuest');
  });

  const sentScouts = () =>
    connectionMock.send.mock.calls
      .flatMap(([packets]) => packets)
      .filter((packet) => packet?.cmd === 'LocationScouts');

  it('scouts every checked and missing location silently on connect', async () => {
    await handler._handleConnected(CONNECTED);

    const scouts = sentScouts();
    expect(scouts).toHaveLength(1);
    expect(scouts[0].create_as_hint).toBe(0);
    expect([...scouts[0].locations].sort()).toEqual([100, 101]);
  });

  it("names each scouted item from the receiving slot's game", async () => {
    await handler._handleConnected(CONNECTED);

    handler.processMessage({
      cmd: 'LocationInfo',
      locations: [
        { item: 1, location: 100, player: 2, flags: 0b001, class: 'NetworkItem' },
        { item: 1, location: 101, player: 1, flags: 0b110, class: 'NetworkItem' },
      ],
    });

    const byLocation = Object.fromEntries(
      handler.getScoutedLocations().map((entry) => [entry.locationName, entry])
    );
    expect(byLocation['Top Left Chest']).toMatchObject({
      itemName: 'Golden Feather',
      player: 2,
      playerName: 'Hiker',
      game: 'A Short Hike',
      progression: true,
      useful: false,
      trap: false,
    });
    expect(byLocation['Bottom Right Chest']).toMatchObject({
      itemName: 'Sword',
      player: 1,
      playerName: 'Quester',
      game: 'APQuest',
      progression: false,
      useful: true,
      trap: true,
    });

    const event = published.find((entry) => entry.name === 'game:locationsScouted');
    expect(event.payload.locations).toHaveLength(2);
  });

  it('reports an item missing from the DataPackage as a null name', async () => {
    await handler._handleConnected(CONNECTED);
    handler.processMessage({
      cmd: 'LocationInfo',
      locations: [{ item: 999, location: 101, player: 1, flags: 0 }],
    });
    expect(handler.getScoutedLocations()[0].itemName).toBeNull();
  });

  it('sends no scout when the slot has no locations', async () => {
    await handler._handleConnected({
      ...CONNECTED,
      missing_locations: [],
      checked_locations: [],
    });
    expect(sentScouts()).toHaveLength(0);
  });

  it('clears the scouted results when the connection closes', async () => {
    const subscriptions = {};
    handler.setEventBus({
      publish: () => {},
      subscribe: (name, callback) => {
        subscriptions[name] = callback;
        return () => {};
      },
    });
    await handler._handleConnected(CONNECTED);
    handler.processMessage({
      cmd: 'LocationInfo',
      locations: [{ item: 2, location: 101, player: 1, flags: 0 }],
    });
    expect(handler.getScoutedLocations()).toHaveLength(1);

    subscriptions['connection:close']();
    expect(handler.getScoutedLocations()).toEqual([]);
  });
});

/**
 * The rules' fingerprint finds a world's recordings and its Loops save: the same room gives the same one on every join
 * (⚖ the maintainer 2026-12-29, 07d0a48d). Other games' items go into the document in the order of the scouts.
 */
describe('one room, one fingerprint, whatever is checked', () => {
  // A text sort would give 100, 1000, 20.
  const IDS = [20, 100, 1000];
  const FOREIGN = { 20: 'Hookshot', 100: 'Bomb', 1000: 'Bow' };
  const pack = { games: { APQuest: { item_name_to_id: { Sword: 1 }, location_name_to_id: { a: 20, b: 100, c: 1000 } },
    Other: { item_name_to_id: { Hookshot: 7, Bomb: 8, Bow: 9 }, location_name_to_id: {} }, Third: { item_name_to_id: { Bomb: 5 }, location_name_to_id: {} } } };
  const doc = { seed_name: 'x', player_names: { 1: 'Quester' }, world: { 1: { game: 'APQuest' } }, items: { 1: {} },
    regions: { 1: { R: { locations: IDS.map((id) => ({ name: String(id), id, item: { name: 'Sword', player: 1 } })) } } } };

  /** One join with `checked` done; `placed`: what a location holds instead of its item of slot 2. */
  async function join(checked, placed = {}) {
    connectionMock.send.mockClear();
    initializeMappingsFromDataPackage(pack, 'APQuest');
    const handler = new MessageHandler();
    handler.setEventBus({ publish: () => {}, subscribe: () => () => {} });
    handler.clientGameName = 'APQuest';
    // as the server sends them: each list in the order of its own table
    await handler._handleConnected({ ...CONNECTED, missing_locations: IDS.filter((id) => !checked.includes(id)), checked_locations: IDS.filter((id) => checked.includes(id)),
      slot_info: { ...CONNECTED.slot_info, 2: { ...CONNECTED.slot_info[2], game: 'Other' }, 3: { name: 'Third', game: 'Third', type: 1, group_members: [] } } });
    const [asked] = connectionMock.send.mock.calls.flatMap(([packets]) => packets).filter((p) => p?.cmd === 'LocationScouts');
    // the server answers in the order it was asked in
    handler.processMessage({ cmd: 'LocationInfo', locations: asked.locations.map((id) => ({ item: pack.games.Other.item_name_to_id[FOREIGN[id]], location: id, player: 2, flags: 0, ...placed[id] })) });
    const rules = overlayServerData(doc, '1', { slot: 1, names: {}, seedName: 's', slotData: {}, scouts: handler.getScoutedLocations() });
    return { order: asked.locations, doc: rules, hash: hashRulesData(rules) };
  }

  it('nothing, some or all checked: asked by number, the same fingerprint', async () => {
    const states = [[], [20], [100], [20, 1000], IDS];
    const joins = [];
    for (const checked of states) joins.push(await join(checked));
    expect(joins.map((j) => j.order)).toEqual(states.map(() => IDS));
    expect(new Set(joins.map((j) => j.hash)).size).toBe(1);
  });

  // A server without the compiled helper (NetUtils.py) keeps the file's order.
  it('the ids go out by number whatever order the server sent them in', async () => {
    for (const [missing, checked] of [[[1000, 20], [100]], [[100], [1000, 20]], [[], [1000, 100, 20]]]) {
      connectionMock.send.mockClear();
      const handler = new MessageHandler();
      handler.setEventBus({ publish: () => {}, subscribe: () => () => {} });
      handler.clientGameName = 'APQuest';
      await handler._handleConnected({ ...CONNECTED, missing_locations: missing, checked_locations: checked });
      const [asked] = connectionMock.send.mock.calls.flatMap(([packets]) => packets).filter((p) => p?.cmd === 'LocationScouts');
      expect(asked.locations).toEqual(IDS);
    }
  });

  it('two other players with an item of the same name: the same one is in the item table on every join', async () => {
    const twins = { 20: { item: 8 }, 100: { item: 9 }, 1000: { player: 3, item: 5, flags: 1 } }; // Bomb, Bow, the other Bomb
    const joins = [];
    for (const checked of [[], [20], [1000], [20, 1000], IDS]) joins.push(await join(checked, twins));
    expect(joins.map((j) => j.doc.items['1'].Bomb)).toEqual(joins.map(() => expect.objectContaining({ id: 8, classification: 'filler' })));
    expect(new Set(joins.map((j) => j.hash)).size).toBe(1);
    expect(Object.fromEntries(joins[1].doc.regions['1'].R.locations.map((l) => [l.id, l.item.player]))).toEqual({ 20: 2, 100: 2, 1000: 3 });
  });
});
