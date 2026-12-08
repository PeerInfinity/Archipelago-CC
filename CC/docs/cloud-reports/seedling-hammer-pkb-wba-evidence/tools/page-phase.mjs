#!/usr/bin/env node
/**
 * SCRATCH, measure-only (slice seedling-hammer-pkb-wba). One captured page solve request (`--capture-requests` line),
 * optionally at another arrival clock (`--seam=<time>`: only `staging.seam.time` moves), solved THE PAGE'S WAY:
 * `hammerHitPlanRetryRows.pageLadder` (the request's budget, 640; a budget-cut refusal with a pass unanswered asks the
 * held retry at `SOLVE_RETRY_BUDGET_FACTOR`x = 2560 on the passes left, `passesAfter`), the request's own
 * `upgradeWindowWork`. A shipped plan's keys are replayed on a FRESH run for its hits. `--unbudgeted` drops the budget
 * (the in-place service's ask). Switches by env only (set before this process starts). Prints one `RESULT <json>`.
 *
 * Run: node page-phase.mjs --requests=<jsonl> --id=<leg id> [--i=0] [--seam=<time>] [--unbudgeted]
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const arg = (k, d = null) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `=${d ?? ''}`).split('=').slice(1).join('=') || d;
const flag = (k) => process.argv.includes(`--${k}`);
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);
const R = new URL('../../../../../', import.meta.url);
const rel = (p) => new URL(p, R).href;

const { restoreRequest } = await import(rel('scripts/procgen/seedlingSolveRequestCodec.js'));
const { levelSourceFromAtlas } = await import(rel('frontend/modules/seedlingDemo/atlasSource.js'));
const J = await import(rel('frontend/modules/seedlingDemo/jsRuntimeSolver.js'));
const { pageLadder } = await import(rel('frontend/modules/seedlingDemo/hammerHitPlanRetryRows.js'));
const { PRESS_KILL_BOMBS } = await import(rel('frontend/modules/seedlingDemo/pressKillCost.js'));

const id = Number(arg('id'));
const ii = Number(arg('i', '0'));
const line = readFileSync(arg('requests'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((d) => d.id === id);
const captured = line.requests.find((q) => q.i === ii).request;
const { passes = J.ANYTIME_PASSES, source, ...tape } = restoreRequest(captured);
const seam0 = tape.staging?.seam?.time ?? null;
if (arg('seam') !== null) tape.staging = { ...tape.staging, seam: { ...tape.staging.seam, time: Number(arg('seam')) } };
const levelSource = levelSourceFromAtlas(source.records);
const budget0 = flag('unbudgeted') ? null : tape.budgetWork;

const t0 = Date.now();
const solve = (budgetWork, ps) => J.solveAnytime({ ...tape, source, levelSource, budgetWork }, { passes: ps });
let out;
if (budget0 === null) {
    const res = solve(null, passes);
    out = { outcome: 'unbudgeted', res, attempts: [{ budget: null, passes: res.passes.map(({ ms, ...p }) => p) }], retries: 0 };
} else {
    out = pageLadder(solve, { budgetWork: budget0, passes });
}
const { res } = out;
let replay = null;
if (res.ok) {
    const run = J.replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, equips: tape.equips ?? null,
        scratchPersistence: tape.scratchPersistence === true });
    const h0 = run.playerHits.length;
    const d0 = run.playerDeaths.length;
    for (const [i, held] of res.plan.solution.entries()) {
        const slot = res.plan.equipsAt?.get(i);
        if (slot !== undefined) run.equipNow(slot);
        run.advance(held);
    }
    replay = { hits: run.playerHits.slice(h0).map((h) => `t${h.t} L${h.level} ${h.source}:${h.id}`), deaths: run.playerDeaths.length - d0, level: run.level };
    if (arg('tape') !== null) {
        // --tape=<file>: the shipped plan as a staged game tape (the step152 slice's conversion: equips from plan.equipsAt)
        const { buildStagedTape } = await import(rel('frontend/modules/seedlingDemo/botDriverV1.js'));
        const { writeFileSync } = await import('node:fs');
        const st = { ...tape.staging, equips: [...(tape.staging.equips ?? []), ...[...(res.plan.equipsAt ?? [])].map(([t, slot]) => ({ t, slot }))] };
        writeFileSync(arg('tape'), JSON.stringify(buildStagedTape({ staging: st, perTick: [...tape.perTick, ...res.plan.solution], name: `leg${id}-seam${tape.staging?.seam?.time}` }), null, 1));
    }
}
const work = out.attempts.reduce((n, a) => n + a.passes.reduce((m, p) => m + (p.work ?? 0), 0), 0);
const result = {
    id, key: line.key, i: ii, seamCaptured: seam0, seam: tape.staging?.seam?.time ?? null, pkb: PRESS_KILL_BOMBS.enabled,
    outcome: out.outcome, retries: out.retries, ok: res.ok, kind: res.kind ?? null, pass: res.ok ? res.plan.pass : null,
    ticks: res.ok ? res.plan.solution.length : null, modelHits: res.ok ? (res.plan.modelHits ?? null) : null, replay,
    answer: res.ok ? sha(JSON.stringify(res.plan.solution.map((k) => [...k]))) : sha(String(res.message ?? '')),
    work, attempts: out.attempts, message: res.ok ? null : String(res.message ?? '').slice(0, 600), ms: Date.now() - t0,
};
console.log(`RESULT ${JSON.stringify(result)}`);
