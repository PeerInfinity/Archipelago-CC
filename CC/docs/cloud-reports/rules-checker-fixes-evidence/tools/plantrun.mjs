#!/usr/bin/env node
/**
 * rules-checker-fixes: re-run the rules-checker-leftovers PLANTS (its evidence `plants/p*.json`, copied beside this tool)
 * against a certifier tree, BEFORE (origin/main) and AFTER (this slice). Each plant replaces one AP rule in a scratch copy of
 * the compiled whole-game rules document the whole-game probe wrote (never written back) and certifies the leftovers' 13
 * levels. A plant is RED when its run has a problem the unplanted run over the same tree does not (a problem only the plant
 * makes). p13 is p3 plus the producer's permissive list holding the King of Fire by bare name (the leftovers' stand-in).
 * No instrumentation: the certifier is imported as it is.
 * Run: node CC/docs/cloud-reports/rules-checker-fixes-evidence/tools/plantrun.mjs --repo=<tree> --rules=<whole-game-rules.json>
 */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const REPO = resolve(arg('repo', resolve(HERE, '../../../../..')));
const { certifyPlaythroughMaze } = await import(pathToFileURL(resolve(REPO, 'frontend/modules/mazeRoom/tileSpike/certifyPlaythroughMaze.js')).href);
const HELPERS = JSON.parse(readFileSync(resolve(REPO, 'frontend/modules/mazeRoom/tileSpike/maze_tiles.helpers.json'), 'utf8'));
const ATLAS = JSON.parse(readFileSync(resolve(REPO, 'frontend/modules/flashPanel/atlases/seedling-playthrough.json'), 'utf8'));
const DOC = readFileSync(arg('rules'), 'utf8');
const LEVELS = ['level_38', 'level_39', 'level_56', 'level_57', 'level_58', 'level_61', 'level_62', 'level_63', 'level_65', 'level_71', 'level_72', 'level_82', 'level_96'];
const PLANTS = resolve(HERE, '../plants');
const files = readdirSync(PLANTS).filter((f) => /^p\d+-.*\.json$/.test(f)).sort((a, b) => parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10));
const runs = [{ name: 'p0-baseline', plant: [], permissive: [] }, ...files.map((f) => ({ name: f.replace(/\.json$/, ''), plant: JSON.parse(readFileSync(resolve(PLANTS, f), 'utf8')), permissive: [] }))];
const p3 = runs.find((r) => r.name.startsWith('p3-'));
runs.push({ name: 'p13-l82-king-no-weapon-permissive', plant: p3.plant, permissive: ['level_82/Level 082 - King of Fire'] });
let base = null;
for (const run of runs) {
    const RULES = JSON.parse(DOC);
    for (const p of run.plant) {
        const R = RULES.regions['1'][p.region];
        const list = p.exit_to ? R.exits.filter((e) => e.connected_region === p.exit_to) : R.locations.filter((l) => l.name === p.location);
        list[p.index ?? 0].access_rule = p.rule;
    }
    const regions = Object.keys(RULES.preset_sidecars['1']).filter((n) => LEVELS.includes(n.split('__')[0]));
    const t = Date.now();
    const out = certifyPlaythroughMaze(RULES, HELPERS, { native: true, regions, atlas: ATLAS, permissive: run.permissive });
    if (!base) base = new Set(out.problems);
    const own = out.problems.filter((p) => !base.has(p));
    console.log(`${run.name}: ${out.problems.length} / ${out.accepted.length} / 0  ${run.name === 'p0-baseline' ? 'BASELINE' : own.length ? `RED ×${own.length}` : 'swallowed'}  (${Date.now() - t} ms)`);
    for (const p of own) console.log(`    ${p}`);
}
