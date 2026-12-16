#!/usr/bin/env node
// rules-lava-chain-measure: print, along a horizontal (y=<n>) or vertical (x=<n>) line of player ORIGINS, the runs of
// chainx.mjs's classification: '#' blocked by a Solid, '~' state not enterable, 'A<i>' touches arm i, 'p<label>' an arm-free piece.
//   node scan.mjs <level> y=<n>|x=<n> [--suit]      (holding: every weapon, with or without the Dark Suit)
const X = await import(new URL('./chainx.mjs', import.meta.url).pathname);
const lv = +process.argv[2]; const [ax, v] = process.argv[3].split('=');
const M = X.levelModel(lv);
const flags = { hasSword: true, hasSpear: true, hasDarkShield: true, hasShield: true, hasWand: true, ...(process.argv.includes('--suit') ? { hasDarkSuit: true } : {}) };
const arm = X.labels(M, flags, true); const F = X.flood(M, flags, { arms: false, seeds: [] });
const step = M.W / M.NX; const out = []; let cur = null;
const n = ax === 'y' ? M.NX : M.NY;
for (let i = 0; i < n; i++) {
  const ix = ax === 'y' ? i : Math.round(+v / step), iy = ax === 'y' ? Math.round(+v / step) : i;
  const c = M.isBlocked(ix, iy) ? '#' : !F.legal(ix, iy) ? '~' : M.armAt(ix, iy) >= 0 ? `A${M.armAt(ix, iy)}` : `p${arm.lab[iy * M.NX + ix]}`;
  const pos = i * step;
  if (!cur || cur.c !== c) { cur = { c, a: pos, b: pos }; out.push(cur); } else cur.b = pos;
}
console.log(`L${lv} ${ax}=${v}: ` + out.map((r) => `${r.c}[${r.a}..${r.b}]`).join(' '));
console.log(M.chains.map((c, i) => `A${i}=${c.id}`).join(' '));
