// Scratch, observation-only (seedling-hammer-l16-pit). Rewrites survey-seedling-route.mjs IN MEMORY: after a step's
// replay, calls globalThis-free measure() from pitm-measure.mjs with the step's context. No repo file changes.
export async function load(url, context, next) {
    const r = await next(url, context);
    if (!url.endsWith('/scripts/procgen/survey-seedling-route.mjs')) return r;
    let src = String(r.source);
    const needle = '    if (solved) {\n        const walk = buildStagedTape({';
    if (!src.includes(needle)) throw new Error('pitm: needle not found');
    src = src.replace(needle, `    if (process.env.PITM === '1') {
        const __M = await import(${JSON.stringify(new URL('./pitm-measure.mjs', import.meta.url).href)});
        await __M.measure({ step, staging, goals, levelSource, makeRun, solved, twoPassSolve, DASH_MODE, OUT_DIR, buildStagedTape });
    }
` + needle);
    return { ...r, source: src, shortCircuit: true };
}
