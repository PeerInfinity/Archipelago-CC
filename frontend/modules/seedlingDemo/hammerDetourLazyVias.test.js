/**
 * seedlingDemo/hammerDetourLazyVias.test — ⛓ SEEDLING HAMMER-PHASE DETOUR COST: DETOUR plans a via cell's leg only when
 * its search reaches it (`DETOUR_LAZY_VIAS`, ON by default). ⚖ The user approved the slice on 2026-12-09 ("(d) DETOUR via-set
 * cost").
 *
 * The state is the page's own request for the divergence-sweep leg `level_103 <- in_L104_144_128 ->
 * exit:out_teleporter_304_144` (the l103-axe fixture, budget 2560), its arrival's `Game.time` shifted by +16 — one of
 * the three distinct arrival phases (16, 19, 21 and their +90 twins) still over the page's budget with
 * `PHASE_DODGE_ASK_PER_PREVIEW` on (report `seedling-hammer-detour-cost.md`).
 * Env: `partialDodgeReprobe`, `AXE_PARTIAL_STALL`, `PHASE_SERIES_PARTIAL` and `PHASE_DODGE_ASK_PER_PREVIEW` on, the other four
 * L102-L104 switches off.
 *   - OFF: REFUSED on the page budget's deadline; unbudgeted it needs 2,713 units, 1,370 of them `detour`, 1,137 of
 *     those the three via-set builds' one ask per room cell (379 cells, 56 reachable).
 *   - ON: the SAME answer inside the page's 2560: the search is unchanged, only the cells it never reaches go unplanned.
 *   - Unbudgeted (no `shouldStop`): byte-identical ON and OFF.
 * ⛓ L72 SERIES STAND — **THIS ARRIVAL IS NOW REFUSED, A KNOWN AND ACCEPTED LOSS** (⚖ the maintainer 2026-12-16, *"Accept
 * it for this fix"*). Until then ON shipped 887 t, 0 hits (answer `24a44ce29437`, 1,894 units). `PHASE_SERIES_PARTIAL`
 * now stops at the FIRST place past a phase hazard where the player can stand, not the last gap sample before the next
 * one: that solves L72 -> L73, and here it leaves the player at the beam row's doorstep earlier, at a clock from which
 * no detour gets past `beamtower@208,248`, with or without a budget. At the repository's default switches this arrival
 * refused before and refuses now. The rows below hold the refusal; a solve here is a gain to look at, not a fault.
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
import { withContactFidelity } from './contactFidelity.js';
import { ANYTIME_PASSES, solveAnytime } from './jsRuntimeSolver.js';
import { withL102Switches } from './l102SwitchesRig.js';
import { withPhaseDodgeAskPerPreview } from './phaseDodgeAskPerPreview.js';
import { withPhaseSeriesPartial } from './phaseSeriesPartial.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROW = JSON.parse(gunzipSync(readFileSync(join(HERE, 'fixtures', 'hammer-l103-axe', 'l103-leg-request.json.gz')))
    .toString('utf8'));
const SHIFT = 16;
const TIMEOUT = 180_000;
const BEAM = 'beamtower@208,248';
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);

function solve(on, budgetWork = ROW.request.budgetWork) {
    const req = JSON.parse(JSON.stringify(ROW.request));
    req.staging.seam.time += SHIFT;
    if (budgetWork === null) delete req.budgetWork;
    else req.budgetWork = budgetWork;
    const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
    const levelSource = levelSourceFromAtlas(source.records);
    const answer = withContactFidelity({ partialDodgeReprobe: true }, () => withL102Switches(
        () => withPhaseSeriesPartial(true, () => withPhaseDodgeAskPerPreview(true,
            () => solveAnytime({ ...tape, source, levelSource }, { passes }))), { AXE_PARTIAL_STALL: true, DETOUR_LAZY_VIAS: on }));
    const text = answer.ok ? JSON.stringify(answer.plan.solution.map((k) => [...k])) : String(answer.message ?? '');
    return { answer, hash: sha(text) };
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

    it('ON: refused at the beam tower since L72 SERIES STAND (it solved in 887 t before: the accepted loss above)', () => {
        const r = solve(true);
        expect(r.answer.ok).toBe(false);
        expect(String(r.answer.message)).toContain(BEAM);
    }, TIMEOUT);

    it('unbudgeted (no deadline installed): the same refusal at the beam tower, byte-identical ON and OFF', () => {
        const on = solve(true, null);
        const off = solve(false, null);
        expect(on.answer.ok).toBe(false);
        expect(String(on.answer.message)).toContain(BEAM);
        expect(String(on.answer.message)).not.toContain('DEADLINE');
        expect(off.hash).toBe(on.hash);
    }, TIMEOUT);
});
