import fs from 'node:fs';
const dir = process.argv[2];
const rd = (arm) => [0, 1, 2].flatMap((i) => { const f = `${dir}/l75-${arm}-${i}.jsonl`; return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : []; });
const k = (r) => `${r.ask}|${r.spec}|${r.shield}`;
const head = (m) => { if (!m) return ''; const s = m.replace(/^solverBot\([^)]*\)\s*/, '');
  if (/EXHAUSTED/.test(s)) return 'EXHAUSTED @ ' + ((s.match(/— (\w+:[\w@,]+)/) || [])[1] ?? '?');
  if (/deadline/.test(s)) return 'deadline'; if (/PRESS_NO_FACING/.test(s)) return 'PRESS_NO_FACING';
  return s.slice(0, 90); };
const arms = ['off', 'shove', 'hug', 'both'];
const all = Object.fromEntries(arms.map((a) => [a, new Map(rd(a).map((r) => [k(r), r]))]));
for (const a of arms) {
  const rs = [...all[a].values()];
  const at640 = rs.filter((r) => r.tries[0]?.ok), at2560 = rs.filter((r) => !r.tries[0]?.ok && r.tries[1]?.ok);
  const solved = [...at640, ...at2560]; const fin = (r) => r.tries.find((t) => t.ok);
  const hit = solved.filter((r) => fin(r).hits > 0 || fin(r).deaths > 0);
  const lv = {}; for (const r of solved) { const L = fin(r).level; lv[L] = (lv[L] ?? 0) + 1; }
  const why = {}; for (const r of rs.filter((r) => !r.tries.some((t) => t.ok))) { const h = r.skip ?? head(r.tries.at(-1).msg); why[h] = (why[h] ?? 0) + 1; }
  const tk = solved.map((r) => fin(r).ticks).sort((x, y) => x - y);
  const work = rs.reduce((s, r) => s + r.tries.reduce((u, t) => u + (t.work ?? 0), 0), 0);
  const hug = rs.reduce((s, r) => s + r.tries.reduce((u, t) => u + (t.hug?.crossed ?? 0), 0), 0);
  const hugAsked = rs.reduce((s, r) => s + r.tries.reduce((u, t) => u + (t.hug?.asked ?? 0), 0), 0);
  console.log(JSON.stringify({ arm: a, n: rs.length, at640: at640.length, at2560: at2560.length, solved: solved.length, withHit: hit.length, endLevel: lv, ticks: tk.length ? `${tk[0]}/${tk[tk.length >> 1]}/${tk.at(-1)}` : '-', work, hugAsked, hugCrossed: hug, why }));
}
// pairwise: shove vs both (the hug's own effect with shove ON), off vs hug
for (const [a, b] of [['shove', 'both'], ['off', 'hug']]) {
  const lost = [], gained = [], diff = [], newHit = [];
  for (const [key, rb] of all[b]) { const ra = all[a].get(key); const oa = ra.tries.find((t) => t.ok), ob = rb.tries.find((t) => t.ok);
    if (oa && !ob) lost.push(key); if (!oa && ob) gained.push(key); if (oa && ob && oa.keys.join() !== ob.keys.join()) diff.push(`${key} ${oa.ticks}->${ob.ticks}`);
    if (ob && (ob.hits > 0 || ob.deaths > 0) && !(oa && oa.keys.join() === ob.keys.join())) newHit.push(key); }
  console.log(`${a} -> ${b}: lost ${lost.length} [${lost}] gained ${gained.length} [${gained}] changedPlan ${diff.length} [${diff}] newHit [${newHit}]`);
}
