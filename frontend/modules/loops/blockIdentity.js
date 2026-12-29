// blockIdentity.js
//
// Single source of truth for "which region-visit block does a queue entry
// belong to". A region visit ("block") is a (region, instanceNumber) pair —
// the same identity the loops panel already uses everywhere
// (dataset.regionInstance, expansionState.isRegionExpanded, the mode map).
//
// This logic used to live only inside LoopRenderer.groupActionsByVisit; it's
// extracted here so loopState (execution) resolves the exact same block for a
// queue index that the renderer draws the radios on. Getting them to agree is
// the whole point: a regionMove's own instanceNumber names its DESTINATION
// block, but the move is rendered inside — and manually driven from — its
// SOURCE block, so a naive (sourceRegion, instanceNumber) lookup would pick
// the wrong block for the leaving move. Walking the queue is the only way to
// recover the source instance.
//
// The block KEY here is `region#instance` — the transient, queue-shaped
// identity M1 uses for the mode map. It is DISTINCT from the persistent
// recording TAG `(region, arrivalKey, ordinal)` that M2 uses to match stored
// recordings across block deletion (see arrivalKeyOf / assignRecordingTags
// below). instanceNumber is a stable, unique per-region block identity (a
// middle visit can't be deleted without removing every later visit too —
// regionMoves are never removed by removePathEntry), so it is the correct key
// for the transient map; the recording tag deliberately keys on where the
// visit was ENTERED FROM instead, so a recreated block finds the same
// recording. See loops-region-block-modes-design.md §4 (post-M1 corrected).

/** Canonical block key for a (region, instance) visit. */
export function blockKeyOf(region, instance) {
  return `${region}#${instance}`;
}

/**
 * Canonical recording-tag string for a (region, arrivalKey, ordinal) visit.
 * Persistent identity — survives block deletion/recreation.
 */
export function recordingTagOf(region, arrivalKey, ordinal) {
  return `${region}␟${arrivalKey}␟${ordinal}`;
}

/**
 * One name for an exit of `region`: an exit id that several regions have is `<region>__<id>` in the document
 * (`apExitNameCandidates` in procgenCore/apLocationNaming.js), so in the queue; the room itself reports `<id>`.
 */
export function exitKeyOf(region, name) {
  const prefix = `${region}__`;
  return region && name?.startsWith(prefix) ? name.slice(prefix.length) : name;
}

/**
 * Resolve a block's canonical `arrivalKey` — the id the SUBSTRATE RECORDERS
 * capture as `arrivedFrom.exit_id ?? 'entrance'`. The recorders store a
 * DESTINATION-region exit id, obtained by mapping the source exit through
 * `sourceWorld.exits.get(exitName).targetExitId` (this is exactly what
 * procgenPlayer.handleRegionMove does before publishing `<kind>:loadRegion`).
 * The queue side only has the SOURCE exit name (`exitUsed`) on the entering
 * regionMove, so we reproduce the same mapping here against the same live
 * warehouse world. Truthiness guards mirror handleRegionMove exactly so both
 * sides fall back to the raw source name in the identical cases.
 *
 * @param {?{sourceRegion:string, exitUsed:?string}} enteredVia
 *   the entering move's raw pair, or null for the start block
 * @param {?{get?:Function}} warehouse
 *   the live procgenPlayer warehouse (Map-like: region → { world }); may be
 *   null in non-procgen / test contexts, in which case the raw exitUsed is
 *   used (the recorder falls back identically).
 * @returns {string} the arrivalKey ('entrance' for the start block)
 */
export function arrivalKeyOf(enteredVia, warehouse) {
  if (!enteredVia || !enteredVia.exitUsed) return 'entrance';
  const { sourceRegion, exitUsed } = enteredVia;
  const world = sourceRegion ? warehouse?.get?.(sourceRegion)?.world : null;
  const exits = world?.exits;
  const known = (name) => !!exits && typeof exits.has === 'function' && exits.has(name);
  // The source exit's name is the fallback, as in handleRegionMove.
  let id = known(exitUsed) ? exitUsed : exitKeyOf(sourceRegion, exitUsed);
  if (known(id)) {
    const targetExitId = exits.get(id)?.targetExitId;
    if (targetExitId) id = targetExitId; // → destination exit id
  }
  return id;
}

/**
 * Stamp each visit block with its persistent recording tag
 * `(region, arrivalKey, ordinal)`. `ordinal` is the 0-based count of
 * preceding visits in the queue that share the same `(region, arrivalKey)`.
 * Mutates and returns the same `visits` array (adds `arrivalKey`, `ordinal`,
 * `recordingTag`). Kept out of resolveQueueBlocks so the pure renderer path
 * never needs the warehouse.
 *
 * @param {Array} visits - from resolveQueueBlocks(...).visits (carry enteredVia)
 * @param {?{get?:Function}} warehouse - live procgenPlayer warehouse or null
 * @param {?Map<string, {arrivalKey: string}>} doors - block key → the door the player really came in by, where it is not the planned one
 * @returns {Array} the same visits, now tagged
 */
export function assignRecordingTags(visits, warehouse, doors = null) {
  const seen = new Map(); // `${region}␟${arrivalKey}` → next ordinal
  for (const v of visits || []) {
    const arrivalKey = doors?.get(v.key)?.arrivalKey ?? arrivalKeyOf(v.enteredVia, warehouse);
    const groupKey = `${v.name}␟${arrivalKey}`;
    const ordinal = seen.get(groupKey) ?? 0;
    seen.set(groupKey, ordinal + 1);
    v.arrivalKey = arrivalKey;
    v.ordinal = ordinal;
    v.recordingTag = recordingTagOf(v.name, arrivalKey, ordinal);
  }
  return visits;
}

const NO_LEVELS = { groups: new Map(), keyOf: (name) => name, endsBlock: () => false, leadsTo: () => null, startsIn: (entry) => entry.sourceRegion,
  samePlace: () => false };

/**
 * The region the walk through a queue begins in: that of its `first` entry, unless that one's way in was taken out
 * (`enteredVia`, `sourceInstance`); then the start. The path numbers a return there by it too (`_visitsAtBegin` in gameState).
 */
export function beginsIn(first, start, levels = null) {
  return first && !first.enteredVia && !first.sourceInstance ? (levels ?? NO_LEVELS).startsIn(first) : start;
}

/**
 * THE WALK (⚖ the maintainer 2026-12-28): one pass through the queue that follows where the player would be. An entry FITS when
 * its room is that room; the door the player came in by does not count. A move that fits changes the place; an entry that does
 * not fit is passed over and changes nothing. A "room" is a level where the world has levels (`levelBlocks.js`), else a region.
 *
 * The entries that fit in one stay are one visit block, named `room#number`. The number is the one the move into it carries
 * (entries without a move: their own); a level's visits are counted. A name an earlier stay has used gets the next free number,
 * so what stands behind a detour is a visit of its own. An entry that does not fit keeps the block of its own number.
 *
 * Several rooms may be one place (`samePlace`, which their substrate declares): an entry of any of them fits while the player
 * is in one. Each keeps its own block, and coming back to it without leaving the place goes on with that block.
 *
 * Loops asks through `loopState.queueBlocks()`, which knows the levels and the start.
 *
 * @param {Array} actionQueue - the path-entry list (gameState path)
 * @param {?object} levels - `levelBlocksOf`'s answer, or null
 * @param {?string} start - the room a loop starts in; null when there is none. Left out it is an error: the first return to the
 *   start would silently get another name than elsewhere.
 * @returns {{visits: Array, byKey: Map, indexToBlock: Map, fitting: Set, rooms: string[], after: Array}} `visits`: the blocks in order,
 *   each `{key, name, instance, actions: [{pathEntry, index, instanceNumber}], enteredVia, entrances}`, a level's with `anchors`
 *   (where in the path each of its parts was entered, `{region, instance}`). `entrances`: every way in, the queue index it
 *   follows and the number it has there; `kept`: its move was taken out of the queue. `enteredVia`: the first of them, null for
 *   the start. `fitting`: the indices that fit. `rooms`: each entry's room. `after`: the room the player is in after the entry;
 *   null where only its game knows. `samePlace`: as the levels say.
 */
export function resolveQueueBlocks(actionQueue, levels, start) {
  if (start === undefined) throw new Error('resolveQueueBlocks: the start room is missing (null when there is none)');
  const { groups, keyOf, endsBlock, leadsTo, startsIn, samePlace } = { ...NO_LEVELS, ...levels };
  const queue = actionQueue ?? [];
  const visits = [];
  const byKey = new Map();
  const used = new Set(); // the blocks the player has been in
  const here = new Set(); // those of them since the player came to this place
  const counts = new Map(); // of each room, the highest number given
  const indexToBlock = new Map();
  const fitting = new Set();
  const rooms = queue.map((e) => keyOf(startsIn(e)));
  const after = queue.map((e, i) => {
    if (e.type === 'regionMove') return keyOf(e.destinationRegion);
    if (!endsBlock(e)) return rooms[i];
    const to = leadsTo(e);
    return to ? keyOf(to) : null;
  });
  const freeNumber = (name) => Math.max(counts.get(name) ?? 0,
    ...queue.filter((e) => e.type === 'regionMove' && keyOf(e.destinationRegion) === name).map((e) => e.instanceNumber || 1)) + 1;
  /** The block of visit `instance` of `region`; `fits`: the player is there now, for the first time in this stay. */
  const open = (region, instance, { via = null, index = -1, kept = false, fits }) => {
    const name = keyOf(region);
    const isLevel = groups.has(name);
    let number = instance;
    if (isLevel) {
      const same = visits.findLast((v) => v.name === name && v.anchors.some((a) => a.region === region && a.instance === instance));
      // A passed-over entry in a part that its visit was not entered by belongs to that visit all the same.
      const greyHere = !fits && !same && !via && grey?.name === name ? grey : null;
      number = greyHere?.instance ?? (same && !(fits && used.has(same.key)) ? same.instance : (counts.get(name) ?? 0) + 1);
    } else if (fits && used.has(blockKeyOf(name, number)) && !here.has(blockKeyOf(name, number))) number = freeNumber(name);
    const key = blockKeyOf(name, number);
    let visit = byKey.get(key);
    if (!visit) {
      visit = { key, name, instance: number, actions: [], enteredVia: via, entrances: [], ...(isLevel ? { anchors: [] } : {}) };
      byKey.set(key, visit);
      visits.push(visit);
      counts.set(name, Math.max(counts.get(name) ?? 0, number));
    }
    if (via) visit.entrances.push({ index, region, instance, via, kept });
    anchor(visit, region, instance);
    if (fits) for (const blocks of [used, here]) blocks.add(key);
    return visit;
  };
  const anchor = (visit, region, instance) => {
    if (visit.anchors && !visit.anchors.some((a) => a.region === region && a.instance === instance)) visit.anchors.push({ region, instance });
  };

  const begin = beginsIn(queue[0], start, { startsIn });
  let place = begin === null ? null : keyOf(begin);
  let stay = null; // the block the player is in
  let grey = null; // the block that the passed-over entries before this one are in or lead to
  queue.forEach((entry, index) => {
    const instanceNumber = entry.instanceNumber || 1;
    const isMove = entry.type === 'regionMove';
    const fits = place === null || rooms[index] === place || samePlace(place, rooms[index]);
    // `sourceInstance`: the visit a move leaves, when it does not follow that visit's entries.
    const own = entry.sourceInstance ?? (!isMove ? instanceNumber : !fits && grey?.name === rooms[index] ? grey.instance : 1);
    const wayIn = { via: entry.enteredVia ?? null, index: index - 1, kept: true, fits };
    let visit;
    if (fits) {
      visit = stay?.name === rooms[index] ? stay : open(startsIn(entry), own, wayIn);
      stay = visit;
      place = rooms[index];
      fitting.add(index);
    } else {
      visit = isMove && !entry.sourceInstance && grey?.name === rooms[index] ? grey : open(startsIn(entry), own, wayIn);
      grey = visit;
    }
    if (entry.enteredVia && !visit.entrances.some((e) => e.index === index - 1)) {
      visit.entrances.push({ index: index - 1, region: entry.sourceRegion, instance: own, via: entry.enteredVia, kept: true });
    }
    visit.actions.push({ pathEntry: entry, index, instanceNumber });
    indexToBlock.set(index, { region: visit.name, instance: visit.instance, key: visit.key });
    if (isMove && groups.has(rooms[index]) && after[index] === rooms[index]) { // a step inside a level
      anchor(visit, entry.destinationRegion, instanceNumber);
      return;
    }
    if (!isMove && !endsBlock(entry)) return;
    if (fits && !samePlace(place, after[index])) here.clear();
    const next = !isMove ? null : open(entry.destinationRegion, instanceNumber,
      { via: { sourceRegion: entry.sourceRegion, exitUsed: entry.exitUsed ?? null }, index, fits });
    if (fits) [place, stay] = [after[index], next];
    else if (isMove) grey = next;
  });
  return { visits, byKey, indexToBlock, fitting, rooms, after, samePlace };
}

/** The entry of `visit` that leaves it, at or after queue index `from`; null without one. */
export function leavingMoveOf(visit, isInner = () => false, from = 0) {
  return visit?.actions.find((a) => a.index >= from && a.pathEntry.type === 'regionMove' && !isInner(a.pathEntry)) ?? null;
}

/** The visit that queue index `index` belongs to, in `resolveQueueBlocks`' answer. */
export function visitAt(blocks, index) {
  return blocks.byKey.get(blocks.indexToBlock.get(index)?.key) ?? null;
}

/** The first entry at or after queue index `from` that fits in `room` (null: any does); null without one. */
export function nextEntryIn({ rooms, samePlace }, room, from) {
  for (let i = Math.max(from, 0); i < rooms.length; i += 1) if (room === null || rooms[i] === room || samePlace(room, rooms[i])) return i;
  return null;
}

/** The queue index played after the one at `index`, null at the way's end. */
export const nextOnWay = (blocks, index) => nextEntryIn(blocks, blocks.after[index], index + 1);

/** The queue indices played from `index` on, that one included. */
export function wayFrom(blocks, index) {
  const way = [];
  for (let i = blocks.indexToBlock.has(index) ? index : null; i !== null; i = nextOnWay(blocks, i)) way.push(i);
  return way;
}

/**
 * The number a move into `region` takes when it is to lead into the later visit that queue index `index` is in: the one that
 * visit is entered by. Null when the entry stands in the middle of a visit.
 */
export function numberOfVisitBegunAt(blocks, index, region) {
  const visit = visitAt(blocks, index);
  return visit?.entrances.findLast((e) => e.region === region && visit.actions.find((a) => a.index > e.index)?.index === index)?.instance ?? null;
}

export default {
  blockKeyOf,
  resolveQueueBlocks,
  recordingTagOf,
  arrivalKeyOf,
  assignRecordingTags,
};
