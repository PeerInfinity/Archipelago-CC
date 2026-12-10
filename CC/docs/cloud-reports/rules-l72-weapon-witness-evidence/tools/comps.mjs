#!/usr/bin/env node
// rules-l72-weapon-witness: label each tile of a lane with the producer's component (sub-region) or "x" (crossing material),
// and print the producer's crossings between two named components.   node tools/comps.mjs <level> "<x,y> > <x,y> > …" [from-to …]
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const P = await import(join(R, 'scripts/procgen/make-seedling-playthrough-rules.mjs'));
const { analyzeRegion } = await import(join(R, 'frontend/modules/procgenPipeline/regionAtlasAnalyzer.js'));
const lv = +process.argv[2];
const doc = P.buildPlaythroughAtlas(); const level = P.PLAYTHROUGH_MAP.levels.find((l) => l.level === lv);
const region = doc.regions.find((r) => new RegExp(`^level_${lv}(\\D|$)`).test(r.region_id));
const a = analyzeRegion(region, P.playthroughGridFor(level), P.playthroughAnalyzerOptionsFor(level));
const of = new Map(); for (const c of a.components) for (const [x, y] of c.tiles) of.set(`${x},${y}`, c.id);
console.log('LANE', process.argv[3].split('>').map((s) => s.trim()).map((t) => `${t}:${of.get(t) ?? 'x'}`).join(' > '));
for (const pr of process.argv.slice(4)) { const [f, t] = pr.split('-'); for (const c of a.crossings.filter((c) => c.from === f && c.to === t)) console.log('CROSSING', pr, JSON.stringify({ tiles: c.tiles, sets: c.conditionSets ?? null, free: c.free })); }
