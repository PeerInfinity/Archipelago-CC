#!/usr/bin/env node
/**
 * certify-seed — the whole-game maze certifier's ER arm (`scripts/procgen/probe-seedling-whole-game-certify.mjs --source=er`)
 * at ANY entrance-shuffle seed, new arm only (slice rules-er-rewire-census, Q4; report only).
 *
 * The probe's ER arm certifies only the committed `seedling_er` (seed 1). This copy steps the same `entranceShuffle` run
 * (`make-seedling-er-preset.mjs` `seedlingErState()` with `seed` replaced), applies its accepted placements to the authored
 * atlas (`applyPlacements`, the mode's own — exactly what `buildSeedlingErSource` does), projects the shuffled atlas into the
 * maze (`buildPlaythroughMaze({source})`) and runs `certifyPlaythroughMaze` natively in worker shards, as the probe does.
 * `--seed=0` certifies VANILLA (the authored atlas, no shuffle), the control.
 *
 *   node certify-seed.mjs --seed=N [--shards=3] [--heap=4096] --out=<dir>
 *
 * Writes <out>/certify-seed-N.json: problems, accepted rows (every excuse), skipped, threw.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { tmpdir } from 'node:os';

import { repoPath } from './censusLib.mjs';

const T = (p) => repoPath(p);
const CERT = T('frontend/modules/mazeRoom/tileSpike/certifyPlaythroughMaze.js');

if (!isMainThread) await worker(); else await main();

async function worker() {
    const { rulesFile, shard, shards, permissive, atlasFile } = workerData;
    const mod = await import(pathToFileURL(CERT).href);
    // ⛔ never import the probe here: in a worker thread its own module body would run its worker().
    const HELPERS = JSON.parse(readFileSync(T('frontend/modules/mazeRoom/tileSpike/maze_tiles.helpers.json'), 'utf8'));
    const ATLAS = JSON.parse(readFileSync(atlasFile, 'utf8'));
    const RULES = JSON.parse(readFileSync(rulesFile, 'utf8'));
    const names = Object.keys(RULES.preset_sidecars['1']);
    const lv = [...new Set(names.map((x) => x.split('__')[0]))].sort();
    const mine = lv.filter((_, i) => i % shards === shard); // the probe's shardRegions
    const regions = names.filter((x) => mine.includes(x.split('__')[0]));
    const t0 = Date.now();
    let out;
    try {
        out = mod.certifyPlaythroughMaze(RULES, HELPERS, { native: true, regions, atlas: ATLAS, permissive });
    } catch (e) {
        out = { threw: String(e.stack ?? e).slice(0, 2000), problems: [], lines: [], accepted: [], skipped: [] };
    }
    parentPort.postMessage({ shard, arm: 'new', ms: Date.now() - t0, levels: mine, ...out });
}

async function main() {
    const argv = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([a-z]+)=(.*)$/.exec(a); if (!m) { console.error(`bad arg ${a}`); process.exit(2); } return [m[1], m[2]]; }));
    for (const k of Object.keys(argv)) if (!['seed', 'shards', 'heap', 'out'].includes(k)) { console.error(`unknown --${k}`); process.exit(2); }
    const seed = Number(argv.seed);
    const shards = Number(argv.shards ?? 3);
    const heap = Number(argv.heap ?? 4096);
    const outDir = resolve(argv.out ?? '.');
    mkdirSync(outDir, { recursive: true });
    const { loadPipelineSubstrates } = await import(pathToFileURL(T('scripts/procgen/registerPipelineSubstrates.js')).href);
    await loadPipelineSubstrates();
    const M = await import(pathToFileURL(T('scripts/procgen/make-seedling-playthrough-maze.mjs')).href);
    const P = await import(pathToFileURL(T('scripts/procgen/probe-seedling-whole-game-certify.mjs')).href);
    let t0 = Date.now();
    let source = null;
    let atlas;
    let moved = [];
    if (seed > 0) {
        const S = await import(pathToFileURL(T('frontend/modules/procgenPipeline/entranceShuffleSteps.js')).href);
        const { buildEntranceRun } = await import(pathToFileURL(T('frontend/modules/procgenPipeline/presetRun.js')).href);
        const { seedlingErState } = await import(pathToFileURL(T('scripts/procgen/make-seedling-er-preset.mjs')).href);
        const st = seedlingErState();
        const run = buildEntranceRun({ mode: st.mode, params: { ...st.params, seed } });
        const hooks = await S.entranceShuffleHooksFor(run.atlasId).load();
        const env = await S.runEntranceToStep(S.newEntranceEnvelope(run), 'compile', { hooks });
        const applied = S.applyPlacements(env.pool.atlas, env.classify, env.shuffle.placements);
        atlas = applied.atlas;
        moved = [...applied.moved].sort();
        source = { atlas, roomsAtlas: env.pool.atlas };
        console.log(`SOURCE: seed ${seed} — shuffled atlas ${atlas.atlas_id}, ${moved.length} departure(s) moved, ${Date.now() - t0} ms`);
    } else {
        atlas = JSON.parse(readFileSync(T('frontend/modules/flashPanel/atlases/seedling-playthrough.json'), 'utf8'));
        console.log('SOURCE: vanilla (control)');
    }
    t0 = Date.now();
    const levels = atlas.regions.map((r) => r.region_id);
    const built = M.buildPlaythroughMaze(source ? { levels, source } : { levels });
    if (source && JSON.stringify(built.moved) !== JSON.stringify(moved)) throw new Error(`the maze compile moved ${built.moved.length}, the shuffle ${moved.length}`);
    const atlasFile = resolve(tmpdir(), `census-atlas-${process.pid}.json`);
    writeFileSync(atlasFile, JSON.stringify(atlas));
    const rulesFile = resolve(tmpdir(), `census-rules-${process.pid}.json`);
    writeFileSync(rulesFile, built.text);
    const rules = JSON.parse(built.text);
    const permissive = M.playthroughPermissiveLocations(source ? { source } : {});
    console.log(`BUILT ${Object.keys(rules.regions['1']).length} regions in ${Date.now() - t0} ms; permissive ${permissive.length}`);
    t0 = Date.now();
    const parts = await Promise.all([...Array(shards).keys()].map((shard) => new Promise((ok, bad) => {
        const w = new Worker(fileURLToPath(import.meta.url), { workerData: { rulesFile, shard, shards, permissive, atlasFile }, resourceLimits: { maxOldGenerationSizeMb: heap } });
        w.once('message', ok);
        w.once('error', bad);
    })));
    const allLevels = new Set(Object.keys(rules.preset_sidecars['1']).map((s) => s.split('__')[0]));
    const merged = P.mergeArm(parts, allLevels);
    console.log(`SEED ${seed}: ${merged.problems.length} problems / ${merged.accepted.length} accepted / ${merged.threw.length} threw; `
        + `${merged.acceptedRows.length} accepted row(s); clean ${merged.clean}/${allLevels.size}; wall ${Date.now() - t0} ms`);
    for (const p of merged.problems) console.log(`  PROBLEM ${p}`);
    for (const a of merged.acceptedRows) console.log(`  ACCEPTED-ROW ${a.label} (from ${a.source}): by ${a.by.join(' | ')}`);
    for (const t of merged.threw) console.log(`  THREW ${t}`);
    writeFileSync(resolve(outDir, `certify-seed-${seed}.json`), `${JSON.stringify({ seed, atlas_id: atlas.atlas_id, moved, permissive, result: merged }, null, 1)}\n`);
    process.exitCode = merged.threw.length ? 1 : 0;
}
