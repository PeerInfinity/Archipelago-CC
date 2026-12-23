/**
 * mazeLibraryMembers — the maze lab's library writer (document library B4, lab-maze-library-writer).
 *
 * What one save of the maze lab's SET arm holds (`librarySaveOf`), through the shared save queue and engine
 * (`seedlingDemo/labLibraryEngine.js`) over the memory backend; the maze lab's atlas door
 * (`mazeSetLab.mazeLabAtlasDoor`, `labAtlasDoor` with the maze's arguments); the census that the derivations have
 * no caller on a generator or preset path; the atlas cache bound with maze ids (cc-23 #4).
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { classifyDocument } from '../presets/documentBundle.js';
import { createAtlasCache, hookCtxFor, putAtlases } from '../procgenCore/atlasCache.js';
import { computeContentHash, stableStringify } from '../procgenCore/contentIdentity.js';
import { createDocumentLibrary } from '../procgenCore/documentLibrary.js';
import { createMemoryBackend } from '../procgenCore/documentLibraryMemory.js';
import { loadAtlasSchema, loadRulesSchema } from '../procgenCore/jsonSchemaFiles.js';
import { SET_CHANGE_WHY } from '../procgenCore/setEditorView.js';
import { emptyWorld } from '../procgenCore/worldDocument.js';
import { worldRecord } from '../procgenCore/worldSetAdapter.js';
import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { stampAtlasIdentity } from '../procgenPipeline/regionAtlasValidator.js';
import { buildLevelSet } from '../seedlingDemo/levelSetExporter.js';
import { emptyLevel } from '../seedlingDemo/procgenLevel.js';
import { emptyOverlay as emptySeedlingOverlay } from '../seedlingDemo/seedlingSetOverlay.js';
import { classifyWhy, createSaveQueue, statusLineOf } from '../seedlingDemo/watchLibraryCore.js';
import { deriveAtlasOf, emptyMazeOverlay, rulesJsonOf } from './mazeAtlasDerivation.js';
import { createLibraryEngine } from './mazeLibraryEngine.js';
import { armOf, librarySaveOf, membersContextOf } from './mazeLibraryMembers.js';
import { createMazeSetAdapter, createSetSession, downloadLibrary, setRecord } from './mazeSetAdapter.js';
import { MAZE_LAB_ATLAS_BASE, MAZE_LAB_ROOMS_SOURCE, bindWorldParts, mazeLabAtlasDoor, worldAllMazeRulesJson } from './mazeSetLab.js';
import { MAZE_CONDITION_DEPS, mazeGridFor } from './mazeAtlasDerivation.js';
import { partOfRegion } from '../procgenCore/worldDerivation.js';
import { seedlingMazeProjectionDeps } from '../flashPanel/seedlingAtlasAnalysis.js';
import { roomsOfSet } from '../seedlingDemo/seedlingSetAdapter.js';
import { parseOelLevel } from '../seedlingDemo/procgenLevelOel.js';
import { stringifyRulesJson } from '../shared/rulesJsonBuilder.js';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const readJson = (p) => JSON.parse(readFileSync(join(REPO, p), 'utf8'));
const PACK = () => readJson('frontend/region-libraries/demo-maze-pack.json');
const SCHEMAS = { rulesSchema: loadRulesSchema(), atlasSchema: loadAtlasSchema() };
const CTX = membersContextOf(SCHEMAS);
const SOURCE = Object.freeze({ page: 'mazeRoom/lab.html', tab_id: 'tab-a' });

/** The demo pack closed into a ring (the graph closes, so a REPORT exports rules). */
const RING = Object.freeze([
    { op: 'connect', from: [0, 'exit_1'], to: [1, 'exit_3'] },
    { op: 'connect', from: [1, 'exit_1'], to: [2, 'exit_3'] },
    { op: 'connect', from: [2, 'exit_1'], to: [3, 'exit_3'] },
    { op: 'connect', from: [3, 'exit_0'], to: [0, 'exit_2'] },
]);
/** A set-arm record: the pack (optionally edited), with the ring drawn or not. */
const libraryRecord = ({ ring = true, edit = null } = {}) => {
    const lib = PACK();
    edit?.(lib);
    const s = createSetSession(createMazeSetAdapter({ rulesSchema: SCHEMAS.rulesSchema }), setRecord(lib, emptyMazeOverlay()));
    for (const op of ring ? RING : []) {
        const r = s.apply(op);
        if (!r.ok) throw new Error(`the fixture's own op was refused: ${r.description}`);
    }
    return s.record();
};
/** ⛓ One wall tile of room 0 opened (still one floor component): the derived atlas does NOT change. */
const openOneWall = (lib) => { lib.entries[0].payload.tiles[1] = 0; };

/** The W4 world (`mazeSetLab.test.js`'s `w4Session({crossing: true})`): a two-room Seedling set + the pack's first two rooms, linked. */
const w4Record = ({ edit = null, editSet = null } = {}) => {
    const set = buildLevelSet([0, 1].map((level) => emptyLevel({ level })), { setId: 'w4-world', link: true }).set;
    editSet?.(set);
    const pack = PACK();
    const lib = { ...pack, entries: pack.entries.slice(0, 2) };
    const parts = [
        { id: 'seed', kind: 'level-set', overlay: emptySeedlingOverlay(), substrate: 'flash_seedling', doc_id: set.set_id },
        { id: 'mz', kind: 'region-library', overlay: emptyMazeOverlay(), substrate: 'maze', doc_id: lib.library_id },
    ];
    edit?.(lib);
    const { session } = armOf(worldRecord(emptyWorld(parts), { seed: set, mz: lib }), CTX);
    for (const op of [
        { op: 'connect', from: [2, 'exit_1'], to: [3, 'exit_3'] },
        { op: 'connect', from: { part: 'seed', room: 1, exit: 'out_teleporter_128_128' }, to: { part: 'mz', room: 0, exit: 'exit_3' }, one_way: true },
    ]) {
        const r = session.apply(op);
        if (!r.ok) throw new Error(`the fixture's own op was refused: ${r.description}`);
    }
    return session.record();
};

const roles = (plan) => plan.members.map((m) => m.role);
const hashOf = (m) => computeContentHash(m.doc, { idKey: m.idKey ?? '__none' });

describe('what a maze version holds (`librarySaveOf`)', () => {
    it('a LIBRARY at a save point: set (the stamped library) / overlay / rules / atlas, as the bundle; the atlas id is the rules\'', () => {
        const record = libraryRecord();
        const plan = librarySaveOf(record, 'version', CTX);
        expect(plan.draft).toBe(false);
        expect(plan.wontPlay).toBe(null);
        expect(roles(plan)).toEqual(['set', 'overlay', 'rules', 'atlas']);
        const by = Object.fromEntries(plan.members.map((m) => [m.role, m]));
        // ⛓ the set and overlay are the download's (`downloadLibrary`, the bundle's own members)
        const out = downloadLibrary(armOf(record, CTX).session);
        expect(hashOf(by.set)).toBe(computeContentHash(out.library, { idKey: 'library_id' }));
        expect(by.set.doc.library_id).toBe(out.library.library_id);
        expect(by.overlay.doc.overlay_id).toBe(out.overlay.overlay_id);
        // ⛓ the atlas member is the STAMPED copy the rules name
        expect(by.atlas.doc.atlas_id).toBe(by.rules.doc.region_atlas['1'].atlas_id);
        expect(by.atlas.doc.atlas_id).toMatch(new RegExp(`^${MAZE_LAB_ATLAS_BASE}-[0-9a-f]{8}$`));
        expect(by.atlas.doc.tile_space.map_source).toMatch(new RegExp(`^${MAZE_LAB_ROOMS_SOURCE}-[0-9a-f]{8}$`));
        // ⛓ every member is a kind the app's intake classifies (`intakeLibraryVersion`), each kind once
        expect(plan.members.map((m) => classifyDocument(m.doc))).toEqual(['region-library', 'overlay', 'rules', 'region-atlas']);
        expect(plan.label).toBe(record.library.name);
    });

    it('a WORLD at a save point: set (the world) + one member per part by its bundle kind + rules + atlas', () => {
        const plan = librarySaveOf(w4Record(), 'version', CTX);
        expect(plan.wontPlay).toBe(null);
        expect(plan.draft).toBe(false);
        expect(roles(plan)).toEqual(['set', 'level-set', 'region-library', 'rules', 'atlas']);
        expect(plan.members.map((m) => classifyDocument(m.doc))).toEqual(['world', 'level-set', 'region-library', 'rules', 'region-atlas']);
        const by = Object.fromEntries(plan.members.map((m) => [m.role, m]));
        expect(by.set.idKey).toBe('world_id');
        expect(by.atlas.doc.atlas_id).toBe(by.rules.doc.region_atlas['1'].atlas_id);
        expect(by.atlas.doc.atlas_id.startsWith(`${MAZE_LAB_ATLAS_BASE}-`)).toBe(true);
    });

    /** ⛓ lab-world-reload — Recent sets opens a saved world by the ids it names its parts with. ⛔ MUTANT: the old ids kept. */
    it.each(['version', 'draft'])('a changed WORLD saved as a %s names its parts by the ids they are saved under, so it opens again', (kind) => {
        const { session, parts } = armOf(w4Record(), CTX);
        for (const op of [
            { op: 'replace-room', room: 0, record: emptyLevel({ level: 0, width: 12, height: 12 }) },
            { op: 'set-room-field', room: 3, field: 'name', value: 'Changed' },
        ]) expect(session.apply(op).applied).not.toBe(false);
        const { members } = librarySaveOf(session.record(), kind, CTX);
        const world = members.find((m) => m.role === 'set').doc;
        expect(Object.values(world.parts).map((p) => p.doc_id)).not.toEqual(Object.values(session.record().world.parts).map((p) => p.doc_id));
        const bound = bindWorldParts({ world, parts, members: members.map((m) => ({ kind: m.role, doc: m.doc })) });
        expect(bound.errors).toEqual([]);
    });

    /**
     * ⛓ lab-last-gaps — the library writes a document with its keys SORTED, and "mz" sorts before "seed".
     * ⛔ MUTANTS: `partIdsOf` reading the keys → the maze part comes first, and with it another start; the stamp without `part_order` → an old world
     * loses its order at its first save.
     */
    const throughTheLibrary = (doc) => JSON.parse(stableStringify(doc));
    const partsInOrder = (world, record) => armOf({ ...record, world }, CTX).parts.map((p) => p.id);
    const savedWorld = (record, kind = 'version') => librarySaveOf(record, kind, CTX).members.find((m) => m.role === 'set').doc;

    it.each(['version', 'draft'])('a WORLD saved as a %s keeps the order of its parts, its rooms and its start', (kind) => {
        const record = w4Record();
        const back = throughTheLibrary(savedWorld(record, kind));
        expect(Object.keys(back.parts)).toEqual(['mz', 'seed']); // ⛓ the control: the keys alone have lost it
        expect(partsInOrder(back, record)).toEqual(['seed', 'mz']);
        const rulesOf = (world) => librarySaveOf({ ...record, world }, 'version', CTX).members.find((m) => m.role === 'rules').doc;
        expect(rulesOf(back).start_regions).toEqual(rulesOf(record.world).start_regions);
        expect(Object.keys(rulesOf(back).regions['1'])).toEqual(Object.keys(rulesOf(record.world).regions['1']));
    });

    it('a WORLD from before the order was kept gets it with its first save, and a second save without an edit is the same world', () => {
        const record = w4Record();
        const { part_order: _none, ...old } = record.world;
        const held = { ...record, world: old };
        const first = savedWorld(held);
        expect(first.part_order).toEqual(Object.keys(old.parts));
        expect(held.world.part_order).toBe(undefined); // the open world is not written to
        expect(savedWorld(held)).toEqual(first);
        // ⛓ opened again from the library and saved once more: still the same world
        const again = throughTheLibrary(first);
        expect(savedWorld({ ...record, world: again }).world_id).toBe(first.world_id);
    });

    it('a draft (an edit): the stamped documents, unvalidated, and no rules', () => {
        const plan = librarySaveOf(libraryRecord({ ring: false }), 'draft', CTX);
        expect(plan).toMatchObject({ draft: true, wontPlay: null });
        expect(roles(plan)).toEqual(['set', 'overlay']);
        const world = librarySaveOf(w4Record(), 'draft', CTX);
        expect(roles(world)).toEqual(['set', 'level-set', 'region-library']);
    });

    it('a save point on a set that will not play is a won\'t-play DRAFT, never a version', () => {
        // no rules compile (the pack alone does not close)
        const open = librarySaveOf(libraryRecord({ ring: false }), 'version', CTX);
        expect(open.draft).toBe(true);
        expect(open.wontPlay).toMatch(/^no rules\.json compiles: /);
        expect(roles(open)).toEqual(['set', 'overlay']);
        // the library does not validate (two rooms with one entry_id)
        const dup = librarySaveOf(libraryRecord({ edit: (lib) => { lib.entries[1].entry_id = lib.entries[0].entry_id; } }), 'version', CTX);
        expect(dup.draft).toBe(true);
        expect(dup.wontPlay).toMatch(/^the library does not validate \(\d+ error\(s\)\): /);
        // a world whose maze part does not validate
        const bad = librarySaveOf(w4Record({ edit: (lib) => { lib.entries[1].entry_id = lib.entries[0].entry_id; } }), 'version', CTX);
        expect(bad.draft).toBe(true);
        expect(bad.wontPlay).toMatch(/^the world does not validate \(\d+ error\(s\)\): /);
        expect(roles(bad)).toEqual(['set', 'level-set', 'region-library']);
    });
});

describe('the writer over the memory backend', () => {
    const engineOver = (backend, source = SOURCE) => createLibraryEngine({ backend, schemas: SCHEMAS, source });

    it('each save point makes a numbered version; an edit makes the draft; a selection or a room opened writes nothing', async () => {
        const backend = createMemoryBackend();
        const engine = engineOver(backend);
        const record = libraryRecord();
        const answers = [];
        for (const why of SET_CHANGE_WHY) {
            const c = classifyWhy(why);
            if (c === null) continue;
            answers.push([why, await engine.save({ record, kind: c.kind, savedBecause: c.savedBecause ?? null })]);
        }
        expect(answers.map(([why, a]) => [why, a.draft, a.seq ?? null, a.savedBecause])).toEqual([
            ['op', true, null, 'draft'],
            ['report', false, 1, 'report'],
            ['close', false, 2, 'room-close'],
            ['download', false, 3, 'download'],
            ['handoff', false, 4, 'handover'],
        ]);
        expect(SET_CHANGE_WHY.filter((w) => classifyWhy(w) === null)).toEqual(['select', 'room']);
        expect(statusLineOf(answers[1][1])).toBe(`Saved: version 1 of ${record.library.name}`);
    });

    it('the rolling draft is REPLACED in place, not stacked, and a version collapses it', async () => {
        const backend = createMemoryBackend();
        const engine = engineOver(backend);
        const library = createDocumentLibrary({ backend });
        const d1 = await engine.save({ record: libraryRecord({ ring: false }), kind: 'draft' });
        const d2 = await engine.save({ record: libraryRecord(), kind: 'draft' });
        expect(d2.lineage_id).toBe(d1.lineage_id);
        const drafts = (await library.entriesOf(d1.lineage_id)).entries.filter((e) => e.draft);
        expect(drafts).toHaveLength(1);
        expect(drafts[0].members.find((m) => m.role === 'set').content_hash)
            .toBe(d2.members.find((m) => m.role === 'set').content_hash);
        await engine.save({ record: libraryRecord(), kind: 'version', savedBecause: 'report' });
        expect((await library.entriesOf(d1.lineage_id)).entries.filter((e) => e.draft)).toEqual([]);
    });

    it('an invalid world saves a DRAFT marked won\'t-play, with the reason in the status', async () => {
        const record = w4Record({ edit: (lib) => { lib.entries[1].entry_id = lib.entries[0].entry_id; } });
        const r = await engineOver(createMemoryBackend()).save({ record, kind: 'version', savedBecause: 'report' });
        expect(r).toMatchObject({ status: 'saved', draft: true });
        expect(statusLineOf(r)).toMatch(/^Draft saved \(won't play: the world does not validate /);
    });

    it('the lineage survives a reload: a fresh engine on the same library continues it from the opened version', async () => {
        const backend = createMemoryBackend();
        const v1 = await engineOver(backend).save({ record: libraryRecord(), kind: 'version', savedBecause: 'report' });
        // ⛓ the reload: a new page (a new engine, a new tab id), "Recent sets" → Open v1 → the next save point
        const again = engineOver(backend, { ...SOURCE, tab_id: 'tab-b' });
        await again.start({ lineageId: v1.lineage_id, parent: v1.entry_id });
        const v2 = await again.save({ record: libraryRecord({ edit: openOneWall }), kind: 'version', savedBecause: 'room-close' });
        expect(v2).toMatchObject({ status: 'saved', lineage_id: v1.lineage_id, seq: 2, parent: v1.entry_id });
    });

    it('a full storage answers NOT saved (no throw), keeps nothing, and the next save point saves', async () => {
        const backend = createMemoryBackend();
        const engine = engineOver(backend);
        const record = libraryRecord();
        const v1 = await engine.save({ record, kind: 'version', savedBecause: 'report' });
        const before = backend.raw('entries').size;
        const failed = await engine.save({ record, kind: 'version', savedBecause: 'download', failNext: 'QuotaExceededError' });
        expect(failed.status).toBe('failed');
        expect(statusLineOf(failed, { quota: true })).toBe('NOT saved — storage full');
        expect(backend.raw('entries').size).toBe(before);
        const v2 = await engine.save({ record, kind: 'version', savedBecause: 'download' });
        expect(v2).toMatchObject({ status: 'saved', seq: 2, lineage_id: v1.lineage_id });
    });

    it('two versions of one set: different atlas ids, under one lineage', async () => {
        const library = createDocumentLibrary({ backend: createMemoryBackend() });
        const q = createSaveQueue({ library, membersOf: (r, k) => librarySaveOf(r, k, CTX), substrate: 'maze', source: SOURCE });
        const v1 = await q.save({ record: libraryRecord(), kind: 'version', savedBecause: 'report' });
        const v2 = await q.save({ record: libraryRecord({ edit: openOneWall }), kind: 'version', savedBecause: 'room-close' });
        const atlas = (v) => v.members.find((m) => m.role === 'atlas').doc_id;
        expect(v2.lineage_id).toBe(v1.lineage_id);
        expect(atlas(v1)).not.toBe(atlas(v2));
    });
});

describe('the maze lab\'s atlas door (its own fingerprint)', () => {
    const doorRules = (record, stamp = stampAtlasIdentity) => {
        const door = mazeLabAtlasDoor({ compileRegionAtlas, stampAtlasIdentity: stamp, recordOf: () => record });
        const session = createSetSession(createMazeSetAdapter({}), record);
        const out = rulesJsonOf(session, {}, { compileRegionAtlas: door.compileRegionAtlas });
        return { id: out.rules.region_atlas['1'].atlas_id, atlas: door.atlasAtDoor(out.atlas, out.rules), derived: out.atlas };
    };

    it('the same world → the same id', () => {
        expect(doorRules(libraryRecord()).id).toBe(doorRules(libraryRecord()).id);
    });
    it('one tile changed → a different id', () => {
        expect(doorRules(libraryRecord({ edit: openOneWall })).id).not.toBe(doorRules(libraryRecord()).id);
    });
    it('the same regions with different tiles → different ids (the derived atlas alone cannot tell them apart)', () => {
        const a = doorRules(libraryRecord());
        const b = doorRules(libraryRecord({ edit: openOneWall }));
        // ⛓ MEASURED: the unstamped derivation is byte-identical (the reason the rooms are in the fingerprint)
        expect(JSON.stringify(b.derived)).toBe(JSON.stringify(a.derived));
        expect(b.atlas.regions).toEqual(a.atlas.regions);
        expect(b.id).not.toBe(a.id);
    });
    it('the stamp is `stampAtlasIdentity`\'s (injected): it is called, and its own recompute agrees', () => {
        const spy = vi.fn(stampAtlasIdentity);
        const { id, atlas } = doorRules(libraryRecord(), spy);
        expect(spy).toHaveBeenCalled();
        expect(spy.mock.calls.every(([, base]) => base === MAZE_LAB_ATLAS_BASE)).toBe(true);
        const again = stampAtlasIdentity(structuredClone(atlas), MAZE_LAB_ATLAS_BASE);
        expect(again.atlas_id).toBe(id);
        expect(atlas.provenance.content_hash).toBe(computeContentHash(atlas, { idKey: 'atlas_id' }));
    });
    it('the world arm is stamped over its parts too (a world version\'s id moves with a part\'s tile)', () => {
        const base = librarySaveOf(w4Record(), 'version', CTX).members.find((m) => m.role === 'atlas').doc.atlas_id;
        const moved = librarySaveOf(w4Record({ edit: openOneWall }), 'version', CTX).members.find((m) => m.role === 'atlas').doc.atlas_id;
        expect(moved).not.toBe(base);
    });
});

describe('no drift: the generator and presets never see the stamp', () => {
    /** Every non-test importer of the lab derivations, read NUL-safe (latin1), over frontend/ and scripts/. */
    const importersOf = (needle) => {
        const out = [];
        const walk = (dir) => {
            for (const name of readdirSync(dir)) {
                if (name === 'node_modules' || name.startsWith('.')) continue;
                const p = join(dir, name);
                const st = statSync(p);
                if (st.isDirectory()) { walk(p); continue; }
                if (!/\.(m?js|html)$/.test(name) || /\.test\.js$/.test(name)) continue;
                const src = readFileSync(p, 'latin1');
                if (new RegExp(`from\\s+['"][^'"]*${needle}\\.js['"]|import\\(\\s*['"][^'"]*${needle}\\.js`).test(src)) {
                    out.push(relative(REPO, p));
                }
            }
        };
        for (const top of ['frontend/modules', 'frontend/init-bundled.js', 'scripts']) {
            const p = join(REPO, top);
            if (statSync(p).isDirectory()) walk(p);
        }
        return out.sort();
    };
    // ⛓ F7 (lab-maze-hand-rules): `verify-hand-rules.mjs` is the lab's Full check run from the shell (the nightly's
    //   hand-rule job): a LAB reader of the export path, never a generator — and not a gate file (gateRoster pins it).
    const LAB = /^(frontend\/modules\/(mazeRoom|procgenCore|seedlingDemo)\/|scripts\/procgen\/check-maze-|scripts\/procgen\/verify-hand-rules\.mjs$|scripts\/dev\/set-map-frame-dump\.mjs$)/;

    it('`worldDerivation` (deriveWorldAtlas*, worldRulesJsonOf) and `mazeAtlasDerivation` have no importer on a generator or preset path', () => {
        for (const needle of ['worldDerivation', 'mazeAtlasDerivation']) {
            const users = importersOf(needle);
            expect(users.length, needle).toBeGreaterThan(0);
            expect(users.filter((f) => !LAB.test(f)), needle).toEqual([]);
            expect(users.filter((f) => /generate-|make-seedling-playthrough|presets\//.test(f)), needle).toEqual([]);
        }
    });
    it('the stamp lives only at the lab door: no derivation module names it', () => {
        for (const f of ['mazeRoom/mazeAtlasDerivation.js', 'procgenCore/worldDerivation.js']) {
            const src = readFileSync(join(REPO, 'frontend/modules', f), 'latin1');
            expect(src, f).not.toMatch(/stampAtlasIdentity|labAtlasDoor|maze-lab/);
        }
    });
    it('`mazeAtlasDerivation`\'s unstamped id is unchanged for every committed maze library (tile-primitives condition 2)', () => {
        const index = readJson('frontend/region-libraries/region_library_files.json').libraries;
        const ids = {};
        for (const row of index) {
            const lib = readJson(`frontend/region-libraries/${row.file ?? row.path ?? row}`);
            if (!(lib.entries ?? []).every((e) => e.substrate === 'maze')) continue;
            ids[lib.library_id] = deriveAtlasOf(setRecord(lib, emptyMazeOverlay())).atlas.atlas_id;
        }
        // ⛓ measured at origin/main 10bab178cf: the library's NAME (`game`), unstamped
        // ⛓ tile-d3-exit-pocket: the pack's exit pockets repaired → re-stamped 3dd25239 → a5a4a62d (the name is unchanged)
        expect(ids).toEqual({ 'demo-maze-pack-a5a4a62d': 'Demo Maze Pack' });
    });
});

describe('the atlas cache with maze versions (cc-23 #4)', () => {
    it('distinct ids pile up to the bound: the 9th put evicts the 1st, and the newest still draws', () => {
        const cache = createAtlasCache();
        const versions = [];
        for (let i = 0; i < cache.limit + 1; i += 1) {
            const { atlas, rules } = (() => {
                const record = libraryRecord({ edit: (lib) => { lib.entries[0].payload.tiles[1] = 0; lib.entries[0].payload.items = lib.entries[0].payload.items ?? []; lib.description = `v${i}`; } });
                const plan = librarySaveOf(record, 'version', CTX);
                const by = Object.fromEntries(plan.members.map((m) => [m.role, m.doc]));
                return { atlas: by.atlas, rules: by.rules };
            })();
            versions.push({ atlas, rules });
            putAtlases([atlas], cache);
        }
        const ids = versions.map((v) => v.atlas.atlas_id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(cache.has(ids[0])).toBe(false);
        expect(cache.ids()).toEqual(ids.slice(1));
        const newest = versions[versions.length - 1];
        expect(Object.keys(hookCtxFor(newest.rules, '1', cache).atlases ?? {})).toEqual([newest.atlas.atlas_id]);
        // ⛓ a maze atlas is ~3 KB of JSON against the header's ~120 KB note
        expect(JSON.stringify(newest.atlas).length).toBeLessThan(10_000);
    });
});

/**
 * ⛓ THE WORLD ARM'S ALL-MAZE rules.json (lab-maze-world-door-stamp). The page (`mazeLabView.downloadAllMazeRules`)
 * hands `worldAllMazeRulesJson` the maze lab's door, so the all-maze rules name `maze-lab-<8 hex>` like every other
 * door. These rows build the same call in node; the PAGE's call site is `check-maze-lab`'s claim.
 */
describe('the all-maze rules.json names the maze lab\'s atlas', () => {
    /** ⛓ The page's `allMazeProjection()`, over a W4 record (the maze part's grid; the Seedling part's own deps). */
    const allMazeProjectionOf = (record) => {
        const seedDeps = seedlingMazeProjectionDeps({
            mapDoc: { levels: roomsOfSet(record.parts.seed, parseOelLevel) }, gameConfig: {},
        });
        return {
            ...MAZE_CONDITION_DEPS,
            ...seedDeps,
            gridFor: (region) => {
                if (partOfRegion(region.region_id) !== 'mz') return seedDeps.gridFor(region);
                const entry = record.parts.mz.entries[region.map_ref];
                return entry ? mazeGridFor(entry.payload) : null;
            },
        };
    };
    /** `door`: true → the maze lab's door (the page since this slice), false → the raw compile (before it). */
    const allMaze = (record, { door = true } = {}) => {
        const arm = armOf(record, CTX);
        const d = mazeLabAtlasDoor({ compileRegionAtlas, stampAtlasIdentity, recordOf: () => record });
        const out = worldAllMazeRulesJson(arm.session, arm.deps, {
            parts: arm.parts,
            compileRegionAtlas: door ? d.compileRegionAtlas : compileRegionAtlas,
            mazeProjection: allMazeProjectionOf(record),
            gameName: 'W4 (all-maze)',
        });
        return { ...out, id: out.rules.region_atlas['1'].atlas_id, door: d, arm };
    };
    const bytesOf = (rules) => stringifyRulesJson(rules, { indent: 2 });
    const md5 = (text) => createHash('md5').update(text).digest('hex');
    /** ⛓ One floor tile of the Seedling part's room 0 made solid. */
    const solidOneSeedTile = (set) => {
        const tiles = set.rooms[0].source.record.layers.find((l) => l.name === 'tiles').tiles;
        const t = tiles.find(([x, y]) => x === 2 && y === 2);
        t[2] = 48;
    };
    const ID = new RegExp(`^${MAZE_LAB_ATLAS_BASE}-[0-9a-f]{8}$`);
    const STAMP_WARNING = 'provenance.content_hash missing — stamp with --restamp';

    it('names `maze-lab-<8 hex>`, not the world\'s id', () => {
        const out = allMaze(w4Record());
        expect(out.id).toMatch(ID);
        expect(allMaze(w4Record(), { door: false }).id).toBe('world-of-seed+mz');
    });
    it('the same world twice → the same id', () => {
        expect(allMaze(w4Record()).id).toBe(allMaze(w4Record()).id);
    });
    it('one tile changed in EITHER part → a different id', () => {
        const base = allMaze(w4Record()).id;
        expect(allMaze(w4Record({ edit: openOneWall })).id).not.toBe(base);
        expect(allMaze(w4Record({ editSet: solidOneSeedTile })).id).not.toBe(base);
    });
    it('beside the flash-default door: the same rooms fingerprint, a different atlas (the projection strips `substrate`)', () => {
        const record = w4Record();
        const all = allMaze(record);
        const flash = all.arm.bindings.adapterFns.rulesJsonOf(all.arm.session, all.arm.deps,
            { compileRegionAtlas: all.door.compileRegionAtlas });
        const allAtlas = all.door.atlasAtDoor(all.atlas, all.rules);
        const flashAtlas = all.door.atlasAtDoor(flash.atlas, flash.rules);
        expect(allAtlas.tile_space.map_source).toMatch(new RegExp(`^${MAZE_LAB_ROOMS_SOURCE}-[0-9a-f]{8}$`));
        expect(allAtlas.tile_space.map_source).toBe(flashAtlas.tile_space.map_source);
        expect(flash.rules.region_atlas['1'].atlas_id).toMatch(ID);
        expect(all.id).not.toBe(flash.rules.region_atlas['1'].atlas_id);
    });
    it('differs from the raw compile ONLY in identity fields (design-10 condition 5)', () => {
        const stamped = allMaze(w4Record());
        const raw = allMaze(w4Record(), { door: false });
        // ⛓ the rules: masked `region_atlas.*.atlas_id` only, then byte-equal
        const maskRules = (rules) => {
            const copy = structuredClone(rules);
            for (const slot of Object.values(copy.region_atlas)) slot.atlas_id = '<masked>';
            return bytesOf(copy);
        };
        expect(bytesOf(stamped.rules)).not.toBe(bytesOf(raw.rules));
        expect(maskRules(stamped.rules)).toBe(maskRules(raw.rules));
        // ⛓ the report: the stamp's own warning, by exact string, once in raw and never in stamped; the rest in order
        const count = (rep) => rep.atlas_warnings.filter((w) => w === STAMP_WARNING).length;
        expect(count(raw.report)).toBe(1);
        expect(count(stamped.report)).toBe(0);
        const maskReport = (rep) => {
            const copy = structuredClone(rep);
            copy.atlas_id = '<masked>';
            if (copy.provenance?.content_hash !== undefined) copy.provenance.content_hash = '<masked>';
            copy.atlas_warnings = copy.atlas_warnings.filter((w) => w !== STAMP_WARNING);
            return copy;
        };
        expect(maskReport(stamped.report)).toEqual(maskReport(raw.report));
        expect(maskReport(stamped.report).atlas_warnings).toEqual(maskReport(raw.report).atlas_warnings);
    });
    it('the raw-compile paths are byte-equal to before (design-10 condition 4: measured at origin/main 06ff24b174)', () => {
        // ⛓ maze-finished-promises: a finished maze room starts at its entrance now. With every start put back on the room's
        //   first floor cell the bytes are the ones from before: nothing else moved.
        const startsAsBefore = (rules) => {
            const copy = structuredClone(rules);
            let moved = 0;
            for (const s of Object.values(copy.preset_sidecars['1'])) {
                const p = s.playable_payload;
                if (s.substrate !== 'maze' || !Array.isArray(p?.tiles)) continue;
                const first = p.tiles.findIndex((t) => t !== 1);
                const cell = { x: first % p.width, y: Math.floor(first / p.width) };
                if (cell.x !== p.entrance.x || cell.y !== p.entrance.y) moved += 1;
                p.entrance = cell;
            }
            expect(moved).toBeGreaterThan(0);
            return copy;
        };
        const raw = allMaze(w4Record(), { door: false });
        expect(raw.id).toBe('world-of-seed+mz');
        // ⛓ tile-d3-exit-pocket re-pin 0998442f… → b2e8b8de…: the W4 world holds the pack's mz_cross and mz_hub, whose
        //   exit pockets the repair carved open (slot_0 / exit_0 / exit_3 no longer False_; longestShortestPath moves)
        expect(md5(bytesOf(startsAsBefore(raw.rules)))).toBe('b2e8b8de090381cfa37c0a8a20554592');
        const flash = raw.arm.bindings.adapterFns.rulesJsonOf(raw.arm.session, raw.arm.deps, { compileRegionAtlas });
        expect(flash.rules.region_atlas['1'].atlas_id).toBe('world-of-seed+mz');
        // ⛓ tile-d3-exit-pocket re-pin 0c504956… → 0414c8ad…: the same two repaired rooms, through the flash path
        expect(md5(bytesOf(startsAsBefore(flash.rules)))).toBe('0414c8ad4c80e3b6c214f293e603356b');
    });
});
