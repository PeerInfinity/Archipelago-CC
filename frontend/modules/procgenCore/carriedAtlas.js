/**
 * procgenCore/carriedAtlas — **THE REGION ATLAS A WORLD'S RULES CARRY FOR ONE PLAYER, CHECKED BY ITS OWN STAMP**
 * (SC, the self-contained lab set).
 *
 * `region_atlas["<p>"].atlas_document` is the stamped atlas document whose id `region_atlas["<p>"].atlas_id` names,
 * carried so the rules alone are enough for a host (the atlas a bundle's `region-atlas` member would bring). This file
 * says whether that copy may be used, and nothing else:
 *   · `carriedAtlasOf(rules, player)` → `{atlas, why}`: `atlas` is the document when `why` is `embedded`, else null.
 *     `why` is one of `CARRIED_ATLAS_WHY`:
 *       `no-slot`        the rules have no `region_atlas` entry for this player;
 *       `no-id`          the slot names no `atlas_id`;
 *       `no-document`    the slot carries no `atlas_document` (rules written before SC, or a served atlas);
 *       `id-mismatch`    the document's own `atlas_id` is not the one the slot names (or it is not an object);
 *       `stamp-mismatch` the document's id does not end in its RECOMPUTED content hash (edited after its stamp, or an
 *                        id that was never stamped);
 *       `embedded`       usable.
 *   · THE STAMP IS THE WRITER'S OWN RECIPE. An atlas is stamped by `procgenPipeline/regionAtlasValidator.js`
 *     `stampAtlasIdentity(atlas, baseId)`, which is `stampIdentity(atlas, {idKey: 'atlas_id', defaultBase: 'atlas',
 *     baseId})` from `./contentIdentity.js`. This file calls that same `stampIdentity` on a copy, with `baseId` taken
 *     from the id's own prefix (everything before its last `-<8 hex>`), and accepts the document only when the
 *     re-stamped id equals its id. ⛔ No procgenPipeline import (procgenCore stays below the pipeline).
 * ⛔ PURE AND GAME-NEUTRAL: it never reads or writes a cache (a caller that holds an atlas under the id asks its cache
 *   FIRST, and uses this only on a miss), and it reads only THIS player's slot.
 * ⛔ NO MEMO, measured: a vanilla-116 atlas (~117 KB canonical) verifies in ~8 ms (median; ~19 ms cold), and the
 *   player asks once per load, on a cache miss. Every answer is computed from the document as it is now, so a
 *   document edited in place, or one shared by two slots, is never given another's verdict.
 */
import { stampIdentity } from './contentIdentity.js';

/** Where a slot's own copy of its atlas lives, beside `atlas_id`. */
export const ATLAS_DOCUMENT_KEY = 'atlas_document';

/** Every answer `carriedAtlasOf` gives. */
export const CARRIED_ATLAS_WHY = Object.freeze(['embedded', 'no-slot', 'no-id', 'no-document', 'id-mismatch',
    'stamp-mismatch']);

const STAMP_SUFFIX = /-[0-9a-f]{8}$/;
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The id `stampIdentity` gives `doc` under the base its own id carries; null when the id has no stamp suffix. */
export function restampedAtlasIdOf(doc) {
    const id = doc?.atlas_id;
    if (typeof id !== 'string' || !STAMP_SUFFIX.test(id)) return null;
    const baseId = id.replace(STAMP_SUFFIX, '');
    return stampIdentity(structuredClone(doc), { idKey: 'atlas_id', defaultBase: 'atlas', baseId }).atlas_id;
}

/**
 * ⛓ THE READER'S CALL — the atlas `rules` carry for `player`, or why not (see the file header).
 * @returns {{atlas: object|null, why: string}}
 */
export function carriedAtlasOf(rules, player) {
    const none = (why) => ({ atlas: null, why });
    if (player === undefined || player === null || player === '') return none('no-slot');
    const slot = rules?.region_atlas?.[String(player)];
    if (!isPlainObject(slot)) return none('no-slot');
    const id = slot.atlas_id;
    if (typeof id !== 'string' || id === '') return none('no-id');
    if (!Object.hasOwn(slot, ATLAS_DOCUMENT_KEY)) return none('no-document');
    const doc = slot[ATLAS_DOCUMENT_KEY];
    if (!isPlainObject(doc) || doc.atlas_id !== id) return none('id-mismatch');
    if (restampedAtlasIdOf(doc) !== id) return none('stamp-mismatch');
    return { atlas: doc, why: 'embedded' };
}
