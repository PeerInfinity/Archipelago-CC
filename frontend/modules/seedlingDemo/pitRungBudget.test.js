/**
 * seedlingDemo/pitRungBudget.test — ⛓ hammer-phase PIT RUNG BUDGET (inside `PIT_LANDING_PICK`, OFF; slice
 * `seedling-hammer-pit-budget`, report `CC/docs/cloud-reports/seedling-hammer-pit-budget.md`).
 *
 * The rung (`execReachPitLandingPick`) had no per-sibling budget: under the page's work budget one expensive sibling
 * spent what the pass had left, the budget latched, every later sibling refused at once and the pass came back
 * budget-CUT. Now each sibling attempt runs on a share of the units its pass has left (`pitSiblingShare`, read through
 * the pass deadline's `shouldStop.unitsLeft()`); a sibling over its share is a failed try and the goal's own plan stands.
 *
 * The solve rows USE the committed tape `r9-solve-15`'s staging in L16 (the pit-catch rows' witness: the goal pit (12,3)
 * lands hit, its sibling (13,3) lands clear) with the source guard narrowed to that one sibling, and a COUNTING
 * `shouldStop` (no clock) whose `unitsLeft` the row sets.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { loadTape } from './fixtures/index.js';
import { atlasLevelSource } from './levelSource.js';
import { solveSegment } from './solverBot.js';
import { PIT_LANDING_PICK, PIT_LANDING_PICK_COUNTS, pitSiblingShare, resetPitLandingPickCounts, withPitLandingPick }
    from './pitLandingPick.js';
import { createWorkClock, passShouldStop } from './jsRuntimeSolver.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';

// ⛓ PIT HITLESS COST (slice `seedling-hammer-pit-cost`): these rows pin the SEARCH-redrive variant of the share (one share
// kept back); `reuseTry` (the kept try replayed, no share kept back) is `pitHitlessCost.test.js`'s.
let reuseTry0;
beforeAll(() => { reuseTry0 = PIT_LANDING_PICK.reuseTry; PIT_LANDING_PICK.reuseTry = false; });
afterAll(() => { PIT_LANDING_PICK.reuseTry = reuseTry0; });

describe('PIT RUNG BUDGET — pitSiblingShare: an equal share of what is left, one share kept for the redrive', () => {
    it('left / (remaining + 1), floored; no deadline (null) is uncapped; a share never shrinks along the list', () => {
        expect(pitSiblingShare(null, 3)).toBeNull();
        expect(pitSiblingShare(undefined, 3)).toBeNull();
        expect(pitSiblingShare(Infinity, 3)).toBeNull();
        expect(pitSiblingShare(700, 1)).toBe(350);
        expect(pitSiblingShare(2034, 6)).toBe(290);
        expect(pitSiblingShare(-5, 2)).toBe(0);
        // every sibling spending its whole share: the shares never shrink, and the last leaves one share for the redrive
        let left = 1000;
        const shares = [];
        for (let rem = 5; rem >= 1; rem -= 1) {
            const s = pitSiblingShare(left, rem);
            shares.push(s);
            left -= s;
        }
        expect(shares).toEqual([166, 166, 167, 167, 167]);
        expect(left).toBeGreaterThanOrEqual(Math.max(...shares));
    });

    it('`siblingBudget: false` (the mutant\'s knob) is uncapped', () => {
        const was = PIT_LANDING_PICK.siblingBudget;
        PIT_LANDING_PICK.siblingBudget = false;
        try { expect(pitSiblingShare(700, 1)).toBeNull(); } finally { PIT_LANDING_PICK.siblingBudget = was; }
    });

    it('a pass deadline says what it has left (`unitsLeft`): the budget, or the window when it counts every ask; asking spends nothing', () => {
        const dashless = { pass: 'dashless', stop: 'all' };
        const full = { pass: 'full', stop: 'window' };
        const work = createWorkClock();
        const s = passShouldStop(dashless, { budgetWork: 10, work });
        expect(s.unitsLeft()).toBe(10);
        s('walk');
        s('walk');
        expect([s.unitsLeft(), s.unitsLeft(), work.units]).toEqual([8, 8, 2]);
        expect(Object.keys(s)).toEqual([]); // not enumerable
        const w = passShouldStop(full, { budgetWork: 10, windowWork: 3, planInHand: true, work: createWorkClock() });
        expect(w.unitsLeft()).toBe(3);
        for (let i = 0; i < 5; i += 1) w('walk');
        expect(w.unitsLeft()).toBe(0);
        expect(passShouldStop(dashless, { budgetWork: null, work })).toBeNull(); // no budget: no deadline, nothing to read
    });
});

const levelSource = atlasLevelSource();
const staging = { ...stagingFromTape(loadTape('r9-solve-15')), boot: { level: 16, x: 232, y: 88 } };
// the goal pit and ONE allowed sibling (the source guard's field, narrowed): own (12,3) is hit, (13,3) lands clear
const goal = (pitSiblings) => ({ kind: 'reach-pit', pit: { tx: 12, ty: 3, x: 192, y: 48 }, ...(pitSiblings ? { pitSiblings } : {}) });

/**
 * One solve under a counting deadline: `left` = the units the "pass" has in all (`unitsLeft` = left − asked; `null` =
 * a deadline that does not say), `stopAt` = the caller's own trip (every ask past it answers stop).
 */
function solve(on, g, { left = null, stopAt = Infinity } = {}) {
    let asked = 0;
    const shouldStop = () => {
        asked += 1;
        return asked > stopAt;
    };
    if (left !== null) Object.defineProperty(shouldStop, 'unitsLeft', { value: () => Math.max(0, left - asked) });
    resetPitLandingPickCounts();
    const out = withPitLandingPick(on, () => solveSegment({ run: createRunForStaging(staging, levelSource), goals: [g],
        name: 'pit-rung-budget', boot: staging.boot, forkRun: () => createRunForStaging(staging, levelSource),
        shouldStop, fineCheckpoints: true }));
    return { out, asked, keys: out.perTick.map((h) => [...h].sort().join('+')), note: PIT_LANDING_PICK_COUNTS.rows.at(-1) };
}

describe('PIT RUNG BUDGET — a sibling over its share (r9-solve-15 in L16, one sibling allowed)', () => {
    it('OFF: the goal\'s own plan, 171 ticks, 59 units — the rung never runs', () => {
        const off = solve(false, goal(null), { left: 100 });
        expect([off.keys.length, off.asked, off.out.deadline]).toEqual([171, 59, undefined]);
        expect(off.note).toBeUndefined();
    }, 300_000);

    it('ON, 100 units in all: the sibling\'s share is 20 (41 left / 2), it runs over and is a FAILED try; the own plan stands key for key OFF and the pass is NOT tripped', () => {
        const off = solve(false, goal(null), { left: 100 });
        const on = solve(true, goal([[12, 3], [13, 3]]), { left: 100 });
        expect(on.keys).toEqual(off.keys);
        expect(on.out.deadline).toBeUndefined(); // the share's trip is the sibling's, never the segment's latch
        expect(on.out.records.find((r) => r.goal === 'reach-pit').landingPick).toBeUndefined();
        expect(on.note.picked).toBeNull();
        expect(on.note.tried).toHaveLength(1);
        const [row] = on.note.tried;
        expect([row.tile, row.ok, row.share, row.overShare]).toEqual([[13, 3], false, 20, true]);
        expect(row.units).toBeGreaterThan(20);
        expect(row.units).toBeLessThan(30); // each site asks once more after the share, then latches
        expect(on.asked).toBe(59 + row.units);
        expect([PIT_LANDING_PICK_COUNTS.asked, PIT_LANDING_PICK_COUNTS.tried, PIT_LANDING_PICK_COUNTS.picked]).toEqual([1, 1, 0]);
    }, 300_000);

    it('ON, a deadline that does not say what it has left: uncapped, the note rows carry no share (the rung as before)', () => {
        // the caller trips its own bound at 100 units: the sibling refuses on THAT, and the caller's latch is kept
        const on = solve(true, goal([[12, 3], [13, 3]]), { left: null, stopAt: 100 });
        const off = solve(false, goal(null), { left: null });
        expect(on.keys).toEqual(off.keys);
        const [row] = on.note.tried;
        expect([row.ok, 'share' in row, 'units' in row, 'overShare' in row]).toEqual([false, false, false, false]);
        expect(on.out.deadline?.tripped).toBe(true);
    }, 300_000);

    it('ON, the caller\'s own bound trips INSIDE a capped sibling: the caller\'s latch stays (the segment reports it), the own plan stands', () => {
        const off = solve(false, goal(null), { left: null });
        const on = solve(true, goal([[12, 3], [13, 3]]), { left: 10_000, stopAt: 100 });
        expect(on.keys).toEqual(off.keys);
        const [row] = on.note.tried;
        expect([row.ok, row.overShare ?? false]).toEqual([false, false]);
        expect(row.share).toBe(Math.floor((10_000 - 59) / 2));
        expect(on.out.deadline?.tripped).toBe(true);
    }, 300_000);
});
