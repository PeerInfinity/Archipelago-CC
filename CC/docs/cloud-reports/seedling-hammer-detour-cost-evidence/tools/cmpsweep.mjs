// MEASURE-ONLY: OFF vs ON phase sweep rows by d: solved counts, lost, OFF answers identical, newly solved, work.
import { readFileSync } from 'node:fs';
const rd = (f) => new Map(readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).map((r) => [r.d, r]));
const [A, B] = process.argv.slice(2).map(rd);
let so = 0, sn = 0, lost = [], same = 0, diff = [], gained = [], hitsOn = 0, workMoved = 0, sameWork = 0;
for (const [d, a] of A) { const b = B.get(d); if (a.ok) so++; if (b.ok) sn++; if (b.ok && b.hits > 0) hitsOn++;
  if (a.ok && !b.ok) lost.push(d); if (a.ok && b.ok) { if (a.answer === b.answer) same++; else diff.push(d); }
  if (!a.ok && b.ok) gained.push(`${d}:${b.work}u/${b.hits}h`); if (a.work === b.work) sameWork++; else workMoved++; }
console.log({ phases: A.size, offSolved: so, onSolved: sn, lost, offAnswersIdentical: `${same}/${so}`, diff, gained, hitsOn, sameWork, workMoved });
const why = (m) => { const c = {}; for (const r of m.values()) if (!r.ok) { const k = `${r.why}${r.deadline ? ' (deadline)' : ''}`; c[k] = (c[k] ?? 0) + 1; } return c; };
console.log('OFF refusals', why(A)); console.log('ON refusals', why(B));
