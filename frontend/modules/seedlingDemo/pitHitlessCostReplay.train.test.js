/**
 * seedlingDemo/pitHitlessCostReplay.train.test — ⛓ hammer-phase PIT HITLESS COST (inside `PIT_LANDING_PICK`, OFF; slice
 * `seedling-hammer-pit-cost`, report `CC/docs/cloud-reports/seedling-hammer-pit-cost.md`).
 *
 * Two changes inside the rung (`execReachPitLandingPick`), each with a sub-knob for its mutant:
 *  - `reuseTry`: the picked sibling is driven by REPLAYING its kept try (the same keys from the same rewind tick, no
 *    search) instead of searching it again, so the share no longer keeps one back for a second search;
 *  - `starvedRetry`: a rung that picks nothing while a sibling ran over its share marks its pass's answer `pitStarved`
 *    and the pass row `limit: 'budget'`, so the page's expiry branch takes the held retry instead of playing the hit plan.
 *
 * This file holds the one heavy row (TRAIN tier by cost, ~90 s): the replay against the search redrive.
 * The solve rows USE the committed tape `r9-solve-15`'s staging in L16 (the pit-budget rows' witness: the goal pit (12,3)
 * lands hit, its one allowed sibling (13,3) lands clear) under a COUNTING `shouldStop` (no clock).
 */
import { describe, expect, it } from 'vitest';

import { loadTape } from './fixtures/index.js';
import { atlasLevelSource } from './levelSource.js';
import { solveSegment } from './solverBot.js';
import { PIT_LANDING_PICK, PIT_LANDING_PICK_COUNTS, resetPitLandingPickCounts, withPitLandingPick } from './pitLandingPick.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';

/** Run `fn` with the sub-knob `key` of `PIT_LANDING_PICK` set to `value`, restoring it. */
function withKnob(key, value, fn) {
    const was = PIT_LANDING_PICK[key];
    PIT_LANDING_PICK[key] = value;
    try { return fn(); } finally { PIT_LANDING_PICK[key] = was; }
}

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

describe('PIT HITLESS COST — the pick is the kept try replayed (r9-solve-15 in L16, one sibling allowed)', () => {
    it('uncapped: the replay drives the same keys and records as the search redrive, and spends fewer units', () => {
        const replay = solve(true, goal([[12, 3], [13, 3]]));
        const redrive = withKnob('reuseTry', false, () => solve(true, goal([[12, 3], [13, 3]])));
        expect(replay.note.tile).toEqual([13, 3]);
        expect(replay.note.replayed).toBe(true);
        expect(redrive.note.tile).toEqual([13, 3]);
        expect(redrive.note.replayed).toBeUndefined();
        expect(replay.keys).toEqual(redrive.keys);
        const strip = (rs) => JSON.parse(JSON.stringify(rs, (k, v) => (k === 'landingPick' ? undefined : v)));
        expect(strip(replay.out.records)).toEqual(strip(redrive.out.records));
        expect([replay.counts.picked, replay.counts.replayed, redrive.counts.replayed]).toEqual([1, 1, 0]);
        expect(replay.asked).toBeLessThan(redrive.asked);
        const own = solve(false, goal(null));
        expect(replay.keys).not.toEqual(own.keys);
    }, 300_000);

});
