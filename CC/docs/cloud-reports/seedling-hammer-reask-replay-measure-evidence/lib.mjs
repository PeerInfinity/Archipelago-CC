// seedling-hammer-reask-replay-measure — the shared rig. Every ask is the PAGE's own solver (`createRuntimeSolver`)
// over a live manual session, its answers the real `solveAnytime` on the request's own budget and passes
// (`declineIdleReaskRig.budgetedAnswer`), as `declineIdleReask.train.test.js` drives it. Nothing is scripted.
// `pageRig` is `declineIdleReaskRig.totemRig` with the final goal a parameter (the arrival ask's goal is a clear-tag
// event, not the Totem placement); it is proven equal to `totemRig` on R1 in a1-gate.mjs.
import { readFileSync, existsSync, appendFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

export const T = process.env.TREE ?? process.cwd();
const S = `${T}/frontend/modules/seedlingDemo/`;
export const J = await import(`${S}jsRuntimeSolver.js`);
export const R = await import(`${S}declineIdleReaskRig.js`);
export const D = await import(`${S}declineIdleReask.js`);
const { createManualSession } = await import(`${S}watchManual.js`);
const { SeedlingRng } = await import(`${S}rng.js`);
const { solveRequestIdentity } = await import(`${T}/frontend/modules/flashPanel/seedlingCheckpointResume.js`);
const { canonicalDigestText, digestOfText } = await import(`${S}levelRun.js`);

export const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);
export const done = (f) => (existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
export const out = (f, o) => appendFileSync(f, `${JSON.stringify(o)}\n`);
export const identityOf = (request) => digestOfText(canonicalDigestText(solveRequestIdentity(request)));
export const idleKeys = (n) => Array.from({ length: n }, () => new Set());

export const ASKS = R.totemAsks(T);
export const levelSource = ASKS.levelSource;

/** The page goal the atlas maps `L40 flag 7: wandlock@208,128 cleared` to (`seedlingPlaybackController.atlasEventGoal`). */
export const FLAG7_GOAL = Object.freeze({ kind: 'location', level: 40, tag: null, entityType: null,
    name: 'L40 flag 7: wandlock@208,128 cleared',
    event: { eventId: null, tag: { level: 40, tag: 7 }, at: { x: 208, y: 128 }, obstacle: 'wandlock@208,128' } });
/** The Totem goal as `totemRig` spells it. */
export const TOTEM_GOAL = Object.freeze({ kind: 'location', level: 40, name: 'Totem Part 64,144', at: { x: 64, y: 144 } });

/** One answer → a row. */
export function rowOfAnswer(result, request, ms) {
    const ok = result.ok === true;
    return { budget: request.budgetWork ?? null, passes: (request.passes ?? J.ANYTIME_PASSES).map((p) => p.pass ?? p.name ?? p),
        work: result.work ?? null, ok, kind: result.kind ?? null, deadline: result.deadline ? true : false,
        roomRefusal: D.roomRefusal(result),
        ticks: ok ? result.plan.solution.length : null,
        hits: ok ? (result.plan.modelHits ? result.plan.modelHits.hits + result.plan.modelHits.deaths : null) : null,
        why: ok ? null : whyOf(result.message), ms,
        passRows: (result.passes ?? result.plan?.passes ?? []).map((p) => [p.pass, p.ok, p.work, p.limit ?? null]) };
}
export function whyOf(message) {
    const m = String(message ?? '');
    if (m.includes('anytime deadline')) return 'deadline';
    if (m.includes('HAMMER_PHASE_RUNG')) return 'corner(HAMMER_PHASE_RUNG)';
    if (m.includes('MOVING_WAIT') || m.includes('BombPusher')) return 'bomb-hold(MOVING_WAIT)';
    if (m.includes('7x7 rect') || m.includes('nowhere')) return 'no-cell';
    if (m.includes('EXHAUSTED')) return 'ladder-exhausted';
    return `other: ${m.replace(/^solverBot\([^)]*\)\s*/, '').slice(0, 140)}`;
}

/**
 * The page's solver at one moment. `staging`; `planKeys` (an earlier goal's plan, played through the solver so the
 * next ask is a CONTINUATION) with its `planEquips` (Map perTick index → slot); `idle` ticks after it; `goal` (the page
 * goal). Every ask of `goal` is the real solver. Returns the rig and the answers in order.
 */
export function pageRig({ staging, planKeys = [], planEquips = new Map(), idle = 0, goal, capabilities }) {
    const session = createManualSession({ levelSource, staging: structuredClone(staging), name: 'js-runtime', scratchPersistence: true, capabilities });
    const run = session.run;
    const view = { get staging() { return session.staging; }, get perTick() { return session.perTick; }, run, capabilities: session.capabilities };
    const events = [];
    const reArrivals = [];
    const answers = [];
    let priming = planKeys.length > 0;
    const asked = [];
    function earlierPlan() {
        const shadow = R.replayAsk({ staging, equips: planEquips, capabilities }, [], levelSource);
        const row = () => ({ level: shadow.level, x: shadow.state.x, y: shadow.state.y, deaths: shadow.playerDeaths.length });
        const expected = [row()];
        planKeys.forEach((k, i) => {
            if (planEquips.has(i)) shadow.equipNow(planEquips.get(i));
            shadow.advance(k);
            expected.push(row());
        });
        return { solution: planKeys, expected, equipsAt: planEquips, verbs: ['walk'], replayMs: 0, solveMs: 0, prefixLength: 0 };
    }
    const service = R.settledService((request) => {
        if (priming) return { result: { ok: true, plan: earlierPlan() } };
        const t0 = Date.now();
        const a = R.budgetedAnswer(request, levelSource);
        const ms = Date.now() - t0;
        answers.push({ result: a.result, request, at: request.perTick.length, ms, row: rowOfAnswer(a.result, request, ms) });
        return a;
    });
    const solver = J.createRuntimeSolver({ getSession: () => view, getLevelSource: () => levelSource, solveService: service,
        placementOf: (g) => g.at, onEvent: (e) => events.push(e), reArrive: (why) => { reArrivals.push(why); return true; } });
    solver.enabled = true;
    let current = { kind: 'location', level: staging.boot.level, name: 'the earlier goal', at: { x: 0, y: 0 } };
    const tick = () => {
        const o = solver.keysFor(run, current, {});
        if (o?.held) session.step(o.held);
        return o;
    };
    for (let i = 0; i < planKeys.length; i += 1) if (!tick()?.held) throw new Error(`pageRig: the earlier plan stopped at tick ${i}`);
    for (let i = 0; i < idle; i += 1) session.step(new Set());
    priming = false;
    solver.clear();
    current = goal;
    const start = session.perTick.length;
    return { solver, session, run, events, reArrivals, answers, tick, start,
        /** Tick until a plan's first key, a forced re-arrival, a decline or a failure (`totemRig.settle`'s rule). */
        settle(max = 400) {
            for (let i = 0; i < max; i += 1) {
                const o = tick();
                if (o?.solving && reArrivals.length === 0) continue;
                if (!o?.held || solver.planning) return o;
            }
            throw new Error('pageRig: never settled');
        } };
}

const flag7 = (run) => [...(run.earnedClears ?? [])].some((c) => c.level === 40 && c.tag === 7);

/** The outcome of one stage: its asks (ticks since the first ask), how it ended, the re-ask row. */
export function stageSummary(rig, o) {
    const first = rig.answers[0]?.at ?? rig.start;
    const asks = rig.answers.map((a) => ({ offset: a.at - first, ...a.row }));
    let end;
    if (rig.solver.planning) end = 'solved';
    else if (rig.reArrivals.length) end = 're-arrival';
    else if (o?.declined) end = 'declined';
    else if (o?.failed) end = 'failed';
    else end = `other:${JSON.stringify(o)?.slice(0, 80)}`;
    const shipped = end === 'solved' ? rig.answers.at(-1) : null;
    return { end, asks, shipped: shipped ? { offset: shipped.at - first, ticks: shipped.row.ticks, hits: shipped.row.hits, work: shipped.row.work } : null,
        work: asks.reduce((n, a) => n + (a.work ?? 0), 0), ms: asks.reduce((n, a) => n + a.ms, 0),
        reask: rig.solver.stats.idleReasks?.[0] ?? null, failedText: o?.failed ? String(o.failed).slice(0, 200) : null,
        declinedText: o?.declined ? String(o.declined).slice(0, 200) : null, roomTicks: rig.session.perTick.length,
        gameTime: rig.run.gameTime };
}

/**
 * THE ARRIVAL ASK at tick 0 (the room hold's only effect): goal clear-tag {40,7}. When it solves, its plan is played
 * by the page's solver until flag 7 is earned. Returns {stage, flagAt, keys, equips}.
 */
export function arrival(staging, capabilities) {
    const rig = pageRig({ staging, goal: FLAG7_GOAL, capabilities });
    const o = rig.settle();
    const stage = stageSummary(rig, o);
    stage.identities = rig.answers.map((a) => identityOf(a.request));
    if (stage.end !== 'solved') return { stage, flagAt: null };
    const plan = rig.answers.at(-1).result.plan;
    // the solver played the first key already (settle returns on it)
    for (let i = 0; i < plan.solution.length + 2 && !flag7(rig.run); i += 1) {
        const o2 = rig.tick();
        if (!o2?.held) break;
    }
    if (!flag7(rig.run)) return { stage, flagAt: null, planTicks: plan.solution.length };
    const flagAt = rig.session.perTick.length;
    const keys = rig.session.perTick.slice(0, flagAt).map((s) => new Set(s));
    // the plan's equip indices are its own; on the session they sit after the ask's prefix (idle re-ask ticks, if any)
    const prefix = rig.answers.at(-1).at;
    const equips = new Map([...(plan.equipsAt ?? new Map())].map(([i, s]) => [i + prefix, s]).filter(([i]) => i < flagAt));
    return { stage, flagAt, keys, equips, planTicks: plan.solution.length,
        row: { x: rig.run.state.x, y: rig.run.state.y, hits: rig.run.playerHits?.length ?? null } };
}

/** THE CONTINUATION: `keys` (the arrival plan to the flag) played as the earlier goal's plan, `idle` ticks, then the Totem. */
export function continuation(staging, keys, equips, idle, capabilities) {
    const rig = pageRig({ staging, planKeys: keys, planEquips: equips, idle, goal: TOTEM_GOAL, capabilities });
    const o = rig.settle();
    return { stage: stageSummary(rig, o), rig };
}

/** A FORCED RE-ARRIVAL (or any fresh ask at tick 0 of `staging`): the Totem goal. */
export function freshTotem(staging, capabilities) {
    const rig = pageRig({ staging, goal: TOTEM_GOAL, capabilities });
    const o = rig.settle();
    return { stage: stageSummary(rig, o), rig };
}

/**
 * The staging the page's forced re-arrival boots (`jsRuntimeCore.boot` → `composeBootStaging`): the room the run
 * stood in, with
 *   · seam.time = `carriedClockOf(session)` = the run's `gameTime` (`savedClock`) once it has stepped;
 *   · rng.seed = the page's gameplay stream one `next()` past the seed the previous boot declared;
 *   · persistence = the carried ledger + this run's banked clears (`bankClears`), appended in order.
 * Every other field is the previous boot's (the same flags, keys, totems, seals and slots). Checked on R1 in a1-gate.
 */
export function reArrivalStaging(prev, run) {
    const rng = new SeedlingRng(prev.rng.seed);
    rng.next();
    const have = new Set(prev.persistence.map((c) => `${c.level}:${c.tag}`));
    const banked = [...(run.earnedClears ?? [])].filter((c) => !have.has(`${c.level}:${c.tag}`))
        .map((c) => ({ level: c.level, tag: c.tag }));
    return { ...structuredClone(prev), rng: { ...prev.rng, seed: rng.state }, seam: { ...prev.seam, time: run.gameTime },
        persistence: [...prev.persistence.map((c) => ({ ...c })), ...banked] };
}

export const withSwitches = ({ reask = false, p1 = false }, fn) => D.withDeclineIdleReask(reask, () => J.withHeldRetryFullFirst(p1, fn));
