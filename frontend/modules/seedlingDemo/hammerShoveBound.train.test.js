/**
 * ⛓ hammer-phase SHOVE BOUND (slice `seedling-hammer-shove-bound`) — the shove rung (`BULB_SHOVE`) no longer ends a
 * solve with its own crash.
 *
 * Leg 367 (`hammer-cpair/leg367-l40-l43-request.json.gz`, L40 → the L43 pit) carries an atlas of TWO levels, as the
 * page's trimmed requests do. ⛔ Keep it two levels: that is what makes it this crash's witness. Before the bound, a
 * shove preview walked through a door into level 39, `advance` threw "seedling atlas has no level 39", and the whole
 * solve refused with it (report `seedling-hammer-l74-l75.md` § 7). Now that throw refuses the one program, and the leg
 * solves on the plan it has with the shove OFF.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { restoreRequest } from '../../../scripts/procgen/seedlingSolveRequestCodec.js';
import { levelSourceFromAtlas } from './atlasSource.js';
import { BULB_SHOVE_COUNTS, resetBulbShoveCounts, withBulbShove } from './bulbShove.js';
import { ANYTIME_PASSES, solveAnytime } from './jsRuntimeSolver.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const LEG367 = JSON.parse(gunzipSync(readFileSync(join(HERE, 'fixtures', 'hammer-cpair', 'leg367-l40-l43-request.json.gz')))
    .toString('utf8'));

/** Leg 367 at `budgetWork` (the page's first, 640, by default), the shove at `on`, every other switch at its default. */
function solve367(on, { budgetWork = 640, nPasses = Infinity } = {}) {
    const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(LEG367.requests[0].request);
    resetBulbShoveCounts();
    const answer = withBulbShove(on, () => solveAnytime({ ...tape, budgetWork,
        levelSource: levelSourceFromAtlas(source.records) }, { passes: passes.slice(0, nPasses) }));
    return {
        ok: answer.ok,
        message: answer.ok ? null : String(answer.message),
        plan: answer.ok ? JSON.stringify(answer.plan.solution.map((k) => [...k])) : null,
        counts: { asked: BULB_SHOVE_COUNTS.asked, previews: BULB_SHOVE_COUNTS.previews, kept: BULB_SHOVE_COUNTS.kept,
            threw: BULB_SHOVE_COUNTS.threw, deadline: BULB_SHOVE_COUNTS.deadline },
    };
}

describe('hammer-phase SHOVE BOUND — leg 367 (two-level atlas)', () => {
    it('the source atlas holds exactly two levels (the crash\'s witness: do not add rooms)', () => {
        const { source } = restoreRequest(LEG367.requests[0].request);
        expect([...source.records.keys()]).toEqual([40, 43]);
    });

    it('a preview that throws refuses its program: ON solves on the OFF plan byte for byte (955 t)', () => {
        const off = solve367(false);
        expect(off.ok).toBe(true);
        expect(off.counts.asked).toBe(0);
        const on = solve367(true);
        expect(on.message).toBeNull();
        expect(on.plan).toBe(off.plan);
        expect(JSON.parse(on.plan).length).toBe(955);
        // the shove was asked, previewed, kept nothing, and the off-atlas throws were caught and counted
        expect(on.counts.previews).toBeGreaterThan(0);
        expect(on.counts.kept).toBe(0);
        expect(on.counts.threw).toBeGreaterThan(0);
    }, 180_000);

    it('a fork the deadline stopped ends the pass AS A DEADLINE, named at the shove rung (first pass, 30 units)', () => {
        // 30 units: the pass's budget runs out between the rung's 6th and 7th preview (measured; the solve's other
        // budgets end at the `walk` site instead). Before the bound this was "Cannot read properties of null".
        const on = solve367(true, { budgetWork: 30, nPasses: 1 });
        expect(on.message).toMatch(/: the shove rung \(shove-hazard\): the deadline: a fork stopped after \d+ preview\(s\) of bob@192,480 ⏱ DEADLINE: the caller's `shouldStop` tripped \(first at `crusher-fork`\)/);
        expect(on.counts.deadline).toBe(1);
    }, 60_000);
});
