/**
 * seedlingDemo/declineIdleReaskRig — the two recorded L40 Totem Part asks (`fixtures/decline-idle-reask-evidence/`)
 * on the page's OWN solver (`createRuntimeSolver`) over a live session, for `declineIdleReask*.test.js` (node only).
 *
 * The rooms are rebuilt from committed files (`l25Sets(root).deliveredSource`: the seed-1 playthrough's delivered set,
 * the world the recording had mounted). The continuation's history is PLAYED through the solver: an earlier goal whose
 * answer is the recorded plan, equips included, then idle ticks, then the Totem goal.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { l25Sets } from './fidelityL25ApItem.js';
import { answeredOf } from './hammerHitPlanRetryRows.js';
import { ANYTIME_PASSES, createRuntimeSolver, liveOf, replayTape, solveAnytime } from './jsRuntimeSolver.js';
import { createManualSession } from './watchManual.js';

export const TOTEM_ASKS = 'frontend/modules/seedlingDemo/fixtures/decline-idle-reask-evidence/l40-totem-asks.json';

/** The fixture's two asks, `keys` unfolded to one key set per tick (`perTick`), and the room source. */
export function totemAsks(root) {
    const raw = JSON.parse(readFileSync(join(root, TOTEM_ASKS), 'utf8'));
    const open = (a) => ({ ...a, equips: new Map(a.equips),
        perTick: a.keys.flatMap(([k, n]) => Array.from({ length: n }, () => new Set(k ? k.split('+') : []))) });
    return { continuation: open(raw.continuation), reArrival: open(raw.reArrival), levelSource: l25Sets(root).deliveredSource };
}

/** The recorded L75 exit ask that ran out of work in a whole game, in `totemAsks`'s shape, and its goal. */
export function l75ExitAsk() {
    const ask = JSON.parse(readFileSync(new URL('./fixtures/decline-idle-reask-evidence/l75-exit-ask.json', import.meta.url), 'utf8'));
    return { ask: { ...ask, equips: new Map(), perTick: idleKeys(ask.idleTicks), planTicks: 0 }, goal: ask.goal };
}

export const idleKeys = (n) => Array.from({ length: n }, () => new Set());

/** A run of `ask` after `keys` (its staging, its equips). */
export const replayAsk = (ask, keys, levelSource) => replayTape({ staging: structuredClone(ask.staging), perTick: keys, levelSource,
    scratchPersistence: true, equips: ask.equips, capabilities: ask.capabilities });

/** The worker's answer to a page request, in node: the request's own budget and passes (the in-place service drops both). */
export function budgetedAnswer(request, levelSource) {
    const { passes = ANYTIME_PASSES, source: _s, ...tape } = request;
    const result = solveAnytime({ ...tape, levelSource }, { passes });
    return { result, answered: answeredOf(result, passes) };
}

/** A service that settles at once with `answer(request, n)` (`{result, answered?}`), keeping what it was asked. */
export function settledService(answer) {
    const asked = [];
    return { asked, kind: 'stub', warm() {}, dispose() {},
        start(request) {
            const n = asked.length;
            asked.push({ ticks: request.perTick.length, budgetWork: request.budgetWork, passes: request.passes ?? null,
                request: { ...request, perTick: [...request.perTick] } });
            const { result, answered = 0 } = answer(request, n);
            return { settled: true, started: true, result, answered, passes: result.passes ?? [], cancel() {} };
        } };
}

/**
 * The page's solver at the moment of an ask. `ask` one of `totemAsks`; `planTail`: idle ticks played as the END of the
 * earlier plan (so they count as the plan's); `idle`: idle ticks after it, with no plan (default: the recording's own).
 * `goal`: the goal asked for, instead of the Totem Part's; `reArrive: false`: a page with no forced re-arrival.
 * `answer(request, n)` serves the goal's asks, `n` from 0. `tick()` is one page tick: `{held}` steps the session.
 */
export function totemRig({ ask, levelSource, answer, planTail = 0, idle = ask.perTick.length - ask.planTicks, wrapRun = (r) => r,
    goal: asksFor = null, reArrive = true }) {
    const session = createManualSession({ levelSource, staging: structuredClone(ask.staging), name: 'js-runtime', scratchPersistence: true,
        capabilities: ask.capabilities });
    const run = wrapRun(session.run);
    const view = { get staging() { return session.staging; }, get perTick() { return session.perTick; }, run, capabilities: session.capabilities };
    const events = [];
    const reArrivals = [];
    const planKeys = [...ask.perTick.slice(0, ask.planTicks), ...idleKeys(planTail)];
    let priming = planKeys.length > 0;
    const service = settledService((request, n) => (priming ? { result: { ok: true, plan: earlierPlan() } } : answer(request, n - (planKeys.length > 0 ? 1 : 0))));
    /** The earlier goal's plan: the recorded keys, each with the row the run stands on before it. */
    function earlierPlan() {
        const shadow = replayAsk(ask, [], levelSource);
        const row = () => ({ level: shadow.level, x: shadow.state.x, y: shadow.state.y, deaths: shadow.playerDeaths.length });
        const expected = [row()];
        planKeys.forEach((k, i) => {
            if (ask.equips.has(i)) shadow.equipNow(ask.equips.get(i));
            shadow.advance(k);
            expected.push(row());
        });
        return { solution: planKeys, expected, equipsAt: ask.equips, verbs: ['walk'], replayMs: 0, solveMs: 0, prefixLength: 0 };
    }
    const solver = createRuntimeSolver({ getSession: () => view, getLevelSource: () => levelSource, solveService: service,
        placementOf: (g) => g.at, onEvent: (e) => events.push(e), reArrive: reArrive ? (why) => { reArrivals.push(why); return true; } : null });
    solver.enabled = true;
    const goalAt = (name, at) => ({ kind: 'location', level: ask.staging.boot.level, name, at });
    /** The walker's part for an exit goal: which of the room's teleporters stands on the goal's tile. */
    const resolvedOf = (g) => (g.kind !== 'exit' ? {} : { allowTeleporter: run.world.teleporters.findIndex((t) => g.tiles
        .some(([x, y]) => Math.floor(t.x / 16) === x && Math.floor(t.y / 16) === y)) });
    let goal = goalAt('the earlier goal', { x: 0, y: 0 });
    const tick = () => {
        const out = solver.keysFor(run, goal, resolvedOf(goal));
        if (out?.held) session.step(out.held);
        return out;
    };
    for (let i = 0; i < planKeys.length; i += 1) if (!tick()?.held) throw new Error(`declineIdleReaskRig: the earlier plan stopped at tick ${i}`);
    for (let i = 0; i < idle; i += 1) session.step(new Set());
    priming = false;
    solver.clear();
    goal = asksFor ?? goalAt('Totem Part 64,144', ask.solverGoal.placement);
    const asked = () => service.asked.slice(planKeys.length > 0 ? 1 : 0);
    return { solver, session, run, events, reArrivals, tick, asked, start: session.perTick.length,
        /** Tick until the schedule (if any) is over: a plan's first key, a forced re-arrival, a decline or a failure. */
        settle(max = 200) {
            for (let i = 0; i < max; i += 1) {
                const out = tick();
                if (out?.solving && reArrivals.length === 0) continue; // a held retry: its answer is the next tick's
                if (!out?.held || solver.planning) return out;
            }
            throw new Error('declineIdleReaskRig: never settled');
        } };
}

export { liveOf };
