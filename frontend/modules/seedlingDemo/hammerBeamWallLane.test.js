/**
 * seedlingDemo/hammerBeamWallLane.test — ⛓ SEEDLING HAMMER L104 LANE WALK: the walk along ONE beam band rides the
 * floor's edge the firing never reaches (`BEAM_WALL_LANE`, OFF). ⚖ The user approved the slice on 2026-12-08
 * ("L104 band lane walk (Recommended)").
 *
 * The state is the page's own request for the divergence-sweep leg `level_103 <- in_L104_144_128 ->
 * exit:out_teleporter_304_144` (the l103-axe fixture, goal `wasm-exit-103`, budget 2560), with its arrival's `Game.time`
 * (`staging.seam.time`) shifted by +SHIFT — an arrival phase the beam `beamtower@208,248` refuses with the axe already
 * passed (`AXE_PARTIAL_STALL`) and the series partial on (`PHASE_SERIES_PARTIAL`), even at budget 10240: the band covers
 * the row's centreline at every firing the crossing meets, and BEAMLANE's band-to-band steer has no second band.
 *   - OFF: REFUSED at `beamtower@208,248`, the switch never asked.
 *   - ON: the wall-lane walk from the row's doorstep is clean on the probe and at the beam's update-exact price; driven
 *     as a lane, SOLVED inside the page budget, 0 hits and 0 deaths on a fresh replay, in L102.
 * Env: `partialDodgeReprobe`, `AXE_PARTIAL_STALL`, `PHASE_SERIES_PARTIAL` on. Default tier: each solve takes 2–6 s.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { restoreRequest } from '../../../scripts/procgen/seedlingSolveRequestCodec.js';
import { levelSourceFromAtlas } from './atlasSource.js';
import { withAxePartialStall } from './axePartialStall.js';
import { BEAM_WALL_LANE_COUNTS, resetBeamWallLaneCounts, withBeamWallLane } from './beamWallLane.js';
import { withContactFidelity } from './contactFidelity.js';
import { ANYTIME_PASSES, replayTape, solveAnytime } from './jsRuntimeSolver.js';
import { withPhaseSeriesPartial } from './phaseSeriesPartial.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROW = JSON.parse(gunzipSync(readFileSync(join(HERE, 'fixtures', 'hammer-l103-axe', 'l103-leg-request.json.gz')))
    .toString('utf8'));
const SHIFT = 17;
const TIMEOUT = 120_000;
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);

function solve(on) {
    const req = JSON.parse(JSON.stringify(ROW.request));
    req.staging.seam.time += SHIFT;
    const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
    const levelSource = levelSourceFromAtlas(source.records);
    resetBeamWallLaneCounts();
    const answer = withContactFidelity({ partialDodgeReprobe: true }, () => withAxePartialStall(true,
        () => withPhaseSeriesPartial(true, () => withBeamWallLane(on,
            () => solveAnytime({ ...tape, source, levelSource }, { passes })))));
    const text = answer.ok ? JSON.stringify(answer.plan.solution.map((k) => [...k])) : String(answer.message ?? '');
    let play = null;
    if (answer.ok) {
        const run = replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, equips: tape.equips ?? null,
            scratchPersistence: tape.scratchPersistence === true });
        const h0 = run.playerHits.length;
        const d0 = run.playerDeaths.length;
        for (const [k, held] of answer.plan.solution.entries()) {
            const slot = answer.plan.equipsAt?.get(k);
            if (slot !== undefined) run.equipNow(slot);
            run.advance(held);
        }
        play = { ticks: answer.plan.solution.length, hits: run.playerHits.length - h0,
            deaths: run.playerDeaths.length - d0, level: run.level };
    }
    return { answer, hash: sha(text), play,
        counts: { ...BEAM_WALL_LANE_COUNTS, rows: [...BEAM_WALL_LANE_COUNTS.rows] } };
}

describe(`BEAM_WALL_LANE — the L103 leg (in_L104 -> teleporter to L102, the beam row), arrival +${SHIFT}`, () => {
    it('the fixture is the captured request (boot L103, budget 2560)', () => {
        expect(ROW.key).toBe('level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144');
        expect(ROW.request.staging.boot).toEqual({ level: 103, x: 16, y: 64 });
        expect(ROW.request.budgetWork).toBe(2560);
    });

    it('OFF: refused at the beam tower, the switch never asked', () => {
        const r = solve(false);
        expect(r.answer.ok).toBe(false);
        expect(String(r.answer.message)).toContain('beamtower@208,248');
        expect(r.counts.asked).toBe(0);
    }, TIMEOUT);

    it('ON: the wall-lane walk is kept clean, driven as a lane; solved hitless in L102', () => {
        const r = solve(true);
        expect(r.answer.ok).toBe(true);
        // Re-recorded for the L72 series stand: the first standable stop moves the series partial's drive (was
        // '8a848a594637', 581 ticks, under the old last-gap stop); still solved hitless inside the page budget.
        expect(r.hash).toBe('8c949e5deed2');
        expect(r.answer.work).toBeLessThanOrEqual(ROW.request.budgetWork);
        expect(r.play).toEqual({ ticks: 679, hits: 0, deaths: 0, level: 102 });
        expect(r.counts).toMatchObject({ kept: 1, driven: 1 });
        expect(r.counts.rows.filter((x) => x.kept)).toHaveLength(1);
    }, TIMEOUT);
});
