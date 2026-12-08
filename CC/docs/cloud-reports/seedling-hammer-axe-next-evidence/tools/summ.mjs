// per-leg census row: key -> {end, ticks, obstacle ids named in the refusal, ladder words}
import { readFileSync } from 'node:fs';
export function load(path) {
    const m = new Map();
    for (const l of readFileSync(path, 'utf8').trim().split('\n')) {
        const r = JSON.parse(l); if (!r.key) continue;
        const txt = [r.failed ?? '', ...(r.plans ?? []).filter((p) => !p.ok).map((p) => p.message ?? '')].join(' ');
        const fail = r.failed ?? '';
        const ids = [...new Set((fail.match(/(?:hazard|enemy|body|trap):?[a-z]+@\d+,\d+/g) ?? []).map((s) => s.replace(/^(hazard|enemy|body|trap):?/, '')))];
        const ids2 = [...new Set((fail.match(/[a-z]+@\d+,\d+/g) ?? []))];
        const ticks = (r.history ?? []).reduce((a, h) => a + (h.ticks ?? 0), 0);
        const hits = r.roomHitsMax ?? r.hits ?? null;
        let what = '';
        if (r.end !== 'done') {
            const mm = fail.match(/(EXHAUSTED|ran out of [^:]*|refus\w*|declined|death|died|hit)/i);
            what = mm ? mm[1] : (r.end);
        }
        m.set(r.key, { id: r.id, level: r.level, end: r.end, ticks, ids: ids.length ? ids : ids2, what, failed: fail, txt });
    }
    return m;
}
if (process.argv[1].endsWith('summ.mjs')) {
    const arms = process.argv.slice(2).map((p) => [p.split('/').pop(), load(p)]);
    const keys = [...arms[0][1].keys()];
    for (const k of keys) {
        const cells = arms.map(([n, m]) => { const r = m.get(k); if (!r) return 'MISSING'; return r.end === 'done' ? `done ${r.ticks}t` : `${r.end}: ${r.what} @ ${r.ids.join(',') || '-'}`; });
        console.log(`${k}\n   ${cells.join('\n   ')}`);
    }
}
