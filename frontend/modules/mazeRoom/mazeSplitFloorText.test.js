// lab-maze-older-issues (j) + item 4 (⚖ the maintainer 2026-12-20, 2026-12-21): a room whose floor can't all be reached,
// said in the approved sentence by REPORT and by the access-rule form.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { reportOver, ruleTargetsOver } from '../procgenCore/setEditorCore.js';
import { TILE_FLOOR, TILE_WALL } from '../shared/procgen/mazeAlgorithms/gridTiles.js';
import { deriveAtlasOf, emptyMazeOverlay, exitRuleKey } from './mazeAtlasDerivation.js';
import { createMazeSetAdapter, setRecord } from './mazeSetAdapter.js';

const PACK = JSON.parse(readFileSync(new URL('../../region-libraries/demo-maze-pack.json', import.meta.url), 'utf8'));
const WIDTH = 7;

/** The pack with entry 1 drawn from `rows` (`#` wall, `P` the entrance). */
function recordOf(rows, extra = {}) {
    const pack = structuredClone(PACK);
    const tiles = rows.join('').split('');
    const at = tiles.indexOf('P');
    Object.assign(pack.entries[1].payload, {
        width: WIDTH, height: rows.length, tiles: tiles.map((t) => (t === '#' ? TILE_WALL : TILE_FLOOR)),
        entrance: { x: at % WIDTH, y: Math.floor(at / WIDTH) }, ...extra,
    });
    return setRecord(pack, emptyMazeOverlay());
}
const RULE = { op: 'set-access-rule', room: 1, target: exitRuleKey('exit_3'), rule: { rule: 'True_' } };
const NAME = PACK.entries[1].entry_id;

const reported = (record) => {
    const rep = reportOver({
        session: { record: () => record }, deps: {},
        adapterFns: { deriveAtlasOf, rulesJsonOf: () => { throw new Error('not reached'); }, validateForDownload: () => ({ ok: true, errors: [], warnings: [] }), bounds: () => ({ w: record.library.entries.length, h: 1 }) },
        document: { kind: 'region-library', noun: 'library', validator: 'v', idOf: () => 'id' },
    });
    expect(rep.download.rules.allowed).toBe(false);
    return rep.rows.filter((r) => r.kind === 'derive');
};

describe('a split floor, in REPORT and in the access-rule form', () => {
    const FOUR = ['#######', '#P.#..#', '#..#..#', '#######'];
    const ONE = ['#######', '#P.#.##', '#..####', '#######'];
    const PULL = { pulls: [{ x: 2, y: 2, from: [], gate: 'g' }] };

    it.each([
        ['more tiles', FOUR, {}, `Room 1 ("${NAME}") can't be exported: 4 tiles of its floor can't be reached from the entrance, the first at (4,1). Connect them, or turn them into walls.`],
        ['one tile', ONE, {}, `Room 1 ("${NAME}") can't be exported: 1 tile of its floor can't be reached from the entrance, at (4,1). Connect it, or turn it into a wall.`],
        ['a trap that pulls', FOUR, PULL, `Room 1 ("${NAME}") can't be exported: 4 tiles of its floor can't be reached from the entrance, the first at (4,1). Connect them, or turn them into walls. A trap that pulls you in doesn't count as a connection.`],
    ])('%s', (_name, rows, extra, says) => {
        const record = recordOf(rows, extra);
        expect(reported(record)).toEqual([{ severity: 'error', kind: 'derive', text: says }]);
        expect(ruleTargetsOver(record, 1, {}, { deriveAtlasOf })).toMatchObject({ exits: [], why: says });
        expect(createMazeSetAdapter().apply(record, RULE)).toMatchObject({ ok: false, description: says });
    });

    it('another reason the room does not derive keeps today\'s words', () => {
        const record = recordOf(FOUR, { entrance: { x: 0, y: 0 } });
        expect(reported(record)[0].text).toMatch(/^the atlas could not be derived — .*stands on a WALL/);
        expect(ruleTargetsOver(record, 1, {}, { deriveAtlasOf }).why).toMatch(/^the exit targets could not be derived — .*stands on a WALL/);
        expect(createMazeSetAdapter().apply(record, RULE).description).toMatch(/^mazeAtlasDerivation: .*stands on a WALL/);
    });
});
