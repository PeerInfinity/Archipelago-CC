/**
 * ⛓ hammer-phase L40 TOTEM — the witness of `APITEM_START_WAIT`'s BOUND (train tier: two solves of a captured page
 * request, ~20 s). Slice `seedling-hammer-apitem-wait-cap`.
 *
 * Sweep 46139991641's L72 → L71 Chest request i=1 (the 2560 held retry; today's sweep no longer holds this route, so
 * this row is the only thing that notices the loss again). OFF the dashless pass refuses at 2253 units and the full
 * pass solves with 98: 181 ticks, 0 hits. Unbounded, ON's first (deferred) ask spends the same 2253, the 25-tick wait
 * spends the last 307 and the full pass gets 1 unit: a give-up. With the bound, the dashless pass has 307 left, less
 * than the first ask's 2253, so no wait is asked and the full pass solves as OFF does.
 */
import { describe, expect, it } from 'vitest';

import { APITEM_START_WAIT_COUNTS, resetApitemStartWaitCounts, withApitemStartWait } from './solverBot.js';
import { solveCapturedL71Chest } from './hammerApitemStartWaitRows.js';

const PLAN = '3f9bff2c38a5';

describe('APITEM_START_WAIT — the bound: L72 → L71 Chest (sweep 46139991641, i=1, 2560)', () => {
    it('OFF: the dashless pass refuses at 2253, the full pass solves with 98 — 181 t, hitless on a fresh replay', () => {
        resetApitemStartWaitCounts();
        const out = withApitemStartWait(false, () => solveCapturedL71Chest());
        expect(out.ok).toBe(true);
        expect(out.answer).toBe(PLAN);
        expect(out.ticks).toBe(181);
        expect(out.passes.map((p) => [p.pass, p.ok, p.work])).toEqual([['dashless', false, 2253], ['full', true, 98]]);
        expect(out.hits).toEqual([]);
        expect(out.deaths).toBe(0);
        expect(APITEM_START_WAIT_COUNTS.asked).toBe(0);
    }, 240_000);

    it('ON: the bound asks no wait (307 left < the first ask\'s 2253); the full pass solves OFF\'s plan, hitless', () => {
        resetApitemStartWaitCounts();
        const out = withApitemStartWait(true, () => solveCapturedL71Chest());
        expect(out.ok).toBe(true);
        expect(out.answer).toBe(PLAN);
        expect(out.ticks).toBe(181);
        expect(out.modelHits).toEqual({ hits: 0, deaths: 0 });
        expect(out.hits).toEqual([]);
        expect(out.deaths).toBe(0);
        expect(out.end.level).toBe(71);
        expect(out.passes.map((p) => [p.pass, p.ok, p.work])).toEqual([['dashless', false, 2253], ['full', true, 98]]);
        expect(APITEM_START_WAIT_COUNTS.deferred).toBeGreaterThan(0);
        expect(APITEM_START_WAIT_COUNTS.tries).toEqual([]);
        expect(APITEM_START_WAIT_COUNTS.capped).toEqual([{ t: 0, at: 25, price: 2253, left: 307 }]);
    }, 240_000);
});
