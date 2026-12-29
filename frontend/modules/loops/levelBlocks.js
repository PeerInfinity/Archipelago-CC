/**
 * LEVEL BLOCKS: which regions are ONE block of the Loops queue (⚖ the maintainer 2026-12-22, 9cbb9f2b, c3afabff).
 *
 * The groups are the ones every panel folds (`displayGroupsOf`). A group is one block when its parts are played as one:
 * the substrate declares `loopSupport.oneBlockPerSharedWorld` and all parts name the same `shared_world`.
 * A block of a level is named by the level's key ("level_15"), which is no region of the rules; any other block by its region.
 *
 * SUBREGIONS (⚖ the maintainer 2026-12-23, 94a2d9ae, 25ae679d): a substrate that declares `loopSupport.oneBlockPerDisplayRegion`
 * has one block per display region too, but each part keeps a price and a level of its OWN (`poolKeyOf` is the part). Such a
 * region is left by an entry of its own, which its substrate names (`loopSupport.endsBlock(entry)`); where that entry leads, a
 * region of the rules, the substrate says too (`loopSupport.leadsTo(entry)`, optional: without it whatever follows fits).
 * A world of such a substrate may have no display regions: then nothing is folded, and `loopSupport.samePlace(a, b)` says that
 * the player acts in `b` as well as in `a`, with no move between them.
 */
import { displayGroupsOf, displayKeyIndex, sidecarIndex } from '../regionView/regionViewModel.js';

export const NO_LEVELS = Object.freeze({ groups: new Map(), keyOf: (name) => name, poolKeyOf: (name) => name, partsOf: (key) => [key],
  endsBlock: () => false, leadsTo: () => null, startsIn: (entry) => entry.sourceRegion, samePlace: () => false });

/**
 * `{groups, keyOf, poolKeyOf, partsOf, endsBlock, leadsTo, startsIn, samePlace}`: the block of a region, the key its price and its level are kept
 * under, the regions of a block, whether a queue entry leaves its block without a move, the region it leads to
 * (null: unknown), the region an entry happens in, and whether two regions that no block folds are one place.
 */
export function levelBlocksOf({ rules = null, playerId = '1', registry = null } = {}) {
  const sidecars = sidecarIndex(rules, playerId ?? '1');
  const groups = new Map();
  const ownPool = new Set();
  const supportOf = (part) => registry?.get?.(sidecars.get(part)?.substrate)?.loopSupport;
  for (const [key, parts] of displayGroupsOf(sidecars.keys(), { registry, sidecarOf: (n) => sidecars.get(n) ?? null })) {
    const world = sidecars.get(parts[0])?.shared_world;
    const one = parts.length > 1 && typeof world === 'string' && parts.every((p) => sidecars.get(p)?.shared_world === world
      && supportOf(p)?.oneBlockPerSharedWorld === true);
    const subregions = !one && parts.some((p) => p !== key) && parts.every((p) => supportOf(p)?.oneBlockPerDisplayRegion === true);
    if (one || subregions) groups.set(key, parts);
    if (subregions) for (const p of parts) ownPool.add(p);
  }
  const index = displayKeyIndex(groups);
  const samePlace = (a, b) => !index.has(a) && !index.has(b) && supportOf(a)?.samePlace?.(a, b) === true;
  if (groups.size === 0) return [...sidecars.keys()].some((n) => supportOf(n)?.samePlace) ? { ...NO_LEVELS, samePlace } : NO_LEVELS;
  const keyOf = (name) => index.get(name) ?? name;
  return { groups, keyOf, samePlace, poolKeyOf: (name) => (ownPool.has(name) ? name : keyOf(name)), partsOf: (key) => groups.get(key) ?? [key],
    endsBlock: (entry) => ownPool.has(entry?.sourceRegion) && supportOf(entry.sourceRegion)?.endsBlock?.(entry) === true,
    leadsTo: (entry) => supportOf(entry?.sourceRegion)?.leadsTo?.(entry) ?? null,
    // A plain move never leaves such a region: one to another of them only happens there, once its own entry has led there.
    startsIn: ({ type, sourceRegion, destinationRegion }) => (type === 'regionMove' && ownPool.has(sourceRegion) && ownPool.has(destinationRegion)
      ? destinationRegion : sourceRegion) };
}

/** A cost topology (`shared/procgen/loopCostPlanner.js`) with every level as one region: one cost, one XP pool. Regions
 * with pools of their own stay apart (`poolKeyOf`): folded, they would lose their prices. An exit between two
 * parts leads nowhere new, but an Explore still has to find it. */
export function foldTopology(topology, levels) {
  if (levels.groups.size === 0) return topology;
  const keyOf = levels.poolKeyOf;
  const regions = new Map();
  const adjacency = new Map();
  for (const [name, neighbours] of topology.adjacency) {
    const key = keyOf(name);
    const out = neighbours.map((n) => ({ ...n, region: keyOf(n.region) })).filter((n) => n.region !== key || !levels.groups.has(key));
    adjacency.set(key, [...(adjacency.get(key) ?? []), ...out]);
  }
  for (const [name, { locations, exits }] of topology.regions) {
    const key = keyOf(name);
    const had = regions.get(key) ?? { locations: [], exits: [] };
    regions.set(key, { locations: [...had.locations, ...locations], exits: [...had.exits, ...exits] });
  }
  const byKey = (map) => new Map([...map].map(([n, v]) => [keyOf(n), v]));
  return {
    ...topology, startRegion: keyOf(topology.startRegion), regions, adjacency,
    locations: new Map([...topology.locations].map(([n, l]) => [n, { ...l, region: keyOf(l.region) }])),
    regionSubstrates: byKey(topology.regionSubstrates), regionDrainRates: byKey(topology.regionDrainRates),
  };
}
