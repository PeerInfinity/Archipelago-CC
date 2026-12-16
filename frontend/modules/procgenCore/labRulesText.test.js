/**
 * procgenCore/labRulesText — ⚖ the maintainer 2026-12-03, "Tile rows on one line, lab side". The lab's rules.json writer puts
 * the arrays inside the documents a world carries (a level set's tile layers, every primitive array) on one line;
 * TEXT LAYOUT ONLY.
 *
 * The subject is the real thing: the vanilla 116 compiled by the lab's own deps (the recipe `watchSetIdentity.test.js`
 * uses), whose rules carry `region_atlas['1'].level_set_document` and `atlas_document`.
 * Mutants (as-built): the A1 rule only (no tile-layer rule) → "laid out by the A2 rule" and "a tile layer is one line"
 * red; one-line layout applied outside the documents → "outside the documents" reds; the placeholder count check
 * removed → "a placeholder-looking string survives" reds; a call site left on the shared writer → "the three writers"
 * reds.
 */
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { stringifyRulesJson } from '../shared/rulesJsonBuilder.js';
import { findEmbeddedDocumentRanges } from '../editorCodeMirror6/embeddedDocumentFolds.js';
import { tileTypeForPlacement } from '../flashPanel/seedlingSemantics.js';
import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { stampAtlasIdentity, validateRegionAtlas } from '../procgenPipeline/regionAtlasValidator.js';
import { TILE_SIZE } from '../seedlingDemo/levelWorld.js';
import { parseOelLevel } from '../seedlingDemo/procgenLevelOel.js';
import { createSeedlingSetAdapter, createSetSession, setRecord } from '../seedlingDemo/seedlingSetAdapter.js';
import { emptyOverlay } from '../seedlingDemo/seedlingSetOverlay.js';
import { editorVanillaSet, reportOf } from '../seedlingDemo/watchSetEditor.js';
import { WATCH_SET_ATLAS, labSetIdentity } from '../seedlingDemo/watchSetIdentity.js';
import { ATLAS_DOCUMENT_KEY, restampedAtlasIdOf } from './carriedAtlas.js';
import { loadRulesSchema } from './jsonSchemaFiles.js';
import { LEVEL_SET_DOCUMENT_KEY, levelSetContentHash } from './levelSetReference.js';
import {
    LAB_DOCUMENT_CONTAINER_KEY, LAB_DOCUMENT_KEYS, isOneLineArray, stringifyLabRulesJson,
} from './labRulesText.js';

const url = (rel) => new URL(rel, import.meta.url);
const readText = (rel) => readFileSync(fileURLToPath(url(rel)), 'utf8');
const readJson = (rel) => JSON.parse(readText(rel));

/** The lab's rules over the vanilla 116: the page's set deps and compile (`watchSetIdentity.test.js`'s `reportFor`). */
const LAB_RULES = (() => {
    const deps = Object.freeze({
        parseOel: parseOelLevel, tileSize: TILE_SIZE, tileTypeForPlacement, rulesSchema: loadRulesSchema(),
        atlas: WATCH_SET_ATLAS,
    });
    const set = editorVanillaSet(readJson('../seedlingDemo/fixtures/seedling-vanilla-set.json'),
        readJson('../flashPanel/atlases/seedling-map.json')).set;
    const lab = labSetIdentity({ compileRegionAtlas, stampAtlasIdentity });
    const session = createSetSession(createSeedlingSetAdapter(deps), setRecord(set, emptyOverlay()),
        { base: { kind: 'set', set_id: set.set_id } });
    return reportOf(session, deps, { compileRegionAtlas: lab.compileRegionAtlas, validateRegionAtlas }).rules;
})();
const SLOT = LAB_RULES[LAB_DOCUMENT_CONTAINER_KEY]['1'];

/** The A2 rule, spelled here (not the module's own): all members primitives, or all arrays of primitives. */
const isPrim = (v) => v === null || typeof v !== 'object';
const A2 = (arr) => arr.every(isPrim) || arr.every((m) => Array.isArray(m) && m.every(isPrim));
/** Lines `value` spans under the A2 rule: what the documents' text must span. */
function linesOf(value) {
    if (isPrim(value)) return 1;
    if (Array.isArray(value)) {
        if (value.length === 0 || A2(value)) return 1;
        return 2 + value.reduce((n, v) => n + linesOf(v), 0);
    }
    const vals = Object.values(value);
    return vals.length === 0 ? 1 : 2 + vals.reduce((n, v) => n + linesOf(v), 0);
}
const newlines = (s) => s.split('\n').length - 1;
/** `text` with each embedded document's value (brace to brace) cut out, and the values in order. */
function cutDocuments(text) {
    const ranges = findEmbeddedDocumentRanges(text);
    let rest = '';
    let from = 0;
    const values = [];
    for (const r of ranges) {
        rest += `${text.slice(from, r.from - 1)}<document ${r.player}/${r.key}>`;
        values.push(JSON.parse(text.slice(r.from - 1, r.to + 1)));
        from = r.to + 1;
    }
    return { rest: rest + text.slice(from), values, keys: ranges.map((r) => `${r.player}/${r.key}`) };
}

describe('the subject: the lab\'s rules over the vanilla set carry both documents', () => {
    it('the slot holds the level set (with tile layers) and the atlas', () => {
        expect(LAB_DOCUMENT_KEYS).toEqual([LEVEL_SET_DOCUMENT_KEY, ATLAS_DOCUMENT_KEY]);
        expect(SLOT[LEVEL_SET_DOCUMENT_KEY].rooms.length).toBe(116);
        expect(SLOT[ATLAS_DOCUMENT_KEY].atlas_id).toBe(SLOT.atlas_id);
        const quad = SLOT[LEVEL_SET_DOCUMENT_KEY].rooms[10].source.record.layers[0].tiles[0];
        expect(Array.isArray(quad) && quad.length > 1 && quad.every(Number.isInteger)).toBe(true);
    });
});

describe('⛓⛓ text layout only: the same data, fewer lines', () => {
    for (const indent of [2, 4]) {
        it(`indent ${indent}: parses deep-equal to stringifyRulesJson's text, and is smaller`, () => {
            const old = stringifyRulesJson(LAB_RULES, { indent });
            const text = stringifyLabRulesJson(LAB_RULES, { indent });
            expect(isDeepStrictEqual(JSON.parse(text), JSON.parse(old))).toBe(true);
            expect(text.length).toBeLessThan(old.length);
        });
    }
    it('indent 0 (MINIFY) is byte-equal to stringifyRulesJson\'s, documents and all', () => {
        expect(stringifyLabRulesJson(LAB_RULES, { indent: 0 })).toBe(stringifyRulesJson(LAB_RULES, { indent: 0 }));
    });
    it('the set\'s content hash and the atlas stamp, recomputed from the parsed new text, equal the old text\'s', () => {
        const slotOf = (t) => JSON.parse(t)[LAB_DOCUMENT_CONTAINER_KEY]['1'];
        const a = slotOf(stringifyRulesJson(LAB_RULES));
        const b = slotOf(stringifyLabRulesJson(LAB_RULES));
        expect(levelSetContentHash(b[LEVEL_SET_DOCUMENT_KEY])).toBe(levelSetContentHash(a[LEVEL_SET_DOCUMENT_KEY]));
        expect(levelSetContentHash(b[LEVEL_SET_DOCUMENT_KEY])).toBe(SLOT.level_set.content_hash);
        expect(restampedAtlasIdOf(b[ATLAS_DOCUMENT_KEY])).toBe(restampedAtlasIdOf(a[ATLAS_DOCUMENT_KEY]));
        expect(restampedAtlasIdOf(b[ATLAS_DOCUMENT_KEY])).toBe(SLOT.atlas_id);
    });
});

describe('⛓⛓ where the layout changes: inside the two documents, and nowhere else', () => {
    const old = stringifyRulesJson(LAB_RULES, { indent: 2 });
    const text = stringifyLabRulesJson(LAB_RULES, { indent: 2 });
    const oldCut = cutDocuments(old);
    const newCut = cutDocuments(text);
    it('the fold scanner finds exactly the two documents in the new text, with the same values', () => {
        expect(newCut.keys).toEqual(['1/level_set_document', '1/atlas_document']);
        expect(newCut.keys).toEqual(oldCut.keys);
        expect(isDeepStrictEqual(newCut.values, oldCut.values)).toBe(true);
    });
    it('outside the documents the bytes are stringifyRulesJson\'s', () => {
        expect(newCut.rest).toBe(oldCut.rest);
    });
    it('each document is laid out by the A2 rule: every primitive array and every tile layer on one line', () => {
        for (const r of findEmbeddedDocumentRanges(text)) {
            expect(newlines(text.slice(r.from - 1, r.to + 1))).toBe(linesOf(SLOT[r.key]) - 1);
        }
    });
    it('isOneLineArray is the A2 rule', () => {
        for (const v of [[], [1, 'a', null, true], [[1, 2], [3]], [[]], [[1], 2], [{}], [[1, [2]]], [[{}]]]) {
            expect(isOneLineArray(v)).toBe(A2(v));
        }
    });
    it('a tile layer is ONE line, written as JSON.stringify writes it', () => {
        const tiles = SLOT[LEVEL_SET_DOCUMENT_KEY].rooms[10].source.record.layers[0].tiles;
        expect(tiles.length).toBeGreaterThan(1);
        expect(text.split('\n').filter((l) => l.trimStart() === `"tiles": ${JSON.stringify(tiles)},`
            || l.trimStart() === `"tiles": ${JSON.stringify(tiles)}`)).toHaveLength(1);
    });
    it('a string indent lays out as JSON.stringify does with it', () => {
        const t = stringifyLabRulesJson(LAB_RULES, { indent: '\t' });
        expect(isDeepStrictEqual(JSON.parse(t), LAB_RULES)).toBe(true);
        expect(cutDocuments(t).rest).toBe(cutDocuments(stringifyRulesJson(LAB_RULES, { indent: '\t' })).rest);
    });
});

describe('⛓ no marker hazard', () => {
    it('a placeholder-looking string (key and value, here and in the rules), a `$&` and the shared splice\'s marker survive', () => {
        const bait = ['labRulesText:document:0:0', 'labRulesText:document:0:1', 'labRulesText:document:1:0'];
        const rules = {
            game_name: bait[0],
            [bait[1]]: 'top-level key',
            extra: [bait[2]], // the second candidate collides too: the writer must reach the third
            region_atlas: {
                1: {
                    atlas_id: 'x',
                    [LEVEL_SET_DOCUMENT_KEY]: {
                        set_id: bait[0], rooms: [[1, 2, 3, 4], [5, 6, 7, 8]], notes: [bait[2], '$&', "$'", '$`'],
                        [bait[0]]: { tiles: ['__PROCGEN_TILES_0__'] },
                    },
                    [ATLAS_DOCUMENT_KEY]: { atlas_id: bait[1], regions: [{ bounds: [0, 0, 4, 2] }] },
                },
            },
            preset_sidecars: { 1: { r: { playable_payload: { tiles: [9, 9] } } } },
        };
        for (const indent of [2, 4]) {
            const text = stringifyLabRulesJson(rules, { indent });
            expect(isDeepStrictEqual(JSON.parse(text), rules)).toBe(true);
            expect(text).toContain('"rooms": [[1,2,3,4],[5,6,7,8]]');
        }
    });
});

describe('⛓⛓ rules without the documents: BYTE-EQUAL to stringifyRulesJson at every indent', () => {
    const FILES = [
        '../../presets/cloudberry_maze_mix_worldgen/AP_14089154938208861744/AP_14089154938208861744_rules.json',
        '../../presets/procgen_maze/AP_1/AP_1_rules.json',
        '../../presets/procgen_maze/AP_2/AP_2_rules.json',
        '../../presets/procgen_maze/AP_3/AP_3_rules.json',
        '../../presets/seedling_atlas_maze/AP_1/AP_1_rules.json',
        '../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json',
        '../../presets/seedling_playthrough/AP_1/AP_1_rules.json',
        '../flashPanel/atlases/seedling-playthrough-derived-rules.json',
    ];
    it.each(FILES)('%s', (rel) => {
        const rules = readJson(rel);
        for (const indent of [2, 4, 0]) {
            expect(stringifyLabRulesJson(rules, { indent })).toBe(stringifyRulesJson(rules, { indent }));
        }
    });
    it('a rules value that is no object, and a slot without documents, are the shared writer\'s', () => {
        for (const v of [null, [], 'x', { region_atlas: { 1: { atlas_id: 'a', level_set: { set_id: 's' } } } }]) {
            expect(stringifyLabRulesJson(v)).toBe(stringifyRulesJson(v));
        }
    });
});

describe('⛓ the three writers that can be handed a lab rules.json go through it', () => {
    const CALL_SITES = [
        '../procgenCore/setEditorView.js', '../presets/documentBundle.js', '../editorCore/editorDataService.js',
    ];
    it.each(CALL_SITES)('%s calls stringifyLabRulesJson and never the shared writer', (rel) => {
        const code = readText(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
        expect(code).toMatch(/\bstringifyLabRulesJson\(/);
        expect(code).not.toMatch(/\bstringifyRulesJson\(/);
    });
});
