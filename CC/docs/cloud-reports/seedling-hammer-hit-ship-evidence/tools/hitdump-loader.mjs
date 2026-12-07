// Scratch, observation-only (seedling-hammer-hit-ship). Rewrites survey-seedling-route.mjs IN MEMORY (no file on disk
// changes; the solver is untouched):
//  (1) a SOLVED row's `replay` also carries the model's hit ledger rows, and, when the replay took a hit, the solve's
//      trace rows (which rung/verb was in force at the hit tick);
//  (2) HITDUMP_ANYTIME=1: a step whose replay took a hit is asked AGAIN through `jsRuntimeSolver.solveAnytime` on the
//      same staging + goals (the page's pass ladder, `betterAnswer`'s HIT_AWARE ranking, HIT_AVOID_PASS), no budget
//      (the in-place service), and the per-pass rows + the final answer's `modelHits` land in `replay.anytime`.
export async function load(url, context, next) {
    const r = await next(url, context);
    if (!url.endsWith('/scripts/procgen/survey-seedling-route.mjs')) return r;
    let src = String(r.source);
    const needle = 'hits: run.playerHits.length,';
    if (!src.includes(needle)) throw new Error('hitdump: needle 1 not found');
    src = src.replace(needle, `${needle} hitRows: run.playerHits.map((h) => ({ t: h.t, level: h.level, source: h.source ?? null, id: h.id ?? null, died: h.died ?? null, hp: h.hits, hpMax: h.hitsMax })),`
        + ` planTicks: solved.out.perTick.length,`
        + ` traceDump: run.playerHits.length ? (solved.out.trace?.rows ?? []).map((x) => ({ tick: x.tick ?? null, strategy: x.strategy ?? null, goal: x.goal ?? null, note: x.note ?? null })) : undefined,`
        + ` forcedHits: solved.out.forcedHits ?? undefined, fightFallbacks: solved.out.fightFallbacks ?? undefined,`);
    const needle2 = '    if (solved) {\n        const walk = buildStagedTape({';
    if (!src.includes(needle2)) throw new Error('hitdump: needle 2 not found');
    src = src.replace(needle2, `    if (replay && replay.hits > 0 && process.env.HITDUMP_ANYTIME === '1') {
        try {
            const __J = await import(new URL('../../frontend/modules/seedlingDemo/jsRuntimeSolver.js', import.meta.url).href);
            const __st = { ...staging, persistence: solved.persistence };
            const __live = __J.liveOf(__J.replayTape({ staging: __st, perTick: [], levelSource }));
            const __t0 = Date.now();
            const __a = __J.solveAnytime({ staging: __st, perTick: [], live: __live, levelSource,
                solverGoal: { kind: 'sequence', goals }, name: 'hitdump-anytime-' + step.step });
            replay.anytime = { ok: __a.ok, kind: __a.kind ?? null, ms: Date.now() - __t0,
                pass: __a.ok ? __a.plan.pass : null, ticks: __a.ok ? __a.plan.solution.length : null,
                modelHits: __a.ok ? (__a.plan.modelHits ?? null) : null, hitAvoidDelay: __a.ok ? (__a.plan.hitAvoidDelay ?? null) : null,
                passes: __a.passes ?? null, message: __a.ok ? null : String(__a.message ?? '').slice(0, 400) };
        } catch (e) { replay.anytime = { threw: String(e?.message ?? e).slice(0, 600) }; }
    }
` + needle2);
    return { ...r, source: src, shortCircuit: true };
}
