/**
 * SEEDLING HAMMER-PHASE L40-SHORTCUTS (⚖ the maintainer 2026-12-29) — two exact shortcuts, asked only without a work limit:
 *  - `APPROACH_SAME_HIT`: an approach to an ice turret that begins with all the keys of an earlier one up to its hit is not played;
 *  - `DASH_LEG_STOP`: a dash try is stopped once one of its legs passes `PREVIEW_AGREEMENT_BOUND`.
 * Every answer row asks the same question with the switch OFF and ON and wants the same answer, refusal text and tally included.
 *
 * MUTANTS, each caught here unless a file is named:
 *  (a) a try's last two keys before the hit are not compared        -> 'the refused rooms'
 *  (b) the wait is not part of the name a walk is kept under        -> 'the refused rooms'
 *  (c) the skipped try is not counted as a fork                     -> 'the solved room'
 *  (d) the routes' first keys are not compared                      -> 'the refused rooms'
 *  (n) an error while looking ahead at a route ends the solve        -> 'an error while looking ahead' (both rows)
 *  (e) either shortcut is asked under a deadline                    -> 'a work limit'
 *  (f) the stop is one tick early (`>=`)                            -> 'a leg of exactly the bound'
 *  (g) a leg's count runs on over the corner                        -> 'counts each leg by itself'
 *  (h) the first try over the bound is stopped too                  -> 'the dash search'
 *  (i) the stop is asked in a calm room                             -> hammerCalmDash.test.js, 'a try on which a puncher is killed'
 *  (j) the stop is asked with a standing tail                       -> 'a standing tail'
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { DEFAULT_TOLERANCE } from './botDriverV1.js';
import { levelSourceFromAtlas } from './levelSource.js';
import { bootAtTile, emptyLevel, oelAtTile, withEntities, withTerrain } from './procgenLevel.js';
import { bootStaging } from './procgenOracle.js';
import { PRE_SWORD_ITEMS } from './procgenPalette.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import {
    APPROACH_SAME_HIT, APPROACH_SAME_HIT_COUNTS, DASH_LEG_STOP, DASH_LEG_STOP_COUNTS, PREVIEW_AGREEMENT_BOUND,
    approachKillForCorpse, legPassesBound, planSwordDash, previewWalk, withApproachSameHit, withDashLegStop, withSolveDeadline,
} from './solverBot.js';
import { createRunForStaging } from './tapeRunner.js';

/** A one-screen room: an ice turret, a wall across row 5 with one gap, the player below it, a sword in hand. */
function turretRoom({ turret, start, gap }) {
    const walls = Array.from({ length: 8 }, (_, i) => i + 1).filter((tx) => tx !== gap).map((tx) => ({ tx, ty: 5, terrain: 'wall' }));
    const record = withEntities(withTerrain(emptyLevel({ level: 0 }), walls), [{ type: 'iceturret', ...oelAtTile(...turret) }]);
    const staging = bootStaging({ boot: bootAtTile(record, ...start), items: { ...PRE_SWORD_ITEMS, hasSword: true } });
    const source = levelSourceFromAtlas({ levels: [record] });
    return (played) => {
        const run = createRunForStaging(structuredClone(staging), source);
        for (const held of played) run.advance(held);
        return run;
    };
}

/**
 * The approach in `room` with the shortcut `on`: its record and keys, or its refusal, and how many tries were skipped.
 * `forked` may wrap each fork it is handed.
 */
function approach(room, on, forked = (run) => run) {
    const at = turretRoom(room);
    const run = at([]);
    const keys = [];
    const play = (held) => { keys.push(held); run.advance(held); };
    const [turret] = run.entities('turrets').keys();
    const before = APPROACH_SAME_HIT_COUNTS.skipped;
    let answer;
    try {
        const record = withApproachSameHit(on, () => approachKillForCorpse(run, keys, { corpse: { turret, dir: { dx: 0, dy: -1 } } }, {
            what: 'approach', goal: null, fork: () => forked(at(keys)), equip: () => {},
            walkTo: (_goal, p) => { for (const sm of previewWalk(run, [p], DEFAULT_TOLERANCE).samples) if (sm.held) play(sm.held); },
        }));
        answer = { record, keys: keys.map((held) => [...held].sort()) };
    } catch (e) {
        answer = { refusal: e.message };
    }
    return { answer, skipped: APPROACH_SAME_HIT_COUNTS.skipped - before };
}

/** Rooms no try gets through (found by a random search for rooms that catch mutants (a) and (d)), and one a try does. */
const REFUSED = [{ turret: [2, 2], start: [5, 6], gap: 5 }, { turret: [3, 3], start: [5, 6], gap: 5 }, { turret: [2, 3], start: [2, 7], gap: 2 }];
const SOLVED = { turret: [6, 2], start: [7, 7], gap: 1 };

/** hammerDashShape's recorded L40 corridor, and one straight leg in it: over the bound undashed, under it with a long window. */
const PIT = JSON.parse(readFileSync(new URL('./fixtures/dash-shape/sweep-392-l40.json', import.meta.url), 'utf8'));
const pitRun = () => createRunForStaging(PIT.staging, levelSourceFromAtlas({ levels: PIT.records }), { scratchPersistence: PIT.scratchPersistence });
const LEG = [{ x: 440, y: 680 }];

function dash(on, opts = {}) {
    const before = DASH_LEG_STOP_COUNTS.stopped;
    const plan = withDashLegStop(on, () => planSwordDash(pitRun(), LEG, { tolerance: DEFAULT_TOLERANCE, ...opts }));
    return { plan, stopped: DASH_LEG_STOP_COUNTS.stopped - before };
}
/** A deadline that never trips, and what it was asked. */
const counting = () => {
    const asked = [];
    return { asked, shouldStop: (site) => { asked.push(site); return false; } };
};

describe('L40-SHORTCUTS: the switches', () => {
    for (const [name, sw, withIt] of [['APPROACH_SAME_HIT', APPROACH_SAME_HIT, withApproachSameHit], ['DASH_LEG_STOP', DASH_LEG_STOP, withDashLegStop]]) {
        it(`${name} ships ON, \`=0\` turns it off, the scope restores it, and the page's channel knows it`, () => {
            const was = sw.enabled;
            expect(was).toBe(globalThis.process?.env?.[`SEEDLING_${name}`] !== '0');
            expect(withIt(false, () => sw.enabled)).toBe(false);
            expect(withIt(true, () => sw.enabled)).toBe(true);
            expect(sw.enabled).toBe(was);
            expect(SOLVER_ENV_NAMES).toContain(`SEEDLING_${name}`);
        });
    }
});

describe('L40-SHORTCUTS: an approach that begins like one that was hit (APPROACH_SAME_HIT)', () => {
    it('the refused rooms: the same refusal, tallies and forks included, with tries skipped', () => {
        let skipped = 0; // in the second room only a broken version skips
        for (const room of REFUSED) {
            const off = approach(room, false);
            const on = approach(room, true);
            expect(off.answer.refusal).toMatch(/is hitless — \d+ fork\(s\)/);
            expect(on.answer).toEqual(off.answer);
            expect(off.skipped).toBe(0);
            skipped += on.skipped;
        }
        expect(skipped).toBeGreaterThan(0);
    }, 120_000);

    it('the solved room: the same try is accepted, with the same keys and the same count of tries', () => {
        const off = approach(SOLVED, false);
        const on = approach(SOLVED, true);
        expect(off.answer.record.corpseOnly).toBe(true);
        expect(on.answer).toEqual(off.answer);
        expect(on.skipped).toBeGreaterThan(0);
    }, 60_000);
});

describe('L40-SHORTCUTS: an error while looking ahead (APPROACH_SAME_HIT)', () => {
    // `staged` looks from a fresh fork, `waited` from the end of a wait; the search's own planning is left alone
    it.each(['staged', 'waited'])('an error while looking ahead in `%s` is no answer: the solve ends as with the switch OFF', (where) => {
        let thrown = 0;
        const breaking = (run) => new Proxy(run, { get(target, key) {
            if (key === 'world' && new RegExp(`\\b${where}\\b`).test(new Error().stack)) {
                thrown += 1;
                throw new Error('not a planner\'s refusal');
            }
            return Reflect.get(target, key);
        } });
        const off = approach(SOLVED, false);
        const on = approach(SOLVED, true, breaking);
        expect(thrown).toBeGreaterThan(0);
        expect(off.answer.record.corpseOnly).toBe(true);
        expect(on.answer).toEqual(off.answer);
        expect(on.skipped).toBe(0);
    }, 60_000);
});

describe('L40-SHORTCUTS: a dash try whose leg is over the bound (DASH_LEG_STOP)', () => {
    it('the dash search: the same plan and the same verdict on every try; only the first try over the bound is played whole', () => {
        const off = dash(false);
        const on = dash(true);
        const { candidates: tries, ...plan } = on.plan;
        const { candidates: offTries, ...offPlan } = off.plan;
        expect(plan.plan).not.toBeNull();
        expect({ ...plan, plan: { ...plan.plan, ticks: [...plan.plan.ticks] } }).toEqual({ ...offPlan, plan: { ...offPlan.plan, ticks: [...offPlan.plan.ticks] } });
        const verdict = (c) => [c.at, c.prefix, c.certified, c.kind ?? null];
        expect(tries.map(verdict)).toEqual(offTries.map(verdict));
        const over = tries.filter((c) => c.kind === 'leg-bound');
        const offOver = offTries.filter((c) => c.kind === 'leg-bound');
        // the trace quotes the first one's reason, so that one is today's row
        expect(over[0]).toEqual(offOver[0]);
        expect(over[0].ticks).toBeGreaterThan(PREVIEW_AGREEMENT_BOUND);
        expect(off.stopped).toBe(0);
        expect(on.stopped).toBe(over.length - 1);
        expect(on.stopped).toBeGreaterThan(0);
        expect(over.slice(1).every((c) => c.ticks === null && c.why.includes(`${PREVIEW_AGREEMENT_BOUND} tick(s)`))).toBe(true);
    }, 60_000);

    const stopsAt = (legs) => {
        const stop = legPassesBound();
        return legs.flatMap((n, wp) => Array.from({ length: n }, () => ({ wp }))).findIndex(stop);
    };
    it('a leg of exactly the bound is not stopped, one more tick is', () => {
        expect(stopsAt([PREVIEW_AGREEMENT_BOUND])).toBe(-1);
        expect(stopsAt([PREVIEW_AGREEMENT_BOUND + 1])).toBe(PREVIEW_AGREEMENT_BOUND);
    });
    it('counts each leg by itself', () => {
        expect(stopsAt([PREVIEW_AGREEMENT_BOUND, PREVIEW_AGREEMENT_BOUND])).toBe(-1);
        expect(stopsAt([10, PREVIEW_AGREEMENT_BOUND + 1])).toBe(10 + PREVIEW_AGREEMENT_BOUND);
    });
    it('a standing tail: nothing is stopped', () => {
        expect(dash(true, { stand: { ticks: 1, keys: null } }).stopped).toBe(0);
    }, 60_000);
});

describe('L40-SHORTCUTS: a work limit', () => {
    it('neither shortcut is asked while one is active, and it is asked the same questions as with both OFF', () => {
        const under = (fn, on) => {
            const limit = counting();
            const got = withSolveDeadline({ shouldStop: limit.shouldStop, fineCheckpoints: true }, () => ({ out: fn(on) }));
            return { ...got.out, asked: limit.asked };
        };
        const [offA, onA] = [false, true].map((on) => under((v) => approach(SOLVED, v), on));
        expect(onA).toEqual(offA);
        expect(onA.skipped).toBe(0);
        expect(onA.asked.length).toBeGreaterThan(0);
        const [offD, onD] = [false, true].map((on) => under(dash, on));
        expect(onD.stopped).toBe(0);
        expect(onD.asked).toEqual(offD.asked);
        expect(onD.plan.candidates).toEqual(offD.plan.candidates);
    }, 120_000);
});
