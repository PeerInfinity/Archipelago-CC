/**
 * seedlingDemo/hammerAxePartialHitPlan.test — ⛓ SEEDLING HAMMER AXE HIT PLAN: the AXE arm's partial stall
 * (`AXE_PARTIAL_STALL`, ON by default) keeps only a stall whose own samples pass the probe. ⚖ The user approved the slice on
 * 2026-12-09 ("(c) Axe hit plan (Recommended)").
 *
 * The defect: `previewWalk`'s stall (`stallHere`) pushes its standing samples WITHOUT asking `stopWhen`, so a stall
 * preview that `stopped` at a beam further on says nothing about the stall itself. `axePartialOf` read `stopped` as a
 * clean prefix and kept a stall that stands in the blade's sweep; the partial was driven into the axe.
 *
 * The state is the page's own request for the divergence-sweep leg `level_103 <- in_L102_0_96 ->
 * exit:out_teleporter_0_64` (goal `wasm-exit-103`, boot L103 (288,144), budget 2560, its second ask), captured on
 * `seedling_bot_ap_p4h` under ON + WBA + `PARTIAL_DODGE_REPROBE` (axe-next's `req-rp-axe3`), with its arrival's
 * `staging.seam.time` shifted by +9 (the arrival phase at which the brief's hit plan appears); its level source is the
 * request's own atlas records. This row sets only the two switches the arm needs (`partialDodgeReprobe` and
 * `AXE_PARTIAL_STALL`).
 *   - At the base (`1fb6afad47`), ON: the arm kept 2 partials and drove 2; REFUSED elsewhere (answer `e95a1321089c`).
 *     Under the full ON + WBA + REPROBE set the same keep is `{t 396, at 0, ticks 3}`, whose first sample probes
 *     dangerous on `spinningaxe@112,144` at update 397, and the returned plan takes that hit at t397 (L104, 624 t).
 *   - Now, ON: 259 stopped walks are refused by the prefix probe, none is kept, and the answer is the OFF answer
 *     (refused at the axe, `161e00b1e451`).
 * Default tier: each solve takes a few seconds.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { restoreRequest } from '../../../scripts/procgen/seedlingSolveRequestCodec.js';
import { levelSourceFromAtlas } from './atlasSource.js';
import { AXE_PARTIAL_STALL_COUNTS, resetAxePartialStallCounts, withAxePartialStall } from './axePartialStall.js';
import { withAxeDoorstepKeep } from './axeDoorstepKeep.js';
import { withAxeHubHug } from './axeHubHug.js';
import { withAxeTurnSide } from './axeTurnSide.js';
import { withBeamWallLane } from './beamWallLane.js';
import { withBulbShove } from './bulbShove.js';
import { withContactFidelity } from './contactFidelity.js';
import { withDetourLazyVias } from './detourLazyVias.js';
import { ANYTIME_PASSES, solveAnytime } from './jsRuntimeSolver.js';
import { withWallLaneLeashStall } from './wallLaneLeashStall.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROW = JSON.parse(gunzipSync(readFileSync(join(HERE, 'fixtures', 'hammer-l103-axe',
    'l102-arrival-leg-request.json.gz'))).toString('utf8'));
// the arrival phase (ticks added to the captured `staging.seam.time`) at which the partial was kept with a hit stall
const PHASE_SHIFT = 9;
const TIMEOUT = 120_000;
/** The other five L102-L104 switches OFF (ON by default since 2026-12-19): this row is about `AXE_PARTIAL_STALL` alone. */
const othersOff = (fn) => [withAxeTurnSide, withBeamWallLane, withWallLaneLeashStall, withAxeDoorstepKeep, withDetourLazyVias]
    .reduce((inner, wrap) => () => wrap(false, inner), fn)();
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);

function solve(on) {
    const req = JSON.parse(JSON.stringify(ROW.request));
    req.staging.seam.time += PHASE_SHIFT;
    const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
    const levelSource = levelSourceFromAtlas(source.records);
    resetAxePartialStallCounts();
    // recorded before the L74/L75 pair went ON (2026-12-16): both pinned OFF, the BEFORE values kept (ON, both still
    // refuse at the axe, with another text: report `seedling-hammer-l74-l75.md`)
    const answer = othersOff(() => withBulbShove(false, () => withAxeHubHug(false, () => withContactFidelity(
        { partialDodgeReprobe: true },
        () => withAxePartialStall(on, () => solveAnytime({ ...tape, source, levelSource }, { passes }))))));
    const text = answer.ok ? JSON.stringify(answer.plan.solution.map((k) => [...k])) : String(answer.message ?? '');
    return { answer, text, hash: sha(text), counts: { ...AXE_PARTIAL_STALL_COUNTS } };
}

describe('AXE_PARTIAL_STALL — the hit plan (L103 from L102, arrival phase +9)', () => {
    it('the fixture is the captured request (boot L103, budget 2560)', () => {
        expect(ROW.key).toBe('level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64');
        expect(ROW.request.staging.boot).toEqual({ level: 103, x: 288, y: 144 });
        expect(ROW.request.budgetWork).toBe(2560);
        expect(ROW.goal).toBe('wasm-exit-103');
    });

    it('OFF: refused at the axe, the arm never asked', () => {
        const r = solve(false);
        expect(r.answer.ok).toBe(false);
        expect(r.hash).toBe('161e00b1e451');
        expect(r.text).toContain('spinningaxe@112,144');
        expect(r.counts.asked).toBe(0);
    }, TIMEOUT);

    it('ON: no stall whose own samples meet the axe is kept; the prefix probe refuses them and the OFF answer stands', () => {
        const r = solve(true);
        expect(r.answer.ok).toBe(false);
        expect(r.hash).toBe('161e00b1e451');
        expect(r.counts.asked).toBeGreaterThan(0);
        expect(r.counts.prefixRefused).toBe(259);
        expect(r.counts.kept).toBe(0);
        expect(r.counts.driven).toBe(0);
    }, TIMEOUT);
});
