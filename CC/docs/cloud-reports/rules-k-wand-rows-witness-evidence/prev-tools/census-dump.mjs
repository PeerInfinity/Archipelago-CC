// Dump every level's internal exits (+ Rule K's guards when on) as JSON: run once with K_OFF=1 and once without.
import * as P from '../../../../../scripts/procgen/make-seedling-playthrough-rules.mjs';
import { writeFileSync } from 'node:fs';
const doc = P.buildPlaythroughAtlas();
const rows = {};
for (const r of doc.regions) for (const e of r.subgraph?.internal_exits ?? []) rows[`${r.region_id}:${e.from}->${e.to}`] = e.access_rule ?? null;
const guards = Object.fromEntries([...P.playthroughChaserGuards.entries()].map(([l, v]) => [l, v.guards]));
writeFileSync(process.argv[2], JSON.stringify({ kOff: process.env.K_OFF === '1', rows, guards }, null, 1));
console.log('rows', Object.keys(rows).length, 'guard levels', Object.values(guards).filter((g) => g.length).length);
