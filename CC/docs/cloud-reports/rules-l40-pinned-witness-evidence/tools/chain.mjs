// the ER chain door → L43 as an avoided prefix to i (8,31) + the hand dash east (lines-b192pit.json's), per holding.
//   node chain.mjs <hold> <out>
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { avoidLine } from './avoid.mjs';
const [hold, out] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const tally = {}; let kept = 0; let keptNo = 0;
// the tail: up from (8,31) to row 30's centre line, then east (the shove), then on into g's pit
const tail = [[['up'], 6], [['right'], 160], [['right', 'up'], 40]];
for (const H of [4, 8, 14]) for (const Rsafe of [6, 10, 16]) for (const wD of [5, 40]) {
    const name = `door-l43.${hold}.av.H${H}.R${Rsafe}.w${wD}`;
    const r = avoidLine(name, { scn: 'door-l43', hold, phases: [{ goal: [[11, 42]] }, { goal: [[8, 31]] }], H, Rsafe, wD, max: 2500, then: tail });
    tally[r.row.verdict] = (tally[r.row.verdict] ?? 0) + 1;
    const fh = r.row.firstHit?.src?.split(':').slice(0, 2).join(':'); if (fh) tally[`hit by ${fh}`] = (tally[`hit by ${fh}`] ?? 0) + 1;
    if ((r.row.verdict === 'MODEL-CLEAN' && kept++ < 2) || (r.row.verdict === 'MODEL-NO (hit)' && keptNo++ < 4)) { writeFileSync(join(out, `${name}.tape.json`), JSON.stringify(r.tape)); writeFileSync(join(out, `${name}.meta.json`), JSON.stringify(r.meta)); }
    console.log('CHAIN', JSON.stringify(r.row));
}
console.log('TALLY', JSON.stringify(tally));
