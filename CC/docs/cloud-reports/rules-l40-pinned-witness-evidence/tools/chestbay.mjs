#!/usr/bin/env node
// rules-l40-pinned-witness: BAY-LURE plans through the corridor bobs (a phased avoidLine). The bay is the 3x3 room the
// corridor opens into (read off the grid: the open cells beside the corridor's north end); the plans:
//   wait (dodging spinners) until t0 → stand at the corridor mouth until the first bob is within D px →
//   retreat to a bay corner until it is in the bay → [optionally pull the second bob the same way] → to the goal.
//   node chestbay.mjs <scn> <hold> <goal x,y;…> <out>
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { avoidLine } from './avoid.mjs';
const [scn, hold, goalS, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const goal = goalS.split(';').map((s) => s.split(',').map(Number));
const B1 = 'bob@736,752', B2 = 'bob@736,800';
const tally = {}; let kept = 0;
for (const t0 of [0, 1550, 1800]) for (const D of [16, 28]) for (const corner of [[47, 39], [45, 39]]) for (const second of [false, true]) for (const [H, Rsafe] of [[8, 10], [8, 16], [14, 10]]) {
    const ph = [
        { goal: [[44, 42]], minT: t0, any: t0 === 0 },
        { goal: [[46, 44]], until: { body: B1, q: 'dist', op: '<=', v: D } },
        { goal: [corner], until: { body: B1, q: 'by', op: '<=', v: 676 } },
    ];
    if (second) ph.push({ goal: [[46, 45]], until: { body: B2, q: 'dist', op: '<=', v: D } }, { goal: [corner], until: { body: B2, q: 'by', op: '<=', v: 676 } });
    ph.push({ goal });
    const name = `${scn}.${hold}.bay.t${t0}.D${D}.c${corner[0]}.${second ? 'two' : 'one'}.H${H}.R${Rsafe}`;
    const r = avoidLine(name, { scn, hold, phases: ph, H, Rsafe, wD: 40, wStand: 0.3, max: 4000 });
    tally[r.row.verdict] = (tally[r.row.verdict] ?? 0) + 1;
    const fh = r.row.firstHit?.src?.split(':').slice(0, 2).join(':'); if (fh) tally[`hit by ${fh}`] = (tally[`hit by ${fh}`] ?? 0) + 1;
    if (r.row.verdict === 'MODEL-CLEAN' && kept < 6) { kept++; writeFileSync(join(out, `${name}.tape.json`), JSON.stringify(r.tape)); writeFileSync(join(out, `${name}.meta.json`), JSON.stringify(r.meta)); }
    console.log('BAY', JSON.stringify(r.row));
}
console.log('TALLY', JSON.stringify(tally));
