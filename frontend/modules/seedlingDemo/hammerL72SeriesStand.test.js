/**
 * seedlingDemo/hammerL72SeriesStand.test — ⛓ SEEDLING HAMMER-PHASE L72 SERIES STAND: the PHASE arm's series partial
 * stops at the FIRST sample past a crossed clock where the player can let go and stand (`phaseSeriesPartialOf`'s
 * `standsAt`, solverBot's `seriesStands`), and the arm asks its deadline once per preview
 * (`PHASE_DODGE_ASK_PER_PREVIEW`). ⚖ The maintainer approved the slice on 2026-12-16 ("Build it, on if it passes").
 *
 * The fixture is three of the recorded `L72 -> L73` asks (live held retries from browser games, `reach-exit
 * (176,0)->L73`), cut from the slice's pool of 345, one per defect. Each is solved at 2560 units with
 * `PHASE_SERIES_PARTIAL` ON, as the page's held retry does. What the OLD stop rule (the LAST gap sample before the
 * danger) did with each, measured at the slice's base with both switches ON (report
 * `seedling-hammer-l72-series-stand.md`):
 *   - `glide` (Game.time 119089): driven to sample 244, the player glides into `lavachain@224,160`'s arm; the ladder is
 *     EXHAUSTED ("every input from here is hit"). The first stop solves it hitless.
 *   - `long-drive` (Game.time 108933): driven ~280 ticks past the stall to sample 466; the preview does not foresee a
 *     LavaRunner, and the plan ships with 1 hit. The first stop solves it hitless.
 *   - `work-limit` (Game.time 110970): with the deadline asked once per STALL LENGTH (`PHASE_DODGE_ASK_PER_PREVIEW`
 *     OFF) the arm runs out of units and the walk refuses on the deadline; asked once per preview it solves hitless.
 * Mutants (each shown red in the report): the old last-gap stop (glide and long-drive red), the let-go preview without
 * its reach test (glide red), the per-stall-length ask forced (work-limit red).
 * Default tier: each solve takes 3–7 s.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { restoreRequest } from '../../../scripts/procgen/seedlingSolveRequestCodec.js';
import { totemAsks } from './declineIdleReaskRig.js';
import { ANYTIME_PASSES, replayTape, solveAnytime } from './jsRuntimeSolver.js';
import { previewWalk } from './solverBot.js';
import { withPhaseDodgeAskPerPreview } from './phaseDodgeAskPerPreview.js';
import { PHASE_SERIES_PARTIAL_COUNTS, resetPhaseSeriesPartialCounts, withPhaseSeriesPartial } from './phaseSeriesPartial.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
const ASKS = gunzipSync(readFileSync(join(HERE, 'fixtures', 'hammer-l72-series-stand', 'l72-asks.jsonl.gz')))
    .toString('utf8').trim().split('\n').map((l) => JSON.parse(l));
const { levelSource } = totemAsks(ROOT);
const BUDGET = 2560;
const TIMEOUT = 120_000;

function solve(defect, perPreview) {
    const row = ASKS.find((r) => r.defect === defect);
    const { passes = ANYTIME_PASSES, source: _s, ...tape } = restoreRequest(row.request);
    tape.perTick = tape.perTick.map((k) => new Set(k));
    resetPhaseSeriesPartialCounts();
    const answer = withPhaseSeriesPartial(true, () => withPhaseDodgeAskPerPreview(perPreview,
        () => solveAnytime({ ...tape, budgetWork: BUDGET, levelSource }, { passes })));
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
        play = { hits: run.playerHits.length - h0, deaths: run.playerDeaths.length - d0, level: run.level };
    }
    return { answer, play, counts: { ...PHASE_SERIES_PARTIAL_COUNTS, rows: [...PHASE_SERIES_PARTIAL_COUNTS.rows] } };
}

const solvedHitless = (r) => {
    expect(r.answer.ok).toBe(true);
    expect(r.answer.work).toBeLessThanOrEqual(BUDGET + 3);
    expect(r.answer.plan.modelHits).toEqual({ hits: 0, deaths: 0 });
    expect(r.play).toEqual({ hits: 0, deaths: 0, level: 73 });
};

describe('previewWalk `release` — the let-go preview the stop is tested by', () => {
    // the glide ask's arrival (L72, (24,264)); walking 64 px east runs into the lava (the walk DROWNS)
    const arrival = () => {
        const { source: _s, passes: _p, ...tape } = restoreRequest(ASKS.find((r) => r.defect === 'glide').request);
        return replayTape({ staging: tape.staging, perTick: tape.perTick.map((k) => new Set(k)), levelSource,
            equips: tape.equips ?? null, scratchPersistence: true });
    };
    const STALL = { at: 2, ticks: 3 };
    const AT = 20;
    const REST = 12;

    it('walks the same keys to the let-go, then stands with no walk keys until at rest, and ends there', () => {
        const run = arrival();
        const wps = [{ x: run.state.x + 64, y: run.state.y }];
        const walk = previewWalk(run, wps, 0, { stall: STALL });
        const rel = previewWalk(run, wps, 0, { stall: STALL, release: { at: AT, ticks: REST } });
        expect(walk.truncated?.kind).toBe('drowned');
        expect('released' in walk).toBe(false);
        expect(rel.truncated).toBeNull();
        const strip = (sm) => ({ x: sm.x, y: sm.y, held: [...sm.held], phase: sm.phase ?? null });
        expect(rel.samples.slice(0, AT).map(strip)).toEqual(walk.samples.slice(0, AT).map(strip));
        const tail = rel.samples.slice(AT);
        expect(tail.length).toBeGreaterThan(0);
        expect(tail.length).toBeLessThanOrEqual(REST);
        expect(tail.every((sm) => sm.phase === 'release' && sm.held.size === 0)).toBe(true);
        // still moving at the let-go, so the player glides on, then rests
        expect(tail[0].x).toBe(walk.samples[AT].x);
        expect(tail.at(-1).x).toBeGreaterThan(tail[0].x);
        expect(rel.released).toMatchObject({ at: AT, rested: true, y: run.state.y });
        expect(rel.released.x).toBeGreaterThan(tail.at(-1).x - 1e-9);
    });

    it('a let-go past the walk\'s end is never reached (`released` null)', () => {
        const run = arrival();
        const rel = previewWalk(run, [{ x: run.state.x + 64, y: run.state.y }], 0,
            { stall: STALL, release: { at: 500, ticks: REST } });
        expect(rel.released).toBeNull();
    });
});

describe('L72 SERIES STAND — the recorded L72 -> L73 asks', () => {
    it('the fixture holds one ask per defect, each an L72 reach-exit toward L73', () => {
        expect(ASKS.map((r) => r.defect).sort()).toEqual(['glide', 'long-drive', 'work-limit']);
        for (const r of ASKS) expect(restoreRequest(r.request).staging.boot.level).toBe(72);
    });

    it('glide: the first stop the player can stand at is kept, and the ask solves hitless in L73', () => {
        const r = solve('glide', true);
        solvedHitless(r);
        expect(r.counts.kept).toBeGreaterThan(0);
        // every kept stop came from a let-go preview, and stands short of the danger it was searched for
        expect(r.counts.stops).toBeGreaterThanOrEqual(r.counts.kept);
        for (const row of r.counts.rows) expect(row.upto).toBeGreaterThanOrEqual(row.at + row.ticks);
    }, TIMEOUT);

    it('long-drive: the drive ends at the first stop, so no LavaRunner hit ships; solved hitless in L73', () => {
        solvedHitless(solve('long-drive', true));
    }, TIMEOUT);

    it('work-limit: asked once per stall length the walk runs out of units; once per preview it solves hitless', () => {
        const off = solve('work-limit', false);
        expect(off.answer.ok).toBe(false);
        expect(String(off.answer.message)).toContain('deadline');
        solvedHitless(solve('work-limit', true));
    }, TIMEOUT);
});
