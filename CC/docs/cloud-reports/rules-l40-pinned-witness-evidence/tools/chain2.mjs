// the ER chain door → L43, k-i's clean parameters (H14 R6 w5) swept over the stand weight / puncher pad, then the
// b192pit hand tail (up onto row 30, east through bob@192,480's shove, on into g's pit).  node chain2.mjs <hold> <out>
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { avoidLine } from './avoid.mjs';
const [hold, out] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const tally = {}; let kept = 0; let keptNo = 0;
for (const tail of [[{ to: [136, 488] }, [['right'], 160], { to: [232, 440] }], [{ to: [136, 488] }, [['right'], 110], { to: [232, 440] }]])
for (const H of [10, 14, 18]) for (const wStand of [0.3, 3]) for (const puncherPad of [6, 14, 20]) for (const goal2 of [[8, 31], [8, 32]]) {
    const name = `door-l43.${hold}.c2.H${H}.s${wStand}.p${puncherPad}.g${goal2[1]}.t${tail[1][1]}`;
    const r = avoidLine(name, { scn: 'door-l43', hold, phases: [{ goal: [[11, 42]] }, { goal: [goal2] }], H, Rsafe: 6, wD: 5, wStand, puncherPad, max: 2500, then: tail });
    tally[r.row.verdict] = (tally[r.row.verdict] ?? 0) + 1;
    const fh = r.row.firstHit?.src?.split(':').slice(0, 2).join(':'); if (fh) tally[`hit by ${fh}`] = (tally[`hit by ${fh}`] ?? 0) + 1;
    if ((r.row.verdict === 'MODEL-CLEAN' && kept++ < 3) || (r.row.verdict === 'MODEL-NO (hit)' && keptNo++ < 4)) { writeFileSync(join(out, `${name}.tape.json`), JSON.stringify(r.tape)); writeFileSync(join(out, `${name}.meta.json`), JSON.stringify(r.meta)); }
    console.log('CHAIN', JSON.stringify(r.row));
}
console.log('TALLY', JSON.stringify(tally));
