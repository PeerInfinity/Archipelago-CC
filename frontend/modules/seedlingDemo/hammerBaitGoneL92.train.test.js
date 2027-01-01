/**
 * SEEDLING HAMMER-PHASE BAIT-REMOVED, the turn-on's rows (train tier): two requests of a played game in Level 92, solved as
 * the page solves them (`solveAnytime`, the page's work limit). The first try finds its way only with `BAIT_TARGET_GONE`;
 * the other one's plan is hit by a Bob before the bait is chosen, and stays refused.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BAIT_TARGET_GONE_COUNTS, withBaitTargetGone } from './solverBot.js';
import { replayTape, solveAnytime } from './jsRuntimeSolver.js';
import { atlasLevelSource } from './levelSource.js';

const REQUESTS = JSON.parse(readFileSync(new URL('./fixtures/hammer-bait-gone/l92-requests.json', import.meta.url), 'utf8'));
const ALREADY_TRUE = /bait \(jellyfish@120,64\): the dwell's condition .* is ALREADY TRUE before a tick is spent/;
const requestOf = (name) => {
    const r = structuredClone(REQUESTS[name]);
    return { ...r, perTick: r.perTick.map((k) => new Set(k)), levelSource: atlasLevelSource() };
};
const solve = (name, on) => withBaitTargetGone(on, () => {
    BAIT_TARGET_GONE_COUNTS.gone.length = 0;
    return solveAnytime(requestOf(name));
});

describe('hammer-phase BAIT-REMOVED: Level 92 as a played game asked it', () => {
    it('the first try: refused OFF; ON, out to Level 91 without a hit', () => {
        const off = solve('first', false);
        expect(off.ok).toBe(false);
        expect(off.message).toMatch(ALREADY_TRUE);

        const on = solve('first', true);
        expect(on.ok).toBe(true);
        expect(BAIT_TARGET_GONE_COUNTS.gone.map((g) => g.id)).toContain('jellyfish@120,64');
        const r = requestOf('first');
        const equips = new Map([...(on.plan.equipsAt ?? [])].map(([t, slot]) => [t + r.perTick.length, slot]));
        const run = replayTape({ ...r, perTick: [...r.perTick, ...on.plan.solution.map((k) => new Set(k))], equips });
        expect(run.playerHits).toEqual([]);
        expect(run.level).toBe(91);
    }, 300_000);

    it('a plan already hit before the bait stays refused ON, and is not counted', () => {
        const on = solve('hit', true);
        expect(on.ok).toBe(false);
        expect(on.message).toMatch(ALREADY_TRUE);
        expect(BAIT_TARGET_GONE_COUNTS.gone).toEqual([]);
    }, 300_000);
});
