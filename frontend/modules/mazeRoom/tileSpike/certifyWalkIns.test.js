/**
 * ⛓ WALK-INS (slice rules-checker-fixes, F3; ⚖ the maintainer 2026-12-20). A ROOTED member of a level world (one an AP exit
 * enters from outside) is priced from its own arrival(s) AND from each sibling root's walk-in, as an internal-only member
 * is priced (`certifyInternalOnly.test.js`), so the fresh-arrival excuse is not the only judge of a state a player reaches
 * by walking. The pins:
 *   - a walk-in row is labelled `(walk-in from <root>)`, its line `<~<root>`, and it judges a real state: L11's chest, which
 *     AP binds in r4c2, is priced from r0c2's walk-in. It came back LOOSER (the maze opened it from r0c2's side) until slice
 *     rules-near-side-fixes gave the maze the game's side (the line UNDER it, `APChest.as:75`): it now derives `[[Swim]]`,
 *     round by the water to the cell below, and agrees with AP (no OPEN_WALK_INS row of L11 is left);
 *   - the mutant `walkIns: false` (a rooted member priced from its own arrival only, as before F3) loses those rows;
 *   - walk-in rows never reach the derived-rule rows (`rows`): the table reads one arrival per element, and a walk-in is a
 *     check, not a rule — so the rows with and without walk-ins are the same.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { certifyPlaythroughMaze } from './certifyPlaythroughMaze.js';
import HELPERS from './maze_tiles.helpers.json' with { type: 'json' };
import { OPEN_WALK_INS } from './deriveLevelWorldLogic.fixture.js';

const ATLAS = JSON.parse(readFileSync(new URL('../../flashPanel/atlases/seedling-playthrough.json', import.meta.url), 'utf8'));
const RULES = JSON.parse(readFileSync(new URL('../../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json', import.meta.url), 'utf8'));
const L11 = Object.keys(RULES.regions['1']).filter((n) => n.split('__')[0] === 'level_11');
const certify = (opts = {}) => certifyPlaythroughMaze(RULES, HELPERS, { native: true, atlas: ATLAS, regions: L11, rows: true, ...opts });

describe('a rooted member is priced from its siblings\' walk-ins too', () => {
    const on = certify();
    const off = certify({ walkIns: false });
    it('L11 r4c2 is priced from r0c2\'s walk-in: its chest needs the Swim from there (opened from below), as AP says', () => {
        expect(L11).toEqual(['level_11__r0c2', 'level_11__r4c2']);
        expect(on.problems).toEqual(OPEN_WALK_INS.filter((row) => row.startsWith('level_11__')));
        expect(on.problems).toEqual([]);
        expect(on.lines).toContain('level_11__r4c2@L11 flag 0: chest@32,48 cleared<~level_11__r0c2=[["Progressive Swim"]]');
    });
    it('the mutant walkIns: false drops every walk-in row', () => {
        expect(off.problems).toEqual([]);
        expect(off.lines.filter((l) => l.includes('<~'))).toEqual([]);
        expect(on.lines.filter((l) => !l.includes('<~'))).toEqual(off.lines);
    });
    it('walk-in rows are not derived-rule rows', () => {
        expect(on.rows).toEqual(off.rows);
        expect(on.rows.some((r) => /walk-in/.test(JSON.stringify(r)))).toBe(false);
    });
});
