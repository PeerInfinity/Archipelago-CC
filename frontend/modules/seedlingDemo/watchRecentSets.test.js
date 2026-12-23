/**
 * ⚖ the maintainer 2026-12-22 — "Recent sets…" lists each set once, however often it is pressed: the LAST press decides, and an older
 * reading writes nothing any more. `showRecentSets` itself, over a library whose answers are held back and given in either order.
 * ⛔ MUTANTS: `outdated` always false → every set is listed twice, or an old answer replaces a new one; the press noted after the first
 * await → an answer on its way at the press is still written; one mark for all lists → another list's press empties this one's reading.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ readings: [], exists: async () => true }));
vi.mock('../procgenCore/documentLibraryIdb.js', () => ({
    libraryDatabaseExists: () => db.exists(),
    createIdbBackend: () => ({ closed: 0, close() { this.closed += 1; return Promise.resolve(); } }),
}));
vi.mock('../procgenCore/documentLibrary.js', async (original) => ({
    ...await original(),
    createDocumentLibrary: ({ backend }) => ({
        inventory: () => new Promise((resolve, reject) => { db.readings.push({ backend, resolve, reject }); }),
        entriesOf: async (id) => ({ status: 'ok', entries: [{ entry_id: `${id}-v1`, lineage_id: id, seq: 1, draft: false, members: [] }] }),
    }),
}));

import { showRecentSets } from './watchLibrary.js';

const element = () => {
    const el = {
        children: [], dataset: {}, text: '',
        appendChild(c) { el.children.push(c); },
        get textContent() { return el.text; },
        set textContent(t) { el.text = t; el.children = []; },
    };
    return el;
};
const page = () => ({ lifetime: { on() {} }, listEl: element(), noteEl: element(), onOpen() {}, doc: { createElement: element } });
const holds = (...ids) => ({ status: 'ok', lineages: ids.map((lineage_id) => ({ lineage_id, label: lineage_id })) });
const listed = (p) => p.listEl.children.map((c) => c.dataset.lineage);
const recent = () => globalThis.__labLibrary.recent?.map((r) => r.lineage_id) ?? null;
/** Press, and wait until that reading asks the library. */
const press = async (p) => {
    const n = db.readings.length;
    const done = showRecentSets(p);
    await vi.waitFor(() => expect(db.readings.length).toBe(n + 1));
    return { done, ...db.readings[n] };
};

describe('"Recent sets…" pressed again while it reads', () => {
    beforeEach(() => { db.readings.length = 0; db.exists = async () => true; delete globalThis.__labLibrary; });

    const cases = [
        ['the older answer comes first', [0, 1], (r) => r.resolve(holds('a', 'b')), undefined],
        ['the older answer comes last', [1, 0], (r) => r.resolve(holds('a', 'b')), undefined],
        ['the older reading comes first and finds an unreadable library', [0, 1], (r) => r.resolve({ status: 'unavailable', why: 'x' }), undefined],
        ['the older reading comes last and finds an unreadable library', [1, 0], (r) => r.resolve({ status: 'unavailable', why: 'x' }), undefined],
        ['the older reading comes last and finds nothing', [1, 0], (r) => r.resolve(holds()), undefined],
        ['the older reading comes last and throws', [1, 0], (r) => r.reject(new Error('gone')), 'gone'],
        ['the older reading comes first and throws', [0, 1], (r) => r.reject(new Error('gone')), 'gone'],
    ];
    it.each(cases)('%s: the last press is what is shown', async (_, order, older, answer) => {
        const p = page();
        const readings = [await press(p), await press(p)];
        const give = [older, (r) => r.resolve(holds('a', 'b', 'c'))];
        const answers = [];
        for (const i of order) {
            give[i](readings[i]);
            answers[i] = await readings[i].done.catch((e) => e.message);
            if (i === 0) expect(recent()).toEqual(order[0] === 1 ? ['a', 'b', 'c'] : null);
        }
        expect(answers[0]).toBe(answer);
        expect(answers[1]).toHaveLength(3);
        expect(listed(p)).toEqual(['a', 'b', 'c']);
        expect(recent()).toEqual(['a', 'b', 'c']);
        expect(p.noteEl.textContent).toBe('Recent sets: 3 set(s) in this browser');
        expect(p.noteEl.className).toBe('note');
        expect(readings.map((r) => r.backend.closed)).toEqual([1, 1]);
    });

    it('two presses in the same moment: each set once', async () => {
        const p = page();
        const both = [showRecentSets(p), showRecentSets(p)];
        await vi.waitFor(() => expect(db.readings.length).toBeGreaterThan(0));
        await new Promise((r) => { setTimeout(r, 0); });
        for (const r of db.readings) r.resolve(holds('a', 'b'));
        expect((await Promise.all(both)).map((rows) => rows?.length)).toEqual([undefined, 2]);
        expect(listed(p)).toEqual(['a', 'b']);
    });

    it('the press itself outdates the older reading, before anything is awaited', async () => {
        const p = page();
        const first = await press(p);
        first.resolve({ status: 'unavailable', why: 'x' }); // its answer is on the way when the next press comes
        const second = press(p);
        expect(await first.done).toBeUndefined();
        expect(p.noteEl.textContent).toBe('');
        const { resolve, done } = await second;
        resolve(holds('a'));
        await done;
        expect(listed(p)).toEqual(['a']);
    });

    it('"nothing saved yet" from an older press says nothing any more', async () => {
        const p = page();
        let answer;
        db.exists = () => new Promise((r) => { answer = r; });
        const first = showRecentSets(p);
        await vi.waitFor(() => expect(answer).toBeTypeOf('function'));
        db.exists = async () => true;
        const second = await press(p);
        second.resolve(holds('a'));
        await second.done;
        answer(false);
        expect(await first).toBeUndefined();
        expect(listed(p)).toEqual(['a']);
        expect(recent()).toEqual(['a']);
        expect(p.noteEl.textContent).toBe('Recent sets: 1 set(s) in this browser');
    });

    it('two lists do not disturb each other', async () => {
        const [p, q] = [page(), page()];
        const [one, other] = [await press(p), await press(q)];
        one.resolve(holds('a'));
        other.resolve(holds('a', 'b'));
        await Promise.all([one.done, other.done]);
        expect([listed(p), listed(q)]).toEqual([['a'], ['a', 'b']]);
    });

    it('pressed again after it was read: the list is read anew, not added to', async () => {
        const p = page();
        for (const ids of [['a'], ['a', 'b']]) {
            const r = await press(p);
            r.resolve(holds(...ids));
            await r.done;
            expect(listed(p)).toEqual(ids);
        }
    });
});
