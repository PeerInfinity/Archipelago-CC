/**
 * The names of exits (⚖ the maintainer 2026-12-30, 3b634186: "I want each exit to have a unique name"), over the committed Seedling worlds,
 * the maze's and the game's own, with the rooms made as the app makes them; and a made-up game for what they don't have.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { buildWarehouse } from '../procgenPlayer/procgenPlayerEngine.js';
import { substrateRegistryEntry as mazeEntry } from '../mazeRoom/mazeRoomLibrary.js';
import { substrateRegistryEntry as flashEntry } from '../flashPanel/flashSeedlingLibrary.js';
import discovery from '../discovery/singleton.js';
import { setNameGate } from '../discovery/nameGate.js';
import { newLoopQuestion } from './askNewLoop.js';
import { exitKind } from './exitNames.js';
import { levelBlocksOf } from './levelBlocks.js';
import { LoopState } from './loopState.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../../presets/${name}/AP_1/AP_1_rules.json`, import.meta.url)));
let ls;
function load(rules, rooms = buildWarehouse(rules, '1', substrateRegistry)) {
  const regions = new Map(Object.entries(rules.regions['1']));
  ls = new LoopState();
  ls.stateManager = { getStaticData: () => ({ regions }) };
  ls._setLevels(levelBlocksOf({ rules, playerId: '1', registry: substrateRegistry }));
  centralRegistry.registerPublicFunction('procgenPlayer', 'getWarehouse', () => rooms);
}
beforeEach(() => { substrateRegistry.clear(); for (const e of [mazeEntry, flashEntry]) substrateRegistry.register(e); });
afterEach(() => { centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getWarehouse'); substrateRegistry.clear(); setNameGate(null); vi.restoreAllMocks(); });

describe.each(['seedling_playthrough_maze', 'seedling_playthrough'])('%s', (name) => {
  const rules = read(name), blocks = () => new Set(Object.keys(rules.preset_sidecars['1']).map((r) => ls.blockNameOf(r)));
  it('every way out of a block has a name, and no other of the block has the same', () => {
    load(rules);
    const clash = [], none = [];
    for (const block of blocks()) {
      const exits = ls.exitsOfBlock(block).filter((e) => rules.preset_sidecars['1'][e.to] && ls.blockNameOf(e.to).split('__')[0] !== block.split('__')[0]);
      const names = exits.map((e) => ls.exitLabel(e));
      exits.forEach((e, i) => { if (names[i] === null) none.push(e.name); else if (names.indexOf(names[i]) !== i) clash.push(names[i]); });
    }
    expect([none, clash]).toEqual([[], []]);
  });
  it('the row and column of its tile only where the word alone is not enough', () => {
    load(rules);
    for (const block of blocks()) {
      const words = new Map();
      for (const e of ls.exitsOfBlock(block)) {
        const kind = exitKind(ls, e), key = kind && `${kind.split(' ')[0]} ${ls.blockNameOf(e.to)}`;
        if (key) words.set(key, [...(words.get(key) ?? []), kind]);
      }
      for (const kinds of words.values()) for (const kind of kinds) expect(/ r\d+ c\d+$/.test(kind)).toBe(kinds.length > 1);
    }
  });
});

describe('Level 16 of the maze', () => {
  const rules = read('seedling_playthrough_maze'), L16 = 'level_16__r1c9';
  const labels = () => ls.exitsOfBlock('level_16').map((e) => ls.exitLabel(e)).sort();
  it('as the maintainer saw it drawn, whatever part of the level an exit is in', () => {
    load(rules);
    const pits = ['r3 c12', 'r3 c13', 'r3 c14', 'r4 c12', 'r4 c13', 'r4 c14', 'r5 c13'].map((at) => `level_17 (pit ${at})`);
    expect(labels()).toEqual(['level_15 (stairs)', ...pits, 'level_17 (stairs)', 'level_18 (stairs)']);
  });
  it('a step into another part of the level keeps its words; so does an exit that nobody knows', () => {
    load(rules);
    expect(ls.exitLabel({ sourceRegion: L16, name: `${L16} -> level_16__r1c1`, to: 'level_16__r1c1' })).toBeNull();
    expect([ls.exitLabel({ sourceRegion: L16, name: 'nowhere', to: 'level_17' }), ls.exitLabel({ sourceRegion: L16, name: null, to: 'level_17' })]).toEqual([null, null]);
  });
  it('one that is not found yet tells neither what it is nor where; and nothing at all while its place may not be named', () => {
    load(rules);
    const exit = { sourceRegion: L16, name: `${L16} -> level_17 #5`, to: 'level_17' };
    vi.spyOn(discovery, 'isRegionDiscovered').mockReturnValue(true);
    const found = vi.spyOn(discovery, 'isExitDiscovered').mockReturnValue(false);
    ls.discoverySettings = () => ({ enableDiscoveryMode: true });
    expect(ls.exitLabel(exit)).toBe('level_17 (???)');
    expect(ls._describeQueueEntry({ type: 'regionMove', sourceRegion: L16, exitUsed: exit.name, destinationRegion: 'level_17' })).toBe('Move to level_17 (???)');
    found.mockReturnValue(true);
    expect(ls.exitLabel(exit)).toBe('level_17 (pit r4 c13)');
    setNameGate({ isOn: () => true, holdsRegion: (r) => r === 'level_17', holdsLocation: () => false, holdsExit: () => false, itemText: (i) => i, earnedExits: () => [] });
    expect(ls.exitLabel(exit)).toBe('???');
  });
});

it('exits that nobody says anything of: their own names where several lead to one place, with a number where two are called the same; a single one: no name', () => {
  const exits = (...list) => ({ exits: list.map(([name, to]) => ({ name, connected_region: to })) });
  load({ regions: { 1: { A: exits(['front', 'B'], ['back', 'B'], ['away', 'C']), B: exits(), C: exits() } }, preset_sidecars: { 1: {} } }, new Map());
  expect(['front', 'back', 'away', 'nowhere'].map((name) => ls.exitLabel({ sourceRegion: 'A', name, to: name === 'away' ? 'C' : 'B' }))).toEqual(['B (front)', 'B (back)', null, null]);
  vi.spyOn(discovery, 'isRegionDiscovered').mockReturnValue(true);
  vi.spyOn(discovery, 'isExitDiscovered').mockReturnValue(false);
  ls.discoverySettings = () => ({ enableDiscoveryMode: true });
  expect(ls.exitLabel({ sourceRegion: 'A', name: 'front', to: 'B' })).toBe('B (???)');
  ls.discoverySettings = () => null;
  vi.spyOn(ls, 'blockNameOf').mockImplementation((r) => ({ A1: 'A', A2: 'A' })[r] ?? r);
  vi.spyOn(ls, 'exitsOfBlock').mockReturnValue(['A1', 'A2'].map((sourceRegion) => ({ sourceRegion, name: 'out', to: 'B' })));
  vi.spyOn(ls, 'isInnerMove').mockReturnValue(false);
  expect(['A1', 'A2'].map((sourceRegion) => ls.exitLabel({ sourceRegion, name: 'out', to: 'B' }))).toEqual(['B (out 1)', 'B (out 2)']);
});

it.each(['seedling_atlas_maze', 'seedling_atlas'])('%s: a step between two parts of a level that is no block has no made-up word', (name) => {
  const rules = read(name), sides = rules.preset_sidecars['1'];
  load(rules);
  const level = (r) => sides[r]?.playable_payload.atlas_region;
  const kinds = Object.keys(sides).flatMap((r) => rules.regions['1'][r].exits.filter((e) => level(e.connected_region))
    .map((e) => [level(r) === level(e.connected_region), exitKind(ls, { sourceRegion: r, name: e.name, to: e.connected_region })]));
  expect(kinds.filter(([inside]) => inside).length).toBeGreaterThan(0);
  expect(kinds.filter(([inside, kind]) => (inside ? kind !== null : kind === null))).toEqual([]);
});

it('a game that knows a word and no tile: a number, the same for an exit whichever of them is asked about; one it doesn\'t know: its own name', () => {
  const mark = vi.fn((_, { exitUsed }) => (exitUsed === 'odd' ? null : { word: 'door' }));
  substrateRegistry.register({ id: 'game', label: 'Game', panelComponentType: 'p', loadRegionEvent: 'x', loopSupport: { exitMark: mark } });
  const exits = ['a', 'b', 'odd'].map((name) => ({ name, connected_region: 'B' }));
  load({ regions: { 1: { A: { exits }, B: { exits: [] } } }, preset_sidecars: { 1: {} } }, new Map([['A', { substrate: 'game', world: {} }]]));
  expect(['b', 'a', 'odd'].map((name) => ls.exitLabel({ sourceRegion: 'A', name, to: 'B' }))).toEqual(['B (door 2)', 'B (door 1)', 'B (odd)']);
});

it('the question before a new loop says by which exit the block will be left; without a name it is as it was', () => {
  expect(newLoopQuestion({ changes: true, leavesBy: 'level_17 (pit r3 c12)' })).toBe('This changes a move that brought you here, so a new loop starts now. '
    + 'This block will then be left by level_17 (pit r3 c12). What you are doing in this room ends. Go on?');
  expect(newLoopQuestion({ changes: true, leavesBy: null })).toBe(newLoopQuestion({ changes: true }));
});
