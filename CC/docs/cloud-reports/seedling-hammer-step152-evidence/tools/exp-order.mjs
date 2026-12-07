// Order dependence: the same request solved in a sequence of pass lists in ONE process.
export default async function ({ J, staging, goals, levelSource }) {
    const seq = (process.env.EXP_SEQ ?? 'full;dashless;full;dashless,full').split(';');
    const out = [];
    for (const s of seq) {
        const passes = s.split(',').map((n) => J.ANYTIME_PASSES.find((q) => q.pass === n));
        const sh = J.replayTape({ staging, perTick: [], levelSource });
        const t0 = Date.now();
        const a = J.solveAnytime({ staging, perTick: [], live: J.liveOf(sh), levelSource, solverGoal: { kind: 'sequence', goals }, name: 'exp' }, { passes });
        const row = { seq: s, ok: a.ok, pass: a.ok ? a.plan.pass : null, ticks: a.ok ? a.plan.solution.length : null, hits: a.ok ? a.plan.modelHits : null,
            rows: a.passes?.map((p) => `${p.pass}:${p.ok ? p.ticks + 't/' + (p.modelHits?.hits ?? '?') + 'h' : 'no'}`).join(' '), ms: Date.now() - t0 };
        console.error('EXP', JSON.stringify(row));
        out.push(row);
    }
    return out;
}
