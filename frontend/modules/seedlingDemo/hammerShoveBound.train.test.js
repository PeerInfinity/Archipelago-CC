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
import { BULB_SHOVE_COUNTS, resetBulbShoveCounts, withBulbShove, withBulbShoveParams } from './bulbShove.js';
import { ANYTIME_PASSES, replayTape, solveAnytime } from './jsRuntimeSolver.js';
import { withL40Chest } from './l40ChestSet.js'; // ⛓ hammer-phase L40-CHEST: rows recorded with the soldier waited for, not circled

const HERE = dirname(fileURLToPath(import.meta.url));
const LEG367 = JSON.parse(gunzipSync(readFileSync(join(HERE, 'fixtures', 'hammer-cpair', 'leg367-l40-l43-request.json.gz')))
    .toString('utf8'));

/**
 * Leg 367 at `budgetWork` (the page's first, 640, by default), the shove at `on` with its parameters `params`
 * (`BULB_SHOVE`'s defaults when empty), every other switch at its default.
 */
function solve367(on, { budgetWork = 640, nPasses = Infinity, params = {} } = {}) {
    const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(LEG367.requests[0].request);
    resetBulbShoveCounts();
    const answer = withBulbShoveParams(params, () => withBulbShove(on, () => solveAnytime({ ...tape, budgetWork,
        levelSource: levelSourceFromAtlas(source.records) }, { passes: passes.slice(0, nPasses) })));
    return {
        ok: answer.ok,
        message: answer.ok ? null : String(answer.message),
        plan: answer.ok ? JSON.stringify(answer.plan.solution.map((k) => [...k])) : null,
        counts: { asked: BULB_SHOVE_COUNTS.asked, previews: BULB_SHOVE_COUNTS.previews, kept: BULB_SHOVE_COUNTS.kept,
            threw: BULB_SHOVE_COUNTS.threw, deadline: BULB_SHOVE_COUNTS.deadline, ruledOut: BULB_SHOVE_COUNTS.ruledOut },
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
        // every program previewed (`towardOnly` off): the programs that walk away from the body are the ones that
        // walk through the door into level 39, the atlas lacks it, and each such throw refuses its program
        const all = solve367(true, { params: { towardOnly: false } });
        expect(all.message).toBeNull();
        expect(all.plan).toBe(off.plan);
        expect(JSON.parse(all.plan).length).toBe(955);
        expect(all.counts.previews).toBeGreaterThan(0);
        expect(all.counts.kept).toBe(0);
        expect(all.counts.threw).toBeGreaterThan(0);
        // at the defaults those programs are not previewed at all, and the plan is the same
        const on = solve367(true);
        expect(on.plan).toBe(off.plan);
        expect(on.counts.ruledOut).toBeGreaterThan(0);
        expect(on.counts.threw).toBe(0);
    }, 300_000);

    it('a fork the deadline stopped ends the pass AS A DEADLINE, named at the shove rung (first pass, 30 units)', () => {
        // 30 units: the pass's budget runs out inside the rung's previews (measured: 24–34 do; 22 and 36 end at the
        // `walk` site instead). Before the bound this was "Cannot read properties of null (reading 'ledger')".
        // the pool held off (`share: null`): at the default share the pool stops the rung before the pass's deadline does
        const on = solve367(true, { budgetWork: 30, nPasses: 1, params: { share: null } });
        expect(on.message).toMatch(/: the shove rung \(shove-hazard\): the deadline: a fork stopped after \d+ preview\(s\) of bob@192,480 ⏱ DEADLINE: the caller's `shouldStop` tripped \(first at `crusher-fork`\)/);
        expect(on.counts.deadline).toBe(1);
    }, 60_000);
});

describe('hammer-phase SHOVE BOUND — the pool: the chest from L39 at clock 5233 (116 rooms), full defaults', () => {
    const CHEST = JSON.parse(gunzipSync(readFileSync(join(HERE, 'fixtures', 'hammer-l40-spinner-walls',
        'chest-L39-request.json.gz'))).toString('utf8')).requests[0].request;

    /** The chest request at the page's held retry (2560), the shove's parameters `params`; its plan on a fresh run. */
    function solveChest(params = {}) {
        const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(CHEST);
        const levelSource = levelSourceFromAtlas(source.records);
        resetBulbShoveCounts();
        const answer = withBulbShoveParams(params, () => solveAnytime({ ...tape, budgetWork: 2560, levelSource },
            { passes }));
        if (!answer.ok) return { ok: false, message: String(answer.message).slice(0, 200) };
        const run = replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource,
            scratchPersistence: tape.scratchPersistence === true, equips: tape.equips ?? null, holds: tape.holds ?? null });
        const h0 = run.playerHits.length;
        answer.plan.solution.forEach((held, k) => {
            const slot = answer.plan.equipsAt?.get?.(k);
            if (slot !== undefined) run.equipNow(slot);
            run.advance(held);
        });
        return { ok: true, ticks: answer.plan.solution.length, hits: run.playerHits.length - h0,
            shareStops: BULB_SHOVE_COUNTS.shareStops, kept: BULB_SHOVE_COUNTS.kept };
    }

    it('ON at 2560: the pool stops the rung, and the solve keeps OFF\'s plan length (1317 t), hitless', () => withL40Chest(false, () => {
        // OFF: 1317 t in 1899 of 2560 units (report § 7 of `seedling-hammer-l74-l75.md`); uncapped, the two asks spent
        // 1232 + 1198 and the solve refused on the deadline
        expect(solveChest()).toEqual({ ok: true, ticks: 1317, hits: 0, shareStops: expect.any(Number), kept: 0 });
        expect(BULB_SHOVE_COUNTS.shareStops).toBeGreaterThan(0);
    }), 300_000);
});
