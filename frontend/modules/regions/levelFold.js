/**
 * WHOLE REGIONS — how the Regions panel shows a level that the rules split into several regions as ONE block.
 *
 * Pure functions. Which regions fold is the Region Graph's answer (`regionGraph/subRegionGroups.js`): the groups it
 * merges into one node by default, and the levels with one part, which it shows by the level's name. Regions it always
 * draws in a box (Action Nodes) are not folded here either.
 *
 * A PART is a rules region that belongs to a level; the LEVEL's key ("level_15") is a display name, not a region of
 * the rules. Every click acts on a part.
 */
import { boxedGroupsOf, multiMemberGroups } from '../regionGraph/subRegionGroups.js';
import { displayKeyIndex, isRegionReachable } from '../regionView/regionViewModel.js';

/** The fold that folds nothing: the panel's "Subregions" setting, and a world without split levels. */
export const NO_FOLD = Object.freeze({ groups: new Map(), keyOf: (name) => name, partsOf: (name) => [name] });

/**
 * The split levels of a world, one with a single part included. → { groups: Map<key, part[]>, keyOf(region) → its level's key or itself,
 * partsOf(key) → its parts or [key] }.
 */
export function levelFoldOf(regionNames, { rules = null, playerId = '1', registry = null } = {}) {
  const names = [...regionNames];
  const opts = { rules, playerId, registry };
  const { rest: groups } = boxedGroupsOf(multiMemberGroups(names, { ...opts, withOnePart: true }), names, opts);
  if (groups.size === 0) return NO_FOLD;
  const index = displayKeyIndex(groups);
  return { groups, keyOf: (name) => index.get(name) ?? name, partsOf: (key) => groups.get(key) ?? [key] };
}

/** `fold` and the blocks of the Loops panel (`groups`, key → its parts), which in Loop mode are one block here too, places of Action Nodes among them. */
export function foldWith(fold, groups) {
  if (!(groups?.size > 0)) return fold;
  const all = new Map([...fold.groups, ...groups]);
  const index = displayKeyIndex(all);
  return { groups: all, keyOf: (name) => index.get(name) ?? name, partsOf: (key) => all.get(key) ?? [key] };
}

/** "Show All Regions": one entry per level, at the place of its first part. */
export function foldAll(entries, fold, snapshot) {
  const seen = new Set();
  const out = [];
  for (const entry of entries) {
    const key = fold.keyOf(entry.name);
    const parts = fold.groups.get(key);
    if (!parts) { out.push(entry); continue; }
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      ...entry, name: key, uid: `all_${key}`, parts, orderName: entry.name,
      isReachable: parts.some((p) => isRegionReachable(snapshot, p)),
    });
  }
  return out;
}

/**
 * The path: steps inside one level that follow each other are one stay, and the level comes again after leaving it and
 * coming back. A stay is its LAST visit (uid, instance number, open or closed: that is where a path that ends here
 * stands, and where "Trim Path" cuts), entered by its FIRST visit's exit. `stay`: 1, 2, … per level.
 *
 * In Loop mode a visit has its `block` of the Loops panel. Loops has one block for a level that is one maze: then a block here is
 * that one, under its number. Of any other level it has a block per part: a stay is then as above, the way and what is grey apart.
 * The step the way ends in stands for its stay, wherever it is listed.
 * `blockOfPart`: part → the Loops block a click on what belongs to it acts at.
 */
export function foldPath(visited, fold) {
  const out = [];
  const stays = new Map();
  for (const visit of visited) {
    const key = fold.keyOf(visit.name);
    const parts = fold.groups.get(key);
    const last = out[out.length - 1];
    if (!parts) { out.push(visit); continue; }
    const isOneInLoops = !!visit.block && visit.block.region !== visit.name;
    if (last?.level === key && !last.grey === !visit.grey && (!isOneInLoops || last.block.instance === visit.block.instance)) {
      last.blockOfPart.set(visit.name, visit.block);
      out[out.length - 1] = {
        ...(last.wayEnd ? last : visit), level: key, blockOfPart: last.blockOfPart, parts, stay: last.stay, exitUsed: last.exitUsed,
        innerExitsUsed: [...last.innerExitsUsed, visit.exitUsed].filter(Boolean),
      };
      continue;
    }
    const stay = isOneInLoops ? visit.block.instance : (stays.get(key) ?? 0) + 1;
    stays.set(key, stay);
    out.push({ ...visit, level: key, parts, stay, innerExitsUsed: [], blockOfPart: new Map(isOneInLoops ? parts.map((part) => [part, visit.block]) : [[visit.name, visit.block]]) });
  }
  return out;
}

/**
 * The part a click that means the whole level goes to, the one you can reach most directly:
 *   1. the part the player is in;
 *   2. else the part with the fewest exits to go through from the player's region, over exits that are open now;
 *   3. else (no way, or no player) the first part that can be reached at all;
 *   4. else the first part.
 * Equal ones: the level's own order.
 * @param {string[]} parts
 * @param {object} world - { current, isReachable(region), openExitsOf(region) → region[] }
 */
export function mostDirectPart(parts, { current = null, isReachable = () => false, openExitsOf = () => [] } = {}) {
  if (parts.includes(current)) return current;
  const seen = new Set([current]);
  let ring = current == null ? [] : [current];
  while (ring.length > 0) {
    const next = [];
    for (const region of ring) {
      for (const target of openExitsOf(region)) if (!seen.has(target)) { seen.add(target); next.push(target); }
    }
    const hit = parts.find((p) => next.includes(p));
    if (hit) return hit;
    ring = next;
  }
  return parts.find((p) => isReachable(p)) ?? parts[0];
}
