/**
 * loopStats/statsRows: which rows the Loop Stats panel has, worked out from the queue's analysis. No drawing here.
 */

/**
 * Says of each entry of `analysis` which action in which room it is (`key`), so that the next loop is compared with the same one
 * (⚖ the maintainer 2026-12-27, 6d573d5c). From the queue itself, not from the texts: those can hide a name.
 */
export function placeEntries(analysis, queue, loopState) {
  const roomOf = new Map((loopState.taggedBlocks?.() ?? []).flatMap((v) => v.actions.map((a) => [a.index, v.key])));
  for (const e of analysis.entries) {
    const { type, actionName, params, locationName, sourceRegion, exitUsed, destinationRegion } = queue[e.index];
    e.key = JSON.stringify([roomOf.get(e.index) ?? null, type, actionName, params, locationName, sourceRegion, exitUsed, destinationRegion]);
  }
  return analysis;
}

/** The entry of the last loop to compare `entry` with: the same action in the same room at the same place, or null. */
export const sameBefore = (entry, previous) => previous?.entries.find((e) => e.index === entry.index && e.key === entry.key) ?? null;
