// the Totem round trip (door → item → door) as a two-phase avoidLine sweep; writes the clean lines.  node rt.mjs <hold> <out>
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { avoidLine } from './avoid.mjs';
const [hold, out] = process.argv.slice(2); mkdirSync(out, { recursive: true });
let kept = 0; const tally = {};
for (const H of [4, 8, 14]) for (const Rsafe of [6, 10, 16]) for (const wD of [5, 40]) {
    const name = `tot-rt.${hold}.av.H${H}.R${Rsafe}.w${wD}`;
    const r = avoidLine(name, { scn: 'tot-rt', hold, phases: [{ goal: [[10, 40]] }, { goal: [[30, 57]] }], H, Rsafe, wD, max: 2500 });
    tally[r.row.verdict] = (tally[r.row.verdict] ?? 0) + 1;
    if (r.row.verdict === 'MODEL-CLEAN' && kept < 2) { kept++; writeFileSync(join(out, `${name}.tape.json`), JSON.stringify(r.tape)); writeFileSync(join(out, `${name}.meta.json`), JSON.stringify({ ...r.meta, dst: [[30, 57]] })); }
    console.log('RT', JSON.stringify(r.row));
}
console.log('TALLY', JSON.stringify(tally));
