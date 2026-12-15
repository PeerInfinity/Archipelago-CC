/**
 * The server's own goal state marks a derived goal (sdc-multiclient-stall). A derived goal location
 * (upstreamGoal.js; an add-on slot or an exact-seed preset) is ID-less, so no RoomUpdate ever carries it: a second
 * client of the slot, or this page after a reload, never saw it checked though the server holds the goal. At every
 * Connected the client asks (Get) and watches (SetNotify) `_read_client_status_<team>_<slot>`; CLIENT_GOAL (30) for
 * THIS connection's team and slot marks the goal location checked locally, with its item, through
 * stateManager.checkLocation (forced, as a server-confirmed check). Nothing is ever sent for it.
 *
 * Positives: Get answer 30 at Connected; a later SetNotify 30; a record set after the answer (server build / slot 2).
 * Negatives: status < 30; no derived goal; another slot's or team's key; no answer; a stale connection's answer;
 * a reconnect to another room. No row here sends LocationChecks or a StatusUpdate.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const connectionMock = vi.hoisted(() => ({
  isConnected: vi.fn(() => true),
  send: vi.fn(() => true),
  getPassword: () => null,
}));
vi.mock('./apClient.js', () => ({ default: connectionMock }));

const smState = vi.hoisted(() => ({ reachability: {}, raw: null, info: null, source: null, checks: [] }));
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
    checkLocation: async (name, addItems, force) => {
      smState.checks.push({ name, addItems, force });
      smState.reachability[name] = 'checked';
      return { success: true, locationName: name };
    },
  };
  return {
    getLastRawJsonData: () =>
      (smState.raw ? { rawJsonData: smState.raw, selectedPlayerInfo: smState.info, source: smState.source } : null),
    stateManagerProxySingleton: proxy,
  };
});

vi.mock('../utils/idMapping.js', () => ({
  getItemNameFromServerId: () => null,
  getLocationNameFromServerId: () => null,
  getServerLocationId: async () => null,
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

import messageHandler, { clientStatusKey } from './messageHandler.js';

const GOAL = 'Final Boss Defeated';
const SEED = '14089154938208861744';
const SLOT = 2;

/** An APQuest-shaped preset (the shape on disk: placements, event goal) for `slot` at `seed`. */
const presetDoc = ({ slot = SLOT, seed = SEED, slotData = {}, options = {} } = {}) => {
  const p = String(slot);
  return {
    seed_name: seed,
    game_info: { [p]: { completion_condition: { rule: 'Has', args: { item_name: 'Victory' } } } },
    world: { [p]: { game: 'APQuest', slot_data: slotData, options } },
    regions: {
      [p]: {
        Overworld: { locations: [
          { name: 'Bottom Left Chest', id: 1001, item: { name: 'Sword', player: slot } },
          { name: 'Top Middle Chest', id: 1002, item: { name: 'Shield', player: slot } },
        ] },
        'Final Boss Room': { locations: [
          { name: GOAL, id: null, event: true, locked: true, item: { name: 'Victory', player: slot },
            access_rule: { rule: 'HasAll', args: { item_names: ['Shield', 'Sword'] } } },
        ] },
      },
    },
  };
};

const PRESET = {
  path: `./presets/multiworld/AP_${SEED}/AP_${SEED}_P${SLOT}_rules.json`,
  gameKey: 'multiworld', folderName: `AP_${SEED}`, playerId: String(SLOT), game: 'APQuest',
};

let busEvents;
let served; // the JSON text fetch serves for the preset path
let loadedDocs;
const frames = (cmd) => connectionMock.send.mock.calls.map(([f]) => f).flat().filter((f) => f.cmd === cmd);
const goalFrames = () => frames('StatusUpdate').filter((f) => f.status === 30);
const consoleLines = () => busEvents.filter((e) => e.name === 'ui:printToConsole').map((e) => e.data.message);

/** _connectWithoutRules for a room at `roomSeed`, with the room's preset found. */
const connectWithPreset = async (roomSeed = SEED) => {
  messageHandler.roomInfo = { seed_name: roomSeed };
  messageHandler._findPresetForRoom = vi.fn(async () => PRESET);
  await messageHandler._connectWithoutRules({ seed_name: roomSeed }, ['APQuest'], messageHandler._roomInfoSeq);
  return loadedDocs.at(-1);
};


beforeEach(() => {
  connectionMock.isConnected.mockReturnValue(true);
  connectionMock.send.mockClear();
  smState.reachability = { [GOAL]: 'reachable', 'Bottom Left Chest': 'checked', 'Top Middle Chest': 'checked' };
  smState.raw = null;
  smState.info = null;
  smState.source = null;
  smState.checks = [];
  busEvents = [];
  served = JSON.stringify(presetDoc());
  loadedDocs = [];
  globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => JSON.parse(served) }));
  // The load the Presets panel does: the state manager keeps the published object (getLastRawJsonData).
  messageHandler._loadRulesDocument = vi.fn(async (doc, playerId, source, playerInfo) => {
    smState.raw = doc;
    smState.info = { playerId: String(playerId), playerName: `Player${playerId}`, ...(playerInfo || {}) };
    smState.source = source;
    loadedDocs.push(doc);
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
  messageHandler.clientSlotName = 'Quester';
  messageHandler.slotInfo = { [String(SLOT)]: { name: 'Quester', game: 'APQuest' } };
  messageHandler.serverLocationNameToId = new Map();
  messageHandler._sentLocationIds = new Set();
  messageHandler._slotReleased = false;
  messageHandler._goalReported = false;
  messageHandler._serverBuild = null;
  messageHandler._rulesWait = null;
  messageHandler._heldGameChecks = [];
  messageHandler._serverItems = new Map([['Sword', 1], ['Shield', 1]]);
  messageHandler._upstreamGoal = null;
  messageHandler._connectionSeq = 3;
  messageHandler._serverGoalStatus = null;
});

const KEY = clientStatusKey(0, SLOT);
const connected = ({ slot = SLOT, team = 0 } = {}) => ({
  cmd: 'Connected', slot, team, players: [], missing_locations: [], checked_locations: [], slot_data: {},
  slot_info: { [String(slot)]: { name: 'Quester', game: 'APQuest' } },
});
/** The room's preset loads (RoomInfo), then the server answers Connect. */
const connectAndLogIn = async (opts) => {
  await connectWithPreset();
  connectionMock.send.mockClear();
  await messageHandler._handleConnected(connected(opts), { scout: false });
};
const reply = (value, key = KEY) => messageHandler.processMessage({ cmd: 'SetReply', key, value, original_value: 20 });
const retrieved = (value, key = KEY) => messageHandler.processMessage({ cmd: 'Retrieved', keys: { [key]: value } });
const settle = () => new Promise((r) => setTimeout(r, 0));
const sentAnything = () => frames('LocationChecks').length + frames('StatusUpdate').length;

describe('the watch is asked at every Connected', () => {
  it('Get then SetNotify of this connection\'s own key, once per Connected', async () => {
    await connectAndLogIn();
    expect(KEY).toBe('_read_client_status_0_2');
    expect(frames('Get')).toEqual([{ cmd: 'Get', keys: [KEY] }]);
    expect(frames('SetNotify')).toEqual([{ cmd: 'SetNotify', keys: [KEY] }]);
  });
});

describe('CLIENT_GOAL from the server marks the derived goal, sends nothing', () => {
  it('the Get answer at Connected is 30: checked locally with its item (forced); nothing sent; one console line', async () => {
    await connectAndLogIn();
    retrieved(30);
    await settle();
    expect(smState.checks).toEqual([{ name: GOAL, addItems: true, force: true }]);
    expect(sentAnything()).toBe(0);
    expect(consoleLines()).toContain(`The server reports this slot's goal as done: "${GOAL}" is checked.`);
    // Nothing re-reports it later on this connection.
    messageHandler._reportGoalIfMet();
    expect(messageHandler.reportGoal()).toBe(false);
    expect(sentAnything()).toBe(0);
  });

  it('a later SetNotify update to 30 (another client of the slot goals): marked once; a repeat nothing', async () => {
    await connectAndLogIn();
    retrieved(20);
    await settle();
    expect(smState.checks).toEqual([]);
    reply(30);
    await settle();
    reply(30);
    await settle();
    expect(smState.checks).toEqual([{ name: GOAL, addItems: true, force: true }]);
    expect(sentAnything()).toBe(0);
  });

  it('already checked here (this client goaled): nothing', async () => {
    await connectAndLogIn();
    smState.reachability[GOAL] = 'checked';
    reply(30);
    await settle();
    expect(smState.checks).toEqual([]);
  });

  it('a goal record set after the answer (a server build finishing later) is marked then', async () => {
    messageHandler.roomInfo = { seed_name: SEED };
    await messageHandler._handleConnected(connected(), { scout: false });
    retrieved(30);
    await settle();
    expect(smState.checks).toEqual([]);
    await connectWithPreset(); // the same path a late load takes: the record is set, then applied
    expect(smState.checks).toEqual([{ name: GOAL, addItems: true, force: true }]);
  });

  it('slot 1: the same', async () => {
    served = JSON.stringify(presetDoc({ slot: 1 }));
    messageHandler.clientSlot = 1;
    messageHandler._findPresetForRoom = vi.fn(async () => ({ ...PRESET, playerId: '1' }));
    messageHandler.roomInfo = { seed_name: SEED };
    await messageHandler._connectWithoutRules({ seed_name: SEED }, ['APQuest'], messageHandler._roomInfoSeq);
    connectionMock.send.mockClear();
    await messageHandler._handleConnected(connected({ slot: 1 }), { scout: false });
    retrieved(30, clientStatusKey(0, 1));
    await settle();
    expect(smState.checks).toEqual([{ name: GOAL, addItems: true, force: true }]);
    expect(sentAnything()).toBe(0);
  });
});

describe('nothing is marked', () => {
  it.each([0, 10, 20, null, undefined, '30', 31])('status %s', async (value) => {
    await connectAndLogIn();
    retrieved(value);
    reply(value);
    await settle();
    expect(smState.checks).toEqual([]);
    expect(messageHandler._goalReported).toBe(false);
  });

  it('no derived goal on this connection (a world that reports its own goal)', async () => {
    served = JSON.stringify(presetDoc({ slotData: { reports_goal_by_server_item: true } }));
    await connectAndLogIn();
    expect(messageHandler._upstreamGoal).toBeNull();
    retrieved(30);
    await settle();
    expect(smState.checks).toEqual([]);
  });

  it.each([
    ['another slot', clientStatusKey(0, 1)],
    ['another team', clientStatusKey(1, SLOT)],
  ])('%s\'s key reads 30', async (_l, key) => {
    await connectAndLogIn();
    retrieved(30, key);
    reply(30, key);
    await settle();
    expect(smState.checks).toEqual([]);
  });

  it('the server never answers the key', async () => {
    await connectAndLogIn();
    messageHandler.processMessage({ cmd: 'Retrieved', keys: {} });
    await settle();
    expect(smState.checks).toEqual([]);
    expect(smState.reachability[GOAL]).toBe('reachable');
  });

  it('an answer that arrives after a newer Connected (a stale watch)', async () => {
    await connectAndLogIn();
    const stale = messageHandler._serverGoalStatus;
    await messageHandler._handleConnected(connected(), { scout: false });
    await messageHandler._onServerClientStatus(stale, 30);
    expect(smState.checks).toEqual([]);
    expect(messageHandler._goalReported).toBe(false); // the newer connection may still report its own goal
  });

  it('a new RoomInfo (a new socket) drops the watch: an answer before its Connected marks nothing', async () => {
    await connectAndLogIn();
    messageHandler._findPresetForRoom = vi.fn(async () => null);
    messageHandler._handleRoomInfo({ cmd: 'RoomInfo', seed_name: SEED, games: ['APQuest'] }); // a fresh socket's RoomInfo
    await settle();
    retrieved(30);
    await settle();
    expect(smState.checks).toEqual([]);
  });
});
