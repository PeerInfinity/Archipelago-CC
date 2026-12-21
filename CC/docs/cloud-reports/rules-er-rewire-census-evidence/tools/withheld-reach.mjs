#!/usr/bin/env node
/**
 * withheld-reach — WHERE CAN THE PLAYER STAND WITHOUT ITEM X, PER LAYOUT? (slice rules-er-rewire-census, Q4; report only)
 *
 * A rule, excuse or foothold whose reason is "the player cannot be here without X" is a statement about the WHOLE graph's
 * reach, so a shuffle can break it without changing any rule. For every progression item X of the compiled doc, this
 * sweeps each layout's own compiled rules with X WITHHELD (no location yields it; starting items as given) and records the
 * AP regions reached. A region reached without X in a shuffled layout but NOT in vanilla is a NEW FOOTHOLD without X: any
 * rule there that leaves X out because "you always hold X here" is wrong in that layout.
 *
 *   node withheld-reach.mjs --seeds=1-24 --out=<dir>
 *
 * Writes <out>/withheld-reach.json: per item, vanilla's reach count, and per seed the regions newly reached without it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { setup, compileMatching, cyclic, repoPath } from './censusLib.mjs';

const argv = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([a-z-]+)=(.*)$/.exec(a); if (!m) { console.error(`bad arg ${a}`); process.exit(2); } return [m[1], m[2]]; }));
for (const k of Object.keys(argv)) if (!['seeds', 'out'].includes(k)) { console.error(`unknown --${k}`); process.exit(2); }
const range = (s) => { if (!s) return []; const [a, b] = s.split('-').map(Number); return Array.from({ length: (b ?? a) - a + 1 }, (_, i) => a + i); };
const outDir = path.resolve(argv.out ?? '.');
fs.mkdirSync(outDir, { recursive: true });
const { sweepInputOf } = await import(pathToFileURL(repoPath('scripts/procgen/probe-seedling-er-sweep.mjs')));
const { sphereSweep } = await import(pathToFileURL(repoPath('scripts/procgen/seedlingDarkTrapGateCensus.js')));

const ctx = await setup();
const reachWithout = (rules, item) => {
    const input = sweepInputOf(rules);
    input.locations = input.locations.filter((l) => l.item !== item);
    return new Set(sphereSweep(input).regionSphere.keys());
};
const itemsOf = (rules) => [...new Set(Object.values(rules.regions['1']).flatMap((r) => (r.locations ?? []).map((l) => l.item?.name)).filter(Boolean))]
    .filter((n) => !/ flag \d+: /.test(n)).sort(); // real items; events ("L39 flag 8: …") are kept out (a separate pass below)
const eventsOf = (rules) => [...new Set(Object.values(rules.regions['1']).flatMap((r) => (r.locations ?? []).map((l) => l.item?.name)).filter(Boolean))]
    .filter((n) => / flag \d+: /.test(n)).sort();

const V = compileMatching(ctx, cyclic(ctx.downs.length, 0)).out.rules;
const items = itemsOf(V);
const events = eventsOf(V);
const base = new Map([...items, ...events].map((x) => [x, reachWithout(V, x)]));
const out = { items: {}, seeds: range(argv.seeds) };
for (const x of [...items, ...events]) out.items[x] = { vanillaReachedWithout: base.get(x).size, newFootholds: {} };
const seedsDir = path.resolve(outDir, '..', 'layouts');
for (const n of out.seeds) {
    const sigma = JSON.parse(fs.readFileSync(path.join(seedsDir, `seed-${n}.json`), 'utf8')).sigma;
    const rules = compileMatching(ctx, sigma).out.rules;
    for (const x of [...items, ...events]) {
        const got = reachWithout(rules, x);
        const fresh = [...got].filter((r) => !base.get(x).has(r)).sort();
        if (fresh.length) out.items[x].newFootholds[n] = fresh;
    }
    console.log(`seed ${n}: done`);
}
fs.writeFileSync(path.join(outDir, 'withheld-reach.json'), JSON.stringify(out, null, 1));
for (const [x, v] of Object.entries(out.items)) {
    const seeds = Object.keys(v.newFootholds);
    if (!seeds.length) continue;
    const regions = [...new Set(Object.values(v.newFootholds).flat())].sort();
    console.log(`${x}: new footholds without it in ${seeds.length}/${out.seeds.length} seed(s) [${seeds.join(',')}]: ${regions.length} region(s): ${regions.slice(0, 30).join(', ')}${regions.length > 30 ? ', …' : ''}`);
}
