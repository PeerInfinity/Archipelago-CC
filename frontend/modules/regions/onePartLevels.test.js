/**
 * A level with ONE part is shown by its level's name, like one with several (⚖ the maintainer 2026-12-30, 7118a745), over
 * every committed world with Seedling rooms and the real substrate entries. No level is named here: which ones have one
 * part comes from the worlds. Behind every name are regions of the rules.
 *
 * Mutants (each red): one part never counted; any group of one counted; the graph's names without the always-boxed rule;
 * Loops without the shared world.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import '../mazeRoom/mazeRoomLibrary.js';
import '../flashPanel/flashSeedlingLibrary.js';
import { foldTopology, levelBlocksOf, NO_LEVELS } from '../loops/levelBlocks.js';
import { AP_SUBREGION_SEPARATOR, apRegionName } from '../procgenPipeline/regionAtlasValidator.js';
import { multiMemberGroups, onePartLevelNames } from '../regionGraph/subRegionGroups.js';
import { displayGroupsOf, isOnePartLevel, regionOfCell, sidecarIndex } from '../regionView/regionViewModel.js';
import { CostPlanner, topologyFromRulesJson } from '../shared/procgen/loopCostPlanner.js';
import { substrateRegistry as registry } from '../shared/procgen/substrateRegistry.js';
import { levelFoldOf } from './levelFold.js';

const PRESETS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'presets');
const worlds = readdirSync(PRESETS).filter((dir) => dir.startsWith('seedling')).flatMap((dir) => readdirSync(join(PRESETS, dir))
  .filter((seed) => seed.startsWith('AP_')).map((seed) => join(dir, seed, `${seed}_rules.json`)))
  .map((file) => {
    const rules = JSON.parse(readFileSync(join(PRESETS, file), 'utf8'));
    const names = Object.keys(rules.regions['1']);
    const sidecars = sidecarIndex(rules, '1');
    const groups = displayGroupsOf(names, { registry, sidecarOf: (n) => sidecars.get(n) ?? null });
    const opts = { rules, playerId: '1', registry };
    const lone = [...groups].filter(([key, parts]) => parts.length === 1 && parts[0] !== key);
    return { file, rules, names, sidecars, groups, opts, lone, onePart: lone.filter(([, [part]]) => part.includes(AP_SUBREGION_SEPARATOR)) };
  });
const withOnePart = worlds.filter((w) => w.onePart.length > 0);

describe('the name of a level with one part', () => {
  it('there are such levels, in worlds of both kinds, and rooms of a grid that only show a level', () => {
    const kinds = new Set(withOnePart.map((w) => w.sidecars.get(w.onePart[0][1][0]).substrate));
    expect([...kinds].sort()).toEqual(['flash_seedling', 'maze']);
    expect(worlds.filter((w) => w.lone.length > w.onePart.length)).not.toEqual([]);
  });

  it('follows the atlas compiler\'s naming, and nothing else', () => {
    expect(isOnePartLevel('cave', [apRegionName('cave', 'r1c2')])).toBe(true);
    for (const other of ['cave', 'cave_2', 'region_3_2', apRegionName('cave_2', 'r1c2')]) expect(isOnePartLevel('cave', [other]), other).toBe(false);
    expect(isOnePartLevel('cave', [apRegionName('cave', 'a'), apRegionName('cave', 'b')])).toBe(false);
  });

  for (const w of withOnePart) it(`${w.file}: Regions and the Region Graph name every part's level by its name`, () => {
    const fold = levelFoldOf(w.names, w.opts);
    const merged = multiMemberGroups(w.names, w.opts);
    const labels = onePartLevelNames(w.names, w.opts);
    for (const [key, parts] of w.groups) {
      for (const part of parts) expect(fold.keyOf(part), part).toBe(key);
      if (parts[0] === key) continue;
      expect(merged.has(key) ? key : labels.get(parts[0]), key).toBe(key); // a merged node, or the region's own node with that label
      expect(merged.has(key) && labels.has(parts[0]), key).toBe(false);
      for (const target of [...fold.partsOf(key), regionOfCell(key, parts)]) expect(w.names).toContain(target);
    }
  });

  it('a room of a grid keeps its own name', () => {
    for (const w of worlds) for (const [, [region]] of w.lone.filter((l) => !w.onePart.includes(l))) {
      expect([levelFoldOf(w.names, w.opts).keyOf(region), onePartLevelNames(w.names, w.opts).has(region), levelBlocksOf(w.opts).keyOf(region)], region)
        .toEqual([region, false, region]);
    }
  });

  it('the Region Graph names none that it always draws as a box', () => {
    const rules = { preset_sidecars: { 1: { x__1: { substrate: 's' } } } };
    const boxed = (alwaysBoxed) => onePartLevelNames(['x__1'], { rules, registry: { get: () => ({ compositeMap: { displayRegionOf: () => 'x', alwaysBoxed } }) } });
    expect([[...boxed(true)], [...boxed(false)]]).toEqual([[], [['x__1', 'x']]]);
  });
});

describe('Loops', () => {
  it('names every level of a world that is one maze per level; the real game keeps a block per part', () => {
    for (const w of withOnePart) {
      const levels = levelBlocksOf(w.opts);
      if (w.sidecars.get(w.onePart[0][1][0]).substrate !== 'maze') { expect(levels, w.file).toBe(NO_LEVELS); continue; }
      for (const [key, parts] of w.groups) {
        expect(parts.map(levels.keyOf)).toEqual(parts.map(() => key));
        expect(levels.partsOf(key)).toEqual(parts);
      }
    }
  });

  it('... and the prices stay what they were with the part\'s own name', () => {
    const [w] = withOnePart.filter((x) => levelBlocksOf(x.opts) !== NO_LEVELS);
    const levels = levelBlocksOf(w.opts);
    const partOf = new Map(w.onePart.map(([key, [part]]) => [key, part]));
    const without = { ...levels, groups: new Map([...levels.groups].filter(([key]) => !partOf.has(key))),
      poolKeyOf: (n) => partOf.get(levels.poolKeyOf(n)) ?? levels.poolKeyOf(n), keyOf: (n) => partOf.get(levels.keyOf(n)) ?? levels.keyOf(n) };
    const topology = topologyFromRulesJson(w.rules, '1');
    const pricesOf = (l) => {
      const planner = new CostPlanner({ topology: foldTopology(topology, l), playerId: '1' });
      planner.loadSphereLog(w.rules.sphere_log);
      planner.planAll();
      return Object.fromEntries(Object.entries(planner.getCostData().regions).map(([n, v]) => [partOf.get(n) ?? n, v]));
    };
    const now = pricesOf(levels);
    expect(Object.keys(now).length).toBeGreaterThan(partOf.size);
    expect(now).toEqual(pricesOf(without));
  });
});
