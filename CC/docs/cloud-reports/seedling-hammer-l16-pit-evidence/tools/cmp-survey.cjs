// node cmp-survey.cjs <off survey.json> <on survey.json>: per step verdict / ticks / replay hits, differences only
const [a, b] = process.argv.slice(2).map((f) => require(require('path').resolve(f)));
const key = (r) => r.step;
const row = (r) => ({ v: r.verdict, t: r.solved?.ticks ?? r.ticks ?? null, h: r.replay?.hits ?? null });
const A = new Map(a.rows.map((r) => [key(r), row(r)])), B = new Map(b.rows.map((r) => [key(r), row(r)]));
const tally = (m) => { let s = 0, h = 0, hs = []; for (const [k, r] of m) { if (r.v === 'SOLVED') s++; if (r.h > 0) { h += r.h; hs.push(k); } } return { steps: m.size, solved: s, hits: h, hitSteps: hs.join(',') }; };
console.log('OFF', JSON.stringify(tally(A)), '\nON ', JSON.stringify(tally(B)));
for (const [k, r] of A) { const q = B.get(k); if (!q || q.v !== r.v || q.t !== r.t || q.h !== r.h) console.log('DIFF step', k, JSON.stringify(r), '->', JSON.stringify(q)); }
