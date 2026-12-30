/**
 * The name of an exit as the player reads it: where it leads, and which one it is, "level_17 (pit r3 c12)" (⚖ the maintainer 2026-12-30,
 * 3b634186: "I want each exit to have a unique name"). One rule for the Loops queue, a block's list of exits, the question before a new
 * loop, saved queues, the maze's own words and the Playback Bot's: they ask `loopState.exitLabel`.
 *
 * What an exit is, only its room's substrate knows (`loopSupport.exitMark(world, move, roomOf)`: `{word, tile?: {x, y}}`, or null). The row
 * and column of its tile come behind the word where the block has several of that word to the same place; without a tile a number does.
 * They are counted over all the block's exits, found or not, so a name never changes. An exit whose substrate says nothing goes by its own
 * name in the rules, "B (back door)", where the block has several to the same place; a single one has no name of this kind, and each text
 * keeps the words it had.
 *
 * For display only: queues, recordings and rules keep the exits' own names.
 */
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import discoveryStateSingleton from '../discovery/singleton.js';
import { HELD_NAME, isExitHeldNow, toldPlaceName } from '../discovery/nameGate.js';
import { exitKeyOf } from './blockIdentity.js';

/** Whether the player may read an exit's name and where it leads. `active`, `settings`: whether discovery mode is on, and what it shows. */
export function isExitShown({ active, settings } = {}, regionName, exitName) {
  return !active || !!settings?.showUndiscoveredDetails
    || (discoveryStateSingleton.isRegionDiscovered(regionName) && discoveryStateSingleton.isExitDiscovered(regionName, exitName));
}

/** Whether `a` and `b` are the same exit: two parts of a level may each have one of the same name. */
const isSame = (a, b) => a.sourceRegion === b.sourceRegion && exitKeyOf(a.sourceRegion, a.name) === exitKeyOf(b.sourceRegion, b.name);

function markOf({ sourceRegion, name, to }) {
  const rooms = centralRegistry.getPublicFunction?.('procgenPlayer', 'getWarehouse')?.();
  const room = rooms?.get?.(sourceRegion);
  if (!room?.world || !name) return null;
  const mark = substrateRegistry.get(room.substrate)?.loopSupport?.exitMark;
  return mark?.(room.world, { sourceRegion, destinationRegion: to, exitUsed: name }, (region) => rooms.get(region)?.world ?? null) ?? null;
}

/** Which exit it is, "pit r3 c12", or null where its substrate says nothing. `exit`: `{sourceRegion, name, to}`. */
export function exitKind(loopState, exit) {
  const mark = markOf(exit);
  if (!mark) return null;
  const to = loopState.blockNameOf(exit.to);
  const alike = loopState.exitsOfBlock(loopState.blockNameOf(exit.sourceRegion))
    .filter((e) => loopState.blockNameOf(e.to) === to && markOf(e)?.word === mark.word);
  if (alike.length < 2) return mark.word;
  if (mark.tile) return `${mark.word} r${mark.tile.y} c${mark.tile.x}`;
  return `${mark.word} ${1 + alike.findIndex((e) => isSame(e, exit))}`;
}

/** For an exit whose substrate says nothing: its own name, where its block has several exits to the same place; else null. */
function ownName(loopState, exit) {
  const to = loopState.blockNameOf(exit.to);
  const alike = loopState.exitsOfBlock(loopState.blockNameOf(exit.sourceRegion)).filter((e) => loopState.blockNameOf(e.to) === to);
  if (alike.length < 2 || !alike.some((e) => isSame(e, exit))) return null;
  const same = alike.filter((e) => e.name === exit.name);
  return same.length < 2 ? exit.name : `${exit.name} ${1 + same.findIndex((e) => isSame(e, exit))}`;
}

/**
 * The whole name, or null for an exit that has none of this kind, a step inside a block among them. One that isn't found yet is
 * "level_17 (???)", and only "???" where the place may not be named either.
 */
export function exitLabel(loopState, exit, discovery) {
  if (!exit?.name || !exit.to || loopState.isInnerMove({ type: 'regionMove', sourceRegion: exit.sourceRegion, destinationRegion: exit.to })) return null;
  const kind = exitKind(loopState, exit) ?? ownName(loopState, exit);
  if (!kind) return null;
  const place = toldPlaceName(exit.to, loopState.blockNameOf(exit.to));
  if (place === HELD_NAME) return HELD_NAME;
  return `${place} (${isExitShown(discovery, exit.sourceRegion, exit.name) && !isExitHeldNow(exit.sourceRegion, exit.name) ? kind : HELD_NAME})`;
}
