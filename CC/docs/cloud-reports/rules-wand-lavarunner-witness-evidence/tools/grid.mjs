// Print a level's analyzer grid (the producer's, K stamped) with K's cut cells and the bodies: node grid.mjs <level>
import * as P from '../../../../../scripts/procgen/make-seedling-playthrough-rules.mjs';
const n = +process.argv[2];
const level = P.PLAYTHROUGH_MAP.levels?.find?.((l) => l.level === n) ?? null;
const g = P.playthroughGridFor(level ?? { level: n });
const guards = P.playthroughChaserGuards.get(n)?.guards ?? [];
const cut = new Map(); guards.forEach((gd, k) => gd.cut.forEach(([x, y]) => cut.set(`${x},${y}`, k)));
console.log('kinds', [...new Set(g.cells.map((c) => c.kind))].join(','), 'w', g.width, 'h', g.height, 'origin', JSON.stringify(g.origin ?? null));
const sym = { open: '..', solid: '##', lethal: '~~', gated: 'GG' };
for (let y = 0; y < g.height; y++) {
    let row = String(y).padStart(2) + ' ';
    for (let x = 0; x < g.width; x++) { const c = g.cells[y * g.width + x]; const k = cut.has(`${x},${y}`) ? `K${cut.get(`${x},${y}`)}` : (sym[c.kind] ?? c.kind.slice(0, 2)); row += k.padEnd(3); }
    console.log(row);
}
guards.forEach((gd, k) => console.log(`K${k}`, gd.body, 'zone', gd.zone));
console.log(JSON.stringify((level?.entities ?? level?.objects ?? []).slice?.(0, 40) ?? Object.keys(level ?? {})).slice(0, 1500));
