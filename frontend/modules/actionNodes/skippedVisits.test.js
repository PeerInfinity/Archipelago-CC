/**
 * AN-COUNTTEN-1 (the maintainer 20abbdf8, "Allow it; fix the test"): `fixtures/skippedVisits.js`, the typed record rows'
 * verdict on a visit the run never made. Allowed only when the case was won in the last loop played; a run that skips a
 * visit without being won, or plays on past the win, is refused. The row reads the won-at loop from the run (the goal's
 * questionSolved), never a literal.
 */
import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { skippedVisitsVerdict } from './fixtures/skippedVisits.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const ROW_FILE = path.join(ROOT, 'frontend/modules/tests/testCases/actionNodesMysteryTests.js');

describe('skippedVisitsVerdict: a visit not made waits on the win', () => {
    it('every visit made: ok, won or not', () => {
        expect(skippedVisitsVerdict({ notMade: [], wonLoop: 3, lastLoop: 3 }).ok).toBe(true);
        expect(skippedVisitsVerdict({ notMade: [], wonLoop: undefined, lastLoop: 2 }).ok).toBe(true);
    });
    it('a visit not made, the case won in the last loop played: ok (the CI run at 0dbd0fb931: found, won in L3)', () => {
        const v = skippedVisitsVerdict({ notMade: ['found'], wonLoop: 3, lastLoop: 3 });
        expect(v).toEqual({ ok: true, why: 'not made: found; the case was won in L3, the last loop played' });
    });
    it('⛔ a visit not made and the case never won: refused', () => {
        const v = skippedVisitsVerdict({ notMade: ['found'], wonLoop: undefined, lastLoop: 3 });
        expect(v.ok).toBe(false);
        expect(v.why).toContain('never won');
    });
    it('⛔ a visit not made, and the run went on past the win: refused', () => {
        const v = skippedVisitsVerdict({ notMade: ['found'], wonLoop: 2, lastLoop: 3 });
        expect(v.ok).toBe(false);
        expect(v.why).toContain('went on to L3');
    });
    it('the row feeds it the run\'s own won-at loop (the goal question\'s questionSolved) and the last loop played', () => {
        const src = fs.readFileSync(ROW_FILE, 'utf8');
        expect(src).toContain("import { skippedVisitsVerdict } from '../../actionNodes/fixtures/skippedVisits.js';");
        expect(src).toMatch(/skippedVisitsVerdict\(\{ notMade: byPaper, wonLoop: watch\.solvedIn\.get\(mystery\.goal\), lastLoop: rt\.loopNumber \}\)/);
        expect(src).toMatch(/reportCondition\([^\n]*skipped\.why[^\n]*, skipped\.ok\);/);
    });
});
