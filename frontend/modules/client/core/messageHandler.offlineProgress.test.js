/**
 * Offline progress at connect (sdc-offline-progress-op1; the offline-progress design; ⚖ the maintainer 2026-11-21):
 * a record captured at RoomInfo, sent without asking (⚖ the maintainer 2026-12-16), only on an EXACT seed + slot + game
 * match, pushed through the ordinary check path in passes (never out of logic; leftovers retried on ReceivedItems),
 * the goal last and reported once, Loop mode bypassed by calling the handler directly, and a
 * reconnect mid-push that goes on with the rest. Nothing persists past the page session.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const connectionMock = vi.hoisted(() => ({
  isConnected: vi.fn(() => true),
  send: vi.fn(() => true),
  getPassword: () => null,
}));
vi.mock('./apClient.js', () => ({ default: connectionMock }));

const smState = vi.hoisted(() => ({ reachability: {}, checked: [], raw: null, player: null, hangPings: 0 }));
vi.mock('../../stateManager/index.js', () => {
  const proxy = {
    pingWorker: (label) => {
      // A gate ping that never settles (measured live, stateManagerProxy): the next `hangPings` gate pings hang.
      if (label === 'client:offlineProgress' && smState.hangPassPing) {
        smState.hangPassPing = false;
        return new Promise(() => {});
      }
      if (label === 'client:checkGate' && smState.hangPings > 0) {
        smState.hangPings -= 1;
        return new Promise((resolve) => { smState.releaseGate = () => resolve(true); });
      }
      return Promise.resolve(true);
    },
    getLatestStateSnapshot: () => ({ locationReachability: smState.reachability, checkedLocations: smState.checked }),
    getSnapshot: () => ({ locationReachability: smState.reachability, inventory: {}, regionReachability: {} }),
    getStaticData: () => null,
    applyRuntimeStateData: () => {},
    beginBatchUpdate: async () => {},
    addItemToInventory: async () => {},
    commitBatchUpdate: async () => {},
  };
  return {
    getLastRawJsonData: () =>
      smState.raw ? { rawJsonData: smState.raw, selectedPlayerInfo: { playerId: smState.player } } : null,
    stateManagerProxySingleton: proxy,
  };
});

const LOC_IDS = { 'Bottom Left Chest': 1001, 'Top Middle Chest': 1002, 'Bottom Right Chest': 1003, 'Old Chest': 1099 };
const ID_TO_NAME = Object.fromEntries(Object.entries(LOC_IDS).map(([n, id]) => [id, n]));
const ITEM_IDS = { 7: 'Sword', 8: 'Shield' };
vi.mock('../utils/idMapping.js', () => ({
  getItemNameFromServerId: (id) => ITEM_IDS[id] ?? null,
  getLocationNameFromServerId: (id) => ID_TO_NAME[id] ?? `Location ${id}`,
  getServerLocationId: async (name) => LOC_IDS[name] ?? null,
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

import messageHandler, { handleUserLocationCheckForClient } from './messageHandler.js';
import {
  OFFLINE_ORIGINATOR,
  captureRecord,
  mergeRecord,
  pickPass,
} from './offlineProgress.js';

const SEED = '14089154938208861744';
const GOAL = 'Final Boss Defeated';

/** An APQuest-shaped document for players 1 and 2 (the combined doc); `player` is the one loaded. */
const questDoc = ({ seed = SEED } = {}) => {
  const regionsFor = (p) => ({
    Overworld: { locations: [
      { name: 'Bottom Left Chest', id: 1001, item: { name: 'Sword', player: p } },
      { name: 'Top Middle Chest', id: 1002, item: { name: 'Shield', player: p } },
      { name: 'Bottom Right Chest', id: 1003, item: { name: 'Key', player: p === 1 ? 2 : 1 } },
      { name: 'Old Chest', id: 1099, item: { name: 'Junk', player: p } },
      { name: 'Rock Event', id: null, event: true, item: { name: 'Rock', player: p } },
    ] },
    'Final Boss Room': { locations: [
      { name: GOAL, id: null, event: true, locked: true, item: { name: 'Victory', player: p },
        access_rule: { rule: 'HasAll', args: { item_names: ['Shield', 'Sword'] } } },
    ] },
  });
  return {
    ...(seed === null ? {} : { seed_name: seed }),
    player_names: { 1: 'Player1', 2: 'Player2' },
    world: { 1: { game: 'APQuest' }, 2: { game: 'APQuest' } },
    game_info: {
      1: { completion_condition: { rule: 'Has', args: { item_name: 'Victory' } } },
      2: { completion_condition: { rule: 'Has', args: { item_name: 'Victory' } } },
    },
    regions: { 1: regionsFor(1), 2: regionsFor(2) },
  };
};

let busEvents;
let subscribers;
let dispatcher;
const frames = (cmd) => connectionMock.send.mock.calls.map(([f]) => f).flat().filter((f) => f.cmd === cmd);
const sentIds = () => frames('LocationChecks').flatMap((f) => f.locations);
const goalFrames = () => frames('StatusUpdate').filter((f) => f.status === 30);
const published = (name) => busEvents.filter((e) => e.name === name).map((e) => e.data);
const consoleLines = () => published('ui:printToConsole').map((d) => d.message);
const sentLines = () => consoleLines().filter((l) => /^(Sent|Sending the rest|None of your)/.test(l));

/** Offline play on the loaded doc: what the state manager holds when RoomInfo arrives. */
const playOffline = (doc, player, checked, reach = {}) => {
  smState.raw = doc;
  smState.player = player;
  smState.checked = checked;
  smState.reachability = reach;
};

/** RoomInfo: the capture (the connect flow itself is stubbed out). */
const roomInfo = (seed = SEED) => {
  messageHandler.processMessage({ cmd: 'RoomInfo', seed_name: seed, games: ['APQuest'] });
};

/** The Connected packet of slot 1. */
const connectedPacket = () => ({
  cmd: 'Connected', slot: 1, team: 0, players: [{ slot: 1, team: 0, name: 'Player1' }],
  slot_info: { 1: { name: 'Player1', game: 'APQuest', type: 1 } },
  missing_locations: Object.values(LOC_IDS), checked_locations: [],
});
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));

/** The Connected reset: the state manager then holds only the server's state. Ends when the send it starts has run. */
const connected = async ({ slot = 1, name = `Player${slot}`, game = 'APQuest', checked = [], missing } = {}) => {
  const all = Object.values(LOC_IDS);
  const missingIds = missing ?? all.filter((id) => !checked.includes(id));
  smState.checked = checked.map((id) => ID_TO_NAME[id]);
  for (const id of checked) smState.reachability[ID_TO_NAME[id]] = 'checked';
  messageHandler.clientSlotName = name;
  await messageHandler._handleConnected({
    cmd: 'Connected', slot, team: 0,
    players: [{ slot, team: 0, name }],
    slot_info: { [String(slot)]: { name, game, type: 1 } },
    missing_locations: missingIds,
    checked_locations: checked,
  });
  await messageHandler._offlinePassChain; // the send the connect started
};

const received = async (index, items) => {
  await messageHandler._handleReceivedItems({ cmd: 'ReceivedItems', index, items });
  await messageHandler._offlinePassChain;
};

/** Arm the exact-seed goal record, as _connectWithLoadedRules does for the marked copy. */
const armGoal = (doc, slot = 1) => {
  const goal = messageHandler._deriveAndMarkGoal(doc, slot, 'APQuest');
  messageHandler._upstreamGoal = { goal, doc, slot: String(slot), seedName: SEED };
};

beforeEach(() => {
  connectionMock.isConnected.mockReturnValue(true);
  connectionMock.send.mockClear();
  smState.reachability = {};
  smState.checked = [];
  smState.raw = null;
  smState.player = null;
  smState.hangPings = 0;
  smState.hangPassPing = false;
  busEvents = [];
  subscribers = new Map();
  dispatcher = {
    // Only an ID-less check reaches here while connected (the state manager's local check). A Loop-mode
    // dispatcher would swallow a user:locationCheck; the push never goes through it for an ID check.
    publishToNextModule: vi.fn((_mod, _ev, data) => {
      if (smState.reachability[data.locationName] === 'reachable') smState.reachability[data.locationName] = 'checked';
    }),
  };
  messageHandler.eventBus = {
    publish: (name, data) => {
      busEvents.push({ name, data });
      for (const fn of subscribers.get(name) || []) fn(data);
    },
    subscribe: (name, fn) => {
      if (!subscribers.has(name)) subscribers.set(name, []);
      subscribers.get(name).push(fn);
      return () => subscribers.set(name, subscribers.get(name).filter((f) => f !== fn));
    },
  };
  messageHandler._subscribeToConnectionEvents();
  messageHandler.dispatcher = dispatcher;
  messageHandler._connectForRoom = vi.fn();
  messageHandler._requestDataPackage = vi.fn();
  messageHandler.clientSlot = null;
  messageHandler.clientTeam = null;
  messageHandler.clientSlotName = 'Player1';
  messageHandler.slotInfo = {};
  messageHandler._serverBuild = null;
  messageHandler._rulesWait = null;
  messageHandler._heldGameChecks = [];
  messageHandler._upstreamGoal = null;
  messageHandler._offlineRecords = new Map();
  messageHandler._offlineGameReported = new Set();
  messageHandler._offlinePassChain = Promise.resolve();
  messageHandler._offlinePassWaiting = false;
  messageHandler._offlineCountSaid = false;
  messageHandler._offlineStepTimeoutMs = 50;
  messageHandler._clientRulesSources = new Set();
  messageHandler._goalReportedRooms = new Set();
  messageHandler.scoutedLocations = new Map();
});

const ALL_IN_LOGIC = { 'Bottom Left Chest': 'reachable', 'Top Middle Chest': 'reachable', 'Old Chest': 'reachable' };

describe('the record: captured at RoomInfo, from the offline state', () => {
  it('RoomInfo captures the ID-bearing checks in check order (+ the goal), before the connect flow runs', () => {
    playOffline(questDoc(), 1, ['Top Middle Chest', 'Rock Event', 'Bottom Left Chest', GOAL]);
    roomInfo();
    const [record] = [...messageHandler._offlineRecords.values()];
    expect(record).toMatchObject({ seedName: SEED, slot: '1', game: 'APQuest', playerName: 'Player1', goalLocation: GOAL });
    expect(record.names).toEqual(['Top Middle Chest', 'Bottom Left Chest', GOAL]); // the event re-derives: not kept
    expect(messageHandler._connectForRoom).toHaveBeenCalledTimes(1);
  });

  it('a seedless document gives no record (it describes no room)', () => {
    playOffline(questDoc({ seed: null }), 1, ['Bottom Left Chest']);
    roomInfo();
    expect(messageHandler._offlineRecords.size).toBe(0);
  });

  it('a second capture of the same document is merged, never replaced (a capture after a reset loses nothing)', () => {
    const a = captureRecord(questDoc(), 1, ['Bottom Left Chest']);
    const b = captureRecord(questDoc(), 1, ['Top Middle Chest', 'Bottom Left Chest']);
    a.started = true;
    const merged = mergeRecord(a, b);
    expect(merged.names).toEqual(['Bottom Left Chest', 'Top Middle Chest']);
    expect(merged.started).toBe(true);
  });
});

describe('sent at connect without asking: exact identity only', () => {
  it('slot 1, exact seed: the first connect sends, with no answer from the player', async () => {
    playOffline(questDoc(), 1, ['Top Middle Chest', 'Bottom Left Chest'], { ...ALL_IN_LOGIC });
    roomInfo();
    expect(sentIds()).toEqual([]); // nothing before the server has logged the slot in
    await connected({ slot: 1 });
    expect(sentIds()).toEqual([1002, 1001]); // in check order
    expect(sentLines()).toEqual(['Sent 2 offline check(s).']);
    expect(busEvents.filter((e) => e.name.startsWith('client:offline'))).toEqual([]); // no question anywhere
  });

  it('slot 2 of the combined document (player 2 loaded) at its own slot: sent', async () => {
    playOffline(questDoc(), 2, ['Top Middle Chest'], { ...ALL_IN_LOGIC });
    roomInfo();
    await connected({ slot: 2 });
    expect(sentIds()).toEqual([1002]);
  });

  it('the pass is not awaited by the Connected handling (the held ReceivedItems of a build waits for that)', async () => {
    let finish;
    const pass = vi.spyOn(messageHandler, '_offlineProgressPass').mockImplementation(() => new Promise((r) => { finish = r; }));
    try {
      playOffline(questDoc(), 1, ['Bottom Left Chest'], { ...ALL_IN_LOGIC });
      roomInfo();
      await messageHandler._handleConnected(connectedPacket());
      await Promise.resolve();
      expect(pass).toHaveBeenCalledTimes(1); // started, and still running
      finish();
      await messageHandler._offlinePassChain;
    } finally {
      pass.mockRestore();
    }
  });

  it.each([
    ['another seed (the warning-but-allowed load)', () => roomInfo('99999'), { slot: 1 }],
    ["another player's document (Player1's doc, slot 2)", () => roomInfo(), { slot: 2 }],
    ['another slot, same player name and game', () => roomInfo(), { slot: 2, name: 'Player1' }],
    ['the same slot under another player name', () => roomInfo(), { slot: 1, name: 'Someone' }],
    ['another game at the slot', () => roomInfo(), { slot: 1, game: 'ChecksFinder' }],
  ])('%s: nothing sent, now or on a delivery', async (_l, room, conn) => {
    playOffline(questDoc(), 1, ['Bottom Left Chest'], { ...ALL_IN_LOGIC });
    room();
    if (conn.name) messageHandler.clientSlotName = conn.name;
    await connected(conn);
    await received(1, [{ item: 7, location: -1, player: 2 }]);
    expect(sentLines()).toEqual([]);
    expect(sentIds()).toEqual([]);
  });

  it('a check the server already has (a !collect, another tab) is not counted or sent', async () => {
    playOffline(questDoc(), 1, ['Bottom Left Chest', 'Top Middle Chest'], { ...ALL_IN_LOGIC });
    roomInfo();
    await connected({ slot: 1, checked: [1001] });
    expect(sentIds()).toEqual([1002]);
    expect(sentLines()).toEqual(['Sent 1 offline check(s).']);
  });

  it('a check this room has no location for is dropped with one console line', async () => {
    playOffline(questDoc(), 1, ['Old Chest', 'Bottom Left Chest'], { ...ALL_IN_LOGIC });
    roomInfo();
    await connected({ slot: 1, missing: [1001, 1002, 1003] }); // 1099 is not in this room
    expect(consoleLines().filter((l) => l.startsWith('Not sent: 1 offline check(s) this room has no location for ("Old Chest")'))).toHaveLength(1);
    expect(sentIds()).toEqual([1001]);
  });

  it('nothing to send when every offline check is on the server', async () => {
    playOffline(questDoc(), 1, ['Bottom Left Chest'], { ...ALL_IN_LOGIC });
    roomInfo();
    await connected({ slot: 1, checked: [1001] });
    expect(sentIds()).toEqual([]);
    expect(messageHandler._offlineRecords.size).toBe(0);
  });
});

describe('offlineChecksToSend: read by another module at the join', () => {
  it('counts what a pass would send (in logic), for this exact room only, and changes and sends nothing', async () => {
    playOffline(questDoc(), '1', ['Bottom Left Chest', 'Top Middle Chest', GOAL]);
    roomInfo();
    messageHandler.clientSlot = 1;
    messageHandler.slotInfo = connectedPacket().slot_info;
    messageHandler.serverLocationNameToId = new Map(Object.entries(LOC_IDS));
    messageHandler._roomCheckedIds = new Set();
    smState.reachability = { 'Bottom Left Chest': 'reachable', 'Top Middle Chest': 'unreachable' };
    const before = JSON.stringify([...messageHandler._offlineRecords.values()]);
    expect(messageHandler.offlineChecksToSend()).toBe(1);
    messageHandler._roomCheckedIds = new Set([1001]);
    expect(messageHandler.offlineChecksToSend()).toBe(0);
    messageHandler._roomCheckedIds = new Set();
    messageHandler.roomInfo = { ...messageHandler.roomInfo, seed_name: 'another' };
    expect(messageHandler.offlineChecksToSend()).toBe(0);
    expect(JSON.stringify([...messageHandler._offlineRecords.values()])).toBe(before);
    expect(sentIds()).toEqual([]);
  });
});

describe('the send: passes through the ordinary path, never out of logic', () => {
  it('sends what is in logic now, keeps the rest, and sends it when a ReceivedItems puts it in logic', async () => {
    playOffline(questDoc(), 1, ['Bottom Left Chest', 'Top Middle Chest']);
    roomInfo();
    smState.reachability = { 'Bottom Left Chest': 'reachable', 'Top Middle Chest': 'unreachable' };
    await connected({ slot: 1 });
    expect(sentIds()).toEqual([1001]);
    expect(consoleLines().at(-1)).toMatch(/Sent 1 offline check\(s\)\. Still out of logic: 1; kept/);
    expect(published('client:locationCheckRefused')).toEqual([]); // a pass never asks the gate for an out-of-logic one
    // Our own Sword comes back; logic now reaches the other chest.
    smState.reachability['Top Middle Chest'] = 'reachable';
    await received(1, [{ item: 7, location: 1001, player: 1 }]);
    expect(sentIds()).toEqual([1001, 1002]);
  });

  it('a check that stays out of logic is never sent, however many items arrive', async () => {
    playOffline(questDoc(), 1, ['Top Middle Chest']);
    roomInfo();
    smState.reachability = { 'Top Middle Chest': 'unreachable' };
    await connected({ slot: 1 });
    for (let i = 1; i <= 3; i += 1) await received(i, [{ item: 8, location: -1, player: 2 }]);
    expect(sentIds()).toEqual([]);
    expect(messageHandler._offlineRecords.size).toBe(1); // still kept for this session
  });

  it('nothing in logic at connect: one line says so, once per connect, not at every pass that sends nothing', async () => {
    const none = (n) =>
      `None of your ${n} offline check(s) is in logic yet; kept, and sent once the items you receive put them in logic (until the page is reloaded).`;
    playOffline(questDoc(), 1, ['Bottom Left Chest', 'Top Middle Chest'], { 'Bottom Left Chest': 'unreachable', 'Top Middle Chest': 'unreachable' });
    roomInfo();
    await connected({ slot: 1 });
    expect(sentLines()).toEqual([none(2)]);
    await received(1, [{ item: 8, location: -1, player: 2 }]);
    await received(2, [{ item: 8, location: -1, player: 2 }]);
    expect(sentLines()).toEqual([none(2)]);
    smState.checked = [];
    roomInfo();
    await connected({ slot: 1 }); // the next connect says it again
    expect(sentLines()).toEqual([none(2), 'Sending the rest of your offline checks (2).', none(2)]);
    expect(sentIds()).toEqual([]);
  });

  it.each([
    ['puts them in logic: only "Sent" is said', 'reachable', /^Sent 1 offline check\(s\)\.$/],
    ['does not: one line, after the list', 'unreachable', /^None of your 1 offline check\(s\) is in logic yet;/],
  ])("the connect's own item list arrives with Connected and %s", async (_l, after, line) => {
    const apply = vi.spyOn(messageHandler.stateManager, 'applyRuntimeStateData').mockImplementation((p) => {
      if (p.receivedItemsForProcessing) smState.reachability['Top Middle Chest'] = after;
    });
    try {
      playOffline(questDoc(), 1, ['Top Middle Chest'], { 'Top Middle Chest': 'unreachable' });
      roomInfo();
      messageHandler.processMessage(connectedPacket());
      messageHandler.processMessage({ cmd: 'ReceivedItems', index: 0, items: [{ item: 8, location: -1, player: 2 }] });
      await tick(40);
      await messageHandler._offlinePassChain;
      expect(sentLines()).toHaveLength(1);
      expect(sentLines()[0]).toMatch(line);
    } finally {
      apply.mockRestore();
    }
  });

  it('a pass that sends nothing after one that sent some adds no line', async () => {
    playOffline(questDoc(), 1, ['Bottom Left Chest', 'Top Middle Chest'], { 'Bottom Left Chest': 'reachable', 'Top Middle Chest': 'unreachable' });
    roomInfo();
    await connected({ slot: 1 });
    await received(1, [{ item: 8, location: -1, player: 2 }]);
    expect(sentLines()).toHaveLength(1);
    expect(sentLines()[0]).toMatch(/^Sent 1 offline check\(s\)\. Still out of logic: 1;/);
  });

  it('a burst of deliveries asks for many passes; at most one runs and one waits (live: MW-P3 crawled otherwise)', async () => {
    const pass = vi.spyOn(messageHandler, '_offlineProgressPass').mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
    try {
      for (let i = 0; i < 20; i += 1) messageHandler._queueOfflinePass();
      await messageHandler._offlinePassChain;
      expect(pass).toHaveBeenCalledTimes(1);
      messageHandler._queueOfflinePass();
      await messageHandler._offlinePassChain;
      expect(pass).toHaveBeenCalledTimes(2);
    } finally {
      pass.mockRestore();
    }
  });

  it('a gate call that never settles does not hold the push: the rest go, the stuck one is retried next pass', async () => {
    playOffline(questDoc(), 1, ['Bottom Left Chest', 'Top Middle Chest'], { ...ALL_IN_LOGIC });
    roomInfo();
    smState.hangPings = 1;
    await connected({ slot: 1 });
    expect(sentIds()).toEqual([1002]);
    expect(messageHandler._offlineInFlight.has('Bottom Left Chest')).toBe(false);
    await received(1, [{ item: 8, location: 1002, player: 1 }]);
    expect(sentIds()).toEqual([1002, 1001]);
  });

  it("the pass's own snapshot ping never settling does not hold the push either", async () => {
    playOffline(questDoc(), 1, ['Bottom Left Chest'], { ...ALL_IN_LOGIC });
    roomInfo();
    smState.hangPassPing = true;
    await connected({ slot: 1 });
    expect(sentIds()).toEqual([1001]);
  });

  it('every pushed check is a direct handler call (originator OfflineProgress): Loop mode never sees it', async () => {
    playOffline(questDoc(), 1, ['Bottom Left Chest', 'Top Middle Chest'], { ...ALL_IN_LOGIC });
    roomInfo();
    await connected({ slot: 1 });
    expect(sentIds()).toEqual([1001, 1002]);
    expect(dispatcher.publishToNextModule).not.toHaveBeenCalled();
  });

  it('a pickup the GAME reported offline stays exempt from the gate when pushed', async () => {
    playOffline(questDoc(), 1, []);
    connectionMock.isConnected.mockReturnValue(false);
    await handleUserLocationCheckForClient({ locationName: 'Top Middle Chest', reportedByGame: true }, 'user:locationCheck');
    await handleUserLocationCheckForClient({ locationName: 'Bottom Left Chest', originator: 'LocationCardClick' }, 'user:locationCheck');
    smState.checked = ['Top Middle Chest', 'Bottom Left Chest'];
    connectionMock.isConnected.mockReturnValue(true);
    roomInfo();
    smState.reachability = { 'Top Middle Chest': 'unreachable', 'Bottom Left Chest': 'unreachable' };
    await connected({ slot: 1 });
    expect(sentIds()).toEqual([1002]); // the click stays pending: out of logic
  });

  it('all confirmed: the record ends with one console line', async () => {
    playOffline(questDoc(), 1, ['Bottom Left Chest'], { ...ALL_IN_LOGIC });
    roomInfo();
    await connected({ slot: 1 });
    await messageHandler._handleRoomUpdate({ cmd: 'RoomUpdate', checked_locations: [1001] });
    await messageHandler._offlinePassChain;
    expect(consoleLines()).toContain('All your offline checks are on the server.');
    expect(messageHandler._offlineRecords.size).toBe(0);
  });
});

describe('a server build; a connection that goes away in the middle of a pass', () => {
  it('the item list held during a server build is applied before the checks have all gone out', async () => {
    playOffline(questDoc(), 1, ['Bottom Left Chest', 'Top Middle Chest'], { ...ALL_IN_LOGIC });
    roomInfo();
    smState.hangPings = 1; // the first check waits, so the push is still running
    messageHandler._offlineStepTimeoutMs = 10_000;
    const held = { cmd: 'ReceivedItems', index: 0, items: [{ item: 7, location: -1, player: 2 }] };
    messageHandler._serverBuild = { game: 'APQuest', connected: connectedPacket(), held: [held], timer: null };
    const applied = vi.spyOn(messageHandler.stateManager, 'applyRuntimeStateData');
    try {
      await messageHandler._completeServerBuild(null, { useLoaded: true });
      await tick();
      const lists = applied.mock.calls.map(([p]) => p.receivedItemsForProcessing).filter(Boolean);
      expect(lists.map((l) => l.map((d) => d.itemName))).toEqual([['Sword']]);
      expect(sentIds()).toEqual([]); // none has gone out yet
      smState.releaseGate();
      await messageHandler._offlinePassChain;
      expect(sentIds()).toEqual([1001, 1002]);
    } finally {
      applied.mockRestore();
    }
  });

  it.each([
    ['the gate answers after the reconnect', { limit: 10_000, downFor: 0, releaseWhileDown: false }],
    ['the gate answers while the socket is down', { limit: 10_000, downFor: 5, releaseWhileDown: true }],
    ['the step limit passes while the socket is down', { limit: 20, downFor: 60, releaseWhileDown: false }],
  ])('%s: each check goes out once, and the console is right', async (_l, { limit, downFor, releaseWhileDown }) => {
    playOffline(questDoc(), 1, ['Bottom Left Chest', 'Top Middle Chest', 'Old Chest'], { ...ALL_IN_LOGIC });
    roomInfo();
    messageHandler._offlineStepTimeoutMs = limit;
    smState.hangPings = 1;
    await messageHandler._handleConnected(connectedPacket());
    await tick();
    connectionMock.isConnected.mockReturnValue(false);
    messageHandler.eventBus.publish('connection:close', {});
    if (releaseWhileDown) smState.releaseGate();
    await tick(downFor);
    connectionMock.isConnected.mockReturnValue(true);
    smState.checked = [];
    roomInfo();
    await messageHandler._handleConnected(connectedPacket());
    smState.releaseGate();
    await messageHandler._offlinePassChain;
    await tick(20);
    expect(sentIds()).toEqual([1001, 1002, 1099]);
    expect(sentLines()).toEqual(['Sending the rest of your offline checks (3).', 'Sent 3 offline check(s).']);
  });

  it('dropped after the first check went out: the line says what went, and nothing about logic', async () => {
    playOffline(questDoc(), 1, ['Bottom Left Chest', 'Top Middle Chest'], { ...ALL_IN_LOGIC });
    roomInfo();
    connectionMock.send.mockImplementation(([f]) => {
      if (f.cmd === 'LocationChecks') connectionMock.isConnected.mockReturnValue(false);
      return true;
    });
    try {
      await connected({ slot: 1 });
    } finally {
      connectionMock.send.mockImplementation(() => true);
    }
    expect(sentIds()).toEqual([1001]);
    expect(sentLines()).toEqual(['Sent 1 offline check(s).']);
  });
});

describe('the goal', () => {
  it('sent too, last, and reported exactly once (verify_stale_offline: 0 before, 1 after)', async () => {
    const doc = questDoc();
    playOffline(doc, 1, [GOAL, 'Bottom Left Chest', 'Top Middle Chest']);
    roomInfo();
    armGoal(doc);
    smState.reachability = { ...ALL_IN_LOGIC, [GOAL]: 'reachable' };
    expect(goalFrames()).toEqual([]);
    await connected({ slot: 1 });
    expect(sentIds()).toEqual([1001, 1002]);
    expect(goalFrames()).toEqual([]); // ⚖ the maintainer 2026-12-16: only after the server has confirmed the others
    await received(1, [{ item: 7, location: 1001, player: 1 }]);
    expect(goalFrames()).toEqual([]);
    // Live-found (APQ-s1): the ID-less goal stays checked locally and the server never echoes it, so the next
    // RoomInfo re-captures it. A goal this session already reported is never sent again.
    await messageHandler._handleRoomUpdate({ cmd: 'RoomUpdate', checked_locations: [1001, 1002] });
    await messageHandler._offlinePassChain;
    expect(goalFrames()).toHaveLength(1);
    expect(messageHandler._offlineRecords.size).toBe(0);
    smState.checked = ['Bottom Left Chest', 'Top Middle Chest', GOAL];
    roomInfo();
    smState.reachability[GOAL] = 'reachable'; // the Connected reset un-checks it
    await connected({ slot: 1, checked: [1001, 1002] });
    expect(goalFrames()).toHaveLength(1);
  });

  it('pickPass sends the goal last within a pass', () => {
    const pending = [
      { name: GOAL, id: null, goal: true, reportedByGame: false },
      { name: 'Bottom Left Chest', id: 1001, goal: false, reportedByGame: false },
    ];
    const picked = pickPass(pending, { reachability: { [GOAL]: 'reachable', 'Bottom Left Chest': 'reachable' }, inFlight: new Set() });
    expect(picked.map((e) => e.name)).toEqual(['Bottom Left Chest', GOAL]);
  });
});

describe('other rules, a reconnect', () => {
  it("the player loading other rules discards the record; the connect flow's own load does not", async () => {
    playOffline(questDoc(), 1, ['Bottom Left Chest'], { ...ALL_IN_LOGIC });
    roomInfo();
    messageHandler._clientRulesSources.add('rules:marked-copy');
    messageHandler.eventBus.publish('stateManager:rulesLoaded', { source: 'rules:marked-copy' });
    expect(messageHandler._offlineRecords.size).toBe(1);
    messageHandler.eventBus.publish('stateManager:rulesLoaded', { source: './presets/other/rules.json' });
    expect(messageHandler._offlineRecords.size).toBe(0);
    expect(consoleLines()).toContain('Discarded your offline checks: other rules were loaded.');
    smState.checked = [];
    await connected({ slot: 1 });
    expect(sentIds()).toEqual([]);
  });

  it('a reconnect mid-push: the confirmed check is not re-sent, the rest goes', async () => {
    playOffline(questDoc(), 1, ['Bottom Left Chest', 'Top Middle Chest']);
    roomInfo();
    smState.reachability = { 'Bottom Left Chest': 'reachable', 'Top Middle Chest': 'unreachable' };
    await connected({ slot: 1 });
    expect(sentIds()).toEqual([1001]);
    // The socket drops; the server had confirmed 1001. Reconnect.
    smState.checked = ['Bottom Left Chest'];
    roomInfo();
    smState.reachability = { 'Top Middle Chest': 'reachable' };
    await connected({ slot: 1, checked: [1001] });
    await messageHandler._offlinePassChain;
    expect(sentIds()).toEqual([1001, 1002]);
    expect(consoleLines()).toContain('Sending the rest of your offline checks (1).');
  });

  it('a push sent but never confirmed before the drop is sent again after the reconnect (the server dedupes)', async () => {
    playOffline(questDoc(), 1, ['Bottom Left Chest'], { ...ALL_IN_LOGIC });
    roomInfo();
    await connected({ slot: 1 });
    smState.checked = [];
    roomInfo();
    smState.reachability = { ...ALL_IN_LOGIC };
    await connected({ slot: 1 });
    await messageHandler._offlinePassChain;
    expect(sentIds()).toEqual([1001, 1001]);
  });

  it('pushed checks carry the OfflineProgress originator', async () => {
    const seen = [];
    const handler = messageHandler._refuseCheck.bind(messageHandler);
    messageHandler._refuseCheck = (name, reason, data) => { seen.push(data.originator); handler(name, reason, data); };
    try {
      playOffline(questDoc(), 1, ['Bottom Left Chest'], { 'Bottom Left Chest': 'reachable' });
      roomInfo();
      // The snapshot flips between the pass's read and the gate's: the gate still refuses.
      const original = smState.reachability;
      let reads = 0;
      Object.defineProperty(smState, 'reachability', {
        configurable: true,
        get: () => (reads++ === 0 ? original : { 'Bottom Left Chest': 'unreachable' }),
        set: () => {},
      });
      await connected({ slot: 1 });
    } finally {
      delete messageHandler._refuseCheck;
      delete smState.reachability;
      smState.reachability = {};
    }
    expect(seen).toEqual([OFFLINE_ORIGINATOR]);
    expect(sentIds()).toEqual([]);
    expect(messageHandler._offlineInFlight.has('Bottom Left Chest')).toBe(false); // retried on the next pass
  });
});

describe("the state manager is slow to apply the connect", () => {
  it.each([
    ['the first connect', false],
    ['a reconnect whose sending had started, with items arriving meanwhile', true],
  ])('%s: nothing is judged by the snapshot from before the connect, where every offline check reads checked', async (_l, started) => {
    const proxy = messageHandler.stateManager;
    const answers = [];
    const ping = vi.spyOn(proxy, 'pingWorker').mockImplementation(() => new Promise((r) => answers.push(r)));
    playOffline(questDoc(), 1, ['Bottom Left Chest', 'Top Middle Chest'], { 'Bottom Left Chest': 'checked', 'Top Middle Chest': 'checked' });
    roomInfo();
    try {
      await messageHandler._handleConnected(connectedPacket()); // goes on after the first ping's time limit
      if (started) {
        for (const r of messageHandler._offlineRecords.values()) r.started = true;
        messageHandler._queueOfflinePass(); // as each ReceivedItems and RoomUpdate does
      }
      await tick(150);
      expect(sentIds()).toEqual([]);
      expect(sentLines()).toEqual([]);
      expect(messageHandler._offlineTries.size).toBe(0);
      smState.checked = [];
      smState.reachability = { 'Bottom Left Chest': 'reachable', 'Top Middle Chest': 'unreachable' };
    } finally {
      ping.mockRestore();
    }
    answers.forEach((answer) => answer(true));
    await tick(150);
    await messageHandler._offlinePassChain;
    expect(sentIds()).toEqual([1001]);
  });
});
