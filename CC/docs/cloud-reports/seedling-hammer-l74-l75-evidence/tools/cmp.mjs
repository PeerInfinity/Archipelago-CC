import fs from 'node:fs';
const [,, A, B] = process.argv;
const rd = (f) => fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const a = rd(A), b = rd(B); let same = 0;
for (let i = 0; i < a.length; i++) {
  const x = a[i], y = b[i];
  const k = (r) => JSON.stringify([r.key, r.ok, r.ticks, r.hits, r.work]);
  if (k(x) === k(y)) same++;
  const tx = x.msg === y.msg ? '' : `\n    before: ${x.msg?.slice(0,140)}\n    after : ${y.msg?.slice(0,140)}`;
  console.log(k(x) === k(y) ? 'SAME' : 'DIFF', x.key, x.ok, x.ticks, JSON.stringify(x.hits), x.work, '|', y.ok, y.ticks, JSON.stringify(y.hits), y.work, tx);
}
console.log('same verdict/ticks/hits/work:', same, '/', a.length);
