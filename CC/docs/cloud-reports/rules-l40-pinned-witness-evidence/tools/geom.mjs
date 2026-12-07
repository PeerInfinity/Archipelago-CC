// Dumps a Dungeon7 room's tiles (from the vendored OEL) with the sub-region partition and the bodies.
// node geom.mjs <oel-number> <level-id>
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const [n, lvl] = process.argv.slice(2);
const OEL = readFileSync(join(R, `vendor/seedling/assets/levels/Dungeon7/${n}.oel`), 'utf8');
const W = Number(OEL.match(/<width>(\d+)/)[1]) / 16, H = Number(OEL.match(/<height>(\d+)/)[1]) / 16;
// tx/16 -> Tile.t (Game.as:2120-2210: case k -> t = k-2 for k>=2 in this range); names per Tile.as:28-66
const T = { 272: 'Dk', 288: 'Ig', 304: '~~', 608: 'cr' };
const g = [...Array(H)].map(() => Array(W).fill('..'));
for (const m of OEL.matchAll(/tx="(\d+)" ty="0" x="(\d+)" y="(\d+)"/g)) g[m[3] / 16][m[2] / 16] = T[m[1]] ?? `?${m[1]}`;
const P = JSON.parse(readFileSync(join(R, 'frontend/modules/flashPanel/atlases/seedling-subregion-partition.json'), 'utf8'));
let part = null;
const walk = (o) => { if (o && typeof o === 'object') { if (o[`level_${lvl}`]?.rows) part = o[`level_${lvl}`]; else Object.values(o).forEach(walk); } };
walk(P);
console.log(`Dungeon7/${n}.oel = L${lvl}, ${W}x${H}; sub-regions ${part?.sub_regions.join(' ')}`);
console.log('    ' + [...Array(W).keys()].map((i) => String(i).padStart(3)).join(''));
for (let y = 0; y < H; y++) console.log(String(y).padStart(3) + ' ' + g[y].map((v, x) => ' ' + v + (part?.rows[y]?.[x] && part.rows[y][x] !== '.' ? part.rows[y][x] : ' ')).join('').replace(/ (..)(.)/g, (_, a, b) => `${b === ' ' ? ' ' : b}${a}`));
const objs = OEL.slice(OEL.indexOf('<objects'));
for (const m of objs.matchAll(/<(\w+) ([^>]*?)\/>/g)) {
    const x = Number(m[2].match(/\bx="(-?\d+)"/)?.[1]), y = Number(m[2].match(/\by="(-?\d+)"/)?.[1]);
    const c = ['bulb', 'lavarunner', 'bob'].includes(m[1]) ? [x + 8, y + 8] : [x, y];
    console.log(`  ${m[1]} @${x},${y}  centre(${c}) tile (${Math.floor(c[0] / 16)},${Math.floor(c[1] / 16)})  ${m[2].replace(/\s*\bx="[^"]*"\s*\by="[^"]*"/, '')}`);
}
