// one line per played tape across every play log (author/ solve/ no/): its game verdicts per page, hits, contact
// ticks, ticks and end.  node tally.mjs [filter]
import { readFileSync, readdirSync } from 'node:fs';
const filt = process.argv[2] ? new RegExp(process.argv[2]) : null;
const by = new Map();
// the model's own verdict per line name, off every sweep/author log (AVOID/CHAIN/MODEL/BAY rows)
const model = new Map(); const remodelled = new Set();  // a REMODEL row (remodel.mjs: the played tape itself replayed) wins
for (const d of ['author', 'no', 'solve']) for (const f of readdirSync(d).filter((x) => x.endsWith('.log') && !x.startsWith('play'))) {
    for (const l of readFileSync(`${d}/${f}`, 'utf8').split('\n')) {
        const m = l.match(/^[A-Z0-9]+ (\{.*\})$/); if (!m) continue;
        try { const r = JSON.parse(m[1]); if (r.line && r.verdict && (l.startsWith('REMODEL') || !remodelled.has(r.line))) { model.set(r.line, r.verdict); if (l.startsWith('REMODEL')) remodelled.add(r.line); } else if (r.scn && 'ok' in r) model.set(`${r.scn}.${r.hold}`, r.ok ? 'MODEL-CLEAN' : 'MODEL-NO'); } catch { /* not a row */ }
    }
}
const agree = { 'CLEAN→YES': 0, 'CLEAN→NO': 0, 'NO→YES': 0, 'NO→NO': 0, 'unknown': 0 };
for (const d of ['solve', 'author', 'no']) for (const f of readdirSync(d).filter((x) => /^play.*\.log$/.test(x))) {
    for (const l of readFileSync(`${d}/${f}`, 'utf8').split('\n')) {
        if (!l.startsWith('ROW ')) continue;
        const r = JSON.parse(l.slice(4)); if (filt && !filt.test(r.tape)) continue;
        const k = `${d}/${r.tape}`; if (!by.has(k)) by.set(k, []);
        by.get(k).push(r);
    }
}
for (const [k, rs] of [...by].sort()) {
    const r = rs[0]; const mv = model.get(r.tape);
    for (const x of rs) { if (!mv) agree.unknown++; else agree[`${mv === 'MODEL-CLEAN' ? 'CLEAN' : 'NO'}→${x.verdict === 'GAME YES' ? 'YES' : 'NO'}`]++; }
    console.log(`${k.padEnd(52)} ${rs.map((x) => x.verdict.replace('GAME ', '')).join('/').padEnd(8)} pages=${rs.length} hits=${rs.map((x) => x.hits).join('/')} ct=${rs.map((x) => x.contactTicks).join('/')} t=${r.tick_count} end=L${r.end.level}(${Math.round(r.end.x)},${Math.round(r.end.y)}) cleared=${JSON.stringify((r.cleared ?? []).map((c) => c.tag))} gate=${r.gate} model=${mv ?? '?'}`);
}
console.log('MODEL→GAME per page', JSON.stringify(agree));
