/**
 * mazeKeepOwnWork — a person's own set is in the library before a host's document replaces it, or it stays.
 * The wait itself, and the shared writer's `keep` (`seedlingDemo/watchLibrary.js`) over an engine of this file's own.
 * What the page makes of both is measured in a browser (the in-app row and the before/after table of the slice).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KEEP_ROUNDS, KEEP_WAIT_MS, SET_NOT_KEPT_TEXT, framedRoomEdits, keepUntilSaved, noteLanded } from './mazeKeepOwnWork.js';
import { LOAD_OVER_EDITS_TEXT } from '../procgenLab/labOpeningTexts.js';

const settle = () => new Promise((done) => { setTimeout(done, 0); });

describe('keepUntilSaved', () => {
    afterEach(() => vi.useRealTimers());

    it('nothing unsaved: nothing is written', async () => {
        const keep = vi.fn();
        expect(await keepUntilSaved({ unsaved: () => null, keep })).toBe(true);
        expect(keep).not.toHaveBeenCalled();
    });

    it('saves the record, and once more when it changed during the save', async () => {
        const [one, two] = [{ v: 1 }, { v: 2 }];
        let now = one;
        const kept = [];
        const ok = await keepUntilSaved({
            unsaved: () => now,
            keep: async (record) => { kept.push(record); now = record === one ? two : null; return true; },
        });
        expect(ok).toBe(true);
        expect(kept).toEqual([one, two]);
    });

    it('a set that never stops changing is not waited for for ever', async () => {
        const keep = vi.fn(async () => true);
        expect(await keepUntilSaved({ unsaved: () => ({}), keep })).toBe(false);
        expect(keep).toHaveBeenCalledTimes(KEEP_ROUNDS);
    });

    it.each([
        ['answers no', async () => false],
        ['throws', () => { throw new Error('no database'); }],
        ['rejects', () => Promise.reject(new Error('the module did not load'))],
    ])('a save that %s is a failed one', async (_how, keep) => {
        expect(await keepUntilSaved({ unsaved: () => ({}), keep })).toBe(false);
    });

    it('a save that never answers is a failed one, after the wait and not before', async () => {
        vi.useFakeTimers();
        let answer = null;
        const run = keepUntilSaved({ unsaved: () => ({}), keep: () => new Promise(() => {}) }).then((a) => { answer = a; });
        await vi.advanceTimersByTimeAsync(KEEP_WAIT_MS - 1);
        expect(answer).toBe(null);
        await vi.advanceTimersByTimeAsync(1);
        await run;
        expect(answer).toBe(false);
    });

    it('the approved sentences', () => {
        expect(SET_NOT_KEPT_TEXT).toBe('Your set could not be saved under "Recent sets", so it was not replaced. Download it, or load another set, then press Edit ▸ again.');
        expect(LOAD_OVER_EDITS_TEXT).toBe('The set was not loaded, because a room with edits is still open. CLOSE it first.');
    });
});

describe('the writer\'s keep', () => {
    /** The writer over an engine that records what reaches it. `answers` is asked per save. */
    async function rig(answers = () => ({ status: 'saved' })) {
        vi.resetModules();
        vi.stubGlobal('Worker', undefined);
        const wrote = [];
        let lineage = null;
        const engine = {
            start: async (s) => { lineage = s.lineageId ?? `new-${wrote.filter((w) => w.start).length}`; wrote.push({ start: lineage }); },
            save: async ({ record, kind }) => {
                const mine = { record: record.name, kind, lineage };
                wrote.push(mine);
                return { lineage_id: lineage, entry_id: `e${wrote.length}`, draft: kind === 'draft', ...await answers(mine) };
            },
        };
        const { createLabLibrary } = await import('../seedlingDemo/watchLibrary.js');
        let record = { name: 'A' };
        const landed = [];
        const session = { lineageId: null, parent: null };
        const writer = createLabLibrary({
            lifetime: { on() {}, onRetire() {} }, schemas: {}, getRecord: () => record, statusEl: null, session,
            onLanded: (s, r) => landed.push([s, r.name]),
            profile: { page: 'test', owner: 'test', workerUrl: () => null, workerName: 'test', engine: async () => ({ createLibraryEngine: () => engine }) },
        });
        return { writer, wrote, landed, session, saves: () => wrote.filter((w) => w.kind), set: (r) => { record = r; }, now: () => record };
    }
    afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

    it('writes the draft now, in place of the pending one, and says which session it was', async () => {
        const r = await rig();
        r.writer.changed('op');
        expect(await r.writer.keep(r.now())).toBe(true);
        expect(r.saves()).toEqual([{ record: 'A', kind: 'draft', lineage: 'new-0' }]);
        expect(r.landed).toEqual([[r.session, 'A']]);
        r.writer.flush();
        await settle();
        expect(r.saves()).toHaveLength(1);
    });

    it('a record that is already on its way, or there, is not sent twice', async () => {
        const r = await rig();
        const closing = r.writer.changed('close', r.now());
        expect(await r.writer.keep(r.now())).toBe(true);
        await closing;
        expect(await r.writer.keep(r.now())).toBe(true);
        expect(r.saves().map((s) => s.kind)).toEqual(['version']);
    });

    it('a failed save is no save, and the next press sends it again', async () => {
        let fails = true;
        const r = await rig(() => (fails ? { status: 'failed', why: 'full' } : { status: 'saved' }));
        expect(await r.writer.keep(r.now())).toBe(false);
        expect(r.landed).toEqual([]);
        fails = false;
        expect(await r.writer.keep(r.now())).toBe(true);
        expect(r.saves()).toHaveLength(2);
    });

    it('a person\'s own load, not waited for: the OLD record goes into the OLD lineage, before the new one starts', async () => {
        const r = await rig();
        const old = r.now();
        r.writer.changed('op');
        r.set({ name: 'B' }); // a writer that was still being imported is told after the page has moved on
        const keeping = r.writer.keep(old);
        r.writer.startSession({ lineageId: null, parent: null }, () => r.now());
        await keeping;
        r.writer.changed('op');
        r.writer.flush();
        await settle();
        expect(r.saves()).toEqual([{ record: 'A', kind: 'draft', lineage: 'new-0' }, { record: 'B', kind: 'draft', lineage: 'new-1' }]);
        expect(r.landed.map(([s, name]) => [s === r.session, name])).toEqual([[true, 'A'], [false, 'B']]);
    });
});

/** Over the real document library and save queue, on the in-memory backend. */
describe('a kept set under "Recent sets"', () => {
    async function rig() {
        const { createDocumentLibrary } = await import('../procgenCore/documentLibrary.js');
        const { createMemoryBackend } = await import('../procgenCore/documentLibraryMemory.js');
        const { createSaveQueue } = await import('../seedlingDemo/watchLibraryCore.js');
        const library = createDocumentLibrary({ backend: createMemoryBackend() });
        const queue = createSaveQueue({
            library, source: { page: 'mazeRoom/lab.html', tab_id: 'tab' }, substrate: 'maze',
            membersOf: (record, kind) => ({ draft: kind === 'draft', wontPlay: null, label: record.name, members: [{ role: 'set', idKey: 'library_id', doc: record }] }),
        });
        return { library, queue, draft: (name, press = 0) => queue.save({ record: { library_id: name, name, press }, kind: 'draft' }) };
    }

    it('press after press updates the set\'s one draft, and no other set\'s draft leaves the list', async () => {
        const { library, queue, draft } = await rig();
        const others = 30; // no cap on drafts: far more sets than one screen shows
        for (let i = 0; i < others; i += 1) {
            await queue.start();
            expect((await draft(`other-${i}`)).status).toBe('saved');
        }
        await queue.start();
        for (let press = 0; press < 3; press += 1) await draft('mine', press);
        const { lineages } = await library.inventory();
        expect(lineages).toHaveLength(others + 1);
        expect(lineages.every((l) => l.drafts === 1)).toBe(true);
    });

    it('a second writer goes on in the set\'s entry; a different set loaded in between has its own', async () => {
        const { library, queue, draft } = await rig();
        const mine = { lineageId: null, parent: null };
        const other = { lineageId: null, parent: null };
        await queue.start(mine);
        noteLanded(mine, {}, await draft('mine', 1));
        await queue.start(other); // the different set
        noteLanded(other, {}, await draft('other'));
        await queue.start(mine); // the first one's session under a new writer
        noteLanded(mine, {}, await draft('mine', 2));
        const { lineages } = await library.inventory();
        expect(lineages.map((l) => [l.label, l.drafts]).sort()).toEqual([['mine', 1], ['other', 1]]);
        expect(mine.lineageId).not.toBe(other.lineageId);
        const entry = async (s) => (await library.entriesOf(s.lineageId)).entries.map((e) => e.members[0].doc_id);
        expect(await entry(mine)).toEqual(['mine']);
        expect(await entry(other)).toEqual(['other']);
    });
});

/** The real Seedling page behind this shape is the in-app row `maze-lab-own-seedling-room-kept`. */
describe('framedRoomEdits', () => {
    const frame = (edit, view = null) => ({
        contentWindow: { __editorEdit: edit, ...(view ? { document: { getElementById: (id) => (id === 'source' ? { value: view } : null) } } : {}) },
    });

    it('the count of the room that is open there', () => {
        expect(framedRoomEdits(frame({ edits: 2, set: { openRoom: 1 } }), 1)).toBe(2);
        expect(framedRoomEdits(frame({ edits: 0, set: { openRoom: 1 } }), 1)).toBe(0);
        expect(framedRoomEdits(frame({ edits: 2, set: { openRoom: 1 } }, 'edit'), 1)).toBe(2);
    });

    it.each([
        ['no frame', null],
        ['no page in it yet', {}],
        ['a page without the readout', { contentWindow: {} }],
        ['a refused readout with no set', frame({ status: 'refused', edits: 3 })],
        ['no room open yet', frame({ edits: 3, set: { openRoom: null } })],
        ['another room open', frame({ edits: 3, set: { openRoom: 0 } })],
        ['its SOURCE menu switched away, the old count still there', frame({ edits: 3, set: { openRoom: 1 } }, 'generate')],
        ['no count', frame({ set: { openRoom: 1 } })],
        ['a frame that can\'t be read', { get contentWindow() { return { get __editorEdit() { throw new Error('cross-origin'); } }; } }],
    ])('%s: no edits', (_what, iframe) => {
        expect(framedRoomEdits(iframe, 1)).toBe(0);
    });
});
