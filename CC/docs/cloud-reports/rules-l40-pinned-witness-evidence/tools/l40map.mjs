// Prints a level's producer grid with the analyzer's sub-region components (as letters), walls '#', K-b′ directional
// cells '>' and the bodies. node l40map.mjs <tree root> <level> [x0 x1 y0 y1]   (BULB_PROTO=P2 for the prototype grid)
const [W, lv, ...win] = process.argv.slice(2);
const P = await import(`${W}/scripts/procgen/make-seedling-playthrough-rules.mjs`);
const { analyzeRegion } = await import(`${W}/frontend/modules/procgenPipeline/regionAtlasAnalyzer.js`);
const doc = P.buildPlaythroughAtlas();
const level = P.PLAYTHROUGH_MAP.levels.find((l) => l.level === +lv);
const region = doc.regions.find((r) => new RegExp(`^level_${lv}(\\D|$)`).test(r.region_id));
const grid = P.playthroughGridFor(level);
const a = analyzeRegion(region, grid, P.playthroughAnalyzerOptionsFor(level));
const comp = new Map(); const legend = [];
a.components.forEach((c, i) => { const ch = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'[i] ?? '?'; legend.push(`${ch}=${c.id}`); for (const [x, y] of c.tiles) comp.set(`${x},${y}`, ch); });
const [x0, x1, y0, y1] = win.length ? win.map(Number) : [0, grid.width - 1, 0, grid.height - 1];
const bodies = new Map();
for (const e of (level.entities ?? level.objects ?? [])) {}
const guards = P.playthroughChaserGuards.get(+lv);
console.log(`L${lv} ${grid.width}x${grid.height}; ${legend.join(' ')}`);
console.log('crossings', JSON.stringify(a.crossings.map((c) => `${c.from}-${c.to}:${c.tiles.map((t) => t.join(',')).join(' ')}`)));
console.log('     ' + [...Array(x1 - x0 + 1).keys()].map((i) => String((x0 + i) % 100).padStart(2)).join(''));
for (let y = y0; y <= y1; y++) {
    let s = '';
    for (let x = x0; x <= x1; x++) {
        const c = grid.cells[y * grid.width + x];
        const ch = c.kind === 'wall' ? '##' : (c.kind === 'directional' ? '>' : c.kind === 'gated' ? '+' : ' ') + (comp.get(`${x},${y}`) ?? '.');
        s += ch;
    }
    console.log(String(y).padStart(4) + ' ' + s);
}
for (const c of grid.cells.map((c, i) => [c, i]).filter(([c]) => c.kind === 'directional' && (c.labels ?? []).includes('bottleneck')))
    console.log('bottleneck', [c[1] % grid.width, Math.floor(c[1] / grid.width)], JSON.stringify(c[0].enter));
