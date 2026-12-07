// For D in DELAYS: idle D ticks, then each ANYTIME pass alone; rows: ok, ticks, hits (+ first hit row).
export default async function ({ J, staging, goals, levelSource, step }) {
    const DELAYS = (process.env.EXP_DELAYS ?? '24,28,32,36,40,44,48').split(',').map(Number);
    const PASSES = (process.env.EXP_PASSES ?? 'dashless,full').split(',');
    const out = [];
    for (const D of DELAYS) {
        const pre = Array.from({ length: D }, () => new Set());
        const sh = J.replayTape({ staging, perTick: pre, levelSource });
        const preHits = sh.ledger('playerHits').length;
        for (const pn of PASSES) {
            const p = J.ANYTIME_PASSES.find((q) => q.pass === pn);
            const t0 = Date.now();
            const a = J.solveAnytime({ staging, perTick: pre, live: J.liveOf(sh), levelSource, solverGoal: { kind: 'sequence', goals }, name: 'exp' }, { passes: [p] });
            const row = { D, pass: pn, preHits, ok: a.ok, ticks: a.ok ? a.plan.solution.length : null, hits: a.ok ? a.plan.modelHits : null, ms: Date.now() - t0 };
            console.error('EXP', JSON.stringify(row));
            out.push(row);
        }
    }
    return out;
}
