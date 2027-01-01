/**
 * The queue as the panels draw it (⚖ the maintainer 2026-12-29, 3a7db6e3): the way, and in grey what does not fit it.
 * Worked out here once, from what Loops says of its own entries; Regions, the Region Graph and the Region Map only read it
 * (`gameState.getDrawnPath()`).
 *
 * The WAY is what was done and what still fits, without a move ticked as done though the player left by another exit. A block is
 * on the way when an entry of it is, or a move of the way leads into it; every other block is grey. The first one is always on it.
 *
 * @param {Array<{entry: object, word: ?string, taken: boolean}>} entries - the queue: `word` why the entry is grey, null when it
 *   is not (`unfitEntries`); `taken`: false for the ticked move above
 * @param {object} blocks - `QueueBlocks.resolved`'s answer for the same queue
 * @param {Map<string, string>} emptyWords - the word of each empty grey block, by its key (`greyEmptyBlocks`)
 * @returns {{path: object[], grey: object[], rows: Array}} `path` and `grey`: the entries. `rows`: one per block, in the order of the
 *   Loops panel, `{region, instance, exitUsed, leftBy, entered, grey, block, begins, wayEnd}`: `region` the one the block is entered by,
 *   `block` its name in the Loops panel `{region, instance}`, `exitUsed` / `leftBy` the exits it is entered and left by, `entered`
 *   whether a move leads into it, `begins` true on the first one, `grey` the word of a grey block or null, `wayEnd` true on the one the
 *   way ends in, which need not be the last one listed.
 */
export function drawnWayOf(entries, blocks, emptyWords = new Map()) {
  const { visits, rooms, after, first } = blocks;
  const isMove = ({ index }) => entries[index].entry.type === 'regionMove';
  const isWay = ({ word, taken }) => !word && taken;
  const rows = [];
  if (!visits.some((visit) => visit.place === 0)) {
    rows.push({ region: first.region, instance: first.instance, exitUsed: null, leftBy: null, entered: false, grey: null, block: { region: first.name, instance: first.instance } });
  }
  for (const { key, name, region, place, instance, actions, entrances } of visits) {
    const inside = ({ index }) => after[index] === rooms[index]; // a move behind a game's paid one is shown in the block it leads into
    const wayIn = entries[entrances.find((e) => !e.kept)?.index ?? actions.findLast((a) => isMove(a) && inside(a))?.index];
    const wayOut = entries[actions.findLast((a) => isMove(a) && !inside(a))?.index];
    const words = actions.map(({ index }) => entries[index].word);
    const onWay = place === 0 || words.includes(null) || (!!wayIn && isWay(wayIn));
    const grey = onWay ? null : words.length === 0 ? emptyWords.get(key) ?? wayIn?.word ?? null
      : words.every((word) => word === 'skipped') ? 'skipped' : words.find((word) => word !== 'skipped');
    rows.push({ region: wayIn?.entry.destinationRegion ?? region, instance, exitUsed: wayIn?.entry.exitUsed ?? null,
      leftBy: wayOut && (grey || isWay(wayOut)) ? wayOut.entry.exitUsed ?? null : null, entered: !!wayIn, grey, block: { region: name, instance } });
  }
  rows[0].begins = true;
  rows.findLast((row) => !row.grey).wayEnd = true;
  return { path: entries.filter(isWay).map((e) => e.entry), grey: entries.filter((e) => e.word).map((e) => e.entry), rows };
}
