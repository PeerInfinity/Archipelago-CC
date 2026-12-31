/** A level's parts and the exits between them are known as soon as one part is (⚖ the maintainer 2026-12-30, c264bd9b, e04453ce). */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { levelFoldOf } from '../regions/levelFold.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import '../mazeRoom/mazeRoomLibrary.js';
import '../flashPanel/flashSeedlingLibrary.js';
import '../actionNodes/actionNodesLibrary.js';
import { DiscoveryState } from './state.js';
import { setNameGate } from './nameGate.js';

const rulesOf = (path) => JSON.parse(readFileSync(new URL(`../../presets/${path}`, import.meta.url), 'utf8'));
const WORLDS = { maze: 'seedling_playthrough_maze/AP_1/AP_1_rules.json', 'real game': 'seedling_playthrough/AP_1/AP_1_rules.json' };
const NODES = 'action_nodes_same_monday/AP_1/AP_1_rules.json';

function make(path) {
  const rules = rulesOf(path), regions = rules.regions['1'], told = [];
  const known = new DiscoveryState();
  known.setDependencies({ eventBus: { publish: (name, data) => told.push([name, data]) }, stateManager: { getStartRegions: () => [], getStaticData: () => ({ regions: new Map() }) } });
  const fold = levelFoldOf(Object.keys(regions), { rules, playerId: '1', registry: substrateRegistry });
  known.setLevels(fold, regions);
  const exits = Object.entries(regions).flatMap(([r, d]) => (d.exits ?? []).map((e) => ({ r, name: e.name, to: e.connected_region, inner: r !== e.connected_region && fold.groups.has(fold.keyOf(r)) && fold.keyOf(r) === fold.keyOf(e.connected_region) })));
  return { known, fold, exits, told, regions };
}
beforeEach(() => { for (const f of ['log', 'error', 'info']) vi.spyOn(console, f).mockImplementation(() => {}); });
afterEach(() => { setNameGate(null); vi.restoreAllMocks(); });

describe.each(Object.entries(WORLDS))('%s', (_name, path) => {
  it('any one part makes all parts of its level known, the exits between them, and nothing else', () => {
    const { known, fold, exits, regions } = make(path);
    expect(fold.groups.size).toBeGreaterThan(10);
    for (const [key, parts] of fold.groups) {
      for (const door of [parts[0], parts.at(-1)]) {
        known.discoveredRegions.clear(); known.discoveredExits.clear();
        known.discoverRegion(door);
        expect(Object.keys(regions).filter((r) => known.isRegionDiscovered(r)).sort()).toEqual([...parts].sort());
        const open = exits.filter((e) => known.isExitDiscovered(e.r, e.name));
        expect(open).toEqual(exits.filter((e) => e.inner && fold.keyOf(e.r) === key));
        expect(known.discoveredLocations.size).toBe(0);
      }
    }
  });
  it('the lists hold what the questions answer', () => {
    const { known, fold, exits, regions } = make(path), door = [...fold.groups.values()].find((parts) => parts.length > 2)[1];
    known.discoverRegion(door);
    const out = exits.find((e) => e.r === door && !e.inner) ?? exits.find((e) => !e.inner);
    known.discoverExit(out.r, out.name);
    expect([...known.getDiscoveredRegions()].sort()).toEqual(Object.keys(regions).filter((r) => known.isRegionDiscovered(r)).sort());
    const listed = [...known.getDiscoveredExits()].flatMap(([r, names]) => [...names].map((n) => `${r}|${n}`));
    expect(listed.sort()).toEqual([...new Set(exits.filter((e) => known.isExitDiscovered(e.r, e.name)).map((e) => `${e.r}|${e.name}`))].sort());
  });
});

describe('a level', () => {
  const some = () => { const w = make(WORLDS.maze), parts = [...w.fold.groups.values()].find((p) => p.length > 2); return { ...w, parts }; };
  it('a part that was known by its level only is still new when the player gets there: its contents are found then', () => {
    const { known, parts } = some();
    expect(known.discoverRegion(parts[0])).toBe(true);
    expect([known.isRegionDiscovered(parts[1]), known.isRegionKnownByLevel(parts[1]), known.isRegionKnownByLevel(parts[0])]).toEqual([true, true, false]);
    expect(known.discoverRegion(parts[1])).toBe(true);
    expect([known.isRegionKnownByLevel(parts[1]), known.discoverRegion(parts[1])]).toEqual([false, false]);
  });
  it('is told once: every part, every exit between them', () => {
    const { known, parts, exits, told } = some(), inner = exits.filter((e) => e.inner && parts.includes(e.r));
    for (const part of parts.slice(0, 2)) known.discoverRegion(part);
    const of = (name) => told.filter(([n]) => n === name).map(([, d]) => d);
    expect(of('discovery:regionDiscovered').map((d) => d.regionName).sort()).toEqual([...parts, parts[1]].sort()); // the second one again as the player gets there
    expect(of('discovery:exitDiscovered').map((d) => `${d.regionName}|${d.exitName}`).sort()).toEqual([...new Set(inner.map((e) => `${e.r}|${e.name}`))].sort());
  });
  it('a tick taken away answers what is known then: the part, while another one is', () => {
    const { known, parts } = some();
    known.discoverRegion(parts[0]);
    known.discoverRegion(parts[1]);
    expect(known.toggleRegionDiscovery(parts[0])).toBe(true);
    expect(known.toggleRegionDiscovery(parts[1])).toBe(false);
    expect(parts.some((p) => known.isRegionDiscovered(p))).toBe(false);
  });
  it('nothing of it is stored', () => {
    const { known, parts } = some();
    known.discoverRegion(parts[0]);
    expect(known.getSerializableState()).toEqual({ regions: [parts[0]], locations: [], exits: [[parts[0], []]] });
  });
  it('what a world holds back stays held', () => {
    const { known, parts, exits } = some(), exit = exits.find((e) => e.inner && e.r === parts[0]);
    setNameGate({ isOn: () => true, holdsRegion: (r) => r === parts[1], holdsLocation: () => false, holdsExit: (r, e) => r === exit.r && e === exit.name });
    known.discoverRegion(parts[0]);
    expect([known.isRegionDiscovered(parts[1]), known.isRegionDiscovered(parts[2]), known.isExitDiscovered(exit.r, exit.name)]).toEqual([false, true, false]);
  });
});

it('places whose parts are always drawn apart, as Action Nodes are, are discovered one by one', () => {
  const { known, regions, exits } = make(NODES), [first, ...rest] = Object.keys(regions).filter((r) => (regions[r].exits ?? []).length > 0);
  known.discoverRegion(first);
  expect(rest.filter((r) => known.isRegionDiscovered(r))).toEqual([]);
  expect(exits.filter((e) => known.isExitDiscovered(e.r, e.name))).toEqual([]);
});

it('the module takes the levels from the rules as they are loaded', async () => {
  const discovery = await import('./index.js'), { default: singleton } = await import('./singleton.js');
  const heard = {}, rules = rulesOf(WORLDS.maze);
  vi.spyOn(stateManager, 'getStaticData').mockReturnValue(null);
  const off = await discovery.initialize('discovery', 0, { getEventBus: () => ({ publish() {}, subscribe: (n, f) => { heard[n] = f; return () => {}; } }), getDispatcher: () => ({}) });
  heard['stateManager:rawJsonDataLoaded']({ rawJsonData: rules, selectedPlayerInfo: { playerId: '1' } });
  const parts = [...levelFoldOf(Object.keys(rules.regions['1']), { rules, playerId: '1', registry: substrateRegistry }).groups.values()][0];
  singleton.discoverRegion(parts[0]);
  expect(parts.every((p) => singleton.isRegionDiscovered(p))).toBe(true);
  heard['stateManager:rawJsonDataLoaded']({ rawJsonData: rulesOf(NODES), selectedPlayerInfo: { playerId: '1' } });
  expect(singleton.isRegionDiscovered(parts[1])).toBe(false);
  off();
});
