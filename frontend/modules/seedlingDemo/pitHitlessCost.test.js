/**
 * seedlingDemo/pitHitlessCost.test — ⛓ hammer-phase PIT HITLESS COST (inside `PIT_LANDING_PICK`, OFF; slice
 * `seedling-hammer-pit-cost`, report `CC/docs/cloud-reports/seedling-hammer-pit-cost.md`).
 *
 * Two changes inside the rung (`execReachPitLandingPick`), each with a sub-knob for its mutant:
 *  - `reuseTry`: the picked sibling is driven by REPLAYING its kept try (the same keys from the same rewind tick, no
 *    search) instead of searching it again, so the share no longer keeps one back for a second search;
 *  - `starvedRetry`: a rung that picks nothing while a sibling ran over its share marks its pass's answer `pitStarved`
 *    and the pass row `limit: 'budget'`, so the page's expiry branch takes the held retry instead of playing the hit plan.
 *
 * The solve rows USE the committed tape `r9-solve-15`'s staging in L16 (the pit-budget rows' witness: the goal pit (12,3)
 * lands hit, its one allowed sibling (13,3) lands clear) under a COUNTING `shouldStop` (no clock).
 */
import { describe, expect, it } from 'vitest';

import { loadTape } from './fixtures/index.js';
import { atlasLevelSource } from './levelSource.js';
import { solveSegment } from './solverBot.js';
import { PIT_LANDING_PICK, PIT_LANDING_PICK_COUNTS, pitRungStarved, pitSiblingShare, pitStarvedHeldOpen, pitStarvedRetryAsks,
    resetPitLandingPickCounts, withPitLandingPick } from './pitLandingPick.js';
import { expiryAction } from './wasmPlayback.js';
import { answeredOf } from './hammerHitPlanRetryRows.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';

/** Run `fn` with the sub-knob `key` of `PIT_LANDING_PICK` set to `value`, restoring it. */
function withKnob(key, value, fn) {
    const was = PIT_LANDING_PICK[key];
    PIT_LANDING_PICK[key] = value;
    try { return fn(); } finally { PIT_LANDING_PICK[key] = was; }
}

describe('PIT HITLESS COST — the share keeps nothing back for a second search (`reuseTry`)', () => {
    it('(left - 1) / remaining, floored (the pass\'s last unit is never shared out); the knob OFF (the mutant) keeps one share back as before', () => {
        expect(PIT_LANDING_PICK.reuseTry).toBe(true);
        expect(pitSiblingShare(700, 1)).toBe(699);
        expect(pitSiblingShare(2024, 6)).toBe(337);
        expect(pitSiblingShare(0, 2)).toBe(0);
        expect(pitSiblingShare(null, 3)).toBeNull();
        withKnob('reuseTry', false, () => {
            expect(pitSiblingShare(700, 1)).toBe(350);
            expect(pitSiblingShare(2023, 6)).toBe(289);
        });
    });
});

describe('PIT HITLESS COST — a starved rung asks the held retry (`starvedRetry`)', () => {
    const plan = { ok: true, kind: null, pitStarved: true, plan: { solution: [[]] } };
    it('`pitRungStarved`: a try over its share, and the knob on', () => {
        expect(pitRungStarved([{ ok: false, overShare: true }, { ok: false }])).toBe(true);
        expect(pitRungStarved([{ ok: false }, { ok: false, units: 4 }])).toBe(false);
        expect(pitRungStarved([])).toBe(false);
        withKnob('starvedRetry', false, () => expect(pitRungStarved([{ overShare: true }])).toBe(false));
    });

    it('the main thread\'s reads: OFF never; ON a starved PLAN only (no refusal, no divergence)', () => {
        withPitLandingPick(false, () => {
            expect(pitStarvedHeldOpen(plan, {})).toBe(false);
            expect(pitStarvedRetryAsks(plan, {})).toBe(false);
        });
        withPitLandingPick(true, () => {
            expect(pitStarvedHeldOpen(plan, {})).toBe(true);
            expect(pitStarvedRetryAsks(plan, {})).toBe(true);
            expect(pitStarvedRetryAsks({ ...plan, kind: 'divergence' }, {})).toBe(false);
            expect(pitStarvedHeldOpen({ ok: false, pitStarved: true }, {})).toBe(false);
            expect(pitStarvedHeldOpen({ ...plan, pitStarved: undefined }, {})).toBe(false);
            withKnob('starvedRetry', false, () => expect(pitStarvedHeldOpen(plan, {})).toBe(false));
        });
    });

    it('the page reads the switch from its URL (`?seedlingSolverEnv=SEEDLING_PIT_LANDING_PICK=1`)', () => {
        const scope = { location: { search: '?seedlingSolverEnv=SEEDLING_PIT_LANDING_PICK=1' } };
        withPitLandingPick(false, () => expect(pitStarvedRetryAsks(plan, scope)).toBe(true));
    });

    it('`expiryAction`: ON a starved plan with a pass unanswered and a retry left → retry; else provisional, as OFF', () => {
        withPitLandingPick(true, () => {
            expect(expiryAction({ provisional: plan, retries: 0, unanswered: true })).toBe('retry');
            expect(expiryAction({ provisional: plan, retries: 1, unanswered: true })).toBe('provisional');
            expect(expiryAction({ provisional: plan, retries: 0, unanswered: false })).toBe('provisional');
            expect(expiryAction({ provisional: { ...plan, pitStarved: false }, retries: 0, unanswered: true })).toBe('provisional');
        });
        withPitLandingPick(false, () => expect(expiryAction({ provisional: plan, retries: 0, unanswered: true })).toBe('provisional'));
    });

    it('`answeredOf` (the service\'s rule): ON a starved pass is not a final word, so the retry runs it again', () => {
        const passes = [{ pass: 'dashless' }, { pass: 'full' }];
        const res = { passes: [{ pass: 'dashless', ok: true, pitStarved: true, limit: 'budget' }, { pass: 'full', ok: false, kind: 'skipped' }] };
        withPitLandingPick(true, () => expect(answeredOf(res, passes)).toBe(0));
        withPitLandingPick(false, () => expect(answeredOf(res, passes)).toBe(2));
    });
});

const levelSource = atlasLevelSource();
const staging = { ...stagingFromTape(loadTape('r9-solve-15')), boot: { level: 16, x: 232, y: 88 } };
const goal = (pitSiblings) => ({ kind: 'reach-pit', pit: { tx: 12, ty: 3, x: 192, y: 48 }, ...(pitSiblings ? { pitSiblings } : {}) });

/** One solve under a counting deadline (`left` = the units in all, read through `unitsLeft`; null = it does not say). */
function solve(on, g, { left = null } = {}) {
    let asked = 0;
    const shouldStop = () => {
        asked += 1;
        return false;
    };
    if (left !== null) Object.defineProperty(shouldStop, 'unitsLeft', { value: () => Math.max(0, left - asked) });
    resetPitLandingPickCounts();
    const out = withPitLandingPick(on, () => solveSegment({ run: createRunForStaging(staging, levelSource), goals: [g],
        name: 'pit-hitless-cost', boot: staging.boot, forkRun: () => createRunForStaging(staging, levelSource),
        shouldStop, fineCheckpoints: true }));
    return { out, asked, keys: out.perTick.map((h) => [...h].sort().join('+')), note: PIT_LANDING_PICK_COUNTS.rows.at(-1),
        counts: { ...PIT_LANDING_PICK_COUNTS, rows: undefined } };
}

// the replay against the search redrive (two uncapped rungs, ~90 s): `pitHitlessCostReplay.train.test.js`
describe('PIT HITLESS COST — a starved rung (r9-solve-15 in L16, one sibling allowed)', () => {
    it('100 units in all: the sibling runs over its share, nothing is picked, the rung says it was STARVED', () => {
        const on = solve(true, goal([[12, 3], [13, 3]]), { left: 100 });
        const off = solve(false, goal(null), { left: 100 });
        expect(on.keys).toEqual(off.keys);
        expect([on.note.picked, on.note.starved, on.note.tried[0].overShare]).toEqual([null, true, true]);
        expect(on.counts.starved).toBe(1);
        withKnob('starvedRetry', false, () => {
            const quiet = solve(true, goal([[12, 3], [13, 3]]), { left: 100 });
            expect([quiet.note.starved, quiet.counts.starved]).toEqual([undefined, 0]);
        });
    }, 300_000);
});
