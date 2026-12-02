/**
 * procgenCore/atlasCache — the host-side, game-neutral atlas cache (region-map atlas-cache slice).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { stampAtlasIdentity } from '../procgenPipeline/regionAtlasValidator.js';
import { ATLAS_CACHE_LIMIT, atlasCache, atlasFallbackWhy, createAtlasCache, hookCtxFor, putAtlases } from './atlasCache.js';
import { ATLAS_DOCUMENT_KEY } from './carriedAtlas.js';

const A = (id, n = 1) => ({ atlas_id: id, regions: Array.from({ length: n }, (_, i) => ({ region_id: `r${i}` })) });

describe('atlasCache — put / get / clear', () => {
    it('get returns what put stored, null for an id it does not hold; clear empties it', () => {
        const c = createAtlasCache();
        const a = A('x');
        expect(c.put('x', a)).toEqual([]);
        expect(c.get('x')).toBe(a);
        expect(c.has('x')).toBe(true);
        expect(c.get('y')).toBe(null);
        c.clear();
        expect(c.size).toBe(0);
        expect(c.get('x')).toBe(null);
    });
    it('⛓ STALENESS: put OVERWRITES — a re-hand-over under the same atlas_id is what get serves next', () => {
        const c = createAtlasCache();
        const v1 = A('same', 1);
        const v2 = A('same', 2);
        c.put('same', v1);
        c.put('same', v2);
        expect(c.get('same')).toBe(v2);
        expect(c.size).toBe(1);
    });
    it('refuses a key that is not the atlas\'s own atlas_id, and a non-atlas', () => {
        const c = createAtlasCache();
        expect(() => c.put('a', A('b'))).toThrow(/not the atlas's own atlas_id/);
        expect(() => c.put('a', { regions: [] })).toThrow(/not an atlas/);
        expect(() => c.put('', A(''))).toThrow(/non-empty string/);
    });
});

describe('atlasCache — the bound (FIFO by last put)', () => {
    it(`holds at most ATLAS_CACHE_LIMIT (${ATLAS_CACHE_LIMIT}); a put past it evicts the one put longest ago`, () => {
        const c = createAtlasCache();
        expect(c.limit).toBe(ATLAS_CACHE_LIMIT);
        for (let i = 0; i < ATLAS_CACHE_LIMIT; i++) expect(c.put(`a${i}`, A(`a${i}`))).toEqual([]);
        expect(c.put('new', A('new'))).toEqual(['a0']);
        expect(c.size).toBe(ATLAS_CACHE_LIMIT);
        expect(c.get('a0')).toBe(null);
        expect(c.get('a1')).not.toBe(null);
    });
    it('a re-put moves an id to the newest end; get does not reorder', () => {
        const c = createAtlasCache({ limit: 2 });
        c.put('p', A('p'));
        c.put('q', A('q'));
        c.get('p');
        expect(c.ids()).toEqual(['p', 'q']);
        c.put('p', A('p'));
        expect(c.ids()).toEqual(['q', 'p']);
        expect(c.put('r', A('r'))).toEqual(['q']);
    });
    it('refuses a limit that is not a positive integer', () => {
        expect(() => createAtlasCache({ limit: 0 })).toThrow(/positive integer/);
        expect(() => createAtlasCache({ limit: 1.5 })).toThrow(/positive integer/);
    });
});

describe('atlasCache — putAtlases and hookCtxFor', () => {
    it('putAtlases puts every atlas in order and skips what is not one', () => {
        const c = createAtlasCache();
        expect(putAtlases([A('a'), null, { regions: [] }, A('b')], c)).toEqual(['a', 'b']);
        expect(putAtlases(undefined, c)).toEqual([]);
        expect(c.ids()).toEqual(['a', 'b']);
    });
    it('⛓ PER-PLAYER: two players naming two atlas_ids each get their OWN atlas', () => {
        const c = createAtlasCache();
        const one = A('one');
        const two = A('two');
        c.put('one', one);
        c.put('two', two);
        const rules = { region_atlas: { 1: { atlas_id: 'one' }, 2: { atlas_id: 'two' } } };
        expect(hookCtxFor(rules, '1', c)).toEqual({ atlases: { one } });
        expect(hookCtxFor(rules, 2, c)).toEqual({ atlases: { two } });
        expect(hookCtxFor(rules, '3', c)).toEqual({});
    });
    it('{} when the rules name no atlas, or one the cache does not hold', () => {
        const c = createAtlasCache();
        expect(hookCtxFor({}, '1', c)).toEqual({});
        expect(hookCtxFor(null, '1', c)).toEqual({});
        expect(hookCtxFor({ region_atlas: { 1: { atlas_id: 'absent' } } }, '1', c)).toEqual({});
    });
    it('the shared instance is a cache with the default bound', () => {
        expect(atlasCache.limit).toBe(ATLAS_CACHE_LIMIT);
    });
});

describe('atlasCache — ⛔ game-neutral and pure (grep pins over its own source)', () => {
    const src = readFileSync(fileURLToPath(new URL('./atlasCache.js', import.meta.url)), 'utf8');
    it('names no game or substrate', () => {
        expect(src).not.toMatch(/seedling|maze|bounce|cloudberry|alttp|flash|noiz2sa|omsi|cavernous|tmt|adventure/i);
    });
    it('imports only the pure ./carriedAtlas.js (no eventBus, no DOM) — measured on the CODE, comments stripped', () => {
        const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
        expect(code.match(/^\s*import\s.*$/gm).map((l) => l.trim()))
            .toEqual(["import { carriedAtlasOf } from './carriedAtlas.js';"]);
        expect(code).not.toMatch(/eventBus|document\.|window\./);
    });
});

/**
 * ⛓⛓ SC2 (lab-seedling-map-self-contained) — on a cache MISS, `hookCtxFor` serves the atlas the rules carry
 * (`region_atlas[p].atlas_document`), through SC1's `carriedAtlasOf` (id + recomputed stamp). Mutants this block kills:
 * the fallback writes into the cache; the embedded atlas wins over the cache; the stamp check is skipped (id only);
 * player 1's slot is read for player 2; the fallback is memoized (a later put, or an in-place edit, is missed).
 */
describe('SC2 — hookCtxFor falls back to the rules\' own atlas on a cache miss', () => {
    const stamped = (base = 'lab-test', n = 1) => stampAtlasIdentity({
        schema_version: 1, game: 'g', regions: Array.from({ length: n }, (_, i) => ({ id: `r${i}`, bounds: [0, 0, 4, 4] })),
    }, base);
    const slotOf = (atlas, extra = {}) => ({ atlas_id: atlas.atlas_id, game: 'g', [ATLAS_DOCUMENT_KEY]: atlas, ...extra });
    const rulesWith = (slots) => ({ region_atlas: slots });

    it('a miss serves the embedded atlas, and NEVER writes it into the cache', () => {
        const c = createAtlasCache();
        const a = stamped();
        const rules = rulesWith({ 1: slotOf(a) });
        expect(hookCtxFor(rules, '1', c)).toEqual({ atlases: { [a.atlas_id]: a } });
        expect(hookCtxFor(rules, '1', c).atlases[a.atlas_id]).toBe(a);
        expect(atlasFallbackWhy(rules, '1', c)).toBe('embedded');
        expect(c.size).toBe(0);
        expect(c.ids()).toEqual([]);
    });
    it('id mismatch → {} (reason id-mismatch): the document\'s own atlas_id is not the slot\'s', () => {
        const c = createAtlasCache();
        const a = stamped('lab-a');
        const b = stamped('lab-b');
        const rules = rulesWith({ 1: { ...slotOf(a), [ATLAS_DOCUMENT_KEY]: b } });
        expect(hookCtxFor(rules, '1', c)).toEqual({});
        expect(atlasFallbackWhy(rules, '1', c)).toBe('id-mismatch');
    });
    it('stamp mismatch → {} (reason stamp-mismatch): the id is the slot\'s, but the body was edited after its stamp', () => {
        const c = createAtlasCache();
        const a = stamped('lab-test', 2);
        const edited = { ...structuredClone(a), regions: a.regions.slice(0, 1) };
        expect(edited.atlas_id).toBe(a.atlas_id);
        const rules = rulesWith({ 1: slotOf(a, { [ATLAS_DOCUMENT_KEY]: edited }) });
        expect(hookCtxFor(rules, '1', c)).toEqual({});
        expect(atlasFallbackWhy(rules, '1', c)).toBe('stamp-mismatch');
    });
    it('missing id → {} (reason no-id); no document → {} (no-document); no slot → {} (no-slot); null rules → {}', () => {
        const c = createAtlasCache();
        const a = stamped();
        const noId = rulesWith({ 1: { game: 'g', [ATLAS_DOCUMENT_KEY]: a } });
        expect(hookCtxFor(noId, '1', c)).toEqual({});
        expect(atlasFallbackWhy(noId, '1', c)).toBe('no-id');
        const noDoc = rulesWith({ 1: { atlas_id: a.atlas_id, game: 'g' } });
        expect(hookCtxFor(noDoc, '1', c)).toEqual({});
        expect(atlasFallbackWhy(noDoc, '1', c)).toBe('no-document');
        expect(hookCtxFor({}, '1', c)).toEqual({});
        expect(atlasFallbackWhy({}, '1', c)).toBe('no-slot');
        expect(hookCtxFor(null, '1', c)).toEqual({});
        expect(hookCtxFor(undefined, '1', c)).toEqual({});
        expect(atlasFallbackWhy(null, '1', c)).toBe('no-slot');
    });
    it('another player\'s slot is never read: player 1 carries an atlas, player 2 only a reference to the same id', () => {
        const c = createAtlasCache();
        const a = stamped();
        const rules = rulesWith({ 1: slotOf(a), 2: { atlas_id: a.atlas_id, game: 'g' } });
        expect(hookCtxFor(rules, '1', c)).toEqual({ atlases: { [a.atlas_id]: a } });
        expect(hookCtxFor(rules, '2', c)).toEqual({});
        expect(atlasFallbackWhy(rules, 2, c)).toBe('no-document');
        expect(hookCtxFor(rules, '3', c)).toEqual({});
    });
    it('⛓ CACHE FIRST: a cached atlas under the same id wins, even a DIFFERENT body (reason cache)', () => {
        const c = createAtlasCache();
        const a = stamped('lab-test', 2);
        const other = { ...structuredClone(a), regions: [] }; // same id, another body
        c.put(a.atlas_id, other);
        const rules = rulesWith({ 1: slotOf(a) });
        expect(hookCtxFor(rules, '1', c).atlases[a.atlas_id]).toBe(other);
        expect(atlasFallbackWhy(rules, '1', c)).toBe('cache');
    });
    it('⛓ NO MEMO of the lookup: miss → embedded, then a put of a different body under the id → the cached body', () => {
        const c = createAtlasCache();
        const a = stamped('lab-test', 2);
        const rules = rulesWith({ 1: slotOf(a) });
        expect(hookCtxFor(rules, '1', c).atlases[a.atlas_id]).toBe(a);
        const other = { ...structuredClone(a), regions: [] };
        c.put(a.atlas_id, other);
        expect(hookCtxFor(rules, '1', c).atlases[a.atlas_id]).toBe(other);
        c.clear();
        expect(hookCtxFor(rules, '1', c).atlases[a.atlas_id]).toBe(a);
    });
    it('⛓ an atlas_document edited IN PLACE is re-verified on the next call, never served from an earlier answer', () => {
        const c = createAtlasCache();
        const a = stamped('lab-test', 2);
        const rules = rulesWith({ 1: slotOf(a) });
        expect(hookCtxFor(rules, '1', c).atlases[a.atlas_id]).toBe(a);
        a.regions.pop(); // the Sidecars tab edits the slot in place
        expect(hookCtxFor(rules, '1', c)).toEqual({});
        expect(atlasFallbackWhy(rules, '1', c)).toBe('stamp-mismatch');
    });
    it('the shared instance is the default: a miss there is answered from the rules too, and leaves it empty', () => {
        atlasCache.clear();
        const a = stamped();
        expect(hookCtxFor(rulesWith({ 1: slotOf(a) }), '1')).toEqual({ atlases: { [a.atlas_id]: a } });
        expect(atlasCache.size).toBe(0);
    });
});
