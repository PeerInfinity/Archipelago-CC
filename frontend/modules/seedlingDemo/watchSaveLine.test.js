/**
 * The lab's save line when a new set session starts (`watchSaveLine.js`).
 * ⚖ the maintainer 2026-12-03 Q2 "Status-line fix, then replan" and 2026-12-04 "Every new set": any load that starts a new set
 * CLEARS "Saved: version N of …" (it named a save of the set the lab is no longer editing). A hand-over that named a
 * version shows its lineage line instead; the next save writes the line as always.
 * Mutants: the clear never runs (a no-library hand-over or a plain load keeps the line), the lineage line is erased
 * (→ ''): each reds a row here. "The clear also runs on an arm switch" is the browser gate's
 * (`check-seedling-lab-library.mjs` part 8), with every load path measured in the hosted lab. "The save after a cleared
 * start writes the line as always" is `watchLibraryCore.test.js`'s (it needs the library, whose importers are a census).
 */
import { describe, expect, it } from 'vitest';
import { handedLineageLineOf } from './watchLibraryCore.js';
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

});
