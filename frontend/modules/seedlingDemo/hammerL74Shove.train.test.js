// TRAIN tier: each row is a whole L74 solve (seconds each). Runs on js-land/** train pushes and on dispatch, NOT on a
// slice push. `npm run test:unit:train`.
/**
 * seedlingDemo/hammerL74Shove.train.test — ⛓ SEEDLING HAMMER L74/L75: the L74 → L75 leg the browser game stalled on
 * (`BULB_SHOVE`). ⚖ The maintainer approved the pair's switch on 2026-12-16 (record 8e2e0275), and the error message's
 * fix with it (record 61a4a67c).
 *
 * The fixture is two of the eight L74 page requests one browser game recorded on 2026-12-16 (main 4c9d42c512, which
 * stalled for good in L74), unchanged: ask 206 (the first after the forced re-entry, no prefix) and ask 208 (90 ticks
 * of prefix). Both are staged with the Dark Shield granted. Their level source is the delivered AP set
 * (`declineIdleReaskRig.totemAsks`), the one the recording rig used. Both are solved at budget 2560.
 *   - 208 OFF: the solver's own drive presses on the tick after a hit that parked no facing, and the run's thrust threw
 *     `slashRect: direction -1 is not 0..3` (the raw text the page showed). It is now the `PRESS_NO_FACING` refusal,
 *     by name; the verdict, the work and the ticks are unchanged (the slice report's 13-ask table).
 *   - 208 ON: the shield bump kills the Bulb off the way; solved, 225 ticks, 0 hits and 0 deaths on a fresh replay.
 *   - 206 ON: the shove rung is asked and refuses; the TIME rung's refusal below it now reaches the decision rows (the
 *     solve's progress tree), as every other rung's does. The verdict is unchanged (refused at the kill's dwell).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { restoreRequest } from '../../../scripts/procgen/seedlingSolveRequestCodec.js';
import { BULB_SHOVE_COUNTS, resetBulbShoveCounts, withBulbShove } from './bulbShove.js';
import { totemAsks } from './declineIdleReaskRig.js';
import { ANYTIME_PASSES, replayTape, solveAnytime } from './jsRuntimeSolver.js';
import { PRESS_NO_FACING_BOUND } from './pressNoFacing.js';
import { withSolveProgress } from './solveProgress.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
const ROWS = gunzipSync(readFileSync(join(HERE, 'fixtures', 'hammer-l74-shove', 'l74-asks-206-208.jsonl.gz')))
    .toString('utf8').trim().split('\n').map((l) => JSON.parse(l));
const ask = (n) => ROWS.find((r) => r.key.endsWith(`-${n}`));
const { levelSource } = totemAsks(ROOT);
const BUDGET = 2560;
const TIMEOUT = 300_000;

function tapeOf(row) {
    const { passes = ANYTIME_PASSES, ...tape } = restoreRequest(row.request);
    return { passes, tape: { ...tape, perTick: tape.perTick.map((k) => new Set(k)), budgetWork: BUDGET, levelSource } };
}

/** Solve `row` with the shove `on`; a solved plan is played on a fresh replay of the request's own prefix. */
function solve(row, on, onProgress = null) {
    const { passes, tape } = tapeOf(row);
    resetBulbShoveCounts();
    const go = () => withBulbShove(on, () => solveAnytime(tape, { passes }));
    const answer = onProgress ? withSolveProgress(onProgress, go) : go();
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
    return { answer, play, counts: { ...BULB_SHOVE_COUNTS } };
}

describe('L74 → L75, the recorded browser asks (Dark Shield granted)', () => {
    it('the fixture is the recorded pair: L74, the Dark Shield held, the page refused both', () => {
        for (const n of [206, 208]) {
            const r = ask(n);
            expect(r.request.staging.boot.level).toBe(74);
            expect(r.request.staging.seam.items.hasDarkShield).toBe(true);
            expect(r.answer.ok).toBe(false);
        }
        expect(ask(208).answer.message).toBe('slashRect: direction -1 is not 0..3');
    });

    it('208 OFF: refused by name (PRESS_NO_FACING, the drive\'s press), not the raw slashRect throw', () => {
        const r = solve(ask(208), false);
        expect(r.answer.ok).toBe(false);
        expect(r.answer.kind).toBe('refusal');
        expect(r.answer.message.startsWith(`${PRESS_NO_FACING_BOUND}: `)).toBe(true);
        expect(r.answer.message).toContain('(drive)');
        expect(r.answer.message).toContain('the preview said: slashRect: direction -1 is not 0..3');
        expect(r.counts.asked).toBe(0);
    }, TIMEOUT);

    it('208 ON: solved, 0 hits and 0 deaths on a fresh replay, the shove driven', () => {
        const r = solve(ask(208), true);
        expect(r.answer.ok).toBe(true);
        expect(r.play).toMatchObject({ hits: 0, deaths: 0 });
        expect(r.play.ticks).toBe(225);
        expect(r.counts.driven).toBeGreaterThanOrEqual(1);
    }, TIMEOUT);

    it('206 ON: the shove refuses and TIME\'s refusal below it reaches the decision rows', () => {
        let last = null;
        const r = solve(ask(206), true, (site, peek) => { if (site === 'rung' || site === 'done') last = peek(); });
        expect(r.answer.ok).toBe(false);
        expect(r.counts.asked).toBeGreaterThanOrEqual(1);
        expect(r.counts.kept).toBe(0);
        const rungs = [];
        const walk = (n) => {
            if (!n || typeof n !== 'object') return;
            if (n.role === 'rung') rungs.push(n);
            for (const c of n.children ?? []) walk(c);
        };
        walk(last.tree);
        const time = rungs.find((n) => n.label === 'time');
        const shove = rungs.find((n) => n.label === 'shove-hazard');
        expect(Object.keys(time.rejections).length).toBeGreaterThan(0);
        expect(shove.attempts).toBeGreaterThanOrEqual(1);
        expect(Object.keys(shove.rejections).length).toBeGreaterThan(0);
    }, TIMEOUT);
});
