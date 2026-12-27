/**
 * loopStats/statsRows: which rows the Loop Stats panel has, worked out from the queue's analysis. No drawing here.
 */

import { toldItemText } from '../discovery/nameGate.js';
import { shortOf } from '../loops/expectedAmounts.js';
import { gameLabel, queueChanges, round, signed } from '../loops/savedQueueView.js';

/**
 * Says of each entry of `analysis` which action in which room it is (`key`), so that the next loop is compared with the same one
 * (⚖ the maintainer 2026-12-27, 6d573d5c), and which measured saved queue plays there (`plays`, or null). From the queue itself,
 * not from the texts: those can hide a name. `analysis.visits`: the rooms, `{visit, played}`, `played` only when measured.
 */
export function placeEntries(analysis, queue, loopState) {
  const measured = loopState.recordedVisits?.() ?? (() => null);
  analysis.visits = (loopState.taggedBlocks?.() ?? []).map((visit) => {
    const first = queue[visit.actions[0]?.index];
    return { visit, played: first && measured(first) ? loopState.savedQueuesOf(visit.name, visit.instance, visit).played : null };
  });
  const roomOf = new Map(analysis.visits.flatMap(({ visit, played }) => visit.actions.map((a) => [a.index, { key: visit.key, id: played?.recordedAt }])));
  for (const e of analysis.entries) {
    const { type, actionName, params, locationName, sourceRegion, exitUsed, destinationRegion } = queue[e.index];
    const { key = null, id = null } = roomOf.get(e.index) ?? {};
    e.plays = id === null ? null : `${key} ${id}`;
    e.key = JSON.stringify([key, id, type, actionName, params, locationName, sourceRegion, exitUsed, destinationRegion]);
  }
  return analysis;
}

/** The entry of the last loop to compare `entry` with: the same action in the same room at the same place, or null. */
export const sameBefore = (entry, previous) => previous?.entries.find((e) => e.index === entry.index && e.key === entry.key) ?? null;

/** What a saved queue costs and leaves, from the entries of its room: `analyzeQueue` counts them as one, by what was measured. */
const asOne = (entries) => {
  const [first, last] = [entries[0], entries.at(-1)];
  return { index: first.index, cost: first.manaBeforeAction - last.manaAfterAction, left: last.manaAfterAction, costLeftOut: last.costLeftOut };
};

/** What a saved queue changes beside the mana, in the words of the Loops panel, a text for each game. */
const itemTexts = (queue) => queueChanges(queue, { labelOf: gameLabel }).filter((g) => g.owner !== null).map(({ owner, values }) => (
  `${owner}: ${values.map((v) => `${toldItemText(v.name)} ${signed(v.net)}${v.needs === null ? '' : ` needs ${v.needs}`}`).join(', ')}`));

/** The one row of a room that plays a measured saved queue; `entries`: those of its entries that fit. */
function savedRow({ visit, played }, entries, { analysis, previous, loopState, view }) {
  const now = asOne(entries);
  const then = (previous?.entries ?? []).filter((e) => e.plays === entries[0].plays);
  const short = shortOf(played, loopState.expectedAtBlock(visit, analysis)).find((s) => s.key === null); // too little mana, not items
  return {
    kind: 'saved', ...now,
    before: then[0]?.index === now.index ? asOne(then) : null,
    text: `Saved queue, ${played.exit ? `leaves to ${view.exitText(visit.name, played.exit)}` : 'ends in this room'}`,
    items: itemTexts(played),
    paths: entries.map((e) => e.pathIndex),
    isCompleted: entries.every((e) => e.isCompleted),
    isRunning: entries.some((e) => e.status === 'active'),
    needs: short ? `needs ${round(short.needs)}` : null,
    hasInsufficientMana: !!short || now.left < 0,
  };
}

/**
 * The rows, top to bottom: `{kind: 'entry', index, entry, before}` for an entry of the queue, `{kind: 'saved', …}` for a whole room.
 * @param {object} analysis - of `placeEntries`; `previous`: the one of the last loop, or null
 * @param {{exitText: function(string, object): string}} view - names as the player may read them
 */
export function statsRows(analysis, previous, loopState, view) {
  const entryAt = new Map(analysis.entries.map((e) => [e.index, e]));
  return analysis.visits.flatMap((room) => {
    const entries = room.visit.actions.map((a) => entryAt.get(a.index)).filter(Boolean);
    if (room.played && entries.length > 0) return [savedRow(room, entries, { analysis, previous, loopState, view })];
    return entries.map((entry) => ({ kind: 'entry', index: entry.index, entry, before: sameBefore(entry, previous) }));
  }).sort((a, b) => a.index - b.index);
}
