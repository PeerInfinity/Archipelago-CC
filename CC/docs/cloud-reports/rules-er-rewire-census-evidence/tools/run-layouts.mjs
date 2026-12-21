#!/usr/bin/env node
/**
 * run-layouts — compile Seedling stairs layouts and write one extract per layout (slice rules-er-rewire-census).
 *
 *   node run-layouts.mjs --cyclic=0-24 --out=<dir>       the 25 cyclic matchings (k=0 is vanilla; together they cover
 *                                                         every one of the 25×25 stairsdown→stairsup pairings once)
 *   node run-layouts.mjs --seeds=1-20 --out=<dir>         the seedling_er pipeline's ACCEPTED layout at each seed
 *                                                         (shuffle + beatability + Seedling's checks), recompiled here
 *                                                         with attribution; the recompile must equal the pipeline's doc
 *   node run-layouts.mjs --random=1-10 --out=<dir>        uniform random matchings (rng seeded per index), not filtered
 *
 * Writes <dir>/<kind>-<n>.json; exits 1 if any layout failed (the failure is written too, by name).
 */
import fs from 'node:fs';
import path from 'node:path';

import { setup, compileMatching, extractLayout, cyclic, canon } from './censusLib.mjs';

const argv = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([a-z-]+)=(.*)$/.exec(a); if (!m) { console.error(`bad arg ${a}`); process.exit(2); } return [m[1], m[2]]; }));
for (const k of Object.keys(argv)) if (!['cyclic', 'seeds', 'random', 'out'].includes(k)) { console.error(`unknown --${k}`); process.exit(2); }
const range = (s) => { if (!s) return []; const [a, b] = s.split('-').map(Number); return Array.from({ length: (b ?? a) - a + 1 }, (_, i) => a + i); };
const outDir = path.resolve(argv.out ?? '.');
fs.mkdirSync(outDir, { recursive: true });

const t0 = Date.now();
const ctx = await setup();
console.log(`setup ${((Date.now() - t0) / 1000).toFixed(1)}s; ${ctx.downs.length} downs, ${ctx.ups.length} ups`);
fs.writeFileSync(path.join(outDir, 'pool.json'), JSON.stringify({
    atlasId: ctx.atlas.atlas_id,
    downs: ctx.downs.map((d) => d.id), ups: ctx.ups.map((d) => d.id),
    doorways: ctx.classification.doorways, pinned: ctx.classification.pinned, outOfScope: ctx.classification.outOfScope,
    atlasRowsFromTable: ctx.atlasRowsFromTable.map((r) => ({ key: r.key, compare: r.compare })),
}, null, 1));
let failed = 0;

function write(kind, n, c, extra = {}) {
    const file = path.join(outDir, `${kind}-${n}.json`);
    if (c.error) {
        failed += 1;
        fs.writeFileSync(file, JSON.stringify({ kind, n, sigma: c.sigma, error: c.error, ...extra }, null, 1));
        console.log(`${kind} ${n}: COMPILE THREW ${c.error.split('\n')[0]}`);
        return;
    }
    const x = extractLayout(ctx, c);
    fs.writeFileSync(file, JSON.stringify({ kind, n, ...extra, ...x }));
    console.log(`${kind} ${n}: moved ${x.moved.length}, guards ${x.guards.length}${x.guards.length ? ` [${x.guards.join('; ')}]` : ''}`);
}

for (const k of range(argv.cyclic)) write('cyclic', k, compileMatching(ctx, cyclic(ctx.downs.length, k)));

for (const n of range(argv.random)) {
    // mulberry32 over the index: a deterministic uniform matching
    let s = (n * 2654435761) >>> 0;
    const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const sigma = cyclic(ctx.downs.length, 0);
    for (let i = sigma.length - 1; i > 0; i -= 1) { const j = Math.floor(rnd() * (i + 1)); [sigma[i], sigma[j]] = [sigma[j], sigma[i]]; }
    write('random', n, compileMatching(ctx, sigma));
}

for (const seed of range(argv.seeds)) {
    const t = Date.now();
    const env = ctx.S.newEntranceEnvelope({ atlasId: ctx.state.params.atlasId, seed, gameName: ctx.state.params.gameName });
    // pool/classify are this process's (the same build): seed the envelope with them so the run does not re-pool.
    env.pool = { atlas: ctx.atlas };
    env.classify = ctx.classification;
    env.completed = 1;
    let done;
    try {
        done = await ctx.S.runEntranceToStep(env, 'compile', { hooks: ctx.hooks });
    } catch (e) {
        failed += 1;
        fs.writeFileSync(path.join(outDir, `seed-${seed}.json`), JSON.stringify({ kind: 'seed', n: seed, error: e?.stack ?? String(e), attempts: env.attempts }, null, 1));
        console.log(`seed ${seed}: PIPELINE THREW ${String(e?.message ?? e).slice(0, 300)}`);
        continue;
    }
    const placements = done.shuffle.placements;
    const sigma = ctx.downs.map((d) => {
        const p = placements.find((x) => x.exit === d.id);
        return ctx.ups.findIndex((u) => u.id === p.target);
    });
    if (sigma.some((j) => j < 0) || new Set(sigma).size !== sigma.length) throw new Error(`seed ${seed}: placements are not a down→up matching`);
    const c = compileMatching(ctx, sigma);
    // the recompile must equal the pipeline's doc on every region (the pipeline's carries its game name and `er` marks)
    const strip = (rules) => {
        const R = structuredClone(rules.regions['1']);
        for (const r of Object.values(R)) for (const e of r.exits ?? []) delete e.er;
        return JSON.stringify(Object.keys(R).sort().map((k) => [k, R[k].exits?.map((e) => [e.name, e.connected_region, canon(e.access_rule)]),
            R[k].locations?.map((l) => [l.name, canon(l.access_rule)])]));
    };
    const same = !c.error && strip(c.out.rules) === strip(done.compile.rulesJson);
    write('seed', seed, c, { attempts: done.compile.attempts, recompileEqualsPipeline: same, seconds: (Date.now() - t) / 1000 });
    if (!same) { failed += 1; console.log(`seed ${seed}: RECOMPILE ≠ PIPELINE DOC`); }
}
console.log(`done ${((Date.now() - t0) / 1000).toFixed(1)}s; ${failed} failed`);
process.exit(failed ? 1 : 0);
