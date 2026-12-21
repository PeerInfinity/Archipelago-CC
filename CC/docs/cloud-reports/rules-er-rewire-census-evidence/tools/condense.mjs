#!/usr/bin/env node
/**
 * condense — the committed form of the layout extracts (slice rules-er-rewire-census): per layout its matching, moved
 * exits, guards and the 52 pool records in full, plus a sha256 of every OTHER part (non-pool exits, locations, regions) so
 * Q3's "nothing else moves" is checkable from the committed file without the 190 KB extracts.
 *   node condense.mjs --layouts=<dir> --out=<file>
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const argv = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([a-z-]+)=(.*)$/.exec(a); if (!m) { console.error(`bad arg ${a}`); process.exit(2); } return [m[1], m[2]]; }));
for (const k of Object.keys(argv)) if (!['layouts', 'out'].includes(k)) { console.error(`unknown --${k}`); process.exit(2); }
const pool = JSON.parse(fs.readFileSync(path.join(argv.layouts, 'pool.json'), 'utf8'));
const poolKeys = new Set(pool.doorways.map((d) => `X:${d.from.join('/')}`));
const h = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);
const files = fs.readdirSync(argv.layouts).filter((f) => /^(cyclic|seed|random)-\d+\.json$/.test(f)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
const out = { pool, layouts: [] };
for (const f of files) {
    const L = JSON.parse(fs.readFileSync(path.join(argv.layouts, f), 'utf8'));
    if (L.error) { out.layouts.push({ kind: L.kind, n: L.n, error: L.error }); continue; }
    const others = Object.fromEntries(Object.entries(L.exits).filter(([k]) => !poolKeys.has(k)).sort());
    out.layouts.push({
        kind: L.kind, n: L.n, sigma: L.sigma, moved: L.moved, guards: L.guards, attempts: L.attempts?.draws ?? null,
        recompileEqualsPipeline: L.recompileEqualsPipeline ?? null,
        pool: L.pool,
        sha: { nonPoolExits: h(others), locations: h(L.locations), regions: h(L.regions), lethal: h(L.lethal) },
        counts: { nonPoolExits: Object.keys(others).length, locations: Object.keys(L.locations).length, regions: L.regions.length },
    });
}
fs.writeFileSync(argv.out, JSON.stringify(out));
const distinct = (k) => new Set(out.layouts.filter((l) => l.sha).map((l) => l.sha[k])).size;
console.log(`${out.layouts.length} layouts; distinct sha: nonPoolExits ${distinct('nonPoolExits')}, locations ${distinct('locations')}, regions ${distinct('regions')}, lethal ${distinct('lethal')}`);
