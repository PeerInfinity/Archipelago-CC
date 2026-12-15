/**
 * ⛓ hammer-phase L40 TOTEM — the witness row (train tier: two solves of a captured page request, ~90 s).
 *
 * The whole-game walk's request L1 32:12 (re-measure-14; L40's Totem Part, `wasm-location-40`, the 2560 held retry): OFF
 * the dashless pass spends the whole budget (the forced-hit proof's forks) and the full pass gets 1 unit — a deadline
 * refusal. ON (`APITEM_START_WAIT`), the first ask defers the proof, EXHAUSTS, and the walk idled 25 ticks at the arrival
 * solves; the plan, replayed on a fresh run, takes no hit and no death.
 */
import { describe, expect, it } from 'vitest';

import { APITEM_START_WAIT_COUNTS, resetApitemStartWaitCounts, withApitemStartWait } from './solverBot.js';
import { solveCapturedL1 } from './hammerApitemStartWaitRows.js';

describe('APITEM_START_WAIT — L1 32:12 (L40 Totem Part 64,144, the arrival whose bomb phase refuses)', () => {
    it('OFF: the deadline refusal, byte-identical to the capture\'s answer', () => {
        resetApitemStartWaitCounts();
        const out = withApitemStartWait(false, () => solveCapturedL1());
        expect(out.ok).toBe(false);
        expect(out.answer).toBe('4af59f364225');
        expect(out.passes.map((p) => [p.pass, p.work, p.deadline])).toEqual([['dashless', 2561, 'crusher-fork'],
            ['full', 1, 'walk']]);
        expect(APITEM_START_WAIT_COUNTS.asked).toBe(0);
    }, 240_000);

    it('ON: solves hitless after a 25-tick idle — the fresh replay takes no hit or death', () => {
        resetApitemStartWaitCounts();
        const out = withApitemStartWait(true, () => solveCapturedL1());
        expect(out.ok).toBe(true);
        expect(out.answer).toBe('c24241860cb7');
        expect(out.ticks).toBe(2153);
        expect(out.modelHits).toEqual({ hits: 0, deaths: 0 });
        expect(out.hits).toEqual([]);
        expect(out.deaths).toBe(0);
        expect(out.end.level).toBe(40);
        expect(out.passes[0]).toMatchObject({ pass: 'dashless', ok: true, ticks: 2153, work: 2023 });
        expect(APITEM_START_WAIT_COUNTS.deferred).toBeGreaterThan(0);
        expect(APITEM_START_WAIT_COUNTS.tries[0]).toMatchObject({ t: 0, wait: 25, ok: true });
    }, 240_000);
});
