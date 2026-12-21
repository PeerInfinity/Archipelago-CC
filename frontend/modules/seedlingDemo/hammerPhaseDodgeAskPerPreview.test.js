/**
 * seedlingDemo/hammerPhaseDodgeAskPerPreview.test — ⛓ SEEDLING HAMMER L104 COST: the PHASE arm asks `phase-dodge` once
 * per PREVIEW (`PHASE_DODGE_ASK_PER_PREVIEW`, ON by default since L72 SERIES STAND). ⚖ The user approved the slice on 2026-12-08 ("L104 deadline cost
 * (Recommended)").
 *
 * The state is the page's own request for the divergence-sweep leg `level_103 <- in_L104_144_128 ->
 * exit:out_teleporter_304_144` (the l103-axe fixture, budget 2560), its arrival's `Game.time` shifted by +55 — one of
 * the arrival phases that refuse at the page's budget and solve hitless at 10240 (report `seedling-hammer-l104-cost.md`).
 * Env: `partialDodgeReprobe`, `AXE_PARTIAL_STALL` and `PHASE_SERIES_PARTIAL` on, the other five L102-L104 switches off
 * (with all six on, +55 solves on the first asks, another plan).
 *   - OFF: REFUSED at `beamtower@208,248` on the deadline. ~77 % of the units are `phase-dodge` asks, nearly all of them
 *     stall lengths the rest screen priced with no preview.
 *   - OFF at 10240: SOLVED in 4,657 units (answer `dac41437b376`).
 *   - ON: the SAME answer inside the page's 2560 (2,057 units): the search is unchanged, only what one unit buys.
 *   (Re-recorded for the L72 SERIES STAND stop, 2026-12-16: the series partial now stops at the first sample of the gap
 *   the player can stand at. With the old stop: 4,977 / 1,785 units, 741 ticks, answer `13071f6b5adc`.)
 *   - Unbudgeted (no `shouldStop`): byte-identical ON and OFF.
 * Default tier: each solve takes 2–5 s.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { restoreRequest } from '../../../scripts/procgen/seedlingSolveRequestCodec.js';
import { levelSourceFromAtlas } from './atlasSource.js';
import { withContactFidelity } from './contactFidelity.js';
import { ANYTIME_PASSES, replayTape, solveAnytime } from './jsRuntimeSolver.js';
import { withL102Switches } from './l102SwitchesRig.js';
import { withPhaseDodgeAskPerPreview } from './phaseDodgeAskPerPreview.js';
import { withPhaseSeriesPartial } from './phaseSeriesPartial.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROW = JSON.parse(gunzipSync(readFileSync(join(HERE, 'fixtures', 'hammer-l103-axe', 'l103-leg-request.json.gz')))
    .toString('utf8'));
const SHIFT = 55;
const TIMEOUT = 120_000;
const ANSWER = 'dac41437b376';
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);

function solve(on, budgetWork = ROW.request.budgetWork) {
    const req = JSON.parse(JSON.stringify(ROW.request));
    req.staging.seam.time += SHIFT;
    if (budgetWork === null) delete req.budgetWork;
    else req.budgetWork = budgetWork;
    const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
    const levelSource = levelSourceFromAtlas(source.records);
    const answer = withContactFidelity({ partialDodgeReprobe: true }, () => withL102Switches(
        () => withPhaseSeriesPartial(true, () => withPhaseDodgeAskPerPreview(on,
            () => solveAnytime({ ...tape, source, levelSource }, { passes }))), { AXE_PARTIAL_STALL: true }));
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
    return { answer, hash: sha(text), play };
}

describe('PHASE_DODGE_ASK_PER_PREVIEW — the L103 leg (in_L104 -> teleporter to L102, the beam towers), arrival +55', () => {
    it('the fixture is the captured request (boot L103, budget 2560)', () => {
        expect(ROW.key).toBe('level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144');
        expect(ROW.request.budgetWork).toBe(2560);
    });

    it('OFF: refused at the beam tower on the page budget\'s deadline', () => {
        const r = solve(false);
        expect(r.answer.ok).toBe(false);
        expect(String(r.answer.message)).toContain('beamtower@208,248');
        expect(String(r.answer.message)).toContain('DEADLINE');
        expect(r.answer.work).toBeGreaterThan(ROW.request.budgetWork);
    }, TIMEOUT);

    it('OFF at 10240: solved hitless, the units over the page budget', () => {
        const r = solve(false, 10240);
        expect(r.answer.ok).toBe(true);
        expect(r.hash).toBe(ANSWER);
        expect(r.answer.work).toBe(4657);
        expect(r.play).toEqual({ ticks: 739, hits: 0, deaths: 0, level: 102 });
    }, TIMEOUT);

    it('ON: the same answer inside the page budget', () => {
        const r = solve(true);
        expect(r.answer.ok).toBe(true);
        expect(r.hash).toBe(ANSWER);
        expect(r.answer.work).toBe(2057);
        expect(r.answer.work).toBeLessThanOrEqual(ROW.request.budgetWork);
        expect(r.play).toEqual({ ticks: 739, hits: 0, deaths: 0, level: 102 });
    }, TIMEOUT);

    it('unbudgeted (no deadline installed): byte-identical ON and OFF', () => {
        const on = solve(true, null);
        const off = solve(false, null);
        expect(on.hash).toBe(ANSWER);
        expect(off.hash).toBe(on.hash);
    }, TIMEOUT);
});
