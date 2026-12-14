/**
 * ⛓ tile-door-sink — A MEMBER'S OWN ROWS FROM ITS FRESH ENTRANCE (`landingTermsAt` / `freshFor` in `certifyPlaythroughMaze.js`;
 * ⚖ design-15 / rules-17 2026-12-10, "N4", CERT 3/15/0). Door sinks moved entrances off their doors onto the game landing
 * beside them, and a landing on the entrance folds into it. Two terms apply to those rows:
 *  (i)  a STRICTER mismatch (the maze world false, the AP rule true) at a point no crossing from outside the member's world
 *       admits is excused BY NAME (`admittedFresh`, ⚖ "Excuse on mismatch"); a LOOSER one (the maze world true, the AP rule
 *       false) is never excused;
 *  (ii) at an entrance cell that is a game landing, an event location is not asked holding its own event (`[own event]`).
 * Pinned on the one row it moves (L63 r6c9's lightpole), with its mutant (`entranceLandingTerms: false`, TEST-ONLY), and on
 * the soundness side: a looser rule stays a PROBLEM. The pocket round trip with both door gates stripped is pinned in
 * `sphereOrderLevels.slow.test.js` ("PIN: entrance pricing never silences a LOOSER row").
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { certifyPlaythroughMaze } from './certifyPlaythroughMaze.js';
import HELPERS from './maze_tiles.helpers.json' with { type: 'json' };
import { RULES, ATLAS, PERMISSIVE } from './deriveLevelWorldLogic.fixture.js';

const L63_POLE = 'L63 flag 7: lightpole@112,272 cleared';
const certify = (regions, opts = {}, rules = RULES) =>
    certifyPlaythroughMaze(rules, HELPERS, { native: true, atlas: ATLAS, permissive: PERMISSIVE, rows: true, regions, ...opts });
const rowOf = (out, region, name) => out.rows.filter((r) => r.kind === 'location' && r.region === region && r.name === name
    && r.arrival === 'entrance');

describe('certifier: a member\'s own rows from its fresh entrance (N4)', () => {
    const FRESH = 'no AP crossing into level_63__r6c9 from outside its world admits this arrival';

    it('L63 r6c9: its lightpole row is ACCEPTED by two names, and only on the STRICTER side (the maze false, the AP rule true)', () => {
        const out = certify(['level_63__r6c9']);
        const [row] = rowOf(out, 'level_63__r6c9', L63_POLE);
        expect(row.verdict).toBe('accepted');
        expect([...row.by].sort()).toEqual([FRESH, 'Progressive Swim'].sort());
        expect(row.counts.ownEvent).toBeGreaterThan(0); // (ii): its entrance (8,18) is the L65 pocket landing
        expect(out.problems.filter((p) => p.includes(`@ ${L63_POLE}`))).toEqual([]);
        // the excused points are the ones the mutant reports, and they are all STRICTER: derived (the maze) false, atlas (AP) true
        const mutant = certify(['level_63__r6c9'], { entranceLandingTerms: false });
        const reds = mutant.problems.filter((p) => p.startsWith(`level_63__r6c9 @ ${L63_POLE} holding`));
        expect(reds).toEqual([`level_63__r6c9 @ ${L63_POLE} holding [Ghost Spear,Progressive Swim]: derived false, atlas true`]);
    }, 120_000);

    it('L57 (one region, no level world) is untouched: its Tentacled Beast stays accepted by the Swim', () => {
        const name = 'Level 057 - Tentacled Beast';
        const out = certify(['level_57']);
        expect(rowOf(out, 'level_57', name).map((r) => [r.verdict, r.by])).toEqual([['accepted', ['Progressive Swim']]]);
    }, 120_000);

    // L99 r7c5's entrance is a game landing, a member of its level world. Both plants differ from the world at points with
    // only one of the Ghost Spear and the Sword, or neither.
    const L99_LOCK = 'L99 flag 0: lock@80,96 cleared';
    const plant = (rule) => {
        const copy = structuredClone(RULES);
        copy.regions['1'].level_99__r7c5.locations.find((l) => l.name === L99_LOCK).access_rule = rule;
        return certify(['level_99__r7c5'], {}, copy);
    };

    it('L99 r7c5\'s lock agrees, and the entrance terms apply to it (the plants below are not vacuous)', () => {
        const [row] = rowOf(certify(['level_99__r7c5']), 'level_99__r7c5', L99_LOCK);
        expect(row.verdict).toBe('agrees');
        expect(row.counts.ownEvent).toBeGreaterThan(0); // its entrance is a game landing: (ii) applies
    }, 120_000);

    it('a LOOSER row (derived true, the AP rule false) at a landing-entrance is still a PROBLEM', () => {
        const out = plant({ rule: 'Has', args: { item_name: 'Progressive Sword' } }); // drops the Ghost Spear arm
        expect(rowOf(out, 'level_99__r7c5', L99_LOCK).map((r) => r.verdict)).toEqual(['problem']);
        expect(out.problems).toContain(`level_99__r7c5 @ ${L99_LOCK} holding [Ghost Spear]: derived true, atlas false`);
    }, 120_000);

    it('a STRICTER row (the AP rule True_ where the world needs a weapon) is never a silent agree: excused by name or a problem', () => {
        const out = plant({ rule: 'True_' });
        const [row] = rowOf(out, 'level_99__r7c5', L99_LOCK);
        expect(row.verdict).not.toBe('agrees');
        if (row.verdict === 'accepted') expect(row.by.length).toBeGreaterThan(0); // the implied items every AP route into r7c5 needs
    }, 120_000);

    it('no production file passes `entranceLandingTerms` (only its definition names it)', () => {
        const REPO = new URL('../../../../', import.meta.url).pathname;
        const files = [];
        const walk = (d) => {
            for (const n of readdirSync(d)) {
                if (n === 'node_modules' || n.startsWith('.')) continue;
                const p = join(d, n);
                if (statSync(p).isDirectory()) walk(p);
                else if (/\.m?js$/.test(n) && !/\.(test|slow\.test|train\.test|calib\.test)\.m?js$/.test(n)) files.push(p);
            }
        };
        for (const d of ['frontend/modules', 'scripts']) walk(join(REPO, d));
        const naming = files.filter((f) => /\bentranceLandingTerms\b/.test(readFileSync(f, 'latin1'))).map((f) => relative(REPO, f));
        expect(naming).toEqual(['frontend/modules/mazeRoom/tileSpike/certifyPlaythroughMaze.js']);
    });
});
