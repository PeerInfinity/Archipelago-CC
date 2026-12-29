/**
 * seedlingDemo/pitLandingPickCatch.test — ⛓ hammer-phase PIT RUNG CATCH (inside `PIT_LANDING_PICK`, OFF; slice
 * `seedling-hammer-pit-rung`, report `CC/docs/cloud-reports/seedling-hammer-pit-rung.md`).
 *
 * The rung's sibling attempt (`execReachPitLandingPick`) used to catch only `SolverRefusal`: any other solver/driver
 * error of ONE sibling escaped the rung and refused the whole leg, though the goal's own attempt had solved. Now
 * `pitSiblingTryFailure` names the classes that make a sibling a failed try; anything else still propagates.
 *
 * The solve rows USE the committed tape `r9-solve-15`'s staging in L16 (the pit-landing slow rows' witness: the goal pit
 * (12,3) lands hit, its sibling (13,3) lands clear) with the source guard narrowed to that one sibling. The throw is
 * INJECTED through the test's own `forkRun` (no seam in the solver): its 2nd call is the sibling's look-ahead fork, i.e.
 * inside the attempt, after the sibling's drive has already set `row.ok = joined = true`.
 */
import { describe, expect, it } from 'vitest';

import { loadTape } from './fixtures/index.js';
import { atlasLevelSource } from './levelSource.js';
import { AncestorCrossing, PendingDeclaration, SolverBotError, SolverRefusal, pitSiblingTryFailure, solveSegment }
    from './solverBot.js';
import { BotDriverV2Error } from './botDriverV2.js';
import { PhysicsV2Error } from './playerPhysicsV2.js';
import { ModelLimit } from './modelLimit.js';
import { PIT_LANDING_PICK_COUNTS, resetPitLandingPickCounts, withPitLandingPick } from './pitLandingPick.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';

describe('PIT RUNG CATCH — pitSiblingTryFailure: which throws make one sibling a failed try', () => {
    it('the solver, driver and model classes are named; a subclass of SolverRefusal is a refusal', () => {
        expect(pitSiblingTryFailure(new SolverRefusal('r'))).toBe('SolverRefusal');
        expect(pitSiblingTryFailure(new PendingDeclaration('p', {}))).toBe('SolverRefusal');
        expect(pitSiblingTryFailure(new BotDriverV2Error('d'))).toBe('BotDriverV2Error');
        expect(pitSiblingTryFailure(new SolverBotError('s'))).toBe('SolverBotError');
        expect(pitSiblingTryFailure(new PhysicsV2Error('p'))).toBe('PhysicsV2Error');
        expect(pitSiblingTryFailure(new ModelLimit('m', { limit: 'x', level: 1 }))).toBe('ModelLimit');
    });

    it('programming errors, a plain Error and a control signal are NOT caught (null: they propagate)', () => {
        for (const e of [new TypeError('t'), new ReferenceError('r'), new RangeError('g'), new SyntaxError('s'),
            new Error('plain'), new AncestorCrossing({ what: 'w' }, { to_level: 1 }), 'a string', undefined]) {
            expect(pitSiblingTryFailure(e)).toBeNull();
        }
    });
});

const levelSource = atlasLevelSource();
const staging = { ...stagingFromTape(loadTape('r9-solve-15')), boot: { level: 16, x: 232, y: 88 } };
// the goal pit and ONE allowed sibling (the source guard's field, narrowed): own (12,3) is hit, (13,3) lands clear
const goal = (pitSiblings) => ({ kind: 'reach-pit', pit: { tx: 12, ty: 3, x: 192, y: 48 }, ...(pitSiblings ? { pitSiblings } : {}) });

/** One solve; `forkRun`'s `throwAt`-th call throws `make()` (the injection), every other call is the staging's run. */
function solve(on, g, throwAt = null, make = null) {
    let calls = 0;
    const forkRun = () => {
        calls += 1;
        if (calls === throwAt) throw make();
        return createRunForStaging(staging, levelSource);
    };
    resetPitLandingPickCounts();
    const out = withPitLandingPick(on, () => solveSegment({ run: createRunForStaging(staging, levelSource), goals: [g],
        name: 'pit-rung-catch', boot: staging.boot, forkRun }));
    return { out, calls, keys: out.perTick.map((h) => [...h].sort().join('+')) };
}

describe('PIT RUNG CATCH — a sibling that throws (r9-solve-15 in L16, one sibling allowed)', () => {
    it('a BotDriverV2Error inside the sibling\'s attempt is a failed try: the goal\'s own plan stands, key for key OFF', () => {
        const off = solve(false, goal(null));
        const on = solve(true, goal([[12, 3], [13, 3]]), 2, () => new BotDriverV2Error('injected: the sibling\'s fork'));
        expect(on.calls).toBe(2); // the rewind, then the look-ahead fork (thrown): no redrive
        expect(on.keys).toEqual(off.keys);
        expect(on.out.records.find((r) => r.goal === 'reach-pit').landingPick).toBeUndefined();
        const note = PIT_LANDING_PICK_COUNTS.rows.at(-1);
        expect(note.picked).toBeNull();
        // ⛓ L6-BAIT (`BAIT_ALL_CHASERS`): the sibling's bait waits where no other living Bob can reach the player; was 246, unhit too
        expect(note.tried).toEqual([{ tile: [13, 3], ok: false, ticks: 226, hits: 0, level: 17, joined: true,
            error: 'BotDriverV2Error', refused: 'injected: the sibling\'s fork' }]);
        expect([PIT_LANDING_PICK_COUNTS.asked, PIT_LANDING_PICK_COUNTS.tried, PIT_LANDING_PICK_COUNTS.picked]).toEqual([1, 1, 0]);
    }, 300_000);

    it('a TypeError at the same point still throws out of the solve (a defect is never a failed try)', () => {
        expect(() => solve(true, goal([[12, 3], [13, 3]]), 2, () => new TypeError('injected: a defect')))
            .toThrow(TypeError);
    }, 300_000);
});
