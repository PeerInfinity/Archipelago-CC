/**
 * Credit ties (creditTies.js) on the real StateManager: an event and its credits (`credit_of`) are checked together,
 * by every path a check can take, and the event's item is counted once.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SeedlingEventCollector } from '../../flashPanel/seedlingEventCollector.js';
import { runtimeEventsOf } from '../../flashPanel/seedlingPlaybackController.js';
import { createObstacleEventCollector } from '../../mazeRoom/mazeObstacleEvents.js';
import { evaluateRule } from '../../shared/ruleEngine.js';
import { StateManager } from '../stateManager.js';
import { TiedCheckedSet, buildCreditTies } from './creditTies.js';
import { loadRulesOrReport } from './rulesLoadFailure.js';
import { WorkerSpoilerTest } from './workerSpoilerTest.js';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const quiet = { log() {}, debug() {}, info() {}, warn() {}, error() {} };
const has = (name) => ({ rule: 'Has', args: { item_name: name } });
const at = (name, id, item, rule = null, extra = {}) => ({ name, id, item: { name: item, player: 1, advancement: true }, access_rule: rule, ...extra });
const event = (name, item, rule, kind, creditOf) => at(name, null, item, rule, {
  event: true, ...(kind ? { event_kind: kind } : {}), ...(creditOf ? { credit_of: creditOf } : {}),
});

/** One tie per kind of event: a game's flag with TWO credits, a substrate's knowledge, a logic event. */
const doc = () => ({
  schema_version: 3, seed_name: '78', game_name: 'Ties', player_names: { 1: 'P' }, world: { 1: { game: 'Ties' } },
  start_regions: { 1: ['Start'] }, starting_items: { 1: [] },
  items: { 1: Object.fromEntries(['Key', 'Spear'].map((name, i) => [name, { name, id: 100 + i, advancement: true }])
    .concat(['Lock open', 'Knows Fire', 'Boss Down'].map((name) => [name, { name, id: null, event: true, advancement: true }]))) },
  regions: { 1: {
    Start: { name: 'Start', exits: [{ name: 'door', connected_region: 'Far', access_rule: has('Lock open') }], locations: [
      at('Chest', 1, 'Key'), at('Rack', 2, 'Spear'),
      event('Lock', 'Lock open', has('Key'), 'game_state'),
      event('Lock (near)', 'Lock open', has('Spear'), 'game_state', 'Lock'),
      event('Lock (above)', 'Lock open', has('Spear'), 'game_state', 'Lock'),
      event('Fire', 'Knows Fire', null, 'substrate_state'),
      event('Fire (book)', 'Knows Fire', null, 'substrate_state', 'Fire'),
      event('Boss', 'Boss Down', has('Key')),
      event('Boss (back door)', 'Boss Down', has('Key'), null, 'Boss'),
      event('Lone', 'Knows Fire', has('Spear'), 'game_state', 'No such place'),
    ] },
    Far: { name: 'Far', exits: [], locations: [at('Far chest', 3, 'Key')] },
  } },
});
const LOCK = ['Lock', 'Lock (above)', 'Lock (near)'];

let sm;
const fresh = () => { const s = new StateManager(evaluateRule, quiet); s.loadFromJSON(doc(), '1'); s.computeReachableRegions(); return s; };
const checked = (s = sm) => [...s.checkedLocations].sort();
const connect = (extra = {}) => sm.applyRuntimeState({ serverCheckedLocationNames: [], startingItemsFromServer: true, ...extra });
/** ReceivedItems index 0 (a connect's second message, `/sync`): the inventory starts again, the checks stay. */
const index0 = () => sm.applyRuntimeState({ resetInventory: true, startingItemsFromServer: true, rederiveIdlessLocations: true, receivedItemsForProcessing: [] });

beforeEach(() => { vi.spyOn(console, 'log').mockImplementation(() => {}); sm = fresh(); });

describe('the ties of a rules document', () => {
  it('join an event with all its credits, in both directions; a name that is not here ties nothing', () => {
    expect(Object.fromEntries([...sm.creditTies].map(([n, others]) => [n, [...others].sort()]))).toEqual({
      Boss: ['Boss (back door)'], 'Boss (back door)': ['Boss'],
      Fire: ['Fire (book)'], 'Fire (book)': ['Fire'],
      Lock: ['Lock (above)', 'Lock (near)'], 'Lock (above)': ['Lock', 'Lock (near)'], 'Lock (near)': ['Lock', 'Lock (above)'],
    });
    sm.checkLocation('Lone', true, true);
    expect(checked()).toEqual(['Lone']);
  });

  it('a credit of a credit is in the same tie, whatever the order of the locations', () => {
    const rows = [['c', { credit_of: 'b' }], ['b', { credit_of: 'a' }], ['a', {}]];
    for (const order of [rows, [...rows].reverse()]) {
      const ties = buildCreditTies(new Map(order));
      expect(['a', 'b', 'c'].map((n) => ties.get(n).length)).toEqual([2, 2, 2]);
    }
  });

  it('are the new document\'s after a load', () => {
    const plain = doc();
    for (const l of plain.regions[1].Start.locations) delete l.credit_of;
    sm.loadFromJSON(plain, '1');
    sm.checkLocation('Lock', true, true);
    expect(checked()).toEqual(['Lock']);
  });
});

describe('every path a check can take', () => {
  it.each(LOCK)('one forced check of "%s" (a runtime collector): all its places, one item', (name) => {
    expect(sm.checkLocation(name, true, true).success).toBe(true);
    expect(checked()).toEqual(LOCK);
    expect(sm.inventory['Lock open']).toBe(1);
    for (const other of LOCK) expect(sm.checkLocation(other, true, true).reason).toBe('already_checked');
    expect(sm.inventory['Lock open']).toBe(1);
  });

  it('one unforced check (a click): the credit in logic checks its event too, though the event is not in logic', () => {
    sm.addItemToInventory('Spear', 1);
    expect(sm.checkLocation('Lock').reason).toBe('not_accessible');
    expect(sm.checkLocation('Lock (near)').success).toBe(true);
    expect(checked()).toEqual(LOCK);
    expect(sm.inventory['Lock open']).toBe(1);
  });

  it('a check without items marks them and adds none', () => {
    sm.checkLocation('Lock (near)', false, true);
    expect(checked()).toEqual(LOCK);
    expect(sm.inventory['Lock open'] ?? 0).toBe(0);
  });

  it('a batch of checks: one item, also when the batch names two places of the event', () => {
    sm.batchCheckLocations(['Lock (near)', 'Lock']);
    expect(checked()).toEqual(expect.arrayContaining(LOCK));
    expect(sm.inventory['Lock open']).toBe(1);
  });

  it('collected on reach (a logic event): both places, one item', () => {
    sm.checkLocation('Chest');
    sm.computeReachableRegions();
    expect(checked()).toEqual(['Boss', 'Boss (back door)', 'Chest']);
    expect(sm.inventory['Boss Down']).toBe(1);
  });

  it.each(['Lock', 'Lock (near)'])("the server's checked list naming only \"%s\": the whole list, and news of one check", (name) => {
    connect({ serverCheckedLocationNames: [name] });
    expect(checked()).toEqual(LOCK);
    sm = fresh();
    sm.applyRuntimeState({ resetInventory: false, serverCheckedLocationNames: [name] });
    expect(checked()).toEqual(LOCK);
  });

  it.each(['Lock', 'Lock (near)'])('a loaded save naming only "%s": both places, the item count as saved', (name) => {
    sm.applyRuntimeState({ inventory: { 'Lock open': 1 }, checkedLocations: [name] });
    expect(checked()).toEqual(LOCK);
    expect(sm.inventory['Lock open']).toBe(1);
  });

  it('the same world loaded again with its state carried on: both places, one item', async () => {
    sm.checkLocation('Lock (near)', true, true);
    sm.addItemToInventory('Key', 1);
    sm.computeReachableRegions();
    expect(sm.inventory['Boss Down']).toBe(1);
    sm.addItemToInventory('Boss Down', 1); // a copy from elsewhere is not the event's: it goes on as well
    await loadRulesOrReport(sm, doc(), '1', 1, () => {}, { carryState: true });
    expect(checked()).toEqual(['Boss', 'Boss (back door)', ...LOCK]);
    expect(sm.inventory['Lock open']).toBe(1);
    expect(sm.inventory['Boss Down']).toBe(2);
  });

  it('a re-derive after a reset (index 0, /sync, twice): both places stay, the item is back once', () => {
    sm.checkLocation('Lock', true, true);
    index0();
    index0();
    expect(checked()).toEqual(LOCK);
    expect(sm.inventory['Lock open']).toBe(1);
  });

  it.each([[LOCK], [['Lock']], [['Lock (near)']]])('a connect that names the opened things %j: both places, one item', (events) => {
    connect({ offline: { events } });
    expect(checked()).toEqual(LOCK);
    expect(sm.inventory['Lock open']).toBe(1);
  });

  it('a connect that names learned things: both places, one item', () => {
    connect({ offline: { events: ['Fire', 'Fire (book)'] } });
    expect(checked()).toEqual(['Fire', 'Fire (book)']);
    expect(sm.inventory['Knows Fire']).toBe(1);
  });

  it('the snapshot the page reads has both places', () => {
    sm.checkLocation('Lock', true, true);
    expect([...sm.getSnapshot().checkedLocations].sort()).toEqual(LOCK);
  });

  it('the set itself: any add, any assignment', () => {
    sm.checkedLocations.add('Lock');
    expect(checked()).toEqual(LOCK);
    sm.checkedLocations = ['Fire (book)'];
    expect(checked()).toEqual(['Fire', 'Fire (book)']);
    expect(sm.checkedLocations).toBeInstanceOf(TiedCheckedSet);
  });
});

/** Archipelago collects an event and its credit in two steps; the replay of its sweep finds the second one done. */
it('the spoiler replay: both steps pass, the second adds nothing', async () => {
  const step = (sphereIndex, locations, items) => ({ sphereIndex, locations, inventoryDetails: { base_items: items },
    accessibleLocations: [], accessibleRegions: [] });
  const replay = new WorkerSpoilerTest(sm, () => {});
  replay.compareLocations = () => ({ passed: true }); // what is open is the reachability tests' matter
  replay.compareRegions = () => ({ passed: true });
  const result = await replay.run([
    step('0', [], {}), step('0.1', ['Chest'], { Key: 1 }), step('0.2', ['Rack'], { Key: 1, Spear: 1 }),
    step('1.1', ['Lock'], { Key: 1, Spear: 1, 'Lock open': 1 }), step('1.2', ['Lock (near)'], { Key: 1, Spear: 1, 'Lock open': 2 }),
  ], { playerId: 1 });
  expect(result).toMatchObject({ passed: true, mismatchDetails: [] });
  expect(checked()).toEqual(expect.arrayContaining(LOCK));
  expect(sm.inventory['Lock open']).toBe(1);
});

/** The committed Seedling worlds: their pairs are read off the rules, so a new credit joins these rows by itself. */
describe.each(['seedling_playthrough', 'seedling_playthrough_maze'])('the committed %s', (preset) => {
  const rules = JSON.parse(readFileSync(join(REPO, 'frontend/presets', preset, 'AP_1/AP_1_rules.json'), 'utf8'));
  const pairs = Object.values(rules.regions[1]).flatMap((r) => r.locations ?? []).filter((l) => l.credit_of)
    .map((l) => ({ credit: l.name, event: l.credit_of }));
  let seedling;
  beforeEach(() => { seedling = new StateManager(evaluateRule, quiet); seedling.loadFromJSON(structuredClone(rules), '1'); });
  const both = ({ credit, event: name }) => [seedling.checkedLocations.has(name), seedling.checkedLocations.has(credit)];

  it('has credits', () => { expect(pairs.length).toBeGreaterThan(0); });

  it("the game's own flag (the real-game panel's collector) checks the pair, with one item", () => {
    const events = runtimeEventsOf(rules, 1).events;
    const collector = new SeedlingEventCollector({ getEvents: () => events });
    for (const pair of pairs) {
      const ev = events.find((e) => e.location === pair.event);
      const effects = collector.onLoad([{ level: ev.level, tag: ev.tag }]);
      expect(effects.map((e) => e.location)).toEqual([pair.event]);
      for (const e of effects) seedling.checkLocation(e.location, true, true); // the glue's collectEvent
      expect(both(pair)).toEqual([true, true]);
      expect(seedling.inventory[pair.event]).toBe(1);
      collector.noteStateManagerChecked(seedling.checkedLocations);
      expect(collector.onRederive([]).map((e) => e.location)).toContain(pair.event);
      expect(seedling.checkLocation(pair.event, true, true).reason).toBe('already_checked');
    }
  });

  it("the maze's collector checks the pair, with one item, and does not send it again once the credit was clicked", async () => {
    const sent = [];
    const collector = createObstacleEventCollector({
      checkLocation: async (...args) => { sent.push(args[0]); return seedling.checkLocation(...args); },
      getSnapshot: () => seedling.getSnapshot(),
    });
    const [first, ...rest] = pairs;
    collector.collect([first.event]);
    await Promise.resolve();
    expect(both(first)).toEqual([true, true]);
    expect(seedling.inventory[first.event]).toBe(1);
    for (const pair of rest) {
      seedling.checkLocation(pair.credit, true, true);
      expect(collector.collect([pair.event])).toEqual([]);
      expect(both(pair)).toEqual([true, true]);
      expect(seedling.inventory[pair.event]).toBe(1);
    }
    expect(sent).toEqual([first.event]);
  });
});
