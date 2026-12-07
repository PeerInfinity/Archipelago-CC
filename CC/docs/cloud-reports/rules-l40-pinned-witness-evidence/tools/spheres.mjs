#!/usr/bin/env node
// Sphere sweep of a rules.json with its placed items (location.item): from the start regions, collect every reachable
// location each sphere until nothing new. Prints the sphere count, whether every location was collected, and (with two
// files) the first sphere at which each location differs.  node spheres.mjs <a.json> [<b.json>]
import { readFileSync } from 'node:fs';
import { evalRule } from './rulediff.mjs';

export function spheres(rules) {
    const slot = Object.keys(rules.regions)[0], R = rules.regions[slot];
    const st = new Map(), got = new Map();
    for (const i of rules.starting_items?.[slot] ?? []) st.set(i, (st.get(i) ?? 0) + 1);
    let n = 0;
    for (;;) {
        const seen = new Set(rules.start_regions[slot].default), q = [...seen];
        while (q.length) {
            const r = q.shift();
            for (const e of R[r]?.exits ?? []) if (!seen.has(e.connected_region) && evalRule(e.access_rule, st)) { seen.add(e.connected_region); q.push(e.connected_region); }
        }
        const fresh = [];
        for (const r of seen) for (const l of R[r]?.locations ?? []) if (!got.has(l.name) && evalRule(l.access_rule, st)) fresh.push(l);
        if (!fresh.length) break;
        n += 1;
        for (const l of fresh) { got.set(l.name, n); const it = l.item?.name; if (it) st.set(it, (st.get(it) ?? 0) + 1); }
    }
    const all = Object.values(R).flatMap((x) => x.locations ?? []).map((l) => l.name);
    return { spheres: n, got, missing: all.filter((x) => !got.has(x)) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const fs = process.argv.slice(2).map((f) => JSON.parse(readFileSync(f, 'utf8')));
    const res = fs.map(spheres);
    res.forEach((r, i) => console.log(`${process.argv[2 + i]}: ${r.spheres} spheres, ${r.got.size} collected, ${r.missing.length} missing${r.missing.length ? ` [${r.missing.slice(0, 8).join('; ')}]` : ''}`));
    if (res.length === 2) {
        const [a, b] = res; let k = 0;
        for (const [name, s] of a.got) if (b.got.get(name) !== s) { k += 1; console.log(`  ${name}: sphere ${s} -> ${b.got.get(name) ?? 'NEVER'}`); }
        for (const [name, s] of b.got) if (!a.got.has(name)) { k += 1; console.log(`  ${name}: NEVER -> sphere ${s}`); }
        console.log(`${k} location(s) change sphere`);
    }
}
