// Measure-only probe library (slice seedling-hammer-p2-arrival-wait-measure). NOTHING here is built into the solver:
// the P2 arm is a wrapper AROUND `solveAnytime`, modelled on `hitAvoidPass` (jsRuntimeSolver.js) and `leashCutSeries`
// (a series of whole solves on what is left of the ask's budget). Run every script from the repo root.
//
// Arms (the brief's definitions):
//   PAGE  the 640 ask; if a pass was cut at the budget, the held retry at 640 x SOLVE_RETRY_BUDGET_FACTOR over
//         `passesAfter(passes, answered)` through the real `heldRetryPasses` (so P1 = SEEDLING_HELD_RETRY_FULL_FIRST
//         is read exactly as `retryHeld` reads it). The answer is `betterAnswer(first, retry)`.
//   P2    inside ONE solve: when the solve refuses and the WIDEST pass's own answer is an uncut "combat ladder is
//         EXHAUSTED" naming a hazard with a period (derived from that hazard's own placement: a SpinningAxe's
//         `axePeriod(rate)`), the player stands still k = s, 2s, ... < period ticks (the model checks every idle
//         tick; a hit, death or level change ends the schedule) and the widest pass is asked from there, on what is
//         left of the SAME work budget. The first hitless plan is composed with `delayedPlan` (the hit-avoid pass's
//         own composition: k empty key sets, then the solved plan). Hitless plans only.
//   DIR   emulated from PAGE cells (see dir() below).
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';

const root = process.cwd();
const S = await import(`${root}/frontend/modules/seedlingDemo/jsRuntimeSolver.js`);
const { SOLVE_RETRY_BUDGET_FACTOR } = await import(`${root}/frontend/modules/seedlingDemo/wasmPlayback.js`);
const { axePeriod } = await import(`${root}/frontend/modules/seedlingDemo/dangerMap.js`);
const { SPINNER } = await import(`${root}/frontend/modules/seedlingDemo/spinner.js`);
/** VARIANT (not the brief's P2): `P2_PROBE_SPINNER=1` also reads a live Spinner's hammer as "a hazard with a period"
 *  (`SPINNER.hammerPeriod`, the class's own `Game.timePerFrame`). Its BODY is a billiard ball, so the room is not
 *  periodic: the variant only asks whether waiting helps. Every row it touches is labelled with it. */
export const P2_PROBE_SPINNER = process.env.P2_PROBE_SPINNER === '1';
const { restoreRequest } = await import(`${root}/scripts/procgen/seedlingSolveRequestCodec.js`);
const { levelSourceFromAtlas } = await import(`${root}/frontend/modules/seedlingDemo/atlasSource.js`);
export { S };

export const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);
/** The answer hash the L63 report quotes (`replayOnce`'s): the plan's keys, or the refusal text. */
export const answerOf = (a) => sha(a.ok ? JSON.stringify(a.plan.solution.map((k) => [...k])) : String(a.message ?? ''));
export const PAGE_BUDGET = S.SOLVER_BUDGET_WORK;
export const BIG = 10_000_000; // "uncapped": one attempt with a budget no solve reaches, so work is still counted

const gz = (p) => gunzipSync(readFileSync(p)).toString().trim().split('\n').map((l) => JSON.parse(l));

/** A captured (codec-encoded) request → a tape `solveAnytime` takes (levelSource from its own records). */
export function tapeOfCaptured(captured) {
    const req = restoreRequest(structuredClone(captured));
    const { passes: _p, source, budgetWork: _b, upgradeWindowWork: _w, ...tape } = req;
    return { ...tape, source, levelSource: levelSourceFromAtlas(source.records) };
}

/** S1 37:8 (re-measure-10's captured L63 held retry), as a fresh ask (the page's first attempt). */
export function s1Tape() {
    const legs = gz(`${root}/frontend/modules/seedlingDemo/fixtures/whole-game-wasm-remeasure-10-evidence/S1.stop-requests-32-33-37.jsonl.gz`);
    return tapeOfCaptured(legs.find((l) => l.id === 37).requests.find((r) => r.i === 8).request);
}

/** The L40 inputs (decoded block, kept out of the repo) → ask n's tape, levelSource = the seed-1 delivered set. */
export async function l40Tape(inputs, n) {
    const F = await import(`${root}/frontend/modules/seedlingDemo/fidelityL25ApItem.js`);
    const d = JSON.parse(readFileSync(inputs, 'utf8'));
    const r = d.asks[String(n)].request;
    const { passes: _p, budgetWork: _b, upgradeWindowWork: _w, ...t } = r;
    return { ...t, perTick: (r.perTick ?? []).map((h) => new Set(h)), equips: Array.isArray(r.equips) ? new Map(r.equips) : r.equips,
        levelSource: F.l25Sets(root).deliveredSource };
}

export const runOf = (tape, perTick = tape.perTick) => S.replayTape({ staging: tape.staging, perTick, levelSource: tape.levelSource,
    scratchPersistence: tape.scratchPersistence === true, equips: tape.equips ?? null, holds: tape.holds ?? null,
    capabilities: tape.capabilities ?? null });
const idle = (k) => Array.from({ length: k }, () => new Set());
const hitsOf = (run) => (typeof run?.ledger === 'function' ? run.ledger('playerHits').length : (run.playerHits?.length ?? 0));

/** The tape after k more no-input ticks, its `live` re-derived as the page derives it (`liveOf` of its own run). */
export function withIdle(tape, k, rederive = false) {
    if (k === 0 && !rederive) return tape;
    const perTick = [...tape.perTick, ...idle(k)];
    return { ...tape, perTick, live: JSON.parse(JSON.stringify(S.liveOf(runOf(tape, perTick)))) };
}

/** Standing still from the tape's end: the first idle tick (1-based) with a model hit, death or level change. */
export function firstIdleStop(tape, max = 200) {
    const run = runOf(tape);
    const h0 = hitsOf(run), d0 = run.playerDeaths.length, L0 = run.level;
    for (let k = 1; k <= max; k += 1) {
        run.advance(new Set());
        if (hitsOf(run) > h0) return { k, why: 'hit' };
        if (run.playerDeaths.length > d0) return { k, why: 'death' };
        if (run.level !== L0) return { k, why: 'level' };
    }
    return null;
}

const EXHAUSTED = 'the combat ladder is EXHAUSTED';
/**
 * The hazard with a period that an EXHAUSTED refusal names, or null. Derived from the hazard's own placement in the
 * room the tape stands in (`tag@x,y` in the refusal text). Only a SpinningAxe's period is derivable here
 * (`axePeriod(rate)`, one revolution); LavaChain/BeamTower timelines exist (`dangerMap.phaseHazardHit`) but expose no
 * period, so they are NOT read (stated in the report).
 */
export function periodicHazard(message, run) {
    const world = run.worldFor(run.level);
    for (const m of String(message).matchAll(/hazard:([a-z]+)@(-?\d+),(-?\d+)/g)) {
        const h = (world.combat?.hazards ?? []).find((x) => x.tag === m[1] && x.x === Number(m[2]) && x.y === Number(m[3]));
        if (h?.tag === 'spinningaxe') {
            const period = axePeriod(Number(h.attrs?.rate ?? 0));
            if (Number.isFinite(period)) return { id: `${h.tag}@${h.x},${h.y}`, rate: Number(h.attrs?.rate), period };
        }
    }
    if (P2_PROBE_SPINNER) {
        const m = /spinner:(spinner@-?\d+,-?\d+) \(a live Spinner's HAMMER/.exec(String(message));
        if (m) return { id: m[1], rate: null, period: SPINNER.hammerPeriod, variant: 'spinner' };
    }
    return null;
}

/** Why P2 would not fire on this solve (null = it fires). `full` = the widest pass's own answer. */
export function p2Gate(answer, full, run) {
    if (answer.ok) return 'solved';
    if (answer.kind !== 'refusal') return `kind ${answer.kind}`;
    if (!full) return 'widest pass never answered';
    if (full.ok) return 'widest pass solved';
    if (full.kind !== 'refusal') return `widest pass ${full.kind}`;
    if (S.deadlineOf(full)) return 'widest pass cut (deadline)';
    if (!String(full.message).includes(EXHAUSTED)) return 'widest pass refusal is not ladder EXHAUSTED';
    if (!periodicHazard(full.message, run)) return 'EXHAUSTED names no hazard with a period';
    return null;
}

/**
 * ONE solve (one ask's `solveAnytime`), with the P2 arm when `p2` is set: {stride}. Returns
 * {base, out, p2: row|null}. `base` is today's answer, `out` the P2 arm's (=== base when P2 did not fire or found
 * nothing). A P2 row: {fired, gate, hazard, period, stride, tries:[{k, ok, work, ticks, hits, kind}], idleStop, work, cut}.
 */
export function solveOnce(tape, budget, passes, { p2 = null } = {}) {
    // "the full pass" = the widest pass that RAN: a pass skipped as unusable (`kind: 'skipped'`, e.g. no sword for
    // `sword-dash`) leaves the one before it as the fullest search this run has (a definitional choice, stated).
    let full = null, widest = null, rank = -1;
    const rankOf = (p) => S.ANYTIME_PASSES.findIndex((q) => q.pass === p.pass);
    const base = S.solveAnytime({ ...tape, budgetWork: budget, upgradeWindowWork: S.SOLVER_UPGRADE_WINDOW_WORK },
        { passes, onPass: (one, _best, i) => {
            if (one.kind !== 'skipped' && rankOf(passes[i]) > rank) { full = one; widest = passes[i]; rank = rankOf(passes[i]); }
        } });
    if (!p2) return { base, out: base, p2: null };
    const run = runOf(tape);
    const gate = p2Gate(base, full, run);
    if (gate !== null) return { base, out: base, p2: { fired: false, gate } };
    const hz = periodicHazard(full.message, run);
    const p2t0 = Date.now();
    const stride = typeof p2.stride === 'function' ? p2.stride(hz.period) : p2.stride;
    const limited = S.budgetLimited(budget);
    let spent = base.work ?? 0;
    const h0 = hitsOf(run), d0 = run.playerDeaths.length, L0 = run.level;
    const idleRows = [S.liveOf(run).row];
    const tries = [];
    let idleStop = null, cut = null, answer = null;
    for (let k = 1; k < hz.period && answer === null; k += 1) {
        run.advance(new Set());
        idleRows.push(S.liveOf(run).row);
        if (hitsOf(run) > h0 || run.playerDeaths.length > d0 || run.level !== L0) {
            idleStop = { k, why: hitsOf(run) > h0 ? 'hit' : run.playerDeaths.length > d0 ? 'death' : 'level' };
            break;
        }
        if (k % stride !== 0) continue;
        const left = limited ? budget - spent : budget;
        if (limited && left <= 0) { cut = 'budget'; break; }
        const perTick = [...tape.perTick, ...idle(k)];
        const one = S.solveAnytime({ ...tape, perTick, live: S.liveOf(run), budgetWork: left,
            upgradeWindowWork: S.SOLVER_UPGRADE_WINDOW_WORK }, { passes: [widest] });
        spent += one.work ?? 0;
        const hits = one.ok ? (one.plan.modelHits?.hits ?? null) : null;
        tries.push({ k, ok: one.ok, kind: one.kind ?? null, work: one.work ?? null, ticks: one.ok ? one.plan.solution.length : null, hits,
            cutAt: S.deadlineOf(one)?.first ?? null });
        if (!one.ok) { if (limited && S.deadlineOf(one)) { cut = 'budget'; break; } continue; }
        if (S.deadlineOf(one.plan)) continue;
        const plan = S.delayedPlan(one.plan, { delay: k, idleRows: [...idleRows], idle: { hits: 0, deaths: 0 }, prefixLength: tape.perTick.length });
        if (S.planTakesHit(plan) === false) answer = { ...one, pass: 'p2-wait', plan: { ...plan, pass: 'p2-wait', p2Wait: k } };
    }
    const row = { fired: true, gate: null, hazard: hz.id, period: hz.period, stride, tries, idleStop, cut,
        work: spent - (base.work ?? 0), solvedAt: answer ? answer.plan.p2Wait : null, ms: Date.now() - p2t0 };
    if (!answer) return { base, out: base, p2: row };
    return { base, out: { ...answer, work: spent }, p2: row };
}

const passWork = (a) => (a.passes ?? a.plan?.passes ?? []).map((p) => `${p.pass}:${p.work ?? '-'}${p.ok ? '✓' : '✗'}${p.limit ? `/${p.limit}` : ''}`).join(' ');
export function summary(a) {
    return { ok: a.ok, kind: a.kind ?? null, ticks: a.ok ? a.plan.solution.length : null, hits: a.ok ? (a.plan.modelHits?.hits ?? null) : null,
        deaths: a.ok ? (a.plan.modelHits?.deaths ?? null) : null, work: a.work ?? a.plan?.work ?? null, answer: answerOf(a),
        cut: S.budgetCut(a), deadline: S.deadlineOf(a)?.first ?? null, passes: passWork(a), wait: a.ok ? (a.plan.p2Wait ?? null) : null,
        msg: a.ok ? null : String(a.message ?? '').slice(0, 240) };
}

/**
 * The page's ask: 640, then on a budget cut with a pass unanswered the held retry at 2560 (`retryHeld`). Runs the
 * flow twice in one go: `base` (today) and `p2` (the P2 arm inside each ask). Returns {page, p2page} each
 * {final, attempts:[...]}. `p1` = HELD_RETRY_FULL_FIRST for the retry's order.
 */
export function pageAsk(tape, { p1 = false, p2 = null, passes = S.ANYTIME_PASSES, budget = PAGE_BUDGET } = {}) {
    // One pass over both flows: P2 acts only AFTER an attempt's own solve, so the base answers (and the retry request,
    // decided from the base rows) are the same in both flows; only a P2 plan in attempt 1 ends the P2 flow early.
    const page = { attempts: [] }, p2page = { attempts: [] };
    const one = solveOnce(tape, budget, passes, { p2 });
    page.attempts.push({ budget, ...summary(one.base) });
    p2page.attempts.push({ budget, ...summary(one.out), p2: one.p2 });
    page.final = one.base;
    p2page.final = one.out;
    if (!one.base.ok && S.budgetCut(one.base)) {
        const answered = (one.base.passes ?? []).filter((p) => !p.limit).length;
        const after = S.passesAfter(passes, answered);
        const order = S.withHeldRetryFullFirst(p1, () => S.heldRetryPasses(after, one.base));
        if (order.length) {
            const b2 = budget * SOLVE_RETRY_BUDGET_FACTOR;
            const two = solveOnce(tape, b2, order, { p2 });
            page.attempts.push({ budget: b2, order: order.map((p) => p.pass).join(','), ...summary(two.base) });
            page.final = S.betterAnswer(one.base, two.base) ? two.base : one.base;
            if (!one.out.ok) {
                p2page.attempts.push({ budget: b2, order: order.map((p) => p.pass).join(','), ...summary(two.out), p2: two.p2 });
                p2page.final = S.betterAnswer(one.out, two.out) ? two.out : one.out;
            }
        }
    }
    return { page, p2page: p2 ? p2page : null };
}

/**
 * Replay a composed plan as ONE plan from the tape's end: equips at their ticks, every key set advanced, then read
 * the hits/deaths it bills, whether each row matches the plan's `expected`, and where it ends.
 */
export function replayComposed(tape, plan) {
    const run = runOf(tape);
    const h0 = hitsOf(run), d0 = run.playerDeaths.length, L0 = run.level;
    let firstMismatch = null;
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    for (let i = 0; i < plan.solution.length; i += 1) {
        const slot = plan.equipsAt?.get(i);
        if (slot !== undefined) run.equipNow(slot);
        run.advance(plan.solution[i]);
        const want = plan.expected?.[i + 1];
        if (firstMismatch === null && want && !same(S.liveOf(run).row, want)) firstMismatch = { i, got: S.liveOf(run).row, want };
    }
    return { ticks: plan.solution.length, hits: hitsOf(run) - h0, deaths: run.playerDeaths.length - d0, from: L0, endLevel: run.level,
        end: S.liveOf(run).row, rowsMatch: firstMismatch === null, firstMismatch,
        waitTicksEmpty: plan.p2Wait ? plan.solution.slice(0, plan.p2Wait).every((s) => s.size === 0) : null };
}
