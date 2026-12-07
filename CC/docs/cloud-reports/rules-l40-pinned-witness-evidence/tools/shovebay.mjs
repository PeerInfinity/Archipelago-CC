// Shield x1 lines k -> the Chest through BOTH corridor bobs: lure bob@736,752 up into the bay (rows 39-42, cols 45-47),
// shove it into a bay corner from a diagonal (Enemy.knockback pushes away from the player's centre), then go down the
// corridor and shove bob@736,800 south (c800-s.dash.shf's move).  node shovebay.mjs <hold> <out>
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { author } from './author.mjs';
const [hold, out] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const B1 = 'bob@736,752';
const tally = {}; let kept = 0; let keptNo = 0;
for (const standY of [632, 648, 664]) for (const standX of [728, 760]) for (const D of [10, 16, 24, 32]) for (const push of ['diag', 'side']) for (const n of [6, 12, 20]) {
    const toward = standX < 744 ? 'right' : 'left';
    const segs = [
        { to: [standX, standY] },
        { keys: [], until: { body: B1, q: 'dist', op: '<=', v: D }, max: 900 },
        { keys: push === 'diag' ? [toward, 'down'] : [toward], n },
        { to: [744, standY + 40] }, { keys: ['down'], n: 140 }, { to: [744, 856] }];
    const name = `chestk.${hold}.sb.x${standX}.y${standY}.D${D}.${push}.n${n}`;
    const r = author(name, { scn: 'cq-s', hold, segs });
    tally[r.row.verdict] = (tally[r.row.verdict] ?? 0) + 1;
    const fh = r.row.firstHit?.src?.split(':').slice(0, 2).join(':'); if (fh) tally[`hit by ${fh}`] = (tally[`hit by ${fh}`] ?? 0) + 1;
    if ((r.row.verdict === 'MODEL-CLEAN' && kept++ < 3) || (r.row.verdict === 'MODEL-NO (hit)' && keptNo++ < 2)) { writeFileSync(join(out, `${name}.tape.json`), JSON.stringify(r.tape)); writeFileSync(join(out, `${name}.meta.json`), JSON.stringify(r.meta)); }
    console.log('MODEL', JSON.stringify(r.row));
}
console.log('TALLY', JSON.stringify(tally));
