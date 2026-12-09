#!/usr/bin/env node
// rules-l73-spear-witness: per passage, the hazards a holder meets. Generic (no level literal).
//   node tools/hazards.mjs <level> <pair> [<pair>…]      (HOLD=hasSpear[,hasDarkSuit…] picks the holding; default hasSpear)
// For each pair: the holder's BFS lane (cells the holding may enter, `walkable`, from the source component's first
// standable tile to the destination component), the tile type of each lane cell (17 = LAVA, 31 = CRUMBLE), the gate
// each gated lane cell carries, and every level body (chasers, traps, bulbs, rocks) within 48 px of a lane cell centre.
import { rowGeometry, walkable, bfs } from './armline.mjs';
const lv = +process.argv[2];
const hold = Object.fromEntries((process.env.HOLD ?? 'hasSpear').split(',').filter(Boolean).map((f) => [f, true]));
const TT = { 17: 'LAVA', 31: 'CRUMBLE' };
for (const pair of process.argv.slice(3)) {
  const g = rowGeometry(lv, pair);
  const ok = walkable(g, hold);
  const W = g.grid.width; const key = ([x, y]) => `${x},${y}`;
  let best = null;
  for (const s of g.src.map(key).filter((c) => ok.has(c))) { const p = bfs(ok, s, g.dst.map(key)); if (p && (!best || p.length < best.length)) best = p; }
  if (!best) { console.log(`L${lv} ${pair} HOLD=${Object.keys(hold)} NOPATH`); continue; }
  const cells = best.map((c) => { const [x, y] = c.split(',').map(Number); const i = y * W + x; const cl = g.grid.cells[i]; const t = g.tt.get(i);
    return `${c}${TT[t] ? ':' + TT[t] : ''}${cl.kind === 'gated' ? '[' + cl.conditions.map((q) => q.flag ?? (q.any ? 'any(' + q.any.map((a) => a.flag).join('|') + ')' : '?')).join('&') + ']' : ''}`; });
  const bodies = (g.level.entities ?? []).filter((e) => !/teleporter|stairs|light/.test(e.type)).map((e) => {
    const d = Math.min(...best.map((c) => { const [x, y] = c.split(',').map(Number); return Math.hypot(x * 16 + 8 - e.x, y * 16 + 8 - e.y); }));
    return { b: `${e.type}@${e.x},${e.y}`, d: Math.round(d) };
  }).filter((b) => b.d <= 48);
  console.log(`L${lv} ${pair} HOLD=${Object.keys(hold)} lane=${cells.join(' > ')} lava=${cells.filter((c) => /LAVA/.test(c)).length} bodies<=48px: ${bodies.map((b) => `${b.b}(${b.d}px)`).join(', ') || 'none'}`);
}
