// census table: key x arms -> verdict + the obstacle by id
import { readFileSync } from 'node:fs';
const where = (f) => {
    let m = f.match(/danger at \(([\d.]+),([\d.]+)\) — (?:hazard|enemy|body):([a-z]+@\d+,\d+)/);
    if (m) return `ladder EXHAUSTED at ${m[3]}`;
    m = f.match(/Obstacle: ([^.]+?)\. /); if (m) return `no corridor (${m[1]})`;
    m = f.match(/ran out of [\d, then]+work units/); const ro = m ? 'out of work' : '';
    m = f.match(/-> (\w[\w ]*?): ([a-z]+@\d+,\d+)/); if (m) return `${ro ? ro + '; ' : ''}${m[1]}: ${m[2]}`;
    m = f.match(/clear-tag \{[\d,]+\} ([a-z]+@\d+,\d+): '(\w+)'/); if (m) return `clear-tag ${m[2]}: ${m[1]} (bag)`;
    m = f.match(/no REACHABLE stance inside ([a-z]+@\d+,\d+)/); if (m) return `no reachable stance: ${m[1]}`;
    m = f.match(/([a-z]+@\d+,\d+)/); return `${ro || 'refused'}${m ? ' @ ' + m[1] : ''}`;
};
const load = (p) => { const m = new Map(); for (const l of readFileSync(p, 'utf8').trim().split('\n')) { const r = JSON.parse(l); if (!r.key) continue;
    const t = (r.history ?? []).reduce((a, h) => a + (h.ticks ?? 0), 0);
    const hits = Math.max(0, ...((r.roomHits ?? []).map?.((x) => x?.hits ?? x) ?? [0]).filter(Number.isFinite));
    m.set(r.key, r.end === 'done' ? `done ${t}t` : r.end === 'failed' ? `REFUSED ${where(r.failed ?? '')}` : `${r.end}${r.failed ? ' ' + where(r.failed) : ''}`); } return m; };
const names = process.argv.slice(2); const arms = names.map(load);
const keys = [...new Set(arms.flatMap((a) => [...a.keys()]))];
const tally = arms.map(() => ({}));
for (const k of keys) {
    const cells = arms.map((a) => a.get(k) ?? '(not yet)');
    cells.forEach((c, i) => { const v = c.split(' ')[0]; tally[i][v] = (tally[i][v] ?? 0) + 1; });
    const same = cells.every((c) => c === cells[0]);
    console.log(`${same ? ' ' : '*'} ${k}\n${cells.map((c, i) => `     [${names[i].split('/').pop().replace(/\.jsonl$/, '')}] ${c}`).join('\n')}`);
}
console.log('\nTALLY'); names.forEach((n, i) => console.log(`  ${n.split('/').pop()}: ${JSON.stringify(tally[i])}`));
