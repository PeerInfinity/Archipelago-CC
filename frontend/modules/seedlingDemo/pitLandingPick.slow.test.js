/**
 * seedlingDemo/pitLandingPick.slow.test — ⛓⛓⛓ SEEDLING HAMMER-PHASE L16 PIT: the solve rows of `PIT_LANDING_PICK`
 * (OFF). The witness is a USE of a leg, not a constant of the rung: the committed tape `r9-solve-15`'s staging (the
 * Sword) booted in L16 beside its pit cluster, the goal the pit route steps 24/141 ask (`reach-pit` (12,3) → L17).
 * Measured on the model and the wasm game alike (`CC/docs/cloud-reports/seedling-hammer-l16-pit.md` § 3): that
 * landing is hit by `bob@96,32` on the landing tick.
 */
import { describe, expect, it } from 'vitest';

import { loadTape } from './fixtures/index.js';
import { atlasLevelSource } from './levelSource.js';
import { PIT_LANDING_PICK_COUNTS, resetPitLandingPickCounts, withPitLandingPick } from './pitLandingPick.js';
import { solveSegment } from './solverBot.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';

const levelSource = atlasLevelSource();
const staging = { ...stagingFromTape(loadTape('r9-solve-15')), boot: { level: 16, x: 232, y: 88 } };
const pitGoal = (tx, ty) => ({ kind: 'reach-pit', pit: { tx, ty, x: tx * 16, y: ty * 16 } });

function solve(on, goal) {
    const out = withPitLandingPick(on, () => solveSegment({ run: createRunForStaging(staging, levelSource), goals: [goal],
        name: 'pit-landing-pick', boot: staging.boot, forkRun: () => createRunForStaging(staging, levelSource) }));
    const run = createRunForStaging(staging, levelSource);
    for (const h of out.perTick) run.advance(h);
    return { out, run, keys: out.perTick.map((h) => [...h].sort().join('+')) };
}

describe('hammer-phase L16 PIT — PIT_LANDING_PICK, the solves', () => {
    it('OFF: the goal pit (12,3) lands in L17 and is hit by bob@96,32 on the landing tick', () => {
        const { out, run } = solve(false, pitGoal(12, 3));
        expect(run.level).toBe(17);
        expect(run.playerHits.map((h) => [h.t, h.level, h.id])).toEqual([[out.perTick.length, 17, 'bob@96,32']]);
        expect(out.records.find((r) => r.goal === 'reach-pit').landingPick).toBeUndefined();
    }, 120_000);

    it('ON: a sibling tile whose landing (and its idle look-ahead) is clear is driven, and its replay bills no hit', () => {
        resetPitLandingPickCounts();
        const { out, run } = solve(true, pitGoal(12, 3));
        expect(run.level).toBe(17);
        expect(run.playerHits).toEqual([]);
        const pick = out.records.find((r) => r.goal === 'reach-pit').landingPick;
        expect(pick).toMatchObject({ goal: [12, 3], tile: [14, 4], ticks: out.perTick.length });
        expect(pick.hits).toEqual([{ t: pick.ownTicks, level: 17, source: 'chaser', id: 'bob@96,32' }]);
        // every sibling of the cluster asked; (12,4) bills a hit, (13,5) lands clear but is hit in the look-ahead
        expect(pick.tried.map((r) => [r.tile, r.ok, r.settleHits ?? null])).toEqual([
            [[13, 3], true, 0], [[12, 4], false, null], [[13, 4], true, 0], [[14, 3], true, 0], [[14, 4], true, 0],
            [[13, 5], true, 1]]);
        expect([PIT_LANDING_PICK_COUNTS.asked, PIT_LANDING_PICK_COUNTS.tried, PIT_LANDING_PICK_COUNTS.picked]).toEqual([1, 6, 1]);
    }, 240_000);

    it('ON, a goal pit whose landing is clear: nothing is tried and the plan is OFF\'s, key for key', () => {
        resetPitLandingPickCounts();
        const off = solve(false, pitGoal(14, 4));
        const on = solve(true, pitGoal(14, 4));
        expect(on.keys).toEqual(off.keys);
        expect(on.run.playerHits).toEqual([]);
        expect(PIT_LANDING_PICK_COUNTS.asked).toBe(0);
    }, 240_000);
});
