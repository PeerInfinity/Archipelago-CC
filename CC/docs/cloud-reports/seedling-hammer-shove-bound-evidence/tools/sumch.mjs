// node sumch.mjs <chdir> : the whole chain (L74 at page order -> L75 at page order -> L71) per arm and set.
import fs from 'node:fs';
const D = process.argv[2]; const R = (f) => fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : [];
const by = {};
for (const arm of ['off', 'base', 'mine']) for (const set of ['Ads', 'An', 'Bds', 'Bnods']) {
  const rows = R(`${D}/${arm}_${set}.jsonl`);
  const valid = rows.filter((r) => r.l74.start && r.l74.start.level === 74 && r.l74.start.hits === 0);
  const l74 = valid.filter((r) => !r.skip);
  const l75 = l74.filter((r) => r.tries.some((t) => t.ok && t.level === 71));
  const through = l75.filter((r) => { const t = r.tries.find((x) => x.ok); return r.arrival.hits === 0 && t.hits === 0 && t.level === 71; });
  by[`${arm}_${set}`] = new Set(through.map((r) => r.name));
  console.log(JSON.stringify({ arm, set, valid: valid.length, l74: l74.length, l75: l75.length, through: through.length }));
}
for (const set of ['Ads', 'An', 'Bds', 'Bnods']) {
  const b = by[`base_${set}`], m = by[`mine_${set}`];
  console.log(set, 'lost vs base', [...b].filter((x) => !m.has(x)).join(' ') || '-', '| gained', [...m].filter((x) => !b.has(x)).join(' ') || '-');
}
