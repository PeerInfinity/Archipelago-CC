// MEASUREMENT-ONLY loader hook (in memory): seg-hook's patch + record each execTentacleBeast result (tried/choice).
export async function load(url, context, nextLoad) {
  const r = await nextLoad(url, context);
  if (url.endsWith('/seedlingDemo/jsRuntimeSolver.js')) {
    const needle = 'const solveMs = clock() - t1;';
    const src = String(r.source);
    if (!src.includes(needle)) throw new Error(`needle missing: ${needle}`);
    return { ...r, source: src.replace(needle, `${needle} (globalThis.__SEG ??= []).push(out);`), shortCircuit: true };
  }
  if (url.endsWith('/seedlingDemo/solverBot.js')) {
    const needle = "    return { verb: 'tentaclebeast', target: resolved.boss, from, ticks: perTick.length - from, params: { ...params },";
    const src = String(r.source);
    if (!src.includes(needle)) throw new Error(`needle missing: tb`);
    return { ...r, source: src.replace(needle, `    (globalThis.__TB ??= []).push({ what: ctx.what, from, ticks: perTick.length - from, params: { ...params }, tried: tried.map((t) => ({ hits: t.hits, ok: t.ok, spent: t.spent, why: t.why ? String(t.why).slice(0, 80) : null })), choice, hits: r.hits });\n${needle}`), shortCircuit: true };
  }
  return r;
}
