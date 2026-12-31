/**
 * loopStats/statsRows: which rows the Loop Stats panel has, worked out from the queue's analysis. No drawing here.
 */

import { toldItemText } from '../discovery/nameGate.js';
import { shortOf } from '../loops/expectedAmounts.js';
import { getActionDescription } from '../shared/queueAnalysis.js';
import { blockStateWord, gameLabel, queueChanges, round, signed } from '../loops/savedQueueView.js';

/**
 * Says of each entry of `analysis` which action in which room it is (`key`), so that the next loop is compared with the same one
 * (⚖ the maintainer 2026-12-27, 6d573d5c), and which measured saved queue plays there (`plays`, or null). From the queue itself,
 * not from the texts: those can hide a name. `analysis.visits`: the rooms, `{visit, played, planned}` (`savedQueuesOf`), the last two
 * only where it was measured.
 */
export function placeEntries(analysis, queue, loopState) {
  const measured = loopState.recordedVisits?.() ?? (() => null);
  analysis.visits = (loopState.taggedBlocks?.() ?? []).map((visit) => {
    const first = queue[visit.actions[0]?.index];
    const { played = null, planned = null } = first && measured(first) ? loopState.savedQueuesOf(visit.name, visit.instance, visit) : {};
    return { visit, played, planned };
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

/** The text of a saved queue's row. */
const savedText = ({ visit, played }, view) => `Saved queue, ${played.exit ? `leaves to ${view.exitText(visit.name, played.exit)}` : 'ends in this room'}`;

/** The one row of a room that plays a measured saved queue; `entries`: those of its entries that fit. */
function savedRow(room, entries, { analysis, previous, loopState, view, playedRooms }) {
  const { visit, played } = room;
  const now = asOne(entries);
  const then = (previous?.entries ?? []).filter((e) => e.plays === entries[0].plays);
  const short = shortOf(played, loopState.expectedAtBlock(visit, analysis, playedRooms)).find((s) => s.key === null); // too little mana, not items
  return {
    kind: 'saved', ...now,
    before: then[0]?.index === now.index ? asOne(then) : null,
    text: savedText(room, view),
    items: itemTexts(played),
    paths: entries.map((e) => e.pathIndex),
    isCompleted: entries.every((e) => e.isCompleted),
    isRunning: entries.some((e) => e.index === loopState.underWayIndex() && !e.isCompleted),
    needs: short ? `needs ${round(short.needs)}` : null,
    hasInsufficientMana: !!short || now.left < 0,
  };
}

/** The rows of a room, in the order of the queue. An entry the queue passes over has its state word and no numbers. */
function rowsOf(room, given) {
  const { analysis, previous, queue, unfit, view, loopState } = given;
  const { actions } = room.visit;
  const entryAt = new Map(analysis.entries.map((e) => [e.index, e]));
  const entries = actions.map((a) => entryAt.get(a.index)).filter(Boolean);
  if (room.played && entries.length > 0) return [savedRow(room, entries, given)];
  if (room.played) return [{ kind: 'passed', index: actions[0].index, text: savedText(room, view), word: blockStateWord(actions, room.planned, { unfitEntries: unfit }) }];
  return actions.map(({ index }) => {
    const entry = entryAt.get(index);
    return entry ? { kind: 'entry', index, entry, before: sameBefore(entry, previous) }
      : { kind: 'passed', index, text: getActionDescription(loopState.toldEntry(queue[index])), word: unfit.get(index) };
  });
}

/**
 * The rows, top to bottom, room by room as in the Loops panel: `{kind: 'heading', text}`; `{kind: 'entry', index, entry, before}` for an
 * entry of the queue; `{kind: 'saved', …}` for a whole room; `{kind: 'passed', index, text, word}` for what the queue passes over.
 * @param {object} analysis - of `placeEntries`; `previous`: the one of the last loop, or null
 * @param {{blockName: function(string, number): string, exitText: function(string, object): string}} view - names as the player may read them
 * @param {{headings?: boolean, passed?: boolean}} [show] - without `headings` the rows stand in the order of the queue
 */
export function statsRows(analysis, previous, loopState, view, { headings = true, passed = true } = {}) {
  const given = { analysis, previous, loopState, view, queue: loopState.getActionQueue(), unfit: loopState.unfitEntries(),
    playedRooms: analysis.visits.some(({ played }) => played) ? loopState.playedRooms() : null };
  const rows = analysis.visits.flatMap((room) => [{ kind: 'heading', text: view.blockName(room.visit.name, room.visit.instance) }, ...rowsOf(room, given)])
    .filter((row) => passed || row.kind !== 'passed');
  if (!headings) return rows.filter((row) => row.kind !== 'heading').sort((a, b) => a.index - b.index);
  while (rows.at(-1)?.kind === 'heading') rows.pop(); // the room the queue ends in has nothing to show
  return rows;
}
