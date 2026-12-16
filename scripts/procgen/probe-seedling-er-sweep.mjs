#!/usr/bin/env node
/**
 * probe-seedling-er-sweep — **IS EACH SEEDLING ER SEED BEATABLE? A SWEEP OF ITS OWN RULES, FROM NOTHING** (slice
 * rules-empty-checks, ⚖ the maintainer 2026-12-16: "Fix empty checks").
 *
 * ── ⛔ WHY IT EXISTS ─────────────────────────────────────────────────────
 *
 * Slices quoted "beatable 40/40" from a private script that tested `stats.unbeatable`, a field `runPresetHeadless` never
 * sets: the check could not fail. The generator itself rejects unbeatable draws (`procgenPipeline/entranceShuffleSteps.js`,
 * verdict `rejected-unbeatable`); THIS is the independent second opinion, and it reads nothing the generator reports
 * about itself (the run's `stats` are never consulted — the test pins that an `unbeatable` count changes nothing).
 *
 * ── WHAT IT DOES ──────────────────────────────────────────────────────
 *
 * Per seed 1..N: the `seedling_er` preset's state (`make-seedling-er-preset.mjs` `seedlingErState()`) at that seed, built
 * through the same door every preset takes (`prepareRunFromState` → `runPresetHeadless`). Its `rulesJson` is then swept
 * from the data's own start region and starting items (AP's sphere sweep, `seedlingDarkTrapGateCensus.js` `sphereSweep`
 * and its `evalRule`: no new evaluator), collecting every placed item and event to a fixed point. The GOAL is read from
 * the rules data (`game_info[p].completion_condition`), never typed here. The seed PASSES only if every goal item is
 * collected. A seed that throws, yields no rulesJson, has no goal condition this reads, or has no location holding the
 * goal item, FAILS — by name.
 *
 * Prints per seed: PASS/FAIL, locations swept / total, the missing locations, and a placement digest (sha256 over the
 * sorted location → item list and the entrance placements) so two trees can be compared seed by seed. Exits 1 on any
 * failure.
 *
 * Run:
 *   node scripts/procgen/probe-seedling-er-sweep.mjs                 # seeds 1..40
 *   node scripts/procgen/probe-seedling-er-sweep.mjs --seeds=5       # seeds 1..5
 *   node scripts/procgen/probe-seedling-er-sweep.mjs --seed=7        # seed 7 only
 *   node scripts/procgen/probe-seedling-er-sweep.mjs --seeds=3 --out=.cache/er-sweep   # also keep each seed's rules file
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { argvHelp, isEntryPoint } from './argvHelp.js';
import { arg } from './reference/lib.mjs';
import { sphereSweep } from './seedlingDarkTrapGateCensus.js';

argvHelp(import.meta.url);

/**
 * The goal ITEMS a rules document names for `player`. Only the completion-condition shape the exporter writes for a
 * single item (`{type: 'item_check', item}`) is read; any other shape is refused by name (a goal this cannot read is a
 * failure, never a pass).
 */
export function goalItemsOf(rulesJson, player = '1') {
    const cond = rulesJson?.game_info?.[player]?.completion_condition;
    if (!cond) throw new Error(`no completion_condition in game_info[${player}]`);
    if (cond.type === 'item_check' && typeof cond.item === 'string' && cond.item) return [cond.item];
    throw new Error(`unsupported completion_condition ${JSON.stringify(cond)}`);
}

/** The graph and locations of one player's rules, in `sphereSweep`'s shape; starting items are a free location at start. */
export function sweepInputOf(rulesJson, player = '1') {
    const regionsData = rulesJson?.regions?.[player];
    if (!regionsData || typeof regionsData !== 'object') throw new Error(`no regions for player ${player}`);
    const start = rulesJson.start_regions?.[player]?.default?.[0];
    if (!start) throw new Error(`no start region for player ${player}`);
    if (!regionsData[start]) throw new Error(`start region ${start} is not a region`);
    const regions = new Map();
    const locations = [];
    for (const [name, r] of Object.entries(regionsData)) {
        regions.set(name, { exits: (r.exits ?? []).map((e) => ({ to: e.connected_region, rule: e.access_rule })) });
        for (const l of r.locations ?? []) {
            locations.push({ name: l.name, item: l.item?.name ?? null, sources: [{ region: name, rule: l.access_rule }] });
        }
    }
    const placed = locations.length;
    (rulesJson.starting_items?.[player] ?? []).forEach((it, i) => {
        const item = typeof it === 'string' ? it : it?.name;
        locations.push({ name: `<starting item ${i}: ${item}>`, item, sources: [{ region: start, rule: null }], starting: true });
    });
    return { start, regions, locations, placed };
}

/**
 * The verdict on one built run. `run`: `{rulesJson, stats?}` (or an `{error}`); `stats` is deliberately NOT read.
 * Returns `{pass, problems[], swept, total, missing[], goal: [{item, locations[]}], digest}`.
 */
export function verdictForRun(run, player = '1') {
    const out = { pass: false, problems: [], swept: 0, total: 0, missing: [], goal: [], digest: null };
    if (run?.error) { out.problems.push(`the build threw: ${run.error}`); return out; }
    const rulesJson = run?.rulesJson;
    if (!rulesJson || typeof rulesJson !== 'object') { out.problems.push('the build yielded no rulesJson'); return out; }
    let goalItems;
    let input;
    try {
        goalItems = goalItemsOf(rulesJson, player);
        input = sweepInputOf(rulesJson, player);
    } catch (e) {
        out.problems.push(e.message);
        return out;
    }
    out.digest = placementDigest(rulesJson, player);
    let sweep;
    try {
        sweep = sphereSweep(input);
    } catch (e) {
        out.problems.push(`the sweep threw: ${e.message}`);
        return out;
    }
    const real = input.locations.filter((l) => !l.starting);
    out.total = real.length;
    out.swept = real.filter((l) => sweep.sphereOf.has(l.name)).length;
    out.missing = real.filter((l) => !sweep.sphereOf.has(l.name)).map((l) => l.name).sort();
    for (const item of goalItems) {
        const holders = input.locations.filter((l) => l.item === item);
        out.goal.push({ item, locations: holders.map((l) => l.name) });
        if (holders.length === 0) { out.problems.push(`no location holds the goal item "${item}"`); continue; }
        if (!holders.some((l) => sweep.sphereOf.has(l.name))) {
            out.problems.push(`the goal item "${item}" is never collected (${holders.map((l) => l.name).join(', ')} unreachable)`);
        }
    }
    out.pass = out.problems.length === 0;
    return out;
}

/** sha256 (first 16 hex) over the sorted `location\titem` lines and the entrance placements, as JSON. */
export function placementDigest(rulesJson, player = '1') {
    const lines = [];
    for (const r of Object.values(rulesJson.regions?.[player] ?? {})) {
        for (const l of r.locations ?? []) lines.push(`${l.name}\t${l.item?.name ?? ''}`);
    }
    lines.sort();
    const er = rulesJson.entrance_randomization?.[player]?.placements ?? null;
    return createHash('sha256').update(JSON.stringify({ lines, er })).digest('hex').slice(0, 16);
}

/** Build one seed: `{rulesJson, stats}` or `{error}`. Loads the substrates once per process (idempotent). */
export async function buildErSeed(seed) {
    try {
        const { loadPipelineSubstrates } = await import('./registerPipelineSubstrates.js');
        await loadPipelineSubstrates();
        const { seedlingErState } = await import('./make-seedling-er-preset.mjs');
        const { prepareRunFromState, runPresetHeadless } = await import('../../frontend/modules/procgenPipeline/presetRun.js');
        const { nodePackIo } = await import('../../frontend/modules/contentPacks/nodePackIo.js');
        const { mode, params } = seedlingErState();
        return await runPresetHeadless(await prepareRunFromState({ mode, params: { ...params, seed } }, { io: nodePackIo() }));
    } catch (e) {
        return { error: e?.message ?? String(e) };
    }
}

/** `--seed=K` → [K]; else `--seeds=N` (default 40) → 1..N. A value that is not a positive integer is refused. */
export function seedsFromArgs() {
    const one = arg('seed', '');
    const n = arg('seeds', '40');
    const posInt = (s, flagName) => {
        if (!/^[1-9]\d*$/.test(s)) throw new Error(`--${flagName}=${s} is not a positive integer`);
        return Number(s);
    };
    if (one !== '') return [posInt(one, 'seed')];
    return Array.from({ length: posInt(n, 'seeds') }, (_, i) => i + 1);
}

if (isEntryPoint(import.meta.url)) await main();

async function main() {
    let seeds;
    try { seeds = seedsFromArgs(); } catch (e) { console.error(`ERROR: ${e.message}`); process.exit(2); }
    const outDir = arg('out', '');
    if (outDir) fs.mkdirSync(path.resolve(outDir), { recursive: true });
    const { stringifyRulesJson } = await import('../../frontend/modules/shared/rulesJsonBuilder.js');
    const t0 = Date.now();
    let failed = 0;
    for (const seed of seeds) {
        const t = Date.now();
        // eslint-disable-next-line no-await-in-loop
        const run = await buildErSeed(seed);
        const v = verdictForRun(run);
        if (outDir && run?.rulesJson) fs.writeFileSync(path.join(path.resolve(outDir), `er_seed_${seed}_rules.json`), stringifyRulesJson(run.rulesJson));
        if (!v.pass) failed += 1;
        const goal = v.goal.map((g) => `${g.item}@${g.locations.join('|') || '-'}`).join(', ');
        console.log(`seed ${seed}: ${v.pass ? 'PASS' : 'FAIL'}  swept ${v.swept}/${v.total}  digest ${v.digest ?? '-'}  goal ${goal || '-'}  (${((Date.now() - t) / 1000).toFixed(1)}s)`);
        for (const p of v.problems) console.log(`    problem: ${p}`);
        if (v.missing.length) console.log(`    missing (${v.missing.length}): ${v.missing.join('; ')}`);
    }
    console.log(`\n${seeds.length - failed}/${seeds.length} seed(s) pass; ${failed} fail; wall ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    process.exit(failed ? 1 : 0);
}
