import fs from 'node:fs';
const dir = process.argv[2];
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl'));
const rd = (f) => fs.readFileSync(`${dir}/${f}`, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
const head = (m) => { if (!m) return ''; const s = m.replace(/^solverBot\([^)]*\)\s*/, '');
  if (/EXHAUSTED/.test(s)) return 'ladder EXHAUSTED @ ' + ((s.match(/— (\w+:[\w@,]+)/) || [])[1] ?? '?');
  if (/PRESS_NO_FACING/.test(s)) return 'PRESS_NO_FACING (drive)';
  if (/deadline/.test(s)) return 'deadline (budget)';
  if (/no corridor/.test(s)) return 'no corridor (' + ((s.match(/different connected components|no walkable tile path/) || ['?'])[0]) + ')';
  if (/dwell's condition/.test(s)) return 'kill dwell: bulb not gone in bound';
  if (/dwell was HIT/.test(s)) return 'bait→kill dwell HIT';
  if (/shadow replay/.test(s)) return 'shadow mismatch';
  return s.slice(0, 70); };
const out = [];
for (const f of files.sort()) {
  const rs = rd(f); const ok = rs.filter((r) => r.ok);
  const hit = ok.filter((r) => r.hits > 0 || r.deaths > 0);
  const lv = ok.filter((r) => r.level !== 75).length;
  const work = rs.reduce((a, r) => a + (r.work ?? 0), 0);
  const why = {}; for (const r of rs.filter((r) => !r.ok)) { const h = head(r.msg); why[h] = (why[h] ?? 0) + 1; }
  const tk = ok.map((r) => r.ticks).sort((a, b) => a - b);
  const startHit = rs.filter((r) => r.start?.hits > 0 || r.start?.deaths > 0).length;
  out.push({ f: f.replace('.jsonl', ''), n: rs.length, solved: ok.length, withHit: hit.length, notL75: lv, work, ticks: tk.length ? `${tk[0]}/${tk[tk.length >> 1]}/${tk.at(-1)}` : '-', startHit, why });
}
for (const o of out) console.log(JSON.stringify(o));
