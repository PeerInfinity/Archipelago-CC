/**
 * ⛓ document library B6 — THE "LAB SETS" SECTION: a library version → its members read BY FINGERPRINT → the bundle
 * door's own intake (`intakeLibraryVersion` → `intakeBundleMembers`), into the real `atlasCache` / `levelSetCache`.
 * The library is B1's over the in-memory backend; the front is a stand-in with the section's two calls. No DOM: the
 * section is driven by its `refresh` / `load` and read by its `state()` (the in-app row drives the DOM).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createLabSetsSection } from './labSetsSection.js';
import { intakeLibraryVersion } from './presetUI.js';
import { atlasCache } from '../procgenCore/atlasCache.js';
import { levelSetCache } from '../procgenCore/levelSetCache.js';
import { createDocumentLibrary, docKey } from '../procgenCore/documentLibrary.js';
import { createMemoryBackend } from '../procgenCore/documentLibraryMemory.js';
import { stampIdentity } from '../procgenCore/contentIdentity.js';
import { emptyOverlay } from '../seedlingDemo/seedlingSetOverlay.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const readJson = (p) => JSON.parse(readFileSync(join(REPO, p), 'utf8'));

const VANILLA_SET = readJson('frontend/modules/seedlingDemo/fixtures/seedling-vanilla-set.json');
const SMALL_RULES = readJson('frontend/presets/seedling_atlas/AP_1/AP_1_rules.json');
const SMALL_ATLAS = readJson('frontend/modules/flashPanel/atlases/seedling-fixture.json');
const OVERLAY = stampIdentity({ ...emptyOverlay(), overlay_id: 'overlay-b6' }, { idKey: 'overlay_id', defaultBase: 'overlay-b6' });

function fixture() {
    let t = 1_000_000;
    let n = 0;
    const backend = createMemoryBackend();
    const lib = createDocumentLibrary({ backend, now: () => (t += 1000), randomId: () => `lin${(n += 1)}` });
    const front = { open: async () => lib, close: async () => {}, state: () => ({ dbName: 'memory' }), dbName: async () => 'memory' };
    const calls = { notes: [], displays: [] };
    const host = {
        eventBus: { publish: (event, data) => calls.notes.push({ event, data }) },
        // ⛓ what the caches hold AT the display: the atlas and the set are put BEFORE the rules are published
        displayLoadedJsonFileDetails: (doc, fileName, opts) => calls.displays.push({ doc, fileName, opts,
            cachesAtDisplay: { atlases: atlasCache.ids(), sets: levelSetCache.refs().map((r) => r.set_id) } }),
    };
    const intakes = [];
    const section = createLabSetsSection({
        front,
        intakeVersion: (v) => { intakes.push(v); return intakeLibraryVersion(host, v); },
        doc: null,
    });
    return { backend, lib, front, calls, section, intakes };
}

const versionMembers = (set = VANILLA_SET, { atlas = SMALL_ATLAS, rules = SMALL_RULES } = {}) => [
    { role: 'set', idKey: 'set_id', doc: set },
    { role: 'overlay', idKey: 'overlay_id', doc: OVERLAY },
    { role: 'rules', idKey: null, doc: rules },
    ...(atlas ? [{ role: 'atlas', idKey: 'atlas_id', doc: atlas }] : []),
];
const source = { page: 'tests/labSetsSection', tab_id: 'tab' };
const saveVersion = (lib, extra = {}) => lib.saveVersion({
    lineageId: null, parent: null, draft: false, savedBecause: 'report', substrate: 'demo', source, label: 'Demo set',
    members: versionMembers(), ...extra,
});

const snapshotCaches = () => JSON.stringify({ atlases: atlasCache.ids(), sets: levelSetCache.refs() });

beforeEach(() => { atlasCache.clear(); levelSetCache.clear(); });
afterEach(() => { atlasCache.clear(); levelSetCache.clear(); });

describe('B6: version → members (by fingerprint) → the bundle intake', () => {
    it('Load v1 puts v1\'s atlas and set and displays v1\'s rules; the notification names the version', async () => {
        const f = fixture();
        const v1 = await saveVersion(f.lib);
        await f.section.refresh();
        const st = f.section.state();
        expect(st.status).toBe('ok');
        expect(st.rows).toHaveLength(1);
        const row = st.rows[0];
        expect(row.versions.map((v) => v.seq)).toEqual([1]);
        const out = await f.section.load(row, row.versions[0]);
        expect(out.ok).toBe(true);
        expect(out.entry_id).toBe(v1.entry_id);
        expect(f.intakes).toHaveLength(1);
        expect(f.intakes[0].sourceName).toBe('Demo set v1');
        expect(f.intakes[0].docs.map((d) => d.role)).toEqual(['set', 'overlay', 'rules', 'atlas']);
        expect(atlasCache.ids()).toEqual([SMALL_ATLAS.atlas_id]);
        expect(atlasCache.get(SMALL_ATLAS.atlas_id)).toEqual(SMALL_ATLAS);
        expect(levelSetCache.refs()).toEqual([{ set_id: VANILLA_SET.set_id, content_hash: '02408e1d', holds: 0 }]);
        expect(f.calls.notes.map((n) => n.data.message)).toEqual([
            `Demo set v1: loaded the rules member; CACHED — region-atlas (\`atlas\`) as ${SMALL_ATLAS.atlas_id}, `
                + `level-set (\`set\`) as ${VANILLA_SET.set_id}; NOT loaded — overlay (\`overlay\`)`,
        ]);
        expect(f.calls.displays).toHaveLength(1);
        expect(f.calls.displays[0]).toMatchObject({ fileName: 'Demo set v1 → rules', opts: { isRules: true } });
        expect(f.calls.displays[0].doc).toEqual(SMALL_RULES);
        expect(f.calls.displays[0].cachesAtDisplay).toEqual({ atlases: [SMALL_ATLAS.atlas_id], sets: [VANILLA_SET.set_id] });
        expect(out.put).toEqual({ atlases: [SMALL_ATLAS.atlas_id], levelSets: [{ set_id: VANILLA_SET.set_id, content_hash: '02408e1d' }] });
    });

    it('two versions list newest first, and Load v1 then Load v2 each put THAT version\'s set', async () => {
        const f = fixture();
        const v1 = await saveVersion(f.lib);
        const edited = stampIdentity({ ...structuredClone(VANILLA_SET), name: 'edited' }, { idKey: 'set_id', defaultBase: 'seedling-vanilla' });
        const v2 = await saveVersion(f.lib, { lineageId: v1.lineage_id, parent: v1.entry_id, members: versionMembers(edited) });
        await f.section.refresh();
        const row = f.section.state().rows[0];
        expect(row.versions.map((v) => v.seq)).toEqual([2, 1]);
        await f.section.load(row, row.versions[1]);
        expect(levelSetCache.refs().map((r) => r.set_id)).toEqual([VANILLA_SET.set_id]);
        await f.section.load(row, row.versions[0]);
        expect(levelSetCache.refs().map((r) => r.set_id)).toEqual([VANILLA_SET.set_id, edited.set_id]);
        expect(f.intakes.map((i) => i.sourceName)).toEqual(['Demo set v1', 'Demo set v2']);
        expect(v2.seq).toBe(2);
    });
});

describe('B6: a refusal loads NOTHING — the caches are unchanged after a refused version', () => {
    async function refusedLoad(breakIt) {
        const f = fixture();
        const v1 = await saveVersion(f.lib);
        await f.section.refresh();
        const row = f.section.state().rows[0];
        breakIt(f, v1); // ⛓ after the list was read: the press is what meets the broken library
        const before = snapshotCaches();
        const out = await f.section.load(row, row.versions[0]);
        expect(out.ok).toBe(false);
        expect(snapshotCaches()).toBe(before);
        expect(f.intakes).toEqual([]);
        expect(f.calls.notes).toEqual([]);
        expect(f.calls.displays).toEqual([]);
        return out;
    }

    it('absent: a member deleted behind the list (the set, the first read: the others are still not loaded)', async () => {
        const out = await refusedLoad((f) => {
            const docs = f.backend.raw('docs');
            for (const k of [...docs.keys()]) if (docs.get(k).id_key === 'atlas_id') docs.delete(k);
        });
        expect(out.refusals).toHaveLength(1);
        expect(out.refusals[0]).toMatch(/^the atlas seedling-fixture-b656bf3b @ [0-9a-f]{8} is not in the library \(absent\)$/);
    });

    it('mismatch: the library holds that id only under another hash', async () => {
        const out = await refusedLoad((f) => {
            const docs = f.backend.raw('docs');
            for (const [k, row] of [...docs]) {
                if (row.id_key !== 'set_id') continue;
                docs.delete(k);
                const other = docKey('set_id', row.doc_id, '0badc0de');
                docs.set(other, { ...row, key: other, content_hash: '0badc0de' });
            }
        });
        expect(out.refusals).toEqual([`the library holds ${VANILLA_SET.set_id} only as 0badc0de, not 02408e1d (mismatch)`]);
    });

    it('corrupt: a stored body edited behind the library', async () => {
        const out = await refusedLoad((f) => {
            const docs = f.backend.raw('docs');
            for (const [k, row] of [...docs]) if (row.id_key === 'overlay_id') docs.set(k, { ...row, canonical: `${row.canonical} ` });
        });
        expect(out.refusals).toHaveLength(1);
        expect(out.refusals[0]).toMatch(/^the stored overlay overlay-b6-[0-9a-f]{8} @ [0-9a-f]{8} is corrupt \(corrupt\): the stored body hashes to /);
    });

    it('unavailable: the library went away between the list and the press', async () => {
        const out = await refusedLoad((f) => { f.front.open = async () => ({ status: 'unavailable', why: 'no IndexedDB here' }); });
        expect(out.refusals).toEqual(['Lab sets unavailable — no IndexedDB here.']);
    });

});

describe('B6: the intake refuses a member of no known kind BEFORE anything is put (readBundle\'s rule)', () => {
    it('a version whose rules member is not a rules document: refused by name, the caches unchanged', async () => {
        const f = fixture();
        const members = versionMembers().map((m) => (m.role === 'rules' ? { ...m, doc: { not: 'a document' } } : m));
        await saveVersion(f.lib, { members });
        await f.section.refresh();
        const row = f.section.state().rows[0];
        const before = snapshotCaches();
        const out = await f.section.load(row, row.versions[0]);
        expect(out.ok).toBe(false);
        expect(out.refusals).toEqual(['Demo set v1: its `rules` member is none of rules, level-set, overlay, region-atlas, '
            + 'region-library, world — nothing loaded']);
        expect(snapshotCaches()).toBe(before);
        expect(f.calls.notes).toEqual([]);
        expect(f.calls.displays).toEqual([]);
    });
});

describe('B6: a rules-less draft and a won\'t-play draft are LISTED and not loadable', () => {
    it('both drafts are rows, marked, Load disabled with the reason; a press loads nothing', async () => {
        const f = fixture();
        const v1 = await saveVersion(f.lib);
        const draftMembers = versionMembers().slice(0, 2);
        await f.lib.saveVersion({ lineageId: v1.lineage_id, parent: v1.entry_id, draft: true, savedBecause: 'draft',
            substrate: 'demo', source: { page: 'p', tab_id: 'tabA' }, label: 'Demo set', members: draftMembers });
        await f.lib.saveVersion({ lineageId: v1.lineage_id, parent: v1.entry_id, draft: true, savedBecause: 'draft',
            substrate: 'demo', source: { page: 'p', tab_id: 'tabB' }, label: 'Demo set', members: draftMembers,
            wontPlay: 'two rooms share a name' });
        await f.section.refresh();
        const row = f.section.state().rows[0];
        expect(row.versions.map((v) => `${v.draft ? 'draft' : `v${v.seq}`}:${v.block?.why ?? 'loadable'}`)).toEqual([
            "draft:won't play: two rooms share a name",
            'draft:a draft holds no rules (the set and its overlay only)',
            'v1:loadable',
        ]);
        const before = snapshotCaches();
        for (const v of row.versions.filter((x) => x.draft)) {
            const out = await f.section.load(row, v);
            expect(out).toMatchObject({ ok: false, refusals: [v.block.why] });
        }
        expect(snapshotCaches()).toBe(before);
        expect(f.intakes).toEqual([]);
    });
});

describe('B6: the list\'s own answers are named', () => {
    it('no library in this browser (absent) and an empty library each say so', async () => {
        const f = fixture();
        f.front.open = async () => ({ status: 'absent', why: 'nothing is saved in this browser\'s library (x)' });
        await f.section.refresh();
        expect(f.section.state()).toMatchObject({ status: 'absent', rows: [], line: 'No lab sets saved yet — nothing is saved in this browser\'s library (x).' });
        const g = fixture();
        await g.section.refresh();
        expect(g.section.state()).toMatchObject({ status: 'ok', rows: [], line: 'No lab sets saved yet (the library is empty).' });
    });
    it('an inventory that throws is a named failure, not an empty list', async () => {
        const f = fixture();
        f.front.open = async () => ({ inventory: async () => { throw new Error('boom'); } });
        await f.section.refresh();
        expect(f.section.state()).toMatchObject({ status: 'failed', line: 'Lab sets could not be read — Error: boom.' });
    });
});

describe('B7: loadEntry — the Flash panel\'s "Play it" loads ONE version by its entry id, through the same Load', () => {
    it('loads THAT entry (v1), not the lineage\'s newest (v2), through the same intake', async () => {
        const f = fixture();
        const v1 = await saveVersion(f.lib);
        const edited = stampIdentity({ ...structuredClone(VANILLA_SET), name: 'edited' }, { idKey: 'set_id', defaultBase: 'seedling-vanilla' });
        await saveVersion(f.lib, { lineageId: v1.lineage_id, parent: v1.entry_id, members: versionMembers(edited) });
        const out = await f.section.loadEntry({ lineage_id: v1.lineage_id, entry_id: v1.entry_id });
        expect(out).toMatchObject({ ok: true, entry_id: v1.entry_id, name: 'Demo set v1' });
        expect(f.intakes.map((i) => i.sourceName)).toEqual(['Demo set v1']);
        expect(levelSetCache.refs().map((r) => r.set_id)).toEqual([VANILLA_SET.set_id]);
        expect(f.section.state().lastLoad).toMatchObject({ ok: true, entry_id: v1.entry_id });
    });
    it('an entry the library does not hold: NOT loaded, by name, and nothing goes to the intake', async () => {
        const f = fixture();
        const v1 = await saveVersion(f.lib);
        const out = await f.section.loadEntry({ lineage_id: v1.lineage_id, entry_id: 'no-such-entry' });
        expect(out.ok).toBe(false);
        expect(out.refusals).toEqual([`the version no-such-entry of lab set ${v1.lineage_id} is not in the library`]);
        expect(f.intakes).toEqual([]);
    });
    it('no library (absent): the list\'s own sentence, nothing loaded', async () => {
        const f = fixture();
        f.front.open = async () => ({ status: 'absent', why: 'nothing is saved in this browser\'s library (x)' });
        const out = await f.section.loadEntry({ lineage_id: 'l', entry_id: 'e' });
        expect(out).toMatchObject({ ok: false, refusals: ['No lab sets saved yet — nothing is saved in this browser\'s library (x).'] });
        expect(f.intakes).toEqual([]);
    });
});

describe('B7: presets.loadLabVersion — the public function', () => {
    it('with no Presets panel mounted: a named refusal, not a throw', async () => {
        const { loadLabVersion, NO_PRESETS_PANEL } = await import('./presetUI.js');
        await expect(loadLabVersion({ lineage_id: 'l', entry_id: 'e' }, { ui: null })).resolves
            .toEqual({ ok: false, why: NO_PRESETS_PANEL, name: null });
    });
    it('answers {ok, why, name} from the live panel\'s section Load', async () => {
        const { loadLabVersion } = await import('./presetUI.js');
        const f = fixture();
        const v1 = await saveVersion(f.lib);
        const ui = { loadLabVersion: (ref) => f.section.loadEntry(ref) };
        await expect(loadLabVersion({ lineage_id: v1.lineage_id, entry_id: v1.entry_id }, { ui })).resolves
            .toEqual({ ok: true, why: null, name: 'Demo set v1' });
        await expect(loadLabVersion({ lineage_id: v1.lineage_id, entry_id: 'gone' }, { ui })).resolves
            .toEqual({ ok: false, why: `the version gone of lab set ${v1.lineage_id} is not in the library`, name: null });
        const thrower = { loadLabVersion: async () => { throw new Error('boom'); } };
        await expect(loadLabVersion({}, { ui: thrower })).resolves.toEqual({ ok: false, why: 'boom', name: null });
    });
});

/**
 * ⛓⛓ F3 (lab-edit-version-lineage, ⚖ the maintainer 2026-12-03 "Versions, then maze fix") — **WHICH LAB SETS VERSION IS
 * PLAYING**: a Lab sets Load records `{lineage_id, entry_id}` beside the very rules object it handed over, and
 * `labOriginOf` answers only for that object and that version's set. Any other load is another object, or (a bundle)
 * clears the record outright. MUTANTS: the clear in `intakeBundleMembers` removed AND the identity check removed (a
 * bundle's Edit ▸ continues the old lineage) reds the bundle row; dropping `origin` in the section reds the first two.
 */
describe('F3: a Lab sets Load records the version it loaded; any other load is not that version', () => {
    const setRef = { set_id: VANILLA_SET.set_id, content_hash: '02408e1d' };

    it('Load v1: the section passes the origin, and labOriginOf names v1 for THOSE rules and that set', async () => {
        const { labOriginOf } = await import('./presetUI.js');
        const f = fixture();
        const v1 = await saveVersion(f.lib);
        await f.section.refresh();
        const row = f.section.state().rows[0];
        await f.section.load(row, row.versions[0]);
        expect(f.intakes[0].origin).toEqual({ lineage_id: v1.lineage_id, entry_id: v1.entry_id });
        const rules = f.calls.displays[0].doc;
        expect(labOriginOf({ ...setRef, rules })).toEqual({ origin: { lineage_id: v1.lineage_id, entry_id: v1.entry_id }, why: null });
    });

    it('the Play it press (loadEntry v2) records v2; v1\'s rules object no longer answers', async () => {
        const { labOriginOf } = await import('./presetUI.js');
        const f = fixture();
        const v1 = await saveVersion(f.lib);
        const edited = stampIdentity({ ...structuredClone(VANILLA_SET), name: 'edited' }, { idKey: 'set_id', defaultBase: 'seedling-vanilla' });
        const v2 = await saveVersion(f.lib, { lineageId: v1.lineage_id, parent: v1.entry_id, members: versionMembers(edited) });
        await f.section.loadEntry({ lineage_id: v1.lineage_id, entry_id: v1.entry_id });
        const rulesV1 = f.calls.displays[0].doc;
        const out = await f.section.loadEntry({ lineage_id: v1.lineage_id, entry_id: v2.entry_id });
        expect(out.ok).toBe(true);
        const rulesV2 = f.calls.displays[1].doc;
        const editedRef = out.put.levelSets[0];
        expect(editedRef.set_id).toBe(edited.set_id);
        expect(labOriginOf({ ...editedRef, rules: rulesV2 })).toEqual({ origin: { lineage_id: v1.lineage_id, entry_id: v2.entry_id }, why: null });
        expect(labOriginOf({ ...setRef, rules: rulesV1 })).toEqual({ origin: null, why: 'another load has replaced the Lab sets version' });
    });

    it('a preset or the original game (another rules object, the same content and the same set) is not from Lab sets', async () => {
        const { labOriginOf } = await import('./presetUI.js');
        const f = fixture();
        await saveVersion(f.lib);
        await f.section.refresh();
        const row = f.section.state().rows[0];
        await f.section.load(row, row.versions[0]);
        const sameContent = structuredClone(f.calls.displays[0].doc);
        expect(labOriginOf({ ...setRef, rules: sameContent })).toEqual({ origin: null, why: 'another load has replaced the Lab sets version' });
        expect(labOriginOf({ ...setRef })).toMatchObject({ origin: null });
    });

    it('a bundle load clears the record, even for the Lab sets load\'s own rules object', async () => {
        const { labOriginOf, intakeBundleMembers } = await import('./presetUI.js');
        const f = fixture();
        await saveVersion(f.lib);
        await f.section.refresh();
        const row = f.section.state().rows[0];
        await f.section.load(row, row.versions[0]);
        const rules = f.calls.displays[0].doc;
        // the bundle door's intake (the zip branch's call), carrying THE SAME rules object and the same set
        intakeBundleMembers({ eventBus: { publish() {} }, displayLoadedJsonFileDetails() {} },
            { members: [{ kind: 'rules', name: 'rules.json', doc: rules }, { kind: 'level-set', name: 'level-set.json', doc: VANILLA_SET }],
                sourceName: 'same.zip' });
        expect(labOriginOf({ ...setRef, rules })).toEqual({ origin: null, why: 'the game was not loaded from Lab sets' });
    });

    it('a set that is not the version\'s set is not continued; no levelSets never throws', async () => {
        const { labOriginOf, intakeLibraryVersion } = await import('./presetUI.js');
        const f = fixture();
        await saveVersion(f.lib);
        await f.section.refresh();
        const row = f.section.state().rows[0];
        await f.section.load(row, row.versions[0]);
        const rules = f.calls.displays[0].doc;
        expect(labOriginOf({ set_id: VANILLA_SET.set_id, content_hash: 'deadbeef', rules }))
            .toEqual({ origin: null, why: `the set being played (${VANILLA_SET.set_id}) is not that Lab sets version's set` });
        // a rules-only version: recorded with no level sets, and asking never throws
        const host = { eventBus: { publish() {} }, displayLoadedJsonFileDetails() {} };
        const only = { role: 'rules', doc: structuredClone(SMALL_RULES) };
        intakeLibraryVersion(host, { docs: [only], sourceName: 'rules only', origin: { lineage_id: 'L', entry_id: 'E' } });
        expect(labOriginOf({ ...setRef, rules: only.doc })).toMatchObject({ origin: null });
        expect(() => labOriginOf()).not.toThrow();
        expect(labOriginOf()).toMatchObject({ origin: null });
    });
    it('the record holds the rules only WEAKLY and the set refs as copies; a collected rules object answers "replaced"', async () => {
        const { labOriginOf, intakeLibraryVersion } = await import('./presetUI.js');
        const Real = globalThis.WeakRef;
        const made = [];
        class SpyRef { constructor(t) { this.t = t; this.gone = false; made.push(this); } deref() { return this.gone ? undefined : this.t; } }
        globalThis.WeakRef = SpyRef;
        try {
            const host = { eventBus: { publish() {} }, displayLoadedJsonFileDetails() {} };
            const rules = structuredClone(SMALL_RULES);
            const set = structuredClone(VANILLA_SET);
            const put = intakeLibraryVersion(host, { docs: [{ role: 'rules', doc: rules }, { role: 'set', doc: set }],
                sourceName: 'weak', origin: { lineage_id: 'L', entry_id: 'E' } });
            expect(made.map((r) => r.t)).toEqual([rules]);
            const ref = put.levelSets[0];
            expect(Object.keys(ref).sort()).toEqual(['content_hash', 'set_id']);
            expect(labOriginOf({ ...ref, rules })).toEqual({ origin: { lineage_id: 'L', entry_id: 'E' }, why: null });
            made[0].gone = true; // what a collection looks like to the record
            expect(labOriginOf({ ...ref, rules })).toEqual({ origin: null, why: 'another load has replaced the Lab sets version' });
        } finally { globalThis.WeakRef = Real; }
    });
});
