#!/usr/bin/env node
/**
 * rules-near-side-fixes: the certifier (`certifyPlaythroughMaze`, native, `rows: true`) on the regions of the named levels of a
 * maze preset, both documents side by side: problems, accepted rows, and every line that differs. Usage:
 *   node level-certify.mjs <old maze rules.json> <new maze rules.json> <level> [<level> …]
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..');
const imp = (p) => import(pathToFileURL(resolve(REPO, p)).href);
const { certifyPlaythroughMaze } = await imp('frontend/modules/mazeRoom/tileSpike/certifyPlaythroughMaze.js');
const { playthroughPermissiveLocations } = await imp('scripts/procgen/make-seedling-playthrough-maze.mjs');
const HELPERS = JSON.parse(readFileSync(resolve(REPO, 'frontend/modules/mazeRoom/tileSpike/maze_tiles.helpers.json'), 'utf8'));
const ATLAS = JSON.parse(readFileSync(resolve(REPO, 'frontend/modules/flashPanel/atlases/seedling-playthrough.json'), 'utf8'));
const [oldPath, newPath, ...levels] = process.argv.slice(2);
const OLD = JSON.parse(readFileSync(oldPath, 'utf8'));
const NEW = JSON.parse(readFileSync(newPath, 'utf8'));
const PERMISSIVE = playthroughPermissiveLocations();
const regionsOf = (doc, level) => Object.keys(doc.preset_sidecars['1']).filter((n) => n === `level_${level}` || n.startsWith(`level_${level}__`));
// rules-l62-l63-poles: '61+62+63' judges several levels as one set, 'all' the whole game.
for (const level of levels) {
    const run = (doc) => certifyPlaythroughMaze(doc, HELPERS, { native: true, atlas: ATLAS, permissive: PERMISSIVE, regions: level === 'all' ? Object.keys(doc.preset_sidecars['1']) : level.split('+').flatMap((l) => regionsOf(doc, l)), rows: true });
    const a = run(OLD);
    const b = run(NEW);
    console.log(`\nL${level}`);
    console.log(`  problems old ${a.problems.length} new ${b.problems.length}; accepted old ${a.accepted.length} new ${b.accepted.length}`);
    for (const p of a.problems.filter((x) => !b.problems.includes(x))) console.log(`  - problem gone: ${p}`);
    for (const p of b.problems.filter((x) => !a.problems.includes(x))) console.log(`  + problem new:  ${p}`);
    const acc = (r) => r.accepted.map((x) => `${x.label} | ${x.by}`);
    for (const p of acc(a).filter((x) => !acc(b).includes(x))) console.log(`  - accepted gone: ${p}`);
    for (const p of acc(b).filter((x) => !acc(a).includes(x))) console.log(`  + accepted new:  ${p}`);
    for (const l of a.lines.filter((x) => !b.lines.includes(x))) console.log(`  - line ${l}`);
    for (const l of b.lines.filter((x) => !a.lines.includes(x))) console.log(`  + line ${l}`);
}
