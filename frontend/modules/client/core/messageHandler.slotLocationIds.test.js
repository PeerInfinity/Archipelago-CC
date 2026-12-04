/**
 * Only the connected slot's own location ids are server ids (sdc-multiclient-osrs).
 *
 * A world may name a location in its DataPackage and still create it as an ID-less event in a seed: OSRS's
 * "Quest: Dragon Slayer" (DataPackage id 458773) holds Victory with address None. The name→id fallback found
 * 458773, so the client sent it as a LocationChecks, which upstream MultiServer drops silently
 * (register_location_checks intersects with the slot's locations). The derived goal (upstreamGoal.js) never took the
 * ID-less path, so no CLIENT_GOAL was ever sent, by any page. Now Connected's missing_locations ∪ checked_locations
 * is kept, and _serverLocationIdFor answers null for an id outside it: an event, checked locally.
 *
 * Rows: the set itself; before any Connected nothing changes; after it the goal and a non-goal event are ID-less
 * (single check, the Timer's batch split, a held game check replayed after Connected), an id'd location still
 * sends; the set is refreshed at every Connected (a reconnect to another room).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const connectionMock = vi.hoisted(() => ({
  isConnected: vi.fn(() => true),
  send: vi.fn(() => true),
  getPassword: () => null,
}));
vi.mock('./apClient.js', () => ({ default: connectionMock }));

const smState = vi.hoisted(() => ({ reachability: {}, raw: null, info: null, source: null }));
vi.mock('../../stateManager/index.js', () => {
  const proxy = {
    pingWorker: async () => true,
    getLatestStateSnapshot: () => ({ locationReachability: smState.reachability }),
    getSnapshot: () => ({ locationReachability: smState.reachability, inventory: {}, regionReachability: {} }),
    getStaticData: () => null,
    clearInventory: () => {},
    invalidateCache: () => {},
    notifyUI: () => {},
    applyRuntimeStateData: () => {},
    getGameName: () => null,
    checkLocation: async () => ({ success: true }),
  };
  return {
    getLastRawJsonData: () =>
      (smState.raw ? { rawJsonData: smState.raw, selectedPlayerInfo: smState.info, source: smState.source } : null),
    stateManagerProxySingleton: proxy,
  };
});

const GOAL = 'Quest: Dragon Slayer';
const EVENT = 'Points: Side Quest';
// The world's DataPackage names every one of these, the two ID-less events of this seed included.
const DATAPACKAGE = { 'Bottom Left Chest': 1001, 'Top Middle Chest': 1002, [GOAL]: 458773, [EVENT]: 458700 };
vi.mock('../utils/idMapping.js', () => ({
  getItemNameFromServerId: () => null,
  getLocationNameFromServerId: () => null,
  getServerLocationId: async (name) => DATAPACKAGE[name] ?? null,
  getItemNameForGame: () => null,
  getLocationNameForGame: () => null,
  initializeMappingsFromDataPackage: () => true,
}));
vi.mock('../utils/debugSphereLogger.js', () => ({
  generateInaccessibleLocationSphereLog: () => 'diag',
  generateRegressionTestSphereLog: () => 'regr',
  createSphereLogDownloadUrl: () => 'blob:x',
  generateSphereLogFilename: (n, k) => `${n}-${k}.jsonl`,
}));

import messageHandler, { handleUserLocationCheckForClient, slotLocationIdSet } from './messageHandler.js';

const SEED = '14089154938208861744';
const SLOT = 1;

/** An OSRS-shaped preset: Victory at an ID-less goal, plus an ID-less non-goal event, both DataPackage-named. */
const presetDoc = () => {
  const p = String(SLOT);
  return {
    seed_name: SEED,
    game_info: { [p]: { completion_condition: { type: 'item_check', item: 'Victory' } } },
    world: { [p]: { game: 'Old School Runescape', slot_data: {}, options: {} } },
    regions: {
      [p]: {
        Lumbridge: { locations: [
          { name: 'Bottom Left Chest', id: 1001, item: { name: 'Sword', player: SLOT } },
          { name: 'Top Middle Chest', id: 1002, item: { name: 'Shield', player: SLOT } },
          { name: EVENT, id: null, event: true, locked: true, item: { name: '1 QP (Side Quest)', player: SLOT } },
        ] },
        Crandor: { locations: [
          { name: GOAL, id: null, event: true, locked: true, item: { name: 'Victory', player: SLOT } },
        ] },
      },
    },
  };
};

const PRESET = {
  path: `./presets/osrs/AP_${SEED}/AP_${SEED}_rules.json`,
  gameKey: 'osrs', folderName: `AP_${SEED}`, playerId: String(SLOT), game: 'Old School Runescape',
};

let busEvents;
const frames = (cmd) => connectionMock.send.mock.calls.map(([f]) => f).flat().filter((f) => f.cmd === cmd);
const sentIds = () => frames('LocationChecks').flatMap((f) => f.locations);
const goalFrames = () => frames('StatusUpdate').filter((f) => f.status === 30);
const localChecks = () => messageHandler.dispatcher.publishToNextModule.mock.calls.map(([, , d]) => d.locationName);
const connected = (missing = [1001, 1002], checked = []) => ({
  cmd: 'Connected', slot: SLOT, team: 0, players: [], missing_locations: missing, checked_locations: checked,
  slot_data: {}, slot_info: { [String(SLOT)]: { name: 'Player1', game: 'Old School Runescape' } },
});

/** RoomInfo's preset load (the goal derived and marked), then the server answers Connect. */
const connectAndLogIn = async (data = connected()) => {
  messageHandler.roomInfo = { seed_name: SEED };
  messageHandler._findPresetForRoom = vi.fn(async () => PRESET);
  await messageHandler._connectWithoutRules({ seed_name: SEED }, ['Old School Runescape'], messageHandler._roomInfoSeq);
  await messageHandler._handleConnected(data, { scout: false });
  connectionMock.send.mockClear();
  messageHandler.dispatcher.publishToNextModule.mockClear();
};

const card = (locationName, regionName) => ({ locationName, regionName, originator: 'LocationCardClick', originalDOMEvent: true });

beforeEach(() => {
  connectionMock.isConnected.mockReturnValue(true);
  connectionMock.send.mockClear();
  smState.reachability = { [GOAL]: 'reachable', [EVENT]: 'reachable', 'Bottom Left Chest': 'reachable', 'Top Middle Chest': 'checked' };
  smState.raw = null;
  smState.info = null;
  smState.source = null;
  busEvents = [];
  globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => presetDoc() }));
  messageHandler._loadRulesDocument = vi.fn(async (doc, playerId, source, playerInfo) => {
    smState.raw = doc;
    smState.info = { playerId: String(playerId), playerName: `Player${playerId}`, ...(playerInfo || {}) };
    smState.source = source;
    return true;
  });
  messageHandler.eventBus = { publish: (name, data) => busEvents.push({ name, data }), subscribe: () => () => {} };
  messageHandler.dispatcher = {
    publishToNextModule: vi.fn((_mod, _ev, data) => {
      if (smState.reachability[data.locationName] === 'reachable') smState.reachability[data.locationName] = 'checked';
    }),
  };
  messageHandler.chosenGame = null;
  messageHandler.clientSlot = SLOT;
  messageHandler.clientTeam = 0;
  messageHandler.clientSlotName = 'Player1';
  messageHandler.clientGameName = 'Old School Runescape';
  messageHandler.slotInfo = { [String(SLOT)]: { name: 'Player1', game: 'Old School Runescape' } };
  messageHandler.serverLocationNameToId = new Map();
  messageHandler._sentLocationIds = new Set();
  messageHandler._slotReleased = false;
  messageHandler._goalReported = false;
  messageHandler._goalReportedRooms = new Set();
  messageHandler._serverBuild = null;
  messageHandler._rulesWait = null;
  messageHandler._heldGameChecks = [];
  messageHandler._serverItems = new Map();
  messageHandler._upstreamGoal = null;
  messageHandler._serverGoalStatus = null;
  messageHandler._slotLocationIds = null;
});

describe('slotLocationIdSet', () => {
  it('missing ∪ checked, as numbers', () => {
    expect([...slotLocationIdSet({ missing_locations: [1, '2'], checked_locations: [3] })].sort()).toEqual([1, 2, 3]);
  });
  it('null when Connected carries neither list (nothing to filter by)', () => {
    expect(slotLocationIdSet({})).toBeNull();
    expect(slotLocationIdSet(null)).toBeNull();
  });
  it('an empty list is a slot with no locations: an empty set, not null', () => {
    expect(slotLocationIdSet({ missing_locations: [], checked_locations: [] })).toEqual(new Set());
  });
});

describe('_serverLocationIdFor', () => {
  it('before any Connected: unchanged, the DataPackage id', async () => {
    expect(await messageHandler._serverLocationIdFor(GOAL)).toBe(458773);
  });

  it('after Connected: an id the server did not list for the slot is none; a listed one (missing or checked) stays', async () => {
    await connectAndLogIn(connected([1001], [1002]));
    expect(await messageHandler._serverLocationIdFor(GOAL)).toBeNull();
    expect(await messageHandler._serverLocationIdFor(EVENT)).toBeNull();
    expect(await messageHandler._serverLocationIdFor('Bottom Left Chest')).toBe(1001);
    expect(await messageHandler._serverLocationIdFor('Top Middle Chest')).toBe(1002);
  });

  it('refreshed at every Connected: a reconnect to a room that lists the id makes it a server id again', async () => {
    await connectAndLogIn(connected([1001, 1002]));
    expect(await messageHandler._serverLocationIdFor(GOAL)).toBeNull();
    await messageHandler._handleConnected(connected([1001, 1002, 458773]), { scout: false });
    expect(await messageHandler._serverLocationIdFor(GOAL)).toBe(458773);
    await messageHandler._handleConnected(connected([1001]), { scout: false });
    expect(await messageHandler._serverLocationIdFor('Top Middle Chest')).toBeNull();
  });
});

describe('the derived goal named in the DataPackage takes the ID-less path', () => {
  it('a single check: checked locally, its DataPackage id never sent, CLIENT_GOAL once', async () => {
    await connectAndLogIn();
    expect(messageHandler._upstreamGoal?.goal?.location).toBe(GOAL);
    await handleUserLocationCheckForClient(card(GOAL, 'Crandor'), 'user:locationCheck');
    expect(localChecks()).toEqual([GOAL]);
    expect(sentIds()).toEqual([]);
    expect(goalFrames()).toHaveLength(1);
  });

  it('the Timer\'s batch: split puts the goal and the event under idless, the id\'d one under ids', async () => {
    await connectAndLogIn();
    const out = await messageHandler.splitLocationChecks(['Bottom Left Chest', GOAL, EVENT]);
    expect(out).toEqual({ ids: [1001], idless: [GOAL, EVENT] });
    // What sendBatchLocationChecks does next for the idless ones: the goal is noted and reported.
    smState.reachability[GOAL] = 'checked';
    for (const name of out.idless) await messageHandler._noteUpstreamGoalCheck(name, 'reachable');
    expect(goalFrames()).toHaveLength(1);
  });
});

describe('a non-goal ID-less event named in the DataPackage', () => {
  it('checked locally; nothing sent (not its DataPackage id, no status)', async () => {
    await connectAndLogIn();
    await handleUserLocationCheckForClient(card(EVENT, 'Lumbridge'), 'user:locationCheck');
    expect(localChecks()).toEqual([EVENT]);
    expect(sentIds()).toEqual([]);
    expect(frames('StatusUpdate')).toEqual([]);
  });

  it('an id\'d location of the slot is still sent', async () => {
    await connectAndLogIn();
    await handleUserLocationCheckForClient(card('Bottom Left Chest', 'Lumbridge'), 'user:locationCheck');
    expect(sentIds()).toEqual([1001]);
    expect(localChecks()).toEqual([]);
  });
});

describe('held game checks replay through the filtered lookup', () => {
  it('held before Connected, replayed after it: the events are checked locally, only the id\'d one is sent', async () => {
    const held = (locationName) => ({
      eventData: { locationName, originator: 'GameReport', reportedByGame: true },
      eventName: 'user:locationCheck',
      seedName: SEED, serverAddress: null, slotName: 'Player1', game: 'Old School Runescape',
    });
    messageHandler._heldGameChecks = [held(EVENT), held('Bottom Left Chest'), held(GOAL)];
    messageHandler.roomInfo = { seed_name: SEED };
    messageHandler._findPresetForRoom = vi.fn(async () => PRESET);
    await messageHandler._connectWithoutRules({ seed_name: SEED }, ['Old School Runescape'], messageHandler._roomInfoSeq);
    connectionMock.send.mockClear();
    await messageHandler._handleConnected(connected(), { scout: false });
    expect(messageHandler._heldGameChecks).toEqual([]);
    expect(sentIds()).toEqual([1001]);
    expect(localChecks()).toEqual([EVENT, GOAL]);
    expect(goalFrames()).toHaveLength(1);
  });
});
