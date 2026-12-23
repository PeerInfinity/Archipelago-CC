/**
 * lab-report-hand-notes (⚖ the maintainer 01f1df28, 2026-12-23) — REPORT's box says what became of each hand rule, as the
 * download note promises ("It is listed in the report."). Through the real `reportOver` and the page's own bindings, whose
 * rows are what `setEditorView` prints as `[kind] text`; the in-app row `maze-lab-hand-rule-trap` reads the box itself.
 *
 * ⛓ EVERY CLAIM NAMES ITS MUTANT.
 */
import { describe, expect, it } from 'vitest';

import { loadAtlasSchema, loadRulesSchema } from '../procgenCore/jsonSchemaFiles.js';
import { reportOver } from '../procgenCore/setEditorCore.js';
import { emptyWorld } from '../procgenCore/worldDocument.js';
import { worldRecord } from '../procgenCore/worldSetAdapter.js';
import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { stampLibraryIdentity } from '../procgenPipeline/regionLibraryValidator.js';
import { MAZE_CONDITION_DEPS, emptyMazeOverlay, mazeGridFor } from './mazeAtlasDerivation.js';
import { REPORT_NOTE_KINDS } from './mazeGateRules.js';
import { HAND_RULE_REPORT_LINES, handRuleReportRooms, oneRoomLibrary } from './mazeHandRule.fixtures.js';
import { HAND_RULES_FIELD } from './mazeHandRule.js';
import { armOf, membersContextOf } from './mazeLibraryMembers.js';
import { mazeSetBindings, worldAllMazeRulesJson } from './mazeSetLab.js';

const rulesSchema = loadRulesSchema();
const libraryOf = (rooms) => stampLibraryIdentity({
    ...oneRoomLibrary('report', Object.values(rooms)[0]), entries: Object.entries(rooms).map(([id, payload]) => oneRoomLibrary(id, payload).entries[0]),
});
/** Every line of the box: `reportOver`'s rows, then the binding's, as `setEditorView.runReport` prints them. */
const boxOf = (b, record, session, deps) => {
    const report = reportOver({ session, deps, adapterFns: b.adapterFns, document: b.document, ruleKeys: b.ruleKeys, compileRegionAtlas });
    return { report, lines: [...report.rows, ...b.reportRows(record, report)].map((r) => `[${r.kind}] ${r.text}`) };
};
const setBox = (rooms) => {
    const record = { library: libraryOf(rooms), overlay: emptyMazeOverlay() };
    return boxOf(mazeSetBindings({ rulesSchema }), record, { record: () => record, ops: () => [] }, {});
};
const aboutHandRules = (lines) => lines.filter((l) => l.includes('hand rule "'));

describe('REPORT\'s box and the hand rules of a set', () => {
    /** ⛔ MUTANTS: any one hand-rule kind left out of `REPORT_NOTE_KINDS`; `mazeSetBindings` without `reportRows`; a line printed twice. */
    it('a looser, an unverified and an unused rule each have one line, in the approved words; a verified one has none', () => {
        const { lines } = setBox(handRuleReportRooms());
        expect(aboutHandRules(lines)).toEqual(HAND_RULE_REPORT_LINES);
    });

    /** ⛔ MUTANT: the filter lets every note through. Its text was never put to the maintainer. */
    it('the note of a derived rule that asks for more than the room needs stays in the data', () => {
        const rooms = handRuleReportRooms();
        const { report } = setBox(rooms);
        const row = { kind: 'derived_rule_stricter', region_id: 'x', message: 'not approved' };
        const b = mazeSetBindings({ rulesSchema });
        const with1 = { ...report, report: { ...report.report, maze_notes: [...report.report.maze_notes, row] } };
        expect(b.reportRows(null, with1)).toEqual(b.reportRows(null, report));
        expect(b.reportRows(null, with1).every((r) => r.severity === 'warn' && REPORT_NOTE_KINDS.includes(r.kind))).toBe(true);
    });
});

describe('a room with a hand rule in a world', () => {
    /** ⛔ MUTANT: `deriveExportAtlas` with `gatesOnly` going on to the hand rules. A world that starts to export them must show their lines. */
    it('is refused by name, in REPORT and by the all-maze download, so there is no verdict to list', () => {
        const ctx = membersContextOf({ atlasSchema: loadAtlasSchema(), rulesSchema });
        for (const [id, payload] of Object.entries(handRuleReportRooms())) {
            const library = libraryOf({ [id]: payload });
            const record = worldRecord(emptyWorld([{ id: 'mz', kind: 'region-library', overlay: emptyMazeOverlay(), substrate: 'maze', doc_id: library.library_id }]), { mz: library });
            const { session, deps, parts, bindings } = armOf(record, ctx);
            const { report, lines } = boxOf(bindings, record, session, deps);
            const refusal = new RegExp(`the room "mz\\.${id}" cannot be exported: it carries .*${HAND_RULES_FIELD} \\(`);
            expect(report.download.rules.allowed, id).toBe(false);
            expect(lines.filter((l) => refusal.test(l)), id).toHaveLength(1);
            expect(aboutHandRules(lines), id).toEqual([]);
            const mazeProjection = { ...MAZE_CONDITION_DEPS, gridFor: (r) => mazeGridFor(library.entries[r.map_ref].payload, { room: r.region_id }) };
            expect(() => worldAllMazeRulesJson(session, deps, { parts, compileRegionAtlas, gameName: 'w', mazeProjection }), id).toThrow(refusal);
        }
    });
});
