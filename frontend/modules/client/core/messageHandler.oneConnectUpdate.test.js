/**
 * ONE STATE UPDATE PER CONNECT (⚖ the maintainer 2026-12-16: "wait for the data to stabilize before using it").
 *
 * The server answers Connect with Connected and, when the slot has items, ReceivedItems index 0, in ONE message. They
 * used to be two state updates: the first reset the inventory, the second filled it, and every listener in between saw
 * a player without items. Here the REAL state manager sits behind a stand-in for its worker (commands run in order,
 * each in a later task, as the proxy's do), and every snapshot it sends is recorded.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const connectionMock = vi.hoisted(() => ({ isConnected: vi.fn(() => true), send: vi.fn(() => true), getPassword: vi.fn(() => null) }));
vi.mock('./apClient.js', () => ({ default: connectionMock }));
const proxy = vi.hoisted(() => ({}));
vi.mock('../../stateManager/index.js', () => ({
  stateManagerProxySingleton: proxy,
  getLastRawJsonData: () => proxy.raw ?? null,
}));
vi.mock('./storage.js', () => ({ default: { getItem: () => null, setItem: () => {}, initialize: () => {} } }));

import { answerGets } from './fixtures/answerGets.js';
import { MessageHandler } from './messageHandler.js';
import { getSlotRulesPending, setSlotRulesPending } from '../../commonUI/rulesPendingNotice.js';
import { StateManager } from '../../stateManager/stateManager.js';
import { evaluateRule } from '../../shared/ruleEngine.js';

const HERE = dirname(fileURLToPath(import.meta.url));
// Player 1 (Mathy, Metamath) of a Metamath + APQuest room: the client can build this game's rules itself.
const DOC = JSON.parse(readFileSync(join(HERE, '..', '..', 'proofShared', 'fixtures', 'metamathRulesBuilder', 'mode3_2p2e4_with_apquest_P1.json'), 'utf8'));
const SEED = DOC.seed_name;
const places = Object.values(DOC.regions['1']).flatMap((r) => r.locations).filter((l) => l.id !== null);
const itemId = Object.fromEntries(Object.values(DOC.items['1']).filter((i) => /^Statement \d+$/.test(i.name)).map((i) => [i.name, i.id]));
const questItems = { Sword: 2, 'Health Upgrade': 5, 'Confetti Cannon': 6 };
const DATA_PACKAGE = { games: {
  Metamath: { item_name_to_id: itemId, location_name_to_id: Object.fromEntries(places.map((l) => [l.name, l.id])) },
  APQuest: { item_name_to_id: questItems, location_name_to_id: {} },
} };
const LOCATION_INFO = { cmd: 'LocationInfo', locations: places.map((l) => ({
  item: l.item.player === 1 ? itemId[l.item.name] : questItems[l.item.name], location: l.id, player: l.item.player,
  flags: { progression: 1, useful: 2, trap: 4 }[DOC.items['1'][l.item.name].classification] ?? 0,
})) };
const ITEMS = Object.keys(itemId).slice(0, 3);
const CHECKED = [places[0]];
const connected = () => ({
  cmd: 'Connected', slot: 1, team: 0, players: [{ team: 0, slot: 1, alias: 'Mathy', name: 'Mathy' }],
  missing_locations: places.filter((l) => !CHECKED.includes(l)).map((l) => l.id), checked_locations: CHECKED.map((l) => l.id),
  slot_data: DOC.world['1'].slot_data,
  slot_info: { 1: { name: 'Mathy', game: 'Metamath', type: 1, group_members: [] }, 2: { name: 'Questy', game: 'APQuest', type: 1, group_members: [] } },
});
const received = (index, names) => ({ cmd: 'ReceivedItems', index, items: names.map((n) => ({ item: itemId[n], location: -2, player: 0, flags: 1 })) });

const tick = () => new Promise((r) => setTimeout(r, 0));
const flush = async (n = 30) => { for (let i = 0; i < n; i += 1) await tick(); };

describe('one state update per connect', () => {
  let sm; let snapshots; let timeline; let handler; let bus; let subs; let worker; let workerAnswers;
  const held = (s) => ITEMS.map((n) => s.inventory[n] ?? 0);
  const deliver = (...packets) => { for (const p of packets) handler.processMessage(p); }; // one server message: one synchronous loop
  const applies = () => timeline.filter((e) => e === 'apply').length;

  beforeEach(() => {
    for (const m of ['warn', 'error', 'log', 'debug', 'info']) vi.spyOn(console, m).mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })));
    setSlotRulesPending(null);
    snapshots = []; timeline = []; subs = new Map(); worker = Promise.resolve(); workerAnswers = true;
    const post = (job) => { worker = worker.then(tick).then(job); return worker; };
    const load = (doc) => {
      sm = new StateManager(evaluateRule, { log() {}, debug() {}, info() {}, warn() {}, error() {} });
      sm.loadFromJSON(structuredClone(doc), '1');
      sm.computeReachableRegions();
      sm.setCommunicationChannel((m) => { if (m.type === 'stateSnapshot') { snapshots.push(m.snapshot); timeline.push('snapshot'); } });
    };
    Object.keys(proxy).forEach((k) => delete proxy[k]);
    Object.assign(proxy, {
      raw: null,
      getStaticData: () => proxy.staticData,
      getGameName: () => proxy.staticData?.game_name ?? null,
      getLatestStateSnapshot: () => snapshots.at(-1) ?? null,
      applyRuntimeStateData: (payload) => { timeline.push('apply'); post(() => sm.applyRuntimeState(structuredClone(payload))); },
      beginBatchUpdate: async () => { post(() => sm.beginBatchUpdate(true)); },
      addItemToInventory: async (n, c) => { post(() => sm.addItemToInventory(n, c)); },
      commitBatchUpdate: async () => { post(() => sm.commitBatchUpdate()); },
      pingWorker: () => (workerAnswers ? post(() => timeline.push('pong')) : Promise.reject(new Error('no answer'))),
    });
    bus = {
      subscribe: (e, cb) => { subs.set(e, [...(subs.get(e) ?? []), cb]); return () => subs.set(e, (subs.get(e) ?? []).filter((x) => x !== cb)); },
      publish: (e, d) => {
        timeline.push(e);
        for (const cb of subs.get(e) ?? []) cb(d);
        if (e === 'files:jsonLoaded') post(() => { load(d.jsonData); proxy.raw = { rawJsonData: d.jsonData, source: d.sourceName, selectedPlayerInfo: { playerId: '1' } }; bus.publish('stateManager:rulesLoaded', { source: d.sourceName }); });
      },
    };
    connectionMock.send.mockClear();
    answerGets(connectionMock, () => handler);
    handler = new MessageHandler();
    handler.setEventBus(bus);
    handler._requestDataPackage = vi.fn();
    handler.clientSlotName = 'Mathy';
    load(DOC);
    proxy.staticData = { game_name: 'Metamath', seed_name: SEED, playerId: '1', world: { 1: { game: 'Metamath' } } };
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); setSlotRulesPending(null); });

  const roomInfo = async () => {
    deliver({ cmd: 'RoomInfo', games: ['Archipelago', 'Metamath'], seed_name: SEED, version: { major: 0, minor: 6, build: 8 } }, { cmd: 'DataPackage', data: DATA_PACKAGE });
    await flush(6);
  };
  /** Another world is loaded: the client builds this slot's rules from the server's data, packets held. */
  const otherWorldLoaded = () => { proxy.staticData = { game_name: 'Adventure', playerId: '1', world: { 1: { game: 'Adventure' } } }; };
  /** What two updates used to leave: the Connected part, then the index-0 resync. */
  const twoUpdates = (names) => {
    const ref = new StateManager(evaluateRule, { log() {}, debug() {}, info() {}, warn() {}, error() {} });
    ref.loadFromJSON(structuredClone(DOC), '1');
    ref.computeReachableRegions();
    ref.applyRuntimeState({ serverCheckedLocationNames: CHECKED.map((l) => l.name), serverUncheckedLocationNames: [], startingItemsFromServer: true });
    if (names) ref.applyRuntimeState({ resetInventory: true, startingItemsFromServer: true, rederiveIdlessLocations: true, receivedItemsForProcessing: names.map((itemName) => ({ itemName })) });
    return ref;
  };
  const same = (a, b) => {
    expect(a.inventory).toEqual(b.inventory);
    expect([...a.checkedLocations].sort()).toEqual([...b.checkedLocations].sort());
    expect([...a.knownReachableRegions].sort()).toEqual([...b.knownReachableRegions].sort());
  };

  it('a connect with items: one update, one snapshot, the items in it; the same end as two updates', async () => {
    await roomInfo();
    deliver(connected(), received(0, ITEMS));
    await flush();
    expect(applies()).toBe(1);
    expect(snapshots.map(held)).toEqual([[1, 1, 1]]);
    same(sm, twoUpdates(ITEMS));
  });

  it('the update does not ask for the events to be derived again (it would read the checked places it replaces)', async () => {
    const apply = vi.spyOn(proxy, 'applyRuntimeStateData');
    await roomInfo();
    deliver(connected(), received(0, ITEMS));
    await flush();
    expect(apply.mock.calls.map(([p]) => p.rederiveIdlessLocations ?? false)).toEqual([false]);
  });

  it('a reconnect: no snapshot ever holds fewer items than the player had', async () => {
    await roomInfo();
    deliver(connected(), received(0, ITEMS));
    await flush();
    deliver(connected(), received(0, ITEMS));
    await flush();
    expect(applies()).toBe(2);
    expect(snapshots.map(held)).toEqual([[1, 1, 1], [1, 1, 1]]);
  });

  it('no item list in the message: the Connected part alone, at once; a list that comes later is applied by itself', async () => {
    await roomInfo();
    deliver(connected());
    await flush();
    expect(applies()).toBe(1);
    expect(snapshots.map(held)).toEqual([[0, 0, 0]]);
    same(sm, twoUpdates(null));
    deliver(received(0, ITEMS));
    await flush();
    expect(applies()).toBe(2);
    same(sm, twoUpdates(ITEMS));
  });

  it('the items cannot be prepared with the Connected: both updates, as before, and the same end', async () => {
    const real = handler._receivedItemDetails.bind(handler);
    let first = true;
    handler._receivedItemDetails = (...a) => { if (first) { first = false; throw new Error('boom'); } return real(...a); };
    await roomInfo();
    deliver(connected(), received(0, ITEMS));
    await flush();
    expect(applies()).toBe(2);
    same(sm, twoUpdates(ITEMS));
  });

  it('a later /sync and an ordinary delivery keep their own updates', async () => {
    await roomInfo();
    deliver(connected(), received(0, ITEMS.slice(0, 2)));
    await flush();
    deliver(received(2, ITEMS.slice(2)));
    await flush();
    expect(held(sm)).toEqual([1, 1, 1]);
    deliver(received(0, ITEMS));
    await flush();
    expect(applies()).toBe(2);
    expect(held(sm)).toEqual([1, 1, 1]);
    expect([...handler._serverItems.entries()].sort()).toEqual(ITEMS.map((n) => [n, 1]).sort());
  });

  it('the events of a connect keep their order around the one update', async () => {
    await roomInfo();
    timeline.length = 0;
    deliver(connected(), received(0, ITEMS));
    await flush();
    const seen = timeline.filter((e) => ['game:connected', 'apply', 'client:connectedStateApplied', 'game:itemsReceived', 'snapshot'].includes(e));
    expect(seen).toEqual(['game:connected', 'apply', 'client:connectedStateApplied', 'game:itemsReceived', 'snapshot']);
  });

  it('a Connected that answers a password request, with its list in the same message: one update', async () => {
    await roomInfo();
    timeline.length = 0;
    deliver({ cmd: 'ConnectionRefused', errors: ['InvalidPassword'] });
    await flush();
    expect(handler.getPasswordRequest()).not.toBe(null);
    expect(timeline).toContain('network:connectionRefused');
    expect(timeline.filter((e) => ['apply', 'snapshot', 'game:connected', 'client:connectedStateApplied'].includes(e))).toEqual([]);
    deliver(connected(), received(0, ITEMS));
    expect(handler.getPasswordRequest()).toBe(null); // at once, before the state update
    await flush();
    expect(applies()).toBe(1);
    expect(snapshots.map(held)).toEqual([[1, 1, 1]]);
    same(sm, twoUpdates(ITEMS));
  });

  describe('a build from the server\'s data (packets held)', () => {
    const build = async (...packets) => {
      otherWorldLoaded();
      await roomInfo();
      deliver(connected(), ...packets);
      await flush(3);
      expect(handler._serverBuild).not.toBe(null);
      expect(applies()).toBe(0);
    };

    it('one update with the held items', async () => {
      await build(received(0, ITEMS));
      deliver(LOCATION_INFO);
      await flush();
      expect(applies()).toBe(1);
      expect(snapshots.map(held)).toEqual([[1, 1, 1]]);
      same(sm, twoUpdates(ITEMS));
    });

    it('a RoomUpdate held in front of the list does not hide it', async () => {
      await build({ cmd: 'RoomUpdate', hint_points: 1 }, received(0, ITEMS));
      deliver(LOCATION_INFO);
      await flush();
      expect(snapshots.map(held)).toEqual([[1, 1, 1]]);
    });

    it('the "rules not loaded yet" notice ends only after the snapshot with the items', async () => {
      await build(received(0, ITEMS));
      expect(getSlotRulesPending()).not.toBe(null);
      timeline.length = 0;
      deliver(LOCATION_INFO);
      await flush();
      expect(getSlotRulesPending()).toBe(null);
      expect(timeline.filter((e) => e === 'client:slotRulesPendingCleared')).toHaveLength(1);
      expect(timeline.indexOf('snapshot')).toBeGreaterThan(-1);
      expect(timeline.indexOf('client:slotRulesPendingCleared')).toBeGreaterThan(timeline.indexOf('snapshot'));
    });

    it('the notice ends with no item list', async () => {
      await build();
      deliver(LOCATION_INFO);
      await flush();
      expect(getSlotRulesPending()).toBe(null);
      expect(applies()).toBe(1);
    });

    it('the notice ends when the build fails', async () => {
      await build(received(0, ITEMS));
      handler._buildRulesForSlot = () => { throw new Error('no rules'); };
      deliver(LOCATION_INFO);
      await flush();
      expect(getSlotRulesPending()).toBe(null);
      expect(applies()).toBe(1);
    });

    it('the notice ends when the connect throws', async () => {
      await build(received(0, ITEMS));
      proxy.applyRuntimeStateData = () => { throw new Error('gone'); };
      await expect(handler._completeServerBuild(new Error('x'))).rejects.toThrow('gone');
      expect(getSlotRulesPending()).toBe(null);
    });

    it('the notice ends when the worker does not answer', async () => {
      await build(received(0, ITEMS));
      workerAnswers = false;
      deliver(LOCATION_INFO);
      await flush();
      expect(getSlotRulesPending()).toBe(null);
    });

    it('a lost connection ends the notice at once; the late answer does not touch the next room\'s', async () => {
      let answer;
      await build(received(0, ITEMS));
      proxy.pingWorker = () => new Promise((r) => { answer = r; });
      deliver(LOCATION_INFO);
      await flush();
      expect(getSlotRulesPending()).not.toBe(null); // waiting for the worker
      bus.publish('connection:close', {});
      expect(getSlotRulesPending()).toBe(null);
      handler._setServerBuild({ game: 'Metamath', connected: null, held: [], timer: null }); // the next room's build
      answer();
      await flush();
      expect(getSlotRulesPending()).toMatchObject({ game: 'Metamath' });
    });

    it.each([
      ['a login refused for good', () => deliver({ cmd: 'ConnectionRefused', errors: ['InvalidSlot'] })],
      ['a refused password', () => deliver({ cmd: 'ConnectionRefused', errors: ['InvalidPassword'] })],
      ['a stop to ask for the password', () => handler._askForPassword({ errors: ['InvalidPassword'] }, 'This room needs a password.')],
    ])('%s ends the waiting notice once and for good; the late answer changes nothing', async (_, refuse) => {
      let answer;
      await build(received(0, ITEMS));
      proxy.pingWorker = () => new Promise((r) => { answer = r; });
      deliver(LOCATION_INFO);
      await flush();
      expect(handler._serverBuild).toBe(null); // the build is over, only its notice waits
      expect(getSlotRulesPending()).not.toBe(null);
      timeline.length = 0;
      refuse();
      expect(getSlotRulesPending()).toBe(null);
      const cleared = timeline.indexOf('client:slotRulesPendingCleared');
      expect(cleared).toBeGreaterThan(-1);
      expect(cleared).toBeLessThan(timeline.indexOf('network:connectionRefused'));
      setSlotRulesPending({ game: null, kind: 'lookup' }); // a notice that is not this build's
      answer();
      await flush();
      expect(getSlotRulesPending()).toMatchObject({ kind: 'lookup' });
      expect(timeline.filter((e) => e === 'client:slotRulesPendingCleared')).toHaveLength(1);
    });

    it('a refusal the client handles itself does not end the notice', async () => {
      let answer;
      await build(received(0, ITEMS));
      proxy.pingWorker = () => new Promise((r) => { answer = r; });
      deliver(LOCATION_INFO);
      await flush();
      timeline.length = 0;
      handler._connectGameFromLoadedRules = true;
      handler._connectWithoutRules = () => new Promise(() => {}); // still looking for this slot's rules
      deliver({ cmd: 'ConnectionRefused', errors: ['InvalidGame'] });
      expect(getSlotRulesPending()).toMatchObject({ kind: 'lookup' });
      answer();
      await flush();
      expect(getSlotRulesPending()).toMatchObject({ kind: 'lookup' });
      expect(timeline).not.toContain('client:slotRulesPendingCleared');
      expect(timeline).not.toContain('network:connectionRefused');
    });

    it('a file loaded while the notice waits: it still ends once, and only with the worker\'s answer', async () => {
      let answer;
      await build(received(0, ITEMS));
      proxy.pingWorker = () => new Promise((r) => { answer = r; });
      deliver(LOCATION_INFO);
      await flush();
      timeline.length = 0;
      bus.publish('files:jsonLoaded', { jsonData: DOC, selectedPlayerId: '1', sourceName: 'a file' });
      await flush();
      expect(timeline).toContain('stateManager:rulesLoaded');
      expect(getSlotRulesPending()).not.toBe(null);
      expect(timeline).not.toContain('client:slotRulesPendingCleared');
      answer();
      await flush();
      expect(getSlotRulesPending()).toBe(null);
      expect(timeline.filter((e) => e === 'client:slotRulesPendingCleared')).toHaveLength(1);
    });

    it('a reopened socket keeps its "looking for the rules" notice when the old answer comes late', async () => {
      let answer;
      await build(received(0, ITEMS));
      proxy.pingWorker = () => new Promise((r) => { answer = r; });
      deliver(LOCATION_INFO);
      await flush();
      bus.publish('connection:open', {});
      expect(getSlotRulesPending()).toMatchObject({ kind: 'lookup' });
      answer();
      await flush();
      expect(getSlotRulesPending()).toMatchObject({ kind: 'lookup' });
    });

    it('an item that arrives while the held list waits is kept, in the state and in the goal count', async () => {
      let answer;
      await build(received(0, ITEMS.slice(0, 2)));
      proxy.pingWorker = () => new Promise((r) => { answer = r; });
      deliver(LOCATION_INFO);
      await flush();
      deliver(received(2, ITEMS.slice(2)));
      await flush();
      answer();
      await flush();
      expect(held(sm)).toEqual([1, 1, 1]);
      expect(Object.fromEntries(handler._serverItems)).toEqual(Object.fromEntries(ITEMS.map((n) => [n, 1])));
    });
  });
});
