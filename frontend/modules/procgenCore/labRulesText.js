/**
 * procgenCore/labRulesText — **THE TEXT OF A RULES.JSON THAT CARRIES ITS OWN DOCUMENTS** (⚖ the maintainer 2026-12-03, "Tile
 * rows on one line, lab side").
 *
 * `stringifyLabRulesJson(rules, {indent})` is `shared/rulesJsonBuilder.js` `stringifyRulesJson` with ONE layout change,
 * made only inside the documents a world's rules carry for a player (`region_atlas["<p>"]` keys
 * `LEVEL_SET_DOCUMENT_KEY` and `ATLAS_DOCUMENT_KEY`): inside them, an array is written on ONE line (as
 * `JSON.stringify(array)` writes it) when its members are all primitives, or all arrays of primitives (a tile layer's
 * `[x, y, tx, ty]` rows). Everything else is laid out exactly as `JSON.stringify(value, null, indent)` lays it out.
 *   · ⛔ TEXT LAYOUT ONLY: `JSON.parse` of the result is deep-equal to `JSON.parse` of `stringifyRulesJson`'s. No
 *     value, key, key order or encoding changes, so every hash over the parsed documents stays where it was.
 *   · Rules without those documents, and every rules text at indent 0 (MINIFY), are BYTE-EQUAL to
 *     `stringifyRulesJson`'s: the shared writer's own output is returned untouched.
 *   · Outside the documents the bytes are the shared writer's (the documents are swapped out before it runs and their
 *     text is put back in their places).
 * ⛔ NO MARKER HAZARD: each document is swapped for a placeholder string that is checked to occur EXACTLY ONCE in the
 *   shared writer's text (quoted, so a longer string containing it is not a hit; a key or value equal to it makes the
 *   count two, and the next candidate is tried). The text goes back in by index, never `String.replace` (whose
 *   replacement string reads `$&`, `$'` …).
 * ⚖ Game-neutral: the slot keys are imported from the files that own them; no game words here. Pure: no DOM, no I/O.
 */
import { stringifyRulesJson } from '../shared/rulesJsonBuilder.js';
import { LEVEL_SET_DOCUMENT_KEY } from './levelSetReference.js';
import { ATLAS_DOCUMENT_KEY } from './carriedAtlas.js';

/** The top-level key whose per-player slots may carry documents. */
export const LAB_DOCUMENT_CONTAINER_KEY = 'region_atlas';
/** The per-player slot keys whose values are whole documents, laid out compactly. */
export const LAB_DOCUMENT_KEYS = Object.freeze([LEVEL_SET_DOCUMENT_KEY, ATLAS_DOCUMENT_KEY]);

const PLACEHOLDER_STEM = 'labRulesText:document:';

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && typeof v.toJSON !== 'function';
const isPrimitive = (v) => v === null || typeof v !== 'object';
const isPrimitiveArray = (v) => Array.isArray(v) && v.every(isPrimitive);

/** True when `JSON.stringify(arr)` is how this array is written: all members primitives, or all primitive arrays. */
export function isOneLineArray(arr) {
    return Array.isArray(arr) && (arr.every(isPrimitive) || arr.every(isPrimitiveArray));
}

/** `JSON.stringify`'s own reading of its `space` argument (ECMA-262 SerializeJSONProperty's `gap`). */
function gapOf(indent) {
    if (typeof indent === 'number') return ' '.repeat(Math.max(0, Math.min(10, Math.floor(indent))) || 0);
    if (typeof indent === 'string') return indent.slice(0, 10);
    return '';
}

/** `value` (plain JSON: what `JSON.parse` gives) as `JSON.stringify(value, null, gap)` would write it at `prefix`, with
 * one-line arrays (`isOneLineArray`) on one line. */
function layout(value, gap, prefix) {
    if (isPrimitive(value)) return JSON.stringify(value);
    const inner = prefix + gap;
    if (Array.isArray(value)) {
        if (value.length === 0) return '[]';
        if (isOneLineArray(value)) return JSON.stringify(value);
        return `[\n${value.map((v) => inner + layout(v, gap, inner)).join(',\n')}\n${prefix}]`;
    }
    const keys = Object.keys(value);
    if (keys.length === 0) return '{}';
    return `{\n${keys.map((k) => `${inner}${JSON.stringify(k)}: ${layout(value[k], gap, inner)}`).join(',\n')}\n${prefix}}`;
}

/** Occurrences of `needle` in `text`. */
function countOf(text, needle) {
    let n = 0;
    for (let i = text.indexOf(needle); i >= 0; i = text.indexOf(needle, i + needle.length)) n++;
    return n;
}

/**
 * ⛓ THE LAB'S RULES.JSON WRITER — see the file header.
 * @param {object} rules
 * @param {{indent?: number|string}} [opts] as `stringifyRulesJson` (default 2)
 * @returns {string}
 */
export function stringifyLabRulesJson(rules, { indent = 2 } = {}) {
    const gap = gapOf(indent);
    const container = isPlainObject(rules) ? rules[LAB_DOCUMENT_CONTAINER_KEY] : undefined;
    if (gap === '' || !isPlainObject(container)) return stringifyRulesJson(rules, { indent });
    // The documents, in slot order: [player, key, plain-JSON value].
    const docs = [];
    for (const [player, slot] of Object.entries(container)) {
        if (!isPlainObject(slot)) continue;
        for (const key of Object.keys(slot)) {
            if (!LAB_DOCUMENT_KEYS.includes(key)) continue;
            const json = JSON.stringify(slot[key]);
            if (json === undefined) continue;
            const value = JSON.parse(json);
            if (isPrimitive(value)) continue; // a primitive is laid out the same either way
            docs.push({ player, key, value });
        }
    }
    if (docs.length === 0) return stringifyRulesJson(rules, { indent });
    for (let attempt = 0; ; attempt++) {
        const placeholders = docs.map((_, i) => `${PLACEHOLDER_STEM}${attempt}:${i}`);
        const swapped = { ...container };
        docs.forEach((d, i) => {
            swapped[d.player] = { ...swapped[d.player], [d.key]: placeholders[i] };
        });
        const text = stringifyRulesJson({ ...rules, [LAB_DOCUMENT_CONTAINER_KEY]: swapped }, { indent });
        const quoted = placeholders.map((p) => JSON.stringify(p));
        if (!quoted.every((q) => countOf(text, q) === 1)) continue; // a string in the rules equals one: next candidate
        // The documents sit at rules → container → player → key: their lines are indented three gaps.
        const prefix = gap.repeat(3);
        const spots = docs.map((d, i) => ({ at: text.indexOf(quoted[i]), len: quoted[i].length, d }))
            .sort((a, b) => a.at - b.at);
        let out = '';
        let from = 0;
        for (const s of spots) {
            out += text.slice(from, s.at) + layout(s.d.value, gap, prefix);
            from = s.at + s.len;
        }
        return out + text.slice(from);
    }
}
