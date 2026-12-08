// SCRATCH (pkb-wba): legs-replay rows of two arms, per leg KEY: outcome, pass, ticks, replay hits, units; movers listed.
// Usage: node legs-diff.cjs <armX.jsonl> <armY.jsonl>
const fs = require('fs');
const load = (f) => new Map(fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).map((r) => [r.key, r]));
const cell = (r) => !r ? 'MISSING' : r.ok
    ? `SOLVE ${r.pass} ${r.ticks}t ${r.replay?.hits?.length ?? '?'}h ${r.work}u${r.outcome === 'retried' ? ' retry' : r.outcome === 'provisional' ? ' provisional' : ''}${r.replay?.hits?.length ? ` [${r.replay.hits.join('; ')}]` : ''}`
    : `REFUSE ${r.outcome} ${r.work}u: ${String(r.message ?? '').replace(/^solverBot\([^)]*\)\s*/, '').replace(/\s+/g, ' ').slice(0, 140)}`;
const [fx, fy] = process.argv.slice(2);
const X = load(fx); const Y = load(fy);
const keys = [...new Set([...X.keys(), ...Y.keys()])];
const tally = (M) => { const rs = [...M.values()]; return `${rs.filter((r) => r.ok).length} solve (${rs.filter((r) => r.ok && !(r.replay?.hits?.length)).length} hitless) / ${rs.length}`; };
let moved = 0;
for (const k of keys) {
    const x = X.get(k); const y = Y.get(k);
    if (x && y && x.answer === y.answer && x.work === y.work && x.ok === y.ok) continue;
    moved += 1;
    console.log(`${k}\n   ${fx.split('/').pop()}: ${cell(x)}\n   ${fy.split('/').pop()}: ${cell(y)}`);
}
console.log(`## ${fx.split('/').pop()} ${tally(X)}  ->  ${fy.split('/').pop()} ${tally(Y)}; movers ${moved} of ${keys.length}`);
