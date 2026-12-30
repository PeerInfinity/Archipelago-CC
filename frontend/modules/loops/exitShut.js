/**
 * Exits that no walk ever takes (⚖ the maintainer 2026-12-30, 986eaa73): shown grey with a line why, queued by no click, picked by no
 * program. Only the room's own substrate can tell (`loopSupport.exitShut(world, move)`: its words, or null); every other exit is open here.
 */
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';

/** Why nobody ever walks out of `region` by its exit `exitName` to `destination`, whatever is held; else null. */
export function exitShutWhy(region, exitName, destination) {
  const room = centralRegistry.getPublicFunction?.('procgenPlayer', 'getWarehouse')?.()?.get?.(region);
  if (!room?.world) return null;
  const shut = substrateRegistry.get(room.substrate)?.loopSupport?.exitShut;
  return shut?.(room.world, { sourceRegion: region, destinationRegion: destination, exitUsed: exitName }) ?? null;
}
