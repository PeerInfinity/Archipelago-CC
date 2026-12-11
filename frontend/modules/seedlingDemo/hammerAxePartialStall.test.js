/**
 * seedlingDemo/hammerAxePartialStall.test — ⛓ SEEDLING HAMMER L103: the L103 spinning-axe wall (`AXE_PARTIAL_STALL`,
 * OFF). ⚖ The user approved the slice on 2026-12-07 ("L103 axe wall (Recommended)").
 *
 * The state is the page's own request for the divergence-sweep leg `level_103 <- in_L104_144_128 ->
 * exit:out_teleporter_304_144` (goal `wasm-exit-103`, boot L103 (16,64), budget 2560, its second ask), captured on
 * `seedling_bot_ap_p4h` under env set A, unchanged; its level source is the request's own atlas records. The planner's
 * corridor crosses `spinningaxe@112,144`'s pocket turning with the blade, and the axe has a window on it, but every
 * stall that clears the blade then meets `beamtower@208,248` further down the corridor, so the AXE arm (which certifies
 * the WHOLE walk) refuses.
 *   - OFF: the combat ladder is EXHAUSTED on the axe; REFUSED (answer `5fb1b668ad5c`), work 1558, the arm not asked.
 *   - ON (+ `partialDodgeReprobe`, the one switch of set A it needs): the stall at sample 137 for 12 ticks is kept as a
 *     partial naming the beam tower, driven, and the rest re-probed; SOLVED: 621 ticks, 0 hits, 0 deaths, in L102
 *     (answer `df31727fa1d2`), work 321.
 *   - ON without `partialDodgeReprobe`: not asked (the rest would be walked unprobed), the OFF answer.
 * Default tier: each solve takes 1–6 s.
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
import { withContactFidelity } from './contactFidelity.js';
import { ANYTIME_PASSES, replayTape, solveAnytime } from './jsRuntimeSolver.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROW = JSON.parse(gunzipSync(readFileSync(join(HERE, 'fixtures', 'hammer-l103-axe', 'l103-leg-request.json.gz')))
    .toString('utf8'));
const TIMEOUT = 120_000;
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);

function solve(on, reprobe) {
    const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(ROW.request);
    const levelSource = levelSourceFromAtlas(source.records);
    resetAxePartialStallCounts();
    const answer = withContactFidelity({ partialDodgeReprobe: reprobe }, () => withAxePartialStall(on,
        () => solveAnytime({ ...tape, source, levelSource }, { passes })));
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
        counts: { ...AXE_PARTIAL_STALL_COUNTS, rows: [...AXE_PARTIAL_STALL_COUNTS.rows] } };
}

describe('AXE_PARTIAL_STALL — the L103 leg (in_L104 -> teleporter to L102, the spinning-axe wall)', () => {
    it('the fixture is the captured request (boot L103, budget 2560)', () => {
        expect(ROW.key).toBe('level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144');
        expect(ROW.request.staging.boot).toEqual({ level: 103, x: 16, y: 64 });
        expect(ROW.request.budgetWork).toBe(2560);
        expect(ROW.goal).toBe('wasm-exit-103');
    });

    it('OFF: refused on the axe, the arm never asked', () => {
        const r = solve(false, true);
        expect(r.answer.ok).toBe(false);
        expect(r.hash).toBe('5fb1b668ad5c');
        expect(String(r.answer.message)).toContain('spinningaxe@112,144');
        expect(r.counts.asked).toBe(0);
    }, TIMEOUT);

    it('ON without partialDodgeReprobe: not asked, the OFF answer', () => {
        const r = solve(true, false);
        expect(r.hash).toBe('5fb1b668ad5c');
        expect(r.counts.asked).toBe(0);
    }, TIMEOUT);

    it('ON: the beam-bound stall is kept, driven and the rest re-probed; solved hitless (621 t, L102)', () => {
        const r = solve(true, true);
        expect(r.answer.ok).toBe(true);
        expect(r.hash).toBe('df31727fa1d2');
        expect(r.answer.work).toBeLessThanOrEqual(ROW.request.budgetWork);
        expect(r.play).toEqual({ ticks: 621, hits: 0, deaths: 0, level: 102 });
        expect(r.counts).toMatchObject({ asked: 1, kept: 1, driven: 1 });
        expect(r.counts.rows[0]).toMatchObject({ level: 103, at: 137, ticks: 12, partial: ['beamtower@208,248'] });
    }, TIMEOUT);
});
