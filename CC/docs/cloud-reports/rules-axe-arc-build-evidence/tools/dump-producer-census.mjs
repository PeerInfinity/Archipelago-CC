#!/usr/bin/env node
// rules-axe-arc-build — the producer's OWN in-process axe census (playthroughAxeArcCensus), dumped; run twice in one
// process with the memo cleared is not possible (it is module state), so determinism is checked by two processes:
//   node dump-producer-census.mjs --out=a.json && node dump-producer-census.mjs --out=b.json && cmp a.json b.json
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..');
const out = (process.argv.find((a) => a.startsWith('--out=')) ?? '--out=producer-census.json').slice(6);
const P = await import(join(REPO, 'scripts/procgen/make-seedling-playthrough-rules.mjs'));
const t0 = Date.now();
for (const level of P.PLAYTHROUGH_MAP.levels) P.playthroughGridFor(level);
const ms = Date.now() - t0;
const rows = [...P.playthroughAxeArcCensus.entries()].sort((a, b) => a[0] - b[0]).map(([level, v]) => ({ level, ...v }));
writeFileSync(out, JSON.stringify(rows, null, 1));
for (const r of rows) {
    console.log(`L${r.level}: ${r.gates.length} gate step(s)${r.reported.length ? `; reported ${r.reported.map((x) => x.transit + ' (' + x.why + ')').join(', ')}` : ''}`);
    for (const row of r.rows) for (const t of row.transits) for (const [d, v] of Object.entries(t.dirs)) {
        console.log(`  ${row.axe.id} rate ${row.axe.rate} ${t.A.tile}<->${t.B.tile} ${d}: ${v.verdict}${v.dash ? ` dash ${v.dash.clean ? 'HITLESS' : 'none'} (${v.dash.members.map((m) => `${m.corridor}/e${m.every}:${m.clean}`).join(' ')})` : ''}`
            + ` :: ${v.corridors.map((c) => `${c.relative} ${c.sweepDeg}° ${c.walk.clean}/${c.walk.members}`).join(' | ')}`);
    }
}
console.log(`grids + census: ${ms} ms`);
