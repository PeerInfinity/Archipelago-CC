/**
 * The counters a game adds up from its items (prog_items: DLCQuest's coins, LADX's rupees) after a connect
 * (⚖ the maintainer 2026-12-16: the app resets them when it connects).
 *
 * A connect, a reconnect and a /sync empty the inventory and add every item again, so the counters start again
 * too. Before this, DLCQuest read 12 coins after a first connect with nothing checked, where 4 is right, and
 * every /sync added the whole amount once more.
 *
 * Driven on the REAL `StateManager` with the payloads messageHandler sends. The expected totals are summed here
 * from the numbers in the item names, not read from the code under test.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const PRESETS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'presets');
const SEED1 = 'AP_14089154938208861744';
const rulesOf = (game) => JSON.parse(readFileSync(join(PRESETS, game, SEED1, `${SEED1}_rules.json`), 'utf8'));
const GAMES = { dlcquest: { counter: ' coins', item: /^(\d+) coins?$/ }, ladx: { counter: 'RUPEES', item: /^(\d+) Rupees$/ } };

const load = async (rules, player = '1') => {
  const { StateManager } = await import('../stateManager.js');
  const { evaluateRule } = await import('../../shared/ruleEngine.js');
  const { workerLoggerInstance } = await import('../../../app/core/universalLogger.js');
  const sm = new StateManager(evaluateRule, workerLoggerInstance);
  sm.loadFromJSON(structuredClone(rules), player);
  sm.computeReachableRegions();
  return sm;
};

/** What the server holds once every `step`-th ID-bearing location is checked (0 = none). */
const serverSide = (sm, rules, step, player = '1') => {
  const checked = step ? [...sm.locations.values()].filter((l) => l.id).filter((_, i) => i % step === 0) : [];
  const names = [...rules.starting_items[player], ...checked.filter((l) => String(l.item?.player ?? player) === player).map((l) => l.item?.name)];
  return { checked: checked.map((l) => l.name), items: names.filter((n) => sm.itemData[n]?.id != null) };
};
const details = (items) => items.map((itemName) => ({ itemName, locationNameToMark: null }));
const connected = (sm, { checked }) => sm.applyRuntimeState({
  serverCheckedLocationNames: checked, serverUncheckedLocationNames: [], startingItemsFromServer: true,
});
const index0 = (sm, { items }) => sm.applyRuntimeState({
  resetInventory: true, startingItemsFromServer: true, rederiveIdlessLocations: true, receivedItemsForProcessing: details(items),
});
const connect = (sm, server) => { connected(sm, server); index0(sm, server); };

const held = (sm, { item }) => Object.entries(sm.inventory).reduce((sum, [name, n]) => sum + n * Number(name.match(item)?.[1] ?? 0), 0);
const counter = (sm, game, player = '1') => sm.prog_items[player][game.counter];
const SYNCS = [['connect', connect], ['reconnect', connect], ['/sync', index0], ['second /sync', index0]];

describe('a connect counts every item once', () => {
  for (const [name, game] of Object.entries(GAMES)) {
    it.each([['no', 0], ['half the', 2], ['all', 1]])(`${name}, %s places checked: connect, reconnect, /sync twice`, async (_, step) => {
      const rules = rulesOf(name);
      const sm = await load(rules);
      const server = serverSide(sm, rules, step);
      for (const [what, go] of SYNCS) {
        go(sm, server);
        expect([what, counter(sm, game)]).toEqual([what, held(sm, game)]);
      }
      if (step) expect(counter(sm, game)).toBeGreaterThan(0);
    });
  }

  it('one update that carries the checks and the items counts them once too', async () => {
    const rules = rulesOf('dlcquest');
    const sm = await load(rules);
    const { checked, items } = serverSide(sm, rules, 2);
    sm.applyRuntimeState({ serverCheckedLocationNames: checked, startingItemsFromServer: true, receivedItemsForProcessing: details(items) });
    expect(held(sm, GAMES.dlcquest)).toBeGreaterThan(0);
    expect(counter(sm, GAMES.dlcquest)).toBe(held(sm, GAMES.dlcquest));
  });

  it('slot 2', async () => {
    const rules = rulesOf('dlcquest');
    for (const [key, v] of Object.entries(rules)) {
      if (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).join() === '1') rules[key] = { 2: v[1] };
    }
    for (const l of Object.values(rules.regions[2]).flatMap((r) => r.locations || [])) if (l.item) l.item.player = 2;
    const sm = await load(rules, '2');
    const server = serverSide(sm, rules, 2, '2');
    for (const [, go] of SYNCS) go(sm, server);
    expect(held(sm, GAMES.dlcquest)).toBeGreaterThan(0);
    expect(counter(sm, GAMES.dlcquest, '2')).toBe(held(sm, GAMES.dlcquest));
  });
});

describe('items kept over a connect (keptItems.js) are counted once', () => {
  /** Every own check in logic, made offline; `server` = what the server has got of them so far. */
  const playAll = async (rules) => {
    const sm = await load(rules);
    for (let more = true; more;) {
      more = false;
      for (const l of sm.locations.values()) {
        if (!l.id || sm.checkedLocations.has(l.name) || !sm.knownReachableRegions.has(l.region) || !sm.isLocationAccessible(l)) continue;
        sm.checkLocation(l.name, true);
        sm.computeReachableRegions();
        more = true;
      }
    }
    return { sm, places: [...sm.locations.values()].filter((l) => l.id && sm.checkedLocations.has(l.name)) };
  };
  const back = (l) => ({ itemName: l.item.name, locationNameToMark: l.name, senderSlot: 1, fromOwnLocation: true });

  it.each(Object.keys(GAMES))('%s: before a check is confirmed, after it, over a reconnect and a /sync', async (name) => {
    const game = GAMES[name];
    const { sm, places } = await playAll(rulesOf(name));
    const right = counter(sm, game);
    expect(right).toBeGreaterThan(0);
    expect(right).toBe(held(sm, game));
    const server = [];
    const login = () => sm.applyRuntimeState({
      serverCheckedLocationNames: server.map((l) => l.name), startingItemsFromServer: true,
      receivedItemsForProcessing: server.map(back), offline: { checks: places.filter((l) => !server.includes(l)).map((l) => l.name), events: [] },
    });
    const sync = () => sm.applyRuntimeState({
      resetInventory: true, rederiveIdlessLocations: true, startingItemsFromServer: true,
      receivedItemsForProcessing: server.map(back), offline: { checks: places.filter((l) => !server.includes(l)).map((l) => l.name), events: [] },
    });
    const same = (what) => expect([what, counter(sm, game), held(sm, game)]).toEqual([what, right, right]);
    login();
    same('connected, nothing confirmed');
    expect(sm.keptItems.size).toBeGreaterThan(0);
    const half = places.filter((_, i) => i % 2);
    for (const l of half) {
      server.push(l);
      sm.applyRuntimeState({ resetInventory: false, receivedItemsForProcessing: [back(l)] });
      sm.checkLocation(l.name, false, true);
      same(`${l.name} confirmed`);
    }
    login();
    same('reconnect, half confirmed');
    sync();
    same('/sync, half confirmed');
    for (const l of places) {
      if (server.includes(l)) continue;
      server.push(l);
      sm.applyRuntimeState({ resetInventory: false, receivedItemsForProcessing: [back(l)] });
    }
    same('all confirmed');
    expect(sm.keptItems.size).toBe(0);
    login();
    same('reconnect, all confirmed');
  });
});

describe('what the reset starts from', () => {
  it('prog_items_init: the counter starts at it on every reset', async () => {
    const rules = rulesOf('dlcquest');
    rules.game_info[1].prog_items_init[' coins'] = 5;
    const sm = await load(rules);
    const server = serverSide(sm, rules, 0);
    for (const [, go] of SYNCS) {
      go(sm, server);
      expect(counter(sm, GAMES.dlcquest)).toBe(5 + held(sm, GAMES.dlcquest));
    }
  });

  it('no prog_items_init: the counter starts at 0', async () => {
    const rules = rulesOf('dlcquest');
    delete rules.game_info[1].prog_items_init;
    const sm = await load(rules);
    const server = serverSide(sm, rules, 2);
    for (const [, go] of SYNCS) go(sm, server);
    expect(counter(sm, GAMES.dlcquest)).toBe(held(sm, GAMES.dlcquest));
  });

  it('a starting item the server sends is counted once', async () => {
    const rules = rulesOf('ladx');
    rules.starting_items[1].push('50 Rupees');
    const sm = await load(rules);
    expect(counter(sm, GAMES.ladx)).toBe(50);
    const server = serverSide(sm, rules, 0);
    for (const [, go] of SYNCS) {
      go(sm, server);
      expect(counter(sm, GAMES.ladx)).toBe(50);
    }
  });

  it('an ID-less starting item, which the server never sends, is still counted', async () => {
    const rules = rulesOf('dlcquest');
    rules.starting_items[1].push('46 coins');
    const sm = await load(rules);
    const server = serverSide(sm, rules, 0);
    connect(sm, server);
    expect(sm.inventory['46 coins']).toBe(1);
    expect(counter(sm, GAMES.dlcquest)).toBe(held(sm, GAMES.dlcquest));
  });

  it('every received item counts, also past max_count, as in Archipelago (LADX World.collect)', async () => {
    const rules = rulesOf('ladx');
    const sm = await load(rules);
    const max = sm.itemData['50 Rupees'].max_count;
    const server = { checked: [], items: Array(max + 1).fill('50 Rupees') };
    for (const [, go] of SYNCS) go(sm, server);
    expect(sm.inventory['50 Rupees']).toBe(max);
    expect(counter(sm, GAMES.ladx)).toBe(50 * (max + 1));
  });
});

describe('what does not reset the counters', () => {
  it('an incremental update adds to them', async () => {
    const rules = rulesOf('ladx');
    const sm = await load(rules);
    connect(sm, { checked: [], items: ['100 Rupees'] });
    sm.applyRuntimeState({ resetInventory: false, receivedItemsForProcessing: details(['50 Rupees']) });
    expect(counter(sm, GAMES.ladx)).toBe(150);
  });
});

describe('a saved inventory sets the counters from the items it holds', () => {
  for (const [name, game] of Object.entries(GAMES)) {
    it.each([['no', 0], ['half the', 2], ['all', 1]])(`${name}, %s places checked: same session, fresh page, loaded twice, inventory alone`, async (_, step) => {
      const rules = rulesOf(name);
      rules.game_info[1].prog_items_init[game.counter] = 5;
      const first = await load(rules);
      connect(first, serverSide(first, rules, step));
      const { inventory, checkedLocations } = structuredClone({ inventory: first.inventory, checkedLocations: [...first.checkedLocations] });
      const right = 5 + held(first, game);
      for (const sm of [first, await load(rules)]) {
        for (const payload of [{ inventory, checkedLocations }, { inventory, checkedLocations }, { inventory }]) {
          sm.applyRuntimeState(structuredClone(payload));
          expect(counter(sm, game)).toBe(right);
        }
      }
    });
  }
});

it('an edited snapshot: the counters follow the edited item counts', async () => {
  const rules = rulesOf('ladx');
  rules.starting_items[1].push('50 Rupees'); // added before the saved counts replace it: never counted on top
  const sm = await load(rules);
  connect(sm, { checked: [], items: ['100 Rupees', '50 Rupees'] });
  sm.applyRuntimeState({ inventory: { ...sm.inventory, '100 Rupees': 0, '50 Rupees': 3 }, checkedLocations: [...sm.checkedLocations] });
  expect(counter(sm, GAMES.ladx)).toBe(150);
  sm.applyRuntimeState({ inventory: { ...sm.inventory, '50 Rupees': 1 } });
  expect(counter(sm, GAMES.ladx)).toBe(50);
});

it.each(['clearInventory', 'clearState'])('%s: every counter back to its initial value', async (method) => {
  const rules = rulesOf('dlcquest');
  rules.game_info[1].prog_items_init[' coins'] = 5;
  const sm = await load(rules);
  sm.beginBatchUpdate(true); // clearInventory recomputes reachability (and collects again) outside a batch
  Object.assign(sm.prog_items[1], { ' coins': 99, ' coins freemium': 99, other: 99 });
  sm[method]({ recomputeAndSendUpdate: false });
  expect(sm.prog_items[1]).toEqual({ ' coins': 5, ' coins freemium': 0, other: 0 });
});
