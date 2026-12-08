// SCRATCH (pkb-wba): divergence-sweep rows of two runs, per leg KEY: end, plan ticks/pass/budgets, room hits; movers.
// Usage: node sweep-diff.cjs <runX.jsonl> <runY.jsonl>
const fs = require('fs');
const load = (f) => new Map(fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).map((r) => [r.key, r]));
const cell = (r) => {
    if (!r) return 'MISSING';
    const h = r.history ?? [];
    const plans = h.map((x) => `${x.pass ?? '?'} ${x.ticks ?? '-'}t b[${(x.budgets ?? []).join('>')}]${x.divergence ? ' DIV' : ''}`).join(' | ');
    const fail = r.end === 'done' ? '' : ` :: ${String(r.failed ?? r.plans?.at(-1)?.msg ?? '').replace(/\s+/g, ' ').slice(0, 120)}`;
    return `${r.end} roomHits ${r.roomHits?.max ?? '?'} plans ${h.length}: ${plans}${fail}`;
};
const sig = (r) => r ? `${r.end}|${r.roomHits?.max}|${(r.history ?? []).map((x) => `${x.ticks}/${x.pass}`).join(',')}` : 'MISSING';
const [fx, fy] = process.argv.slice(2);
const X = load(fx); const Y = load(fy);
const keys = [...new Set([...X.keys(), ...Y.keys()])];
const tally = (M) => { const c = {}; for (const r of M.values()) c[r.end] = (c[r.end] ?? 0) + 1; const hit = [...M.values()].filter((r) => (r.roomHits?.max ?? 0) > 0).length; return `${JSON.stringify(c)} roomHits>0: ${hit}`; };
let moved = 0;
for (const k of keys) {
    if (sig(X.get(k)) === sig(Y.get(k))) continue;
    moved += 1;
    console.log(`${k}\n   X: ${cell(X.get(k))}\n   Y: ${cell(Y.get(k))}`);
}
console.log(`## X=${fx.split('/').pop()} ${tally(X)}\n## Y=${fy.split('/').pop()} ${tally(Y)}\n## movers ${moved} of ${keys.length}`);
