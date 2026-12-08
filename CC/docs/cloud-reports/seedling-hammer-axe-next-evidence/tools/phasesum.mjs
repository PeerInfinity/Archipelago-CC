import { readFileSync, readdirSync } from 'node:fs';
const dir = process.argv[2];
for (const arm of process.argv.slice(3)) {
  const rows = readdirSync(dir).filter((f) => f.startsWith(arm + '-') && f.endsWith('.jsonl')).flatMap((f) => readFileSync(`${dir}/${f}`, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse)).sort((a, b) => a.d - b.d);
  const ok = rows.filter((r) => r.ok); const why = {};
  for (const r of rows.filter((r) => !r.ok)) why[r.why] = (why[r.why] ?? 0) + 1;
  const hitless = ok.filter((r) => r.hits === 0).length;
  const lv = {}; for (const r of ok) lv[r.level] = (lv[r.level] ?? 0) + 1;
  const ds = ok.map((r) => r.d);
  console.log(`${arm}: ${rows.length} arrivals; solved ${ok.length} (hitless ${hitless}; end level ${JSON.stringify(lv)}; ticks ${Math.min(...ok.map((r) => r.ticks))}-${Math.max(...ok.map((r) => r.ticks))}); refused ${JSON.stringify(why)}; axe partial driven on ${rows.filter((r) => r.axeDriven > 0).length}; solved d: ${ds.join(',')}`);
}
