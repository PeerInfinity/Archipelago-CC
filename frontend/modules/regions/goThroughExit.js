/**
 * "GO THROUGH IT NOW" — a click on an exit in the Exits panel or the Regions panel, or on an entrance there (the exit is then
 * the way back).
 *
 * ⚖ Whatever moves the player leaves a valid path (the maintainer, 2026-12-30): a player who is in another region first walks to
 * the exit's own, step by step, and then goes through it. Without a way there nobody moves, and the clicked panel says so.
 * In Loop mode only an exit that is free comes here (`loopState.exitIsFree`), and it is gone through as it is: a walk would
 * write the queue.
 */
import { moduleDispatcher } from './index.js';
import { stateManagerProxySingleton as stateManager } from '../stateManager/index.js';
import { getGameStateSingleton } from '../gameState/singleton.js';
import { addToPath } from '../regionView/regionActions.js';
import { exitPassedBy } from '../loops/exitShut.js';
import { PathFinder } from '../shared/pathfinder.js';
import { toldPlaceName } from '../discovery/nameGate.js';

/** What the panel says of a click that found no way. */
export const noWayText = (from, to) => `There's no path from ${toldPlaceName(from)} to ${toldPlaceName(to)}, so you stay here.`;

/**
 * @param {{name: string, region: string, connected_region: string}} exit
 * @param {object} move
 * @param {string} move.source - who sends the move
 * @param {number|string|null} [move.uid] - the block clicked in
 * @param {string} [move.freeFrom] - in Loop mode, the region the move starts in; default: where the player is
 * @returns {{ok: true} | {ok: false, reason: string, text?: string}}
 */
export function goThroughExit(exit, { source, uid, freeFrom = undefined }) {
  if (!moduleDispatcher) return { ok: false, reason: 'no-dispatcher' };
  const gameState = getGameStateSingleton();
  const here = gameState.getCurrentRegion();
  let from = exit.region;
  if (gameState.isLoopModeActive) from = freeFrom ?? here;
  else if (here !== exit.region) {
    const walk = addToPath({ gameState, stateManager, dispatcher: moduleDispatcher, pathFinder: new PathFinder(stateManager) }, exit.region, { source });
    // 'already-there': the path ends at the exit already, and the step below brings the player along.
    if (!walk.ok && walk.reason !== 'already-there') return { ...walk, ...(walk.reason === 'no-path' ? { text: noWayText(walk.from, exit.region) } : {}) };
    // Whoever comes there falls past this exit: the walk was all of it, and the fall follows by itself.
    if (walk.ok && exitPassedBy(exit.region, exit.name, exit.connected_region)) return { ok: true };
  }
  moduleDispatcher.publish('user:regionMove', {
    sourceRegion: from, sourceUID: uid, targetRegion: exit.connected_region, exitName: exit.name, updatePath: true, source,
  }, 'bottom');
  return { ok: true };
}
