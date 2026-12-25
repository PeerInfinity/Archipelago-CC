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
 * @returns {Array} the same visits, now tagged
 */
export function assignRecordingTags(visits, warehouse) {
  const seen = new Map(); // `${region}␟${arrivalKey}` → next ordinal
  for (const v of visits || []) {
    const arrivalKey = arrivalKeyOf(v.enteredVia, warehouse);
    const groupKey = `${v.name}␟${arrivalKey}`;
    const ordinal = seen.get(groupKey) ?? 0;
    seen.set(groupKey, ordinal + 1);
    v.arrivalKey = arrivalKey;
    v.ordinal = ordinal;
    v.recordingTag = recordingTagOf(v.name, arrivalKey, ordinal);
  }
  return visits;
}

/**
 * Walk the action queue and assign every entry to its containing block.
 * Mirrors LoopRenderer.groupActionsByVisit's tracking exactly.
 *
 * @param {Array} actionQueue - the loops action queue (path entries)
 * @returns {{
 *   visits: Array<{key:string, name:string, instance:number, actions:Array}>,
 *   indexToBlock: Map<number, {region:string, instance:number, key:string}>
 * }}
 *   `visits` are the per-visit blocks in path order (each `actions` entry is
 *   `{ pathEntry, index, instanceNumber }`). `indexToBlock` maps each queue
 *   index to the block that owns it.
 */
export function resolveQueueBlocks(actionQueue, levels = null) {
  if (levels?.groups?.size) return resolveLevelBlocks(actionQueue, levels);
  const visits = [];
  const visitIndex = new Map(); // 'name#instance' -> index into visits
  const indexToBlock = new Map();

  // `entrances`: every way into the visit, the queue index it follows and the visit's number. `kept`: its move was taken
  // out of the queue, so the entry at that index leads elsewhere.
  function ensureVisit(name, instance, enteredVia = null, index = -1, kept = false) {
    const key = blockKeyOf(name, instance);
    const existing = visitIndex.get(key);
    const entrances = enteredVia ? [{ index, region: name, instance, via: enteredVia, kept }] : [];
    if (existing !== undefined) {
      visits[existing].entrances.push(...entrances);
      return visits[existing];
    }
    // enteredVia is captured only when the block is first created — a given
    // (region, instance) block is entered exactly once. Blocks not reached by
    // a regionMove (the start block) keep null → arrivalKey 'entrance'.
    const visit = { key, name, instance, actions: [], enteredVia, entrances };
    visitIndex.set(key, visits.length);
    visits.push(visit);
    return visit;
  }

  // Where the path "is" after processing entries so far. null until an
  // action anchors it.
  let current = null;

  (actionQueue || []).forEach((pathEntry, index) => {
    const entryInstance = pathEntry.instanceNumber || 1;
    if (pathEntry.type === 'regionMove') {
      // The move belongs to the SOURCE block we're currently in.
      // `sourceInstance`: the visit it leaves, on a move that does not follow that visit's entries (`enteredVia` below).
      const sourceInstance = pathEntry.sourceInstance
        ?? ((current && current.name === pathEntry.sourceRegion)
          ? current.instance
          : 1);
      const sourceVisit = ensureVisit(pathEntry.sourceRegion, sourceInstance, pathEntry.enteredVia, index - 1, true);
      sourceVisit.actions.push({ pathEntry, index, instanceNumber: entryInstance });
      indexToBlock.set(index, {
        region: sourceVisit.name,
        instance: sourceVisit.instance,
        key: sourceVisit.key,
      });
      // After the move we're at the destination (its instanceNumber names
      // that block). Ensure it renders even with no actions queued there, and
      // record which exit entered it (raw source pair — the warehouse mapping
      // to the recorder-canonical arrivalKey happens in assignRecordingTags).
      ensureVisit(pathEntry.destinationRegion, entryInstance, {
        sourceRegion: pathEntry.sourceRegion,
        exitUsed: pathEntry.exitUsed ?? null,
      }, index);
      current = { name: pathEntry.destinationRegion, instance: entryInstance };
    } else {
      // customAction / locationCheck / manual / customQueue — the entry
      // carries its own sourceRegion + instanceNumber (the instance of the
      // region it happens in). Trust them.
      // `enteredVia`: the move into the visit was taken out of the queue; its first entry keeps how it was entered.
      const visit = ensureVisit(pathEntry.sourceRegion, entryInstance, pathEntry.enteredVia, index - 1, true);
      visit.actions.push({ pathEntry, index, instanceNumber: entryInstance });
      indexToBlock.set(index, {
        region: visit.name,
        instance: visit.instance,
        key: visit.key,
      });
      current = { name: visit.name, instance: visit.instance };
    }
  });

  return { visits, indexToBlock };
}

/**
 * `resolveQueueBlocks` for a world with levels (`levelBlocks.js`). A level's visit goes on while the path stays in the level
 * and is numbered per level; a move between two parts is an entry inside it. Every other block is keyed as above.
 * An entry that leaves the region (`endsBlock`) ends the visit: the next entry there begins another one.
 * A level's visit also carries `anchors`: where in the path each of its parts was entered (`{region, instance}`).
 */
function resolveLevelBlocks(actionQueue, { groups, keyOf, endsBlock }) {
  const visits = [];
  const byKey = new Map();
  const count = new Map();
  const indexToBlock = new Map();
  let current = null;
  const ended = new Set(); // the levels whose last visit an entry of theirs has ended
  const open = (region, instance, enteredVia = null, index = -1, kept = false) => {
    const name = keyOf(region);
    const level = groups.has(name);
    if (level && current?.name === name && !ended.has(name)) return current; // a step inside: no way in
    // Two moves may lead into one visit (`changeMoveAt` in gameState).
    const same = level && enteredVia && instance && visits.find((v) => v.name === name && v.anchors.some((a) => a.region === region && a.instance === instance));
    const n = same ? same.instance : level ? (enteredVia || ended.has(name) || !count.has(name) ? (count.get(name) ?? 0) + 1 : count.get(name)) : instance;
    const key = blockKeyOf(name, n);
    let visit = byKey.get(key);
    if (!visit) {
      visit = { key, name, instance: n, actions: [], enteredVia, entrances: [], ...(level ? { anchors: [] } : {}) };
      byKey.set(key, visit);
      visits.push(visit);
      if (level) count.set(name, n);
      ended.delete(name);
    }
    if (enteredVia) visit.entrances.push({ index, region, instance, via: enteredVia, kept });
    return visit;
  };
  (actionQueue || []).forEach((pathEntry, index) => {
    const instance = pathEntry.instanceNumber || 1;
    const isMove = pathEntry.type === 'regionMove';
    const here = keyOf(pathEntry.sourceRegion);
    const { sourceInstance, enteredVia } = pathEntry; // as in resolveQueueBlocks
    const kept = sourceInstance && visits.findLast((v) => v.anchors?.some((a) => a.region === pathEntry.sourceRegion && a.instance === sourceInstance));
    if (enteredVia) current = null;
    const visit = kept || (!isMove ? open(pathEntry.sourceRegion, instance, enteredVia, index - 1, true)
      : current?.name === here ? current : open(pathEntry.sourceRegion, sourceInstance ?? 1, enteredVia, index - 1, true));
    if (kept && enteredVia) visit.entrances.push({ index: index - 1, region: pathEntry.sourceRegion, instance: sourceInstance, via: enteredVia, kept: true });
    if (enteredVia) visit.anchors?.push({ region: pathEntry.sourceRegion, instance: sourceInstance ?? instance });
    visit.actions.push({ pathEntry, index, instanceNumber: instance });
    indexToBlock.set(index, { region: visit.name, instance: visit.instance, key: visit.key });
    current = visit;
    if (!isMove && endsBlock(pathEntry)) ended.add(visit.name);
    if (!isMove) return;
    current = open(pathEntry.destinationRegion, instance, { sourceRegion: pathEntry.sourceRegion, exitUsed: pathEntry.exitUsed ?? null }, index);
    current.anchors?.push({ region: pathEntry.destinationRegion, instance });
  });
  return { visits, indexToBlock };
}

// -------------------- Which entries fit --------------------
//
// Play follows a ROUTE through the queue: a visit's entries, its leaving move, the visit that move leads to. An entry off
// the route does not fit: the player would have to be elsewhere for it. It stays in the queue and is passed over.

/** The entry of `visit` that leaves it, at or after queue index `from`; null without one. */
export function leavingMoveOf(visit, isInner = () => false, from = 0) {
  return visit?.actions.find((a) => a.index >= from && a.pathEntry.type === 'regionMove' && !isInner(a.pathEntry)) ?? null;
}

/** Where each visit is, and which one each entry leads into: made once per `resolveQueueBlocks` answer. */
const lookups = new WeakMap();
function lookupOf(blocks) {
  let found = lookups.get(blocks);
  if (!found) {
    found = { byKey: new Map(), placeOf: new Map(), ledTo: new Map() };
    blocks.visits.forEach((v, i) => {
      if (!found.byKey.has(v.key)) found.byKey.set(v.key, v);
      found.placeOf.set(v, i);
      for (const e of v.entrances) if (!e.kept) found.ledTo.set(e.index, v);
    });
    lookups.set(blocks, found);
  }
  return found;
}

/** The place in `visit.actions`, which are in queue order, of the first one after queue index `index`. */
function placeAfter(visit, index) {
  let [low, high] = [0, visit.actions.length];
  while (low < high) {
    const mid = (low + high) >> 1;
    if (visit.actions[mid].index > index) high = mid; else low = mid + 1;
  }
  return low;
}

/** The visit that queue index `index` belongs to, in `resolveQueueBlocks`' answer. */
export function visitAt(blocks, index) {
  return lookupOf(blocks).byKey.get(blocks.indexToBlock.get(index)?.key) ?? null;
}

/**
 * The entry played after the one at `index`: the next of its visit; after the move that leaves it, the first of the visit
 * it leads to. By position, for one visit may be entered twice (the start region's holds the first return to it).
 * `{next, visit}`: a null `next` is the route's end, in `visit`.
 */
export function stepOnRoute(blocks, index, isInner = () => false) {
  const { placeOf, ledTo } = lookupOf(blocks);
  let visit = visitAt(blocks, index);
  const entry = visit?.actions[placeAfter(visit, index) - 1]?.pathEntry;
  if (entry?.type === 'regionMove' && !isInner(entry)) visit = ledTo.get(index) ?? null;
  let first = visit?.actions[placeAfter(visit, index)];
  // Entries of another region with no move before them (an Action Nodes `act` leads there): they follow. Not a move queued
  // from where an earlier part ends (`sourceInstance`).
  const after = blocks.visits[placeOf.get(visit) + 1];
  if (!first && visit && after?.entrances.length === 0 && !after.actions[0]?.pathEntry.sourceInstance) first = after.actions[placeAfter(after, index)];
  return { next: first?.index ?? null, visit };
}

/** The queue indices played from `index` on, that one included. */
export function routeFrom(blocks, index, isInner) {
  const route = [];
  for (let i = blocks.indexToBlock.has(index) ? index : null; i !== null; i = stepOnRoute(blocks, i, isInner).next) route.push(i);
  return route;
}

/**
 * The first entry after queue index `after` that begins as the player just came in: in `region`, through the entrance
 * `arrivalKey`. An unknown entrance (null) matches nothing.
 * @returns {{index: number, instance: number}|null} its queue index, and the number of its visit of `region`
 */
export function nextMatchingVisit({ visits }, { after, region, arrivalKey, warehouse = null }) {
  if (!arrivalKey) return null;
  let found = null;
  for (const v of visits) {
    for (const e of v.entrances) {
      if (e.index < after || e.region !== region || !e.via.exitUsed || arrivalKeyOf(e.via, warehouse) !== arrivalKey) continue;
      const first = v.actions.find((a) => a.index > e.index)?.index;
      if (first !== undefined && (found === null || first < found.index)) found = { index: first, instance: e.instance };
    }
  }
  return found;
}

/** `nextMatchingVisit`'s queue index alone, or null. */
export const nextMatchingEntry = (blocks, from) => nextMatchingVisit(blocks, from)?.index ?? null;

export default {
  blockKeyOf,
  resolveQueueBlocks,
  recordingTagOf,
  arrivalKeyOf,
  assignRecordingTags,
};
