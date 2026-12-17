import fs from 'node:fs';
const KEY = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
const dirOf = (p) => p.split('+').reduce((a, k) => [a[0] + KEY[k][0], a[1] + KEY[k][1]], [0, 0]);
const toward = (a, p) => { const [dx, dy] = dirOf(p.program); const sx = p.stance ? p.stance[0] : a.px; const sy = p.stance ? p.stance[1] : a.py; return (a.x - sx) * dx + (a.y - sy) * dy > 0; };
const rows = [];
for (const d of process.argv.slice(2)) for (const f of fs.readdirSync(d).filter((f) => f.endsWith('.jsonl'))) for (const l of fs.readFileSync(`${d}/${f}`, 'utf8').trim().split('\n').filter(Boolean)) {
    const r = JSON.parse(l);
    for (const t of r.tries) for (const a of t.trace ?? []) {
        const forks = a.stances.length + a.previews.length;
        const forksA = a.stances.length + a.previews.filter((p) => toward(a, p)).length;
        rows.push({ src: `${r.name}@${r.seam}:${t.B}`, level: a.level, kept: a.previews.some((p) => p.kept), units: a.units, left: a.left, seg: a.seg, forks, forksA,
            estA: a.units == null ? null : Math.round(a.units * forksA / Math.max(1, forks)) });
    }
}
const fmt = (x) => (x == null ? '-' : x);
for (const k of [true, false]) {
    const g = rows.filter((r) => r.kept === k && r.units > 0 && r.left != null);
    const ratio = g.map((r) => r.units / r.left).sort((a, b) => a - b);
    const ratioA = g.map((r) => r.estA / r.left).sort((a, b) => a - b);
    console.log(k ? 'KEPT' : 'NOT KEPT', 'asks with units', g.length, 'of', rows.filter((r) => r.kept === k).length,
        'units/left max', fmt(ratio.at(-1)?.toFixed(3)), 'p90', fmt(ratio[Math.floor(ratio.length * 0.9)]?.toFixed(3)),
        '| after (a) est max', fmt(ratioA.at(-1)?.toFixed(3)), 'p90', fmt(ratioA[Math.floor(ratioA.length * 0.9)]?.toFixed(3)));
}
for (const r of rows.filter((r) => r.level === 40)) console.log(r.src, 'units', r.units, 'left', r.left, 'seg', r.seg, 'forks', r.forks, '->', r.forksA, 'est', r.estA);
