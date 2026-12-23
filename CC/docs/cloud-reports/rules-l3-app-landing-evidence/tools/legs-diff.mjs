#!/usr/bin/env node
/** Two leg lists compared: keys, and every leg whose row differs. `node legs-diff.mjs <base.jsonl> <head.jsonl>` */
import { readFileSync } from 'node:fs';
const rd = (f) => new Map(readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => { const j = JSON.parse(l); return [j.key, j]; }));
const [a, b] = process.argv.slice(2).map(rd);
console.log(`base ${a.size} keys, head ${b.size}; gone ${[...a.keys()].filter((k) => !b.has(k)).length}, new ${[...b.keys()].filter((k) => !a.has(k)).length}`);
let n = 0;
for (const [k, x] of a) {
    const y = b.get(k);
    if (!y || JSON.stringify(x) === JSON.stringify(y)) continue;
    n += 1;
    const f = [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((q) => JSON.stringify(x[q]) !== JSON.stringify(y[q]));
    console.log(`  ${k}: fields ${f}; boot (${x.arrive.x},${x.arrive.y}) -> (${y.arrive.x},${y.arrive.y})`);
}
console.log(`${n} leg(s) differ`);
