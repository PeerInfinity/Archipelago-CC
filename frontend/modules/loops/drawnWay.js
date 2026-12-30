/**
 * The queue as the panels draw it (⚖ the maintainer 2026-12-29, 3a7db6e3): the way, and in grey what does not fit it.
 * Worked out here once, from what Loops says of its own entries; Regions, the Region Graph and the Region Map only read it
 * (`gameState.getDrawnPath()`).
 *
 * The WAY is what was done and what still fits, without a move ticked as done though the player left by another exit. A block is
 * on the way when an entry of it is, or a move of the way leads into it; every other block is grey.
 *
 * @param {Array<{entry: object, word: ?string, taken: boolean}>} entries - the queue: `word` why the entry is grey, null when it
 *   is not (`unfitEntries`); `taken`: false for the ticked move above
 * @param {object} blocks - `resolveQueueBlocks`' answer for the same queue
 * @param {?{region: string, name: string}} start - the region a loop begins in and the name of its block, drawn when all is grey and for an empty queue
 * @returns {{path: object[], grey: object[], rows: Array}} `path` and `grey`: the entries. `rows`: one per room to list, in the
 *   order of the Loops panel's blocks, `{region, instance, exitUsed, leftBy, entered, grey, block, wayEnd}`: `instance` the number
 *   in the path, `block` the block of the Loops panel `{region, instance}`, `exitUsed` / `leftBy` the exits it is entered and left
 *   by, `entered` whether a move leads into it, `begins` true on the room the way begins in, `grey` the word of a grey block or null, `wayEnd` true on the room the way ends in,
 *   which need not be the last one listed. Without grey entries: the start and one row per move.
 */
export function drawnWayOf(entries, blocks, start = null) {
  const led = new Map(); // queue index -> the block its move leads into
  for (const visit of blocks.visits) for (const e of visit.entrances) if (!e.kept) led.set(e.index, visit);
  const ownOf = (i) => blocks.byKey.get(blocks.indexToBlock.get(i).key);
  const isMove = ({ entry }) => entry.type === 'regionMove';
  const isWay = ({ word, taken }) => !word && taken;

  const onWay = new Set(); // keys of blocks
  const byMoves = new Set(); // those of them that the way's own rows draw
  const firstMove = entries.findIndex((e) => isWay(e) && isMove(e));
  const first = firstMove >= 0 ? firstMove : entries.findIndex(isWay);
  if (first >= 0) byMoves.add(ownOf(first).key);
  entries.forEach((e, i) => {
    if (!e.word) onWay.add(ownOf(i).key);
    if (isWay(e) && isMove(e)) byMoves.add((led.get(i) ?? ownOf(i)).key);
  });
  for (const key of byMoves) onWay.add(key);

  const rows = [];
  const drawn = new Set(); // what grey entries have drawn
  const numberIn = (visit, region) => visit.anchors?.findLast((a) => a.region === region)?.instance ?? visit.instance;
  const add = (region, instance, visit, more) => {
    rows.push({ region, instance, exitUsed: null, leftBy: null, entered: false, grey: null, block: { region: visit.name, instance: visit.instance }, ...more });
    return rows.at(-1);
  };
  /** The row of a room that a grey entry is in or leads to. */
  const addGrey = (region, instance, visit, word, more) => {
    const part = visit.anchors ? `${visit.key} ${region}#${instance}` : visit.key;
    if (drawn.has(part) || byMoves.has(visit.key)) return;
    drawn.add(part);
    const words = visit.actions.map(({ index }) => entries[index].word);
    const own = words.length === 0 ? word : words.every((w) => w === 'skipped') ? 'skipped' : words.find((w) => w && w !== 'skipped');
    add(region, instance, visit, { ...more, grey: onWay.has(visit.key) ? null : own });
  };
  let last = null; // the row the way has come to
  const startAt = entries.findIndex(isWay);
  if (startAt < 0 && start) last = add(start.region, 1, { name: start.name, instance: 1 }, { begins: true });
  entries.forEach((e, i) => {
    const { entry, word } = e;
    if (i === startAt) {
      const { sourceRegion } = entries[first].entry;
      last = add(sourceRegion, numberIn(ownOf(first), sourceRegion), ownOf(first), { begins: true });
    }
    if (word) {
      const own = ownOf(i);
      addGrey(entry.sourceRegion, numberIn(own, entry.sourceRegion), own, word);
      if (!isMove(e)) return;
      const from = rows.findLast((r) => r.grey && r.block.region === own.name && r.block.instance === own.instance && r.region === entry.sourceRegion);
      if (from) from.leftBy ??= entry.exitUsed ?? null;
      addGrey(entry.destinationRegion, entry.instanceNumber, led.get(i) ?? own, word, { exitUsed: entry.exitUsed ?? null, entered: true });
    } else if (isWay(e) && isMove(e)) {
      const own = ownOf(i); // not where the way had come to, when what led here was passed over
      const isOwn = (row) => row.block.region === own.name && row.block.instance === own.instance;
      const from = isOwn(last) ? last : rows.findLast((row) => isOwn(row) && row.region === entry.sourceRegion);
      if (from) from.leftBy = entry.exitUsed ?? null;
      last = add(entry.destinationRegion, entry.instanceNumber, led.get(i) ?? ownOf(i), { exitUsed: entry.exitUsed ?? null, entered: true });
    }
  });
  if (last) last.wayEnd = true;
  const place = new Map(blocks.visits.map(({ name, instance }, i) => [`${name}#${instance}`, i])); // the start may have no visit: first
  const placeOf = ({ block }) => place.get(`${block.region}#${block.instance}`) ?? -1;
  rows.sort((a, b) => placeOf(a) - placeOf(b));
  return { path: entries.filter(isWay).map((e) => e.entry), grey: entries.filter((e) => e.word).map((e) => e.entry), rows };
}
