// node summarize.cjs <survey.json>… — one line per survey (steps/solved/hit steps), then one row per hit step.
const fs = require('fs');
const verbOf = (s) => !s ? '?' : [s.verb, s.rung, s.swordDash?.planned ? 'dash' : null].filter(Boolean).join('/');
for (const f of process.argv.slice(2)) {
    const s = JSON.parse(fs.readFileSync(f, 'utf8'));
    const rows = s.rows;
    const solved = rows.filter((r) => r.verdict === 'SOLVED').length;
    const hit = rows.filter((r) => r.replay?.hits > 0);
    console.log(`## ${f.split('/').pop()}: ${rows.length} steps, ${solved} solved, ${hit.length} hit step(s), ${hit.reduce((n, r) => n + r.replay.hits, 0)} hit(s), deaths ${rows.reduce((n, r) => n + (r.replay?.deaths ?? 0), 0)}`);
    for (const r of hit) {
        const rp = r.replay;
        const hits = (rp.hitRows ?? []).map((h) => {
            const row = (rp.traceDump ?? []).filter((x) => x.tick !== null && x.tick <= h.t - 1).at(-1);
            return `t${h.t}/${rp.planTicks} L${h.level} ${h.source}:${h.id} under [t${row?.tick} ${verbOf(row?.strategy)}]`;
        });
        const a = rp.anytime;
        const any = !a ? 'not asked' : a.threw ? `THREW ${a.threw.slice(0, 80)}` : a.ok
            ? `${a.pass} ${a.ticks}t hits ${a.modelHits?.hits}${a.hitAvoidDelay != null ? ` delay ${a.hitAvoidDelay}` : ''} | ` + (a.passes ?? []).map((p) => `${p.pass}:${p.ok ? `${p.ticks}t/${p.modelHits?.hits ?? '?'}h` : `no${p.tries ? `(${p.tries} tries)` : ''}`}`).join(' ')
            : `REFUSED ${a.message?.slice(0, 80)}`;
        const retry = rp.retry ? rp.retry.map((x) => x.threw ? `D${x.D}:threw` : `D${x.D}:${x.preHits ? `pre${x.preHits}h ` : ''}${x.ok ? `${x.ticks}t/${x.modelHits?.hits}h` : 'refused'}`).join(' ') : '';
        console.log(`  step ${r.step} L${r.level} ${r.ticks}t ${rp.hits}h${rp.deaths}d passes=${(r.passes ?? []).map((p) => p.kind).join(',')} | ${hits.join(' ; ')} | anytime: ${any}${retry ? ` | retry: ${retry}` : ''}`);
    }
}
