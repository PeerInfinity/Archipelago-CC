// The full pass alone at D=0, with OPP_FALLBACK_HITS.census on: is the t1576 hit inside an adopted opp-fallback redo?
export default async function ({ J, staging, goals, levelSource }) {
    const base = new URL('../../frontend/modules/seedlingDemo/', import.meta.url.replace(/scratchpad\/tools\/.*/, 'x')).href;
    const root = process.cwd() + '/frontend/modules/seedlingDemo/';
    const OH = await import('file://' + root + 'oppFallbackHits.js');
    const OP = await import('file://' + root + 'oppPressFallback.js');
    OH.OPP_FALLBACK_HITS.census = process.env.EXP_CENSUS === "1"; OH.resetOppFallbackHitsCounts(); OP.resetOppPressFallbackCounts();
    const sh = J.replayTape({ staging, perTick: [], levelSource });
    const p = J.ANYTIME_PASSES.find((q) => q.pass === 'full');
    const a = J.solveAnytime({ staging, perTick: [], live: J.liveOf(sh), levelSource, solverGoal: { kind: 'sequence', goals }, name: 'exp' }, { passes: [p] });
    const r = { ok: a.ok, ticks: a.ok ? a.plan.solution.length : null, hits: a.ok ? a.plan.modelHits : null,
        opp: { ...OP.OPP_PRESS_FALLBACK_COUNTS }, census: JSON.parse(JSON.stringify(OH.OPP_FALLBACK_HITS_COUNTS)) };
    console.error('EXP', JSON.stringify(r));
    return r;
}
