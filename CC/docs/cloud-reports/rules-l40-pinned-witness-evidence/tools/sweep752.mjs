// sweep: the side-pass of a corridor bob. Pull it to one wall (stand at that wall until body.dy <= D), switch to the other
// wall (n ticks), then pass along that wall to the dst. Both mirror sides; D and the switch length swept.
//   node sweep752.mjs <scn> <hold> <body> <bootx> <booty> <dir:down|up> <goalx> <goaly>
import { author } from './author.mjs';
const [scn, hold, body, bx, by, dir, gx, gy] = process.argv.slice(2);
const sgn = dir === 'down' ? 1 : -1;
const rows = [];
for (const pull of ['left', 'right']) for (const D of [12, 16, 20, 24, 28, 32, 36, 40, 48]) for (const sw of [4, 8, 12]) for (const diag of [0, 1]) {
    const pass = pull === 'left' ? 'right' : 'left';
    const L = { scn, hold, boot: [+bx, +by], segs: [
        { keys: [pull], n: 14 },
        { keys: [pull], until: { body, q: 'dy', op: sgn > 0 ? '<=' : '>=', v: sgn * D }, max: 600 },
        { keys: diag ? [pass, dir] : [pass], n: sw },
        { keys: [pass, dir], n: 40 },
        { to: [+gx, +gy], max: 200 }] };
    const name = `${scn}.${hold}.p${pull[0]}.D${D}.s${sw}.g${diag}`;
    const r = author(name, L);
    rows.push(r.row);
    console.log(r.row.verdict.padEnd(22), name, r.row.ticks, JSON.stringify(r.row.firstHit ?? r.row.end));
}
