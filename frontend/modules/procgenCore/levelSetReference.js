/**
 * procgenCore/levelSetReference — **WHICH LEVEL SET A WORLD'S ROOMS CAME FROM, AS A RULES FIELD** (S3).
 *
 * `region_atlas["<p>"].level_set = {set_id, content_hash}` (optional, closed; `rules.schema.json`):
 *   · `set_id`        the level-set DOCUMENT's own stamped id — the id of the bundle's `level-set` member, and the
 *                     key `levelSetCache` holds it under;
 *   · `content_hash`  `computeContentHash(set, {idKey: 'set_id'})` — the WHOLE document minus its own id and
 *                     `provenance` (rooms, start, menu/named rooms: everything a player is delivered), 8 hex. It is
 *                     what a stamped set already carries as `provenance.content_hash`, so a stamped set's
 *                     reference is `{set_id, content_hash: provenance.content_hash}` — and recomputed here rather
 *                     than read off `provenance`, because a body edited after its stamp must not pass as the
 *                     stamped one.
 *
 * ⛓ ONE SPELLING, TWO SIDES: the lab writes the field through `levelSetReferenceOf`, the host computes the hash it
 *   holds a set under through `levelSetContentHash`. Neither re-derives the other's answer.
 * ⛔ GAME-NEUTRAL AND PURE: it imports `contentIdentity.js` (which imports nothing) and the cache.
 * ⛓ B5 — `ensureHeld` fills a front miss from the document library. The library is HANDED IN (an object with `get`,
 *   or a function resolving to one), never imported here, so nothing that imports this file carries library code.
 */
import { computeContentHash } from './contentIdentity.js';
import { levelSetCache } from './levelSetCache.js';

const isNonEmptyString = (s) => typeof s === 'string' && s !== '';

/** The content hash of a level-set document: the whole document minus `set_id` and `provenance`. */
export function levelSetContentHash(set) {
    if (!set || typeof set !== 'object' || Array.isArray(set) || !Array.isArray(set.rooms)) {
        throw new Error('levelSetReference: a level set is a document with a `rooms` array');
    }
    return computeContentHash(set, { idKey: 'set_id' });
}

/**
 * ⛓⛓ SC (the self-contained lab set) — **THE RULES CARRY THE SET ITSELF, BESIDE ITS REFERENCE.**
 * `region_atlas["<p>"][LEVEL_SET_DOCUMENT_KEY]` is the stamped level-set document; `level_set` stays the reference
 * and is the CHECK: a host holds the body only when its `set_id` and its RECOMPUTED content hash
 * (`levelSetContentHash`, the one function both sides call) are the ones `level_set` names. Anything else is refused
 * by name and never played; it never falls back to another source.
 */
export const LEVEL_SET_DOCUMENT_KEY = 'level_set_document';

/**
 * ⛓ THE WRITER'S CALL — the two slot fields a world whose rooms came from `set` carries:
 * `{level_set: {set_id, content_hash}, level_set_document: <a copy of set>}`. One function, so every door that writes
 * lab rules writes the same pair.
 */
export function levelSetSlotFieldsOf(set) {
    return { level_set: levelSetReferenceOf(set), [LEVEL_SET_DOCUMENT_KEY]: structuredClone(set) };
}

/** `{set_id, content_hash}` for a STAMPED level set (one that carries its own `set_id`). */
export function levelSetReferenceOf(set) {
    if (!isNonEmptyString(set?.set_id)) {
        throw new Error('levelSetReference: the set carries no `set_id` — stamp it first; an unstamped set has no '
            + 'id a host could hold it under');
    }
    return { set_id: set.set_id, content_hash: levelSetContentHash(set) };
}

/**
 * The reference `rules` name for `player` (`region_atlas["<p>"].level_set`), or null when that slot names none.
 * Never another player's.
 */
export function levelSetRefOf(rules, player) {
    if (player === undefined || player === null || player === '') return null;
    const slot = rules?.region_atlas?.[String(player)];
    const ref = slot?.level_set;
    if (!(ref && isNonEmptyString(ref.set_id) && isNonEmptyString(ref.content_hash))) return null;
    // ⛓ SC — the slot's OWN copy of the set rides on the ref (THIS slot's, never another player's), so every reader
    //   that hands the ref to `ensureHeld` reaches it; the ref stays `level_set` itself when the slot carries none.
    return slot && Object.hasOwn(slot, LEVEL_SET_DOCUMENT_KEY)
        ? { set_id: ref.set_id, content_hash: ref.content_hash, document: slot[LEVEL_SET_DOCUMENT_KEY] } : ref;
}

/**
 * ⛓ S4 — THE HOST READER'S CALL: the level set `rules` name for `player`, IF `cache` holds it under that id AND
 * that content hash. `{ref, status, set, why}`: `none` (the slot names no set — nothing asked), `held` (`set` is
 * the body), `absent` / `mismatch` (`set` null, `why` the cache's sentence). Never serves a mismatched body.
 * ⛓ SC — **IT FILES THE RULES' OWN COPY**: when the slot carries `level_set_document`, the copy is judged first
 * (`carriedLevelSetVerdict`) and, if it passes, PUT into `cache` under the reference's key (a WRITE, like
 * `ensureHeld`'s); a copy that fails answers `refused` with its `why` and nothing is put. `ref` is always the plain
 * `{set_id, content_hash}` — never the body — so a caller can log or post it.
 */
export function heldLevelSetOf(rules, player, cache = levelSetCache) {
    const named = levelSetRefOf(rules, player);
    if (!named) return { ref: null, status: 'none', set: null, why: null };
    const ref = { set_id: named.set_id, content_hash: named.content_hash };
    // ⛓ SC — the rules' own copy is filed (or refused) here too: a caller with no library skips `ensureHeld`.
    const carried = fileCarriedLevelSet(cache, named);
    if (carried?.status === 'refused') return { ref, status: 'refused', set: null, why: carried.why };
    const got = cache.get(ref.set_id, ref.content_hash);
    return { ref, status: got.status, set: got.status === 'held' ? got.set : null, why: got.why };
}

/**
 * ⛓ THE HOST WRITER'S CALL — every level set in `docs`, put under its own `(set_id, computed content hash)`, in
 * order. Returns `{put: [{set_id, content_hash}], evicted: [{set_id, content_hash}]}`: what was put, and what the
 * front's bound let go of for these puts (never a held entry, and never one put by this same call). Non-sets are
 * skipped.
 */
export function fileLevelSets(docs, cache = levelSetCache) {
    const put = [];
    const evicted = [];
    for (const doc of docs ?? []) {
        if (!doc || typeof doc !== 'object' || !isNonEmptyString(doc.set_id) || !Array.isArray(doc.rooms)) continue;
        const ref = levelSetReferenceOf(doc);
        evicted.push(...cache.put(ref.set_id, doc, { contentHash: ref.content_hash }));
        put.push(ref);
    }
    const same = (a, b) => a.set_id === b.set_id && a.content_hash === b.content_hash;
    return { put, evicted: evicted.filter((e) => !put.some((p) => same(p, e))) };
}

/** `fileLevelSets`' `put` alone — the bundle door's call. */
export function putLevelSets(docs, cache = levelSetCache) {
    return fileLevelSets(docs, cache).put;
}

/** The answers `ensureHeld` gives besides `held` — the library's own, passed through by name. */
export const ENSURE_HELD_REFUSALS = Object.freeze(['absent', 'mismatch', 'corrupt', 'unavailable']);

/** ⛓ SC — the answer for a carried body that is not the set its reference names (malformed, or edited after its stamp). */
export const CARRIED_SET_REFUSED = 'refused';

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * ⛓ SC — the verdict on the body a ref carries (`levelSetRefOf`'s `document`): null when it carries none;
 * `{status: 'held', set}` when its `set_id` and recomputed content hash are the ref's; otherwise
 * `{status: 'refused', why}`, naming what is wrong.
 * ⛔ NO MEMO, measured: a vanilla-116 body hashes in ~35 ms and a load asks ~6 times (the panel's init and bridge-ready
 *   questions and the wiring, each `ensureHeld` then `heldLevelSetOf`) — ~0.2 s once per load, never per frame. A
 *   memo keyed by the document would serve a stale verdict to a body edited in place; this answer is never stale.
 */
export function carriedLevelSetVerdict(ref) {
    if (!ref || !Object.hasOwn(ref, 'document')) return null;
    const doc = ref.document;
    const named = `the rules' own copy of level set ${ref.set_id}`;
    const refused = (why) => ({ status: CARRIED_SET_REFUSED, set: null, why: `${named} ${why} — it is NOT played` });
    if (!isPlainObject(doc) || !Array.isArray(doc.rooms) || !isNonEmptyString(doc.set_id)) {
        return refused('is malformed (not a level set: it needs a non-empty `set_id` and a `rooms` array)');
    }
    if (doc.set_id !== ref.set_id) return refused(`is the set ${JSON.stringify(doc.set_id)}, not the one the rules name`);
    let hash;
    try { hash = levelSetContentHash(doc); } catch (e) { return refused(`is malformed (${e?.message ?? e})`); }
    if (hash !== ref.content_hash) {
        return refused(`hashes to ${hash}, not ${ref.content_hash} as the rules name (edited after its stamp)`);
    }
    return { status: 'held', set: doc, why: null };
}

/**
 * ⛓ SC — THE CHOKEPOINT: a carried body that passes is put into the front under the ref's key (unless the front
 * already holds that key) — a COPY, never the rules' own object; one that fails is put nowhere. Null when the ref carries no body (today's path).
 * @returns {null|{status: 'held'|'refused', source: 'rules'|'front', set: object|null, why: string|null}}
 */
function fileCarriedLevelSet(cache, ref) {
    const v = carriedLevelSetVerdict(ref);
    if (!v) return null;
    if (v.status !== 'held') return { status: v.status, source: 'rules', set: null, why: v.why };
    const front = cache.get(ref.set_id, ref.content_hash);
    if (front.status === 'held') return { status: 'held', source: 'front', set: front.set, why: null };
    // ⛔ A COPY goes into the front (js-25): the rules' own document may be edited in place later (an editor's
    //   form, a hand-over), and the front must keep the body its key names.
    const held = structuredClone(v.set);
    cache.put(ref.set_id, held, { contentHash: ref.content_hash });
    return { status: 'held', source: 'rules', set: held, why: null };
}

/**
 * ⛓⛓ B5 — **THE FRONT, FILLED FROM THE LIBRARY.** `ref` is `{set_id, content_hash}` (the rules' `level_set`).
 *   · a front HIT → `{status: 'held', source: 'front'}`; the library is not opened;
 *   · a miss → `library.get({idKey: 'set_id', docId, contentHash})` (the library recomputes the fingerprint from its
 *     stored bytes; its id and hash are checked against `ref` here as well) → put in the front →
 *     `{status: 'held', source: 'library', entries}` (`entries`: the library versions that name this document);
 *   · anything else passes through BY NAME — `absent`, `mismatch` (`heldHashes`), `corrupt`, `unavailable` — with
 *     `set: null`, and nothing is put. ⛔ Never another version of the id, never a fallback body: the caller shows its
 *     own named refusal.
 * `library` is the library itself, or a function resolving to it or to an answer `{status, why}` (the page's lazy
 * opener: a browser with nothing saved answers `absent` without a database being made).
 * @returns {Promise<{status: string, source: 'front'|'library', set: object|null, why: string|null,
 *   entries?: object[], heldHashes?: string[]}>}
 */
export async function ensureHeld(cache = levelSetCache, ref, { library = null } = {}) {
    // ⛓ SC — the rules' own copy first: held (put into the front) or refused by name. Either way, no library read.
    const carried = fileCarriedLevelSet(cache, ref);
    if (carried) return carried;
    const front = cache.get(ref?.set_id, ref?.content_hash);
    if (front.status === 'held') return { status: 'held', source: 'front', set: front.set, why: null };
    const answer = (status, why, extra = {}) => ({ status, source: 'library', set: null, why, ...extra });
    let lib = library;
    try {
        if (typeof lib === 'function') lib = await lib();
    } catch (e) {
        return answer('unavailable', `the document library could not be opened: ${e?.message ?? e}`);
    }
    if (!lib) return answer('unavailable', 'no document library on this page');
    if (typeof lib.get !== 'function') {
        const status = ENSURE_HELD_REFUSALS.includes(lib.status) ? lib.status : 'unavailable';
        return answer(status, lib.why ?? `the document library answered ${JSON.stringify(lib.status ?? null)}`);
    }
    let got;
    try {
        got = await lib.get({ idKey: 'set_id', docId: ref.set_id, contentHash: ref.content_hash });
    } catch (e) {
        return answer('unavailable', `the document library read threw: ${e?.message ?? e}`);
    }
    const named = `level set ${ref.set_id} at ${ref.content_hash}`;
    if (got?.status !== 'held') {
        const status = ENSURE_HELD_REFUSALS.includes(got?.status) ? got.status : 'unavailable';
        const why = status === 'absent' ? `the document library holds no ${named}`
            : status === 'mismatch' ? `the document library holds ${ref.set_id} only at ${(got.heldHashes ?? []).join(', ')}, `
                + `not ${ref.content_hash} — another version is NOT served`
                : `the document library answered ${status} for ${named}${got?.why ? ` (${got.why})` : ''}`;
        return answer(status, why, status === 'mismatch' ? { heldHashes: got.heldHashes ?? [] } : {});
    }
    const doc = got.doc;
    if (got.contentHash !== ref.content_hash || doc?.set_id !== ref.set_id || !Array.isArray(doc?.rooms)) {
        return answer('corrupt', `the document library served ${JSON.stringify(doc?.set_id ?? null)} at `
            + `${JSON.stringify(got.contentHash ?? null)} for ${named} — refused`);
    }
    cache.put(ref.set_id, doc, { contentHash: ref.content_hash });
    return { status: 'held', source: 'library', set: doc, why: null, entries: got.entries ?? [] };
}
