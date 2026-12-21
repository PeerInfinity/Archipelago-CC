#!/usr/bin/env node
/**
 * landing-node-check — does ONE static, layout-independent rules graph, rewired the way Archipelago's generic entrance
 * randomizer rewires (an exit keeps its rule, only its connected region changes), reproduce what the producer's
 * per-layout RECOMPILE gives? (slice rules-er-rewire-census, Q6; report only — it transforms a compiled doc in memory.)
 *
 * The static graph (`staticWorld`), built ONCE from the VANILLA compile and the census's stair table (analyze.mjs):
 *   - every pool exit X carries ONLY its DEPARTURE part dep(X);
 *   - a stair Y whose landing gives a part land(Y) gets a LANDING NODE `<Q>~land~<Y>`: Y's ER target lands there, Y's own
 *     exit departs from there (AP's coupled GER needs the reverse exit in the target's region), `<Q> -> node` is free (the
 *     walk to the stair) and `node -> <Q>` costs land(Y) (the arrival's own entry);
 *   - a stair with no landing part lands in its own sub-region <Q>, as today.
 * A layout σ then only re-points each pool exit's `connected_region` (X → the landing region of its partner).
 *
 * For every layout (vanilla, the pipeline seeds, the random matchings) it compares the static graph's sphere sweep with the
 * producer's compiled doc's: the sphere of every location (events included). Any difference is printed by name.
 *
 *   node landing-node-check.mjs --table=<analysis>/stair-table.json --seeds=1-24 --random=1-25 [--control] --out=<dir>
 *
 * `--control` also runs a MUTANT that drops every landing part (no landing nodes): it must differ somewhere, or the check
 * could not see a landing part at all.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { setup, compileMatching, cyclic, AND, repoPath } from './censusLib.mjs';

const argv = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([a-z-]+)(?:=(.*))?$/.exec(a); if (!m) { console.error(`bad arg ${a}`); process.exit(2); } return [m[1], m[2] ?? 'true']; }));
for (const k of Object.keys(argv)) if (!['table', 'seeds', 'random', 'control', 'out'].includes(k)) { console.error(`unknown --${k}`); process.exit(2); }
const range = (s) => { if (!s) return []; const [a, b] = s.split('-').map(Number); return Array.from({ length: (b ?? a) - a + 1 }, (_, i) => a + i); };
const outDir = path.resolve(argv.out ?? '.');
fs.mkdirSync(outDir, { recursive: true });
const TABLE = JSON.parse(fs.readFileSync(path.resolve(argv.table), 'utf8')).table;
const { sweepInputOf } = await import(pathToFileURL(repoPath('scripts/procgen/probe-seedling-er-sweep.mjs')));
const { sphereSweep } = await import(pathToFileURL(repoPath('scripts/procgen/seedlingDarkTrapGateCensus.js')));

const ctx = await setup();
const R = (s) => JSON.parse(s);
const dep = new Map(TABLE.map((t) => [t.exit, AND(t.departurePart.map((c) => R(c.conjunct)))]));
const land = new Map(TABLE.map((t) => [t.exit, t.landingPartGivenToArrivals.map(R)]));

/** The vanilla compile → the static graph: `{rules, landingRegionOf: Map<doorway, region>, exitAt: Map<doorway, {region, name}>}`. */
function staticWorld(vanillaRules, { withLanding = true } = {}) {
    const rules = structuredClone(vanillaRules);
    const REG = rules.regions['1'];
    const names = ctx.R.apExitNamesByEndpoint(rules);
    const where = new Map(); // doorway -> {region, exit}
    for (const [region, r] of Object.entries(REG)) for (const e of r.exits ?? []) where.set(e.name, { region, e });
    const landingRegionOf = new Map();
    const exitAt = new Map();
    for (const d of ctx.classification.doorways) {
        const name = names.get(d.from.join('/'));
        const { region, e } = where.get(name);
        exitAt.set(d.id, { region, name });
        e.access_rule = d.pinned ? e.access_rule : dep.get(d.id);
        landingRegionOf.set(d.id, region); // C-BESIDE: the arrival beside d is in d's own sub-region
    }
    if (withLanding) {
        for (const d of ctx.classification.doorways) {
            const parts = land.get(d.id) ?? [];
            if (!parts.length || d.pinned) continue;
            const { region: Q, name } = exitAt.get(d.id);
            const node = `${Q}~land~${d.id}`;
            const own = REG[Q].exits.find((e) => e.name === name);
            REG[Q].exits = REG[Q].exits.filter((e) => e !== own);
            REG[node] = { ...structuredClone({ ...REG[Q], exits: [], locations: [] }), name: node, exits: [own, { name: `${node} -> ${Q}`, connected_region: Q, access_rule: AND(parts) }], locations: [] };
            REG[Q].exits.push({ name: `${Q} -> ${node}`, connected_region: node, access_rule: { rule: 'True_' } });
            landingRegionOf.set(d.id, node);
            exitAt.set(d.id, { region: node, name });
        }
    }
    return { rules, landingRegionOf, exitAt };
}

/** Re-point every free pool exit at its partner's landing region (sigma: downs[i] ↔ ups[sigma[i]]). */
function rewire(world, sigma) {
    const rules = structuredClone(world.rules);
    const REG = rules.regions['1'];
    const point = (x, y) => {
        const { region, name } = world.exitAt.get(x);
        REG[region].exits.find((e) => e.name === name).connected_region = world.landingRegionOf.get(y);
    };
    sigma.forEach((j, i) => { point(ctx.downs[i].id, ctx.ups[j].id); point(ctx.ups[j].id, ctx.downs[i].id); });
    return rules;
}

/**
 * A layout's signature: for "nothing withheld" and for EVERY item and event withheld in turn (no location yields it), the
 * sphere of every location and of every AP region the doc shares with vanilla (a landing node `~land~` is skipped: the
 * producer has none). A location sphere alone cannot see a landing part that never moves a location; reach without an item
 * can (the landing part IS "this arrival needs X").
 */
let WITHHOLD = null;
const signature = (rules) => {
    const out = new Map();
    for (const x of [null, ...WITHHOLD]) {
        const input = sweepInputOf(rules);
        if (x) input.locations = input.locations.filter((l) => l.item !== x);
        const s = sphereSweep(input);
        const tag = x ?? '-';
        for (const l of input.locations) if (!l.starting) out.set(`${tag}|@${l.name}`, s.sphereOf.has(l.name) ? s.sphereOf.get(l.name) : null);
        for (const r of Object.keys(rules.regions['1'])) if (!r.includes('~land~')) out.set(`${tag}|${r}`, s.regionSphere.has(r) ? s.regionSphere.get(r) : null);
    }
    return out;
};
const diff = (a, b) => [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k)).map((k) => `${k}: static ${a.get(k)} / producer ${b.get(k)}`);

const vanilla = compileMatching(ctx, cyclic(ctx.downs.length, 0));
WITHHOLD = [...new Set(Object.values(vanilla.out.rules.regions['1']).flatMap((r) => (r.locations ?? []).map((l) => l.item?.name)).filter(Boolean))].sort();
const W = staticWorld(vanilla.out.rules);
const Wm = argv.control ? staticWorld(vanilla.out.rules, { withLanding: false }) : null;
console.log(`static world: ${[...W.landingRegionOf].filter(([, r]) => r.includes('~land~')).length} landing node(s)`);
const layouts = [['vanilla', 0, cyclic(ctx.downs.length, 0)]];
for (const k of range('1-24')) layouts.push(['cyclic', k, cyclic(ctx.downs.length, k)]);
for (const n of range(argv.random)) {
    let s = (n * 2654435761) >>> 0; // the same rng as run-layouts.mjs --random
    const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const sigma = cyclic(ctx.downs.length, 0);
    for (let i = sigma.length - 1; i > 0; i -= 1) { const j = Math.floor(rnd() * (i + 1)); [sigma[i], sigma[j]] = [sigma[j], sigma[i]]; }
    layouts.push(['random', n, sigma]);
}
const SEEDS_DIR = path.resolve(outDir, '..', 'layouts');
for (const n of range(argv.seeds)) {
    const f = path.join(SEEDS_DIR, `seed-${n}.json`);
    layouts.push(['seed', n, JSON.parse(fs.readFileSync(f, 'utf8')).sigma]);
}
const rows = [];
for (const [kind, n, sigma] of layouts) {
    const c = compileMatching(ctx, sigma);
    if (c.error) { rows.push({ kind, n, error: c.error.split('\n')[0] }); console.log(`${kind} ${n}: COMPILE THREW`); continue; }
    const P = signature(c.out.rules);
    const S = signature(rewire(W, sigma));
    const d = diff(S, P);
    const unreachableP = [...P].filter(([k, v]) => k.startsWith('-|@') && v === null).length;
    const row = { kind, n, compared: P.size, unreachableLocationsProducer: unreachableP, differences: d };
    if (Wm) { const md = diff(signature(rewire(Wm, sigma)), P); row.mutantDifferences = md.length; row.mutantSample = md.slice(0, 5); }
    rows.push(row);
    console.log(`${kind} ${n}: ${d.length} difference(s) of ${P.size} compared (${WITHHOLD.length + 1} sweeps); producer unreachable locations ${unreachableP}${Wm ? `; mutant (no landing parts) ${row.mutantDifferences}` : ''}`);
    for (const x of d.slice(0, 8)) console.log(`    ${x}`);
}
fs.writeFileSync(path.join(outDir, 'landing-node-check.json'), JSON.stringify(rows, null, 1));
const bad = rows.filter((r) => r.error || r.differences.length);
console.log(`\n${rows.length - bad.length}/${rows.length} layout(s): the static landing-node graph rewired = the producer's recompile (every sphere, every withheld-item reach)`);
if (Wm) console.log(`mutant: ${rows.filter((r) => r.mutantDifferences > 0).length}/${rows.length} layout(s) differ (the check sees landing parts)`);
process.exit(bad.length ? 1 : 0);
