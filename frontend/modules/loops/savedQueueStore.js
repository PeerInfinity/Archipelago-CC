/**
 * savedQueueStore — per-(rules-hash, region, substrate) record of
 * substrate-native action sequences captured during region visits.
 * Replaces the maze-only `bestPaths` Map on gameState.
 *
 * Each saved queue is the player's action sequence from entering a
 * region to leaving it through an exit, plus mana-tracking metadata
 * (entry / exit / min-during-visit).
 *
 * An entry WITH actions is kept until it is deleted (⚖ the maintainer 2026-12-25, ef119637, 619abbdd; it supersedes
 * "the newest replaces it", bf71e608): the same actions from the same entrance to the same exit are the same queue, and
 * recording them again only updates its numbers. Without a cap.
 *
 * An entry WITHOUT actions (a summary, or annotations alone) is the one result of its RECORDING TAG
 * `(region, arrivalExitId, ordinal)` (blockIdentity.js): a new one replaces it.
 *
 * A bucket's order is the order of recording, the newest last.
 *
 * Storage: a single localStorage key holding a flat map keyed by
 * `${rulesHash}|${substrate}|${region}` → SavedQueue[].
 *
 * SavedQueue shape:
 *   {
 *     regionName,         // string
 *     substrate,          // string ('maze', 'text_adventure', ...)
 *     arrivalExitId,      // string or 'entrance' for the start region
 *     ordinal,            // number — Nth block sharing (region, arrival);
 *                         //   part of the recording tag. Legacy entries
 *                         //   without one read as 0.
 *     departureExitId,    // string or null if the visit didn't exit: the substrate's id of the exit
 *     leftBy,             // the exit's name in the move that ended the visit, as a queue entry has it; null/absent without one
 *     actions,            // substrate-native action array; EMPTY for a
 *                         //   coarse substrate's annotations-only entry
 *                         //   and for a SUMMARY entry (M5)
 *     annotations,        // M4: {items: {key: {net, min}}, xp: {net}} —
 *                         //   deltas from block start, or null/absent.
 *                         //   With `mana: {net, min}` beside the items both
 *                         //   were counted in order (visitMeter.js); the
 *                         //   newest visit's, whole (`updateNumbers`)
 *     summary,            // M5: {durationSeconds, checks: string[],
 *                         //   costedActions: [...]} — the NET RESULT of a
 *                         //   summary substrate's visit (runner, bounce).
 *                         //   Absent for coarse / fine-grained entries.
 *     manaAtEntry,        // number — currentMana when the visit began. The three
 *                         //   of the RECORDING, by the maze alone, for its choice
 *                         //   of an exit; the list reads `annotations.mana` first
 *     manaAtExit,         // number — currentMana when the visit ended
 *     manaMin,            // number — lowest currentMana reached during visit
 *     locationsChecked,   // string[] of AP location names checked
 *     itemsPickedUp,      // string[] of item ids gained
 *     recordedAt,         // the entry's id: ms timestamp of its first recording, unique in its bucket, never changed
 *     name,               // synthesized 'auto: <arrival>→<departure>'
 *   }
 */

import { validateEntry } from '../shared/actionQueue/actionTypes.js';
import { exitKeyOf } from './blockIdentity.js';

const STORAGE_KEY = 'loops:savedQueues:v1';

// In-memory mirror of the persisted map, loaded on first access.
// Shape: Map<bucketKey, SavedQueue[]>.
let _cache = null;

function bucketKey(rulesHash, regionName, substrate) {
    return `${rulesHash}|${substrate}|${regionName}`;
}

function loadCache() {
    if (_cache) return _cache;
    _cache = new Map();
    try {
        if (typeof localStorage === 'undefined') return _cache;
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return _cache;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
            let dropped = 0;
            for (const [k, v] of Object.entries(parsed)) {
                if (!Array.isArray(v)) continue;
                const kept = v.filter((entry) => {
                    if (!isLegacyMazeRecording(entry)) return true;
                    dropped++;
                    return false;
                });
                _cache.set(k, kept);
            }
            if (dropped > 0) {
                try {
                    console.warn(
                        `[savedQueueStore] dropped ${dropped} maze recording`
                        + `${dropped === 1 ? '' : 's'} in the pre-actionQueue`
                        + " shape (actions carry 'type', not 'actionType')",
                    );
                } catch { /* no console in some hosts */ }
            }
        }
    } catch (err) {
        // Malformed entry — drop the cache and start fresh. The next
        // save will overwrite. No need to surface to the user.
        _cache = new Map();
    }
    return _cache;
}

/**
 * A maze recording written BEFORE slice Q-b, in the retired maze-private
 * vocabulary (`{type:'move', dir}` rather than `{actionType:'move', actionId}`).
 *
 * The user ruled there is no backward compatibility to maintain for saved maze
 * queues, so such an entry is DISCARDED on read rather than upgraded — no
 * upgrade code, no version dance, and the store key stays `v1`. Keyed on the
 * PRESENCE of the old `type` field, never on a version the entry does not have.
 * jta and omsi entries are already actionQueue-shaped and are not the maze's to
 * drop, so the substrate stamp gates the whole test.
 *
 * @param {object} entry - a stored SavedQueue
 * @returns {boolean}
 */
function isLegacyMazeRecording(entry) {
    if (!entry || typeof entry !== 'object') return false;
    if (entry.substrate !== 'maze') return false;
    if (!Array.isArray(entry.actions) || entry.actions.length === 0) return false;
    const first = entry.actions[0];
    return !!first && typeof first === 'object'
        && typeof first.type === 'string'
        && typeof first.actionType !== 'string';
}

/** @returns {boolean} false when the browser refused it (its storage is full): the memory copy lives until the reload. */
function persistCache() {
    if (typeof localStorage === 'undefined' || !_cache) return true;
    try {
        const obj = {};
        for (const [k, v] of _cache.entries()) obj[k] = v;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(obj));
        return true;
    } catch (err) {
        return false;
    }
}

function actionsEqual(a, b) {
    if (a === b) return true;
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Refuse a malformed actionQueue-vocabulary recording, by field name.
 *
 * A recording whose FIRST action carries a string `actionType` is in the
 * shared actionQueue vocabulary (jta, omsi, and — after the maze migration —
 * the maze); every one of its actions must then be a legal entry. Without this
 * a recording with no `actionType` or a fractional `loops` is stored happily
 * and replays as garbage (plan §23.1 Q6). A recording in some OTHER vocabulary
 * is not this function's business and passes through untouched.
 * @param {object[]} actions
 * @returns {string|null} the problem, or null when there is none
 */
function actionQueueProblem(actions) {
    const first = actions[0];
    if (!first || typeof first !== 'object' || typeof first.actionType !== 'string') return null;
    for (let i = 0; i < actions.length; i++) {
        const problem = validateEntry(actions[i]);
        if (problem) {
            const message = `savedQueueStore.saveQueue: action ${i} — ${problem}`;
            try { console.warn(message); } catch { /* no console in some hosts */ }
            return message;
        }
    }
    return null;
}

/** Same persistent recording tag: (arrivalExitId, ordinal). Region is
 * implicit in the bucket. Legacy entries without an ordinal read as 0. */
function sameTag(existing, candidate) {
    return existing.arrivalExitId === candidate.arrivalExitId
        && (existing.ordinal ?? 0) === (candidate.ordinal ?? 0);
}

/** The same queue: the same actions from the same entrance to the same exit, whichever of the exit's two names it has. */
function sameQueue(existing, candidate) {
    return existing.arrivalExitId === candidate.arrivalExitId
        && exitKeyOf(candidate.regionName, existing.departureExitId ?? null) === exitKeyOf(candidate.regionName, candidate.departureExitId ?? null)
        && actionsEqual(existing.actions, candidate.actions);
}

/**
 * Whether a stored entry holds a PLAYABLE recording. savedQueueStore is the
 * universal recording+metadata envelope (M4), so an entry may legitimately
 * carry annotations with NO actions — that is how a coarse-only substrate
 * (text adventure) stores its economy, its recording being the block's own
 * interior. Such an entry must never bind to a Playback block or count as
 * "a recording exists" in the UI.
 */
export function hasPlayableRecording(entry) {
    return Array.isArray(entry?.actions) && entry.actions.length > 0;
}

/**
 * Whether a stored entry holds a SUMMARY recording (M5) — the net result of
 * a summary substrate's visit (runner, bounce): how long it took, which
 * checks it performed, which explicitly-costed actions it ran. A summary
 * entry is deliberately ACTIONS-LESS (`actions: []`), so
 * `hasPlayableRecording` is false for it: it is not a replayable script and
 * must never bind to a fine-grained Playback block. This is its parallel
 * guard — the one summary Playback and the ● indicator read.
 *
 * `durationSeconds` is the required field: it is what replay-time repricing
 * multiplies the region's current drain rate by, so an entry without it is
 * not a usable summary regardless of what else it carries.
 */
export function hasSummaryRecording(entry) {
    const s = entry?.summary;
    return !!s && typeof s === 'object' && !Array.isArray(s)
        && Number.isFinite(s.durationSeconds);
}

/**
 * Look up saved queues for one (rules, region, substrate) bucket.
 * Returns a defensive copy so callers can't mutate the cache.
 */
export function getSavedQueues(rulesHash, regionName, substrate) {
    if (!rulesHash || !regionName || !substrate) return [];
    const cache = loadCache();
    const bucket = cache.get(bucketKey(rulesHash, regionName, substrate));
    return bucket ? bucket.slice() : [];
}

/** The queues that can be played from one entrance, the newest first (copies). */
export function getSavedQueuesFrom(rulesHash, regionName, substrate, arrivalExitId) {
    return getSavedQueues(rulesHash, regionName, substrate)
        .filter((e) => e.arrivalExitId === arrivalExitId && hasPlayableRecording(e))
        .map((e) => ({ ...e }))
        .reverse();
}

/**
 * The entry a block has without a choice of the player's, or null (a copy): the newest queue from its entrance; where no
 * actions are kept, the result of its recording tag.
 */
export function getSavedQueueByTag(rulesHash, regionName, substrate, arrivalExitId, ordinal = 0) {
    const [newest] = getSavedQueuesFrom(rulesHash, regionName, substrate, arrivalExitId);
    if (newest) return newest;
    const match = getSavedQueues(rulesHash, regionName, substrate).find((e) => sameTag(e, { arrivalExitId, ordinal }));
    return match ? { ...match } : null;
}

/**
 * Save a queue. `result`:
 *   'saved'   — a new entry (one without actions replaced the entry of its tag)
 *   'updated' — the queue was there: it has the new numbers now, and is the newest
 *   'invalid' — required fields missing or a malformed action; nothing happened
 * `replaces`: for one without actions, the id of the entry it replaces (null: none), instead of the entry of its tag.
 * `entry` is the stored entry (a copy; null when invalid). `stored` is false when the browser's storage is full: the entry
 * lives until the reload.
 * @returns {{result: string, entry: object|null, stored: boolean}}
 */
export function saveQueue(rulesHash, queue, { replaces } = {}) {
    const invalid = { result: 'invalid', entry: null, stored: false };
    if (!rulesHash || !queue || !queue.regionName || !queue.substrate || !Array.isArray(queue.actions)) return invalid;
    if (actionQueueProblem(queue.actions)) return invalid;
    const cache = loadCache();
    const key = bucketKey(rulesHash, queue.regionName, queue.substrate);
    const bucket = cache.get(key) ?? [];

    const candidate = { ordinal: 0, ...queue };
    const playable = hasPlayableRecording(candidate);
    const known = playable ? bucket.find((e) => sameQueue(e, candidate)) : null;
    const rest = bucket.filter((e) => (playable ? e !== known
        : hasPlayableRecording(e) || (replaces === undefined ? !sameTag(e, candidate) : e.recordedAt !== replaces)));
    let id = known?.recordedAt ?? candidate.recordedAt ?? Date.now();
    while (rest.some((e) => e.recordedAt === id)) id += 1; // two recordings in one millisecond (Instant)
    const entry = {
        ...candidate,
        recordedAt: id,
        name: candidate.name ?? known?.name
            ?? `auto: ${candidate.arrivalExitId ?? '?'}→${candidate.departureExitId ?? '?'}`,
    };
    cache.set(key, [...rest, entry]);
    return { result: known ? 'updated' : 'saved', entry: { ...entry }, stored: persistCache() };
}

/**
 * The numbers of a queue that was played to its end: they replace the older ones. Its place in the list, its id and its name
 * stay, so what a block plays by itself (the newest) does not change by playing.
 * @param {{mana: {net: number, min: number}, items: object}} numbers
 * @returns {boolean} whether the queue is still there
 */
export function updateNumbers(rulesHash, regionName, substrate, id, numbers) {
    const cache = loadCache();
    const key = bucketKey(rulesHash, regionName, substrate);
    const bucket = cache.get(key) ?? [];
    if (!bucket.some((e) => e.recordedAt === id)) return false;
    cache.set(key, bucket.map((e) => (e.recordedAt === id ? { ...e, annotations: { ...e.annotations, ...numbers } } : e)));
    persistCache();
    return true;
}

/** Delete one entry by its id (`recordedAt`). @returns {boolean} whether it was there */
export function deleteSavedQueue(rulesHash, regionName, substrate, id) {
    if (!rulesHash || !regionName || !substrate) return false;
    const cache = loadCache();
    const key = bucketKey(rulesHash, regionName, substrate);
    const bucket = cache.get(key) ?? [];
    const rest = bucket.filter((e) => e.recordedAt !== id);
    if (rest.length === bucket.length) return false;
    cache.set(key, rest);
    persistCache(); // refused for the shorter list too: it is back after the reload
    return true;
}

/** Drop saved queues for one bucket. */
export function clearForRegion(rulesHash, regionName, substrate) {
    if (!rulesHash || !regionName || !substrate) return;
    const cache = loadCache();
    cache.delete(bucketKey(rulesHash, regionName, substrate));
    persistCache();
}

// Test-only — drop all stored queues and the in-memory cache.
/**
 * Test-only — drop the in-memory cache WITHOUT touching storage, so the next
 * read goes through `loadCache`'s parse path (where the legacy-maze filter
 * lives). `_testOnly_clearAll` cannot serve: it clears storage too.
 */
export function _testOnly_resetCache() {
    _cache = null;
}

export function _testOnly_clearAll() {
    _cache = new Map();
    persistCache();
    if (typeof localStorage !== 'undefined') {
        try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
    }
}

/**
 * Test-only — the stored map exactly as it is in storage (the raw string, or
 * null when the key is absent). With `_testOnly_restoreRaw` it lets an in-app
 * row that records queues put the person's saved queues back as it found them
 * (modules/tests/savedQueueIsolation.js; plan §37.7.4).
 */
export function _testOnly_snapshotRaw() {
    if (typeof localStorage === 'undefined') return null;
    try { return localStorage.getItem(STORAGE_KEY); } catch { return null; }
}

/** Test-only — put the raw string back (null removes the key) and drop the in-memory cache. */
export function _testOnly_restoreRaw(raw) {
    _cache = null;
    if (typeof localStorage === 'undefined') return;
    try {
        if (raw === null) localStorage.removeItem(STORAGE_KEY);
        else localStorage.setItem(STORAGE_KEY, raw);
    } catch { /* ignore */ }
}
