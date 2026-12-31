/**
 * Which regions are one block of the Loops queue, and what the queue, the cost planner and the XP make of it
 * (⚖ the maintainer 2026-12-22, 9cbb9f2b, c3afabff, 6ade309b). The play itself: `mazeRoom/mazeLevelBlocks.test.js`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setNameGate } from '../discovery/nameGate.js';
import { GameState } from '../gameState/state.js';
import { topologyFromRulesJson } from '../shared/procgen/loopCostPlanner.js';
import { getActionDescription } from '../shared/queueAnalysis.js';
import { resolveQueueBlocks } from './blockIdentity.js';
import { CostDataManager } from './costDataManager.js';
import { foldTopology, levelBlocksOf, NO_LEVELS } from './levelBlocks.js';
import { LoopState } from './loopState.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';

const compositeMap = { displayRegionOf: (name, sidecar) => sidecar?.shared_world ?? sidecar?.atlas ?? name };
const registry = { get: (id) => ({
  maze: { compositeMap, loopSupport: { oneBlockPerSharedWorld: true } },
  game: { compositeMap, loopSupport: {} },
}[id] ?? null) };
const levelsOf = (sidecars) => levelBlocksOf({ rules: { preset_sidecars: { 1: sidecars } }, playerId: '1', registry });
const maze = (world) => ({ substrate: 'maze', ...(world ? { shared_world: world } : {}) });
const WORLD = { C: maze(), A: maze('L'), A2: maze('L'), B: maze() };

function path(...hops) {
  const gs = new GameState({ publish: () => {} });
  gs.setStartRegions(['C']);
  gs.setCurrentRegion('C');
  for (const hop of hops) {
    if (hop.check) gs.addLocationCheck(hop.check, hop.in);
    else gs.updatePath(hop[1], `to ${hop[1]}`, hop[0]);
  }
  return gs.getPath();
}
const shape = (queue, levels) => resolveQueueBlocks(queue, levels, null).visits.map((v) => `${v.key}[${v.actions.length}]`);

describe('which regions are one block', () => {
  it('the parts of one shared world, under the level\'s name', () => {
    const levels = levelsOf(WORLD);
    expect([...levels.groups]).toEqual([['L', ['A', 'A2']]]);
    expect(['A', 'A2', 'B', 'L'].map(levels.keyOf)).toEqual(['L', 'L', 'B', 'L']);
    expect([levels.partsOf('L'), levels.partsOf('B')]).toEqual([['A', 'A2'], ['B']]);
  });

  it('one part, named as such, is enough', () => {
    const levels = levelsOf({ L__a: maze('L'), B: maze() });
    expect([...levels.groups]).toEqual([['L', ['L__a']]]);
    expect(['L__a', 'B'].map(levels.poolKeyOf)).toEqual(['L', 'B']);
  });

  for (const [what, sidecars] of Object.entries({
    'one part in a substrate that does not declare it': { L__a: { substrate: 'game', shared_world: 'L' } },
    'a substrate that does not declare it (the real game keeps a block per part)': { A: { substrate: 'game', shared_world: 'L' }, A2: { substrate: 'game', shared_world: 'L' } },
    'parts folded on the maps that are rooms of their own': { A: { ...maze(), atlas: 'L' }, A2: { ...maze(), atlas: 'L' } },
    'a shared world of one region that is not named as a part of it': { A: maze('L'), B: maze() },
    'no sidecars': {},
  })) it(`not: ${what}`, () => expect(levelsOf(sidecars)).toBe(NO_LEVELS));
});

describe('the blocks of a queue', () => {
  const levels = levelsOf(WORLD);

  it('a step over the line stays in the block; the way out belongs to it', () => {
    expect(shape(path(['C', 'A'], ['A', 'A2'], ['A2', 'B']), levels)).toEqual(['C#1[1]', 'L#1[2]', 'B#1[0]']);
  });
  it('over the line and back is the same block; the first return to the start is a visit of its own', () => {
    expect(shape(path(['C', 'A'], ['A', 'A2'], ['A2', 'A'], ['A', 'C']), levels)).toEqual(['C#1[1]', 'L#1[3]', 'C#2[0]']);
  });
  it('left and entered again, by whichever part, is a second block', () => {
    expect(shape(path(['C', 'A'], ['A', 'B'], ['B', 'A2'], ['A2', 'C']), levels)).toEqual(['C#1[1]', 'L#1[1]', 'B#1[1]', 'L#2[1]', 'C#2[0]']);
  });
  it('a way out of another part than the one entered, with no step between', () => {
    expect(shape(path(['C', 'A'], ['A2', 'B']), levels)).toEqual(['C#1[1]', 'L#1[1]', 'B#1[0]']);
  });
  it('a check of another part is in the block', () => {
    expect(shape(path(['C', 'A'], { check: 'x', in: 'A2' }, ['A2', 'B']), levels)).toEqual(['C#1[1]', 'L#1[2]', 'B#1[0]']);
  });
  it('a world without levels resolves exactly as before, objects and all', () => {
    const queue = path(['C', 'A'], { check: 'x', in: 'A' }, ['A', 'B'], ['B', 'A'], ['A', 'C']);
    expect(resolveQueueBlocks(queue, NO_LEVELS, null)).toEqual(resolveQueueBlocks(queue, null, null));
  });
  it('and so do the unsplit regions of a world with levels', () => {
    const queue = path(['C', 'B'], { check: 'x', in: 'B' }, ['B', 'C'], ['C', 'B']);
    expect(resolveQueueBlocks(queue, levels, null)).toEqual(resolveQueueBlocks(queue, null, null));
  });
});

describe('subregions: one block per display region, a price and a level per part', () => {
  let leadsTo = null; // the hook of the same name, for one test
  const nodes = { get: (id) => (id === 'nodes' ? {
    compositeMap: { displayRegionOf: (name, sidecar) => sidecar?.place ?? name },
    loopSupport: { oneBlockPerDisplayRegion: true, endsBlock: (entry) => entry.params?.leaves === true, leadsTo: (entry) => leadsTo?.(entry) },
  } : registry.get(id)) };
  const node = (place) => ({ substrate: 'nodes', ...(place ? { place } : {}) });
  const sidecars = { ...WORLD, n1: node('the quay'), n2: node('the quay'), t1: node('the town'), alone: node() };
  const fitting = (queue) => [...resolveQueueBlocks(queue, levels, null).fitting];
  const levels = levelBlocksOf({ rules: { preset_sidecars: { 1: sidecars } }, playerId: '1', registry: nodes });
  const act = (sourceRegion, leaves = false) => ({ type: 'customAction', actionName: 'act', sourceRegion, params: { leaves }, instanceNumber: 1 });

  it('the block is the display region, even with one part; the pool stays the part\'s own; a maze level beside it is as before', () => {
    expect([...levels.groups]).toEqual([['L', ['A', 'A2']], ['the quay', ['n1', 'n2']], ['the town', ['t1']]]);
    expect(['n1', 't1', 'alone', 'A'].map(levels.keyOf)).toEqual(['the quay', 'the town', 'alone', 'L']);
    expect(['n1', 't1', 'alone', 'A'].map(levels.poolKeyOf)).toEqual(['n1', 't1', 'alone', 'L']);
  });
  it('not when one part\'s substrate does not declare it', () => {
    const mixed = levelBlocksOf({ rules: { preset_sidecars: { 1: { n1: node('L'), A: maze('L') } } }, playerId: '1', registry: nodes });
    expect(mixed).toBe(NO_LEVELS);
  });
  it('an entry its substrate names ends the block; the next one there begins another', () => {
    expect(shape([act('n1'), act('n2', true), act('t1', true), act('n1')], levels)).toEqual(['the quay#1[2]', 'the town#1[1]', 'the quay#2[1]']);
    expect(fitting([act('n1'), act('n2', true), act('t1'), act('n1')])).toEqual([0, 1, 2]); // nothing led back
    expect(shape([act('n1', true), act('n2')], levels)).toEqual(['the quay#1[1]', 'the quay#2[1]']);
    expect(shape([act('A', true), act('A2')], levels)).toEqual(['L#1[2]']); // another substrate's entry is not asked
  });
  it('... and says where it leads: only what is there fits after it; without an answer whatever follows', () => {
    const queue = [act('n1', true), act('n2'), act('t1'), act('n1')];
    expect(fitting(queue)).toEqual([0, 1, 3]);
    leadsTo = (entry) => (entry.sourceRegion === 'n1' ? 't1' : null);
    expect(fitting(queue)).toEqual([0, 2]);
    leadsTo = null;
  });
  it('a queue may begin where the start\'s own substrate says it is one place with the start', () => {
    const ls = new LoopState();
    const asked = [];
    ls._resolveLoopStartRegion = () => 'start';
    ls._lookupSubstrateId = (r) => ({ start: 'nodes', near: 'nodes', far: 'nodes', room: 'maze' })[r] ?? null;
    vi.spyOn(substrateRegistry, 'get').mockImplementation(() => ({ loopSupport: { queueActions: ['regionMove', 'act'], samePlace: (a, b) => { asked.push([a, b]); return b !== 'far'; } } }));
    expect(['near', 'far', 'room', 'Menu'].map((r) => ls.actsFromLoopStart('act', r))).toEqual([true, false, false, false]);
    expect(asked).toEqual([['start', 'near'], ['start', 'far']]);
    for (const kind of ['move', 'location', 'exit', 'explore', 'manual']) expect(ls.actsFromLoopStart(kind, 'near'), kind).toBe(false);
    ls._resolveLoopStartRegion = () => 'room'; // a mixed world that starts in a maze room
    expect(ls.actsFromLoopStart('act', 'near')).toBe(false);
    vi.restoreAllMocks();
  });
  it('the menu is free to leave as a part of a level and beside a second start; a start with another name is not', () => {
    const ls = new LoopState(), gs = new GameState({ publish: () => {} });
    const price = (sourceRegion) => ls._calculateActionCost({ type: 'regionMove', sourceRegion, destinationRegion: 'B', exitUsed: 'x' });
    ls.gameState = { getState: () => gs, isStartRegion: (r) => gs.isStartRegion(r) };
    ls._setLevels(levelsOf({ Menu: maze('L'), A: maze('L'), B: maze() }));
    gs.setStartRegions(['Menu', 'Other']);
    expect(['Menu', 'A', 'L', 'B', 'Other'].map((r) => price(r) === 0)).toEqual([true, true, true, false, false]);
    ls._setLevels(levelsOf({ C: maze('L'), A: maze('L'), B: maze() }));
    gs.setStartRegions(['C']);
    expect(['C', 'A', 'L', 'B'].map((r) => price(r) > 0)).toEqual([true, true, true, true]);
  });
  it('a block shows a level only when its parts share one', () => {
    const ls = new LoopState();
    ls._setLevels(levels);
    ls.getRegionXP = (name) => ({ level: 3, name });
    expect([ls.getBlockXP('the quay'), ls.getBlockXP('L')?.name, ls.getBlockXP('B')?.name]).toEqual([null, 'L', 'B']);
  });
});

describe('the names the player reads', () => {
  const ls = new LoopState();
  ls._setLevels(levelsOf(WORLD));

  afterEach(() => setNameGate(null));

  it('a level by its own name, never by that of a part', () => {
    expect(['A', 'A2', 'B', null].map((r) => ls.toldRoom(r))).toEqual(['L', 'L', 'B', null]);
  });

  it('a queue entry too, and the entry itself stays as it was', () => {
    const explore = { type: 'customAction', actionName: 'explore', sourceRegion: 'A2' }, move = { type: 'regionMove', sourceRegion: 'A', destinationRegion: 'B', exitUsed: 'x' };
    expect(getActionDescription(ls.toldEntry(explore))).toBe('Explore: L');
    expect(ls._describeQueueEntry(explore)).toBe('Explore L');
    expect(getActionDescription(ls.toldEntry({ ...move, sourceRegion: 'B', destinationRegion: 'A2' }))).toBe('Move: L');
    expect(explore.sourceRegion).toBe('A2');
    const plain = { type: 'regionMove', sourceRegion: 'B', destinationRegion: 'C' };
    expect(ls.toldEntry(plain)).toBe(plain);
    expect(ls.toldEntry(null)).toBe(null);
  });

  it('a held name stays held', () => {
    setNameGate({ isOn: () => true, holdsRegion: (r) => r === 'A2', holdsLocation: () => false, holdsExit: () => false });
    expect(['A', 'A2'].map((r) => ls.toldRoom(r))).toEqual(['L', '???']);
    expect(ls.toldEntry({ type: 'regionMove', sourceRegion: 'A', destinationRegion: 'A2' })).toMatchObject({ sourceRegion: 'L', destinationRegion: '???' });
  });
});

describe('one cost and one XP pool', () => {
  const levels = levelsOf(WORLD);
  const priced = () => {
    const costs = new CostDataManager();
    costs.setCostData({ regions: { L: { moveCost: 80 }, A: { moveCost: 30 }, A2: { moveCost: 60 }, B: { moveCost: 7 } }, locations: { x: 11 } });
    const ls = new LoopState();
    ls._setLevels(levels);
    ls.setCostDataManager(costs);
    ls.getRegionXP = () => ({ level: 0 });
    return { costs, ls };
  };

  it('every part has the level\'s cost', () => {
    expect(['A', 'A2', 'L', 'B'].map((r) => priced().costs.getRegionCost(r))).toEqual([80, 80, 80, 7]);
  });
  it('out costs it, a line nothing, an Explore of any part twice it, a check its own', () => {
    const { ls } = priced();
    const cost = (a) => ls._calculateActionCost(a);
    expect(cost({ type: 'regionMove', sourceRegion: 'A2', destinationRegion: 'B' })).toBe(80);
    expect(cost({ type: 'regionMove', sourceRegion: 'A', destinationRegion: 'A2' })).toBe(0);
    expect(cost({ type: 'customAction', actionName: 'explore', sourceRegion: 'A2' })).toBe(160);
    expect(cost({ type: 'locationCheck', locationName: 'x', sourceRegion: 'A2' })).toBe(11);
    expect(cost({ type: 'regionMove', sourceRegion: 'B', destinationRegion: 'A' })).toBe(7);
  });
  it('XP earned in any part is the level\'s, for reading, for levelling up and in a saved game', () => {
    const gs = new GameState({ publish: () => {} });
    gs.setXpKeyOf(levels.keyOf);
    gs.addRegionXP('A', 60);
    gs.addRegionXP('A2', 60);
    expect([gs.getRegionXP('A').level, gs.getRegionXP('A2').level]).toEqual([1, 1]);
    gs.addRegionXP('B', 5);
    expect([...gs.regionXP.keys()]).toEqual(['L', 'B']);
  });

  it('the cost planner plans a level as one region and keeps every check and way out', () => {
    const exit = (to) => ({ name: `to ${to}`, connected_region: to });
    const region = (exits, locations = []) => ({ exits: exits.map(exit), locations: locations.map((name) => ({ name })) });
    const rules = { regions: { 1: { C: region(['A']), A: region(['A2', 'C']), A2: region(['A', 'B'], ['x']), B: region([]) } },
      start_regions: { 1: { default: ['C'] } }, preset_sidecars: { 1: WORLD } };
    const topology = topologyFromRulesJson(rules, '1');
    const folded = foldTopology(topology, levels);
    expect([...folded.regions.keys()].sort()).toEqual(['B', 'C', 'L']);
    expect(folded.adjacency.get('L').map((n) => n.region).sort()).toEqual(['B', 'C']);
    expect(folded.locations.get('x').region).toBe('L');
    expect(foldTopology(topology, NO_LEVELS)).toBe(topology);
  });
});
