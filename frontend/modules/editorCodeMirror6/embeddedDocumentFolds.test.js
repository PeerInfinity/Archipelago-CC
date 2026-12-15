import { describe, expect, it } from 'vitest';
import {
    EMBEDDED_DOCUMENT_CONTAINER_KEY, EMBEDDED_DOCUMENT_KEYS, findEmbeddedDocumentRanges,
} from './embeddedDocumentFolds.js';
import { LEVEL_SET_DOCUMENT_KEY } from '../procgenCore/levelSetReference.js';
import { ATLAS_DOCUMENT_KEY } from '../procgenCore/carriedAtlas.js';

const [SET, ATLAS] = [LEVEL_SET_DOCUMENT_KEY, ATLAS_DOCUMENT_KEY];
const CONTAINER = EMBEDDED_DOCUMENT_CONTAINER_KEY;

/** A rules-shaped object whose container holds, per player, the given documents next to ordinary slot fields. */
function rulesWith(players) {
    const slots = {};
    for (const [p, docs] of Object.entries(players)) {
        slots[p] = { level_set: { set_id: `s${p}`, content_hash: 'h' }, ...docs, cells: [[0, 1], [2, 3]] };
    }
    return { schema_version: 4, regions: { '1': { A: { name: 'A' } } }, [CONTAINER]: slots, items: { '1': {} } };
}
const setDoc = (n) => ({ set_id: 'x', rooms: Array.from({ length: n }, (_, i) => ({ id: i, tiles: [i, i + 1] })) });
const atlasDoc = () => ({ rooms: { a: { x: 1, y: [2, 3] } }, note: 'braces } ] and "quotes" inside a string' });

/** Each range's text, re-parsed: it must be exactly the value's inside, so `{` + it + `}` is the value. */
const valueOf = (text, r) => JSON.parse(text[r.from - 1] + text.slice(r.from, r.to) + text[r.to]);

describe('findEmbeddedDocumentRanges', () => {
    it('the key names are the writer\'s own constants, named once', () => {
        expect(EMBEDDED_DOCUMENT_KEYS).toEqual([SET, ATLAS]);
    });

    it('finds both documents for one player, in text order, each covering its whole value brace to brace', () => {
        const rules = rulesWith({ 1: { [SET]: setDoc(3), [ATLAS]: atlasDoc() } });
        const text = JSON.stringify(rules, null, 2);
        const ranges = findEmbeddedDocumentRanges(text);
        expect(ranges.map((r) => [r.player, r.key])).toEqual([['1', SET], ['1', ATLAS]]);
        for (const r of ranges) {
            expect(text[r.from - 1]).toBe('{');
            expect(text[r.to]).toBe('}');
            expect(valueOf(text, r)).toEqual(rules[CONTAINER][r.player][r.key]);
        }
    });

    it('finds both documents for each of two players, in either indentation', () => {
        const rules = rulesWith({ 1: { [SET]: setDoc(2), [ATLAS]: atlasDoc() }, 2: { [ATLAS]: atlasDoc(), [SET]: setDoc(4) } });
        for (const text of [JSON.stringify(rules, null, 2), JSON.stringify(rules)]) {
            const ranges = findEmbeddedDocumentRanges(text);
            expect(ranges.map((r) => `${r.player}/${r.key}`)).toEqual([`1/${SET}`, `1/${ATLAS}`, `2/${ATLAS}`, `2/${SET}`]);
            for (const r of ranges) expect(valueOf(text, r)).toEqual(rules[CONTAINER][r.player][r.key]);
        }
    });

    it('finds none in a rules text without them (a preset), nor in non-JSON or empty text', () => {
        expect(findEmbeddedDocumentRanges(JSON.stringify(rulesWith({ 1: {} }), null, 2))).toEqual([]);
        expect(findEmbeddedDocumentRanges(JSON.stringify({ regions: {}, items: {} }))).toEqual([]);
        expect(findEmbeddedDocumentRanges('')).toEqual([]);
        expect(findEmbeddedDocumentRanges('No data available.')).toEqual([]);
        expect(findEmbeddedDocumentRanges(undefined)).toEqual([]);
    });

    it('a key name inside a STRING value, or as a key anywhere but a player slot of the container, is not a hit', () => {
        const rules = {
            game_info: { note: `"${SET}": {"x": 1}`, [SET]: { elsewhere: true } }, // a string value; a key elsewhere
            [CONTAINER]: {
                1: { label: SET, nested: { [ATLAS]: { deeper: true } } }, // a value spelling the key; a deeper key
            },
            [SET]: { top: true }, // a top-level key of that name
        };
        expect(findEmbeddedDocumentRanges(JSON.stringify(rules, null, 2))).toEqual([]);
    });

    it('a string with escaped quotes and brackets inside a document does not end the range early', () => {
        const tricky = { s: 'a \\" } ] { [ \\\\', t: '\\', u: '"' };
        const rules = rulesWith({ 1: { [SET]: { ...setDoc(1), tricky }, [ATLAS]: atlasDoc() } });
        const text = JSON.stringify(rules, null, 2);
        const ranges = findEmbeddedDocumentRanges(text);
        expect(ranges).toHaveLength(2);
        for (const r of ranges) expect(valueOf(text, r)).toEqual(rules[CONTAINER][r.player][r.key]);
    });

    it('a level-set document whose string values hold braces and escaped quotes keeps one range, ending at its own brace', () => {
        const rooms = [{ id: 0, name: 'room {0} "west"', script: 'if (a) { b(); } // }}}' },
            { id: 1, name: '\\"}', path: 'C:\\dir\\' }];
        const rules = rulesWith({ 1: { [SET]: { set_id: 'x', rooms }, [ATLAS]: atlasDoc() } });
        const text = JSON.stringify(rules, null, 2);
        const ranges = findEmbeddedDocumentRanges(text);
        expect(ranges.map((r) => r.key)).toEqual([SET, ATLAS]);
        expect(valueOf(text, ranges[0])).toEqual({ set_id: 'x', rooms });
    });

    it('a truncated text answers what it found before the trouble, and never throws', () => {
        const text = JSON.stringify(rulesWith({ 1: { [SET]: setDoc(2), [ATLAS]: atlasDoc() } }), null, 2);
        const cut = text.slice(0, text.indexOf(`"${ATLAS}"`) + 20);
        const ranges = findEmbeddedDocumentRanges(cut);
        expect(ranges.map((r) => r.key)).toEqual([SET]);
    });
});
