#!/usr/bin/env node
// rules-l72-chain-witness: pixel-level reachability of a Seedling level for the player's box, from the game source only.
//   node pixreach.mjs <oel path> <seedX,seedY> [--suit] [--step=0.25] [--dump=x0,y0,x1,y1] [--cells=cx,cy;cx,cy]
// Generic: no level literal. Every number below is quoted from the AS3 source:
//   * tiles: Game.as:2116-2210 (tx/16 -> t), Scenery/Tile.as:24-27 (types[t]; "Solid" blocks), Tile hitbox 16x16 at the cell.
//   * Solid entities: every object tag whose class sets type="Solid" with a 16x16 box on its cell. Here: lavachain
//     (Puzzlements/LavaChain.as:30,44-45: super(_x+8,_y+8); type="Solid"; setHitbox(16,16,8,8) -> [_x,_x+16) x [_y,_y+16)).
//     Nothing ever changes its type, collidable, active or hitbox (grep of the whole src tree; see report §1).
//   * player box: Player.as:295,432 normalHitbox (2,2,4,5) -> [x-2,x+2) x [y-2,y+3).
//   * overlap: net/flashpunk/Entity.as collide(): STRICT inequalities on all four sides.
//   * terrain state: Player.as:434,677-689: the Tile entity NEAREST (World.nearestToPoint, centre distance, :659-669)
//     to (x, y + checkOffsetY), checkOffsetY = -originY + height - 2 = 1. Lava t=17 without the Dark Suit:
//     Player.as:1446-1480 -> hit(null,0,null,0) (hitsTimer 20, input locked, Player.as:1374-1395,1525-1527) and the
//     drown timer (10 ticks, :312) -> die. So "legal" = box clear of every Solid AND (suit OR state tile != lava).
//   * movement: Mobile/Player moveX then moveY in <=1 px sub-steps, each checked (Player.as:1723-1780). The BFS moves on a
//     finer lattice (default 0.25 px) in x then y, so it OVER-approximates what the game can reach: a NO here is a NO
//     for every input sequence, diagonal or sliding included.
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const oel = readFileSync(args[0], 'utf8');
const [sx, sy] = args[1].split(',').map(Number);
const suit = args.includes('--suit');
const step = Number((args.find((a) => a.startsWith('--step=')) ?? '--step=0.25').slice(7));
const W = +oel.match(/<width>(\d+)<\/width>/)[1], H = +oel.match(/<height>(\d+)<\/height>/)[1];
const CW = W / 16, CH = H / 16;

const TYPES = ['Tile', 'Tile', 'Solid', 'Tile', 'Tile', 'Tile', 'Tile', 'Tile', 'Tile', 'Solid', 'Tile', 'Solid', 'Tile', 'Tile', 'Solid', 'Solid', 'Tile', 'Tile', 'Tile', 'Solid',
  'Solid', 'Tile', 'Tile', 'Solid', 'Solid', 'Tile', 'Tile', 'Solid', 'Tile', 'Unused', 'Tile', 'Tile', 'Tile', 'Tile', 'Solid', 'Solid', 'Solid', 'Tile'];
const tOf = (c) => { // Game.as:2120-2207
  if (c <= 1) return 0; if (c <= 8) return c - 1; if (c === 9 || c === 10) return 8; if (c <= 26) return c - 2;
  if (c <= 32) return 25; if (c <= 44) return c - 7; return null;
};
const tiles = []; // {cx, cy, t}
for (const m of oel.matchAll(/<tile tx="(\d+)" ty="(\d+)" x="(\d+)" y="(\d+)"\/>/g)) {
  const t = tOf(Math.floor(+m[1] / 16)); if (t === null) continue;
  const cx = Math.floor(+m[3] / 16), cy = Math.floor(+m[4] / 16);
  const i = tiles.findIndex((u) => u.cx === cx && u.cy === cy); // last write wins (Game.as:2209 tiles[][] = tile; both are add()ed)
  tiles.push({ cx, cy, t, x: cx * 16 + 8, y: cy * 16 + 8, dup: i >= 0 });
}
const solids = [];
for (const u of tiles) if (TYPES[u.t] === 'Solid') solids.push({ x: u.cx * 16, y: u.cy * 16, w: 16, h: 16, what: `tile t${u.t} (${u.cx},${u.cy})` });
for (const m of oel.matchAll(/<lavachain x="(\d+)" y="(\d+)" dir="(\d+)"\/>/g)) {
  solids.push({ x: +m[1], y: +m[2], w: 16, h: 16, what: `lavachain@${m[1]},${m[2]} dir${m[3]}`, chain: true });
}
const stateTiles = tiles.filter((u) => TYPES[u.t] !== 'Solid'); // nearestToPoint("Tile") sees type "Tile" only
function stateAt(px, py) { // nearest tile centre to (px, py+1). World.addType (World.as:1016-1024) inserts at the FRONT, so
  // the list runs last-added first and the strict < keeps the LAST-added tile on a tie: <= over XML order is the same.
  let best = null, bd = Infinity;
  for (const u of stateTiles) { const d = (px - u.x) ** 2 + (py + 1 - u.y) ** 2; if (d <= bd) { bd = d; best = u; } }
  return best;
}
function blocker(px, py) {
  const L = px - 2, R = px + 2, T = py - 2, B = py + 3;
  for (const s of solids) if (R > s.x && B > s.y && L < s.x + s.w && T < s.y + s.h) return s;
  return null;
}
const NX = Math.round(W / step), NY = Math.round(H / step);
const legal = new Int8Array(NX * NY).fill(-1);
const lavaMemo = new Map();
function isLegal(ix, iy) {
  const k = iy * NX + ix; if (legal[k] !== -1) return legal[k] === 1;
  const px = ix * step, py = iy * step;
  let ok = px - 2 >= 0 && px + 2 <= W && py - 2 >= 0 && py + 3 <= H && !blocker(px, py);
  if (ok && !suit) { const u = stateAt(px, py); ok = !!u && u.t !== 17; }
  legal[k] = ok ? 1 : 0; return ok;
}
const seen = new Uint8Array(NX * NY);
const q = new Int32Array(NX * NY);
const s0x = Math.round(sx / step), s0y = Math.round(sy / step);
if (!isLegal(s0x, s0y)) { console.log(`seed (${sx},${sy}) is not legal: blocker=${blocker(sx, sy)?.what} state=t${stateAt(sx, sy)?.t}`); process.exit(2); }
let qh = 0, qt = 0; q[qt++] = s0y * NX + s0x; seen[s0y * NX + s0x] = 1;
while (qh < qt) {
  const k = q[qh++]; const ix = k % NX, iy = (k - ix) / NX;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const jx = ix + dx, jy = iy + dy; if (jx < 0 || jy < 0 || jx >= NX || jy >= NY) continue;
    const j = jy * NX + jx; if (seen[j] || !isLegal(jx, jy)) continue; seen[j] = 1; q[qt++] = j;
  }
}
// cells the player's ORIGIN (x, y) reaches, and cells the state point reaches
const cellsByOrigin = new Set();
for (let i = 0; i < qt; i++) { const k = q[i]; const ix = k % NX, iy = (k - ix) / NX; cellsByOrigin.add(`${Math.floor(ix * step / 16)},${Math.floor(iy * step / 16)}`); }
console.log(`level ${W}x${H}  seed (${sx},${sy})  suit=${suit}  lattice=${step}px  reachable origins=${qt}`);
console.log(`solids: ${solids.filter((s) => s.chain).map((s) => `${s.what} box [${s.x},${s.x + 16})x[${s.y},${s.y + 16})`).join('; ')}`);
let g = '';
for (let cy = 0; cy < CH; cy++) {
  let row = String(cy).padStart(2) + ' ';
  for (let cx = 0; cx < CW; cx++) {
    const u = tiles.filter((t) => t.cx === cx && t.cy === cy).pop();
    const ch = solids.some((s) => s.chain && Math.floor(s.x / 16) === cx && Math.floor(s.y / 16) === cy) ? 'C' : !u ? ' ' : TYPES[u.t] === 'Solid' ? '#' : u.t === 17 ? 'L' : '.';
    row += cellsByOrigin.has(`${cx},${cy}`) ? (ch === '.' ? 'o' : ch.toLowerCase() === 'l' ? 'x' : ch === 'C' ? 'c' : '?') : ch;
  }
  g += row + '\n';
}
console.log('cells: . dry  L lava  # solid tile  C chain cell (box origin)  | reached by the player origin: o dry  x lava  c chain cell\n' + g + '   ' + Array.from({ length: CW }, (_, i) => i % 10).join(''));
const cellsArg = args.find((a) => a.startsWith('--cells='));
if (cellsArg) {
  for (const c of cellsArg.slice(8).split(';')) {
    const [cx, cy] = c.split(',').map(Number);
    let n = 0, minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < qt; i++) { const k = q[i]; const px = (k % NX) * step, py = Math.floor(k / NX) * step;
      if (Math.floor(px / 16) === cx && Math.floor(py / 16) === cy) { n++; minX = Math.min(minX, px); maxX = Math.max(maxX, px); minY = Math.min(minY, py); maxY = Math.max(maxY, py); } }
    // free origins in that cell at all (ignoring connectivity)
    let free = 0, fminY = Infinity, fmaxY = -Infinity;
    for (let px = cx * 16; px < cx * 16 + 16; px += step) for (let py = cy * 16; py < cy * 16 + 16; py += step) {
      if (isLegal(Math.round(px / step), Math.round(py / step))) { free++; fminY = Math.min(fminY, py); fmaxY = Math.max(fmaxY, py); } }
    console.log(`CELL (${cx},${cy}): reached origins ${n}${n ? ` x[${minX},${maxX}] y[${minY},${maxY}]` : ''}; legal origins in the cell (any connectivity) ${free}${free ? ` y[${fminY},${fmaxY}]` : ''}`);
  }
}
const dump = args.find((a) => a.startsWith('--dump='));
if (dump) { // 1 px pixel diagram of origin legality/reach in a window: '#' blocked by a Solid box, '~' state in lava, 'o' reached, '-' legal but not reached
  const [x0, y0, x1, y1] = dump.slice(7).split(',').map(Number);
  console.log(`origin map x ${x0}..${x1 - 1}, y ${y0}..${y1 - 1} (1 char = 1 px of the player ORIGIN; box = [x-2,x+2)x[y-2,y+3))`);
  console.log('      ' + Array.from({ length: x1 - x0 }, (_, i) => ((x0 + i) % 10)).join(''));
  for (let py = y0; py < y1; py++) {
    let r = String(py).padStart(5) + ' ';
    for (let px = x0; px < x1; px++) {
      const b = blocker(px, py); const ix = Math.round(px / step), iy = Math.round(py / step);
      if (b) r += b.chain ? 'C' : '#';
      else if (!suit && stateAt(px, py)?.t === 17) r += '~';
      else r += seen[iy * NX + ix] ? 'o' : '-';
    }
    console.log(r);
  }
}
