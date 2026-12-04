/**
 * The lab's save line when a new set session starts (`watchSaveLine.js`).
 * ⚖ Robert 2026-12-03 Q2 "Status-line fix, then replan" and 2026-12-04 "Every new set": any load that starts a new set
 * CLEARS "Saved: version N of …" (it named a save of the set the lab is no longer editing). A hand-over that named a
 * version shows its lineage line instead; the next save writes the line as always.
 * Mutants: the clear never runs (a no-library hand-over or a plain load keeps the line), the lineage line is erased
 * (→ ''): each reds a row here. "The clear also runs on an arm switch" is the browser gate's
 * (`check-seedling-lab-library.mjs` part 8), with every load path measured in the hosted lab.
 */
import { describe, expect, it } from 'vitest';
import { createDocumentLibrary } from '../procgenCore/documentLibrary.js';
import { createMemoryBackend } from '../procgenCore/documentLibraryMemory.js';
import { createSaveQueue, handedLineageLineOf, LIBRARY_PAGE, statusLineOf } from './watchLibraryCore.js';
import { statusLineAtTake } from './watchSaveLine.js';

const LINEAGE = 'Edits here save as the next version of "a set" (after version 1, the version the game is playing).';

describe('the save line when a new set session starts', () => {
    it('a hand-over naming no lab set clears it, never hides it', () => {
        expect(statusLineAtTake({ fromHost: true, hostLine: null })).toBe('');
        expect(statusLineAtTake({ fromHost: true })).toBe('');
    });

    it('a load that is not a hand-over (LOAD box, file, VANILLA, Recent sets) clears it too', () => {
        expect(statusLineAtTake({ fromHost: false })).toBe('');
        expect(statusLineAtTake({ fromHost: false, hostLine: null })).toBe('');
    });

    it('a hand-over naming a version shows its lineage line, continued or refused', () => {
        expect(statusLineAtTake({ fromHost: true, hostLine: LINEAGE })).toBe(LINEAGE);
        const refused = handedLineageLineOf({ ok: false, why: 'version x belongs to another lab set' });
        expect(statusLineAtTake({ fromHost: true, hostLine: refused })).toBe(refused);
    });

    it('the save after a cleared start writes the line as always', async () => {
        const library = createDocumentLibrary({ backend: createMemoryBackend() });
        const membersOf = (record, kind) => ({
            draft: kind === 'draft', wontPlay: null, label: 'a set',
            members: [{ role: 'set', idKey: 'set_id', doc: { set_id: `s-${record.n}`, n: record.n } }],
        });
        const lab = createSaveQueue({ library, membersOf, source: { page: LIBRARY_PAGE, tab_id: 'tab-a' } });
        const v1 = await lab.save({ record: { n: 1 }, kind: 'version', savedBecause: 'report' });
        expect(statusLineOf(v1)).toBe('Saved: version 1 of a set');
        expect(statusLineAtTake({ fromHost: false })).toBe('');
        await lab.start({ lineageId: null, parent: null });
        const next = await lab.save({ record: { n: 2 }, kind: 'version', savedBecause: 'room-close' });
        expect(statusLineOf(next)).toBe('Saved: version 1 of a set');
        expect(next.lineage_id).not.toBe(v1.lineage_id);
    });
});
