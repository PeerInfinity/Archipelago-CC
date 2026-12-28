/**
 * ⛓ seedling-js-decline-idle-reask — `DECLINE_IDLE_REASK` with the REAL solver on the recorded L40 Totem Part asks (the
 * contract with scripted answers is `declineIdleReask.test.js`). Work units are exact; a moved number is a solver change
 * to look at, not a page one.
 */
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { outOfWork, withDeclineIdleReask } from './declineIdleReask.js';
import { budgetedAnswer, l75ExitAsk, replayAsk, totemAsks, totemRig } from './declineIdleReaskRig.js';
import { withHeldRetryContinue } from './heldRetryContinue.js';
// ⛓ speed-pit flip (⚖ the maintainer 2026-12-16): these rows were recorded with `DASH_WINDOW_REFILL` OFF (now ON by default)
// and keep their values under it; the switch's own rows are `hammerDashWindowRefill.test.js`.
// ⛓ hammer-dash-skip (⚖ the maintainer 2026-12-26): since the leg pre-check ignores standing still at a leg's end, the
// re-arrival is no longer refused at +0 (its full pass finishes inside the budget), so the two rows about a REFUSED
// re-arrival run with `DASH_LEG_PRECHECK` OFF, where it still is.
import { withDashLegPrecheck, withDashWindowRefill } from './solverBot.js';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const { continuation, reArrival, levelSource } = totemAsks(ROOT);

/** Two rows solve cold asks of up to ~80 s each: alone they fit the tier's 300 s, on a loaded machine they do not. */
const SLOW = 600000;

/** The goal's asks with the real solver: `[idle ticks since the first ask, budget, work, plan ticks or null, hits]`, and how it ended. `scripted(n)`: the n-th ask refuses without the solver. */
function measure(enabled, ask, { scripted = () => false, ...options } = {}) {
    return withDashWindowRefill(false, () => withDeclineIdleReask(enabled, () => {
        const answers = [];
        const rig = totemRig({ ask, levelSource, ...options, answer: (request, n) => {
            const a = scripted(n) ? { result: { ok: false, kind: 'refusal', message: 'scripted', passes: [], work: 0 } } : budgetedAnswer(request, levelSource);
            answers.push(a.result);
            return a;
        } });
        const out = rig.settle();
        const asks = rig.asked().map((a, i) => [a.ticks - rig.start, a.budgetWork, answers[i].work,
            answers[i].ok ? answers[i].plan.solution.length : null, answers[i].ok ? answers[i].plan.modelHits.hits : null]);
        return { rig, asks, out, first: answers[0], row: rig.solver.stats.idleReasks?.[0] ?? null };
    }));
}

describe('⛓ the recorded refusals', () => {
    it('the continuation (5 idle ticks after flag 7): OFF refused at 204 and re-arrived; ON solves hitless at +32', () => {
        const off = measure(false, continuation);
        expect(off.asks).toEqual([[0, 640, 204, null, null]]);
        expect(off.first.message).toContain('HAMMER_PHASE_RUNG');
        expect(off.rig.reArrivals).toHaveLength(1);
        const on = measure(true, continuation);
        expect(on.asks[0]).toEqual(off.asks[0]);
        expect(on.asks.map((a) => a[0])).toEqual([0, 8, 16, 24, 32]);
        expect(on.asks.slice(1, -1).every((a) => a[3] === null)).toBe(true);
        expect(on.asks.at(-1).slice(3)).toEqual([625, 0]);
        expect(on.rig.solver.planning).toBe(true);
        expect(on.rig.reArrivals).toEqual([]);
        expect(on.row).toMatchObject({ kind: 'continuation', unheld: 5, end: 'solved' });
    }, SLOW);

    // ⛓ seedling-held-retry-continue: recorded with the retry as a second request, so it runs with that switch off
    it('the re-arrival, the retry its own request: OFF cut at 642, then the retry\'s refusal fails it by name; ON solves hitless at +24', () => {
        // +8 and +16 are scripted: measured with the solver they refuse like the first ask, at 3203 units (~96 s) each
        const on = withDashLegPrecheck(false, () => withHeldRetryContinue(false,
            () => measure(true, reArrival, { scripted: (n) => n === 2 || n === 3 })));
        // the first two asks are OFF's whole story (the same requests): cut, then a dashless refusal with the full pass cut
        expect(on.asks.slice(0, 2)).toEqual([[0, 640, 642, null, null], [0, 2560, 2561, null, null]]);
        expect(on.asks.filter((a) => a[1] === 640).map((a) => a[0])).toEqual([0, 8, 16, 24]);
        expect(on.asks.at(-1)).toEqual([24, 2560, 2008, 1889, 0]);
        expect(on.rig.solver.planning).toBe(true);
        expect(on.row).toMatchObject({ kind: 'fresh', unheld: 0, end: 'solved' });
    }, SLOW);

    it('the re-arrival, the first ask running on into its retry: one ask per moment, the same refusal and the same solve at +24', () => {
        // +8 and +16 are scripted, as above
        const on = withDashLegPrecheck(false, () => withHeldRetryContinue(true,
            () => measure(true, reArrival, { scripted: (n) => n === 1 || n === 2 })));
        expect(on.asks.map((a) => a.slice(0, 2))).toEqual([[0, 640], [8, 640], [16, 640], [24, 640]]);
        // cut at the RETRY's budget (2560), not at its own
        expect(on.asks[0]).toEqual([0, 640, 2561, null, null]);
        const [, , work, ticks, hits] = on.asks.at(-1);
        expect([ticks, hits]).toEqual([1889, 0]);
        expect(work).toBeGreaterThan(640);
        expect(work).toBeLessThanOrEqual(2560);
        expect(on.rig.solver.planning).toBe(true);
        expect(on.row).toMatchObject({ kind: 'fresh', unheld: 0, end: 'solved' });
    }, SLOW);

    it('the re-arrival with today\'s defaults: the first ask solves it hitless, so nothing is asked again', () => {
        const answers = [];
        const rig = totemRig({ ask: reArrival, levelSource, answer: (request) => {
            const a = budgetedAnswer(request, levelSource);
            answers.push(a.result);
            return a;
        } });
        rig.settle();
        expect(answers).toHaveLength(1);
        expect(answers[0]).toMatchObject({ ok: true, plan: { modelHits: { hits: 0, deaths: 0 } } });
        expect(rig.solver.planning).toBe(true);
        expect(rig.reArrivals).toEqual([]);
        expect(rig.solver.stats.idleReasks ?? []).toEqual([]);
        // the plan on a fresh run of the same arrival
        const { solution, equipsAt } = answers[0].plan;
        const run = replayAsk({ ...reArrival, equips: new Map(equipsAt ?? []) }, solution, levelSource);
        expect([run.playerHits.length, run.playerDeaths.length, run.level]).toEqual([0, 0, 40]);
        // it ends AT the Totem Part (the middle of its 16 px box), not short of it
        const { x, y } = reArrival.solverGoal.placement;
        expect(Math.hypot(run.state.x - (x + 8), run.state.y - (y + 8))).toBeLessThan(16);
    }, SLOW);

    it('6 idle ticks after flag 7: +32 solves WITH a hit, so it is not played and the re-arrival follows', () => {
        // the refusals before it are scripted (the continuation row asks five for real); only the last ask is the solver's
        const on = measure(true, continuation, { idle: 6, scripted: (n) => n < 4 });
        expect(on.asks.map((a) => a[0])).toEqual([0, 8, 16, 24, 32]);
        expect(on.asks.at(-1)[3]).not.toBe(null);
        expect(on.asks.at(-1)[4]).toBeGreaterThan(0);
        expect(on.rig.solver.planning).toBe(false);
        expect(on.rig.reArrivals).toHaveLength(1);
    });

    it('L75\'s exit ask that stopped a whole game: OFF out of work and failed by name; ON solves hitless at +8', () => {
        const { ask, goal } = l75ExitAsk();
        // today's defaults (the wrapper of the rows above is theirs alone)
        const drive = (enabled) => withDeclineIdleReask(enabled, () => {
            const answers = [];
            const rig = totemRig({ ask, goal, levelSource, idle: ask.idleTicks, answer: (request) => {
                const a = budgetedAnswer(request, levelSource);
                answers.push(a.result);
                return a;
            } });
            return { rig, answers, out: rig.settle() };
        });
        const off = drive(false);
        expect(off.answers.every((a) => outOfWork(a))).toBe(true);
        expect(off.out.failed).toMatch(/ran out of 640, then 2560 work units/);
        const on = drive(true);
        expect(on.rig.asked().map((a) => a.ticks - on.rig.start)).toEqual([...off.answers.map(() => 0), 8]);
        expect(on.answers.at(-1)).toMatchObject({ ok: true, plan: { modelHits: { hits: 0, deaths: 0 } } });
        expect(on.rig.solver.planning).toBe(true);
        expect(on.rig.reArrivals).toEqual([]);
        expect(on.rig.solver.stats.idleReasks[0]).toMatchObject({ kind: 'fresh', unheld: ask.idleTicks, end: 'solved' });
    }, SLOW);
});
