#!/usr/bin/env node
/**
 * dump-layouts — compile layouts of the staircase pool in ANY tree and write each layout's rules with its pairing
 * (slice rules-er-arrival-charges; evidence tool, writes only under --out).
 *
 *   node dump-layouts.mjs --root=<repo> --layouts=cyclic-0,cyclic-1,random-1,random-2 --out=<dir>
 *
 * cyclic-0 is vanilla; `random-N` is the census's own uniform matching (mulberry32 over N). Self-contained (it uses only what
 * both the base and the slice tree export), so the base and the slice are compiled by the same tool.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const argv = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([a-z]+)=(.*)$/.exec(a); if (!m || !['root', 'layouts', 'out'].includes(m[1])) { console.error(`bad arg ${a}`); process.exit(2); } return [m[1], m[2]]; }));
const root = path.resolve(argv.root);
const imp = (p) => import(pathToFileURL(path.join(root, p)));
const P = await imp('scripts/procgen/make-seedling-playthrough-rules.mjs');
const { seedlingEntranceShuffleHooks } = await imp('scripts/procgen/seedlingEntranceShuffleHooks.mjs');
const S = await imp('frontend/modules/procgenPipeline/entranceShuffleSteps.js');
const { apExitNamesByEndpoint } = await imp('frontend/modules/procgenPipeline/entranceRandomizationReach.js');
const hooks = await seedlingEntranceShuffleHooks();
const { atlas } = await hooks.pool({ atlasId: JSON.parse(fs.readFileSync(P.PLAYTHROUGH_ATLAS_PATH, 'utf8')).atlas_id });
const cls = await hooks.classify(atlas);
const byId = new Map(cls.doorways.map((d) => [d.id, d]));
const downs = cls.doorways.filter((d) => !d.pinned && d.group === 'stairsdown').sort((a, b) => a.id.localeCompare(b.id));
const ups = downs.map((d) => byId.get(d.reverse));
const cyclic = (k) => downs.map((_, i) => (i + k) % downs.length);
function random(n) {
    let s = (n * 2654435761) >>> 0;
    const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const sigma = cyclic(0);
    for (let i = sigma.length - 1; i > 0; i -= 1) { const j = Math.floor(rnd() * (i + 1)); [sigma[i], sigma[j]] = [sigma[j], sigma[i]]; }
    return sigma;
}
fs.mkdirSync(argv.out, { recursive: true });
for (const name of argv.layouts.split(',')) {
    const [kind, n] = name.split('-');
    const sigma = kind === 'cyclic' ? cyclic(Number(n)) : random(Number(n));
    const placements = sigma.flatMap((j, i) => [{ exit: downs[i].id, target: ups[j].id }, { exit: ups[j].id, target: downs[i].id }]);
    const { atlas: doc, moved } = S.applyPlacements(atlas, cls, placements);
    const out = P.compilePlaythroughRules(structuredClone(doc), moved.size ? { rekey: { moved }, roomsAtlas: atlas } : {});
    const names = apExitNamesByEndpoint(out.rules);
    // every stair of the pool (the pinned pair too): its AP exit, and the doorway it lands beside
    const partner = new Map(placements.map((p) => [p.exit, p.target]));
    const stairs = cls.doorways.map((d) => ({ id: d.id, pinned: Boolean(d.pinned), exit: names.get(d.from.join('/')), partner: partner.get(d.id) ?? d.reverse }));
    const start = out.rules.start_regions?.['1']?.default?.[0] ?? null;
    fs.writeFileSync(path.join(argv.out, `${name}.json`), JSON.stringify({ name, moved: moved.size, unsealed: out.unsealed ?? null, start, stairs, regions: out.rules.regions['1'], items: out.rules.items['1'] }));
    console.log(`${name}: moved ${moved.size}, start ${start}, unsealed ${JSON.stringify(out.unsealed ?? 'n/a')}`);
}
