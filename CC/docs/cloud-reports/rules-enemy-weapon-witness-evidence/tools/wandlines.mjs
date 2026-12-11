#!/usr/bin/env node
// rules-enemy-weapon-witness: HAND-AUTHORED Wand lines (open loop) for a row whose level the model refuses with a Wand
// (L40: `levelRun` ModelLimit "an IceTurret and a WandShot at once"). The GAME judges every line (wl.mjs --play).
// A family is a stance on the gate body's approach axis, a press cadence and a stance mode, then a fixed walk tail into the
// destination. Every number is a parameter on the command line or derived from the row's own geometry (rowGeometry); the
// cadences bracket the wand's own window (`wandVerb.WAND_WINDOW`, 8-update wrap) and the 30-tick i-frames.
//   node tools/wandlines.mjs --level=40 --pair=r31c8-r35c20 --gate=puncher@128,624 --watch=Puncher --boot=8,31 \
//        --axis=down --stances=548,556,566 --cads=9,12,15 --modes=stand,kite --fire=360 --tail=down:260,right:220 > lines.json
import { rowGeometry } from './armline.mjs';
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;
const level = +arg('level'); const pair = arg('pair');
const g = rowGeometry(level, pair);
const [bx, by] = arg('boot').split(',').map(Number);
const axis = arg('axis');                    // the direction the player faces the gate body along
const OPP = { left: 'right', right: 'left', up: 'down', down: 'up' };
const vert = axis === 'down' || axis === 'up';
const sign = axis === 'down' || axis === 'right' ? 1 : -1;
const meta = { level, dst: g.dst, exitOk: false, gate: arg('gate'), watch: arg('watch'), swim: arg('swim') === '1' };
const tail = (arg('tail') ?? '').split(',').filter(Boolean).map((s) => { const [k, n] = s.split(':'); return [k.split('+'), +n]; });
const WALK = 0.8;                            // playerPhysicsV1.WALK_SPEED (Player.as normal speed)
const lines = {};
for (const st of arg('stances').split(',').map(Number)) for (const cad of arg('cads').split(',').map(Number)) for (const mode of arg('modes').split(',')) {
    // approach: walk along the axis from the boot tile's centre to the stance coordinate (pixels on the axis)
    const from = vert ? by * 16 + 8 : bx * 16 + 8;
    const n0 = Math.max(0, Math.round(Math.abs(st - from) / WALK));
    const segs = [[[axis], n0]];
    const F = +arg('fire');
    for (let t = 0; t < F;) {
        segs.push([['primary'], 1]); t += 1;
        if (mode === 'kite') { const back = Math.min(cad - 2, 4); segs.push([[OPP[axis]], back], [[axis], 1]); t += back + 1; }
        const rest = cad - 1 - (mode === 'kite' ? Math.min(cad - 2, 4) + 1 : 0);
        if (rest > 0) { segs.push([[], rest]); t += rest; }
    }
    segs.push(...tail);
    lines[`L${level}.${pair}.wandonly.h.s${st}.c${cad}.${mode}`] = { hold: 'wandonly', equip: 'wand', swim: arg('swim') === '1', chaser: arg('gate'),
        boot: { level, x: bx * 16, y: by * 16 }, segs, meta };
}
console.log(JSON.stringify(lines, null, 0));
