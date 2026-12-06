import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const rd = (f) => new Map(readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).map((r) => [r.key, r]));
const off = rd(process.argv[2]); const on = rd(process.argv[3]);
const sig = (r) => {
  const h = r.history ?? [];
  const ticks = h.map((x) => x.ticks).join('+');
  const plans = (r.plans ?? []).map((p) => p.ok ? 'ok' : (p.kind ?? 'x')).join(',');
  const hits = h.map((x) => x.passes?.find((p) => p.ok)?.modelHits?.hits ?? '-').join('+');
  const fail = r.failed ? String(r.failed).slice(0, 110) : "";
  return { s: `${r.end} t=${ticks} hits=${hits} plans=[${plans}] ${fail}`, h: createHash('sha1').update(JSON.stringify([r.end, r.history?.map((x) => [x.ticks, x.end]), r.plans?.map((p) => p.ok ? p.solution ?? p.ticks : p.message)])).digest('hex').slice(0, 10) };
};
for (const [k, a] of off) {
  const b = on.get(k); const sa = sig(a); const sb = b ? sig(b) : { s: 'missing', h: '-' };
  console.log(`${sa.h === sb.h ? 'SAME ' : 'MOVED'} ${k}\n   OFF ${sa.s}\n   ON  ${sb.s}`);
}
