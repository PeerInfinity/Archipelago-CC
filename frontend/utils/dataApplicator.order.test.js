/**
 * applyLoadedData — a file's world data is applied after the file's own rules (⚖ the maintainer 2026-12-16).
 *
 * Loading rules empties the world's state. The state used to be applied without waiting, reached the
 * worker first, and was wiped. The proxy here is the real one; the `world` below stands in for the
 * worker, which runs commands in the order they are posted.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('../app/core/panelManager.js', () => ({ default: {}, LAYOUT_REPLACED_EVENT: 'x:layoutReplaced' }));
vi.mock('../app/layout/moduleLayoutSync.js', () => ({ openComponentTypes: () => [] }));
vi.mock('../app/core/settingsManager.js', () => ({ default: { updateSettings: vi.fn(async () => { log.push('settings'); }) } }));
vi.mock('../modules/stateManager/stateManagerProxySingleton.js', async () => {
  globalThis.Worker = class { postMessage() {} terminate() {} addEventListener() {} };
  const { StateManagerProxy } = await import('../modules/stateManager/stateManagerProxy.js');
  return { default: new StateManagerProxy({ publish() {}, subscribe: () => () => {} }) };
});

vi.mock('../modules/client/core/apClient.js', () => ({ default: { isConnected: () => connected } }));
vi.mock('../modules/commonUI/otherWorldWarning.js', () => ({ confirmRulesLoad: (...args) => ask(...args) }));

import eventBus from '../app/core/eventBus.js';
import { centralRegistry } from '../app/core/centralRegistry.js';
import proxy from '../modules/stateManager/stateManagerProxySingleton.js';
import { applyLoadedData, NOT_LOADED_WHILE_CONNECTED } from './dataApplicator.js';

var log = [];
var connected = false;
var ask = () => true;
let world;
let unsubscribe;
let openedAs;
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
const handler = (apply, more = {}) => ({
  displayName: 'x', defaultChecked: false, requiresReload: false,
  getSaveDataFunction: () => null, applyLoadedDataFunction: apply, ...more,
});
/** The worker's answer to load `seq`. */
const answer = (seq, type = 'rulesLoadedConfirmation') => proxy.handleWorkerMessage({
  type, loadSeq: seq, command: 'loadRules', playerId: '1', initialSnapshot: {}, newStaticData: {},
});
const settled = async (promise) => {
  let done = false;
  promise.then(() => { done = true; });
  await tick();
  return done;
};

beforeEach(() => {
  log.length = 0;
  connected = false;
  ask = () => true;
  world = { rules: null, items: null };
  proxy.rulesLoad = null;
  proxy.rulesLoadSeq = 0;
  proxy._sendCommand = async (command, payload) => {
    if (payload.rulesData.unsendable) throw new Error('cannot be cloned');
    world = { rules: payload.rulesData.name, items: null };
    log.push(`rules ${payload.rulesData.name}`);
  };
  eventBus.registerPublisher('files:jsonLoaded', 'json');
  // The handler in app/initialization/index.js: it reaches the proxy only after an await.
  const onFile = (event) => event.onLoad((async () => {
    openedAs = event.selectedPlayerId;
    await Promise.resolve();
    try { return (await (await proxy.loadRules(event.jsonData, { playerId: '1' }, 'json')).settled); } catch { return 'failed'; }
  })());
  eventBus.subscribe('files:jsonLoaded', onFile, 'core');
  unsubscribe = () => eventBus.unsubscribe('files:jsonLoaded', onFile, 'core');
  centralRegistry.jsonDataHandlers.clear();
  centralRegistry.registerJsonDataHandler('m', 'state', handler((items) => { world.items = items; log.push(`state ${items}`); }));
  centralRegistry.registerJsonDataHandler('m', 'free', handler(() => log.push('free'), { waitsForRules: false }));
});
afterEach(() => unsubscribe());

describe('applyLoadedData: rules first, then the world data', () => {
  it.each([
    ['rules first in the file', { rulesConfig: { name: 'A' }, state: 'sword' }],
    ['state first in the file', { state: 'sword', rulesConfig: { name: 'A' } }],
  ])('keeps the state: %s', async (_, file) => {
    const applied = applyLoadedData(file, 'json');
    await tick();
    expect(world).toEqual({ rules: 'A', items: null });
    answer(1);
    await applied;
    expect(world).toEqual({ rules: 'A', items: 'sword' });
  });

  it('does not make settings or a handler with waitsForRules: false wait', async () => {
    const applied = applyLoadedData({ state: 's', free: 1, rulesConfig: { name: 'A' }, userSettings: { a: 1 } }, 'json');
    await tick();
    expect([...log].sort()).toEqual(['free', 'rules A', 'settings']);
    answer(1);
    await applied;
    expect(log.at(-1)).toBe('state s');
  });

  it('returns without waiting when no data needs the rules', async () => {
    expect(await settled(applyLoadedData({ rulesConfig: { name: 'A' } }, 'json'))).toBe(true);
  });

  it.each([
    ['rulesLoadFailed', () => answer(1, 'rulesLoadFailed')],
    ['workerError for the load', () => answer(1, 'workerError')],
    ['a global worker error', () => proxy.worker.onerror({ message: 'boom' })],
  ])('does not apply the state after %s', async (_, fail) => {
    const applied = applyLoadedData({ rulesConfig: { name: 'A' }, state: 'sword' }, 'json');
    await tick();
    fail();
    await applied;
    expect(world.items).toBeNull();
  });

  it('ends when the rules cannot be sent, and a later state-only file is not held up', async () => {
    await applyLoadedData({ rulesConfig: { unsendable: true }, state: 'sword' }, 'json');
    expect(world.items).toBeNull();
    await applyLoadedData({ state: 'bow' }, 'json');
    expect(world.items).toBe('bow');
  });

  it('is not fooled by the end of somebody else\'s earlier load', async () => {
    await proxy.loadRules({ name: 'server' }, { playerId: '1' });
    const applied = applyLoadedData({ rulesConfig: { name: 'A' }, state: 'sword' }, 'json');
    await tick();
    answer(1);
    answer(1, 'workerError');
    expect(await settled(applied)).toBe(false);
    expect(world.items).toBeNull();
    answer(2);
    await applied;
    expect(world).toEqual({ rules: 'A', items: 'sword' });
  });

  it('drops the state when somebody else\'s later load replaces the file\'s rules', async () => {
    const applied = applyLoadedData({ rulesConfig: { name: 'A' }, state: 'sword' }, 'json');
    await tick();
    await proxy.loadRules({ name: 'server' }, { playerId: '1' });
    await applied;
    answer(2);
    expect(world).toEqual({ rules: 'server', items: null });
  });

  it('two files at once: only the second one\'s state lands', async () => {
    const first = applyLoadedData({ rulesConfig: { name: 'A' }, state: 'first' }, 'json');
    const second = applyLoadedData({ rulesConfig: { name: 'B' }, state: 'second' }, 'json');
    await tick();
    answer(1);
    answer(2);
    await Promise.all([first, second]);
    expect(world).toEqual({ rules: 'B', items: 'second' });
    expect(log).not.toContain('state first');
  });

  it('a second file that starts just as the first one\'s rules are loaded still wins', async () => {
    const first = applyLoadedData({ rulesConfig: { name: 'A' }, state: 'first' }, 'json');
    await tick();
    answer(1);
    const second = applyLoadedData({ rulesConfig: { name: 'B' }, state: 'second' }, 'json');
    await first;
    expect(log).not.toContain('state first');
    await tick();
    answer(2);
    await second;
    expect(world).toEqual({ rules: 'B', items: 'second' });
  });
});

describe('applyLoadedData: a file without rules', () => {
  it('is applied at once when nothing is loading, also after an old failed load', async () => {
    const failed = applyLoadedData({ rulesConfig: { name: 'A' }, state: 'x' }, 'json');
    await tick();
    answer(1, 'rulesLoadFailed');
    await failed;
    await applyLoadedData({ state: 'bow' }, 'json');
    expect(world.items).toBe('bow');
  });

  it('waits for rules that are still loading, from a file or from elsewhere', async () => {
    applyLoadedData({ rulesConfig: { name: 'A' } }, 'json');
    const applied = applyLoadedData({ state: 'bow' }, 'json');
    await tick();
    expect(world.items).toBeNull();
    await proxy.loadRules({ name: 'server' }, { playerId: '1' }); // overtakes A
    expect(await settled(applied)).toBe(false);
    answer(2);
    await applied;
    expect(world).toEqual({ rules: 'server', items: 'bow' });
  });
});

describe('applyLoadedData: while connected to a server the server\'s state stays', () => {
  const rulesAndState = { rulesConfig: { name: 'A' }, state: 'sword' };
  const console_ = () => {
    const lines = [];
    const on = (d) => lines.push(d.message);
    eventBus.subscribe('ui:printToConsole', on, 'test');
    return { lines, off: () => eventBus.unsubscribe('ui:printToConsole', on, 'test') };
  };

  it('leaves out a state-only file, and says so', async () => {
    connected = true;
    const shown = console_();
    const result = await applyLoadedData({ state: 'bow', free: 1 }, 'json');
    shown.off();
    expect(world.items).toBeNull();
    expect(log).toEqual(['free']);
    expect(result.notLoaded).toBe(NOT_LOADED_WHILE_CONNECTED);
    expect(shown.lines).toEqual([NOT_LOADED_WHILE_CONNECTED]);
  });

  it('asks when the state would be sent: connected while the rules loaded', async () => {
    const applied = applyLoadedData(rulesAndState, 'json');
    await tick();
    connected = true;
    answer(1);
    expect((await applied).notLoaded).toBe(NOT_LOADED_WHILE_CONNECTED);
    expect(world).toEqual({ rules: 'A', items: null });
  });

  it('applies it when the connection closed while the rules loaded', async () => {
    connected = true;
    const applied = applyLoadedData(rulesAndState, 'json');
    await tick();
    connected = false;
    answer(1);
    expect((await applied).notLoaded).toBeNull();
    expect(world).toEqual({ rules: 'A', items: 'sword' });
  });

  it('says nothing when there was no state to leave out, or the rules failed', async () => {
    connected = true;
    expect((await applyLoadedData({ rulesConfig: { name: 'A' } }, 'json')).notLoaded).toBeNull();
    const failed = applyLoadedData(rulesAndState, 'json');
    await tick();
    answer(2, 'rulesLoadFailed');
    expect((await failed).notLoaded).toBeNull();
  });
});

describe('applyLoadedData: the player a file opens as (⚖ the maintainer 2026-12-16)', () => {
  const rulesConfig = { name: 'A', player_names: { 1: 'One', 2: 'Two', 3: 'Three' } };
  const openAs = (file) => { openedAs = undefined; applyLoadedData(file, 'json'); return openedAs; };
  afterEach(async () => { await tick(); if (openedAs) answer(proxy.rulesLoadSeq); await tick(); }); // no load is left running

  it('is the one it was saved as, wherever the key stands in the file', () => {
    expect(openAs({ rulesConfig, savedPlayerId: '2' })).toBe('2');
    expect(openAs({ savedPlayerId: '3', rulesConfig })).toBe('3');
    expect(openAs({ rulesConfig, savedPlayerId: 2 })).toBe('2');
  });

  it('is player 1 for an older file and for a player the rules do not have', () => {
    expect(openAs({ rulesConfig })).toBe('1');
    expect(openAs({ rulesConfig, savedPlayerId: null })).toBe('1');
    expect(openAs({ rulesConfig, savedPlayerId: '4' })).toBe('1');
    expect(openAs({ rulesConfig: { name: 'A' }, savedPlayerId: '2' })).toBe('1');
  });

  it('a file without rules loads none, and its data is applied as before', async () => {
    openedAs = undefined;
    await applyLoadedData({ savedPlayerId: '2', state: 'bow' }, 'json');
    expect(openedAs).toBeUndefined();
    expect(world.items).toBe('bow');
  });

  it('while connected too: the question names the player the file opens as, so none opens unasked', async () => {
    connected = true;
    for (const [file, player] of [[{ rulesConfig, savedPlayerId: '3' }, '3'], [{ rulesConfig }, '1']]) {
      const asked = [];
      ask = (...args) => { asked.push(args); return true; };
      expect(openAs(file)).toBe(player);
      expect(asked).toEqual([[rulesConfig, player]]);
      await tick();
      answer(proxy.rulesLoadSeq);
      await tick();
    }
  });

  it('Cancel applies nothing of the file, whatever the order of its keys', async () => {
    ask = async () => false;
    openedAs = undefined;
    const result = await applyLoadedData({ userSettings: { a: 1 }, free: 1, state: 'bow', rulesConfig }, 'json');
    expect(result.cancelled).toBe(true);
    expect(openedAs).toBeUndefined();
    expect(log).toEqual([]);
  });

  it('waits for the answer, then loads; a file without rules is not asked about', async () => {
    let say;
    ask = () => new Promise((resolve) => { say = resolve; });
    openedAs = undefined;
    const applied = applyLoadedData({ userSettings: { a: 1 }, rulesConfig, savedPlayerId: '2' }, 'json');
    await tick();
    expect(log).toEqual([]);
    say(true);
    expect((await applied).cancelled).toBe(false);
    expect(openedAs).toBe('2');
    ask = () => { throw new Error('asked'); };
    await tick();
    answer(proxy.rulesLoadSeq);
    expect((await applyLoadedData({ savedPlayerId: '2', state: 'bow' }, 'json')).cancelled).toBe(false);
  });
});
