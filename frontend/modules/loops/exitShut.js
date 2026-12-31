/**
 * Exits that no walk ever takes (⚖ the maintainer 2026-12-30, 986eaa73): shown grey with a line why, queued by no click, picked by no
 * program. Only the room's own substrate can tell (`loopSupport.exitShut(world, move, warehouse)`: its words, or null); every other exit is
 * open here. `exitPassedBy` is the one reason that holds outside Loop mode too.
 */
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';

/** What the room of `region` answers to its `loopSupport[question]` about the exit `exitName` to `destination`. */
function ask(question, region, exitName, destination) {
  const warehouse = centralRegistry.getPublicFunction?.('procgenPlayer', 'getWarehouse')?.(), room = warehouse?.get?.(region);
  if (!room?.world) return null;
  return substrateRegistry.get(room.substrate)?.loopSupport?.[question]?.(room.world, { sourceRegion: region, destinationRegion: destination, exitUsed: exitName }, warehouse) ?? null;
}

/** Why nobody ever walks out of `region` by its exit `exitName` to `destination`, whatever is held; else null. */
export const exitShutWhy = (region, exitName, destination) => ask('exitShut', region, exitName, destination);

/** Does everybody who comes into that room go on at once by another exit, so that nobody ever takes this one? */
export const exitPassedBy = (region, exitName, destination) => ask('exitPassedBy', region, exitName, destination) === true;
