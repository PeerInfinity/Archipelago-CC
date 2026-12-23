#!/usr/bin/env node
/**
 * itemset-compare — the checks and regions two rules files grant from the start, over many fixed item sets (events collected).
 * Item sets: none, all, every item level alone and in pairs, all but one or two items, and seeded random fills up to --sets.
 *   node itemset-compare.mjs --before=<rules.json> --after=<rules.json> [--sets=2000] [--out=<file>]
 */
import fs from 'node:fs';

const argv = Object.fromEntries(process.argv.slice(2).map((a) => {
    const m = /^--(before|after|sets|out)=(.*)$/.exec(a);
    if (!m) { console.error(`bad arg ${a}`); process.exit(2); }
    return [m[1], m[2]];
}));
const [B, A] = [argv.before, argv.after].map((f) => JSON.parse(fs.readFileSync(f, 'utf8')).regions['1']);
const events = new Set([B, A].flatMap((D) => Object.values(D).flatMap((r) => (r.locations ?? []).filter((l) => l.event).map((l) => l.item?.name ?? l.name))));
const levels = new Map();
(function scan(x) {
    if (!x || typeof x !== 'object') return;
    if (x.rule === 'Has' && !events.has(x.args.item_name)) levels.set(x.args.item_name, (levels.get(x.args.item_name) ?? new Set()).add(x.args.count ?? 1));
    for (const v of Object.values(x)) scan(v);
})([B, A]);
const atoms = [...levels].flatMap(([i, ns]) => [...ns].map((n) => [i, n]));
const items = [...levels.keys()].sort();
const top = Object.fromEntries(items.map((i) => [i, Math.max(...levels.get(i))]));
const sets = new Map();
const add = (o) => sets.set(JSON.stringify(Object.entries(o).sort()), o);
const merge = (...as) => { const o = {}; for (const [i, n] of as) o[i] = Math.max(o[i] ?? 0, n); return o; };
add({}); add(top);
for (const a of atoms) for (const b of atoms) add(merge(a, b));
for (const i of items) for (const j of items) { const o = { ...top }; delete o[i]; delete o[j]; add(o); }
let s = 1;
const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
while (sets.size < Number(argv.sets ?? 2000)) { const p = 0.1 + 0.8 * rnd(); add(merge(...atoms.filter(() => rnd() < p))); }

function holds(rule, h) {
    if (!rule) return true;
    switch (rule.rule) {
    case 'True_': return true;
    case 'False_': return false;
    case 'Has': return (h.get(rule.args.item_name) ?? 0) >= (rule.args.count ?? 1);
    case 'And': return rule.children.every((c) => holds(c, h));
    case 'Or': return rule.children.some((c) => holds(c, h));
    default: throw new Error(`rule kind ${rule.rule}`);
    }
}
function reach(D, set) {
    const h = new Map(Object.entries(set));
    const seen = new Set(['Menu']);
    for (let grew = true; grew;) {
        grew = false;
        for (const n of seen) {
            for (const e of D[n].exits ?? []) if (!seen.has(e.connected_region) && holds(e.access_rule, h)) { seen.add(e.connected_region); grew = true; }
            for (const l of D[n].locations ?? []) if (l.event && !h.has(l.item?.name ?? l.name) && holds(l.access_rule, h)) { h.set(l.item?.name ?? l.name, 1); grew = true; }
        }
    }
    const checks = new Set([...seen].flatMap((n) => (D[n].locations ?? []).filter((l) => holds(l.access_rule, h)).map((l) => l.name)));
    return { seen, checks };
}
const count = {};
const bump = (k, set) => { (count[k] ??= { sets: 0, smallest: set }).sets += 1; if (Object.keys(set).length < Object.keys(count[k].smallest).length) count[k].smallest = set; };
for (const set of sets.values()) {
    const [b, a] = [reach(B, set), reach(A, set)];
    for (const c of a.checks) if (!b.checks.has(c)) bump(`check gained: ${c}`, set);
    for (const c of b.checks) if (!a.checks.has(c)) bump(`check lost: ${c}`, set);
    for (const r of a.seen) if (!b.seen.has(r)) bump(`region gained: ${r}`, set);
    for (const r of b.seen) if (!a.seen.has(r)) bump(`region lost: ${r}`, set);
}
const out = { before: argv.before, after: argv.after, itemSets: sets.size, items: items.length, events: events.size, differences: count };
if (argv.out) fs.writeFileSync(argv.out, `${JSON.stringify(out, null, 1)}\n`);
console.log(JSON.stringify(out, null, 1));
