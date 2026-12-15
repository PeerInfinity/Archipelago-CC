/**
 * seedlingDemo/hammerDetourLazyVias.test — ⛓ SEEDLING HAMMER-PHASE DETOUR COST: DETOUR plans a via cell's leg only when
 * its search reaches it (`DETOUR_LAZY_VIAS`, OFF). ⚖ The user approved the slice on 2026-12-09 ("(d) DETOUR via-set
 * cost").
 *
 * The state is the page's own request for the divergence-sweep leg `level_103 <- in_L104_144_128 ->
 * exit:out_teleporter_304_144` (the l103-axe fixture, budget 2560), its arrival's `Game.time` shifted by +16 — one of
 * the three distinct arrival phases (16, 19, 21 and their +90 twins) still over the page's budget with
 * `PHASE_DODGE_ASK_PER_PREVIEW` on (report `seedling-hammer-detour-cost.md`).
 * Env: `partialDodgeReprobe`, `AXE_PARTIAL_STALL`, `PHASE_SERIES_PARTIAL` and `PHASE_DODGE_ASK_PER_PREVIEW` on.
 *   - OFF: REFUSED on the page budget's deadline; unbudgeted it needs 2,713 units, 1,370 of them `detour`, 1,137 of
 *     those the three via-set builds' one ask per room cell (379 cells, 56 reachable).
 *   - ON: the SAME answer inside the page's 2560: the search is unchanged, only the cells it never reaches go unplanned.
 *   - Unbudgeted (no `shouldStop`): byte-identical ON and OFF.
 * Default tier: each solve takes 3–8 s.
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
import { withDetourLazyVias } from './detourLazyVias.js';
import { ANYTIME_PASSES, replayTape, solveAnytime } from './jsRuntimeSolver.js';
import { withPhaseDodgeAskPerPreview } from './phaseDodgeAskPerPreview.js';
import { withPhaseSeriesPartial } from './phaseSeriesPartial.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROW = JSON.parse(gunzipSync(readFileSync(join(HERE, 'fixtures', 'hammer-l103-axe', 'l103-leg-request.json.gz')))
    .toString('utf8'));
const SHIFT = 16;
const TIMEOUT = 180_000;
const ANSWER = '24a44ce29437';
const PLAY = { ticks: 887, hits: 0, deaths: 0, level: 102 };
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);

function solve(on, budgetWork = ROW.request.budgetWork) {
    const req = JSON.parse(JSON.stringify(ROW.request));
    req.staging.seam.time += SHIFT;
    if (budgetWork === null) delete req.budgetWork;
    else req.budgetWork = budgetWork;
    const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
    const levelSource = levelSourceFromAtlas(source.records);
    const answer = withContactFidelity({ partialDodgeReprobe: true }, () => withAxePartialStall(true,
        () => withPhaseSeriesPartial(true, () => withPhaseDodgeAskPerPreview(true, () => withDetourLazyVias(on,
            () => solveAnytime({ ...tape, source, levelSource }, { passes }))))));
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

describe('DETOUR_LAZY_VIAS — the L103 leg (in_L104 -> teleporter to L102), arrival +16', () => {
    it('the fixture is the captured request (boot L103, budget 2560)', () => {
        expect(ROW.key).toBe('level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144');
        expect(ROW.request.budgetWork).toBe(2560);
    });

    it('OFF: refused on the page budget\'s deadline', () => {
        const r = solve(false);
        expect(r.answer.ok).toBe(false);
        expect(String(r.answer.message)).toContain('DEADLINE');
        expect(r.answer.work).toBeGreaterThan(ROW.request.budgetWork);
    }, TIMEOUT);

    it('ON: inside the page budget, the answer OFF ships unbudgeted, hitless on a fresh replay', () => {
        const r = solve(true);
        expect(r.answer.ok).toBe(true);
        expect(r.hash).toBe(ANSWER);
        expect(r.answer.work).toBe(1894);
        expect(r.answer.work).toBeLessThanOrEqual(ROW.request.budgetWork);
        expect(r.play).toEqual(PLAY);
    }, TIMEOUT);

    it('unbudgeted (no deadline installed): byte-identical ON and OFF', () => {
        const on = solve(true, null);
        const off = solve(false, null);
        expect(on.hash).toBe(ANSWER);
        expect(off.hash).toBe(on.hash);
    }, TIMEOUT);
});
