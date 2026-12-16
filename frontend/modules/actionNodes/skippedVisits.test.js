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
import { exemptObservations, skippedVisitsVerdict } from './fixtures/skippedVisits.js';
import { caseDataForHost, expectedFirstLoops } from './fixtures/mysteryFirstLoops.js';
import { presentEntries } from '../mystery-clue-game/engine/present.js';
import { hostPresent, makeExport } from '../mystery-clue-game/engine/export-ids.js';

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
        expect(src).toContain("import { exemptObservations, skippedVisitsVerdict } from '../../actionNodes/fixtures/skippedVisits.js';");
        expect(src).toMatch(/skippedVisitsVerdict\(\{ notMade: byPaper, wonLoop: watch\.solvedIn\.get\(mystery\.goal\), lastLoop: rt\.loopNumber \}\)/);
        expect(src).toMatch(/reportCondition\([^\n]*skipped\.why[^\n]*, skipped\.ok\);/);
    });
});

/**
 * AN-SKIPOBS-1 (⚖ the maintainer 2026-12-13, 489f1789: "Exempt it"): an observation resting only on visits the verdict
 * allowed to go unmade, that the rule leaves null, need not be placed. The Count at Ten shape is the red of train 393's
 * TT (run 49132801259): the watch visit skipped, its paper held from loop 1, the case won in L2, the last loop played;
 * o.found_office rests only on the present entry of the watch visit (begun at 5), so it reads null.
 */
describe('exemptObservations: what a run that skipped visits need not place', () => {
    const dir = path.join(ROOT, 'frontend/modules/mystery-clue-game/cases/miniatures/count-at-ten/world');
    const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const header = read('case.json');
    const facts = read('facts.json').facts;
    const X = makeExport(read('entities.json').entities, read('export-ids.json'));
    const caseData = caseDataForHost({ caseFiles: header.files, facts, presentFacts: presentEntries(header, facts).facts,
        observations: read('observations.json').observations }, X, hostPresent);
    // The run: every visit but watch made as the bot plays it, watch's paper held from L1, found made in L2 (the win).
    const record = [
        { loop: 1, actions: [{ visit: 'count_seven', at: 2 }, { visit: 'count_again', at: 4 }] },
        { loop: 2, actions: [{ visit: 'count_seven', at: 2 }, { visit: 'found', at: 6 }] },
    ];
    const want = expectedFirstLoops({ ...caseData, record, paperLoops: new Map([['watch', 1]]) });
    const notMade = [...want.visits].filter(([, v]) => v.byPaper).map(([id]) => id);
    const verdict = skippedVisitsVerdict({ notMade, wonLoop: 2, lastLoop: 2 });
    const run = { observations: want.observations, observationVisits: want.observationVisits, notMade };

    it('the shape is the red: watch not made, the verdict ok, o.found_office null, and what the watch FILE tells still placed', () => {
        expect(notMade).toEqual(['watch']);
        expect(verdict.ok).toBe(true);
        expect(want.observations.get('o.found_office').loop).toBeNull();
        expect(want.observationVisits.get('o.found_office')).toEqual([['watch']]);
        // A fact in the watch file rests on watch too, but its paper places it (1..1): never excused.
        expect(want.observationVisits.get('o.lighting_operator_takes')).toEqual([['watch']]);
        expect(want.observations.get('o.lighting_operator_takes').loop).toBe(1);
    });
    it('the Count at Ten run: exactly o.found_office is exempt (the exemption dropped → this is red)', () => {
        expect(exemptObservations({ ...run, ok: verdict.ok })).toEqual(['o.found_office']);
    });
    it('⛔ the verdict not ok (the case not won, or played past the win): nothing is exempt', () => {
        const refused = skippedVisitsVerdict({ notMade, wonLoop: 1, lastLoop: 2 });
        expect(refused.ok).toBe(false);
        expect(exemptObservations({ ...run, ok: refused.ok })).toEqual([]);
    });
    it('⛔ an observation with one source on a visit made and one on a visit skipped is not exempt', () => {
        const observations = new Map([['o.mixed', { loop: null }], ['o.story', { loop: null }], ['o.both', { loop: null }]]);
        const observationVisits = new Map([['o.mixed', [['watch'], ['count_seven']]], ['o.story', [['watch'], null]], ['o.both', [['watch', 'count_seven']]]]);
        expect(exemptObservations({ observations, observationVisits, notMade: ['watch'], ok: true })).toEqual([]);
    });
    it('⛔ an observation the rule still places (by its paper) is never excused, even resting only on a skipped visit', () => {
        const observations = new Map([['o.placed', { loop: 1 }], ['o.unplaced', { loop: null }]]);
        const observationVisits = new Map([['o.placed', [['watch']]], ['o.unplaced', [['watch']]]]);
        expect(exemptObservations({ observations, observationVisits, notMade: ['watch'], ok: true })).toEqual(['o.unplaced']);
    });
    it('the row takes its exemptions from the pin and the verdict, and names them in the condition', () => {
        const src = fs.readFileSync(ROW_FILE, 'utf8');
        expect(src).toContain('exemptObservations({ observations: pinned.observations, observationVisits: pinned.observationVisits, notMade: byPaper, ok: skipped.ok })');
        expect(src).toContain('exempt, only from skipped visits: ');
        expect(src.indexOf('const skipped = skippedVisitsVerdict(')).toBeLessThan(src.indexOf('const unplaced = declared.filter('));
    });
});
