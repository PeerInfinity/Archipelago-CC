import { readFileSync, existsSync } from 'node:fs';
const dir = process.argv[2];
const files = process.argv.slice(3);
const rows = {};
for (const f of files) { const p = `${dir}/${f}.jsonl`; if (existsSync(p)) rows[f] = new Map(readFileSync(p, 'utf8').trim().split('\n').map(JSON.parse).map((r) => [r.id, r])); }
for (const [f, m] of Object.entries(rows)) {
  const r = [...m.values()]; const t = {}; r.forEach((x) => { t[x.outcome] = (t[x.outcome] ?? 0) + 1; });
  const s = r.filter((x) => x.outcome === 'solved');
  console.log(f, r.length, JSON.stringify(t), '| wand-firing plans', s.filter((x) => x.wandPresses?.length).length,
    '(presses', s.reduce((n, x) => n + (x.wandPresses?.length ?? 0), 0), ') | wandChaserHit plans', s.filter((x) => x.wandChaserHits?.length).length,
    '| spear-press plans', s.filter((x) => x.spearPresses?.length).length, '| hit plans', s.filter((x) => x.hits?.length).length,
    '| hit within 56 t of a spear press', s.filter((x) => x.hitsAfterSpearPress).length, '| modelHits>0', s.filter((x) => x.modelHits?.hits > 0).length);
}
const names = Object.keys(rows);
for (let i = 1; i < names.length; i++) {
  const a = rows[names[0]], b = rows[names[i]];
  const moved = [];
  for (const [id, x] of a) { const y = b.get(id); if (!y) continue; if (x.outcome !== y.outcome || x.ticks !== y.ticks || JSON.stringify(x.hits) !== JSON.stringify(y.hits)) moved.push(`${id} ${x.key} :: ${x.outcome}/${x.ticks ?? ''}/${x.hits?.length ?? '-'}h -> ${y.outcome}/${y.ticks ?? ''}/${y.hits?.length ?? '-'}h${y.outcome !== 'solved' ? ' ' + (y.message ?? '').slice(0, 160) : ''}`); }
  console.log(`MOVED ${names[0]} -> ${names[i]}: ${moved.length}`); moved.forEach((m) => console.log('  ', m));
}
if (process.env.SHOW) for (const [f, m] of Object.entries(rows)) for (const x of m.values()) if (x.hits?.length || (x.wandPresses?.length && process.env.SHOW === 'all')) console.log(f, x.id, x.key, x.ticks, JSON.stringify(x.hits), 'wand', JSON.stringify(x.wandPresses), 'spear', JSON.stringify(x.spearPresses), x.verbs?.join(','));
