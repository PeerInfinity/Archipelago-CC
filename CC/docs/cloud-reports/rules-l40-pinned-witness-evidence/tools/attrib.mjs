#!/usr/bin/env node
// Per-body attribution of the P2 closure moves on L40: P2's rules with every OTHER body's bottleneck edges set back to
// True, closure-diffed against the base. The edge → body map is read off the P2 grid (l40map.mjs: each bottleneck cell
// and the analyzer crossing it sits on).   node attrib.mjs <base.json> <P2.json> <out-prefix>
import { readFileSync, writeFileSync } from 'node:fs';
import { closureDiff } from './closurediff.mjs';
const [fa, fb, out] = process.argv.slice(2);
const A = JSON.parse(readFileSync(fa, 'utf8'));
const EDGES = {
    'puncher@128,624': [['level_40__r31c8', 'level_40__r39c9'], ['level_40__r35c20', 'level_40__r39c9']],   // (8,39) S, (11,42) W
    'bob@192,480': [['level_40__r30c10', 'level_40__r26c13'], ['level_40__r31c8', 'level_40__r30c10']],      // (12,30) E; (9,30) E / (8,30) N
    'bob@736,752': [['level_40__r35c20', 'level_40__r48c46'], ['level_40__r48c46', 'level_40__r35c20']],     // (46,47) S / N
    'bob@736,800': [['level_40__r48c46', 'level_40__r51c46'], ['level_40__r51c46', 'level_40__r48c46']],     // (46,50) S / N
};
const lines = [];
for (const only of [...Object.keys(EDGES), 'ALL']) {
    const B = JSON.parse(readFileSync(fb, 'utf8'));
    const slot = Object.keys(B.regions)[0];
    let relaxed = 0;
    for (const [body, es] of Object.entries(EDGES)) {
        if (only === 'ALL' || body === only) continue;
        for (const [f, t] of es) for (const e of B.regions[slot][f].exits) if (e.connected_region === t) { e.access_rule = { rule: 'True_', options: {} }; relaxed++; }
    }
    const d = closureDiff(A, B, '40');
    lines.push(`== only ${only} (relaxed ${relaxed} other-body edges): ${d.moved.length} pairs moved (TIGHTEN ${d.moved.filter((m) => m.verdict === 'TIGHTEN').length}, LOOSEN ${d.moved.filter((m) => m.verdict === 'LOOSEN').length})`);
    for (const m of d.moved) lines.push(`  ${m.verdict} ${m.pair}  ${m.lost.length} states; e.g. ${m.lost.slice(0, 2).join(' ; ')}`);
}
writeFileSync(`${out}.txt`, lines.join('\n') + '\n');
console.log(lines.filter((l) => l.startsWith('==')).join('\n'));
