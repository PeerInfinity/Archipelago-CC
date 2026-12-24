/**
 * Costs planned along open ways, on made-up worlds with the real StateManager and the real planner. "The short way" is
 * Start → Cave, behind a lock; "the long way" is Start → Hill → Lake → Cave.
 */
import { existsSync, readFileSync } from 'node:fs';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { evaluateRule } from '../shared/ruleEngine.js';
import { CostPlanner, topologyFromRulesJson } from '../shared/procgen/loopCostPlanner.js';
import { generateLoopCosts } from '../shared/procgen/loopCostGenerator.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { substrateRegistryEntry as actionNodesEntry } from '../actionNodes/actionNodesLibrary.js';
import { substrateRegistryEntry as mazeEntry } from '../mazeRoom/mazeRoomLibrary.js';
import { initialiseLoopCosts } from '../apworldEditor/slotInitialise.js';
import { CostPlanner as AppCostPlanner } from '../loopsCostDebugger/costPlanner.js';
import { documentStateManager } from '../loopsCostDebugger/documentStateManager.js';
import { stampLoopCosts } from '../../../scripts/test/presetLoopCosts.mjs';
import { openWay, openWaysFor, planAlongOpenWays } from './openWays.js';

const has = (name) => ({ rule: 'Has', args: { item_name: name } });
const exit = (name, to, rule = null) => ({ name, connected_region: to, access_rule: rule });
const chest = (name, id, item, player = 1) => ({ name, id, item: { name: item, player }, access_rule: null });

function world({ lock = has('Key'), hill = null, startRegions = ['Start'], hillChest = chest('Hill Chest', 2, 'Rope'), startItems = [], extra = {} } = {}) {
  return {
    schema_version: 3, seed_name: '1', game_name: 'Ways', player_names: { 1: 'P', 2: 'Q' }, world: { 1: { game: 'Ways' } }, game_info: { 1: {} },
    start_regions: { 1: startRegions }, starting_items: { 1: startItems },
    items: { 1: { ...Object.fromEntries(['Key', 'Rope', 'Lamp'].map((name, i) => [name, { name, id: 100 + i, advancement: true }])),
      Bell: { name: 'Bell', id: null, event: true, advancement: true } } },
    regions: { 1: {
      Start: { name: 'Start', exits: [exit('short', 'Cave', lock), exit('up', 'Hill', hill)], locations: [chest('Start Chest', 1, 'Key')] },
      Hill: { name: 'Hill', exits: [exit('down', 'Lake')], locations: [hillChest] },
      Lake: { name: 'Lake', exits: [exit('in', 'Cave')], locations: [] },
      Cave: { name: 'Cave', exits: [], locations: [chest('Cave Chest', 3, 'Lamp'), chest('Cave Shelf', 4, 'Rope')] },
      ...extra,
    } },
  };
}
const line = (sphere_index, sphere_locations, base_items = {}) => ({ type: 'state_update', sphere_index, player_data: { 1: { sphere_locations, new_accessible_regions: [], new_inventory_details: { base_items } } } });

function plan(rules, sphereLog, { open = true, ...options } = {}) {
  const planner = new CostPlanner({ topology: topologyFromRulesJson(rules, '1'), playerId: '1' });
  planner.loadSphereLog(sphereLog);
  const said = [];
  const ways = open ? planAlongOpenWays(planner, { rules, playerId: '1', sphereLog, log: (level, text) => said.push([level, text]), ...options }) : null;
  planner.planAll();
  const wayTo = (name) => planner.getPlannedSteps().find((s) => s.phase === 'CHECK' && s.locationName === name)?.path.steps.map((s) => s.region);
  const { regions, locations } = planner.getCostData();
  return { planner, ways, said, wayTo, prices: { regions, locations } };
}
const LONG = ['Start', 'Hill', 'Lake', 'Cave'];
const SHORT = ['Start', 'Cave'];

beforeEach(() => { for (const m of ['log', 'info', 'warn', 'debug']) vi.spyOn(console, m).mockImplementation(() => {}); });
afterEach(() => vi.restoreAllMocks());

describe('the way to a check', () => {
  it('goes around a lock until the key is held, and through it afterwards', () => {
    const log = [line(0.1, ['Cave Chest']), line(0.2, ['Start Chest'], { Key: 1 }), line(0.3, ['Cave Shelf'])];
    const open = plan(world(), log);
    expect(open.wayTo('Cave Chest')).toEqual(LONG);
    expect(open.wayTo('Cave Shelf')).toEqual(SHORT);
    expect(open.ways.fallbacks).toEqual([]);
    expect(plan(world(), log, { open: false }).wayTo('Cave Chest')).toEqual(SHORT); // what it replaces
  });

  it("holds the entries before it, not its own entry's item nor a later one's", () => {
    const open = plan(world(), [line(0.1, ['Cave Chest', 'Start Chest'], { Lamp: 1, Key: 1 }), line(0.2, ['Cave Shelf'])]);
    expect(open.wayTo('Cave Chest')).toEqual(LONG);
    expect(open.wayTo('Cave Shelf')).toEqual(SHORT);
  });

  it('an item another player sends opens the lock from the sphere that lists it', () => {
    const log = [line(0.1, ['Cave Chest']), line(0.2, [], { Key: 1 }), line(0.3, ['Cave Shelf'])];
    const open = plan(world(), log);
    expect(open.wayTo('Cave Chest')).toEqual(LONG);
    expect(open.wayTo('Cave Shelf')).toEqual(SHORT);
  });

  it("an item found for another player is not held", () => {
    const rules = world({ hillChest: chest('Hill Chest', 2, 'Key', 2) });
    expect(plan(rules, [line(0.1, ['Hill Chest']), line(0.2, ['Cave Chest'])]).wayTo('Cave Chest')).toEqual(LONG);
  });

  it('starting items are held once, also when the log lists them', () => {
    const lock = { rule: 'Has', args: { item_name: 'Key', count: 2 } };
    const log = [line(0, [], { Key: 1 }), line(0.1, ['Cave Chest'])];
    expect(plan(world({ lock, startItems: ['Key'] }), log).wayTo('Cave Chest')).toEqual(LONG);
    expect(plan(world({ startItems: ['Key'] }), log).wayTo('Cave Chest')).toEqual(SHORT);
    const three = { rule: 'Has', args: { item_name: 'Key', count: 3 } }; // one to start with, two in the log: two are held
    expect(plan(world({ lock: three, startItems: ['Key'] }), [line(0, [], { Key: 2 }), line(0.1, ['Cave Chest'])]).wayTo('Cave Chest')).toEqual(LONG);
  });

  it('an event the game collects by itself opens its lock', () => {
    const rules = world({ lock: has('Bell') });
    const log = [line(0.1, ['Cave Chest'])];
    expect(plan(rules, log).wayTo('Cave Chest')).toEqual(LONG);
    rules.regions[1].Start.locations.push({ name: 'Bell rung', id: null, event: true, item: { name: 'Bell', player: 1 }, access_rule: null });
    expect(plan(rules, log).wayTo('Cave Chest')).toEqual(SHORT);
  });

  it('a rule that asks where its exit starts is read with that exit', () => {
    const inStart = { type: 'compare', left: { type: 'attribute', object: { type: 'name', name: 'entrance' }, attr: 'parent_region_name' }, op: '==', right: { type: 'constant', value: 'Start' } };
    expect(plan(world({ lock: inStart }), [line(0.1, ['Cave Chest'])]).wayTo('Cave Chest')).toEqual(SHORT);

    // The game's reachability asks first (loading), the plan's own way last: both hand the rule the same context.
    const seen = [];
    const lock = has('Key');
    plan(world({ lock }), [line(0.1, ['Cave Chest'])],
      { evaluateRule: (rule, context) => { if (rule === lock || rule?.args?.item_name === 'Key') seen.push(context); return evaluateRule(rule, context); } });
    for (const context of [seen[0], seen.at(-1)]) {
      expect(context.parent_region.name).toBe('Start');
      expect([context.resolveName('entrance').parent_region_name, context.resolveName('currentExit')]).toEqual(['Start', 'short']);
    }
  });

  it('a literal true is an open rule', () => {
    expect(plan(world({ lock: true }), [line(0.1, ['Cave Chest'])]).wayTo('Cave Chest')).toEqual(SHORT);
  });

  it('a rule that was open once stays open', () => {
    const log = [line(0.1, ['Cave Chest']), line(0.2, ['Cave Shelf'])];
    let asked = 0;
    const once = (rule, context) => (rule?.probe ? (asked += 1) === 1 : evaluateRule(rule, context));
    expect(plan(world({ lock: { probe: true } }), log, { evaluateRule: once }).wayTo('Cave Shelf')).toEqual(SHORT);
  });

  it("reads a {bool, difficulty} answer as the game's reachability does", () => {
    const log = [line(0.1, ['Cave Chest'])];
    for (const [answer, way] of [[{ bool: false, difficulty: 0 }, LONG], [{ bool: true, difficulty: 51 }, LONG], [{ bool: true, difficulty: 50 }, SHORT]]) {
      const evaluate = (rule, context) => (rule?.probe ? answer : evaluateRule(rule, context));
      expect(plan(world({ lock: { probe: true } }), log, { evaluateRule: evaluate }).wayTo('Cave Chest')).toEqual(way);
    }
  });

  it('every maker of a stored block plans so: a preset writer, the editor, the app planner', async () => {
    const rules = world();
    const log = [line(0.1, ['Cave Chest']), line(0.2, ['Start Chest'], { Key: 1 })];
    const want = plan(rules, log).prices;
    const moves = (block) => Object.fromEntries(Object.entries(block.regions).map(([name, entry]) => [name, { moveCost: entry.moveCost }]));
    const same = (block) => { expect(block.locations).toEqual(want.locations); expect(moves(block)).toEqual(want.regions); };
    same(stampLoopCosts({ ...world(), sphere_log: log }, { sourceFileName: 'test' }));
    same(initialiseLoopCosts(rules, '1', { entries: {}, returnExits: [], sphereLog: log }));

    const planner = new AppCostPlanner({});
    planner.useStateManager(await documentStateManager(structuredClone(rules), '1'), { playerId: '1' });
    const run = () => { planner.planAll(); return planner.getCostData(); };
    planner.loadSphereLog(log);
    same(run());
    planner.reset();
    same(run());
  });

  it('openWaysFor gives a block producer the same prices', () => {
    const rules = world();
    const log = [line(0.1, ['Cave Chest']), line(0.2, ['Start Chest'], { Key: 1 })];
    const block = (options) => generateLoopCosts({ rulesJson: rules, sphereLog: log, playerId: '1', ...options });
    const open = block({ preparePlanner: openWaysFor({ rulesJson: rules, sphereLog: log, playerId: 1 }) });
    expect(open.locations).toEqual(plan(rules, log).prices.locations);
    expect(open.regions.Hill.moveCost).toBeLessThan(block().regions.Hill.moveCost);
  });
});

describe('no open way', () => {
  it("plans today's way and says so in the log", () => {
    const rules = world({ hill: has('Lamp') });
    const log = [line(0.1, ['Cave Chest']), line(0.2, ['Start Chest'], { Key: 1 }), line(0.3, ['Cave Shelf'])];
    const open = plan(rules, log);
    expect(open.wayTo('Cave Chest')).toEqual(SHORT);
    expect(open.ways.fallbacks).toEqual(['Cave Chest']);
    expect(open.said).toHaveLength(1);
    expect(open.said[0][0]).toBe('warn');
    expect(open.said[0][1]).toContain('"Cave Chest"');
    expect(open.wayTo('Cave Shelf')).toEqual(SHORT);
  });

  it('a rule that throws or gives no answer is closed', () => {
    const probe = (answer) => (rule, context) => (rule?.probe ? answer() : evaluateRule(rule, context));
    for (const answer of [() => { throw new Error('probe'); }, () => undefined]) {
      expect(plan(world({ lock: { probe: true } }), [line(0.1, ['Cave Chest'])], { evaluateRule: probe(answer) }).wayTo('Cave Chest')).toEqual(LONG);
    }
  });
});

describe('the rest of the plan', () => {
  it('nothing locked: the same prices as without it', () => {
    const log = [line(0.1, ['Hill Chest'], { Rope: 1 }), line(0.2, ['Cave Chest'], { Lamp: 1 }), line(0.3, ['Start Chest'], { Key: 1 })];
    expect(plan(world({ lock: null }), log).prices).toEqual(plan(world({ lock: null }), log, { open: false }).prices);
  });

  it('a second run of the same planner plans the same, also when it is prepared again', () => {
    const log = [line(0.1, ['Cave Chest']), line(0.2, ['Start Chest'], { Key: 1 }), line(0.3, ['Cave Shelf'])];
    const { planner, prices } = plan(world(), log);
    const again = () => { planner.reset(); planner.planAll(); const { regions, locations } = planner.getCostData(); return { regions, locations }; };
    expect(again()).toEqual(prices);
    planAlongOpenWays(planner, { rules: world(), playerId: '1', sphereLog: log });
    expect(again()).toEqual(prices);
  });

  it('the rules document is left as it was', () => {
    const rules = world();
    const before = structuredClone(rules);
    plan(rules, [line(0.1, ['Cave Chest'])]);
    expect(rules).toEqual(before);
  });

  it("ways start at the world's start region; what lies before the planner's own start is free", () => {
    const rules = world({ startRegions: { default: ['Lobby'], available: [] }, extra: { Lobby: { name: 'Lobby', exits: [exit('go', 'Start')], locations: [] } } });
    const planner = new CostPlanner({ topology: { ...topologyFromRulesJson(rules, '1'), startRegion: 'Start' }, playerId: '1' });
    const log = [line(0.1, ['Cave Chest'])];
    planner.loadSphereLog(log);
    planAlongOpenWays(planner, { rules, playerId: '1', sphereLog: log });
    planner.planAll();
    expect(planner.getPlannedSteps().find((s) => s.phase === 'CHECK').path.steps.map((s) => s.region)).toEqual(LONG);
  });

  it('a level passed twice is explored once, and neighbouring parts of it are one step', () => {
    const regions = new Map(Object.entries({ a1: ['a2'], a2: ['b'], b: ['a3'], a3: ['c'], c: [] })
      .map(([name, to]) => [name, { exits: to.map((t) => exit(`${name}>${t}`, t)) }]));
    const steps = openWay({ regions, isOpen: () => true, roots: ['a1'], target: 'c', keyOf: (n) => n[0] });
    expect(steps.map((s) => s.region)).toEqual(['a', 'b', 'a', 'c']);
    expect(steps[1].exitUsed).toBe('a2>b');

    const rules = world({ extra: { Attic: { name: 'Attic', exits: [], locations: [chest('Attic Chest', 9, 'Rope')] } } });
    rules.regions[1].Cave.exits.push(exit('ladder', 'Attic'));
    const topology = topologyFromRulesJson(rules, '1');
    const planner = new CostPlanner({ topology, playerId: '1' });
    const log = [line(0.1, ['Attic Chest'])];
    planner.loadSphereLog(log);
    // Hill and Cave are parts of one level, named by its first part
    planAlongOpenWays(planner, { rules, playerId: '1', sphereLog: log, keyOf: (n) => (n === 'Cave' ? 'Hill' : n) });
    planner._beginEntry(planner._entries[0]);
    expect(planner._currentPath.steps.map((s) => s.region)).toEqual(['Start', 'Hill', 'Lake', 'Hill', 'Attic']);
    expect(planner._regionsToExplore).toEqual(['Hill', 'Lake', 'Attic']);
  });
});

describe('levels', () => {
  // The maze substrate says that the regions of one level are one block; without it a level is only its parts.
  beforeEach(() => { substrateRegistry.clear(); substrateRegistry.register(mazeEntry); });
  afterEach(() => substrateRegistry.clear());

  it("the app planner's way names a level, not its parts", async () => {
    const rules = JSON.parse(readFileSync(new URL('../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json', import.meta.url)));
    const face = await documentStateManager(rules, '1');
    const planner = new AppCostPlanner({});
    planner.useStateManager(face, { playerId: '1' });
    planner.loadSphereLog(rules.sphere_log);
    planner.planAll();
    const parts = [...face.getStaticData().regions.keys()].filter((name) => face.levels.keyOf(name) !== name);
    const passed = new Set(planner.getPlannedSteps().flatMap((s) => s.path?.steps.map((x) => x.region) ?? []));
    expect(parts.length).toBeGreaterThan(0);
    expect(parts.filter((name) => passed.has(name))).toEqual([]);
  });

  it('subregions keep prices of their own, so the way names each of them and not their region', async () => {
    substrateRegistry.register(actionNodesEntry);
    const rules = JSON.parse(readFileSync(new URL('../../presets/action_nodes_last_tide/AP_1/AP_1_rules.json', import.meta.url)));
    const face = await documentStateManager(rules, '1');
    const planner = new AppCostPlanner({});
    planner.useStateManager(face, { playerId: '1' });
    planner.loadSphereLog(rules.sphere_log);
    planner.planAll();
    const { regions } = face.getStaticData();
    const passed = [...new Set(planner.getPlannedSteps().flatMap((s) => s.path?.steps.map((x) => x.region) ?? []))];
    expect(passed.some((name) => face.levels.keyOf(name) !== name)).toBe(true);
    expect(passed.filter((name) => !regions.has(name))).toEqual([]);
  });
});

describe('what a standalone page loads', () => {
  /** Every file `entry` imports, static or dynamic. */
  const graphOf = (entry) => {
    const seen = new Set([new URL(entry, import.meta.url).href]);
    for (const url of seen) {
      const text = readFileSync(new URL(url), 'utf8');
      for (const [, from, side, dynamic] of text.matchAll(/(?:^|[\s;])(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)/gm)) {
        const name = from ?? side ?? dynamic;
        if (!/^\.{1,2}\//.test(name)) continue;
        const next = new URL(name, url);
        if (existsSync(next)) seen.add(next.href);
      }
    }
    return [...seen];
  };

  it('the pipeline engine and the maze lab reach neither the app nor the state manager, which open ways bring', () => {
    const app = /\/frontend\/(app|modules\/stateManager)\//;
    expect(graphOf('./openWays.js').some((url) => app.test(url))).toBe(true); // the walk sees such an edge
    for (const entry of ['../procgenPipeline/procgenPipelineEngine.js', '../mazeRoom/mazeLabView.js']) {
      expect(graphOf(entry).filter((url) => app.test(url)), entry).toEqual([]);
    }
  });
});

describe('a committed world with a locked short way (the Seedling playthrough maze)', () => {
  it('a new game can pay the whole way to the Sword and the check', () => {
    const rules = JSON.parse(readFileSync(new URL('../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json', import.meta.url)));
    const sword = 'Level 010 - Sword';
    // A move is charged by the region it leaves; then the check itself.
    const cost = (run, way) => way.slice(0, -1).reduce((sum, region) => sum + run.prices.regions[region].moveCost, run.prices.locations[sword]);
    const open = plan(rules, rules.sphere_log);
    const today = plan(rules, rules.sphere_log, { open: false });
    const mana = open.planner.getPlannedSteps().find((s) => s.phase === 'CHECK' && s.locationName === sword).stateBefore.maxMana;
    expect(open.ways.fallbacks).toEqual([]);
    expect(cost(open, open.wayTo(sword))).toBeLessThanOrEqual(mana);
    expect(cost(today, open.wayTo(sword))).toBeGreaterThan(mana); // the same way at the prices it replaces
  });
});
