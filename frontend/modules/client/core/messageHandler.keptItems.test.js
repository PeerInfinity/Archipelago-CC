/**
 * Kept offline items, the client's side (⚖ the maintainer 2026-12-16; stateManager/core/keptItems.js holds the other):
 * the connect's update names the offline checks; nothing is judged before THIS connect's state is there; and the goal
 * waits until the server has the other offline checks.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const connectionMock = vi.hoisted(() => ({
  isConnected: vi.fn(() => true),
  send: vi.fn(() => true),
  getPassword: () => null,
}));
vi.mock('./apClient.js', () => ({ default: connectionMock }));

const smState = vi.hoisted(() => ({ reachability: {}, checked: [], raw: null, player: null, hangPings: 0, applied: [] }));
vi.mock('../../stateManager/index.js', () => {
  const proxy = {
    pingWorker: (label) => {
      // A worker too slow to answer: the ping times out (stateManagerProxy rejects it).
      if (smState.slow) return new Promise((_r, reject) => setTimeout(() => reject(new Error('ping timeout')), 20));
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
    applyRuntimeStateData: (payload) => { smState.applied.push(payload); },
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
import { checksHoldingGoal } from './offlineProgress.js';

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
      { name: 'Rock Event', id: null, event: true, event_kind: 'game_state', item: { name: 'Rock', player: p } },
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
/**
 * Time is the test's own: it passes only here, for the timers and Date.now together. On real time a timer can end 1 ms
 * early by Date.now(); a check sent 1 ms after another was then left out of the question the test answers, and the goal
 * waited for a second question that nobody answered.
 */
const tick = (ms) => vi.advanceTimersByTimeAsync(ms);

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
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  connectionMock.isConnected.mockReturnValue(true);
  connectionMock.send.mockClear();
  smState.reachability = {};
  smState.checked = [];
  smState.raw = null;
  smState.player = null;
  smState.hangPings = 0;
  smState.hangPassPing = false;
  smState.slow = false;
  smState.applied = [];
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
  messageHandler._connectState = null;
  messageHandler._clearHeldGoal();
  messageHandler._goalWaitMs = 60_000;
});
afterEach(() => {
  vi.useRealTimers();
});


const A = 'Bottom Left Chest';
const B = 'Top Middle Chest';
const IN_LOGIC = { [A]: 'reachable', [B]: 'reachable' };
const snapshot = (reach) => { smState.checked = []; smState.reachability = reach; };
const confirm = async (...ids) => {
  await messageHandler._handleRoomUpdate({ cmd: 'RoomUpdate', checked_locations: ids });
  await messageHandler._offlinePassChain;
};
/** Offline A and B (and the goal when `goal`), then the connect; the state manager then says `reach`. */
const connectAfterOffline = async ({ reach = IN_LOGIC, goal = false, names = [A, B] } = {}) => {
  const doc = questDoc();
  playOffline(doc, 1, goal ? [...names, GOAL] : names);
  roomInfo();
  if (goal !== null) armGoal(doc);
  await connected();
  snapshot({ ...reach });
};
/** The sending starts by itself at the connect; here the passes run again by the state `snapshot` just set. */
const send = () => messageHandler._queueOfflinePass();

describe("the connect's update", () => {
  it('names the offline checks of this room the server lacks, and what the player opened; /sync names them too', async () => {
    const doc = questDoc();
    playOffline(doc, 1, [A, B, 'Rock Event']);
    roomInfo();
    await connected({ checked: [1002] });
    expect(smState.applied).toHaveLength(1);
    expect(smState.applied[0].offline).toEqual({ checks: [A], events: ['Rock Event'] });
    await received(0, []);
    expect(smState.applied[1]).toMatchObject({ resetInventory: true, offline: { checks: [A] } });
  });

  it('names nothing without offline checks, nor for the goal alone or another seed', async () => {
    playOffline(questDoc(), 1, ['Rock Event']);
    roomInfo();
    await connected();
    await connectAfterOffline({ names: [], goal: true });
    playOffline(questDoc(), 1, [A]);
    roomInfo('5');
    await connected();
    expect(smState.applied.map((p) => 'offline' in p)).toEqual([false, false, false]);
  });

  it("items that follow go through the same comparison, with our own places marked as ours", async () => {
    await connectAfterOffline();
    await received(0, []);
    await received(1, [{ item: 7, location: 1001, player: 1 }, { item: 7, location: 1001, player: 2 }, { item: 8, location: -1, player: 1 }, { item: 8, location: -2, player: 0 }]);
    const last = smState.applied.at(-1);
    expect(last.resetInventory).toBe(false);
    expect(last.receivedItemsForProcessing.map((d) => d.fromOwnLocation)).toEqual([true, false, false, false]);
  });

  it("a confirmed place that holds another player's item: the kept item is taken off, and not named again", async () => {
    await connectAfterOffline();
    messageHandler.scoutedLocations = new Map([[1001, { locationId: 1001, player: 2 }], [1002, { locationId: 1002, player: 1 }]]);
    await confirm(1002);
    expect(smState.applied.some((p) => p.keptItemsGone)).toBe(false);
    await received(0, []);
    expect(smState.applied.at(-1).offline).toBeUndefined();
    messageHandler._keptNames = new Set([A]);
    await confirm(1001);
    expect(smState.applied.at(-1)).toEqual({ resetInventory: false, keptItemsGone: [A] });
  });
});

describe("a late state (the worker answers no ping in time): nothing is judged by the state before the connect", () => {
  const late = async () => {
    playOffline(questDoc(), 1, [A, B], { [A]: 'checked', [B]: 'checked' });
    roomInfo();
    smState.slow = true;
    const handled = messageHandler._handleConnected(connectedPacket());
    await tick(20); // the first ping runs into its time limit
    await handled;
  };
  const arrives = async (reach) => { smState.slow = false; snapshot(reach); await tick(150); await messageHandler._offlinePassChain; };
  const click = (name) => handleUserLocationCheckForClient({ locationName: name, originator: 'test' }, 'user:locationCheck');

  it('the offline checks go once it is there, and only those in logic', async () => {
    await late();
    messageHandler._queueOfflinePass();
    await received(3, []);
    await tick(100);
    expect(sentIds()).toEqual([]);
    await arrives({ [A]: 'reachable', [B]: 'unreachable' }); // its arrival alone starts the pass
    expect(sentIds()).toEqual([1001]);
  });

  it("a player's click waits for it, then is sent or refused by it", async () => {
    await late();
    const clicks = Promise.all([click(A), click(B)]);
    await tick(100);
    expect(sentIds()).toEqual([]);
    await arrives({ [A]: 'reachable', [B]: 'unreachable' });
    await clicks;
    expect(new Set(sentIds())).toEqual(new Set([1001])); // A was played offline too: its own send may go out beside the click
    expect(published('client:locationCheckRefused')).toHaveLength(1);
  });

  it('a goal asked for meanwhile goes as soon as it shows that no offline check is in logic, without the timer', async () => {
    await late();
    expect(messageHandler.reportGoal()).toBe(false);
    await arrives({ [A]: 'unreachable', [B]: 'unreachable' });
    expect(goalFrames()).toHaveLength(1);
  });

  it('the connection ends first: the click is a check made offline', async () => {
    await late();
    const clicked = click(A);
    connectionMock.isConnected.mockReturnValue(false);
    messageHandler.eventBus.publish('connection:close', {});
    await tick(100);
    await clicked;
    expect(sentIds()).toEqual([]);
    expect(dispatcher.publishToNextModule.mock.calls.map((c) => c[2].locationName)).toEqual([A]);
  });

  it("the connection ends first: an offline pass's check is left for the next connection's pass", async () => {
    await late();
    const pushed = handleUserLocationCheckForClient({ locationName: A, originator: 'OfflineProgress' }, 'user:locationCheck', { stillWanted: () => false });
    connectionMock.isConnected.mockReturnValue(false);
    messageHandler.eventBus.publish('connection:close', {});
    await tick(100);
    await pushed;
    expect(sentIds()).toEqual([]);
    expect(dispatcher.publishToNextModule).not.toHaveBeenCalled();
  });

  it('the update fails in the worker: the click is refused, and no offline check is sent', async () => {
    await late();
    const clicked = click(A);
    messageHandler.eventBus.publish('stateManager:workerError', { originalCommand: 'applyRuntimeState' });
    await tick(100);
    await clicked;
    await arrives({ [A]: 'checked', [B]: 'checked' });
    expect(sentIds()).toEqual([]);
    expect(published('client:locationCheckRefused')).toHaveLength(1);
  });
});

describe('the goal waits until the server has the other offline checks', () => {
  it('a goal a game asked for once goes out with the last confirmation, without being asked again', async () => {
    await connectAfterOffline({ goal: null });
    await send();
    expect(messageHandler.reportGoal()).toBe(false);
    await confirm(1001);
    expect(goalFrames()).toEqual([]);
    await confirm(1001, 1002);
    expect(goalFrames()).toHaveLength(1);
  });

  it('a click on the goal says what it waits for; the last confirmation sends it', async () => {
    await connectAfterOffline();
    smState.reachability[GOAL] = 'reachable';
    await send();
    await handleUserLocationCheckForClient({ locationName: GOAL, originator: 'test' }, 'user:locationCheck');
    expect(consoleLines().at(-1)).toBe(`"${GOAL}" is checked. The goal is sent once the server has your offline checks.`);
    expect(goalFrames()).toEqual([]);
    await confirm(1001, 1002);
    expect(goalFrames()).toHaveLength(1);
    expect(consoleLines().some((l) => l.startsWith('Goal sent: '))).toBe(true);
  });

  it('a goal among the offline checks is not counted as out of logic while it waits', async () => {
    await connectAfterOffline({ goal: true, reach: { ...IN_LOGIC, [GOAL]: 'reachable' } });
    await send();
    expect(sentLines().at(-1)).toBe('Sent 2 offline check(s).');
    expect(dispatcher.publishToNextModule).not.toHaveBeenCalled(); // not even checked locally
  });

  it('a check out of logic, refused by the gate, or unknown to this room does not hold it', async () => {
    await connectAfterOffline({ goal: null, reach: { [A]: 'unreachable', [B]: 'reachable' } });
    await send();
    messageHandler._offlineTries.get(B).refused = true;
    expect(messageHandler.reportGoal()).toBe(true);
    const held = (tries, reach) => checksHoldingGoal([{ name: A, id: 1, goal: false }], { reachability: { [A]: reach }, tries, now: 100, limitMs: 30 }).length;
    expect(held(new Map(), 'reachable')).toBe(1);
    expect(held(new Map(), 'unreachable')).toBe(0);
    expect(held(new Map([[A, { at: 0 }]]), 'unreachable')).toBe(1); // on its way: logic no longer matters
  });

  it('a half-dead connection (no answer at all): the checks are sent again, the goal never goes; the disconnect ends it', async () => {
    messageHandler._goalWaitMs = 30;
    await connectAfterOffline({ goal: null });
    await send();
    messageHandler.reportGoal();
    await tick(200);
    expect(sentIds().slice(0, 4)).toEqual([1001, 1002, 1001, 1002]);
    expect(frames('Get').some((f) => f.goal_wait)).toBe(true);
    expect(goalFrames()).toEqual([]);
    messageHandler.eventBus.publish('connection:close', {});
    const n = connectionMock.send.mock.calls.length;
    await tick(100);
    expect(connectionMock.send.mock.calls).toHaveLength(n);
  });

  it('the server answers but never confirms: the goal goes, one wait after the checks were sent again, not before', async () => {
    messageHandler._goalWaitMs = 80;
    await connectAfterOffline({ goal: null });
    await send();
    messageHandler.reportGoal();
    await tick(79);
    expect(frames('Get').some((f) => f.goal_wait)).toBe(false);
    await tick(1); // sent again, and the question after it
    const probe = frames('Get').filter((f) => f.goal_wait).at(-1);
    expect(sentIds()).toEqual([1001, 1002, 1001, 1002]);
    await tick(30);
    messageHandler.processMessage({ cmd: 'Retrieved', keys: {}, goal_wait: 'some other question' });
    expect([...messageHandler._offlineTries.values()].some((t) => t.answered)).toBe(false);
    messageHandler.processMessage({ cmd: 'Retrieved', keys: {}, goal_wait: probe.goal_wait });
    messageHandler._retryHeldGoal();
    expect(goalFrames()).toEqual([]);
    await tick(49);
    expect(goalFrames()).toEqual([]);
    await tick(1);
    expect(goalFrames()).toHaveLength(1);
  });

  it('without offline checks the goal goes at once', async () => {
    await connected();
    expect(messageHandler.reportGoal()).toBe(true);
  });
});
