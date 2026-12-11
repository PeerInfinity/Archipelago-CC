#!/usr/bin/env node
// rules-enemy-weapon-witness: ASCII map of a level's atlas grid around a window, from the production atlas (armline.rowGeometry).
//   node tools/map.mjs <level> <pair> [x0,y0,x1,y1]
// legend: '.' open, 'g' gated (conditions listed below), '#' wall/other, 'S' source comp, 'D' destination comp, 'X' crossing,
//         'E' an entity (chaser) spawn tile.
import { rowGeometry } from './armline.mjs';
const [lv, pair, win] = process.argv.slice(2);
const g = rowGeometry(+lv, pair);
const W = g.grid.width; const H = Math.floor(g.grid.cells.length / W);
let [x0, y0, x1, y1] = win ? win.split(",").map(Number) : [0, 0, W - 1, H - 1]; x1 = Math.min(x1, W - 1); y1 = Math.min(y1, H - 1);
const k = (x, y) => `${x},${y}`;
const S = new Set(g.src.map(([x, y]) => k(x, y))); const D = new Set(g.dst.map(([x, y]) => k(x, y))); const X = new Set(g.crossing.map(([x, y]) => k(x, y)));
const ents = new Map(); for (const e of g.level.entities ?? []) ents.set(k(Math.floor(e.x / 16), Math.floor(e.y / 16)), e.type);
const conds = new Map();
let out = '     ' + Array.from({ length: x1 - x0 + 1 }, (_, i) => String((x0 + i) % 10)).join('') + '\n';
for (let y = y0; y <= y1; y++) {
    let row = String(y).padStart(4) + ' ';
    for (let x = x0; x <= x1; x++) {
        const c = g.grid.cells[y * W + x]; const kk = k(x, y);
        let ch = c.kind === 'open' ? '.' : c.kind === 'gated' ? 'g' : '#';
        if (c.kind === 'gated') { const s = JSON.stringify(c.conditions); if (!conds.has(s)) conds.set(s, String.fromCharCode(97 + conds.size)); ch = conds.get(s); }
        if (S.has(kk)) ch = 'S'; if (D.has(kk)) ch = 'D'; if (X.has(kk)) ch = 'X';
        if (ents.has(kk) && /jelly|puncher|bob|runner|spinner|flyer/i.test(ents.get(kk))) ch = 'E';
        row += ch;
    }
    out += row + '\n';
}
console.log(out);
for (const [s, c] of conds) console.log(c, s);
console.log('entities in window:', [...ents].filter(([kk]) => { const [x, y] = kk.split(',').map(Number); return x >= x0 && x <= x1 && y >= y0 && y <= y1; }).map(([kk, t]) => `${t}@${kk}`).join(' '));
