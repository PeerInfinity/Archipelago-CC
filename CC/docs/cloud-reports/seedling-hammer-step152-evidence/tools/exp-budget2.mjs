// The page's budgets: the same request with budgetWork B and the default upgrade window, switch OFF / ON.
export default async function ({ J, staging, goals, levelSource }) {
    const out = [];
    for (const B of (process.env.EXP_BUDGETS ?? '640,2560').split(',').map(Number)) {
        for (const on of [false, true]) {
            const sh = J.replayTape({ staging, perTick: [], levelSource });
            const t0 = Date.now();
            const a = J.withHitAvoidPlanPass(on, () => J.solveAnytime({ staging, perTick: [], live: J.liveOf(sh), levelSource,
                solverGoal: { kind: 'sequence', goals }, name: 'exp', budgetWork: B, upgradeWindowWork: (process.env.EXP_WINDOW === "none" ? null : J.SOLVER_UPGRADE_WINDOW_WORK) }));
            const row = { B, on, ok: a.ok, pass: a.ok ? a.plan.pass : null, ticks: a.ok ? a.plan.solution.length : null,
                hits: a.ok ? a.plan.modelHits : null, work: a.work ?? null, ms: Date.now() - t0, passes: a.passes };
            console.error('EXP', JSON.stringify(row));
            out.push(row);
        }
    }
    return out;
}
