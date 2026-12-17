// node asks.mjs <dir> : one row per traced shove ask (meas.mjs trace) — where the shove's work goes.
import fs from 'node:fs';
const d = process.argv[2];
for (const f of fs.readdirSync(d).filter((f) => f.endsWith('.jsonl')).sort()) for (const l of fs.readFileSync(`${d}/${f}`, 'utf8').trim().split('\n').filter(Boolean)) {
  const r = JSON.parse(l);
  for (const t of r.tries) for (const a of t.trace ?? []) {
    const why = {}; for (const p of a.previews) if (!p.kept) { const w = String(p.why ?? '').replace(/[0-9]+/g, 'N').slice(0, 60); why[w] = (why[w] ?? 0) + 1; }
    console.log(JSON.stringify({ req: `${r.name}@${r.seam ?? ''}`, B: t.B, solved: t.ok, level: a.level, body: a.id, tag: a.tag, at: a.t,
      stances: a.stances.length, stancesRefused: a.stances.filter((s) => s.why).length, previews: a.previews.length,
      kept: a.previews.filter((p) => p.kept).length, units: a.units, left: a.left, seg: a.seg, over: a.over ?? false, why }));
  }
}
