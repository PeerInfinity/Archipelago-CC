// SCRATCH (pkb-wba): page-phase RESULT rows (one arm, seams lo..lo+54) -> phases solving of 45 (hitless / with hits),
// the class tally over one period, the overlap check (s vs s+45). Usage: node phases.cjs <rows.jsonl> <lo> [<rows2.jsonl>]
// With a second file, also the per-seam transitions file1 -> file2.
const fs = require('fs');
const load = (f) => { const m = new Map(); for (const l of fs.readFileSync(f, 'utf8').split('\n').filter(Boolean)) { const r = JSON.parse(l); m.set(r.seam, r); } return m; };
const cls = (r) => {
    if (!r) return 'MISSING';
    if (r.ok) {
        const h = r.replay?.hits?.length ?? r.modelHits?.hits ?? 0;
        return `SOLVE${h ? ` +${h}hit` : ''}${r.outcome === 'retried' ? ' (retry)' : ''}`;
    }
    const m = String(r.message ?? '');
    const code = (m.match(/\b([A-Z][A-Z_]{4,})\b/) ?? [])[1] ?? '';
    const cut = (r.attempts ?? []).some((a) => a.passes.some((p) => p.limit === 'budget' || p.deadline)) ? ' cut' : '';
    return `REFUSE ${code || m.replace(/^solverBot\([^)]*\)\s*/, '').slice(0, 50)}${cut}${r.outcome === 'give-up' ? ' (give-up)' : ''}`;
};
const [f1, lo0, f2] = process.argv.slice(2);
const lo = Number(lo0);
const report = (f) => {
    const rows = load(f);
    const period = Array.from({ length: 45 }, (_, i) => lo + i);
    const miss = period.filter((s) => !rows.has(s));
    const solves = period.filter((s) => rows.get(s)?.ok);
    const hitless = solves.filter((s) => (rows.get(s).replay?.hits?.length ?? 0) === 0);
    console.log(`## ${f.split('/').pop()}: phases solving ${solves.length} of 45 (hitless ${hitless.length})${miss.length ? ` MISSING ${miss}` : ''}`);
    const pairs = period.filter((s) => rows.has(s + 45));
    const same = pairs.filter((s) => rows.get(s).answer === rows.get(s + 45).answer && rows.get(s).work === rows.get(s + 45).work);
    console.log(`   overlap pairs ${pairs.length}; identical answer+units ${same.length}${same.length < pairs.length ? `; differing ${pairs.filter((s) => !same.includes(s))}` : ''}`);
    const tally = new Map();
    for (const s of period) tally.set(cls(rows.get(s)), (tally.get(cls(rows.get(s))) ?? 0) + 1);
    for (const [k, v] of [...tally].sort((a, b) => b[1] - a[1])) console.log(`   - ${v}x ${k}`);
    const ticks = solves.map((s) => rows.get(s).ticks);
    if (ticks.length) console.log(`   ticks ${Math.min(...ticks)}..${Math.max(...ticks)}; work ${Math.min(...period.map((s) => rows.get(s)?.work ?? 0))}..${Math.max(...period.map((s) => rows.get(s)?.work ?? 0))}`);
    return rows;
};
const a = report(f1);
if (f2) {
    const b = report(f2);
    const tr = new Map();
    const lost = []; const gained = [];
    for (let s = lo; s < lo + 45; s++) {
        const k = `${cls(a.get(s))} -> ${cls(b.get(s))}`;
        tr.set(k, [...(tr.get(k) ?? []), s]);
        if (a.get(s)?.ok && !b.get(s)?.ok) lost.push(s);
        if (!a.get(s)?.ok && b.get(s)?.ok) gained.push(s);
    }
    console.log(`## transitions ${f1.split('/').pop()} -> ${f2.split('/').pop()}: lost ${lost.length} [${lost}], gained ${gained.length} [${gained}]`);
    for (const [k, v] of [...tr].sort((x, y) => y[1].length - x[1].length)) console.log(`   - ${v.length}x ${k}  [${v.join(',')}]`);
}
