#!/usr/bin/env node
// rules-l40-pinned-witness: the corridor bobs' bay lure under the phased avoider, across the spinners' cycle. Each plan:
//   wait at a parking tile (dodging) until t0 → corridor mouth, the lured bob at radius r (so it may close in), until it
//   is within D → bay corner until it is in the bay (by <= the bay's south edge) → [the second bob the same way] → goal.
// Spinners keep the full radius throughout. node chestbay2.mjs <scn> <hold> <goal x,y;…> <out> [park x,y]
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { avoidLine } from './avoid.mjs';
const [scn, hold, goalS, out, parkS = '44,42'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const goal = goalS.split(';').map((s) => s.split(',').map(Number));
const park = parkS.split(',').map(Number);
const B1 = 'bob@736,752', B2 = 'bob@736,800';
const tally = {}; let kept = 0; let keptNo = 0;
for (const t0 of [0, 300, 900, 1550, 1800, 2400, 2850, 3760, 4200]) for (const D of [14, 24]) for (const corner of [[47, 39], [45, 39]]) for (const second of [false, true]) {
    const soft = { [B1]: 2, [B2]: 2 };
    const ph = [
        { goal: [park], minT: t0, any: t0 === 0 },
        { goal: [[46, 44]], until: { body: B1, q: 'dist', op: '<=', v: D }, radius: soft },
        { goal: [corner], until: { body: B1, q: 'by', op: '<=', v: 676 }, radius: { [B1]: 6, [B2]: 6 } },
    ];
    if (second) ph.push({ goal: [[46, 45]], until: { body: B2, q: 'dist', op: '<=', v: D }, radius: soft }, { goal: [corner], until: { body: B2, q: 'by', op: '<=', v: 676 }, radius: { [B1]: 6, [B2]: 6 } });
    ph.push({ goal });
    const name = `${scn}.${hold}.bay2.t${t0}.D${D}.c${corner[0]}.${second ? 'two' : 'one'}`;
    const r = avoidLine(name, { scn, hold, phases: ph, H: 8, Rsafe: 12, wD: 40, wStand: 0.3, max: t0 + 2500 });
    tally[r.row.verdict] = (tally[r.row.verdict] ?? 0) + 1;
    const fh = r.row.firstHit?.src?.split(':').slice(0, 2).join(':'); if (fh) tally[`hit by ${fh}`] = (tally[`hit by ${fh}`] ?? 0) + 1;
    if ((r.row.verdict === 'MODEL-CLEAN' && kept++ < 6) || (r.row.verdict === 'MODEL-NO (hit)' && /bob@736/.test(fh) && keptNo++ < 4)) { writeFileSync(join(out, `${name}.tape.json`), JSON.stringify(r.tape)); writeFileSync(join(out, `${name}.meta.json`), JSON.stringify(r.meta)); }
    console.log('BAY', JSON.stringify(r.row));
}
console.log('TALLY', JSON.stringify(tally));
