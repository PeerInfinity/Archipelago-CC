/**
 * mazeOpenLibrary — a set with a room that has no exit opens again in the maze lab (⚖ the maintainer 2026-12-20), and nowhere
 * else: every other reader of a region library refuses it as before, and an opened one can't leave the lab.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createEditSession } from '../procgenCore/editCore.js';
import { loadAtlasSchema, loadRulesSchema } from '../procgenCore/jsonSchemaFiles.js';
import { reportOver } from '../procgenCore/setEditorCore.js';
import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { validateRegionAtlas } from '../procgenPipeline/regionAtlasValidator.js';
import { loadServedLibrary, parseRegionLibrary, resolveLibrarySelection } from '../procgenPipeline/regionLibraryLoader.js';
import { stampLibraryIdentity } from '../procgenPipeline/regionLibraryValidator.js';
import { emptyMazeOverlay } from './mazeAtlasDerivation.js';
import { mazeEditAdapter } from './mazeEditAdapter.js';
import { armOf, librarySaveOf, membersContextOf } from './mazeLibraryMembers.js';
import { labLoadRefusal } from './mazeLoadedRoomDoor.js';
import { parseForOpen } from './mazeOpenLibrary.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';
import {
    blankMazeRoomPayload, closeRoomSession, createMazeSetAdapter, createSetSession, downloadLibrary, setRecord, validateForDownload,
} from './mazeSetAdapter.js';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const PACK = () => JSON.parse(readFileSync(join(ROOT, 'frontend/region-libraries/demo-maze-pack.json'), 'utf8'));
const CTX = membersContextOf({ rulesSchema: loadRulesSchema(), atlasSchema: loadAtlasSchema() });
const REFUSED = 'entries[4].exit_sides must be a non-empty array';
const sessionOver = (library, overlay = emptyMazeOverlay()) => createSetSession(createMazeSetAdapter({ rulesSchema: CTX.rulesSchema }), setRecord(library, overlay));

/** The demo pack after ADD ROOM, and the draft the lab files for it. */
function draft() {
    const session = sessionOver(PACK());
    const added = session.apply({ op: 'add-room', payload: blankMazeRoomPayload({ width: 6, height: 6 }) });
    expect(added.ok, added.description).toBe(true);
    const plan = librarySaveOf(session.record(), 'draft', CTX);
    return plan.members.find((m) => m.role === 'set').doc;
}
const edited = (edit) => { const lib = draft(); edit(lib.entries[4], lib); return stampLibraryIdentity(lib); };
const open = (lib, options) => parseForOpen(JSON.stringify(lib), options);

describe('the maze lab opens a set with a room that has no exit', () => {
    it('the draft ADD ROOM left opens, with the room as it was', () => {
        const lib = draft();
        const res = open(lib);
        expect(res.errors).toEqual([]);
        expect(res.library).toEqual(lib);
        expect(sessionOver(res.library).record().library.entries[4].exit_sides).toEqual([]);
    });

    it('only an EMPTY list is let through, and only that error', () => {
        for (const wrong of [undefined, null, 'N', {}]) {
            expect(open(edited((e) => { if (wrong === undefined) delete e.exit_sides; else e.exit_sides = wrong; })).errors).toEqual([REFUSED]);
        }
        expect(open(edited((e) => { e.exit_sides = ['Z']; })).errors).toEqual(['entries[4].exit_sides[0] must be one of N/E/S/W, got "Z"']);
        expect(open(edited((e) => { delete e.payload; })).errors).toEqual([expect.stringMatching(/entries\[4\]\.payload must be/)]);
        const stale = draft();
        stale.entries[4].name = 'edited by hand';
        expect(open(stale).errors).toEqual([expect.stringMatching(/content_hash/)]);
    });

    it('a document from a HOST is refused as before', () => {
        expect(open(draft(), { fromHost: true }).errors).toEqual([REFUSED]);
        expect(open(PACK(), { fromHost: true }).ok).toBe(true);
    });

    it('opened, given an exit in its room editor and closed: every reader takes it', () => {
        const set = sessionOver(open(draft()).library);
        const room = createEditSession(mazeEditAdapter, deserializeMazeWorld(set.record().library.entries[4].payload));
        const placed = room.apply({ op: 'setExit', x: 5, y: 3, exit_id: null });
        expect(placed.ok, placed.description).toBe(true);
        expect(closeRoomSession(set, room, 4).ok).toBe(true);
        const { library } = downloadLibrary(set);
        expect(library.entries[4]).toMatchObject({ exit_sides: [], interior_exits: 1 }); // the exit tool places inner exits
        expect(parseRegionLibrary(JSON.stringify(library)).errors).toEqual([]);
        expect(open(library).ok).toBe(true);
    });
});

describe('every other reader refuses it as before', () => {
    const lib = draft();

    it('`parseRegionLibrary` by default (the pipeline\'s file button, `?library=`, the editable copy)', () => {
        expect(parseRegionLibrary(JSON.stringify(lib)).errors).toEqual([REFUSED]);
        expect(parseRegionLibrary(JSON.stringify(lib), { restamp: true }).errors).toEqual([REFUSED]);
    });

    it('`loadServedLibrary` (a served pack) and `resolveLibrarySelection` (the pipeline\'s and APWorld Editor\'s selection)', async () => {
        const fetchImpl = async () => ({ ok: true, text: async () => JSON.stringify(lib) });
        expect((await loadServedLibrary(fetchImpl, 'x.json')).errors).toEqual([REFUSED]);
        const { resolved, errors } = await resolveLibrarySelection([{ source: 'served', file: 'x.json', count: 1 }, { source: 'adhoc', doc: lib, count: 1 }], { fetchImpl });
        expect(resolved).toEqual([]);
        expect(errors).toEqual([`served library 'x.json': ${REFUSED}`, `ad-hoc library '${lib.library_id}': ${REFUSED}`]);
    });

    it('the Maze Room panel\'s door', () => {
        expect(labLoadRefusal(lib, 'r')).toContain(REFUSED);
    });

    it('the command line', () => {
        const dir = mkdtempSync(join(tmpdir(), 'no-exit-'));
        try {
            const file = join(dir, 'lib.json');
            writeFileSync(file, JSON.stringify(lib));
            let failed = null;
            try {
                execFileSync(process.execPath, [join(ROOT, 'scripts/procgen/region-library-validate.mjs'), file], { stdio: 'pipe', encoding: 'utf8' });
            } catch (e) { failed = e; }
            expect(failed?.status).toBe(1);
            expect(failed.stderr).toContain(`ERROR: ${REFUSED}`);
        } finally { rmSync(dir, { recursive: true }); }
    }, 60_000);
});

describe('opened again, it still can\'t leave the lab', () => {
    const session = sessionOver(open(draft()).library);

    it('the downloads and REPORT refuse it', () => {
        expect(validateForDownload(session).errors).toEqual([REFUSED]);
        expect(() => downloadLibrary(session)).toThrow(REFUSED);
        const arm = armOf(session.record(), CTX);
        const report = reportOver({
            session: arm.session, deps: arm.deps, adapterFns: arm.bindings.adapterFns, document: arm.bindings.document,
            ruleKeys: arm.bindings.ruleKeys, compileRegionAtlas, validateRegionAtlas, atlasSchema: CTX.atlasSchema,
        });
        expect(report.download.rules.allowed).toBe(false);
        expect(report.rules ?? null).toBe(null);
        expect(report.rows.some((r) => r.severity === 'error' && r.text.includes(REFUSED))).toBe(true);
    });

    it('a save point files a draft that says why, never a version another panel offers; read back by a panel it is refused', () => {
        const plan = librarySaveOf(session.record(), 'version', CTX);
        expect(plan.draft).toBe(true);
        expect(plan.wontPlay).toContain(REFUSED);
        const doc = plan.members.find((m) => m.role === 'set').doc;
        expect(parseRegionLibrary(JSON.stringify(doc)).errors).toEqual([REFUSED]);
        expect(open(doc, { fromHost: true }).errors).toEqual([REFUSED]);
    });
});
