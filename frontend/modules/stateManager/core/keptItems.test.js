/**
 * Kept items (keptItems.js) on the real StateManager: the connect's update carries the offline checks the server lacks;
 * the items of those that are in logic stay, starting from the SERVER's items.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { evaluateRule } from '../../shared/ruleEngine.js';
import { StateManager } from '../stateManager.js';
import { loadRulesOrReport } from './rulesLoadFailure.js';

const quiet = { log() {}, debug() {}, info() {}, warn() {}, error() {} };
const has = (name) => ({ rule: 'Has', args: { item_name: name } });
const at = (name, id, item, rule = null, extra = {}) => ({ name, id, item: { name: item, player: 1 }, access_rule: rule, ...extra });
const event = (name, item, rule, kind) => at(name, null, item, rule, { event: true, ...(kind ? { event_kind: kind } : {}) });

const doc = () => ({
  schema_version: 3, seed_name: '77', game_name: 'Kept', player_names: { 1: 'P' }, world: { 1: { game: 'Kept' } },
  game_info: { 1: { accumulator_rules: [{ pattern: '^(\\d+) Coins$', extract_value: true, target: 'coins' }], prog_items_init: { coins: 0 } } },
  start_regions: { 1: ['Start'] }, starting_items: { 1: [] },
  items: { 1: Object.fromEntries(['Key', 'Sword', 'Lamp', 'Bow', 'Charm', '5 Coins', 'Rope'].map((name, i) => [name, { name, id: 100 + i, advancement: true }])
    .concat(['Rock', 'Knows Fire', 'Boss Down', 'Victory'].map((name) => [name, { name, id: null, event: true, advancement: true }]))) },
  regions: { 1: {
    Start: { name: 'Start', exits: [{ name: 'door', connected_region: 'Vault', access_rule: has('Key') }], locations: [
      at('Chest', 1, 'Key'), at('Loop A', 2, 'Lamp', has('Bow')), at('Loop B', 3, 'Bow', has('Lamp')), at('Self', 4, 'Charm', has('Charm')),
      { ...at('Gift', 5, 'Rope'), item: { name: 'Rope', player: 2 } }, at('Purse', 6, '5 Coins'),
      event('Rock broken', 'Rock', has('Charm'), 'game_state'), at('Behind rock', 7, 'Rope', has('Rock')),
      event('Fire learned', 'Knows Fire', has('Sword'), 'substrate_state'), event('Hidden lore', 'Knows Fire', has('Charm'), 'substrate_state'),
    ] },
    Vault: { name: 'Vault', exits: [], locations: [at('Vault chest', 8, 'Sword'), event('Boss', 'Boss Down', has('Sword')), at('Trophy', 9, 'Rope', has('Boss Down')), event('End', 'Victory', has('Boss Down'))] },
  } },
});

let sm;
const inv = (s = sm) => Object.fromEntries(Object.entries(s.inventory).filter(([, n]) => n > 0).sort());
const fresh = () => { const s = new StateManager(evaluateRule, quiet); s.loadFromJSON(doc(), '1'); s.computeReachableRegions(); return s; };
const connect = (extra = {}) => sm.applyRuntimeState({ serverCheckedLocationNames: [], startingItemsFromServer: true, ...extra });
const back = (place, itemName) => ({ itemName, locationNameToMark: place, senderSlot: 1, fromOwnLocation: true });

beforeEach(() => { vi.spyOn(console, 'log').mockImplementation(() => {}); sm = fresh(); });

describe('what a connect keeps', () => {
  it('the items of checks in logic, chains and the events between them included; the places stay unchecked', () => {
    connect({ offline: { checks: ['Trophy', 'Vault chest', 'Chest'] } });
    expect(inv()).toEqual({ 'Boss Down': 1, Key: 1, Rope: 1, Sword: 1, Victory: 1 });
    expect(['Trophy', 'Vault chest', 'Chest'].some((n) => sm.checkedLocations.has(n))).toBe(false);
  });

  it('not what is out of logic: no item supports its own check, and two do not support each other', () => {
    connect({ offline: { checks: ['Loop A', 'Loop B', 'Self', 'Vault chest'] } });
    expect(inv()).toEqual({});
  });

  it("the server's items are the start: they put an offline check in logic", () => {
    connect({ offline: { checks: ['Vault chest'] }, receivedItemsForProcessing: [{ itemName: 'Key', locationNameToMark: 'Chest', fromOwnLocation: false }] });
    expect(inv()).toMatchObject({ Key: 1, Sword: 1 });
  });

  it("not another player's item, not a place the server has, not one whose item is in the same list", () => {
    connect({ offline: { checks: ['Gift', 'Chest', 'Purse'] }, serverCheckedLocationNames: ['Purse'], receivedItemsForProcessing: [back('Chest', 'Key')] });
    expect(inv()).toEqual({ Key: 1 });
    expect(sm.keptItems.size).toBe(0);
  });

  it('a check out of logic at the connect stays away when a later item opens it (the server returns it then)', () => {
    connect({ offline: { checks: ['Vault chest'] } });
    sm.addItemToInventory('Key', 1);
    sm.computeReachableRegions();
    expect(inv()).toEqual({ Key: 1 });
  });

  it('without offline checks: the same as an update that does not name any', () => {
    const other = fresh();
    connect({ offline: { checks: [], events: [] } });
    other.applyRuntimeState({ serverCheckedLocationNames: [], startingItemsFromServer: true });
    const { snapshotCount: a, ...x } = sm.getSnapshot(); const { snapshotCount: b, ...y } = other.getSnapshot();
    expect(x).toEqual(y);
  });
});

describe('opened things', () => {
  it('a broken rock is back at once, also out of logic, with the check behind it', () => {
    connect({ offline: { checks: ['Behind rock'], events: ['Rock broken'] } });
    expect(inv()).toEqual({ Rock: 1, Rope: 1 });
    expect(sm.checkedLocations.has('Rock broken')).toBe(true);
    expect(sm.checkLocation('Rock broken', true, true).reason).toBe('already_checked'); // the glue's own re-apply
  });

  it('what was learned is back only when in logic', () => {
    connect({ offline: { checks: ['Chest', 'Vault chest'], events: ['Fire learned', 'Hidden lore'] } });
    expect(inv()['Knows Fire']).toBe(1);
    expect(sm.checkedLocations.has('Fire learned')).toBe(true);
    expect(sm.checkedLocations.has('Hidden lore')).toBe(false);
  });

  it('never the goal or an event that is collected on reach', () => {
    connect({ offline: { checks: ['Chest'], events: ['Boss', 'End'] } });
    expect(inv()).toEqual({ Key: 1 });
  });
});

describe('when the server returns the items', () => {
  beforeEach(() => connect({ offline: { checks: ['Chest', 'Vault chest', 'Purse'] } }));
  const receive = (...items) => sm.applyRuntimeState({ resetInventory: false, receivedItemsForProcessing: items });

  it('each is counted once, its counter too', () => {
    const before = inv(); const coins = sm.prog_items['1'].coins;
    expect(coins).toBe(5);
    receive(back('Chest', 'Key'), back('Purse', '5 Coins'));
    receive(back('Vault chest', 'Sword'));
    expect(inv()).toEqual(before);
    expect(sm.prog_items['1'].coins).toBe(coins);
    expect(sm.keptItems.size).toBe(0);
  });

  it("another slot's copy from a place with the same name is a second one, and ours is still counted once", () => {
    receive({ ...back('Chest', 'Key'), senderSlot: 2, fromOwnLocation: false });
    expect(sm.inventory.Key).toBe(2);
    receive(back('Chest', 'Key'));
    expect(sm.inventory.Key).toBe(2);
  });

  it('another item than our rules say: ours goes, the server\'s is added', () => {
    receive(back('Purse', 'Rope'));
    expect(inv()).toMatchObject({ Rope: 1 });
    expect(inv()['5 Coins']).toBeUndefined();
    expect(sm.prog_items['1'].coins).toBe(0);
  });

  it("a place that holds another player's item after all: the kept item goes", () => {
    sm.applyRuntimeState({ resetInventory: false, keptItemsGone: ['Purse', 'Chest to nowhere'] });
    expect(inv()['5 Coins']).toBeUndefined();
    expect(inv().Key).toBe(1);
  });

  it('made again offline, one by one or in a batch: the item is not given twice', () => {
    sm.checkLocation('Chest');
    sm.batchCheckLocations(['Purse', 'Vault chest']);
    expect(inv()).toMatchObject({ Key: 1, '5 Coins': 1, Sword: 1 });
  });

  it('the next full list starts over', () => {
    connect({ offline: { checks: ['Chest'] } });
    expect(inv()).toEqual({ Key: 1 });
    connect({ offline: { checks: ['Chest'] }, receivedItemsForProcessing: [back('Chest', 'Key')] }); // returned by the list itself
    expect(inv()).toEqual({ Key: 1 });
    expect(sm.keptItems.size).toBe(0);
    connect();
    expect(inv()).toEqual({});
  });
});

describe('the same world loaded again before login (the goal marked)', () => {
  const marked = () => { const d = doc(); d.regions[1].Vault.locations.find((l) => l.name === 'End').event_kind = 'goal'; return d; };
  const play = () => { for (const n of ['Chest', 'Purse', 'Vault chest', 'Trophy']) sm.checkLocation(n); sm.checkLocation('Rock broken', true, true); };
  const load = (d, carryState) => loadRulesOrReport(sm, d, '1', 1, () => {}, { carryState });

  it('keeps items, checks, opened things and counters; the goal is open again', async () => {
    play();
    const before = inv();
    expect(before.Victory).toBe(1);
    await load(marked(), true);
    const { Victory, ...rest } = before;
    expect(inv()).toEqual(rest);
    expect(sm.prog_items['1'].coins).toBe(5);
    expect([...sm.checkedLocations].sort()).toEqual(['Boss', 'Chest', 'Purse', 'Rock broken', 'Trophy', 'Vault chest']);
    expect(sm.getSnapshot().locationReachability.End).toBe('reachable');
  });

  it('without the request, or for another seed, nothing is carried', async () => {
    play();
    await load(marked(), false);
    expect(inv()).toEqual({});
    play();
    await load({ ...marked(), seed_name: '78' }, true);
    expect(inv()).toEqual({});
  });
});
