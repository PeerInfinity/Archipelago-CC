#!/usr/bin/env node
// Semantic diff of two rules.json files (AP Rule Builder form): every entrance and location whose access rule moved,
// by TRUTH TABLE over the items it names (counts up to the largest count named), marked TIGHTEN (the new rule admits a
// strict subset of states), LOOSEN (a strict superset), or MIXED. Entrances added/removed are listed apart.
//   node rulediff.mjs <old.json> <new.json> [--json]
import { readFileSync } from 'node:fs';

const load = (f) => JSON.parse(readFileSync(f, 'utf8'));
const slotOf = (r) => Object.keys(r.regions)[0];

export function rowsOf(rules) {
    const out = new Map();
    const slot = slotOf(rules);
    for (const [rn, region] of Object.entries(rules.regions[slot])) {
        for (const e of region.exits ?? []) out.set(`EXIT ${e.name}`, e.access_rule ?? null);
        for (const l of region.locations ?? []) out.set(`LOC ${rn} :: ${l.name}`, l.access_rule ?? null);
    }
    return out;
}

function items(rule, acc = new Map()) {
    if (!rule || typeof rule !== 'object') return acc;
    if (rule.rule === 'Has' || rule.rule === 'HasAll' || rule.rule === 'HasAny') {
        const names = rule.args?.item_names ?? (rule.args?.item_name ? [rule.args.item_name] : []);
        for (const n of names) acc.set(n, Math.max(acc.get(n) ?? 1, rule.args?.count ?? 1));
    }
    for (const c of rule.children ?? []) items(c, acc);
    return acc;
}

export function evalRule(rule, st) {
    if (rule == null) return true;
    switch (rule.rule) {
    case 'True_': return true;
    case 'False_': return false;
    case 'Has': return (st.get(rule.args.item_name) ?? 0) >= (rule.args.count ?? 1);
    case 'HasAll': return rule.args.item_names.every((n) => (st.get(n) ?? 0) >= 1);
    case 'HasAny': return rule.args.item_names.some((n) => (st.get(n) ?? 0) >= 1);
    case 'And': return rule.children.every((c) => evalRule(c, st));
    case 'Or': return rule.children.some((c) => evalRule(c, st));
    default: throw new Error(`unknown rule node ${JSON.stringify(rule).slice(0, 120)}`);
    }
}

export function compare(a, b) {
    const names = new Map([...items(a)]);
    for (const [k, v] of items(b)) names.set(k, Math.max(names.get(k) ?? 1, v));
    const keys = [...names.keys()];
    if (keys.length > 16) return 'UNDECIDED';
    let aOnly = 0, bOnly = 0;
    const rec = (i, st) => {
        if (i === keys.length) {
            const x = evalRule(a, st), y = evalRule(b, st);
            if (x && !y) aOnly += 1; if (y && !x) bOnly += 1;
            return;
        }
        for (let c = 0; c <= names.get(keys[i]); c += 1) { st.set(keys[i], c); rec(i + 1, st); }
        st.delete(keys[i]);
    };
    rec(0, new Map());
    if (!aOnly && !bOnly) return 'EQUAL';
    if (aOnly && !bOnly) return 'TIGHTEN';
    if (bOnly && !aOnly) return 'LOOSEN';
    return 'MIXED';
}

export function show(r) {
    if (r == null) return 'True';
    switch (r.rule) {
    case 'True_': return 'True';
    case 'False_': return 'False';
    case 'Has': return r.args.count && r.args.count !== 1 ? `${r.args.item_name}×${r.args.count}` : r.args.item_name;
    case 'HasAll': return r.args.item_names.join('&');
    case 'HasAny': return r.args.item_names.join('|');
    case 'And': return `(${r.children.map(show).join(' & ')})`;
    case 'Or': return `(${r.children.map(show).join(' | ')})`;
    default: return JSON.stringify(r);
    }
}

export function diffRules(oldRules, newRules) {
    const A = rowsOf(oldRules), B = rowsOf(newRules);
    const moved = [], added = [], removed = [];
    for (const [k, a] of A) {
        if (!B.has(k)) { removed.push({ key: k, old: show(a) }); continue; }
        const b = B.get(k);
        if (JSON.stringify(a) === JSON.stringify(b)) continue;
        const v = compare(a, b);
        if (v !== 'EQUAL') moved.push({ key: k, verdict: v, old: show(a), new: show(b) });
    }
    for (const [k, b] of B) if (!A.has(k)) added.push({ key: k, new: show(b) });
    return { moved, added, removed };
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const [fa, fb] = process.argv.slice(2);
    const d = diffRules(load(fa), load(fb));
    if (process.argv.includes('--json')) console.log(JSON.stringify(d, null, 1));
    else {
        for (const m of d.moved) console.log(`${m.verdict.padEnd(8)} ${m.key}\n         old: ${m.old}\n         new: ${m.new}`);
        for (const a of d.added) console.log(`ADDED    ${a.key}  ${a.new}`);
        for (const r of d.removed) console.log(`REMOVED  ${r.key}  ${r.old}`);
        console.log(`moved ${d.moved.length} (TIGHTEN ${d.moved.filter((m) => m.verdict === 'TIGHTEN').length}, LOOSEN ${d.moved.filter((m) => m.verdict === 'LOOSEN').length}, MIXED ${d.moved.filter((m) => m.verdict === 'MIXED').length}), added ${d.added.length}, removed ${d.removed.length}`);
    }
}
