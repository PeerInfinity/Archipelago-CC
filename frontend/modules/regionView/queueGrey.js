/**
 * What of the Loops queue the maps draw grey (⚖ the maintainer 2026-12-29, 3a7db6e3): one answer for the Region Graph and the
 * Region Map.
 */
import { getRegionMovesFromPath } from '../shared/pathUtils.js';

/**
 * What a map draws grey of `gameState.getDrawnPath()`'s answer: the rooms and the lines of the queue's entries that do not fit, where
 * nothing of the way is drawn. A line is one grey move, never two that follow each other. `keyOf`: what the map draws a region as
 * (a level's one node or cell).
 * @returns {{rooms: Set<string>, lines: Array<[string, string]>}}
 */
export function greyOf(drawn, keyOf = (region) => region) {
  const roomsOf = (entries) => new Set((entries ?? []).flatMap((e) => [e.sourceRegion, e.destinationRegion]).filter(Boolean).map(keyOf));
  const linesOf = (entries) => getRegionMovesFromPath(entries).map((e) => [keyOf(e.sourceRegion), keyOf(e.destinationRegion)]).filter(([a, b]) => a !== b);
  const nameOf = ([a, b]) => JSON.stringify([a, b].sort());
  const way = roomsOf(drawn?.path);
  const wayLines = new Set(linesOf(drawn?.path).map(nameOf));
  return { rooms: new Set([...roomsOf(drawn?.grey)].filter((room) => !way.has(room))), lines: linesOf(drawn?.grey).filter((line) => !wayLines.has(nameOf(line))) };
}
