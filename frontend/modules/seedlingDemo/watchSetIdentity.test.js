/**
 * ⛓⛓⛓ lab-set-seedling-identity (the study's S1) — **A WATCH-PAGE SET LEAVES THE LAB AS
 * SEEDLING, WITH ITS OWN FINGERPRINT, AND OFFERS NOTHING TO PLAY.**
 *
 * Every row drives the PAGE'S OWN deps and compile (`watchSetIdentity.js`, the module
 * `watchViewer.js` reads) through the same `reportOf` the mount's REPORT runs, over the
 * real vanilla 116 (`editorVanillaSet`, the `#editLoadVanilla` call).
 *
 * Mutants this file must red (each driven by hand, quoted in the as-built):
 *  · `WATCH_SET_ATLAS.game` back to `'seedling-watch-edit'` → the substrate row;
 *  · the stamp removed (the compile handed the derived atlas) → the two-ids row;
 *  · `LAB_SET_COMPILE_OPTIONS` without `flashPanel: false` → the no-`flash_panel` row. ⛓ S4 RE-RECORDED that row:
 *    the option is now `{}` and the row pins the compiler's own wiring; `{flashPanel: false}` back → it reds.
 *  · S3: `seedlingSetAdapter.rulesJsonOf` stops handing `levelSet`, or the wrapper stops writing
 *    `level_set` → the `region_atlas[1]` row and the S3 block's rows.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { substrateRegistryEntry as FLASH_SEEDLING_ENTRY } from '../flashPanel/flashSeedlingLibrary.js';
import { tileTypeForPlacement } from '../flashPanel/seedlingSemantics.js';
import { SEEDLING_ATLAS_GAME as MAZE_LAB_SEEDLING_GAME } from '../mazeRoom/mazeSetLab.js';
import { rulesJsonSchemaErrors } from '../procgenCore/jsonSchemaCheck.js';
import { loadRulesSchema } from '../procgenCore/jsonSchemaFiles.js';
import { carriedAtlasOf } from '../procgenCore/carriedAtlas.js';
import { carriedLevelSetVerdict, levelSetContentHash, levelSetReferenceOf } from '../procgenCore/levelSetReference.js';
import { FLASH_PANEL_WIRING, compileRegionAtlas, substrateIdFor } from '../procgenPipeline/regionAtlasCompiler.js';
import { stampAtlasIdentity, validateRegionAtlas } from '../procgenPipeline/regionAtlasValidator.js';
import { TILE_SIZE } from './levelWorld.js';
import { parseOelLevel } from './procgenLevelOel.js';
import { SEEDLING_ATLAS_GAME } from './seedlingAtlasDerivation.js';
import {
    createSeedlingSetAdapter, createSetSession, downloadSet, roomsOfSet, setRecord,
} from './seedlingSetAdapter.js';
import { emptyOverlay } from './seedlingSetOverlay.js';
import { editorVanillaSet, reportOf } from './watchSetEditor.js';
import {
    LAB_SET_ATLAS_BASE, LAB_SET_ROOMS_SOURCE, WATCH_SET_ATLAS, handoverRefusalOf, isSetSaveDownload, labSetIdentity,
} from './watchSetIdentity.js';

const readJson = (rel) => JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8'));
const MAP = readJson('../flashPanel/atlases/seedling-map.json');
const VANILLA = readJson('./fixtures/seedling-vanilla-set.json');
/** ⛓ The SERVED index, read: the ids the player can resolve (what slice G keys on). */
const SERVED = new Set(readJson('../flashPanel/atlases/atlas_files.json').atlases.map((a) => a.atlas_id));

/** ⛓ The page's set deps (`watchViewer.js`'s `setDeps`, minus the manifest-form schema). */
const DEPS = Object.freeze({
    parseOel: parseOelLevel,
    tileSize: TILE_SIZE,
    tileTypeForPlacement,
    rulesSchema: loadRulesSchema(),
    atlas: WATCH_SET_ATLAS,
});
const VANILLA_SET = editorVanillaSet(VANILLA, MAP).set;

/** ⛓ The mount's REPORT over a set, with the page's compile; also returns its identity hooks. */
const reportFor = (set, lab = labSetIdentity({ compileRegionAtlas, stampAtlasIdentity })) => {
    const session = createSetSession(createSeedlingSetAdapter(DEPS), setRecord(set, emptyOverlay()),
        { base: { kind: 'set', set_id: set.set_id } });
    const rep = reportOf(session, DEPS, { compileRegionAtlas: lab.compileRegionAtlas, validateRegionAtlas });
    return { rep, lab, session, id: rep.rules?.region_atlas?.['1']?.atlas_id };
};
const VAN = reportFor(VANILLA_SET);

/** ⛓ Edits that do NOT reach the derived atlas: one tile, one tree (the study's p5 edit). */
const withTile = () => {
    const s = structuredClone(VANILLA_SET);
    const tiles = s.rooms[10].source.record.layers[0].tiles;
    tiles[0] = [tiles[0][0], tiles[0][1], tiles[0][2] === 48 ? 0 : 48, tiles[0][3]];
    return s;
};
const withTree = () => {
    const s = structuredClone(VANILLA_SET);
    s.rooms[10].source.record.entities.push({ type: 'tree', x: 16, y: 80 });
    return s;
};
/** ⛓ S3 (lab-7's third case): one LINK changed — room 10's stairs lead to room 12, not 11. */
const withLink = () => {
    const s = structuredClone(VANILLA_SET);
    const stairs = s.rooms[10].source.record.entities.find((e) => e.type === 'stairsup');
    stairs.attrs = { ...stairs.attrs, to: String(Number(stairs.attrs.to) + 1) };
    return s;
};

describe('⛓⛓ the GAME: one Seedling constant, read by both labs', () => {
    it('`SEEDLING_ATLAS_GAME` is ONE binding: the maze lab re-exports the derivation\'s, and it slugs to the player\'s substrate', () => {
        expect(MAZE_LAB_SEEDLING_GAME).toBe(SEEDLING_ATLAS_GAME);
        expect(substrateIdFor(SEEDLING_ATLAS_GAME)).toBe(FLASH_SEEDLING_ENTRY.id);
        expect(WATCH_SET_ATLAS.game).toBe(SEEDLING_ATLAS_GAME);
    });
    it('the map-document LABEL is separate from the game, and is not a document the player can fetch', () => {
        expect(WATCH_SET_ATLAS.mapDocument).toBe('watch.html set editor');
        expect(WATCH_SET_ATLAS.mapDocument).not.toBe('seedling-map.json');
    });
});

describe('⛓⛓⛓ the page\'s deps over the vanilla 116: Seedling rooms, its own atlas id, its flash_panel (S4)', () => {
    it('the export is allowed, and EVERY room\'s substrate is `flash_seedling`', () => {
        expect(VAN.rep.download.rules.allowed).toBe(true);
        const rows = Object.values(VAN.rep.rules.preset_sidecars?.['1'] ?? {});
        expect(rows.length).toBe(VAN.rep.atlas.regions.length);
        expect(rows.length).toBeGreaterThan(100);
        expect(new Set(rows.map((r) => r.substrate))).toEqual(new Set([FLASH_SEEDLING_ENTRY.id]));
    });
    /**
     * ⛓ RE-RECORDED by S4 (seedling-custom-set-arm), reviewed by lab-7: until S4 this row pinned NO `flash_panel`
     * block (S1's `flashPanel: false`, "nothing pretends to play"). S4's player delivers a HELD set's own rooms, so
     * the compile's own wiring is back — exactly `FLASH_PANEL_WIRING.seedling`, nothing the lab chose. Rules that
     * arrive WITHOUT the set are refused by the player (slice G), pinned in `flashPanel/seedlingCustomSetArm.test.js`.
     */
    it('the rules carry the compiler\'s own Seedling `flash_panel` block (S4: a held set plays)', () => {
        expect(VAN.rep.rules.flash_panel).toEqual({ 1: FLASH_PANEL_WIRING.seedling });
    });
    it('`region_atlas[1]` names Seedling, a `seedling-lab-<8 hex>` id and the page\'s label, and every sidecar points at that id', () => {
        expect(VAN.rep.rules.region_atlas['1']).toEqual({
            atlas_id: VAN.id, game: SEEDLING_ATLAS_GAME, map_document: WATCH_SET_ATLAS.mapDocument,
            // ⛓ S3: the set the rooms came from, beside the stamp (its own describe block below)
            level_set: levelSetReferenceOf(downloadSet(VAN.session).set),
            // ⛓ SC: …and the set ITSELF and the stamped atlas, so the rules alone play (the describe block below)
            level_set_document: downloadSet(VAN.session).set,
            atlas_document: VAN.lab.atlasAtDoor(VAN.rep.atlas, VAN.rep.rules),
        });
        expect(VAN.id).toMatch(new RegExp(`^${LAB_SET_ATLAS_BASE}-[0-9a-f]{8}$`));
        const refs = new Set(Object.values(VAN.rep.rules.preset_sidecars['1']).map((r) => r.playable_payload.atlas_ref));
        expect([...refs]).toEqual([VAN.id]);
    });
    it('the REPORT\'s own atlas stays deliberately unstamped (§19.10 hard #1); only the door\'s copy is stamped', () => {
        expect(VAN.rep.atlas.provenance?.content_hash).toBeUndefined();
        expect(VAN.rep.atlas.atlas_id).toBe(SEEDLING_ATLAS_GAME);
    });
});

describe('⛓⛓⛓ the FINGERPRINT: the same set keeps its id, a different set gets its own', () => {
    it('the same set twice → ONE id (two fresh sessions, two fresh hooks)', () => {
        expect(reportFor(structuredClone(VANILLA_SET)).id).toBe(VAN.id);
    });
    it('one tile changed → a DIFFERENT id, and one tree added → a third', () => {
        const tile = reportFor(withTile()).id;
        const tree = reportFor(withTree()).id;
        expect(new Set([VAN.id, tile, tree]).size).toBe(3);
    });
    it('…which needs the rooms\' fingerprint: the derived atlas alone does NOT see those edits', () => {
        const bare = (set) => stampAtlasIdentity(structuredClone(reportFor(set).rep.atlas), LAB_SET_ATLAS_BASE).atlas_id;
        expect(new Set([bare(VANILLA_SET), bare(withTile()), bare(withTree())]).size).toBe(1);
        expect(VAN.lab.atlasAtDoor(VAN.rep.atlas, VAN.rep.rules).tile_space.map_source)
            .toMatch(new RegExp(`^${LAB_SET_ROOMS_SOURCE}-[0-9a-f]{8}$`));
    });
    it('NO lab id is served: the vanilla set and both edited sets', () => {
        for (const id of [VAN.id, reportFor(withTile()).id, reportFor(withTree()).id]) {
            expect(SERVED.has(id), id).toBe(false);
        }
        expect(SERVED.size).toBeGreaterThan(0);
        for (const id of SERVED) expect(id.startsWith(`${LAB_SET_ATLAS_BASE}-`), id).toBe(false);
    });
    it('(documentation) the unedited vanilla set would not hit a served id with base `seedling` either', () => {
        const asSeedling = stampAtlasIdentity(
            VAN.lab.atlasAtDoor(VAN.rep.atlas, VAN.rep.rules), SEEDLING_ATLAS_GAME).atlas_id;
        expect(asSeedling).toMatch(/^seedling-[0-9a-f]{8}$/);
        expect(SERVED.has(asSeedling)).toBe(false);
    });
});

describe('⛓⛓ the BUNDLE door: the atlas member is the atlas the rules were compiled from', () => {
    it('`atlasAtDoor` returns that stamped copy: the id the rules name, a valid content hash, the report\'s regions', () => {
        const member = VAN.lab.atlasAtDoor(VAN.rep.atlas, VAN.rep.rules);
        expect(member.atlas_id).toBe(VAN.id);
        expect(member.regions).toEqual(VAN.rep.atlas.regions);
        const v = validateRegionAtlas(member);
        expect(v.errors).toEqual([]);
        expect(v.warnings.filter((w) => /content_hash/.test(w))).toEqual([]);
    });
    it('it mutates neither the report\'s atlas nor its rules', () => {
        const before = JSON.stringify([VAN.rep.atlas, VAN.rep.rules]);
        VAN.lab.atlasAtDoor(VAN.rep.atlas, VAN.rep.rules);
        expect(JSON.stringify([VAN.rep.atlas, VAN.rep.rules])).toBe(before);
    });
    it('it REFUSES by name rules no compile here made, and an atlas that is not theirs', () => {
        const other = reportFor(withTree());
        expect(() => VAN.lab.atlasAtDoor(other.rep.atlas, other.rep.rules)).toThrow(/no compile on this page made/);
        const moved = structuredClone(VAN.rep.atlas);
        moved.regions.pop();
        expect(() => VAN.lab.atlasAtDoor(moved, VAN.rep.rules)).toThrow(/does not match the report/);
        expect(() => VAN.lab.atlasAtDoor(VAN.rep.atlas, { region_atlas: {} })).toThrow(/not one/);
    });
    it('the stamp REFUSES a compile handed no rooms, rather than fingerprinting the atlas alone', () => {
        expect(() => VAN.lab.compileRegionAtlas(VAN.rep.atlas, {})).toThrow(/handed no `mapDoc.levels`/);
    });
});

describe('⛓⛓⛓ S3 — the rules name the SET the rooms came from: `region_atlas[1].level_set = {set_id, content_hash}`', () => {
    /** The four sets lab-7 named: vanilla, one tile, one tree, one link. */
    const CASES = [['vanilla', () => VANILLA_SET], ['one tile', withTile], ['one tree', withTree], ['one link', withLink]];
    const ROWS = CASES.map(([name, make]) => {
        const r = reportFor(make());
        return { name, r, ref: r.rep.rules?.region_atlas?.['1']?.level_set, member: downloadSet(r.session).set };
    });
    it('every case compiles and carries the field', () => {
        for (const { name, r, ref } of ROWS) {
            expect(r.rep.download.rules.allowed, name).toBe(true);
            expect(ref, name).toEqual({ set_id: expect.any(String), content_hash: expect.stringMatching(/^[0-9a-f]{8}$/) });
        }
    });
    it('set_id IS the bundle\'s `level-set` member id (`downloadSet`), and content_hash its content hash', () => {
        for (const { name, ref, member } of ROWS) {
            expect(ref.set_id, name).toBe(member.set_id);
            expect(ref.content_hash, name).toBe(levelSetContentHash(member));
            expect(ref.content_hash, name).toBe(member.provenance.content_hash);
        }
    });
    it('FOUR sets → FOUR set_ids and FOUR content_hashes (the id moves with the content; S1\'s one-id trap not repeated)', () => {
        expect(new Set(ROWS.map((x) => x.ref.set_id)).size).toBe(4);
        expect(new Set(ROWS.map((x) => x.ref.content_hash)).size).toBe(4);
    });
    it('the same set twice → the same reference', () => {
        expect(reportFor(structuredClone(VANILLA_SET)).rep.rules.region_atlas['1'].level_set).toEqual(ROWS[0].ref);
    });
    it('the only additions to `region_atlas[1]` are `level_set` and (SC) `level_set_document` + `atlas_document`; the rules validate against rules.schema.json', () => {
        for (const { name, r } of ROWS) {
            const { level_set: _ls, level_set_document: _doc, atlas_document: _atlas, ...rest } = r.rep.rules.region_atlas['1'];
            expect(Object.keys(rest).sort(), name).toEqual(['atlas_id', 'game', 'map_document']);
            expect(rulesJsonSchemaErrors(r.rep.rules, DEPS.rulesSchema), name).toEqual([]);
        }
    });
    it('a compile not handed the set (any caller but `rulesJsonOf`) writes no field', () => {
        const lab = labSetIdentity({ compileRegionAtlas, stampAtlasIdentity });
        const out = lab.compileRegionAtlas(VAN.rep.atlas, { mapDoc: { levels: roomsOfSet(VANILLA_SET, parseOelLevel) } });
        expect(out.rules.region_atlas['1'].atlas_id).toBe(VAN.id);
        expect(out.rules.region_atlas['1']).not.toHaveProperty('level_set');
        expect(out.rules.region_atlas['1']).not.toHaveProperty('level_set_document');
        expect(out.rules.region_atlas['1']).not.toHaveProperty('atlas_document');
    });
});

/**
 * ⛓⛓⛓ SC (the self-contained lab set) — **THE RULES CARRY THE SET, AT EVERY DOOR, THROUGH ONE FUNCTION.**
 * The four doors that write lab rules — the rules.json download, the bundle's `rules` member, door A (the APWorld
 * Editor hand-over) and the library's numbered version — all take `rep.rules` from the lab compile
 * (`setEditorView.js`'s doors read `reportOf`; the library's `librarySaveOf` calls `reportOf` itself), and that compile
 * writes `levelSetSlotFieldsOf(set)`. ⛔ MUTANT: the compile writes the reference only → every row reds; the library
 * writer built its own rules → the library row reds.
 */
describe('⛓⛓⛓ SC — `region_atlas[1].level_set_document` is the set the bundle carries, at every door', () => {
    it('every case carries the stamped set itself, and it passes the reference\'s check', () => {
        const rows = [['vanilla', () => VANILLA_SET], ['one tile', withTile], ['one tree', withTree]].map(([name, make]) => {
            const r = reportFor(make());
            return { name, r, ref: r.rep.rules.region_atlas['1'].level_set, member: downloadSet(r.session).set };
        });
        for (const { name, r, ref, member } of rows) {
            const doc = r.rep.rules.region_atlas['1'].level_set_document;
            expect(doc, name).toEqual(member);
            expect(levelSetContentHash(doc), name).toBe(ref.content_hash);
            expect(carriedLevelSetVerdict({ ...ref, document: doc }), name).toMatchObject({ status: 'held' });
            // …and the stamped atlas the rules were compiled from: the bundle's region-atlas member
            expect(r.rep.rules.region_atlas['1'].atlas_document, name).toEqual(r.lab.atlasAtDoor(r.rep.atlas, r.rep.rules));
            expect(carriedAtlasOf(r.rep.rules, '1').why, name).toBe('embedded');
        }
    });
    it('the body is a COPY: editing the rules\' body changes neither the session nor the download', () => {
        const r = reportFor(structuredClone(VANILLA_SET));
        r.rep.rules.region_atlas['1'].level_set_document.rooms[0].name = 'edited';
        expect(downloadSet(r.session).set.rooms[0].name).not.toBe('edited');
    });
    it('the library\'s numbered version carries the SAME body in its rules member (one writer)', async () => {
        const { librarySaveOf, membersContextOf } = await import('./watchLibraryMembers.js');
        const { loadAtlasSchema } = await import('../procgenCore/jsonSchemaFiles.js');
        const ctx = membersContextOf({ rulesSchema: DEPS.rulesSchema, atlasSchema: loadAtlasSchema() });
        const plan = librarySaveOf(VAN.session.record(), 'version', ctx);
        const rules = plan.members.find((m) => m.role === 'rules')?.doc;
        expect(rules?.region_atlas?.['1']?.level_set_document).toEqual(downloadSet(VAN.session).set);
        expect(rules?.region_atlas?.['1']?.level_set_document).toEqual(VAN.rep.rules.region_atlas['1'].level_set_document);
        expect(rules?.region_atlas?.['1']?.atlas_document).toEqual(VAN.rep.rules.region_atlas['1'].atlas_document);
        expect(plan.members.find((m) => m.role === 'atlas')?.doc).toEqual(rules?.region_atlas?.['1']?.atlas_document);
    });
});

describe('⛓⛓ S4 — the Edit ▸ receiver never silently replaces unsaved work (`handoverRefusalOf`, `isSetSaveDownload`)', () => {
    const base = { heldSetId: 'seedling-vanilla-record-1040ace1', handedSetId: 'seedling-vanilla-record-baf03f0b' };
    /** ⛓ The page's own rule, by CONTENT: the held set's hash now vs. the one recorded at its last save. */
    const unsavedAgainst = (saved, now) => levelSetContentHash(saved) !== levelSetContentHash(now);

    it('nothing held → taken', () => {
        expect(handoverRefusalOf({ ...base, heldSetId: null, unsaved: true, roomEdits: 3 })).toBeNull();
    });
    it('the held set unchanged since its save, no room edits → taken', () => {
        expect(handoverRefusalOf({ ...base, unsaved: unsavedAgainst(VANILLA_SET, structuredClone(VANILLA_SET)) })).toBeNull();
    });
    it('set edits not saved → REFUSED, naming both ids', () => {
        const why = handoverRefusalOf({ ...base, unsaved: unsavedAgainst(VANILLA_SET, withTree()) });
        expect(why).toMatch(/NOT replaced/);
        expect(why).toContain(base.heldSetId);
        expect(why).toContain(base.handedSetId);
    });
    it('lab-7: undo + new edits back to the saved op COUNT with different content is still unsaved (content, not counts)', () => {
        // saved = the tree set; then the tree undone and a TILE flipped: one op either way, a different set.
        expect(unsavedAgainst(withTree(), withTile())).toBe(true);
        expect(handoverRefusalOf({ ...base, unsaved: unsavedAgainst(withTree(), withTile()) })).toMatch(/NOT replaced/);
    });
    it('edits in an open room → REFUSED, naming the room', () => {
        expect(handoverRefusalOf({ ...base, roomEdits: 5, openRoom: 7 })).toContain('5 unwritten edit(s) in open room 7');
    });
    it('lab-7 #2: a HOST\'s room still open → REFUSED even with no edits (that host would be handed the wrong record)', () => {
        expect(handoverRefusalOf({ ...base, hostRoomOpen: true, openRoom: 10 })).toMatch(/room 10 HANDED OVER earlier and still OPEN/);
    });
    it('lab-7 #1: a ROOM download is not a save; the SET and the BUNDLE are', () => {
        const room = VANILLA_SET.rooms[10].source.record;
        expect(isSetSaveDownload({ text: `${JSON.stringify({ ...room, level: 10 }, null, 2)}\n`, type: 'application/json' })).toBe(false);
        expect(isSetSaveDownload({ text: '<level width="112"></level>', type: 'application/xml' })).toBe(false);
        expect(isSetSaveDownload({ text: JSON.stringify(VAN.rep.rules), type: 'application/json' })).toBe(false);
        expect(isSetSaveDownload({ text: JSON.stringify({ overlay_id: 'overlay-1', rooms: {} }), type: 'application/json' })).toBe(false);
        expect(isSetSaveDownload({ text: JSON.stringify(downloadSet(VAN.session).set), type: 'application/json' })).toBe(true);
        expect(isSetSaveDownload({ text: new Uint8Array([0x50, 0x4b]), type: 'application/zip' })).toBe(true);
    });
});
