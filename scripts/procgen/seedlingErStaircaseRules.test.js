/**
 * ⛓⛓ rules-er-arrival-charges (⚖ the maintainer 2026-12-21: L5 "No new tiles") — **NO SHUFFLED STAIRCASE
 * CARRIES A RULE THAT BELONGS TO THE PLACE IT LANDS ON.** Three layouts of the whole pool through the producer's compile
 * (vanilla and two cyclic matchings, so every arrival is landed on by three different staircases): each staircase's rule is
 * the same in all of them. Every pairing (25 matchings) is the train tier's, `seedlingErStaircaseRules.train.test.js`.
 *
 * The mutants put a landing charge back through the producer's own writers and must go red BY NAME; the condition that frees
 * an arrival (`arrivalTurnsRound`) refuses each room edit that opens a way past the hazard, and the compile's guard
 * (`unsealedTurnRounds`) names one that only the compiled rules show.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

import { staircaseContext, cyclicMatching, compileMatching, staircaseRules, arrivalCharges } from './seedlingErStaircaseRules.js';

const RULES = JSON.parse(readFileSync(new URL('../../frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json', import.meta.url), 'utf8'));
const TRUE = { rule: 'True_' };
const SWIM = { rule: 'Has', args: { item_name: 'Progressive Swim' } };
const L5 = { from: 12, door: 'stairsdown@96,240', level: 5, x: 16, y: 32 };
/**
 * L17's stairs landing in L16's armed lane, PLANTED: tile (7,3), where the game landed them until slice rules-l16-stairs-moved
 * (⚖ the maintainer 2026-12-22) moved L16's stairs outside the lane. No landing of the delivered map stands in a lane now.
 */
const IN_LANE = { from: 17, door: 'stairsup@32,48', level: 16, x: 112, y: 48 };

let ctx;
let layouts;
let turned;
let outside;
beforeAll(async () => {
    ctx = await staircaseContext();
    layouts = [0, 1, 2].map((k) => compileMatching(ctx, cyclicMatching(ctx.downs.length, k)));
    turned = ctx.P.turnRounds.map((r) => ({ ...r }));
    outside = ctx.P.turnRoundsOutsidePool.map((r) => ({ ...r }));
}, 300_000);

const rows = (l) => staircaseRules(ctx, l);
/** The layouts with extra departure gates ANDed on, as the producer writes them: the mutant arm. */
const withGates = (gatesOf) => layouts.map((l) => {
    const gates = gatesOf(l.doc);
    return rows(l).map((r) => {
        const mine = gates.filter((g) => `${g.region_id}/${g.exit_id}` === ctx.byId.get(r.id).from.join('/')).map((g) => g.rule);
        return mine.length ? { ...r, rule: { rule: 'And', children: [r.rule, ...mine] } } : r;
    });
});

describe('every shuffled staircase\'s rule is its departure part, whatever it is joined to', () => {
    it('over three layouts of the whole pool; every arrival is seen from a free staircase', () => {
        expect(ctx.downs.length).toBeGreaterThan(0);
        expect(new Set(layouts.map((l) => JSON.stringify([...l.partnerOf]))).size).toBe(layouts.length);
        for (const l of layouts) {
            expect(rows(l)).toHaveLength(2 * ctx.downs.length);
            expect(l.unsealed).toEqual([]);
        }
        expect(arrivalCharges(layouts.map(rows))).toEqual([]);
    });

    const never = () => ({ fits: false });
    it('MUTANT: the lethal-landing charge back on L5\'s water names that arrival', () => {
        const charges = arrivalCharges(withGates((doc) => ctx.P.playthroughLandingGates(doc, { turnRound: never })));
        expect(charges.length).toBeGreaterThan(0);
        for (const c of charges) expect(c).toMatch(/^the ARRIVAL beside L5:out_stairsup_16_16 charges the staircase that lands on it: \S+ costs .*Progressive Swim/);
    });
    it('MUTANT: a landing back in the rope lane names L16\'s arrival; the twin on its own door is a departure part, not a finding', () => {
        for (const l of layouts) expect(ctx.P.playthroughRopeEvents(l.doc, { turnRound: never }).exitGates).toEqual([]);
        const charges = arrivalCharges(withGates((doc) => ctx.P.playthroughRopeEvents(doc, { turnRound: never, landings: [IN_LANE] }).exitGates));
        expect(charges.length).toBeGreaterThan(0);
        for (const c of charges) expect(c).toMatch(/^the ARRIVAL beside L16:out_stairsdown_128_112 charges .*rope@32,16 cleared/);
    });
    it('a FUTURE staircase whose arrival needs its own charge fails by name, and so does one that could only hide it', () => {
        const row = (id, partner, rule) => ({ id, partner, name: id, rule });
        const charged = [[row('A', 'Y', SWIM), row('B', 'Z', TRUE)], [row('A', 'Z', TRUE), row('B', 'Y', SWIM)]];
        expect(arrivalCharges(charged)).toEqual([expect.stringMatching(/^the ARRIVAL beside Y charges .*: A costs Progressive Swim there and True_ beside Z/),
            expect.stringMatching(/^the ARRIVAL beside Y charges .*: B costs/)]);
        // Y is only ever landed on by departures that ask the Swim themselves: nothing shows, so nothing is claimed.
        expect(arrivalCharges([[row('A', 'Y', SWIM), row('B', 'Z', TRUE)], [row('A', 'Y', SWIM), row('B', 'Z', TRUE)]]))
            .toEqual([expect.stringMatching(/^the ARRIVAL beside Y: no free staircase was seen landing on it/)]);
    });
});

describe('the condition that frees an arrival (arrivalTurnsRound)', () => {
    it('frees exactly the staircase arrivals it fits, each by the walk the game witnessed', () => {
        expect(turned.map((r) => [r.writer, `L${r.landing.from}->L${r.landing.level}`, r.charge]).sort())
            .toEqual([['landing', 'L12->L5', SWIM]]);
        expect(turned.find((r) => r.writer === 'landing').why).toMatch(/`up` is back out of out_stairsup_16_16 at t8, unhurt/);
    });
    it('the arrivals outside the pool that fit it are listed, and keep their charge', () => {
        expect(outside.length).toBeGreaterThan(0);
        const exits = Object.values(RULES.regions['1']).flatMap((r) => r.exits);
        for (const r of outside) {
            expect(r.inPool).toBe(false);
            expect(r.landing.door).not.toMatch(/^stairs/);
            const into = exits.filter((e) => e.name.startsWith(`level_${r.landing.from}`) && e.connected_region === `${r.region_id}__${r.sub_region}`);
            expect(into.length, r.landing.door).toBeGreaterThan(0);
            for (const e of into) expect(ctx.P.sealImplies(e.access_rule, r.charge), e.name).toBe(true);
        }
    });

    const edit = (level, f) => { const d = structuredClone(ctx.atlas); f(d.regions.find((r) => r.region_id === level)); return d; };
    const ask = (doc, L, g, o) => ctx.P.arrivalTurnsRound(doc, L, g, o);
    it.each([['L5', L5, SWIM, 'level_5']])('%s: a room edit that opens a way past the hazard is refused, by name', (_n, L, g, level) => {
        expect(ask(ctx.atlas, L, g)).toMatchObject({ fits: true, inPool: true });
        const sub = ask(ctx.atlas, L, g).sub_region;
        const crossing = edit(level, (r) => { r.subgraph.internal_exits.find((e) => e.from === sub || e.to === sub).access_rule = TRUE; });
        expect(ask(crossing, L, g)).toMatchObject({ fits: false, why: expect.stringMatching(/the crossing \S+ -> \S+ cost\(s\) less than/) });
        const door = edit(level, (r) => { r.exits.push({ exit_id: 'out_mutant', entrance_tile: [0, 0], sub_region: sub }); });
        expect(ask(door, L, g)).toMatchObject({ fits: false, why: expect.stringMatching(/the door out_mutant/) });
        const loc = edit(level, (r) => { r.locations.push({ name: 'mutant', tile: [0, 0], sub_region: sub }); });
        expect(ask(loc, L, g)).toMatchObject({ fits: false, why: expect.stringMatching(/the location mutant/) });
        expect(ask(ctx.atlas, L, g, { walk: () => null })).toMatchObject({ fits: false, why: expect.stringMatching(/no held direction takes its door back/) });
    });

    it('SEALED is re-checked on the compiled rules: a way past, or an event location, that only they show is named', () => {
        const van = layouts[0].rules;
        expect(ctx.P.unsealedTurnRounds(van, turned)).toEqual([]);
        const open = structuredClone(van);
        open.regions['1'].level_5__r1c1.exits.find((e) => e.connected_region === 'level_5__r1c5').access_rule = TRUE;
        open.regions['1'].level_5__r1c1.locations.push({ name: 'a mutant event', access_rule: TRUE });
        const lines = ctx.P.unsealedTurnRounds(open, turned);
        expect(lines).toHaveLength(2);
        expect(lines.join('\n')).toMatch(/the arrival from L12 stairsdown@96,240\) is free, but "level_5__r1c1 -> level_5__r1c5" costs less/);
        expect(lines.join('\n')).toMatch(/the arrival from L12 stairsdown@96,240\) is free, but "a mutant event" costs less/);
    });
    it('no rule reads a region\'s reachability, so a freed region grants nothing by itself', () => {
        expect(JSON.stringify(layouts.map((l) => l.rules.regions))).not.toMatch(/"rule":"CanReach/);
    });
});
