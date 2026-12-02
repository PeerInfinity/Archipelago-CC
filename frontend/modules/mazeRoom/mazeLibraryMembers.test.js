/**
 * mazeLibraryMembers — the maze lab's library writer (document library B4, lab-maze-library-writer).
 *
 * What one save of the maze lab's SET arm holds (`librarySaveOf`), through the shared save queue and engine
 * (`seedlingDemo/labLibraryEngine.js`) over the memory backend; the maze lab's atlas door
 * (`mazeSetLab.mazeLabAtlasDoor`, `labAtlasDoor` with the maze's arguments); the census that the derivations have
 * no caller on a generator or preset path; the atlas cache bound with maze ids (cc-23 #4).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { classifyDocument } from '../presets/documentBundle.js';
import { createAtlasCache, hookCtxFor, putAtlases } from '../procgenCore/atlasCache.js';
import { computeContentHash } from '../procgenCore/contentIdentity.js';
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
import { MAZE_LAB_ATLAS_BASE, MAZE_LAB_ROOMS_SOURCE, mazeLabAtlasDoor } from './mazeSetLab.js';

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
const w4Record = ({ edit = null } = {}) => {
    const set = buildLevelSet([0, 1].map((level) => emptyLevel({ level })), { setId: 'w4-world', link: true }).set;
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
    const LAB = /^(frontend\/modules\/(mazeRoom|procgenCore|seedlingDemo)\/|scripts\/procgen\/check-maze-|scripts\/dev\/set-map-frame-dump\.mjs$)/;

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
        expect(ids).toEqual({ 'demo-maze-pack-3dd25239': 'Demo Maze Pack' });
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
