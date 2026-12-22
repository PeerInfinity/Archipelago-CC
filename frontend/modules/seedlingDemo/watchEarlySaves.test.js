/**
 * ⚖ the maintainer 2026-12-21 — a changed set is always listed under "Recent sets", also when another set was loaded before the
 * library's writer had arrived. `writeEarlySaves` over the REAL writer (`createLabLibrary`), whose engine writes down what it is sent.
 * ⛔ MUTANTS: `save.of.record()` read as the last set's → the wrong set is saved; no `startSession` per set → the wrong entry.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { writeEarlySaves } from './watchKeepWork.js';
import { createLabLibrary, SEEDLING_LIBRARY_PROFILE } from './watchLibrary.js';
import { DRAFT_DEBOUNCE_MS } from './watchLibraryCore.js';

const sent = [];
let entry = null;
let minted = 0;
const engine = {
    start: async ({ lineageId }) => { entry = lineageId; },
    save: async ({ record, kind }) => {
        entry ??= `entry-${minted += 1}`;
        sent.push(`${kind} ${record} → ${entry}`);
        return { status: 'saved', kind, lineage_id: entry, entry_id: `e${sent.length}`, draft: kind === 'draft' };
    },
};
const profile = { ...SEEDLING_LIBRARY_PROFILE, engine: async () => ({ createLibraryEngine: () => engine }) };
/** A set session whose record can go on changing. */
const setOf = (name, lineageId = null) => {
    const s = { rec: name, record: () => s.rec, library: { lineageId, parent: null } };
    return s;
};
const save = (of, why, at = of.record()) => ({ of, library: of.library, why, at });
/** The page's load of the writer, with `now` on screen. */
async function load(early, now) {
    const writer = createLabLibrary({ lifetime: { on() {}, onRetire() {} }, schemas: {}, getRecord: () => now.record(), statusEl: null, session: now.library, profile });
    if (!writeEarlySaves(early, writer, now)) writer.startSession(now.library, () => now.record());
    await vi.advanceTimersByTimeAsync(DRAFT_DEBOUNCE_MS + 1);
    return writer;
}

describe('saves made before the writer has loaded', () => {
    beforeEach(() => { vi.useFakeTimers(); sent.length = 0; entry = null; minted = 0; });
    afterEach(() => vi.useRealTimers());

    it('a changed set is saved although another one is on screen by then, and that one is not', async () => {
        const [a, b] = [setOf('A1'), setOf('B0')];
        const writer = await load([save(a, 'op')], b);
        expect(sent).toEqual(['draft A1 → entry-1']);
        b.rec = 'B1';
        writer.changed('op');
        await vi.advanceTimersByTimeAsync(DRAFT_DEBOUNCE_MS + 1);
        expect(sent.slice(1)).toEqual(['draft B1 → entry-2']);
    });

    it('two changed sets in a row, both in their order, each in its own entry', async () => {
        const [a, b, c] = [setOf('A1'), setOf('B1', 'entry-of-b'), setOf('C0')];
        await load([save(a, 'op'), save(b, 'op')], c);
        expect(sent).toEqual(['draft A1 → entry-1', 'draft B1 → entry-of-b']);
    });

    it('a CLOSE saves the record it was pressed on, into the entry of its own set', async () => {
        const [a, b] = [setOf('A2'), setOf('B0', 'entry-of-b')];
        await load([save(a, 'close', 'A1'), save(a, 'op')], b);
        expect(sent).toEqual(['version A1 → entry-1', 'draft A2 → entry-1']);
    });

    it('with the same set still there: one draft, of the set as it is when the draft is written', async () => {
        const a = setOf('A1');
        const early = [save(a, 'op'), save(a, 'op')];
        a.rec = 'A3';
        await load(early, a);
        expect(sent).toEqual(['draft A3 → entry-1']);
    });
});
