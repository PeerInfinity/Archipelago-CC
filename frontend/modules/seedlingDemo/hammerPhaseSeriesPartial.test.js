/**
 * seedlingDemo/hammerPhaseSeriesPartial.test — ⛓ SEEDLING HAMMER L103 BEAM: the beam-tower wall behind L103's axe
 * (`PHASE_SERIES_PARTIAL`, ON by default since L72 SERIES STAND). ⚖ The user approved the slice on 2026-12-08 ("L103 beam tower (Recommended)").
 *
 * The state is the page's own request for the divergence-sweep leg `level_103 <- in_L104_144_128 ->
 * exit:out_teleporter_304_144` (the l103-axe fixture, goal `wasm-exit-103`, budget 2560), with its arrival's `Game.time`
 * (`staging.seam.time`) shifted by +40 — one of the arrival phases the beam refuses with the axe already passed
 * (`AXE_PARTIAL_STALL`). The corridor then crosses three phase reaches in series: `beamtower@144,200`'s lane (column 6),
 * the bottom row under `beamtower@208,248`, and `beamtower@144,200`'s other lane (column 12). No single stall times all
 * three, so the PHASE arm exhausts its grid and the page's budget runs out.
 *   - OFF: REFUSED at `beamtower@208,248`, the switch never asked.
 *   - ON without `partialDodgeReprobe`: not asked (the rest would be walked unprobed); the OFF answer.
 *   - ON: the stall at the column-6 doorstep (sample 139, 44 ticks) crosses the lane and the row, stands in the gap of
 *     column 12 and stops at the second lane; it is kept, driven to the first sample of the gap the player can stop at
 *     (sample 305; L72 SERIES STAND, 2026-12-16 — the old rule drove through the gap's last sample, 323, and gave 631
 *     ticks, answer `72be9edd2e07`), and the rest re-probed; SOLVED inside the page budget: 634 ticks, 0 hits, 0 deaths,
 *     in L102 (answer `5b98ead96ec9`).
 * Env: `partialDodgeReprobe` and `AXE_PARTIAL_STALL` on (the measured set A gives the same answers). Default tier: each
 * solve takes 2–6 s.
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
import { withContactFidelity } from './contactFidelity.js';
import { ANYTIME_PASSES, replayTape, solveAnytime } from './jsRuntimeSolver.js';
import { PHASE_SERIES_PARTIAL_COUNTS, resetPhaseSeriesPartialCounts, withPhaseSeriesPartial } from './phaseSeriesPartial.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROW = JSON.parse(gunzipSync(readFileSync(join(HERE, 'fixtures', 'hammer-l103-axe', 'l103-leg-request.json.gz')))
    .toString('utf8'));
const SHIFT = 40;
const TIMEOUT = 120_000;
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);

function solve(on, reprobe) {
    const req = JSON.parse(JSON.stringify(ROW.request));
    req.staging.seam.time += SHIFT;
    const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
    const levelSource = levelSourceFromAtlas(source.records);
    resetPhaseSeriesPartialCounts();
    const answer = withContactFidelity({ partialDodgeReprobe: reprobe }, () => withAxePartialStall(true,
        () => withPhaseSeriesPartial(on, () => solveAnytime({ ...tape, source, levelSource }, { passes }))));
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
        counts: { ...PHASE_SERIES_PARTIAL_COUNTS, rows: [...PHASE_SERIES_PARTIAL_COUNTS.rows] } };
}

describe('PHASE_SERIES_PARTIAL — the L103 leg (in_L104 -> teleporter to L102, the beam towers), arrival +40', () => {
    it('the fixture is the captured request (boot L103, budget 2560)', () => {
        expect(ROW.key).toBe('level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144');
        expect(ROW.request.staging.boot).toEqual({ level: 103, x: 16, y: 64 });
        expect(ROW.request.budgetWork).toBe(2560);
    });

    it('OFF: refused at the beam tower, the switch never asked', () => {
        const r = solve(false, true);
        expect(r.answer.ok).toBe(false);
        expect(String(r.answer.message)).toContain('beamtower@208,248');
        expect(r.counts.asked).toBe(0);
    }, TIMEOUT);

    it('ON without partialDodgeReprobe: not asked, the OFF answer', () => {
        const on = solve(true, false);
        const off = solve(false, false);
        expect(on.hash).toBe(off.hash);
        expect(on.counts.asked).toBe(0);
    }, TIMEOUT);

    it('ON: the stall that crosses the lane and the row is kept, driven to the first stop in the gap, the rest re-probed; solved', () => {
        const r = solve(true, true);
        expect(r.answer.ok).toBe(true);
        expect(r.hash).toBe('5b98ead96ec9');
        expect(r.answer.work).toBeLessThanOrEqual(ROW.request.budgetWork);
        expect(r.play).toEqual({ ticks: 634, hits: 0, deaths: 0, level: 102 });
        expect(r.counts).toMatchObject({ asked: 1, stops: 1, kept: 1, driven: 1 });
        expect(r.counts.rows[0]).toMatchObject({ level: 103, at: 139, ticks: 44, upto: 305,
            cleared: ['beamtower@208,248'], partial: ['beamtower@144,200'] });
    }, TIMEOUT);
});
