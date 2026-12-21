#!/usr/bin/env node
/**
 * rules-near-side-fixes, Part 1 census: every AP CHEST event (an AP location whose `obstacle.class` is `chest`) of a maze
 * preset, old against new. For each level holding one, the certifier (`certifyPlaythroughMaze`, native, `rows: true`) runs on
 * that level's regions on both documents; every row whose derived rule or verdict differs is printed, with the problems
 * and accepted rows that appear or vanish. Usage:
 *   node chest-census.mjs <old maze rules.json> <new maze rules.json>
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
const [oldPath, newPath] = process.argv.slice(2);
const OLD = JSON.parse(readFileSync(oldPath, 'utf8'));
const NEW = JSON.parse(readFileSync(newPath, 'utf8'));
const PERMISSIVE = playthroughPermissiveLocations();

/** Every chest event: {name, level, region}. */
const chests = [];
for (const [region, r] of Object.entries(NEW.regions['1'])) {
    for (const l of r.locations ?? []) if (l.event && l.obstacle?.class === 'chest') chests.push({ name: l.name, level: l.obstacle.level, region });
}
console.log(`chest events: ${chests.length}`);
for (const c of chests) console.log(`  ${c.name} (owner ${c.region})`);
/** The regions of a level: every sidecar whose shared world (or own name) belongs to `level_<n>`. */
const regionsOf = (doc, level) => Object.keys(doc.preset_sidecars['1']).filter((n) => n === `level_${level}` || n.startsWith(`level_${level}__`));
const rowKey = (row) => JSON.stringify([row.kind, row.from, row.to, row.target, row.arrival, row.name, row.region].map((v) => v ?? null));
let changed = 0;
for (const level of [...new Set(chests.map((c) => c.level))].sort((a, b) => a - b)) {
    const run = (doc) => certifyPlaythroughMaze(doc, HELPERS, { native: true, atlas: ATLAS, permissive: PERMISSIVE, regions: regionsOf(doc, level), rows: true });
    const a = run(OLD);
    const b = run(NEW);
    console.log(`\nL${level}: regions ${regionsOf(NEW, level).join(', ')}`);
    console.log(`  problems old ${a.problems.length} new ${b.problems.length}; accepted old ${a.accepted.length} new ${b.accepted.length}; lines old ${a.lines.length} new ${b.lines.length}`);
    for (const p of a.problems.filter((x) => !b.problems.includes(x))) console.log(`  - problem gone: ${p}`);
    for (const p of b.problems.filter((x) => !a.problems.includes(x))) console.log(`  + problem new:  ${p}`);
    for (const p of a.accepted.filter((x) => !b.accepted.includes(x))) console.log(`  - accepted gone: ${p}`);
    for (const p of b.accepted.filter((x) => !a.accepted.includes(x))) console.log(`  + accepted new:  ${p}`);
    const la = new Set(a.lines);
    const lb = new Set(b.lines);
    for (const l of a.lines.filter((x) => !lb.has(x))) { console.log(`  - line: ${l}`); changed += 1; }
    for (const l of b.lines.filter((x) => !la.has(x))) { console.log(`  + line: ${l}`); changed += 1; }
}
console.log(`\nchanged lines: ${changed}`);
