// MEASURE-ONLY: compare the OFF/ON keyed sweeps row by row (by key).
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
const rd = (f) => (f.endsWith('.gz') ? gunzipSync(readFileSync(f)).toString() : readFileSync(f, 'utf8')).trim().split('\n').map(JSON.parse);
const [off, on] = process.argv.slice(2).map(rd);
const brief = (r) => {
  if (!r) return '—';
  const f = r.failed ? r.failed.replace(/\n.*/s, '').slice(0, 170) : '';
  const dodge = (r.failed ?? '').match(/dodge: [^\n]*?\((\d+) preview\(s\)\)/)?.[1];
  const ts = (r.failed ?? '').match(/AXE_TURN_SIDE\): ([^\n]*?preview\(s\)[^)]*\))/)?.[1];
  return `${r.end}${r.end === 'done' ? `, ${r.plans?.at?.(-1)?.ticks ?? "?"} t` : ''} roomHitsMax=${r.roomHits?.max ?? "?"} seam=${r.seamTime ?? '?'}${dodge ? ` dodge ${dodge} previews` : ''}${ts ? ` | TS: ${ts}` : ''} ${f ? '| ' + f : ''}`;
};
for (const r of off) {
  const o = on.find((x) => x.key === r.key);
  console.log(`${r.key}\n  OFF: ${brief(r)}\n  ON : ${brief(o)}\n  ON solverEnv has TURN_SIDE: ${String(o?.solverEnv ?? '').includes('AXE_TURN_SIDE')}`);
}
