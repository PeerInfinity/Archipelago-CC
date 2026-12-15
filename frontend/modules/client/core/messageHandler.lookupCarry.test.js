/**
 * sdc-waiting-screen-3 (d): the waiting state is CARRIED across a socket opening / RoomInfo / InvalidGame retry
 * while the client looks for the new room's rules (an async preset lookup), instead of being cleared and set again.
 *
 * Before: `_cancelServerBuild()` at connection:open and at RoomInfo published `client:slotRulesPendingCleared`, the
 * panels rendered the loaded (boot) rules, and only after the lookup did the next build set the state again — a flash.
 * Now a pending state becomes {game: null, kind: 'lookup'} and ends on exactly one of these paths:
 *   a. a new build is set (its own kind replaces 'lookup'; no clear in between);
 *   b. _sendConnect (every connect without a build: a preset found and loaded, the loaded rules used);
 *   c. the game choice (nothing loads until the player picks);
 *   d. a disconnect (connection:close);
 *   e. a newer RoomInfo owns it (the older lookup returns stale and touches nothing);
 *   f. the lookup throws (cleared, then the error goes on).
 * With nothing pending (a first connect) nothing is set.
 *
 * Mutants (all red): carry=false at RoomInfo / connection:open (→ a clear in the gap); drop the clear in
 * _sendConnect (b), in the game choice (c), in _cancelServerBuild's no-build branch (d), in _settleLookupOnFailure (f);
 * drop the seq test in _settleLookupOnFailure (e: the stale failure clears the newer room's state).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getSlotRulesPending, setSlotRulesPending } from '../../commonUI/rulesPendingNotice.js';

const connectionMock = vi.hoisted(() => ({
  isConnected: vi.fn(() => true),
  send: vi.fn(() => true),
  getPassword: vi.fn(() => null),
}));
vi.mock('./apClient.js', () => ({ default: connectionMock }));

const stateManagerMock = vi.hoisted(() => ({
  staticData: null,
  getStaticData: vi.fn(() => stateManagerMock.staticData),
  getGameName: vi.fn(() => stateManagerMock.staticData?.game_name ?? null),
  getLatestStateSnapshot: () => null,
  applyRuntimeStateData: vi.fn(),
  beginBatchUpdate: vi.fn(async () => {}),
  commitBatchUpdate: vi.fn(async () => {}),
}));
vi.mock('../../stateManager/index.js', () => ({
  stateManagerProxySingleton: stateManagerMock,
  getLastRawJsonData: () => null,
}));
vi.mock('./storage.js', () => ({
  default: { getItem: () => null, setItem: () => {}, initialize: () => {} },
}));

import { MessageHandler } from './messageHandler.js';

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
      for (const cb of [...(subscribers.get(event) || [])]) cb(data);
    }),
  };
  return bus;
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = async (n = 5) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0));
};

const BAKING = 'Baking Adventure';
const LOOKUP = { game: null, kind: 'lookup' };

describe('the waiting state across the rules lookup (sdc-waiting-screen-3 (d))', () => {
  let handler;
  let bus;
  /** The pending events in order, as 'set:<kind>' / 'cleared'. */
  const trail = () =>
    bus.published
      .filter((p) => p.event.startsWith('client:slotRulesPending'))
      .map((p) => (p.event === 'client:slotRulesPending' ? `set:${p.data.kind}` : 'cleared'));
  const sentConnects = () =>
    connectionMock.send.mock.calls.flatMap(([packets]) => packets).filter((p) => p?.cmd === 'Connect');

  /** A pending wait for Baking, as a previous room left it (the state the flash came out of). */
  function pendingWait() {
    handler._setServerBuild({ game: BAKING, waiting: true, connected: null, held: [], timer: null });
    bus.published.length = 0;
  }

  beforeEach(() => {
    connectionMock.send.mockClear();
    stateManagerMock.staticData = { game_name: 'Adventure', playerId: '1', world: { 1: { game: 'Adventure' } } };
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })));
    for (const m of ['warn', 'error', 'log', 'debug', 'info']) vi.spyOn(console, m).mockImplementation(() => {});
    handler = new MessageHandler();
    bus = makeBus();
    handler.setEventBus(bus);
    handler._requestDataPackage = vi.fn();
    handler.clientSlotName = 'Mathy';
  });

  afterEach(() => {
    setSlotRulesPending(null);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('a. RoomInfo → lookup through the async preset lookup → the next build sets its own kind; never cleared', async () => {
    pendingWait();
    const lookup = deferred();
    handler._findPresetForRoom = vi.fn(() => lookup.promise);
    handler.processMessage({ cmd: 'RoomInfo', games: ['Archipelago', 'Metamath'], seed_name: '111' });
    // The gap: the lookup is in flight.
    expect(getSlotRulesPending()).toEqual(LOOKUP);
    await flush();
    expect(getSlotRulesPending()).toEqual(LOOKUP);
    lookup.resolve(null); // no preset → Metamath is built from the server's data
    await flush();
    expect(getSlotRulesPending()).toEqual({ game: 'Metamath', kind: 'builder' });
    expect(trail()).toEqual(['set:lookup', 'set:builder']);
  });

  it('the socket opening (connect to another room) carries it before its RoomInfo; no clear across both', async () => {
    pendingWait();
    const lookup = deferred();
    handler._findPresetForRoom = vi.fn(() => lookup.promise);
    bus.publish('connection:open', {});
    expect(getSlotRulesPending()).toEqual(LOOKUP);
    handler.processMessage({ cmd: 'RoomInfo', games: ['Archipelago', 'Metamath'], seed_name: '111' });
    await flush();
    expect(getSlotRulesPending()).toEqual(LOOKUP);
    lookup.resolve(null);
    await flush();
    expect(getSlotRulesPending()).toEqual({ game: 'Metamath', kind: 'builder' });
    expect(trail()).not.toContain('cleared');
  });

  it('b. a preset found: still lookup while it loads; cleared at the Connect, AFTER the load', async () => {
    pendingWait();
    const load = deferred();
    handler._findPresetForRoom = vi.fn(async () => ({
      gameKey: 'metamath', folderName: 'AP_111', path: 'p/rules.json', game: 'Metamath', playerId: 1,
    }));
    handler._loadPresetRules = vi.fn(() => load.promise);
    handler.processMessage({ cmd: 'RoomInfo', games: ['Archipelago', 'Metamath'], seed_name: '111' });
    await flush();
    expect(handler._loadPresetRules).toHaveBeenCalled();
    expect(getSlotRulesPending()).toEqual(LOOKUP); // the slot's rules are loading: not the boot rules yet
    expect(sentConnects()).toHaveLength(0);
    load.resolve(true);
    await flush();
    expect(getSlotRulesPending()).toBe(null);
    expect(sentConnects()).toHaveLength(1);
    expect(trail()).toEqual(['set:lookup', 'cleared']);
  });

  it('b. the loaded rules are this room\'s game: cleared at the Connect', async () => {
    pendingWait();
    handler.processMessage({ cmd: 'RoomInfo', games: ['Archipelago', 'Adventure'], seed_name: '111' });
    await flush();
    expect(sentConnects()[0]).toMatchObject({ game: 'Adventure' });
    expect(getSlotRulesPending()).toBe(null);
    expect(trail()).toEqual(['set:lookup', 'cleared']);
  });

  it('c. several games, none loaded, no pick: carried while the games are tried, cleared when none fits', async () => {
    pendingWait();
    handler.processMessage({ cmd: 'RoomInfo', games: ['Archipelago', 'Clique', 'Hylics 2'], seed_name: '111' });
    await flush();
    expect(sentConnects().map((p) => p.game)).toEqual(['Clique']);
    expect(trail()).toEqual(['set:lookup']);
    handler.processMessage({ cmd: 'ConnectionRefused', errors: ['InvalidGame'] });
    expect(sentConnects().map((p) => p.game)).toEqual(['Clique', 'Hylics 2']);
    expect(trail()).toEqual(['set:lookup']);
    handler.processMessage({ cmd: 'ConnectionRefused', errors: ['InvalidGame'] });
    expect(handler.isAwaitingGameChoice()).toBe(true);
    expect(getSlotRulesPending()).toBe(null);
    expect(trail()).toEqual(['set:lookup', 'cleared']);
  });

  it('d. a disconnect during the lookup clears it (and the late lookup does not set it again)', async () => {
    pendingWait();
    const lookup = deferred();
    handler._findPresetForRoom = vi.fn(() => lookup.promise);
    handler.processMessage({ cmd: 'RoomInfo', games: ['Archipelago', 'Clique', 'Hylics 2'], seed_name: '111' });
    expect(getSlotRulesPending()).toEqual(LOOKUP);
    bus.publish('connection:close', { requested: true });
    expect(getSlotRulesPending()).toBe(null);
    expect(trail()).toEqual(['set:lookup', 'cleared']);
  });

  it('e. a newer RoomInfo owns it: the older lookup returns stale and does not clear the newer room\'s state', async () => {
    pendingWait();
    const first = deferred();
    const second = deferred();
    handler._findPresetForRoom = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    handler.processMessage({ cmd: 'RoomInfo', games: ['Archipelago', 'Clique', 'Hylics 2'], seed_name: '111' });
    handler.processMessage({ cmd: 'RoomInfo', games: ['Archipelago', 'Metamath'], seed_name: '222' });
    expect(getSlotRulesPending()).toEqual(LOOKUP);
    first.resolve(null); // stale: the first room's game choice must not clear anything
    await flush();
    expect(getSlotRulesPending()).toEqual(LOOKUP);
    expect(handler.isAwaitingGameChoice()).toBe(false);
    second.resolve(null);
    await flush();
    expect(getSlotRulesPending()).toEqual({ game: 'Metamath', kind: 'builder' });
    expect(trail()).not.toContain('cleared');
  });

  it('e. a stale lookup that THROWS does not clear the newer room\'s lookup', async () => {
    pendingWait();
    const first = deferred();
    const second = deferred();
    handler._findPresetForRoom = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const p1 = handler._handleRoomInfo({ cmd: 'RoomInfo', games: ['Archipelago', 'Metamath'], seed_name: '111' });
    handler._handleRoomInfo({ cmd: 'RoomInfo', games: ['Archipelago', 'Metamath'], seed_name: '222' });
    first.reject(new Error('boom'));
    await expect(p1).rejects.toThrow('boom');
    expect(getSlotRulesPending()).toEqual(LOOKUP);
    second.resolve(null);
    await flush();
    expect(getSlotRulesPending()).toEqual({ game: 'Metamath', kind: 'builder' });
  });

  it('f. the lookup throws: cleared (never stuck), and the error still reaches the caller', async () => {
    pendingWait();
    handler._findPresetForRoom = vi.fn(async () => {
      throw new Error('preset_files.json exploded');
    });
    const p = handler._handleRoomInfo({ cmd: 'RoomInfo', games: ['Archipelago', 'Metamath'], seed_name: '111' });
    expect(getSlotRulesPending()).toEqual(LOOKUP);
    await expect(p).rejects.toThrow('preset_files.json exploded');
    expect(getSlotRulesPending()).toBe(null);
    expect(trail()).toEqual(['set:lookup', 'cleared']);
  });

  it('the InvalidGame retry carries it through its own lookup', async () => {
    pendingWait();
    const lookup = deferred();
    handler._findPresetForRoom = vi.fn(() => lookup.promise);
    handler.roomInfo = { cmd: 'RoomInfo', games: ['Archipelago', 'Metamath'], seed_name: '111' };
    handler._connectGameFromLoadedRules = true;
    handler.clientGameName = 'Adventure';
    expect(handler._retryAfterInvalidGame({ errors: ['InvalidGame'] })).toBe(true);
    expect(getSlotRulesPending()).toEqual(LOOKUP);
    lookup.resolve(null);
    await flush();
    expect(getSlotRulesPending()).toEqual({ game: 'Metamath', kind: 'builder' });
    expect(trail()).toEqual(['set:lookup', 'set:builder']);
  });

  it('a first connect (nothing pending): no pending event at all through the lookup', async () => {
    const lookup = deferred();
    handler._findPresetForRoom = vi.fn(() => lookup.promise);
    bus.publish('connection:open', {});
    handler.processMessage({ cmd: 'RoomInfo', games: ['Archipelago', 'Clique', 'Hylics 2'], seed_name: '111' });
    expect(getSlotRulesPending()).toBe(null);
    lookup.resolve(null);
    await flush();
    expect(getSlotRulesPending()).toBe(null);
    expect(trail()).toEqual([]);
  });
});
