/**
 * editorCodeMirror6/embeddedDocumentFolds — **WHERE THE EMBEDDED DOCUMENTS ARE IN A RULES TEXT** (⚖ the maintainer 2026-11-30
 * "Yes, fold them by default"). A rules.json that carries its own documents (`region_atlas[<player>]` holding a whole
 * level set and a whole atlas, ~5.5 MB of the ~6 MB text) opens in the Editor with those values FOLDED.
 *
 * This file is the pure half: it finds the value ranges in the TEXT, with no editor in sight. The panel turns each
 * range into a fold (view-only: the text, Apply and getContent are untouched).
 *
 * ⛔ Why the text is scanned and not CodeMirror's syntax tree: CodeMirror folds from its syntax tree, and it parses
 * only up to ~100 KB past the viewport, and refuses to fold a node whose end it has not parsed. A 5 MB value is never
 * foldable that way (measured: `foldCode` on the value's line answers false). One linear pass over the text costs
 * tens of milliseconds and needs no parse at all.
 *
 * ⚖ Game-neutral: the key names come from where the writer names them; no game words here.
 */
import { LEVEL_SET_DOCUMENT_KEY } from '../procgenCore/levelSetReference.js';
import { ATLAS_DOCUMENT_KEY } from '../procgenCore/carriedAtlas.js';

/** The top-level key whose per-player values may carry embedded documents. */
export const EMBEDDED_DOCUMENT_CONTAINER_KEY = 'region_atlas';
/** The per-player keys whose values are whole embedded documents. */
export const EMBEDDED_DOCUMENT_KEYS = Object.freeze([LEVEL_SET_DOCUMENT_KEY, ATLAS_DOCUMENT_KEY]);

const QUOTE = 34; // "
const BACKSLASH = 92;
const OPENERS = new Set([123, 91]); // { [
const CLOSERS = new Set([125, 93]); // } ]

/** The index just past the string that opens at `i` (text[i] === '"'), or -1 if it never closes. */
function endOfString(text, i) {
    let j = i + 1;
    for (;;) {
        const q = text.indexOf('"', j);
        if (q < 0) return -1;
        let slashes = 0;
        for (let k = q - 1; k > i && text.charCodeAt(k) === BACKSLASH; k--) slashes++;
        if (slashes % 2 === 0) return q + 1;
        j = q + 1;
    }
}

/**
 * Every embedded-document value in `text`, as fold ranges.
 *
 * Only a key at exactly `{ container: { <player>: { <key>: VALUE } } }` (the top-level object's container, each of its
 * values, each value's keys) counts, so the same word as a string VALUE, or as a key anywhere else, is never a hit.
 * A range covers the whole value INSIDE its braces: `from` just past the opening `{`/`[`, `to` at the closing one,
 * which is CodeMirror's own fold shape (the line keeps `"key": {…}`).
 *
 * Text that is not a JSON object (a comment header, a truncated file) answers what it found before the trouble, and
 * never throws.
 *
 * @param {string} text
 * @param {{ container?: string, keys?: readonly string[] }} [names]
 * @returns {Array<{ player: string, key: string, from: number, to: number }>} in text order
 */
export function findEmbeddedDocumentRanges(text, {
    container = EMBEDDED_DOCUMENT_CONTAINER_KEY, keys = EMBEDDED_DOCUMENT_KEYS,
} = {}) {
    const ranges = [];
    if (typeof text !== 'string' || text.length === 0) return ranges;
    // A text that never spells a wanted key (every preset, every world without embedded documents) costs one search
    // per key and nothing more.
    if (!keys.some((k) => text.includes(JSON.stringify(k)))) return ranges;
    const wanted = new Set(keys);
    // One frame per open object/array: its kind, the key it sits under (objects only, the last key read),
    // and whether a key is still expected (objects: the next string at this level is a key).
    const stack = [];
    let pendingKey = null; // the key just read, waiting for its value at the current level
    // The path of keys from the top: path[0] = top-level key, path[1] = player, path[2] = document key.
    const path = [];
    let rootSeen = false;
    const n = text.length;
    let i = 0;
    while (i < n) {
        const c = text.charCodeAt(i);
        if (c === QUOTE) {
            const end = endOfString(text, i);
            if (end < 0) return ranges;
            const top = stack[stack.length - 1];
            if (top && top.object && top.expectKey) {
                pendingKey = JSON.parse(text.slice(i, end));
                top.expectKey = false;
            } else {
                pendingKey = null; // a string VALUE: never a key
            }
            i = end;
            continue;
        }
        if (OPENERS.has(c)) {
            if (stack.length === 0) {
                if (rootSeen || c !== 123) return ranges;
                rootSeen = true;
            }
            const depth = stack.length; // the depth this value's key sits at (1 = a top-level key)
            const key = stack.length > 0 && stack[stack.length - 1].object ? pendingKey : null;
            path.length = Math.max(0, depth - 1);
            if (depth >= 1) path[depth - 1] = key;
            if (depth === 3 && path[0] === container && path[1] !== null && wanted.has(key)) {
                const close = matchingClose(text, i);
                if (close < 0) return ranges;
                ranges.push({ player: path[1], key, from: i + 1, to: close });
                pendingKey = null;
                i = close + 1;
                continue;
            }
            // Below the container's players nothing can be a hit: skip the whole value in one pass.
            if (depth >= 3 || (depth >= 1 && path[0] !== container)) {
                const close = matchingClose(text, i);
                if (close < 0) return ranges;
                pendingKey = null;
                i = close + 1;
                continue;
            }
            stack.push({ object: c === 123, expectKey: c === 123 });
            pendingKey = null;
            i++;
            continue;
        }
        if (CLOSERS.has(c)) {
            stack.pop();
            pendingKey = null;
            if (stack.length === 0) return ranges; // the top-level object closed
            i++;
            continue;
        }
        if (c === 44) { // ,
            const top = stack[stack.length - 1];
            if (top && top.object) top.expectKey = true;
            pendingKey = null;
        }
        i++;
    }
    return ranges;
}

/** The structural characters a skip has to see: a quote opens a string, a bracket opens or closes a value. */
const STRUCTURE = /["{}[\]]/g;

/** The index of the bracket closing the one at `open`, skipping strings; -1 if it never closes. One regex hop per
 *  structural character, so the ~5 MB of numbers and spaces in a document are never visited one by one. */
function matchingClose(text, open) {
    let depth = 0;
    STRUCTURE.lastIndex = open;
    for (;;) {
        const m = STRUCTURE.exec(text);
        if (!m) return -1;
        const i = m.index;
        const c = text.charCodeAt(i);
        if (c === QUOTE) {
            const end = endOfString(text, i);
            if (end < 0) return -1;
            STRUCTURE.lastIndex = end;
        } else if (c === 123 || c === 91) {
            depth++;
        } else if (--depth === 0) {
            return i;
        }
    }
}

/** The load source the panel's own Apply stamps on the rules it reloads (`files:jsonLoaded` `sourceName`). */
export const OWN_APPLY_SOURCE = 'editorApply';

/** A document's identity across renders: which player's slot, which key. */
export const embeddedDocumentId = (r) => `${r.player}\u0000${r.key}`;

/**
 * **WHICH EMBEDDED DOCUMENTS TO FOLD ON A RENDER** (pure; the panel owns the view).
 *
 *   · NEW content (a load, or a different source): every embedded document starts folded.
 *   · The SAME content again (the same source and the same text as the last render, e.g. a second event for one
 *     load): the user's own fold state stands — the documents still folded are folded again, an unfold stays open.
 *   · The panel's OWN Apply (the content's load source is `OWN_APPLY_SOURCE`): likewise the user's state stands, so
 *     an unfold survives an edit-and-Apply.
 * Nothing here is a flag that outlives its render: the decision reads the content being rendered (its source key,
 * its text, the load that made it) and the identity of the last render, so a later load can never inherit an Apply.
 *
 * @param {{ findRanges?: typeof findEmbeddedDocumentRanges }} [deps]
 */
export function createEmbeddedFoldPolicy({ findRanges = findEmbeddedDocumentRanges } = {}) {
    let shown = null; // { sourceKey, text } of the last render; null once the user edits the document
    return {
        /** The user changed the document: what is shown is no longer any loaded content. */
        noteUserEdit() {
            shown = null;
        },
        /**
         * Call BEFORE the document is replaced.
         * @param {{ sourceKey: string, text: string, loadedFrom?: string|null,
         *           stillFolded: () => Set<string> }} render  `stillFolded` answers the ids of the embedded documents
         *   folded in the document being replaced; it is asked only when the user's state stands.
         * @returns {Array<{player: string, key: string, from: number, to: number}>} ranges in `text` to fold
         */
        plan({ sourceKey, text, loadedFrom = null, stillFolded }) {
            const same = shown !== null && shown.sourceKey === sourceKey && shown.text === text;
            shown = { sourceKey, text };
            const ranges = findRanges(text);
            if (ranges.length === 0) return ranges;
            if (!same && loadedFrom !== OWN_APPLY_SOURCE) return ranges;
            const kept = stillFolded();
            return ranges.filter((r) => kept.has(embeddedDocumentId(r)));
        },
    };
}

export default findEmbeddedDocumentRanges;
