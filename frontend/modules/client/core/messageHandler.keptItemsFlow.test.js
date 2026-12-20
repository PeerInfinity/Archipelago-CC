/**
 * Kept offline items over whole connects: the real MessageHandler and StateManager, a stand-in worker (one command per
 * task, in order) and a small server that confirms checks and returns their items. Read: every snapshot on the way.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const conn = vi.hoisted(() => ({ up: true, isConnected: () => conn.up, send: () => true, getPassword: () => null, serverAddress: 'x' }));
vi.mock('./apClient.js', () => ({ default: conn }));
const proxy = vi.hoisted(() => ({}));
vi.mock('../../stateManager/index.js', () => ({ stateManagerProxySingleton: proxy, getLastRawJsonData: () => proxy.raw ?? null }));
vi.mock('./storage.js', () => ({ default: { getItem: () => null, setItem: () => {}, initialize: () => {} } }));

import { evaluateRule } from '../../shared/ruleEngine.js';
import { loadRulesOrReport } from '../../stateManager/core/rulesLoadFailure.js';
import { StateManager } from '../../stateManager/stateManager.js';

const PRESET = 'frontend/presets/apquest/AP_14089154938208861744/AP_14089154938208861744_rules.json';
const DOC = JSON.parse(readFileSync(join(process.cwd(), PRESET), 'utf8'));
const PLACES = Object.values(DOC.regions['1']).flatMap((r) => r.locations).filter((l) => l.id);
const ITEM_ID = Object.fromEntries(Object.entries(DOC.items['1']).filter(([, i]) => i.id).map(([n, i]) => [n, i.id]));
const quiet = { log() {}, debug() {}, info() {}, warn() {}, error() {} };
const flush = async (n = 80) => { for (let i = 0; i < n; i += 1) await new Promise((r) => setTimeout(r, 0)); };
/** The inventory without the events (the goal's item among them): what a check gives. */
const items = (s) => Object.fromEntries(Object.entries(s.inventory).filter(([n, v]) => v > 0 && ITEM_ID[n]).sort());

let sm; let snaps; let subs; let worker; let handler; let check; let server; let bus; let loads;

const post = (job) => { worker = worker.then(() => new Promise((r) => setTimeout(r, 0))).then(job); return worker; };
const received = (id, player = 1) => ({ item: ITEM_ID[PLACES.find((l) => l.id === id).item.name], location: id, player, flags: 1 });

const load = async (doc) => {
  sm ??= new StateManager(evaluateRule, quiet);
  await loadRulesOrReport(sm, structuredClone(doc), '1', 1, () => {}, { carryState: proxy.carry === doc });
  proxy.carry = null;
  sm.computeReachableRegions();
  sm.setCommunicationChannel((m) => { if (m.type === 'stateSnapshot') snaps.push(m.snapshot); });
  snaps.push(sm.getSnapshot());
  proxy.staticData = { ...sm.getStaticGameData(), seed_name: DOC.seed_name, playerId: '1' };
};
const confirm = (ids) => {
  const fresh = ids.filter((i) => !server.checked.includes(i));
  if (!fresh.length) return;
  const index = server.items.length;
  server.checked.push(...fresh);
  server.items.push(...fresh.map((id) => received(id)));
  if (!conn.up) return;
  handler.processMessage({ cmd: 'ReceivedItems', index, items: server.items.slice(index) });
  handler.processMessage({ cmd: 'RoomUpdate', checked_locations: fresh });
};
const close = () => { conn.up = false; bus.publish('connection:close', {}); };
const login = () => {
  if (!conn.up) return;
  handler.processMessage({
    cmd: 'Connected', slot: 1, team: 0, players: [{ team: 0, slot: 1, alias: 'Player1', name: 'Player1' }],
    slot_info: { 1: { name: 'Player1', game: 'APQuest', type: 1 } }, checked_locations: [...server.checked],
    missing_locations: PLACES.map((l) => l.id).filter((i) => !server.checked.includes(i)),
  });
  if (server.items.length) handler.processMessage({ cmd: 'ReceivedItems', index: 0, items: [...server.items] });
};
const open = async () => {
  conn.up = true;
  handler.processMessage({ cmd: 'RoomInfo', games: ['Archipelago', 'APQuest'], seed_name: DOC.seed_name, version: { major: 0, minor: 6, build: 8 } });
  await flush();
};
/** Plays `n` checks offline, each one in logic then; returns the items held. */
const playOffline = async (n) => {
  conn.up = false;
  for (let i = 0; i < n; i += 1) {
    const s = snaps.at(-1);
    const next = PLACES.find((l) => s.locationReachability[l.name] === 'reachable' && !s.checkedLocations.includes(l.name));
    await check({ locationName: next.name });
    await flush(3);
  }
  return items(snaps.at(-1));
};

beforeEach(async () => {
  vi.resetModules();
  for (const m of ['warn', 'error', 'log', 'debug', 'info']) vi.spyOn(console, m).mockImplementation(() => {});
  vi.stubGlobal('fetch', async () => ({ ok: false, status: 404 }));
  snaps = []; subs = new Map(); worker = Promise.resolve(); loads = 0; conn.up = true; sm = null;
  Object.keys(proxy).forEach((k) => delete proxy[k]);
  Object.assign(proxy, {
    getStaticData: () => proxy.staticData, getGameName: () => 'APQuest', getLatestStateSnapshot: () => snaps.at(-1), getSnapshot: () => snaps.at(-1),
    carryStateIntoLoadOf: (doc) => { proxy.carry = doc; }, cancelCarry: () => { proxy.carry = null; },
    applyRuntimeStateData: (p) => { post(() => sm.applyRuntimeState(structuredClone(p))); },
    beginBatchUpdate: async () => { post(() => sm.beginBatchUpdate(true)); },
    addItemToInventory: async (n, c) => { post(() => sm.addItemToInventory(n, c)); },
    commitBatchUpdate: async () => { post(() => sm.commitBatchUpdate()); },
    checkLocation: (n, a, f) => post(() => sm.checkLocation(n, a, f)), pingWorker: () => post(() => true),
    getLocationId: (n) => PLACES.find((l) => l.name === n)?.id ?? null, getLocationNameFromId: (i) => PLACES.find((l) => l.id === i)?.name,
    getItemNameFromId: (i) => Object.keys(ITEM_ID).find((k) => ITEM_ID[k] === i),
  });
  bus = {
    subscribe: (e, cb) => { subs.set(e, [...(subs.get(e) ?? []), cb]); return () => subs.set(e, subs.get(e).filter((x) => x !== cb)); },
    publish: (e, d) => {
      for (const cb of subs.get(e) ?? []) cb(d);
      if (e !== 'files:jsonLoaded') return;
      const seq = loads += 1;
      post(async () => {
        await load(d.jsonData);
        if (seq !== loads) return; // a newer load overtook it: stateManagerProxy drops its confirmation
        proxy.raw = { rawJsonData: d.jsonData, source: d.sourceName, selectedPlayerInfo: { playerId: '1' } };
        bus.publish('stateManager:rulesLoaded', { source: d.sourceName });
      });
    },
  };
  const mod = await import('./messageHandler.js');
  handler = mod.default; check = mod.handleUserLocationCheckForClient;
  handler.setEventBus(bus);
  handler.setDispatcher({ publishToNextModule: (_m, _e, d) => proxy.checkLocation(d.locationName, true) });
  handler._requestDataPackage = () => {};
  handler.clientSlotName = 'Player1';
  server = { checked: [], items: [], answer: 'login', sent: [], hold: false };
  conn.send = (packets) => {
    for (const p of packets) {
      if (p.cmd === 'Get') queueMicrotask(() => handler.processMessage({ ...p, cmd: 'Retrieved', keys: Object.fromEntries(p.keys.map((k) => [k, null])) }));
      if (p.cmd === 'Connect') setTimeout(() => {
        if (server.answer === 'refuse') handler.processMessage({ cmd: 'ConnectionRefused', errors: ['InvalidPassword'] });
        if (server.answer !== 'login') close();
        else login();
      }, 5);
      if (p.cmd === 'LocationChecks') {
        server.sent.push(...p.locations);
        if (!server.hold) setTimeout(() => confirm(p.locations), 3);
      }
    }
    return true;
  };
  await load(DOC);
  proxy.raw = { rawJsonData: DOC, source: 'doc', selectedPlayerInfo: { playerId: '1' } };
});
afterEach(() => { handler._clearHeldGoal(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

/** The sending starts by itself at the connect; this lets it finish. */
const send = async () => { await handler._queueOfflinePass(); await flush(200); };
/** No snapshot since `from` is without an item of `held`, and the last one has exactly them. */
const expectHeld = (held, from) => {
  for (const s of snaps.slice(from)) expect(items(s)).toEqual(held);
};

describe('no snapshot on the way is without the items', () => {
  it('a first connect (the rules are loaded again for the goal), the sending, /sync', async () => {
    const held = await playOffline(4); const from = snaps.length;
    expect(Object.keys(held).length).toBeGreaterThan(0);
    server.hold = true;
    await open();
    expect(loads).toBe(1);
    expect(snaps.at(-1).checkedLocations.filter((n) => PLACES.some((l) => l.name === n))).toEqual([]);
    handler.processMessage({ cmd: 'ReceivedItems', index: 0, items: [] });
    await flush();
    server.hold = false; confirm([...server.sent]);
    await send();
    expect(server.checked).toHaveLength(4);
    expectHeld(held, from);
    expect(sm.keptItems.size).toBe(0);
  });

  it('the connection drops while sending; the next connect sends the rest', async () => {
    const held = await playOffline(4); const from = snaps.length;
    await open();
    server.hold = true;
    await send();
    const reached = server.sent[0];
    close(); server.hold = false; confirm([reached]);
    await open();
    await send();
    expect(server.checked).toHaveLength(4);
    expectHeld(held, from);
  });

  it.each([['refuse', 'a refused login'], ['drop', 'a connection that drops before the login']])('%s: offline play goes on with items and checks, and the next login has both parts', async (answer) => {
    const first = await playOffline(2); const from = snaps.length;
    server.answer = answer;
    await open();
    expectHeld(first, from);
    expect(snaps.at(-1).checkedLocations.filter((n) => PLACES.some((l) => l.name === n))).toHaveLength(2);
    const held = await playOffline(2); const again = snaps.length;
    server.answer = 'login';
    await open();
    await send();
    expect(server.checked).toHaveLength(4);
    expectHeld(held, again);
  });
});

describe('a file loaded around the connect', () => {
  const file = (doc = structuredClone(DOC)) => bus.publish('files:jsonLoaded', { jsonData: doc, selectedPlayerId: '1', sourceName: 'file' });

  it('rules and state loaded before the connect: their checks are offline checks, and the items stay', async () => {
    const held = await playOffline(4);
    const { inventory, checkedLocations } = structuredClone(snaps.at(-1));
    file();
    await flush();
    expect(items(snaps.at(-1))).toEqual({});
    proxy.applyRuntimeStateData({ inventory, checkedLocations }); // what the JSON panel does (utils/dataApplicator.js)
    await flush(); const from = snaps.length;
    await open();
    await send();
    expect(server.checked).toHaveLength(4);
    expectHeld(held, from);
  });

  it('rules loaded between RoomInfo and the login: the old offline play does not come back', async () => {
    await playOffline(4);
    const connect = conn.send;
    conn.send = (packets) => connect(packets.filter((p) => p.cmd !== 'Connect'));
    await open(); // loaded again for the goal, then waiting for the login
    expect(Object.keys(items(snaps.at(-1))).length).toBeGreaterThan(0);
    file();
    await flush();
    expect(items(snaps.at(-1))).toEqual({});
    login();
    await flush();
    await send();
    expect(items(snaps.at(-1))).toEqual({});
    expect(server.sent).toEqual([]);
  });

  it('rules that overtake the reload for the goal: nothing is carried into them, and the login still comes', async () => {
    await playOffline(4);
    const real = globalThis.setTimeout; // the client waits a minute for a confirmation that never comes
    vi.spyOn(globalThis, 'setTimeout').mockImplementation((f, ms, ...a) => real(f, ms === 60_000 ? 30 : ms, ...a));
    const opening = open();
    while (loads === 0) await Promise.resolve();
    file();
    await opening;
    await flush(150);
    expect(loads).toBe(2);
    expect(handler.clientSlot).toBe(1);
    expect(items(snaps.at(-1))).toEqual({});
    await send();
    expect(items(snaps.at(-1))).toEqual({});
    expect(server.sent).toEqual([]);
  });
});

it("another player's copy from a place with the same number is a second one, before and after ours is confirmed", async () => {
  const held = await playOffline(3);
  // An item the rules let a player hold twice.
  const { id, item: { name } } = PLACES.find((l) => snaps.at(-1).checkedLocations.includes(l.name)
    && (DOC.items['1'][l.item.name].max_count ?? Infinity) > held[l.item.name]);
  await open();
  server.items.push(received(id, 2));
  handler.processMessage({ cmd: 'ReceivedItems', index: 1, items: [received(id, 2)] });
  await flush();
  const both = { ...held, [name]: held[name] + 1 };
  expect(items(snaps.at(-1))).toEqual(both);
  await send();
  expect(items(snaps.at(-1))).toEqual(both);
});

it('an item added by hand goes at the connect, with the check only it supports', async () => {
  const before = snaps.at(-1);
  const locked = PLACES.find((l) => before.locationReachability[l.name] === 'unreachable');
  for (const n of Object.keys(ITEM_ID)) await post(() => sm.addItemToInventory(n, 5));
  conn.up = false;
  await check({ locationName: locked.name });
  await flush(5);
  expect(snaps.at(-1).checkedLocations).toContain(locked.name);
  await open();
  expect(items(snaps.at(-1))).toEqual({});
});
