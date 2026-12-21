/**
 * ⛓⛓ B7 — **EDIT ▸ CLOSE → "saved as version N — Play it"** (⚖ the maintainer 2026-12-02 "Just the 'Play it' button"). Driven
 * on a bare panel (`flashPanelHeldSet.test.js`'s pattern). The library is the LAB'S OWN WRITER (`watchLibraryEngine`,
 * the B3 member builder) over the memory backend, so "the version this close saved" is found exactly as the app
 * finds it: by the content hash of the lab's ONE stamp (`stampedSetOf`) against the set member the writer filed.
 * The press is a stand-in for `presets.loadLabVersion` (its own rows: `presets/labSetsSection.test.js`).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const state = { payload: null, staticData: null };
vi.mock('../stateManager/index.js', async (importOriginal) => ({
    ...(await importOriginal()),
    getLastRawJsonData: () => state.payload,
    stateManagerProxySingleton: { getStaticData: () => state.staticData },
}));

const { FlashPanelUI } = await import('./flashPanelUI.js');
const closeVersion = await import('../procgenCore/labCloseVersion.js');
const { createDocumentLibrary } = await import('../procgenCore/documentLibrary.js');
const { createMemoryBackend } = await import('../procgenCore/documentLibraryMemory.js');
const { loadAtlasSchema, loadRulesSchema } = await import('../procgenCore/jsonSchemaFiles.js');
const { levelSetCache } = await import('../procgenCore/levelSetCache.js');
const { putLevelSets } = await import('../procgenCore/levelSetReference.js');
const { buildLevelSet } = await import('../seedlingDemo/levelSetExporter.js');
const { emptyLevel } = await import('../seedlingDemo/procgenLevel.js');
const { emptyOverlay } = await import('../seedlingDemo/seedlingSetOverlay.js');
const { setRecord, stampedSetOf } = await import('../seedlingDemo/seedlingSetAdapter.js');
const { createLibraryEngine } = await import('../seedlingDemo/watchLibraryEngine.js');

const SOURCE = Object.freeze({ page: 'seedlingDemo/watch.html', tab_id: 'tab-lab' });
const ZERO = Object.freeze([0, 0, 0, 0, 0, 0]);

/** A small set as the lab holds it, and the same set with one tile changed in room 1 (the reader's edit). */
const baseSet = () => buildLevelSet(Array.from({ length: 3 }, (_, level) => emptyLevel({ level })),
    { setId: 'play-it-test', link: true }).set;
const PLAYING = stampedSetOf(setRecord(baseSet(), emptyOverlay()));
const REF = () => ({ set_id: PLAYING.set_id, content_hash: PLAYING.provenance.content_hash });
function editedRecord(tile = 1) {
    const set = structuredClone(PLAYING);
    const tiles = set.rooms[1].source.record.layers[0].tiles; // [x, y, tile, flags] — one tile changed
    tiles[0] = [tiles[0][0], tiles[0][1], tiles[0][2] + tile, tiles[0][3]];
    return setRecord(set, emptyOverlay());
}

function world() {
    const backend = createMemoryBackend();
    const engine = createLibraryEngine({ backend, schemas: { rulesSchema: loadRulesSchema(), atlasSchema: loadAtlasSchema() }, source: SOURCE });
    const lib = createDocumentLibrary({ backend });
    const reads = { n: 0 };
    const counted = new Proxy(lib, { get: (t, k) => (k === 'inventory' ? (...a) => { reads.n += 1; return t.inventory(...a); } : t[k]) });
    return { backend, engine, lib, counted, reads };
}

/** Timers the row steps by hand: `pending()` is what the look-up has armed. */
function handTimers() {
    let id = 0;
    const armed = new Map();
    return {
        setTimeout: (fn) => { id += 1; armed.set(id, fn); return id; },
        clearTimeout: (h) => { armed.delete(h); },
        pending: () => armed.size,
        async fireAll() {
            for (let i = 0; i < 50 && armed.size; i += 1) {
                const [[h, fn]] = armed;
                armed.delete(h);
                fn();
                await new Promise((r) => setTimeout(r, 0));
            }
        },
    };
}

function barePanel({ library, loader = vi.fn(async () => ({ ok: true, why: null, name: 'Seedling v1' })), timers = null } = {}) {
    const panel = Object.create(FlashPanelUI.prototype);
    const logs = [];
    const line = { text: null, button: false, disabled: false };
    Object.assign(panel, {
        _panelLog: (m) => logs.push(m),
        editRoomButton: { style: { display: 'none' } },
        adapter: { bot: (name) => (name === 'botStatus' ? JSON.stringify({ level: 1 }) : null) },
        _levelSetLibrary: async () => library,
        _levelSetHolder: () => ({ hold: (ref) => ({ ref, state: () => ({ front: 'held', library: 'pending' }), release: async () => {}, ready: Promise.resolve() }) }),
        _playItModules: async () => ({ closeVersion, stampedSetOf }),
        _playItLoader: () => loader,
        _playItDelays: ZERO,
        _apLoadKey: 'load-1',
    });
    if (timers) panel._playItTimers = timers;
    panel._showPlayIt = (text, { button = false, disabled = false } = {}) => Object.assign(line, { text, button, disabled });
    panel._setHeldSetEdit(REF());
    return { panel, logs, line, loader };
}

afterEach(() => { levelSetCache.clear(); });

describe('B7 — the offer: "saved as version N — Play it"', () => {
    it('Edit ▸ → the lab closes → the room-close version is OFFERED with its N, and NOTHING is loaded', async () => {
        const w = world();
        putLevelSets([PLAYING]);
        const { panel, line, loader, logs } = barePanel({ library: w.counted });
        let onSave = null;
        const answer = await panel._editHeldSetRoom({ open: async (_s, session) => { onSave = session.onSave; return { ok: true, isOpen: () => false, raise() {}, close() {} }; } });
        expect(answer.ok).toBe(true);
        const record = editedRecord();
        const saved = await w.engine.save({ record, kind: 'version', savedBecause: 'room-close' });
        expect(saved).toMatchObject({ status: 'saved', seq: 1 });
        // ⛓ the pin under the design: the writer's set member IS the lab stamp's hash
        expect(saved.members.find((m) => m.role === 'set').content_hash).toBe(stampedSetOf(record).provenance.content_hash);
        const out = await onSave(record);
        expect(out).toMatchObject({ status: 'offered', found: { entry_id: saved.entry_id, seq: 1, lineage_id: saved.lineage_id } });
        expect(line).toMatchObject({ button: true, text: expect.stringMatching(/^Edit ▸ the lab closed room 1 of play-it-test.*: saved as version 1 of ".*" —$/) });
        expect(logs.at(-1)).toMatch(/saved as version 1 of .* — press Play it beside Edit ▸ to play it\.$/);
        expect(loader).not.toHaveBeenCalled(); // ⛔ never an automatic load
    });

    it('the press loads EXACTLY the offered version (by entry id), even when a newer version of the set exists', async () => {
        const w = world();
        const { panel, line, loader } = barePanel({ library: w.counted });
        const since = Date.now();
        const record = editedRecord();
        const v1 = await w.engine.save({ record, kind: 'version', savedBecause: 'room-close' });
        const v2 = await w.engine.save({ record: editedRecord(2), kind: 'version', savedBecause: 'report' });
        expect(v2).toMatchObject({ seq: 2, lineage_id: v1.lineage_id });
        await panel._offerEditedVersion({ record, room: 1, ref: REF(), loadKey: 'load-1', since });
        const r = await panel._playEditedVersion();
        expect(r).toEqual({ ok: true, why: null });
        expect(loader).toHaveBeenCalledTimes(1);
        expect(loader).toHaveBeenCalledWith({ lineage_id: v1.lineage_id, entry_id: v1.entry_id });
        expect(line.text).toBe('Loaded Seedling v1.');
    });

    it('the version lands AFTER the close (the lab\'s worker): the look-up reads again until it is there', async () => {
        const w = world();
        let answers = 0;
        const empty = { inventory: async () => ({ status: 'ok', lineages: [] }) };
        const { panel, line } = barePanel({ library: w.lib });
        // read 1: no database yet; read 2: an empty library; read 3: the version is there
        panel._levelSetLibrary = async () => { answers += 1; return [{ status: 'absent', why: 'no db yet' }, empty][answers - 1] ?? w.lib; };
        const since = Date.now();
        const record = editedRecord();
        const saved = await w.engine.save({ record, kind: 'version', savedBecause: 'room-close' });
        const out = await panel._offerEditedVersion({ record, room: 1, ref: REF(), loadKey: 'load-1', since });
        expect(out).toMatchObject({ status: 'offered', found: { entry_id: saved.entry_id } });
        expect(answers).toBe(3);
        expect(line.button).toBe(true);
    });
});

describe('B7 — no offer, and each time it SAYS why (never a silent no-op, never another version)', () => {
    it('stale at onSave (another load moved the mount key): the stale line, no library read at all', async () => {
        const w = world();
        const { panel, line, loader } = barePanel({ library: w.counted });
        panel._apLoadKey = 'load-2';
        const out = await panel._offerEditedVersion({ record: editedRecord(), room: 1, ref: REF(), loadKey: 'load-1', since: 0 });
        expect(out.status).toBe('stale');
        expect(w.reads.n).toBe(0);
        expect(line).toMatchObject({ button: false, text: expect.stringMatching(/NOT offered — another load replaced this game/) });
        expect(loader).not.toHaveBeenCalled();
    });

    it('stale at the press: refused by name, nothing loaded', async () => {
        const w = world();
        const { panel, line, loader } = barePanel({ library: w.counted });
        const since = Date.now();
        const record = editedRecord();
        await w.engine.save({ record, kind: 'version', savedBecause: 'room-close' });
        expect((await panel._offerEditedVersion({ record, room: 1, ref: REF(), loadKey: 'load-1', since })).status).toBe('offered');
        panel._apLoadKey = 'load-2';
        const r = await panel._playEditedVersion();
        expect(r.ok).toBe(false);
        expect(loader).not.toHaveBeenCalled();
        expect(line.text).toBe('NOT loaded — another load replaced this game since this version was offered');
    });

    it('an older version of the SAME content (saved before the hand-over) is not offered', async () => {
        const w = world();
        const record = editedRecord();
        await w.engine.save({ record, kind: 'version', savedBecause: 'room-close' });
        const { panel, line } = barePanel({ library: w.counted });
        const out = await panel._offerEditedVersion({ record, room: 1, ref: REF(), loadKey: 'load-1', since: Date.now() + 60_000 });
        expect(out.status).toBe('not-found');
        expect(line).toMatchObject({ button: false, text: expect.stringMatching(/NOT offered — saved, but its version isn't in the library yet \(looked for 0 s\): open Presets ▸ Lab sets/) });
    });

    it('nothing saved (storage full in the lab): after the whole look-up, the named line and no button', async () => {
        const w = world();
        const { panel, line, loader } = barePanel({ library: w.counted });
        const out = await panel._offerEditedVersion({ record: editedRecord(), room: 1, ref: REF(), loadKey: 'load-1', since: Date.now() });
        expect(out.status).toBe('not-found');
        expect(w.reads.n).toBe(6);
        expect(line.button).toBe(false);
        expect(loader).not.toHaveBeenCalled();
    });

    it('the close saved only a WON\'T-PLAY draft: said with its reason, no button', async () => {
        const w = world();
        const { panel, line, loader } = barePanel({ library: w.counted });
        const since = Date.now();
        const record = editedRecord();
        const bad = setRecord({ ...record.set, rooms: record.set.rooms.map((r) => ({ ...r, name: 'same' })) }, record.overlay);
        const saved = await w.engine.save({ record: bad, kind: 'version', savedBecause: 'room-close' });
        expect(saved).toMatchObject({ status: 'saved', draft: true });
        const out = await panel._offerEditedVersion({ record: bad, room: 1, ref: REF(), loadKey: 'load-1', since });
        expect(out.status).toBe('wont-play');
        expect(line).toMatchObject({ button: false, text: expect.stringMatching(/NOT offered — the lab saved this edit only as a draft that won't play: /) });
        expect(loader).not.toHaveBeenCalled();
    });

    it('the library unavailable: named, no button', async () => {
        const { panel, line } = barePanel({ library: { status: 'unavailable', why: 'blocked by the browser' } });
        const out = await panel._offerEditedVersion({ record: editedRecord(), room: 1, ref: REF(), loadKey: 'load-1', since: 0 });
        expect(out.status).toBe('unavailable');
        expect(line).toMatchObject({ button: false, text: expect.stringMatching(/NOT offered — the library is unavailable \(blocked by the browser\)/) });
    });

    it('the Presets module absent at the press: NOT loaded, by name', async () => {
        const w = world();
        const { panel, line } = barePanel({ library: w.counted, loader: null });
        const since = Date.now();
        const record = editedRecord();
        await w.engine.save({ record, kind: 'version', savedBecause: 'room-close' });
        await panel._offerEditedVersion({ record, room: 1, ref: REF(), loadKey: 'load-1', since });
        expect(await panel._playEditedVersion()).toMatchObject({ ok: false });
        expect(line.text).toMatch(/^NOT loaded — the Presets module is not loaded/);
    });
});

/** leave-lab-without-close (⚖ the maintainer 2026-12-20): the Flash panel's own side of an opening, through its real handler. */
describe('Edit ▸: a room that is not saved', () => {
    const setup = async () => {
        putLevelSets([PLAYING]);
        const rig = barePanel({ library: world().counted });
        const doors = [];
        let answer = null;
        const open = async (_s, session) => {
            const door = { session, isOpen: () => door.up, up: true, raised: 0, raise() { door.raised += 1; }, closed: 0, close() { door.closed += 1; door.up = false; } };
            if (answer) return answer;
            doors.push(door);
            return Object.assign(door, { ok: true });
        };
        const press = () => rig.panel._editHeldSetRoom({ open });
        expect((await press()).ok).toBe(true);
        return { ...rig, doors, press, refuse: (a) => { answer = a; } };
    };
    const LEFT = '"room 1" was left without CLOSE, so nothing was saved.';

    it('left without CLOSE: the sentence, no offer, nothing loaded, and Edit ▸ opens again', async () => {
        const r = await setup();
        r.doors[0].up = false;
        r.doors[0].session.onLeft();
        expect(r.line).toMatchObject({ text: LEFT, button: false });
        expect(r.loader).not.toHaveBeenCalled();
        expect((await r.press()).ok).toBe(true);
        expect(r.doors).toHaveLength(2);
        expect(r.line.text).not.toBe(LEFT);
    });

    it('another game while the room is open: the sentence now, and the room is released; no room open: no sentence', async () => {
        const r = await setup();
        r.panel._setHeldSetEdit(REF()); // the same game again changes nothing
        expect(r.doors[0].closed).toBe(0);
        r.panel._setHeldSetEdit({ set_id: 'another', content_hash: 'h2' });
        expect(r.doors[0].closed).toBe(1);
        expect(r.line.text).toBe(LEFT);
        r.line.text = null;
        r.panel._setHeldSetEdit(null);
        expect(r.line.text).toBe(null);
    });

    it('the same room again, still open: nothing is sent, the lab comes to the front, the same answer', async () => {
        const r = await setup();
        const said = r.logs.at(-1);
        expect((await r.press()).ok).toBe(true);
        expect(r.doors).toHaveLength(1);
        expect(r.doors[0].raised).toBe(1);
        expect(r.logs.at(-1)).toBe(said);
    });

    it('another room is open in the lab: refused with the sentence, and the first room is not given up', async () => {
        const r = await setup();
        r.panel.adapter.bot = () => JSON.stringify({ level: 0 });
        r.refuse({ ok: false, refused: 'room-open', page: 'seedling', why: 'x' });
        const text = '"room 0" was not opened, because another room is still open in the Seedling lab. CLOSE that one first.';
        expect(await r.press()).toMatchObject({ ok: false, why: text });
        expect(r.line.text).toBe(text);
        expect(r.doors[0].closed).toBe(0);
    });

    it.each([
        ['unsaved-work', '"room 1" was not opened: the Seedling lab still holds unsaved work. The lab\'s status line says more.'],
        ['document', '"room 1" was not opened: the Seedling lab could not open it. The lab\'s status line says more.'],
        ['room', '"room 1" was not opened: the Seedling lab could not open it. The lab\'s status line says more.'],
    ])('the lab did not take it (%s)', async (why, text) => {
        const r = await setup();
        r.doors[0].session.onRefused(why, 'seedling');
        expect(r.line.text).toBe(text);
    });
});

describe('B7 — ONE look-up per Edit ▸, ended by another set, a new Edit ▸ or a teardown', () => {
    it('another set held: the pending timer is cleared, the chain ends at once, no further read', async () => {
        const w = world();
        const timers = handTimers();
        const { panel, line } = barePanel({ library: w.counted, timers });
        panel._playItDelays = [250, 500];
        const pending = panel._offerEditedVersion({ record: editedRecord(), room: 1, ref: REF(), loadKey: 'load-1', since: Date.now() });
        await vi.waitFor(() => expect(timers.pending()).toBe(1));
        panel._setHeldSetEdit({ set_id: 'another', content_hash: 'h2' });
        expect(timers.pending()).toBe(0);
        await expect(pending).resolves.toEqual({ status: 'cancelled' });
        expect(w.reads.n).toBe(0);
        expect(line.text).toBe(null);
    });

    it('a new Edit ▸ (and a teardown) end the previous chain the same way', async () => {
        const w = world();
        const timers = handTimers();
        const { panel } = barePanel({ library: w.counted, timers });
        panel._playItDelays = [250];
        const first = panel._offerEditedVersion({ record: editedRecord(), room: 1, ref: REF(), loadKey: 'load-1', since: 0 });
        await vi.waitFor(() => expect(timers.pending()).toBe(1));
        putLevelSets([PLAYING]);
        await panel._editHeldSetRoom({ open: async () => ({ ok: true, isOpen: () => false, raise() {}, close() {} }) });
        expect(timers.pending()).toBe(0);
        await expect(first).resolves.toEqual({ status: 'cancelled' });
        const second = panel._offerEditedVersion({ record: editedRecord(), room: 1, ref: REF(), loadKey: 'load-1', since: 0 });
        await vi.waitFor(() => expect(timers.pending()).toBe(1));
        panel._setHeldSetEdit(null); // the teardown's own call
        expect(timers.pending()).toBe(0);
        await expect(second).resolves.toEqual({ status: 'cancelled' });
        expect(w.reads.n).toBe(0);
    });
});

const presets = await import('../presets/presetUI.js');
const { readFileSync } = await import('node:fs');
const RULES = JSON.parse(readFileSync(new URL('../../presets/seedling_atlas/AP_1/AP_1_rules.json', import.meta.url), 'utf8'));

/**
 * ⛓⛓ F3 (lab-edit-version-lineage, ⚖ the maintainer 2026-12-03 "Versions, then maze fix") — **A LAB SETS VERSION'S EDIT ▸
 * CONTINUES ITS LINEAGE.** The Presets module's REAL record (`intakeLibraryVersion` with an origin; `labOriginOf`) is
 * what Edit ▸ asks; the hand-over carries `library: {lineageId, parent}` only when it answers, and the lab's writer,
 * started on it, files the close as version N+1 of that lineage, which the offer names. MUTANTS: the panel sends a
 * lineage without asking (or for a bundle load) reds the control row; the offer loading by itself reds `not.toHaveBeenCalled`.
 */
describe('F3 — Edit ▸ of a Lab sets version continues its lineage; anything else is a new entry', () => {
    const quietHost = { eventBus: { publish() {} }, displayLoadedJsonFileDetails() {} };

    /** v1 of the playing set saved by the lab's writer, then loaded "from Lab sets" (the real intake, with its origin). */
    async function playingFromLabSets(w) {
        const v1 = await w.engine.save({ record: setRecord(baseSet(), emptyOverlay()), kind: 'version', savedBecause: 'report' });
        expect(v1.members.find((m) => m.role === 'set').content_hash).toBe(REF().content_hash);
        const rules = structuredClone(RULES);
        presets.intakeLibraryVersion(quietHost, { docs: [{ role: 'set', doc: PLAYING }, { role: 'rules', doc: rules }],
            sourceName: 'Seedling v1', origin: { lineage_id: v1.lineage_id, entry_id: v1.entry_id } });
        state.payload = { rawJsonData: rules };
        return v1;
    }

    it('from Lab sets: the hand-over names {lineageId, parent: v1}; the close is version 2 of THAT lineage, offered, not loaded', async () => {
        const w = world();
        const v1 = await playingFromLabSets(w);
        const { panel, line, loader, logs } = barePanel({ library: w.counted });
        panel._labOriginReader = () => presets.labOriginOf;
        let session = null;
        const answer = await panel._editHeldSetRoom({ open: async (_s, s) => { session = s; return { ok: true, isOpen: () => false, raise() {}, close() {} }; } });
        expect(answer).toMatchObject({ ok: true, lineage: { lineageId: v1.lineage_id, parent: v1.entry_id } });
        expect(session.library).toEqual({ lineageId: v1.lineage_id, parent: v1.entry_id });
        expect(logs.at(-1)).toBe(`Edit ▸ room 1 of ${REF().set_id} (content hash ${REF().content_hash}) handed to the Seedling lab`
            + ` as the next version of lab set ${v1.lineage_id} (after ${v1.entry_id})`);
        // the lab's writer, started on the handed lineage (the lab's own check is `watchLibraryCore.handedLineageVerdict`)
        await w.engine.start(session.library);
        const record = editedRecord();
        const v2 = await w.engine.save({ record, kind: 'version', savedBecause: 'room-close' });
        expect(v2).toMatchObject({ status: 'saved', lineage_id: v1.lineage_id, seq: 2, parent: v1.entry_id });
        expect((await w.lib.lineages()).lineages).toHaveLength(1);
        const out = await session.onSave(record);
        expect(out).toMatchObject({ status: 'offered', found: { entry_id: v2.entry_id, seq: 2, lineage_id: v1.lineage_id } });
        expect(line.text).toMatch(/: saved as version 2 of ".*" —$/);
        expect(loader).not.toHaveBeenCalled();
    });

    it('a bundle (the same rules object, the same set) or another rules object: NO `library` key, a new entry, said why', async () => {
        const w = world();
        await playingFromLabSets(w);
        const rules = state.payload.rawJsonData;
        const { panel, logs } = barePanel({ library: w.counted });
        panel._labOriginReader = () => presets.labOriginOf;
        // another rules object (a preset, the original game), same content
        state.payload = { rawJsonData: structuredClone(rules) };
        let session = null;
        let answer = await panel._editHeldSetRoom({ open: async (_s, s) => { session = s; return { ok: true, isOpen: () => false, raise() {}, close() {} }; } });
        expect(answer).toMatchObject({ ok: true, lineage: null });
        expect(Object.hasOwn(session, 'library')).toBe(false);
        expect(logs.at(-1)).toMatch(/handed to the Seedling lab as a new lab set \(another load has replaced the Lab sets version\)$/);
        // a bundle through the bundle door, carrying the Lab sets load's own rules object
        presets.intakeBundleMembers(quietHost, { members: [{ kind: 'rules', name: 'rules.json', doc: rules },
            { kind: 'level-set', name: 'level-set.json', doc: PLAYING }], sourceName: 'same.zip' });
        state.payload = { rawJsonData: rules };
        answer = await panel._editHeldSetRoom({ open: async (_s, s) => { session = s; return { ok: true, isOpen: () => false, raise() {}, close() {} }; } });
        expect(answer).toMatchObject({ ok: true, lineage: null });
        expect(Object.hasOwn(session, 'library')).toBe(false);
        expect(logs.at(-1)).toMatch(/as a new lab set \(the game was not loaded from Lab sets\)$/);
    });

    it('no Presets module: a new entry, said why, never a throw', async () => {
        const w = world();
        putLevelSets([PLAYING]);
        const { panel, logs } = barePanel({ library: w.counted });
        panel._labOriginReader = () => null;
        let session = null;
        const answer = await panel._editHeldSetRoom({ open: async (_s, s) => { session = s; return { ok: true, isOpen: () => false, raise() {}, close() {} }; } });
        expect(answer.ok).toBe(true);
        expect(Object.hasOwn(session, 'library')).toBe(false);
        expect(logs.at(-1)).toMatch(/as a new lab set \(the Presets module is not loaded\)$/);
    });
});
