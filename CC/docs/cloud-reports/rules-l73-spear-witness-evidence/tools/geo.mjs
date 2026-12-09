#!/usr/bin/env node
// rules-k-followup-witness: print one level's grid (cell kinds), the atlas components of the named sub-regions, the
// chaser/trap bodies and the row's crossing. Generic (no level literal).   node tools/geo.mjs <level> <pair> [<pair>…]
import { rowGeometry, walkable } from './armline.mjs';
const lv = +process.argv[2];
const P = await import(new URL('../../../../../scripts/procgen/make-seedling-playthrough-rules.mjs', import.meta.url).pathname);
for (const pair of process.argv.slice(3)) {
  const g = rowGeometry(lv, pair);
  console.log('ROW', lv, pair, 'src', JSON.stringify(g.src), 'dst', JSON.stringify(g.dst), 'crossing', JSON.stringify(g.crossing), 'entries', JSON.stringify(g.entries));
}
const g = rowGeometry(lv, process.argv[3]);
const ok = walkable(g, { hasSpear: true });
const L = g.level;
const ents = (L.entities ?? []).map((e) => `${e.type ?? e.cls ?? e.name}@${e.x},${e.y}`);
console.log('ENTS', ents.filter((s) => /lava|trap|runner|grenade|bob/i.test(s)).join(' '));
const W = g.grid.width;
const ch = { open: '.', wall: '#', gated: 'g', directional: 'd', sink: 'v', lethal: 'L' };
for (let y = 0; y < g.grid.cells.length / W; y++) {
  let s = String(y).padStart(2) + ' ';
  for (let x = 0; x < W; x++) { const c = g.grid.cells[y * W + x]; s += ch[c.kind] ?? c.kind[0]; }
  console.log(s);
}
console.log('   ' + Array.from({ length: W }, (_, i) => i % 10).join(''));
for (let i = 0; i < g.grid.cells.length; i++) { const c = g.grid.cells[i]; if (c.kind === 'gated') console.log('GATED', `${i % W},${Math.floor(i / W)}`, JSON.stringify(c.conditions)); }
// walkability for one holding (argv HOLD=flag,flag): '#' wall, '~' not enterable, '.' enterable; T = trap tile, R = runner spawn
const hold = Object.fromEntries((process.env.HOLD ?? 'hasSpear').split(',').filter(Boolean).map((f) => [f, true]));
const okH = walkable(g, hold);
const bodies = new Map((L.entities ?? []).filter((e) => /lava|trap|runner|grenade/i.test(e.type ?? '')).map((e) => [`${Math.floor(e.x / 16)},${Math.floor(e.y / 16)}`, /trap/i.test(e.type) ? 'T' : /runner/i.test(e.type) ? 'R' : /chain/i.test(e.type) ? 'C' : 'G']));
console.log('HOLD', JSON.stringify(hold));
for (let y = 0; y < g.grid.cells.length / W; y++) {
  let s = String(y).padStart(2) + ' ';
  for (let x = 0; x < W; x++) { const k = `${x},${y}`; const c = g.grid.cells[y * W + x]; s += bodies.get(k) ?? (c.kind === 'wall' ? '#' : okH.has(k) ? '.' : '~'); }
  console.log(s);
}
