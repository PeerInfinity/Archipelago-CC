import fs from 'node:fs';
const [,, A, B] = process.argv;
const a = JSON.parse(fs.readFileSync(A)).rows, b = JSON.parse(fs.readFileSync(B)).rows;
let moved = 0;
for (let i = 0; i < Math.max(a.length, b.length); i++) {
  const x = a[i], y = b[i];
  const f = (r) => r ? JSON.stringify([r.level, r.verdict, r.ticks, r.replay?.hits, r.replay?.deaths, r.replay?.endLevel, r.passes?.map((p) => p.ticks)]) : 'none';
  if (f(x) !== f(y)) { moved++; console.log('MOVED step', x?.step ?? y?.step, 'OFF', f(x), 'ON', f(y)); }
}
console.log(JSON.stringify({ steps: a.length, stepsOn: b.length, moved, solvedOff: a.filter((r) => r.verdict === 'SOLVED').length, solvedOn: b.filter((r) => r.verdict === 'SOLVED').length, levels: [...new Set(a.map((r) => r.level))].join(',') }));
