// Random layouts of the pool: AP_1 laid out by `layOutEntrances` against the JS producer's OWN compile of the same layout
// (`compileMatching` + `annotateEntranceRandomization`), everything but the exits' names (the compile names an exit after
// where it leads; a layout keeps the original names). Run from the repo root: node <this file> [layouts=6] [first=1]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const R = process.cwd();
const imp = (p) => import(join(R, p));
const S = await imp('scripts/procgen/seedlingErStaircaseRules.js');
const { annotateEntranceRandomization } = await imp('frontend/modules/procgenPipeline/entranceShuffleSteps.js');
const { apExitNamesByEndpoint } = await imp('frontend/modules/procgenPipeline/entranceRandomizationReach.js');
const { layOutEntrances } = await imp('frontend/modules/procgenCore/entranceLayout.js');
const { entranceRandomizationProblems } = await imp('frontend/modules/procgenCore/entranceRandomizationCheck.js');
const { rngFor } = await imp('frontend/modules/mazeRoom/procgenRng.js');
const [n, first] = [Number(process.argv[2] ?? 6), Number(process.argv[3] ?? 1)];
const AP1 = JSON.parse(readFileSync('frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json', 'utf8'));
const ctx = await S.staircaseContext();
let bad = 0;
for (let k = first; k < first + n; k += 1) {
    const rng = rngFor(k);
    const next = typeof rng === 'function' ? rng : () => rng.next();
    const sigma = ctx.ups.map((_, i) => i);
    for (let i = sigma.length - 1; i > 0; i -= 1) { const j = Math.floor(next() * (i + 1)); [sigma[i], sigma[j]] = [sigma[j], sigma[i]]; }
    const c = S.compileMatching(ctx, sigma);
    const names = apExitNamesByEndpoint(AP1);
    const theirs = apExitNamesByEndpoint(c.rules);
    const block = annotateEntranceRandomization(c.rules, ctx.classification, S.placementsOf(ctx, sigma), { seed: k, atlasId: ctx.atlas.atlas_id });
    const mine = new Map([...theirs].filter(([, x]) => x).map(([end, x]) => [x, names.get(end)]));
    const rename = (v) => JSON.parse(JSON.stringify(v, (key, x) => (typeof x === 'string' && ['exitName', 'exit', 'target', 'reverse', 'name'].includes(key) && mine.has(x) ? mine.get(x) : x)));
    const want = { regions: rename(c.rules.regions), sidecars: rename(c.rules.preset_sidecars), block: rename(block) };
    const er = Object.fromEntries(Object.values(want.regions['1']).flatMap((r) => r.exits.filter((e) => e.er).map((e) => [e.name, e.er])));
    const got = layOutEntrances(AP1, '1', { er, block: want.block });
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const rules = [];
    for (const [r, region] of Object.entries(got.regions['1'])) {
        const by = new Map(want.regions['1'][r].exits.map((e) => [e.name, e]));
        for (const e of region.exits) { const w = by.get(e.name); if (!w || !same([e.connected_region, e.access_rule, e.er ?? null], [w.connected_region, w.access_rule, w.er ?? null])) rules.push(e.name); }
        if (region.exits.length !== by.size) rules.push(r);
    }
    const rooms = Object.keys(want.sidecars['1']).filter((r) => !same(got.preset_sidecars['1'][r], want.sidecars['1'][r]));
    const again = layOutEntrances(layOutEntrances(AP1, '1', { er, block: { ...want.block, placements: S.placementsOf(ctx, S.cyclicMatching(sigma.length, 3)).map((p) => ({ exit: names.get(ctx.byId.get(p.exit).from.join('/')), target: names.get(ctx.byId.get(p.target).from.join('/')) })) } }), '1', { er, block: want.block });
    const ok = !rules.length && !rooms.length && same(again, got) && entranceRandomizationProblems(got, '1').length === 0;
    if (!ok) bad += 1;
    console.log(`${ok ? 'OK  ' : 'FAIL'} layout ${k}: exits that differ ${rules.length} ${rules.slice(0, 3)}, rooms that differ ${rooms.length} ${rooms.slice(0, 3)}, laid out from another layout: ${same(again, got) ? 'the same' : 'DIFFERS'}`);
}
process.exitCode = bad ? 1 : 0;
