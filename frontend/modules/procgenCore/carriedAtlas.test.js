/**
 * ⛓⛓ SC (the self-contained lab set) — `carriedAtlasOf`: the atlas a world's rules carry for ONE player, used only
 * when its id is the slot's and that id is its own stamp. Pure: it never reads or writes `atlasCache`.
 *
 * Mutants this file kills (quoted with their rows in the as-built):
 *  · the stamp check skipped (id compare only) → "edited after its stamp" reds;
 *  · a different idKey / recipe → "the lab's REAL atlas" and "re-stamped through stampAtlasIdentity" red;
 *  · player 1's slot read for player 2 → "another player's slot" reds;
 *  · carriedAtlasOf files the atlas into the shared cache → "never touches atlasCache" reds;
 *  · a memo keyed by the document → "edited IN PLACE" and "one document, two slots" red.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { tileTypeForPlacement } from '../flashPanel/seedlingSemantics.js';
import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { stampAtlasIdentity, validateRegionAtlas } from '../procgenPipeline/regionAtlasValidator.js';
import { TILE_SIZE } from '../seedlingDemo/levelWorld.js';
import { parseOelLevel } from '../seedlingDemo/procgenLevelOel.js';
import { createSeedlingSetAdapter, createSetSession, setRecord } from '../seedlingDemo/seedlingSetAdapter.js';
import { emptyOverlay } from '../seedlingDemo/seedlingSetOverlay.js';
import { editorVanillaSet, reportOf } from '../seedlingDemo/watchSetEditor.js';
import { WATCH_SET_ATLAS, labSetIdentity } from '../seedlingDemo/watchSetIdentity.js';
import { atlasCache } from './atlasCache.js';
import { ATLAS_DOCUMENT_KEY, CARRIED_ATLAS_WHY, carriedAtlasOf, restampedAtlasIdOf } from './carriedAtlas.js';
import { loadRulesSchema } from './jsonSchemaFiles.js';

const readJson = (rel) => JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8'));

/** A small atlas, stamped by the pipeline's own `stampAtlasIdentity` (the writer's call). */
const stampedAtlas = (base = 'lab-test', extra = {}) => stampAtlasIdentity({
    schema_version: 1, game: 'g', regions: [{ id: 'r0', bounds: [0, 0, 4, 4] }], ...extra,
}, base);
const rulesWith = (slots) => ({ region_atlas: slots });
const slotOf = (atlas, extra = {}) => ({ atlas_id: atlas.atlas_id, game: 'g', [ATLAS_DOCUMENT_KEY]: atlas, ...extra });

describe('SC — carriedAtlasOf: every answer', () => {
    it('the answers are exactly the named set', () => {
        expect([...CARRIED_ATLAS_WHY].sort()).toEqual(
            ['embedded', 'id-mismatch', 'no-document', 'no-id', 'no-slot', 'stamp-mismatch']);
    });
    it('embedded: the slot\'s own stamped atlas → the document itself', () => {
        const a = stampedAtlas();
        const got = carriedAtlasOf(rulesWith({ 1: slotOf(a) }), '1');
        expect(got).toEqual({ atlas: a, why: 'embedded' });
        expect(got.atlas).toBe(a);
        expect(carriedAtlasOf(rulesWith({ 1: slotOf(a) }), 1).why).toBe('embedded');
    });
    it('no-slot: no region_atlas, no entry for the player, a null player', () => {
        expect(carriedAtlasOf({}, '1')).toEqual({ atlas: null, why: 'no-slot' });
        expect(carriedAtlasOf(rulesWith({ 2: slotOf(stampedAtlas()) }), '1').why).toBe('no-slot');
        expect(carriedAtlasOf(rulesWith({ 1: slotOf(stampedAtlas()) }), null).why).toBe('no-slot');
    });
    it('no-id: the slot names no atlas_id', () => {
        const a = stampedAtlas();
        expect(carriedAtlasOf(rulesWith({ 1: { game: 'g', [ATLAS_DOCUMENT_KEY]: a } }), '1').why).toBe('no-id');
    });
    it('no-document: a reference-only slot (every committed preset, every rules.json before SC)', () => {
        expect(carriedAtlasOf(rulesWith({ 1: { atlas_id: 'seedling-9ff3df2a', game: 'seedling' } }), '1'))
            .toEqual({ atlas: null, why: 'no-document' });
        const preset = readJson('../../presets/seedling_playthrough/AP_1/AP_1_rules.json');
        expect(carriedAtlasOf(preset, '1').why).toBe('no-document');
    });
    it('id-mismatch: the document is another atlas, or not an object', () => {
        const a = stampedAtlas();
        const b = stampedAtlas('lab-test', { regions: [{ id: 'other', bounds: [0, 0, 1, 1] }] });
        expect(carriedAtlasOf(rulesWith({ 1: { ...slotOf(a), [ATLAS_DOCUMENT_KEY]: b } }), '1').why).toBe('id-mismatch');
        expect(carriedAtlasOf(rulesWith({ 1: { ...slotOf(a), [ATLAS_DOCUMENT_KEY]: null } }), '1').why).toBe('id-mismatch');
        expect(carriedAtlasOf(rulesWith({ 1: { ...slotOf(a), [ATLAS_DOCUMENT_KEY]: [a] } }), '1').why).toBe('id-mismatch');
    });
    it('stamp-mismatch: the right id over a body EDITED after its stamp', () => {
        const a = structuredClone(stampedAtlas());
        a.regions[0].bounds = [0, 0, 5, 5];
        expect(carriedAtlasOf(rulesWith({ 1: slotOf(a) }), '1')).toEqual({ atlas: null, why: 'stamp-mismatch' });
    });
    it('stamp-mismatch: an id that was never stamped (no `-<8 hex>` suffix), even when slot and document agree', () => {
        const a = { ...stampedAtlas(), atlas_id: 'hand-made' };
        expect(carriedAtlasOf(rulesWith({ 1: slotOf(a) }), '1').why).toBe('stamp-mismatch');
    });
});

describe('SC — ONE recipe: the check accepts exactly what the writer stamps', () => {
    it('an atlas stamped through stampAtlasIdentity → embedded; restampedAtlasIdOf IS stampAtlasIdentity\'s id', () => {
        for (const base of ['lab-test', 'seedling-lab', 'a-b-c']) {
            const a = stampedAtlas(base);
            expect(restampedAtlasIdOf(a)).toBe(a.atlas_id);
            expect(restampedAtlasIdOf(a)).toBe(stampAtlasIdentity(structuredClone(a), base).atlas_id);
            expect(carriedAtlasOf(rulesWith({ 1: slotOf(a) }), '1').why).toBe('embedded');
        }
    });
    it('the base is taken from the id\'s own prefix: a WRONG base on a right hash is still not this atlas\'s stamp', () => {
        const a = stampedAtlas('seedling-lab');
        const hash = a.atlas_id.slice(-8);
        // the same content hash under another base is a self-consistent stamp of THAT name: accepted only where the
        // slot names that id (the base is free; the hash is what is checked)
        const renamed = { ...structuredClone(a), atlas_id: `other-base-${hash}` };
        expect(carriedAtlasOf(rulesWith({ 1: slotOf(renamed) }), '1').why).toBe('embedded');
        // …and a slot naming the lab id with that document is not given it
        expect(carriedAtlasOf(rulesWith({ 1: { ...slotOf(a), [ATLAS_DOCUMENT_KEY]: renamed } }), '1').why).toBe('id-mismatch');
        // a hash off by one character under the right base is refused
        const wrongHash = { ...structuredClone(a), atlas_id: `seedling-lab-${hash.slice(0, 7)}${hash[7] === '0' ? '1' : '0'}` };
        expect(carriedAtlasOf(rulesWith({ 1: slotOf(wrongHash) }), '1').why).toBe('stamp-mismatch');
    });
    it('the lab\'s REAL atlas (the vanilla-116 lab compile) is embedded by the writer and accepted by the reader', () => {
        const MAP = readJson('../flashPanel/atlases/seedling-map.json');
        const VAN = readJson('../seedlingDemo/fixtures/seedling-vanilla-set.json');
        const deps = { parseOel: parseOelLevel, tileSize: TILE_SIZE, tileTypeForPlacement, rulesSchema: loadRulesSchema(),
            atlas: WATCH_SET_ATLAS };
        const set = editorVanillaSet(VAN, MAP).set;
        const lab = labSetIdentity({ compileRegionAtlas, stampAtlasIdentity });
        const session = createSetSession(createSeedlingSetAdapter(deps), setRecord(set, emptyOverlay()),
            { base: { kind: 'set', set_id: set.set_id } });
        const rep = reportOf(session, deps, { compileRegionAtlas: lab.compileRegionAtlas, validateRegionAtlas });
        const slot = rep.rules.region_atlas['1'];
        const door = lab.atlasAtDoor(rep.atlas, rep.rules);
        expect(slot[ATLAS_DOCUMENT_KEY]).toEqual(door); // the bundle's region-atlas member, the same document
        expect(restampedAtlasIdOf(slot[ATLAS_DOCUMENT_KEY]))
            .toBe(stampAtlasIdentity(structuredClone(door), door.atlas_id.replace(/-[0-9a-f]{8}$/, '')).atlas_id);
        expect(carriedAtlasOf(rep.rules, '1')).toEqual({ atlas: slot[ATLAS_DOCUMENT_KEY], why: 'embedded' });
    });
});

describe('SC — only THIS player\'s slot, never a cache, never a stale answer', () => {
    it('another player\'s slot is never read: player 2 carries an atlas, player 1 only a reference', () => {
        const a = stampedAtlas();
        const rules = rulesWith({ 1: { atlas_id: a.atlas_id, game: 'g' }, 2: slotOf(a) });
        expect(carriedAtlasOf(rules, '1').why).toBe('no-document');
        expect(carriedAtlasOf(rules, '2').why).toBe('embedded');
    });
    it('one document shared by two slots: each slot is judged on its OWN id', () => {
        const a = stampedAtlas();
        const rules = rulesWith({ 1: slotOf(a), 2: { ...slotOf(a), atlas_id: 'lab-test-00000000' } });
        expect(carriedAtlasOf(rules, '1').why).toBe('embedded');
        expect(carriedAtlasOf(rules, '2').why).toBe('id-mismatch');
        rules.region_atlas['1'].atlas_id = 'lab-test-00000000'; // the slot's id edited
        expect(carriedAtlasOf(rules, '1').why).toBe('id-mismatch');
    });
    it('a document edited IN PLACE after an embedded answer is refused at the next ask (no memo)', () => {
        const a = structuredClone(stampedAtlas());
        const rules = rulesWith({ 1: slotOf(a) });
        expect(carriedAtlasOf(rules, '1').why).toBe('embedded');
        a.regions[0].bounds[2] = 9;
        expect(carriedAtlasOf(rules, '1').why).toBe('stamp-mismatch');
    });
    it('it never touches atlasCache, and never edits the document it reads', () => {
        atlasCache.clear();
        const a = stampedAtlas();
        const before = JSON.stringify(a);
        carriedAtlasOf(rulesWith({ 1: slotOf(a) }), '1');
        expect(atlasCache.ids()).toEqual([]);
        expect(JSON.stringify(a)).toBe(before);
    });
    it('names no game or substrate (grep pin)', () => {
        const src = readFileSync(fileURLToPath(new URL('./carriedAtlas.js', import.meta.url)), 'utf8');
        expect(src).not.toMatch(/seedling|maze|bounce|cloudberry|alttp|flash|noiz2sa|omsi|cavernous|tmt|adventure/i);
        expect(src).not.toMatch(/from '\.\.\/procgenPipeline\//);
        expect(src).not.toMatch(/atlasCache/);
    });
});
