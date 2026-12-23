/**
 * ⛓⛓ rules-near-side-fixes (⚖ the maintainer 2026-12-21, "All three") — an event earned in TWO places. L60's lock and L101's pole are
 * set by the game from a second sub-region too (slice rules-strict-walkins: L60 from r5c9 with the Ghost Spear alone, tick 479;
 * L101 from r4c9 by one Spear thrust, tick 18), so the rules carry a CREDIT there (`seedlingObstacleEvents.eventCreditAt`: its own
 * name, the SAME item and flag, `credit_of`). ⛓ rules-pole-credits (⚖ the maintainer 2026-12-22 "Fix it"): L62's (7,12) and L63's
 * (4,5) pole, lit by a button in another level AND by a thrust where they stand, have one too: the maze raises the event
 * there, and `locationHere` reads the credit as its place. The pins, each with the mutant that undoes it:
 *   - the certifier asks an event's row whether the walk reaches ANY of its places (`creditPlacesOf`): with the credits, the two
 *     walk-in rows the slice rules-checker-fixes left OPEN close; the same document without its credits reopens them by name;
 *   - a credit is priced by its event's own rows (`pricedAsCredit`): never "not priced";
 *   - an event's rule is the Or of its places' rules: a credit makes holding the event possible in more states, never fewer;
 *   - the runtime reads ONE event per flag (`runtimeEventsOf` skips a credit), so the collector collects the event's own location,
 *     once, from either side; a credit read as an event would be a second event on one flag;
 *   - the maze preset keeps a credit while it keeps its event (`neededEvents`, by item).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { certifyPlaythroughMaze } from './certifyPlaythroughMaze.js';
import HELPERS from './maze_tiles.helpers.json' with { type: 'json' };
import { runtimeEventsOf } from '../../flashPanel/seedlingPlaybackController.js';
import { neededEvents } from '../../../../scripts/procgen/make-seedling-playthrough-maze.mjs';

const ATLAS = JSON.parse(readFileSync(new URL('../../flashPanel/atlases/seedling-playthrough.json', import.meta.url), 'utf8'));
const RULES = JSON.parse(readFileSync(new URL('../../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json', import.meta.url), 'utf8'));
const levelRegions = (doc, n) => Object.keys(doc.regions['1']).filter((r) => r.split('__')[0] === `level_${n}`);
const certify = (doc, n) => certifyPlaythroughMaze(doc, HELPERS, { native: true, atlas: ATLAS, regions: levelRegions(doc, n) });
const credits = (doc) => Object.entries(doc.regions['1']).flatMap(([region, r]) => (r.locations ?? [])
    .filter((l) => l.credit_of !== undefined).map((l) => ({ region, ...l })));
const withoutCredits = () => {
    const copy = structuredClone(RULES);
    for (const r of Object.values(copy.regions['1'])) r.locations = (r.locations ?? []).filter((l) => l.credit_of === undefined);
    return copy;
};
const REOPENED = {
    60: 'level_60__r5c0 @ L60 flag 0: lock@128,80 cleared (walk-in from level_60__r5c9) holding [Ghost Spear]: derived true, atlas false',
    101: 'level_101__r4c2 @ L101 flag 0: lightpole@144,64 cleared (walk-in from level_101__r4c9) holding [Ghost Spear]: derived true, atlas false',
};

describe('an event earned in two places', () => {
    it('the maze preset carries the credits, each holding its event\'s item', () => {
        expect(credits(RULES).map((c) => [c.region, c.item.name, c.event_id])).toEqual([
            ['level_60__r5c9', 'L60 flag 0: lock@128,80 cleared', 'flag:L60:0'],
            ['level_62', 'L62 flag 0: lightpole@120,200 cleared', 'flag:L62:0'],
            ['level_63__r0c1', 'L63 flag 1: lightpole@64,88 cleared', 'flag:L63:1'],
            ['level_101__r4c9', 'L101 flag 0: lightpole@144,64 cleared', 'flag:L101:0'],
        ]);
    });

    for (const n of [60, 101]) {
        it(`L${n}: the certifier finds nothing open (the walk-in reaches the credit), and the same rules without it reopen the row`, () => {
            expect(certify(RULES, n).problems).toEqual([]);
            expect(certify(withoutCredits(), n).problems).toEqual([REOPENED[n]]);
        });
    }

    // The event's first place is a button in ANOTHER level, so the pole's own cut is priced at the credit, or at nothing.
    const POLE_ROOMS = { 62: 'L62 flag 0: lightpole@120,200 cleared', 63: 'L63 flag 1: lightpole@64,88 cleared' };
    const certifyAll = (doc) => certifyPlaythroughMaze(doc, HELPERS, { native: true, atlas: ATLAS, rows: true,
        regions: [61, 62, 63].flatMap((n) => levelRegions(doc, n)) });
    it('L62, L63: the struck pole is judged at its credit, agreeing with the Spear; the same rules without it name the pole\'s event', () => {
        const { problems, rows } = certifyAll(RULES);
        expect(problems).toEqual([]);
        const without = certifyAll(withoutCredits()).problems;
        for (const [n, event] of Object.entries(POLE_ROOMS)) {
            const credit = credits(RULES).find((c) => c.credit_of === event);
            const judged = rows.filter((r) => JSON.stringify(r).includes(credit.name));
            expect(judged.length, credit.name).toBeGreaterThan(0);
            expect(without.filter((p) => p.startsWith(`level_${n}`) && p.includes(event) && p.includes('no AP location of that name')).length, event).toBeGreaterThan(0);
        }
    });

    it('a credit ADDS a place: holding the event is possible where EITHER place\'s rule held (the Or), never only the credit\'s', () => {
        // An inventory that holds an event whose rule it fails is no AP state (`impossibleSkipped`). With the credit, the
        // event's rule is the Or of its places, so FEWER points are impossible at the primary's row, and those points move to
        // the own-event skips; the row's points dropped in all stay the same. Mutant: the credit's rule replacing the event's
        // own (`eventRule.set(item, rule)`) makes MORE of them impossible.
        const at = (doc, n) => {
            const c = certify(doc, n);
            const own = (list) => list.filter((s) => s.label.includes(' @ ') && !s.label.includes('(walk-in')
                && s.label.split(' @ ')[1] === credits(RULES).find((x) => x.region.startsWith(`level_${n}__`)).credit_of)
                .reduce((t, s) => t + s.points, 0);
            return { skipped: own(c.skipped), impossible: own(c.impossibleSkipped) };
        };
        for (const n of [60, 101]) {
            const withC = at(RULES, n), without = at(withoutCredits(), n);
            expect(withC.skipped + withC.impossible).toBe(without.skipped + without.impossible);
            expect(withC.impossible).toBeLessThanOrEqual(without.impossible);
        }
        expect(at(RULES, 60).impossible).toBeLessThan(at(withoutCredits(), 60).impossible);
    });

    it('the runtime reads one event per flag: the event\'s own location, never its credit', () => {
        const flags = runtimeEventsOf(RULES).events.filter((e) => ['flag:L60:0', 'flag:L101:0'].includes(e.eventId));
        expect(flags.map((e) => e.location)).toEqual(['L60 flag 0: lock@128,80 cleared', 'L101 flag 0: lightpole@144,64 cleared']);
        const read = structuredClone(RULES);
        for (const r of Object.values(read.regions['1'])) for (const l of r.locations ?? []) delete l.credit_of;
        expect(runtimeEventsOf(read).events.filter((e) => e.eventId === 'flag:L60:0')).toHaveLength(2);
    });

    it('the maze preset keeps a credit with its event, by item, and drops both together', () => {
        const layer = (events) => ({ events, internalExitRules: [], internalExitGates: [], exitGates: [] });
        const ev = { name: 'E', access_rule: null };
        const credit = { name: 'E (from s)', item: 'E', access_rule: null };
        expect(neededEvents(layer([ev, credit]), (n) => n === 'E').map((e) => e.name)).toEqual(['E', 'E (from s)']);
        expect(neededEvents(layer([ev, credit]), () => false)).toEqual([]);
    });
});
