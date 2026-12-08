// SCRATCH, measure-only (pkb-wba). Run inside the survey's step child (HITDUMP_EXP=<this file>, hitdump-loader.mjs):
// the step's request asked THE PAGE'S WAY (`hammerHitPlanRetryRows.pageLadder`: budgetWork 640 = SOLVER_BUDGET_WORK?,
// the default upgrade window, a cut refusal's held retry at 4x on the passes left) and UNBUDGETED; the shipped plan's
// keys replayed on a fresh run for hits; with EXP_TAPE_DIR set, the shipped page plan's staged tape is written there.
// Switches by the process env only (the arm).
import { writeFileSync } from 'node:fs';
export default async function ({ J, staging, goals, levelSource, step }) {
    const R = 'file://' + process.cwd() + '/frontend/modules/seedlingDemo/';
    const { pageLadder } = await import(R + 'hammerHitPlanRetryRows.js');
    const { buildStagedTape } = await import(R + 'botDriverV1.js');
    const B0 = Number(process.env.EXP_BUDGET ?? 640);
    const req = (budgetWork) => {
        const sh = J.replayTape({ staging, perTick: [], levelSource });
        return { staging, perTick: [], live: J.liveOf(sh), levelSource, solverGoal: { kind: 'sequence', goals }, name: 'exp',
            budgetWork, upgradeWindowWork: J.SOLVER_UPGRADE_WINDOW_WORK };
    };
    const replay = (plan) => {
        const run = J.replayTape({ staging, perTick: [], levelSource });
        for (const [i, held] of plan.solution.entries()) {
            const slot = plan.equipsAt?.get(i);
            if (slot !== undefined) run.equipNow(slot);
            run.advance(held);
        }
        return { hits: run.ledger('playerHits').map((h) => `t${h.t} L${h.level} ${h.source}:${h.id}`), level: run.level };
    };
    const out = {};
    let t0 = Date.now();
    const page = pageLadder((b, ps) => J.solveAnytime(req(b), { passes: ps }), { budgetWork: B0, passes: J.ANYTIME_PASSES });
    const r = page.res;
    out.page = { outcome: page.outcome, retries: page.retries, attempts: page.attempts, ok: r.ok, pass: r.ok ? r.plan.pass : null,
        ticks: r.ok ? r.plan.solution.length : null, modelHits: r.ok ? r.plan.modelHits ?? null : null, replay: r.ok ? replay(r.plan) : null,
        message: r.ok ? null : String(r.message ?? '').slice(0, 400), ms: Date.now() - t0 };
    if (r.ok && process.env.EXP_TAPE_DIR) {
        const tape = buildStagedTape({ staging: { ...staging, equips: [...(staging.equips ?? []), ...[...r.plan.equipsAt].map(([t, slot]) => ({ t, slot }))] },
            perTick: r.plan.solution, name: `step${step.step}-${process.env.EXP_ARM ?? 'arm'}-page` });
        writeFileSync(`${process.env.EXP_TAPE_DIR}/step${step.step}-${process.env.EXP_ARM ?? 'arm'}-page.json`, JSON.stringify(tape, null, 1));
    }
    console.error('EXP page', JSON.stringify(out.page));
    if (process.env.EXP_UNBUDGETED === '1') {
        t0 = Date.now();
        const u = J.solveAnytime(req(null));
        out.unbudgeted = { ok: u.ok, pass: u.ok ? u.plan.pass : null, ticks: u.ok ? u.plan.solution.length : null, work: u.work ?? null,
            modelHits: u.ok ? u.plan.modelHits ?? null : null, passes: u.passes, ms: Date.now() - t0 };
        console.error('EXP unbudgeted', JSON.stringify(out.unbudgeted));
    }
    return out;
}
