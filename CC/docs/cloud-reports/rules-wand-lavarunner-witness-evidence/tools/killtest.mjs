// Census sample: can the Wand alone KILL a K-guarding LavaRunner with 0 contacts, on its own level's geometry?
// For each named body: the open cells of the level's grid (the producer's, guards off: kind 'open'), boots on open cells
// 40..72 px from the body's spawn centre, then flee greedily inside the open cells with the auto-wand (lure.mjs `flee`).
//   WAND_CHASER_HIT=1 node --import ./tools/wand-hit-register.mjs tools/killtest.mjs --bodies=74:208,96,72:136,88 --hold=wandonly --out=<dir>
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import * as P from '../../../../../scripts/procgen/make-seedling-playthrough-rules.mjs';
const { author } = await import('./lure.mjs');
const { tileTypesOf } = await import('../../../../../scripts/procgen/seedlingHolderParking.js');
const CRUMBLE = 31; // Igneous-to-Lava (`Tile.as:83,390-424`): it becomes lava under the player, so no kite cell
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;
const hold = arg('hold') ?? 'wandonly';
const out = arg('out'); if (out) mkdirSync(out, { recursive: true });
const bodies = arg('bodies').split(';').map((b) => { const [lv, rest] = b.split(':'); const [x, y] = rest.split(',').map(Number); return { lv: +lv, x, y }; });
const WANDS = [];
for (const ht of [3, 6, 9, 12]) for (const dmin of [10, 16, 22]) for (const dmax of [40, 64]) for (const perp of [4, 7]) WANDS.push({ on: true, ht, dmin, dmax, perp, tag: `w${ht}.${dmin}.${dmax}.${perp}` });
for (const b of bodies) {
    const lvl = P.PLAYTHROUGH_MAP.levels.find((l) => l.level === b.lv);
    const g = P.playthroughGridFor(lvl, { guards: false });
    const tt = tileTypesOf(lvl, g.width);
    const open = []; for (let i = 0; i < g.cells.length; i++) if (g.cells[i].kind === 'open' && tt.get(i) !== CRUMBLE) open.push(`${i % g.width},${Math.floor(i / g.width)}`);
    const cx = b.x + 8; const cy = b.y + 8;   // Bob's ctor centre (`Bob.as:34`)
    const nb = (c) => { const [x, y] = c.split(',').map(Number); return [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].filter(([a, d]) => open.includes(`${x + a},${y + d}`)).length; };
    const boots = open.map((c) => { const [x, y] = c.split(',').map(Number); return { c, d: Math.hypot(x * 16 + 8 - cx, y * 16 + 8 - cy), n: nb(c) }; })
        .filter((o) => o.d >= 40 && o.d <= 72).sort((p, q) => q.n - p.n).slice(0, 6);
    let tried = 0; let clean = 0; let best = null; const hitsHist = {};
    for (const bt of boots) for (const w of WANDS) for (const dirs of [4, 8]) for (const open1 of [false]) {
        const [bx, by] = bt.c.split(',').map(Number);
        const name = `g.L${b.lv}.${b.x}-${b.y}.${hold}.B${bx}-${by}.${w.tag}.d${dirs}`;
        try {
            const { tape, row } = author({ name, hold, boot: { level: b.lv, x: bx * 16, y: by * 16 }, wand: w, killOnly: true, open, lrId: `${b.x},${b.y}`,
                steps: [{ flee: 600, dirs, avoidChoke: false, bulbW: 0, untilDead: true }] });
            tried++;
            const nh = (row.wandHits.match(/hit@|KILL@/g) ?? []).length; hitsHist[nh] = (hitsHist[nh] ?? 0) + 1;
            if (/CLEAN/.test(row.verdict)) { clean++; if (out) writeFileSync(join(out, `${name}.tape.json`), JSON.stringify(tape)); }
            if (!best || nh > best.nh || (/CLEAN/.test(row.verdict) && !/CLEAN/.test(best.row.verdict))) best = { nh, row };
            console.log('KT', JSON.stringify(row));
        } catch (e) { tried++; console.log('KT', JSON.stringify({ line: name, error: String(e.message).slice(0, 200) })); }
    }
    console.log('BODY', JSON.stringify({ level: b.lv, body: `lavarunner@${b.x},${b.y}`, open: open.length, boots: boots.map((o) => `${o.c}(${o.d.toFixed(0)}px,n${o.n})`), tried, clean, landedHitsHistogram: hitsHist, best: best && { line: best.row.line, verdict: best.row.verdict, wandHits: best.row.wandHits, firstContact: best.row.firstContact } }));
}
